import { useEffect, useRef } from 'react';
import type { AgentProviderId, AgentProviderInfo } from '../types';
import { agentProviderDefaultName, agentProviderVersionLabel } from '../model/agent';
import { Icon } from './Icon';

export type AgentProviderChooserReason = 'first-run' | 'missing' | 'manual';

interface AgentProviderChooserProps {
  providers: AgentProviderInfo[];
  reason: AgentProviderChooserReason;
  staleProviderId?: AgentProviderId | null;
  probingId?: AgentProviderId | null;
  error?: { id: AgentProviderId; message: string } | null;
  loadError?: string | null;
  checking?: boolean;
  onChoose: (id: AgentProviderId) => void;
  onCheckAgain: () => void;
  onDismiss: () => void;
}

function providerName(info: AgentProviderInfo): string {
  return info.name?.trim() || agentProviderDefaultName(info.id);
}

function notFoundHint(id: string): string {
  if (id === 'opencode') return 'OpenCode CLI not found on PATH';
  if (id === 'codex') return 'Codex CLI not found on PATH';
  if (id === 'claude') return 'Claude CLI not found on PATH';
  return 'Not found on this machine';
}

/**
 * Startup / manual provider picker. Lists the local agent CLIs found on this machine and asks the
 * person which one Lantern should use; never relies on an implicit default provider.
 */
export function AgentProviderChooser({
  providers,
  reason,
  staleProviderId = null,
  probingId = null,
  error = null,
  loadError = null,
  checking = false,
  onChoose,
  onCheckAgain,
  onDismiss,
}: AgentProviderChooserProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const busyRef = useRef(probingId !== null);
  busyRef.current = probingId !== null;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    dialog?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!busyRef.current) dismissRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'))
        .filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const firstEl = focusable[0];
      const lastEl = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === firstEl || !dialog.contains(active))) {
        event.preventDefault();
        lastEl.focus();
      } else if (!event.shiftKey && (active === lastEl || !dialog.contains(active))) {
        event.preventDefault();
        firstEl.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      previous?.focus?.();
    };
  }, []);

  const present = providers.filter((provider) => provider.present);
  const missing = providers.filter((provider) => !provider.present);
  const staleName = staleProviderId ? agentProviderDefaultName(staleProviderId) : null;
  const busy = probingId !== null;

  return (
    <div
      className="scrim agent-chooser-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onDismiss();
      }}
    >
      <div
        className="agent-chooser"
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-chooser-title"
        aria-describedby="agent-chooser-desc"
        tabIndex={-1}
        ref={dialogRef}
      >
        <div className="agent-chooser-head">
          <div>
            <div className="eyebrow">Agent · ACP</div>
            <h2 id="agent-chooser-title">Choose your agent</h2>
          </div>
          <button
            type="button"
            className="st-close"
            onClick={onDismiss}
            disabled={busy}
            aria-label="Close provider chooser"
            title="Close"
          >
            <Icon name="x" size={15} />
          </button>
        </div>

        <div className="agent-chooser-body">
          <p className="agent-chooser-desc" id="agent-chooser-desc">
            {reason === 'missing' && staleName
              ? staleName + ' is no longer available on this Mac. Choose the local agent Lantern should use instead.'
              : 'Lantern checked which agent CLIs are installed on this Mac. Choose the one it should use; you can change it later in Settings or from the Agent panel.'}
          </p>

          {loadError && (
            <div className="agent-chooser-load-error" role="alert">
              Could not check local providers: {loadError}
            </div>
          )}

          {present.length > 0 ? (
            <div className="agent-chooser-section" aria-label="Providers found on this Mac">
              <div className="agent-chooser-label">Found on this Mac</div>
              <div className="agent-chooser-list">
                {present.map((info) => {
                  const name = providerName(info);
                  const version = agentProviderVersionLabel(info.version);
                  const isProbing = probingId === info.id;
                  const itemError = error && error.id === info.id ? error.message : null;
                  const ready = info.available && info.acp;
                  const status = isProbing
                    ? 'Checking ' + name + ' ACP and installing its adapter if needed…'
                    : itemError
                      ? itemError
                      : ready
                        ? 'ACP ready'
                        : info.available
                          ? info.error ?? 'ACP unavailable in this build'
                          : 'CLI found · ACP adapter installs when you select it';
                  const tone = isProbing ? 'amber pulse' : ready ? 'green' : itemError ? 'red' : 'amber';
                  return (
                    <button
                      key={info.id}
                      type="button"
                      className="agent-chooser-option"
                      data-provider-id={info.id}
                      data-probing={isProbing ? 'true' : undefined}
                      aria-busy={isProbing || undefined}
                      disabled={busy || checking}
                      onClick={() => onChoose(info.id as AgentProviderId)}
                    >
                      <span className="agent-chooser-option-main">
                        <span className="agent-chooser-option-title">
                          <span className={`dot ${tone}`} />
                          <span>{name}</span>
                          {version && !isProbing && <span className="minor-count">{version}</span>}
                        </span>
                        <span className={`agent-chooser-option-desc${itemError ? ' error' : ''}`}>{status}</span>
                        {info.cli && !isProbing && !itemError && (
                          <span className="agent-chooser-option-meta">{info.cli}</span>
                        )}
                      </span>
                      {isProbing ? (
                        <span className="spinner small" aria-hidden="true" />
                      ) : (
                        <span className="agent-chooser-use">Use <Icon name="arrowRight" size={12} /></span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="agent-chooser-empty" role="status">
              <b>No local agent CLI found on this Mac.</b>
              <p>
                Lantern looked for OpenCode, Codex and Claude on PATH and in the usual install folders.
                Install one of them, or point Lantern at its binary, then check again. You can also keep
                using Lantern without an agent — the map, Flow, Git and plugins stay deterministic.
              </p>
            </div>
          )}

          {missing.length > 0 && (
            <div className="agent-chooser-section missing" aria-label="Providers not found">
              <div className="agent-chooser-label">Not found on this Mac</div>
              <div className="agent-chooser-missing-list">
                {missing.map((info) => (
                  <div key={info.id} className="agent-chooser-missing-row" data-provider-id={info.id}>
                    <span className="dot gray" />
                    <span className="name">{providerName(info)}</span>
                    <span className="hint">{notFoundHint(info.id)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="agent-chooser-foot">
          <button type="button" className="btn secondary small" onClick={onCheckAgain} disabled={busy || checking}>
            <Icon name="refresh" size={12} /> {checking ? 'Checking…' : 'Check again'}
          </button>
          <span className="agent-chooser-foot-note">No account or API keys needed — Lantern uses your local CLI.</span>
          <button type="button" className="btn primary small" onClick={onDismiss} disabled={busy}>
            {present.length > 0 ? 'Not now' : 'Continue without agent'}
          </button>
        </div>
      </div>
    </div>
  );
}
