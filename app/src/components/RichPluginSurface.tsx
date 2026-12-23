import { useEffect, useRef, useState } from 'react';
import { prepareLocalPluginUi } from '../api/bridge';
import { errorMessage } from '../model/state';
import { PLUGIN_UI_HOST_SOURCE, normalizeSurfaceTitle, parsePluginUiMessage } from '../model/pluginUi';
import type { InstalledPlugin, PluginDefinition } from '../model/plugins';
import { Icon } from './Icon';

const START_TIMEOUT_MS = 9000;

interface RichPluginSurfaceProps {
  definition: PluginDefinition;
  record: InstalledPlugin | null;
  onTitle?: (title: string | null) => void;
}

/**
 * Hosts a local UI plugin in an isolated, sandboxed iframe.
 * The plugin bundle is served from its own protocol origin (never the workbench origin) and
 * talks to Lantern only through validated postMessage events.
 */
export function RichPluginSurface({ definition, record, onTitle }: RichPluginSurfaceProps) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<'preparing' | 'loading' | 'ready' | 'error'>('preparing');
  const [target, setTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onTitleRef = useRef(onTitle);
  const pluginDir = record?.path ?? '';
  const ui = definition.ui ?? '';

  useEffect(() => {
    onTitleRef.current = onTitle;
  }, [onTitle]);

  useEffect(() => () => { onTitleRef.current?.(null); }, []);

  useEffect(() => {
    let cancelled = false;
    setPhase('preparing');
    setTarget(null);
    setError(null);
    setTitle(null);
    onTitleRef.current?.(null);
    if (!ui) {
      setError('The manifest does not name a UI entry.');
      setPhase('error');
      return;
    }
    if (!pluginDir) {
      setError('The plugin folder is missing. Add it again from Local plugins.');
      setPhase('error');
      return;
    }
    void prepareLocalPluginUi({ pluginDir, ui })
      .then((prepared) => {
        if (cancelled) return;
        setTarget(prepared.url);
        setPhase('loading');
      })
      .catch((reason) => {
        if (cancelled) return;
        setError(errorMessage(reason));
        setPhase('error');
      });
    return () => { cancelled = true; };
  }, [definition.id, pluginDir, ui, attempt]);

  useEffect(() => {
    if (phase !== 'loading' || !target) return;
    const timer = window.setTimeout(() => {
      setError('The plugin interface did not become ready within 9 seconds.');
      setTarget(null);
      setPhase('error');
    }, START_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [phase, target]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = iframeRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const message = parsePluginUiMessage(event.data);
      if (!message) return;
      if (message.kind === 'ready') {
        setPhase((current) => (current === 'loading' ? 'ready' : current));
        return;
      }
      const respond = (payload: { ok: boolean; result?: unknown; error?: string }) => {
        const source = event.source as Window;
        source.postMessage({ source: PLUGIN_UI_HOST_SOURCE, type: 'response', id: message.id, ...payload }, '*');
      };
      if (message.method === 'surface.setTitle') {
        const parsed = normalizeSurfaceTitle(message.params.title);
        if (parsed.error || !parsed.title) {
          respond({ ok: false, error: parsed.error ?? 'Title is not valid.' });
          return;
        }
        setTitle(parsed.title);
        onTitleRef.current?.(parsed.title);
        respond({ ok: true, result: null });
        return;
      }
      respond({ ok: false, error: 'Unknown plugin method: ' + message.method });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const sendInit = () => {
    const frame = iframeRef.current;
    frame?.contentWindow?.postMessage(
      { source: PLUGIN_UI_HOST_SOURCE, type: 'init', pluginId: definition.id, ui },
      '*',
    );
  };

  return (
    <div className="pg-ui-surface" data-plugin-ui-state={phase}>
      {phase !== 'error' && target && (
        <iframe
          ref={iframeRef}
          className="pg-ui-frame"
          src={target}
          title={title ?? definition.name}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          onLoad={sendInit}
        />
      )}
      {(phase === 'preparing' || phase === 'loading') && (
        <div className="pg-ui-overlay" role="status">
          <span className="spinner" aria-hidden="true" /> Starting {definition.name}…
        </div>
      )}
      {phase === 'error' && (
        <div className="pg-ui-error">
          <div className="pg-empty">
            <Icon name="alert" size={16} />
            <div>
              <b>The plugin interface could not start</b>
              {error ?? 'The plugin interface stopped.'}
              <div className="pg-btn-row">
                <button type="button" className="btn secondary small" onClick={() => setAttempt((value) => value + 1)}>
                  <Icon name="refresh" size={12} /> Try again
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
