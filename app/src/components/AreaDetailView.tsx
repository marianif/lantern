import type { AreaKind } from '../model/areas';
import type { IncidentAreaLink } from '../model/areaMap';
import type { AreaCardModel } from '../model/journey';
import { statusLabel, tourLabel } from '../model/syllabus';
import { Icon } from './Icon';
import { AreaLanguageChips, AtlasProvChip, iconForAreaKind } from './Overview';

function AreaProvenance({ provenance }: { provenance: AreaCardModel['provenance'] }) {
  if (provenance === 'agent') return <AtlasProvChip type="narrated" label="agent reading" />;
  if (provenance === 'stale') return <AtlasProvChip type="stale" label="stale reading" />;
  return <AtlasProvChip type="derived" label="derived area" />;
}

function prefersReducedMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true') return true;
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function jumpToSection(id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

interface AreaDetailViewProps {
  card: AreaCardModel;
  areaKind?: AreaKind;
  neighbors?: IncidentAreaLink[];
  onOpenFile: (path: string) => void;
  onOpenMoreFiles: (path: string | null) => void;
  onOpenFlow: (flowId: string) => void;
  onOpenChapter: (chapterId: string) => void;
  onStartTour?: (chapterId: string) => void;
  onAskAgent?: () => void;
  onOpenNeighbor?: (areaId: string) => void;
  onBack?: () => void;
  onViewOnMap?: () => void;
}

/**
 * Area card as a calm dossier: header and provenance first, then How it connects,
 * the real chapter block (Itinerario), flows, and entry points and files last.
 * No stats, no coverage, no invented prose in derived or stale readings.
 */
export function AreaDetailView({
  card,
  areaKind = 'other',
  neighbors = [],
  onOpenFile,
  onOpenMoreFiles,
  onOpenFlow,
  onOpenChapter,
  onStartTour,
  onAskAgent,
  onOpenNeighbor,
  onBack,
  onViewOnMap,
}: AreaDetailViewProps) {
  const chapter = card.chapter;
  const flowsMeta = card.flowsTotal > card.flows.length ? card.flows.length + ' of ' + card.flowsTotal : String(card.flows.length);
  const railTargets: Array<[string, string]> = [
    ['sec-head', 'Overview'],
    ['sec-connect', 'How it connects'],
  ];
  if (chapter) railTargets.push(['sec-chapter', 'Chapter ' + chapter.order]);
  if (card.flows.length > 0) railTargets.push(['sec-flows', 'Flows']);
  if (card.files.length > 0) railTargets.push(['sec-files', 'Files']);
  return (
    <div className="atl-area-page" id="areaPage">
      <div className="atl-area-top area-detail-top">
        <button type="button" className="back-quiet atl-area-back" onClick={onBack} disabled={!onBack}>
          <Icon name="arrowLeft" size={13} /> System map
        </button>
        <div className="atl-area-top-actions">
          {onAskAgent && (
            <button type="button" className="quiet-link" onClick={onAskAgent}>
              <Icon name="sparkle" size={12} /> Ask about this area
            </button>
          )}
          {onViewOnMap && (
            <button type="button" className="quiet-link atl-view-on-map" onClick={onViewOnMap}>
              <Icon name="map" size={12} /> View on map
            </button>
          )}
        </div>
      </div>
      <div className="atl-area-layout">
        <article className="atl-area-article area-detail" id="area-card" data-area={card.areaId} aria-labelledby="area-detail-title">
          <header className="atl-area-head" id="sec-head">
            <div className="eyebrow">
              <span className="dot blue" /> Area · {card.role}
            </div>
            <div className="atl-area-title-row">
              <span className="atl-area-glyph">
                <Icon name={iconForAreaKind(areaKind)} size={16} />
              </span>
              <h1 id="area-detail-title" tabIndex={-1}>
                {card.name}
              </h1>
            </div>
            <div className="atl-area-meta">
              <AreaProvenance provenance={card.provenance} />
              <AreaLanguageChips languages={card.languages} />
            </div>
            {card.provenance === 'agent' ? (
              <>
                {card.brief && <p className="atl-area-brief">{card.brief}</p>}
                {card.goodToKnow && (
                  <div className="atl-area-know">
                    <span className="know-label atl-know-label">Good to know</span>
                    {card.goodToKnow}
                  </div>
                )}
              </>
            ) : card.provenance === 'stale' ? (
              <p className="atl-prov-note stale">
                Reading stale — the agent reading no longer matches the code map, so this card shows code-map facts only. Read the system again for a fresh brief.
              </p>
            ) : (
              <p className="atl-prov-note derived">
                Derived area — path group from the code map. No agent brief, no narrated Good to know.
              </p>
            )}
          </header>

          <section className="atl-area-block" id="sec-connect" aria-labelledby="area-connect-label">
            <h2 className="atl-area-block-title" id="area-connect-label">
              How it connects
            </h2>
            {card.connects && <p className="atl-area-connect-line">{card.connects}</p>}
            {neighbors.length > 0 ? (
              <div className="atl-neighbor-row">
                {neighbors.map((entry) => (
                  <button
                    key={entry.key}
                    type="button"
                    className="atl-neighbor-chip"
                    onClick={() => onOpenNeighbor?.(entry.area.id)}
                    title={
                      (entry.direction === 'out' ? 'Goes to ' : 'Comes from ') +
                      entry.area.name +
                      (entry.link.summary ? ' · ' + entry.link.summary : '')
                    }
                  >
                    <Icon name={entry.direction === 'out' ? 'arrowRight' : 'arrowLeft'} size={11} />
                    {entry.area.name}
                    {!entry.link.graphVerified && <small>agent · unverified</small>}
                  </button>
                ))}
              </div>
            ) : (
              !card.connects && <p className="atl-area-connect-line">No recorded links to other areas.</p>
            )}
          </section>

          {chapter && (
            <section className="atl-chapter-block area-chapter" id="sec-chapter" data-area-group="chapter" aria-labelledby="area-chapter-heading">
              <div className="area-chapter-card">
                <div className="area-chapter-head">
                  <div className="area-chapter-copy">
                    <div className="eyebrow">
                      <span className={`dot ${chapter.derived ? '' : 'blue'}`} /> Chapter {chapter.order}
                      <span className="area-chapter-status">
                        · {statusLabel(chapter.status)}
                        {chapter.derived ? ' · derived' : ''}
                      </span>
                    </div>
                    <h2 id="area-chapter-heading" className="area-chapter-title">
                      Start with the chapter
                    </h2>
                    <p className="area-chapter-objective">{chapter.objective}</p>
                  </div>
                  <div className="area-chapter-actions">
                    <button type="button" className="btn primary" onClick={() => onOpenChapter(chapter.id)}>
                      Open chapter {chapter.order} <Icon name="arrowRight" size={12} />
                    </button>
                    {onStartTour && (
                      <button type="button" className="btn secondary" onClick={() => onStartTour(chapter.id)}>
                        {tourLabel(chapter.status)}
                      </button>
                    )}
                  </div>
                </div>
                {card.concepts.length > 0 && (
                  <div className="area-step-list">
                    {card.concepts.map((concept) => (
                      <button
                        key={concept.id}
                        type="button"
                        className="area-step-row"
                        onClick={() => onOpenChapter(concept.chapterId)}
                      >
                        <span className="area-step-num">{String(concept.position).padStart(2, '0')}</span>
                        <span className="area-step-main">
                          <span className="area-step-title">{concept.title}</span>
                          {concept.description && <span className="area-step-note">{concept.description}</span>}
                        </span>
                        {concept.seen ? (
                          <span className="area-step-seen" title="Seen">
                            <Icon name="check" size={12} />
                          </span>
                        ) : (
                          <Icon name="chevronRight" size={13} />
                        )}
                      </button>
                    ))}
                  </div>
                )}
                <p className="area-chapter-foot">
                  {chapter.seenCount > 0
                    ? chapter.seenCount + ' of ' + chapter.total + ' steps seen · local'
                    : chapter.total + (chapter.total === 1 ? ' step' : ' steps') + ' · read at your pace'}
                  {chapter.derived ? ' · derived from code-map facts' : ''}
                </p>
              </div>
            </section>
          )}

          {card.flows.length > 0 && (
            <section className="atl-area-block" id="sec-flows" data-area-group="flows" aria-labelledby="area-flows-label">
              <h2 className="atl-area-block-title" id="area-flows-label">
                Flows through this area <span className="atl-block-meta">{flowsMeta}</span>
              </h2>
              <div className="atl-row-list">
                {card.flows.map((flow) => (
                  <button key={flow.id} type="button" className="atl-dest-row" onClick={() => onOpenFlow(flow.id)}>
                    <span className="atl-dest-ico">
                      <Icon name="flow" size={14} />
                    </span>
                    <span className="atl-dest-main">
                      <span className="atl-dest-title-line">
                        <span className="atl-dest-title">{flow.title}</span>
                      </span>
                      {flow.goal && <span className="atl-dest-note">{flow.goal}</span>}
                      <span className="atl-dest-meta">
                        {flow.steps} {flow.steps === 1 ? 'step' : 'steps'} · {flow.parts} {flow.parts === 1 ? 'part' : 'parts'}
                      </span>
                    </span>
                    <span className="atl-dest-right">
                      Flow <Icon name="arrowRight" size={11} />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {card.files.length > 0 && (
            <section className="atl-area-block" id="sec-files" data-area-group="files" aria-labelledby="area-files-label">
              <h2 className="atl-area-block-title" id="area-files-label">
                Entry points and files{' '}
                <span className="atl-block-meta">
                  {card.files.length} of {card.filesTotal}
                </span>
              </h2>
              <div className="atl-row-list">
                {card.files.map((file) => (
                  <button key={file.path} type="button" className="atl-dest-row" onClick={() => onOpenFile(file.path)}>
                    <span className="atl-dest-ico">
                      <Icon name="fileText" size={14} />
                    </span>
                    <span className="atl-dest-main">
                      <span className="atl-dest-title-line">
                        <span className="atl-dest-title">{file.name}</span>
                        {file.entry && <span className="entry-tag atl-entry-tag">entry</span>}
                      </span>
                      {file.note && <span className="atl-dest-note">{file.note}</span>}
                      <span className="atl-dest-meta">{file.path}</span>
                    </span>
                    <span className="atl-dest-right">
                      Files <Icon name="arrowRight" size={11} />
                    </span>
                  </button>
                ))}
              </div>
              {card.moreFiles > 0 && (
                <button type="button" className="atl-more-link" onClick={() => onOpenMoreFiles(card.moreFilesTarget)}>
                  {card.moreFiles} more {card.moreFiles === 1 ? 'file' : 'files'} in Files <Icon name="arrowRight" size={11} />
                </button>
              )}
            </section>
          )}
        </article>

        <aside className="atl-area-rail" aria-label="On this page">
          <div className="mini-label">On this page</div>
          {railTargets.map(([id, label]) => (
            <button key={id} type="button" className="atl-rail-link" onClick={() => jumpToSection(id)}>
              {label}
            </button>
          ))}
          <div className="atl-rail-sep" />
          {onViewOnMap && (
            <button type="button" className="btn secondary small" onClick={onViewOnMap}>
              <Icon name="map" size={12} /> View on map
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
