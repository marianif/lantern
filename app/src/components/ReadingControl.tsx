import { useEffect, useRef, useState } from 'react';
import type { ReadingDigest, ReadingDigestManifest, ReadingRecord } from '../types';
import { formatNumber } from '../model/format';
import { Icon } from './Icon';

export type ReadingPhase = 'idle' | 'loading' | 'generating';

export function readingModelLabel(model: string): string {
  const vendor = model.split('/')[0] ?? '';
  const name = model.split('/').pop() ?? model;
  const vendorLabel = vendor === 'opencode-go' ? 'OpenCode Go' : vendor === 'opencode' ? 'OpenCode' : vendor;
  return vendorLabel ? `${vendorLabel} / ${name}` : name;
}

export function readingTimeAgo(timestamp: number): string {
  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes + ' min ago';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' h ago';
  const days = Math.floor(hours / 24);
  if (days < 14) return days + (days === 1 ? ' day ago' : ' days ago');
  return new Date(timestamp).toLocaleDateString();
}

export function ReadingManifest({ manifest }: { manifest: ReadingDigestManifest }) {
  const maxCharsLabel = Math.round(manifest.limits.maxChars / 1000) + 'k';
  const tiles: Array<{ value: string; label: string }> = [
    { value: formatNumber(manifest.files), label: 'files' },
    { value: String(manifest.parts), label: 'path groups' },
    { value: String(manifest.dirs), label: 'map dirs' },
    { value: String(manifest.summaries), label: 'outlines' },
    { value: String(manifest.docs), label: 'repo docs' },
    { value: String(manifest.learnings), label: 'learnings' },
    { value: String(manifest.hotspots), label: 'hotspots' },
    { value: formatNumber(manifest.chars), label: 'of ' + maxCharsLabel + ' chars' },
  ];
  return (
    <div className="digest-manifest" aria-label="Trail digest manifest">
      {tiles.map((tile) => (
        <div className="digest-tile" key={tile.label}>
          <b>{tile.value}</b>
          <span>{tile.label}</span>
        </div>
      ))}
      <p className="digest-note">
        Bounded Trail digest: wiring graph facts, <code>trail map</code> clusters/hubs, derived path groups, README/PRODUCT/docs
        excerpts, Trail learnings, entry candidates, hotspots, ranked cache outlines and a real file index.
        {manifest.truncated ? ' The digest hit its bounds and was truncated (file index and lower sections cut first).' : ' Nothing was truncated.'}
      </p>
    </div>
  );
}

export interface ReadingControlProps {
  record: ReadingRecord | null;
  stale: boolean;
  phase: ReadingPhase;
  error: string | null;
  providerName?: string;
  digest: ReadingDigest | null;
  agentReady: boolean;
  graphStamp?: string;
  onGenerateReading: () => void;
  onOpenSettings: () => void;
}

