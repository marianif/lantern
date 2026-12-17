import { collectRun, type AgentRunner } from "../agent/agent";
import { GLOSSARY_TIMEOUT_MS } from "../agent/config";
import { buildGlossaryContext } from "../agent/context";
import { extractJson } from "../agent/json";
import { buildGlossaryPrompt, buildRepairPrompt, type RepairIssue } from "../agent/prompts";
import type { GlossaryRecord, Tour } from "../shared/schema";
import { validateGlossaryDraft, type GlossaryIssue } from "./validate";

export class GlossaryGenerationError extends Error {
  constructor(
    message: string,
    readonly issues: GlossaryIssue[] = [],
  ) {
    super(message);
    this.name = "GlossaryGenerationError";
  }
}

export interface GlossaryDeps {
  root: string;
  agent: AgentRunner;
  now?: () => Date;
}

export interface GlossaryRequest {
  tour: Tour;
  sessionId?: string;
  signal: AbortSignal;
}

export async function generateGlossary(
  deps: GlossaryDeps,
  request: GlossaryRequest,
): Promise<{ record: GlossaryRecord; sessionId?: string }> {
  const context = buildGlossaryContext({ root: deps.root, tour: request.tour });
  const firstPrompt = buildGlossaryPrompt(context);

  let sessionId: string | undefined = request.sessionId;
  let previousOutput = "";
  let repairIssues: RepairIssue[] = [];
  let lastIssues: GlossaryIssue[] = [];

  for (let attempt = 0; attempt <= 1; attempt++) {
    const prompt = attempt === 0 ? firstPrompt : buildRepairPrompt({ previousOutput, issues: repairIssues });
    const run = await collectRun(deps.agent, {
      prompt,
      ...(sessionId ? { sessionId } : {}),
      title: "Lantern — glossary",
      signal: request.signal,
      timeoutMs: GLOSSARY_TIMEOUT_MS,
    });
    if (run.sessionId) sessionId = run.sessionId;
    previousOutput = run.text;
    const extracted = extractJson(run.text);
    if (extracted === null) {
      repairIssues = [{ code: "shape", message: "No JSON object was found in the response. Return the JSON object only." }];
      lastIssues = [{ code: "shape", message: "No JSON object was found in the response." }];
      continue;
    }
    const validation = validateGlossaryDraft(extracted, {
      root: deps.root,
      tour: request.tour,
      ...(deps.now ? { now: deps.now } : {}),
    });
    if (validation.ok) {
      return { record: validation.value, ...(sessionId ? { sessionId } : {}) };
    }
    lastIssues = validation.issues;
    repairIssues = validation.issues.map((issue) => ({ code: issue.code, message: issue.message }));
  }

  const summary = lastIssues
    .slice(0, 4)
    .map((issue) => `${issue.code}: ${issue.message}`)
    .join(" · ");
  throw new GlossaryGenerationError(
    `The glossary was still invalid after the repair retry.${summary ? ` ${summary}` : ""}`.trim(),
    lastIssues,
  );
}
