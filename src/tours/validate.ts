import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { GraphSnapshot } from "../trail/graph";
import { directRelation, parseSpan } from "../trail/graph";
import {
  flowProposalsDraftSchema,
  tourDraftSchema,
  tourProgressSchema,
  type AgentSession,
  type FlowProposal,
  type GoalSource,
  type ProposalSet,
  type Question,
  type QuestionAnswer,
  type Relation,
  type Stop,
  type Tour,
  type TourProgress,
} from "../shared/schema";
import { repoKeyFor } from "../storage/paths";

export type ValidationCode = "shape" | "V1" | "V2" | "V3" | "V4" | "V5" | "V6" | "V7" | "V8" | "V9" | "V10" | "V11" | "V12" | "V13";
export type ValidationFailure = "tour-invalid" | "proposals-invalid" | "stale";

export interface ValidationIssue {
  code: ValidationCode;
  message: string;
  stopIndex?: number;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; failure: ValidationFailure; issues: ValidationIssue[] };

export interface DraftContext {
  snapshot: GraphSnapshot;
  root: string;
  graphStamp: string;
  currentGraphStamp?: string;
  now?: () => Date;
  newId?: () => string;
}

export interface TourContext extends DraftContext {
  goalSource: GoalSource;
  repoKey?: string;
  agentSession?: AgentSession;
  /** When set, the tour is scoped to one file and every stop must belong to it (V13). */
  filePath?: string;
}

interface ShapeErrorLike {
  issues: Array<{ path: PropertyKey[]; message: string }>;
}

function shapeIssues(error: ShapeErrorLike): ValidationIssue[] {
  return error.issues.map((issue) => {
    const parts = issue.path.map((part) => String(part));
    const stopIndex = (parts[0] === "stops" || parts[0] === "flows") && parts[1] !== undefined && /^\d+$/.test(parts[1]) ? Number(parts[1]) : undefined;
    return {
      code: "shape" as const,
      message: `${parts.length ? parts.join(".") : "(root)"}: ${issue.message}`,
      stopIndex,
    };
  });
}

const RAW_HTML = /<\/?[a-zA-Z!/][^>]*>/;

export function hasRawHtml(text: string): boolean {
  return RAW_HTML.test(text);
}

function fail<T>(failure: ValidationFailure, issues: ValidationIssue[]): ValidationResult<T> {
  return { ok: false, failure, issues };
}

function checkStamp(ctx: DraftContext): ValidationIssue | null {
  const current = ctx.currentGraphStamp ?? ctx.graphStamp;
  if (ctx.graphStamp !== current) {
    return { code: "V11", message: "The code map changed while the draft was being generated." };
  }
  if (ctx.snapshot.stamp !== current) {
    return { code: "V11", message: "The graph snapshot does not match the current graph stamp." };
  }
  return null;
}

function boundedText(
  raw: string,
  field: string,
  max: number,
  issues: ValidationIssue[],
  lengthCode: ValidationCode,
  stopIndex?: number,
): string {
  const text = raw.trim();
  if (text.length < 1 || text.length > max) {
    issues.push({ code: lengthCode, message: `${field} must be 1–${max} characters (got ${text.length}).`, stopIndex });
  }
  if (hasRawHtml(text)) {
    issues.push({ code: "V9", message: `${field} must not contain raw HTML.`, stopIndex });
  }
  return text;
}

function validateQuestion(raw: Question, stopIndex: number, isLast: boolean, issues: ValidationIssue[]): Question {
  const prompt = boundedText(raw.prompt, `stops[${stopIndex}].question.prompt`, 120, issues, "V8", stopIndex);
  const options: string[] = [];
  if (raw.options.length < 2 || raw.options.length > 4) {
    issues.push({ code: "V8", message: `stops[${stopIndex}].question must have 2–4 options (got ${raw.options.length}).`, stopIndex });
  }
  for (let i = 0; i < raw.options.length; i++) {
    options.push(boundedText(raw.options[i], `stops[${stopIndex}].question.options[${i}]`, 120, issues, "V8", stopIndex));
  }
  if (new Set(options.map((option) => option.trim())).size !== options.length) {
    issues.push({ code: "V8", message: `stops[${stopIndex}].question options must be distinct.`, stopIndex });
  }
  if (!Number.isInteger(raw.correctIndex) || raw.correctIndex < 0 || raw.correctIndex >= raw.options.length) {
    issues.push({ code: "V8", message: `stops[${stopIndex}].question.correctIndex must be within the options.`, stopIndex });
  }
  const explanation = boundedText(raw.explanation, `stops[${stopIndex}].question.explanation`, 300, issues, "V8", stopIndex);
  if (isLast) {
    issues.push({ code: "V8", message: `stops[${stopIndex}] is the last stop and must not have a question.`, stopIndex });
  }
  return { prompt, options, correctIndex: raw.correctIndex, explanation };
}

