import { formatGuideModel } from "../../../src/shared/model";

export function GuideModelButton({ model, onClick }: { model: string; onClick: () => void }) {
  const label = formatGuideModel(model);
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
