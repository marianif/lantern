import type { AreaCardModel } from '../model/journey';
import { Icon } from './Icon';
import { LanguageGlyph, languageDisplayName } from './LanguageIcons';
import { ProvChip } from './common';

const ICON_FILE = (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
    <path d="M4 2.5h5l3 3v8H4z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M9 2.5v3h3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
  </svg>
);
const ICON_FLOW = (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
    <circle cx="3" cy="8" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
    <circle cx="13" cy="4" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
    <circle cx="13" cy="12" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
    <path d="M4.5 7.2 11.5 4.7M4.5 8.8l7 2.4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);
const ICON_BOOK = (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
    <path d="M3 3.5c1.8-.6 3.4-.5 5 .5 1.6-1 3.2-1.1 5-.5v9c-1.8-.6-3.4-.5-5 .5-1.6-1-3.2-1.1-5-.5v-9Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M8 4v9" stroke="currentColor" strokeWidth="1.3" />
  </svg>
);

function ProvenanceChip({ provenance }: { provenance: AreaCardModel['provenance'] }) {
  if (provenance === 'agent') return <ProvChip type="narrated" label="agent reading" />;
  if (provenance === 'stale') return <ProvChip type="narrated" label="stale reading" />;
  return <ProvChip type="derived" label="derived area" />;
}

interface AreaDetailViewProps {
  card: AreaCardModel;
  onOpenFile: (path: string) => void;
  onOpenMoreFiles: (path: string | null) => void;
  onOpenFlow: (flowId: string) => void;
  onOpenChapter: (chapterId: string) => void;
}

/** Stage subject for the selected area: brief, how it connects and what is inside. No stats, no coverage. */
export function AreaDetailView({ card, onOpenFile, onOpenMoreFiles, onOpenFlow, onOpenChapter }: AreaDetailViewProps) {
  const hasInside = card.files.length > 0 || card.flows.length > 0 || card.concepts.length > 0;
  const flowsMeta = card.flowsTotal > card.flows.length ? card.flows.length + ' of ' + card.flowsTotal : String(card.flows.length);
  const conceptsMeta = card.conceptsTotal > card.concepts.length
    ? card.concepts.length + ' of ' + card.conceptsTotal
    : String(card.concepts.length);
  return (
    <div className="stage-scroll area-view">
      <article className="panel area-detail" id="area-card" data-area={card.areaId} aria-labelledby="area-detail-title">
        <header className="area-detail-head">
          <div className="eyebrow">
            <span className="dot blue" /> Area · {card.role}
          </div>
          <h1 id="area-detail-title">{card.name}</h1>
          <div className="area-meta">
            <ProvenanceChip provenance={card.provenance} />
            {card.languages.length > 0 && <span className="meta-sep" aria-hidden="true">·</span>}
            {card.languages.map((entry) => (
              <span className="area-tech" key={entry.language}>
                <LanguageGlyph language={entry.language} />
                <span>{languageDisplayName(entry.language)}</span>
              </span>
            ))}
          </div>
        </header>

        <section className="area-block area-about" aria-label="About this area">
          {card.provenance === 'agent' ? (
            <>
              {card.brief && <p className="area-brief">{card.brief}</p>}
              {card.goodToKnow && (
                <div className="area-know">
                  <span className="know-label">Good to know</span>
                  {card.goodToKnow}
                </div>
              )}
            </>
          ) : card.provenance === 'stale' ? (
            <p className="area-derived-note">
              The agent reading is stale — this card shows code-map facts only. Read the system again for a fresh brief.
            </p>
          ) : (
            <p className="area-derived-note">No fresh agent reading for this area — the card shows code-map facts only.</p>
          )}
        </section>

        {card.connects && (
          <section className="area-block" aria-labelledby="area-connect-label">
            <h2 className="area-block-label" id="area-connect-label">How it connects</h2>
            <p className="area-line">{card.connects}</p>
          </section>
        )}

        {hasInside && (
          <section className="area-block" aria-labelledby="area-inside-label">
            <h2 className="area-block-label" id="area-inside-label">What’s inside</h2>

            {card.files.length > 0 && (
              <div className="inside-group" data-inside-group="files">
                <div className="inside-group-head">
                  <h3 className="inside-group-label">Files and entry points</h3>
                  <span className="inside-group-meta">
                    {card.files.length} of {card.filesTotal}
                  </span>
                </div>
                <div className="inside-list">
                  {card.files.map((file) => (
                    <button key={file.path} type="button" className="inside-row" onClick={() => onOpenFile(file.path)}>
                      <span className="inside-row-ico">{ICON_FILE}</span>
                      <span className="inside-row-main">
                        <span className="inside-row-title-line">
                          <span className="inside-row-title">{file.name}</span>
                          {file.entry && <span className="entry-tag">entry</span>}
                        </span>
                        {file.note && <span className="inside-row-note">{file.note}</span>}
                        <span className="inside-row-meta mono">{file.path}</span>
                      </span>
                      <span className="inside-row-dest">
                        Files <Icon name="arrowRight" size={11} />
                      </span>
                    </button>
                  ))}
                </div>
                {card.moreFiles > 0 && (
                  <button type="button" className="inside-more" onClick={() => onOpenMoreFiles(card.moreFilesTarget)}>
                    {card.moreFiles} more {card.moreFiles === 1 ? 'file' : 'files'} in Files <Icon name="arrowRight" size={11} />
                  </button>
                )}
              </div>
            )}

            {card.flows.length > 0 && (
              <div className="inside-group" data-inside-group="flows">
                <div className="inside-group-head">
                  <h3 className="inside-group-label">Flows through this area</h3>
                  <span className="inside-group-meta">{flowsMeta}</span>
                </div>
                <div className="inside-list">
                  {card.flows.map((flow) => (
                    <button key={flow.id} type="button" className="inside-row" onClick={() => onOpenFlow(flow.id)}>
                      <span className="inside-row-ico">{ICON_FLOW}</span>
                      <span className="inside-row-main">
                        <span className="inside-row-title-line">
                          <span className="inside-row-title">{flow.title}</span>
                        </span>
                        {flow.goal && <span className="inside-row-note">{flow.goal}</span>}
                        <span className="inside-row-meta">
                          {flow.steps} {flow.steps === 1 ? 'step' : 'steps'} · {flow.parts} {flow.parts === 1 ? 'part' : 'parts'}
                        </span>
                      </span>
                      <span className="inside-row-dest">
                        Flow <Icon name="arrowRight" size={11} />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {card.concepts.length > 0 && (
              <div className="inside-group" data-inside-group="concepts">
                <div className="inside-group-head">
                  <h3 className="inside-group-label">Concepts and chapters</h3>
                  <span className="inside-group-meta">{conceptsMeta}</span>
                </div>
                <div className="inside-list">
                  {card.concepts.map((concept) => (
                    <button key={concept.id} type="button" className="inside-row" onClick={() => onOpenChapter(concept.chapterId)}>
                      <span className="inside-row-ico">{ICON_BOOK}</span>
                      <span className="inside-row-main">
                        <span className="inside-row-title-line">
                          <span className="inside-row-title">{concept.title}</span>
                          <span className="chapter-tag">Chapter {concept.chapterOrder}</span>
                        </span>
                        {concept.description && <span className="inside-row-note">{concept.description}</span>}
                        <span className="inside-row-meta">
                          {card.name} · concept {concept.position} of {concept.total}
                        </span>
                      </span>
                      <span className="inside-row-dest">
                        Chapter <Icon name="arrowRight" size={11} />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </article>
    </div>
  );
}
