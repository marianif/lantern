import { z } from "zod";
import { AGENT_BACKENDS } from "./backend";

export const RELATIONS = ["calls", "called_by", "references", "referenced_by", "conceptual"] as const;
export const relationSchema = z.enum(RELATIONS);
export type Relation = z.infer<typeof relationSchema>;

export const RELATION_LABELS: Record<Relation, string> = {
  calls: "calls",
  called_by: "is called by",
  references: "references",
  referenced_by: "is referenced by",
  conceptual: "conceptual jump",
};

export const questionSchema = z.object({
  prompt: z.string(),
  options: z.array(z.string()),
  correctIndex: z.number().int(),
  explanation: z.string(),
});
export type Question = z.infer<typeof questionSchema>;

export const stopSchema = z.object({
  order: z.number().int(),
  nodeId: z.string(),
  path: z.string(),
  span: z.string(),
  name: z.string(),
  kind: z.string(),
  title: z.string(),
  why: z.string(),
  relationFromPrevious: relationSchema.nullable(),
  jumpNote: z.string().optional(),
  question: questionSchema.optional(),
});
export type Stop = z.infer<typeof stopSchema>;

export const agentSessionSchema = z.object({
  backend: z.enum(AGENT_BACKENDS),
  sessionId: z.string(),
});
export type AgentSession = z.infer<typeof agentSessionSchema>;

export const tourScopeSchema = z.object({
  kind: z.literal("file"),
  path: z.string(),
});
export type TourScope = z.infer<typeof tourScopeSchema>;

export const tourSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string(),
    repoKey: z.string(),
    graphStamp: z.string(),
    title: z.string(),
    goal: z.string(),
    goalSource: z.enum(["proposal", "student", "file", "review"]),
    scope: tourScopeSchema.optional(),
    createdAt: z.string(),
    agentSession: agentSessionSchema.optional(),
    openCodeSessionId: z.string().optional(),
    stops: z.array(stopSchema),
  })
  .transform(({ openCodeSessionId, ...tour }) => {
    const agentSession =
      tour.agentSession ??
      (openCodeSessionId ? { backend: "opencode" as const, sessionId: openCodeSessionId } : undefined);
    return { ...tour, ...(agentSession ? { agentSession } : {}) };
  });
export type Tour = z.infer<typeof tourSchema>;

export const flowProposalSchema = z.object({
  id: z.string(),
  title: z.string(),
  goal: z.string(),
  startNodeId: z.string(),
  startPath: z.string(),
});
export type FlowProposal = z.infer<typeof flowProposalSchema>;

export const proposalSetSchema = z.object({
  graphStamp: z.string(),
  generatedAt: z.string(),
  flows: z.array(flowProposalSchema),
});
export type ProposalSet = z.infer<typeof proposalSetSchema>;

export const questionAnswerSchema = z.object({
  chosenIndex: z.number().int(),
  correct: z.boolean(),
  skipped: z.boolean().optional(),
});
export type QuestionAnswer = z.infer<typeof questionAnswerSchema>;

export const tourProgressSchema = z.object({
  currentStop: z.number().int(),
  visited: z.array(z.number().int()),
  answers: z.record(z.string(), questionAnswerSchema),
  completed: z.boolean().optional(),
});
export type TourProgress = {
  currentStop: number;
  visited: number[];
  answers: Record<number, QuestionAnswer>;
  completed?: boolean;
};

export const learningPathStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  goal: z.string(),
  startNodeId: z.string(),
  startPath: z.string(),
  tourId: z.string().optional(),
});
export type LearningPathStep = z.infer<typeof learningPathStepSchema>;

export const learningPathSchema = z.object({
  id: z.string(),
  repoKey: z.string(),
  createdAt: z.string(),
  title: z.string(),
  goal: z.string(),
  steps: z.array(learningPathStepSchema).min(2).max(4),
});
export type LearningPath = z.infer<typeof learningPathSchema>;

export const teachBackRecordSchema = z.object({
  response: z.string(),
  feedback: z.string(),
  submittedAt: z.string(),
});
export type TeachBackRecord = z.infer<typeof teachBackRecordSchema>;

export const REVIEW_RESULTS = ["correct", "incorrect", "skipped"] as const;
export const reviewResultSchema = z.enum(REVIEW_RESULTS);
export type ReviewResult = z.infer<typeof reviewResultSchema>;

export const reviewItemSchema = z.object({
  id: z.string(),
  tourId: z.string(),
  stopIndex: z.number().int().nonnegative(),
  nodeId: z.string(),
  box: z.number().int().nonnegative(),
  dueAt: z.string(),
  lapses: z.number().int().nonnegative(),
  createdAt: z.string(),
  lastReviewedAt: z.string().optional(),
  lastResult: reviewResultSchema.optional(),
});
export type ReviewItem = z.infer<typeof reviewItemSchema>;

export const glossaryTermSchema = z.object({
  term: z.string(),
  definition: z.string(),
  path: z.string(),
  line: z.number().int(),
});
export type GlossaryTerm = z.infer<typeof glossaryTermSchema>;

export const glossaryRecordSchema = z.object({
  terms: z.array(glossaryTermSchema),
  generatedAt: z.string(),
});
export type GlossaryRecord = z.infer<typeof glossaryRecordSchema>;

export const glossaryDraftSchema = z.object({
  terms: z.array(glossaryTermSchema),
});
export type GlossaryDraft = z.infer<typeof glossaryDraftSchema>;

// Untrusted agent drafts: shape only; copy limits and rules V1–V12 live in the validator.
export const flowProposalDraftSchema = z.object({
  title: z.string(),
  goal: z.string(),
  startNodeId: z.string(),
});
export const flowProposalsDraftSchema = z.object({
  flows: z.array(flowProposalDraftSchema),
});
export type FlowProposalDraft = z.infer<typeof flowProposalDraftSchema>;
export type FlowProposalsDraft = z.infer<typeof flowProposalsDraftSchema>;

export const tourStopDraftSchema = z.object({
  nodeId: z.string(),
  title: z.string(),
  why: z.string(),
  relationFromPrevious: relationSchema.nullable(),
  jumpNote: z.string().optional(),
  question: questionSchema.optional(),
});
export const tourDraftSchema = z.object({
  title: z.string(),
  goal: z.string(),
  stops: z.array(tourStopDraftSchema),
});
export type TourDraft = z.infer<typeof tourDraftSchema>;

export type GoalSource = Tour["goalSource"];