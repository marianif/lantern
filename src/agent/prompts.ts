import proposalsTemplate from "./prompts/proposals.md";
import tourTemplate from "./prompts/tour.md";
import fileTourTemplate from "./prompts/filetour.md";
import askTemplate from "./prompts/ask.md";
import teachBackTemplate from "./prompts/teachback.md";
import glossaryTemplate from "./prompts/glossary.md";
import repairTemplate from "./prompts/repair.md";

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => values[key] ?? "");
}

export interface ProposalPromptFlow {
  title: string;
  goal: string;
  startNodeId: string;
}

export function buildProposalsPrompt(context: string, goal?: string): string {
  const trimmedGoal = goal?.trim();
  const goalSection = trimmedGoal ? `Student goal: ${trimmedGoal}\n\n` : "";
  return fill(proposalsTemplate, { context, goal_section: goalSection });
}

export interface TourPromptInput {
  flow?: ProposalPromptFlow;
  goal?: string;
  seedNodeId: string;
  context: string;
}

export function buildTourPrompt(input: TourPromptInput): string {
  return fill(tourTemplate, {
    flow_title: input.flow?.title ?? "Student goal",
    flow_goal: input.flow?.goal ?? input.goal ?? "",
    seed_node_id: input.seedNodeId,
    context: input.context,
  });
}

export interface FileTourPromptInput {
  filePath: string;
  context: string;
}

export function buildFileTourPrompt(input: FileTourPromptInput): string {
  return fill(fileTourTemplate, { file_path: input.filePath, context: input.context });
}

export function buildAskPrompt(context: string): string {
  return fill(askTemplate, { context });
}

export function buildTeachBackPrompt(context: string): string {
  return fill(teachBackTemplate, { context });
}

export function buildGlossaryPrompt(context: string): string {
  return fill(glossaryTemplate, { context });
}

export interface RepairIssue {
  code: string;
  message: string;
}

export function buildRepairPrompt(input: { previousOutput: string; issues: RepairIssue[] }): string {
  const issues = input.issues.length
    ? input.issues.map((issue) => `- ${issue.code}: ${issue.message}`).join("\n")
    : "- JSON object was not found or could not be parsed.";
  return fill(repairTemplate, {
    issues,
    previous_output: input.previousOutput.slice(0, 8000),
  });
}