export function ReadingControl({
  record,
  stale,
  phase,
  error,
  providerName = 'OpenCode',
  digest,
  agentReady,
  graphStamp,
  onGenerateReading,
  onOpenSettings,
}: ReadingControlProps) {
  const [open, setOpen] = useState(false);
  const [digestOpen, setDigestOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const busy = phase !== 'idle';
  const manifest = record?.digest ?? digest?.manifest ?? null;
  const triggerGenerate = () => {
    setOpen(false);
    onGenerateReading();
  };
  const pillLabel = busy ? 'Reading…' : record ? (stale ? 'Reading stale' : 'Agent reading') : 'Derived areas';

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="reading-control" ref={rootRef}>
      <button
        type="button"
        className={`reading-pill ${busy ? 'busy' : record ? (stale ? 'stale' : 'agent') : 'derived'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        title="System reading · digest and regeneration"
      >
        <span className={`reading-pill-dot ${busy ? 'busy' : record ? (stale ? 'stale' : 'agent') : 'derived'}`} aria-hidden="true" />
        <span className="rp-label">{pillLabel}</span>
      </button>

      {open && (
        <div className="reading-popover" role="dialog" aria-label="System reading">
          <div className="rp-head">
            <span className="rp-title">System reading</span>
            <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close system reading panel" title="Close">
              <Icon name="x" size={14} />
            </button>
          </div>

          {busy ? (
            <>
              <div className="rp-meta">
                <span className="rb-spinner" aria-hidden="true" />
                <span>Reading the system via {providerName} ACP…</span>
              </div>
              <p className="rp-note">
                {digest
                  ? `Digest ready · ${formatNumber(digest.manifest.chars)} chars · ${formatNumber(digest.manifest.files)} files · ${digest.manifest.summaries} cache outlines · ${digest.manifest.docs} docs`
                  : 'Building the bounded Trail digest first — graph, trail map, cache outlines, docs, learnings.'}
              </p>
            </>
          ) : record ? (
            <>
              <div className="rp-meta">
                <span className="rp-chip agent"><i aria-hidden="true" /> Agent reading</span>
                <span>{readingModelLabel(record.model)} · generated {readingTimeAgo(record.generatedAt)} · {record.reading.areas.length} areas · {record.reading.links.length} links</span>
              </div>
              {stale && (
                <p className="rp-note amber">
                  <b>Reading is stale.</b> The code map changed since this reading was generated
                  {graphStamp ? ` (${record.graphStamp} → ${graphStamp})` : ''}. Areas and links come from the older reading; graph facts are current.
                </p>
              )}
              <div className="rp-actions">
                <button type="button" className="btn small secondary" aria-expanded={digestOpen} onClick={() => setDigestOpen((value) => !value)} disabled={!manifest}>
                  <Icon name="chevronDown" size={12} /> Digest
                </button>
                <button
                  type="button"
                  className="btn small secondary"
                  onClick={triggerGenerate}
                  disabled={!agentReady}
                  title={agentReady ? 'Ask ' + providerName + ' ACP to read the Trail digest again' : providerName + ' ACP is off'}
                >
                  <Icon name="refresh" size={12} /> Read again
                </button>
                {!agentReady && <span className="rp-meta">{providerName} ACP is off</span>}
              </div>
              {error && (
                <div className="reading-error" role="alert">
                  <div><b>Anchored reading unavailable.</b> {error}</div>
                  <button type="button" className="btn small secondary" onClick={triggerGenerate} disabled={!agentReady || busy}>
                    Try again
                  </button>
                </div>
              )}
              {digestOpen && manifest && <ReadingManifest manifest={manifest} />}
            </>
          ) : (
            <>
              <div className="rp-meta">
                <span className="rp-chip derived">Derived areas</span>
                <span>{agentReady ? 'Not narrated · derived map only' : providerName + ' ACP is off · derived map only'}</span>
              </div>
              <p className="rp-note">
                {agentReady
                  ? 'Generate a system reading to replace derived path groups with human areas anchored to real files.'
                  : 'Reading stays deterministic until ' + providerName + ' ACP is available.'}
              </p>
              <div className="rp-actions">
                {agentReady ? (
                  <button type="button" className="btn small primary" onClick={triggerGenerate} disabled={busy}>
                    <Icon name="book" size={13} /> Read system
                  </button>
                ) : (
                  <button type="button" className="btn small secondary" onClick={() => { setOpen(false); onOpenSettings(); }}>
                    <Icon name="settings" size={13} /> Open Settings
                  </button>
                )}
                {manifest && (
                  <button type="button" className="btn small secondary" aria-expanded={digestOpen} onClick={() => setDigestOpen((value) => !value)}>
                    <Icon name="chevronDown" size={12} /> Digest
                  </button>
                )}
              </div>
              {error && (
                <div className="reading-error" role="alert">
                  <div><b>Anchored reading unavailable.</b> {error}</div>
                  <button type="button" className="btn small secondary" onClick={triggerGenerate} disabled={!agentReady || busy}>
                    Try again
                  </button>
                </div>
              )}
              {digestOpen && manifest && <ReadingManifest manifest={manifest} />}
            </>
          )}

          <div className="rp-foot">
            <button type="button" className="link-btn" onClick={() => { setOpen(false); onOpenSettings(); }}>
              Open Settings <Icon name="arrowRight" size={12} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
