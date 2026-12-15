import { formatGuideEngine, type AgentBackendId } from "../../../src/shared/backend";

export function GuideModelButton({
  backend,
  model,
  onClick,
}: {
  backend: AgentBackendId;
  model: string;
  onClick: () => void;
}) {
  const label = formatGuideEngine(backend, model);
  return (
    <button
      type="button"
      className="ghost-button model-button"
      title="Change guide model"
      aria-label={`Change guide model. Current: ${label}`}
      onClick={onClick}
    >
      Guide: {label}
    </button>
  );
}