function checkStopSource(ctx: TourContext, nodePath: string, span: string, stopIndex: number, issues: ValidationIssue[]): void {
  const parsed = parseSpan(span);
  if (!parsed) {
    issues.push({ code: "V4", message: `stops[${stopIndex}]: node span "${span}" is not a valid line range.`, stopIndex });
    return;
  }
  const absolute = path.join(ctx.root, nodePath);
  let text: string;
  try {
    text = fs.readFileSync(absolute, "utf8");
  } catch {
    issues.push({ code: "V4", message: `stops[${stopIndex}]: file ${nodePath} does not exist.`, stopIndex });
    return;
  }
  const lines = text.split("\n");
  if (parsed.start < 1 || parsed.start > parsed.end || parsed.end > lines.length) {
    issues.push({
      code: "V4",
      message: `stops[${stopIndex}]: span ${span} is outside ${nodePath} (${lines.length} lines).`,
      stopIndex,
    });
  }
}

export function validateTourDraft(raw: unknown, ctx: TourContext): ValidationResult<Tour> {
  const parsed = tourDraftSchema.safeParse(raw);
  if (!parsed.success) return fail("tour-invalid", shapeIssues(parsed.error));
  const draft = parsed.data;
  const stale = checkStamp(ctx);
  if (stale) return fail("stale", [stale]);

  const issues: ValidationIssue[] = [];
  const title = boundedText(draft.title, "title", 80, issues, "V7");
  const goal = boundedText(draft.goal, "goal", 200, issues, "V7");

  if (draft.stops.length < 3 || draft.stops.length > 10) {
    issues.push({ code: "V3", message: `A tour must have 3–10 stops (got ${draft.stops.length}).` });
  }

  const seen = new Set<string>();
  const stops: Stop[] = [];
  let previousNodeId: string | null = null;

  for (let i = 0; i < draft.stops.length; i++) {
    const input = draft.stops[i];
    const node = ctx.snapshot.nodes.get(input.nodeId);
    if (!node) {
      issues.push({ code: "V1", message: `stops[${i}]: node "${input.nodeId}" is not in the graph.`, stopIndex: i });
    }
    if (seen.has(input.nodeId)) {
      issues.push({ code: "V2", message: `stops[${i}]: node "${input.nodeId}" is duplicated.`, stopIndex: i });
    }
    seen.add(input.nodeId);
    if (node && ctx.filePath && node.path !== ctx.filePath) {
      issues.push({
        code: "V13",
        message: `stops[${i}]: node "${input.nodeId}" is not in ${ctx.filePath}.`,
        stopIndex: i,
      });
    }

    const stopTitle = boundedText(input.title, `stops[${i}].title`, 80, issues, "V7", i);
    const why = boundedText(input.why, `stops[${i}].why`, 400, issues, "V7", i);

    const declared = input.relationFromPrevious;
    let relation: Relation | null = null;
    let jumpNote: string | undefined;

    if (i === 0) {
      if (declared !== null) {
        issues.push({ code: "V5", message: "stops[0].relationFromPrevious must be null.", stopIndex: i });
      }
    } else if (declared === null) {
      issues.push({ code: "V5", message: `stops[${i}].relationFromPrevious must not be null.`, stopIndex: i });
    } else if (previousNodeId !== null) {
      const truth = directRelation(ctx.snapshot, previousNodeId, input.nodeId);
      if (truth) {
        // The graph is authoritative for structural transitions; agent labels are normalized.
        relation = truth;
      } else if (declared === "conceptual") {
        relation = "conceptual";
        const rawNote = input.jumpNote ?? "";
        jumpNote = boundedText(rawNote, `stops[${i}].jumpNote`, 240, issues, "V7", i);
        if (!rawNote.trim()) {
          issues.push({ code: "V6", message: `stops[${i}]: a conceptual relation requires a jumpNote.`, stopIndex: i });
        }
      } else {
        issues.push({
          code: "V6",
          message: `stops[${i}]: declared relation "${declared}" has no supporting Trail edge from stops[${i - 1}].`,
          stopIndex: i,
        });
      }
    } else {
      relation = declared;
    }

    if (node) checkStopSource(ctx, node.path, node.span, i, issues);

    const question = input.question
      ? validateQuestion(input.question, i, i === draft.stops.length - 1, issues)
      : undefined;

    stops.push({
      order: i,
      nodeId: input.nodeId,
      path: node?.path ?? "",
      span: node?.span ?? "",
      name: node?.name ?? "",
      kind: node?.kind ?? "",
      title: stopTitle,
      why,
      relationFromPrevious: relation,
      ...(jumpNote !== undefined ? { jumpNote } : {}),
      ...(question !== undefined ? { question } : {}),
    });
    previousNodeId = input.nodeId;
  }

  if (issues.length > 0) return fail("tour-invalid", issues);

  const now = ctx.now ?? (() => new Date());
  const newId = ctx.newId ?? randomUUID;
  const tour: Tour = {
    schemaVersion: 1,
    id: newId(),
    repoKey: ctx.repoKey ?? repoKeyFor(ctx.root),
    graphStamp: ctx.graphStamp,
    title,
    goal,
    goalSource: ctx.goalSource,
    ...(ctx.filePath ? { scope: { kind: "file" as const, path: ctx.filePath } } : {}),
    createdAt: now().toISOString(),
    ...(ctx.agentSession ? { agentSession: ctx.agentSession } : {}),
    stops,
  };
  return { ok: true, value: tour };
}

