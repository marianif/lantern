import type { SystemArea } from '../model/areas';
import type { JourneyModel, JourneyStep } from '../model/journey';
import { Icon } from './Icon';

const KIND_LABEL: Record<JourneyStep['kind'], string> = {
  area: 'Area',
  flow: 'Flow',
  concept: 'Concept',
};

interface JourneySidebarProps {
  area: SystemArea | null;
  inCard: boolean;
  journey: JourneyModel;
  onOpenArea: () => void;
  onFollowStep: (step: JourneyStep) => void;
  onClose: () => void;
}

/**
 * Path compass on Overview and the area card, in the quiet Atlante language:
 * where you are, and at most three verified next moves with real handlers.
 * Nothing is tracked, saved or scored; there are no coverage marks.
 */
export function JourneySidebar({ area, inCard, journey, onOpenArea, onFollowStep, onClose }: JourneySidebarProps) {
  const title = area ? area.name : 'Overview';
  const sub = area
    ? area.role + ' · ' + (inCard ? 'open in the stage' : 'selected on the map')
    : 'No area selected · system journey';
  const sourceLabel = journey.source === 'reading' ? 'from agent reading' : 'from code-map facts';
  return (
    <div className="sidebar-inner jrn-inner atl-compass" aria-label={area ? 'Path compass for ' + area.name : 'System path compass'}>
      <div className="atl-compass-top">
        <div className="eyebrow">
          <span className="dot amber" /> Where you are
        </div>
        <button type="button" className="atl-icon-btn" onClick={onClose} aria-label="Close sidebar" title="Close sidebar">
          <Icon name="x" size={13} />
        </button>
      </div>
      <div className="atl-compass-scroll">
        <h2 className="atl-compass-title">{title}</h2>
        <p className="atl-compass-sub">{sub}</p>
        {area && !inCard && (
          <button type="button" className="btn primary atl-compass-open jrn-open-area" onClick={onOpenArea}>
            Open area <Icon name="arrowRight" size={13} />
          </button>
        )}
        <div className="atl-compass-section">
          <div className="atl-compass-secline">
            <div className="eyebrow">What next</div>
            <span className="atl-compass-src">{sourceLabel}</span>
          </div>
          {journey.steps.length > 0 ? (
            <div className="atl-compass-steps">
              {journey.steps.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  className="atl-compass-step"
                  data-step-kind={step.kind}
                  onClick={() => onFollowStep(step)}
                >
                  <span className="atl-step-kind-row">
                    <span className="atl-step-kind">{KIND_LABEL[step.kind]}</span>
                  </span>
                  <b className="atl-compass-step-title">{step.title}</b>
                  {step.why && <span className="atl-compass-note">{step.why}</span>}
                  <span className="atl-compass-dest">
                    {step.actionLabel} <Icon name="arrowRight" size={11} />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="atl-compass-empty">Nothing verified to follow from here yet — the map and the area card still hold the facts.</p>
          )}
        </div>
      </div>
    </div>
  );
}
