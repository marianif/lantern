import type { AreaCardModel } from '../model/journey';
import { statusLabel } from '../model/syllabus';
import { Icon } from './Icon';
import { LanguageGlyph, languageDisplayName } from './LanguageIcons';
import { ProvChip } from './common';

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
  onStartTour?: (chapterId: string) => void;
}

/**
 * Stage subject for the selected area, human-readable first: the chapter comes
 * first and prominent, flows second, entry points and files last. No stats, no coverage.
 */
export function AreaDetailView({ card, onOpenFile, onOpenMoreFiles, onOpenFlow, onOpenChapter, onStartTour }: AreaDetailViewProps) {
  const chapter = card.chapter;
  const flowsMeta = card.flowsTotal > card.flows.length ? card.flows.length + ' of ' + card.flowsTotal : String(card.flows.length);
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

        {chapter && (
          <section className="area-block area-chapter" data-area-group="chapter" aria-labelledby="area-chapter-heading">
            <div className="area-chapter-card">
              <div className="area-chapter-head">
                <div className="area-chapter-copy">
                  <div className="eyebrow">
                    <span className="dot blue" /> Chapter {chapter.order}
                    <span className="area-chapter-status">· {statusLabel(chapter.status)}</span>
                  </div>
                  <h2 id="area-chapter-heading" className="area-chapter-title">Start with the chapter</h2>
                  <p className="area-chapter-objective">{chapter.objective}</p>
                </div>
                <div className="area-chapter-actions">
                  <button type="button" className="btn primary" onClick={() => onOpenChapter(chapter.id)}>
                    Open chapter {chapter.order} <Icon name="arrowRight" size={12} />
                  </button>
                  {onStartTour && (
                    <button type="button" className="btn secondary" onClick={() => onStartTour(chapter.id)}>
                      Start tour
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
                      <Icon name="chevronRight" size={13} />
                    </button>
                  ))}
                </div>
              )}
              <p className="area-chapter-foot">
                {chapter.seenCount > 0
                  ? chapter.seenCount + ' of ' + chapter.total + ' steps seen · local'
                  : chapter.total + (chapter.total === 1 ? ' step' : ' steps') + ' · read at your pace'}
              </p>
            </div>
          </section>
        )}

        {card.flows.length > 0 && (
          <section className="area-block" data-area-group="flows" aria-labelledby="area-flows-label">
            <div className="inside-group-head">
              <h2 className="area-block-label" id="area-flows-label">Flows through this area</h2>
              <span className="inside-group-meta">{flowsMeta}</span>
            </div>
            <div className="inside-list">
              {card.flows.map((flow) => (
                <button key={flow.id} type="button" className="inside-row" onClick={() => onOpenFlow(flow.id)}>
                  <span className="inside-row-ico"><Icon name="flow" size={14} /></span>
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
          </section>
        )}

        {card.files.length > 0 && (
          <section className="area-block area-entry-block" data-area-group="files" aria-labelledby="area-files-label">
            <div className="inside-group-head">
              <h2 className="area-block-label" id="area-files-label">Entry points and files</h2>
              <span className="inside-group-meta">
                {card.files.length} of {card.filesTotal}
              </span>
            </div>
            <p className="area-entry-hint">For when you want to see the code itself.</p>
            <div className="inside-list">
              {card.files.map((file) => (
                <button key={file.path} type="button" className="inside-row" onClick={() => onOpenFile(file.path)}>
                  <span className="inside-row-ico"><Icon name="fileText" size={14} /></span>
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
          </section>
        )}
      </article>
    </div>
  );
}