export function validateProposalDraft(raw: unknown, ctx: DraftContext): ValidationResult<ProposalSet> {
  const parsed = flowProposalsDraftSchema.safeParse(raw);
  if (!parsed.success) return fail("proposals-invalid", shapeIssues(parsed.error));
  const draft = parsed.data;
  const stale = checkStamp(ctx);
  if (stale) return fail("stale", [stale]);

  const issues: ValidationIssue[] = [];
  if (draft.flows.length < 3 || draft.flows.length > 5) {
    issues.push({ code: "V3", message: `A proposal set must have 3–5 flows (got ${draft.flows.length}).` });
  }

  const now = ctx.now ?? (() => new Date());
  const newId = ctx.newId ?? randomUUID;
  const flows: FlowProposal[] = [];

  for (let i = 0; i < draft.flows.length; i++) {
    const input = draft.flows[i];
    const node = ctx.snapshot.nodes.get(input.startNodeId);
    if (!node) {
      // V1: flows whose start node is not in the graph are dropped.
      continue;
    }
    const title = boundedText(input.title, `flows[${i}].title`, 60, issues, "V7", i);
    const goal = boundedText(input.goal, `flows[${i}].goal`, 140, issues, "V7", i);
    flows.push({
      id: newId(),
      title,
      goal,
      startNodeId: input.startNodeId,
      startPath: node.path,
    });
  }

  if (flows.length === 0) {
    issues.push({ code: "V1", message: "No usable flow: no startNodeId exists in the graph." });
  }
  if (issues.length > 0) return fail("proposals-invalid", issues);

  return {
    ok: true,
    value: {
      graphStamp: ctx.graphStamp,
      generatedAt: now().toISOString(),
      flows,
    },
  };
}

export function validateProgress(raw: unknown, tour: Tour): ValidationResult<TourProgress> {
  const parsed = tourProgressSchema.safeParse(raw);
  if (!parsed.success) return fail("tour-invalid", shapeIssues(parsed.error));
  const input = parsed.data;
  const issues: ValidationIssue[] = [];
  const stopCount = tour.stops.length;

  if (!Number.isInteger(input.currentStop) || input.currentStop < 0 || input.currentStop >= stopCount) {
    issues.push({ code: "V10", message: `currentStop must be an integer in [0, ${stopCount}).` });
  }

  for (let i = 0; i < input.visited.length; i++) {
    const order = input.visited[i];
    if (!Number.isInteger(order) || order < 0 || order >= stopCount) {
      issues.push({ code: "V10", message: `visited[${i}] is not a valid stop order.` });
    } else if (i > 0 && order <= input.visited[i - 1]) {
      issues.push({ code: "V10", message: "visited must be strictly ascending and unique." });
    }
  }

  const answers: Record<number, QuestionAnswer> = {};
  for (const [key, answer] of Object.entries(input.answers)) {
    const order = Number(key);
    if (!Number.isInteger(order) || order < 0 || order >= stopCount) {
      issues.push({ code: "V10", message: `answers key "${key}" is not a valid stop order.` });
      continue;
    }
    const question = tour.stops[order].question;
    if (!question) {
      issues.push({ code: "V10", message: `answers[${key}] refers to a stop without a question.` });
      continue;
    }
    const allowedMin = answer.skipped === true ? -1 : 0;
    if (answer.chosenIndex < allowedMin || answer.chosenIndex >= question.options.length) {
      issues.push({ code: "V10", message: `answers[${key}].chosenIndex is out of range.` });
      continue;
    }
    answers[order] = answer;
  }

  if (issues.length > 0) return fail("tour-invalid", issues);
  return {
    ok: true,
    value: {
      currentStop: input.currentStop,
      visited: input.visited,
      answers,
    },
  };
}