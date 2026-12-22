import type { SystemArea } from '../model/areas';
import type { JourneyModel, JourneyStep } from '../model/journey';
import { Icon } from './Icon';

const KIND_LABEL: Record<JourneyStep['kind'], string> = {
  area: 'Area',
  flow: 'Flow',
  concept: 'Concept',
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

interface JourneySidebarProps {
  area: SystemArea | null;
  inCard: boolean;
  journey: JourneyModel;
  onOpenArea: () => void;
  onFollowStep: (step: JourneyStep) => void;
  onClose: () => void;
}

/**
 * Context compass on Overview and the area card: where you are, and at most three
 * verified next moves. Nothing is tracked, saved or scored; there are no coverage marks.
 */
export function JourneySidebar({ area, inCard, journey, onOpenArea, onFollowStep, onClose }: JourneySidebarProps) {
  const title = area ? area.name : 'Overview';
  const sub = area
    ? area.role + ' · ' + (inCard ? 'open in the stage' : 'selected on the map')
    : 'No area selected · system journey';
  const sourceLabel = journey.source === 'reading' ? 'from agent reading' : 'from code-map facts';
  return (
    <div className="sidebar-inner jrn-inner" aria-label={area ? 'Path compass for ' + area.name : 'System path compass'}>
      <div className="jrn-head">
        <div className="jrn-head-main">
          <span className="jrn-eyebrow">Where you are</span>
          <span className="jrn-title">{title}</span>
          <span className="jrn-sub">{sub}</span>
        </div>
        <button type="button" className="ag-close" onClick={onClose} aria-label="Close sidebar" title="Close sidebar">
          <Icon name="x" size={14} />
        </button>
      </div>
      <div className="jrn-scroll">
        {area && !inCard && (
          <button type="button" className="btn primary small jrn-open-area" onClick={onOpenArea}>
            Open area <Icon name="arrowRight" size={12} />
          </button>
        )}
        <div className="jrn-cmp-head">
          <span className="jrn-cmp-label">What next</span>
          <span className="jrn-source">{sourceLabel}</span>
        </div>
        {journey.steps.length > 0 ? (
          <div className="jrn-steps">
            {journey.steps.map((step, index) => (
              <button
                key={step.id}
                type="button"
                className="jrn-step"
                data-step-kind={step.kind}
                onClick={() => onFollowStep(step)}
              >
                <span className="jrn-step-top">
                  <span className="jrn-step-num">{pad2(index + 1)}</span>
                  <span className={'jrn-kind ' + step.kind}>{KIND_LABEL[step.kind]}</span>
                </span>
                <span className="jrn-step-title">{step.title}</span>
                {step.why && <span className="jrn-step-why">{step.why}</span>}
                <span className="jrn-step-go">
                  {step.actionLabel} <Icon name="arrowRight" size={11} />
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="jrn-empty">Nothing verified to follow from here yet — the map and the area card still hold the facts.</p>
        )}
      </div>
    </div>
  );
}
