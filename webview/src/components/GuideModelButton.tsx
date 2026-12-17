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
  const separator = label.indexOf(" · ");
  const backendLabel = separator >= 0 ? label.slice(0, separator) : label;
  const modelLabel = separator >= 0 ? label.slice(separator + 3) : "";
  return (
    <button
      type="button"
      className="ghost-button model-button"
      title="Change guide model"
      aria-label={`Change guide model. Current: ${label}`}
      onClick={onClick}
    >
      <span className="sr-only">Guide: {label}</span>
      <span className="model-pill-visual" aria-hidden="true">
        <span className="model-live" />
        <span className="model-label">
          <small>Guide</small>
          <strong>{backendLabel}</strong>
        </span>
        {modelLabel ? <code>{modelLabel}</code> : null}
        <span className="model-inline">{label}</span>
      </span>
    </button>
  );
}
