import fs from "node:fs";
import path from "node:path";
import { glossaryDraftSchema, type GlossaryRecord, type GlossaryTerm, type Tour } from "../shared/schema";
import { parseSpan } from "../trail/graph";

export interface GlossaryIssue {
  code: string;
  message: string;
}

export type GlossaryValidationResult =
  | { ok: true; value: GlossaryRecord }
  | { ok: false; issues: GlossaryIssue[] };

export interface GlossaryValidationContext {
  root: string;
  tour: Tour;
  now?: () => Date;
}

const RAW_HTML = /<\/?[a-zA-Z!/][^>]*>/;

interface ShapeErrorLike {
  issues: Array<{ path: PropertyKey[]; message: string }>;
}

function shapeIssues(error: ShapeErrorLike): GlossaryIssue[] {
  return error.issues.map((issue) => ({
    code: "shape",
    message: `${issue.path.length ? issue.path.map(String).join(".") : "(root)"}: ${issue.message}`,
  }));
}

export function validateGlossaryDraft(raw: unknown, ctx: GlossaryValidationContext): GlossaryValidationResult {
  const parsed = glossaryDraftSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, issues: shapeIssues(parsed.error) };

  const issues: GlossaryIssue[] = [];
  const input = parsed.data;
  if (input.terms.length < 1 || input.terms.length > 12) {
    issues.push({ code: "length", message: `terms must have 1-12 items (got ${input.terms.length}).` });
  }

  const spansByPath = new Map<string, Array<{ start: number; end: number }>>();
  for (const stop of ctx.tour.stops) {
    const parsedSpan = parseSpan(stop.span);
    if (!parsedSpan) continue;
    const list = spansByPath.get(stop.path);
    if (list) list.push(parsedSpan);
    else spansByPath.set(stop.path, [parsedSpan]);
  }
  const lineCountCache = new Map<string, number | null>();
  const lineCountFor = (relativePath: string): number | null => {
    if (lineCountCache.has(relativePath)) return lineCountCache.get(relativePath) ?? null;
    let count: number | null = null;
    try {
      count = fs.readFileSync(path.join(ctx.root, relativePath), "utf8").split("\n").length;
    } catch {
      count = null;
    }
    lineCountCache.set(relativePath, count);
    return count;
  };

  const terms: GlossaryTerm[] = [];
  const seenTerms = new Set<string>();
  for (let i = 0; i < input.terms.length; i++) {
    const rawTerm = input.terms[i] as GlossaryTerm;
    const term = rawTerm.term.trim();
    const definition = rawTerm.definition.trim();
    const termPath = rawTerm.path.trim();

    if (term.length < 1 || term.length > 60) {
      issues.push({ code: "length", message: `terms[${i}].term must be 1-60 characters.` });
    }
    if (definition.length < 1 || definition.length > 300) {
      issues.push({ code: "length", message: `terms[${i}].definition must be 1-300 characters.` });
    }
    if (RAW_HTML.test(term) || RAW_HTML.test(definition)) {
      issues.push({ code: "text", message: `terms[${i}] must not contain raw HTML.` });
    }
    if (term.length > 0) {
      const key = term.toLowerCase();
      if (seenTerms.has(key)) {
        issues.push({ code: "duplicate", message: `terms[${i}].term duplicates "${term}".` });
      }
      seenTerms.add(key);
    }

    const ranges = spansByPath.get(termPath);
    if (!ranges || ranges.length === 0) {
      issues.push({
        code: "anchor",
        message: `terms[${i}].path "${termPath}" is not a path of any stop in this tour.`,
      });
    } else if (!Number.isInteger(rawTerm.line) || rawTerm.line < 1 || !ranges.some((range) => rawTerm.line >= range.start && rawTerm.line <= range.end)) {
      issues.push({
        code: "anchor",
        message: `terms[${i}].line ${String(rawTerm.line)} is outside the source excerpts of ${termPath}.`,
      });
    } else {
      const lineCount = lineCountFor(termPath);
      if (lineCount === null) {
        issues.push({ code: "anchor", message: `terms[${i}].path "${termPath}" does not exist on disk.` });
      } else if (rawTerm.line > lineCount) {
        issues.push({
          code: "anchor",
          message: `terms[${i}].line ${rawTerm.line} is beyond the end of ${termPath}.`,
        });
      }
    }

    terms.push({ term, definition, path: termPath, line: rawTerm.line });
  }

  if (issues.length > 0) return { ok: false, issues };
  const now = ctx.now ?? (() => new Date());
  return { ok: true, value: { terms, generatedAt: now().toISOString() } };
}
