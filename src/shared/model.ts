export const DEFAULT_GUIDE_MODEL_LABEL = "default model";

/** Human-readable label for a model id: `provider/model#variant` becomes `provider · model#variant`. */
export function formatGuideModel(modelId: string | null | undefined): string {
  const trimmed = (modelId ?? "").trim();
  if (!trimmed) return DEFAULT_GUIDE_MODEL_LABEL;
  const slash = trimmed.indexOf("/");
  if (slash <= 0 || slash === trimmed.length - 1) return trimmed;
  return `${trimmed.slice(0, slash)} · ${trimmed.slice(slash + 1)}`;
}
