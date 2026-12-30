import { useEffect, useRef, useState } from 'react';
import {
  GitHubBridgeError,
  pluginGitHubCancel,
  pluginGitHubDispatch,
  pluginGitHubLog,
  pluginGitHubBranches,
  pluginGitHubIssue,
  pluginGitHubIssues,
  pluginGitHubOpenPath,
  pluginGitHubOpenRun,
  pluginGitHubPull,
  pluginGitHubPulls,
  pluginGitHubRerun,
  pluginGitHubRun,
  pluginGitHubRuns,
  pluginGitHubStatus,
  pluginGitHubWorkflows,
  pluginStorageDelete,
  pluginStorageGet,
  pluginStorageList,
  pluginCaptureHtml,
  pluginStorageSet,
  pluginWorkspaceAssetBase,
  pluginWorkspaceFiles,
  pluginWorkspaceInfo,
  pluginWorkspaceReadText,
  pluginWorkspaceWriteText,
  prepareLocalPluginUi,
} from '../api/bridge';
import { errorMessage } from '../model/state';
import { PLUGIN_UI_HOST_SOURCE, normalizeSurfacePanel, normalizeSurfaceTitle, normalizeVisualReviewRequest, parsePluginUiMessage, type PluginUiPanel, type VisualReviewRequest } from '../model/pluginUi';
import { collectThemePayload, type PluginThemeName } from '../model/pluginTheme';
import type { InstalledPlugin, PluginCapabilities, PluginDefinition } from '../model/plugins';
import { makeAgentAttachment, type AgentAttachment } from '../model/agent';
import { Icon } from './Icon';

const START_TIMEOUT_MS = 9000;

interface RichPluginSurfaceProps {
  definition: PluginDefinition;
  /** Open repository that owns this plugin's .lantern workspace and data. */
  repoPath: string | null;
  record: InstalledPlugin | null;
  onTitle?: (title: string | null) => void;
  onAgentAttach?: (attachment: AgentAttachment) => void;
  onAgentClear?: (pluginId: string) => void;
  onAgentSkill?: (name: string | null) => void;
  /** Automatic visual review: the plugin captured changed HTML files and wants the Agent to inspect them. */
  onAgentReview?: (request: VisualReviewRequest) => void;
  onWorkspaceChanged?: () => void;
  onPanel?: (panel: PluginUiPanel | null) => void;
  panelEvent?: { id: string; seq: number } | null;
  /** Active workbench theme; its resolved design tokens are pushed to the plugin iframe. */
  theme: PluginThemeName;
}

/**
 * Hosts a local UI plugin in an isolated, sandboxed iframe.
 * The plugin bundle is served from its own protocol origin (never the workbench origin) and
 * talks to Lantern only through validated postMessage events.
 */
export function RichPluginSurface({ definition, repoPath, record, onTitle, onAgentAttach, onAgentClear, onAgentSkill, onAgentReview, onWorkspaceChanged, onPanel, panelEvent, theme }: RichPluginSurfaceProps) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<'preparing' | 'loading' | 'ready' | 'error'>('preparing');
  const [target, setTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onTitleRef = useRef(onTitle);
  const onAgentAttachRef = useRef(onAgentAttach);
  const onAgentClearRef = useRef(onAgentClear);
  const onAgentSkillRef = useRef(onAgentSkill);
  const onAgentReviewRef = useRef(onAgentReview);
  const onWorkspaceChangedRef = useRef(onWorkspaceChanged);
  const onPanelRef = useRef(onPanel);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const specRef = useRef({ definition, pluginDir: record?.path ?? '', repoPath });
  specRef.current = { definition, pluginDir: record?.path ?? '', repoPath };
  const pluginDir = record?.path ?? '';
  const ui = definition.ui ?? '';

  useEffect(() => {
    onTitleRef.current = onTitle;
    onAgentAttachRef.current = onAgentAttach;
    onAgentClearRef.current = onAgentClear;
    onAgentSkillRef.current = onAgentSkill;
    onAgentReviewRef.current = onAgentReview;
    onWorkspaceChangedRef.current = onWorkspaceChanged;
    onPanelRef.current = onPanel;
  }, [onTitle, onAgentAttach, onAgentClear, onAgentSkill, onAgentReview, onWorkspaceChanged, onPanel]);

  useEffect(() => () => {
    onTitleRef.current?.(null);
    onAgentClearRef.current?.(specRef.current.definition.id);
    onPanelRef.current?.(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setPhase('preparing');
    setTarget(null);
    setError(null);
    setTitle(null);
    onTitleRef.current?.(null);
    onPanelRef.current?.(null);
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
      const respond = (payload: { ok: boolean; result?: unknown; error?: string; code?: string; message?: string }) => {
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
      void handlePluginRequest(message.method, message.params, respond);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handlePluginRequest = async (
    method: string,
    params: Record<string, unknown>,
    respond: (payload: { ok: boolean; result?: unknown; error?: string; code?: string; message?: string }) => void,
  ) => {
    const { definition: current } = specRef.current;
    const pluginId = current.id;
    const repoPath = specRef.current.repoPath ?? '';
    const caps: PluginCapabilities = current.capabilities ?? { storage: false, workspace: { read: false, write: false }, github: false, agent: false };
    const requireStorage = () => {
      if (!caps.storage) throw new Error('This plugin did not declare storage access.');
    };
    const requireWorkspaceRead = () => {
      if (!caps.workspace.read) throw new Error('This plugin did not declare workspace read access.');
    };
    const requireWorkspaceWrite = () => {
      if (!caps.workspace.write) throw new Error('This plugin did not declare workspace write access.');
    };
    const requireAgent = () => {
      if (!caps.agent) throw new Error('This plugin did not declare agent context access.');
    };
    const requireGithub = () => {
      if (!caps.github) throw new Error('This plugin did not declare GitHub access.');
    };
    const stringParam = (key: string): string => {
      const value = params[key];
      if (typeof value !== 'string') throw new Error(key + ' must be a string.');
      return value;
    };
    const optionalStringParam = (key: string): string | undefined => {
      const value = params[key];
      if (value === undefined || value === null) return undefined;
      if (typeof value !== 'string') throw new Error(key + ' must be a string.');
      return value;
    };
    const optionalNumberParam = (key: string): number | undefined => {
      const value = params[key];
      if (value === undefined || value === null) return undefined;
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(key + ' must be a number.');
      return value;
    };
    const optionalBooleanParam = (key: string): boolean | undefined => {
      const value = params[key];
      if (value === undefined || value === null) return undefined;
      if (typeof value !== 'boolean') throw new Error(key + ' must be true or false.');
      return value;
    };
    const networkAllowed = current.permissions.network.length > 0;
    const requireRepo = (message = 'Open a repository to use this plugin workspace.') => {
      if (!repoPath) throw new Error(message);
      return repoPath;
    };
    const statusFor = async (extra: Record<string, unknown> = {}) => {
      if (!repoPath) {
        return { granted: false, missing: false, name: null, read: false, write: false, assetBaseUrl: null, scope: 'repository', ...extra };
      }
      const info = await pluginWorkspaceInfo(pluginId, repoPath);
      const assetBaseUrl = info.granted
        ? await pluginWorkspaceAssetBase(pluginId, repoPath, networkAllowed, current.permissions.network)
        : null;
      return {
        granted: info.granted,
        missing: info.missing,
        name: info.name,
        // Report declared capabilities rather than host defaults; the bridge enforces each call.
        read: caps.workspace.read,
        write: caps.workspace.write,
        assetBaseUrl: assetBaseUrl ?? null,
        scope: 'repository',
        ...extra,
      };
    };
    try {
      let result: unknown = null;
      switch (method) {
        case 'storage.get': {
          requireStorage();
          result = await pluginStorageGet(pluginId, requireRepo(), stringParam('key'));
          break;
        }
        case 'storage.set': {
          requireStorage();
          const key = stringParam('key');
          const value = params.value === undefined ? null : params.value;
          await pluginStorageSet(pluginId, requireRepo(), key, value);
          break;
        }
        case 'storage.delete': {
          requireStorage();
          await pluginStorageDelete(pluginId, requireRepo(), stringParam('key'));
          break;
        }
        case 'storage.list': {
          requireStorage();
          result = await pluginStorageList(pluginId, requireRepo());
          break;
        }
        case 'workspace.status': {
          requireWorkspaceRead();
          result = await statusFor();
          break;
        }
        case 'workspace.pick': {
          requireWorkspaceRead();
          throw new Error('Plugin workspaces live inside the open repository at .lantern/<pluginId>; no folder picker is available.');
        }
        case 'workspace.files': {
          requireWorkspaceRead();
          const subpath = params.subpath === undefined ? '' : stringParam('subpath');
          result = await pluginWorkspaceFiles(pluginId, requireRepo(), subpath);
          break;
        }
        case 'workspace.readText': {
          requireWorkspaceRead();
          result = { text: await pluginWorkspaceReadText(pluginId, requireRepo(), stringParam('path')) };
          break;
        }
        case 'workspace.writeText': {
          requireWorkspaceWrite();
          await pluginWorkspaceWriteText(pluginId, requireRepo(), stringParam('path'), stringParam('text'));
          break;
        }
        case 'workspace.assetBase': {
          requireWorkspaceRead();
          const baseUrl = await pluginWorkspaceAssetBase(pluginId, requireRepo(), networkAllowed, current.permissions.network);
          result = { baseUrl: baseUrl ?? null };
          break;
        }
        case 'github.status': {
          requireGithub();
          result = await pluginGitHubStatus(requireRepo('Open a repository to use GitHub.'));
          break;
        }
        case 'github.workflows': {
          requireGithub();
          result = await pluginGitHubWorkflows(requireRepo('Open a repository to use GitHub.'));
          break;
        }
        case 'github.runs': {
          requireGithub();
          const workflow = optionalStringParam('workflow');
          const limit = optionalNumberParam('limit');
          if (limit !== undefined && !Number.isInteger(limit)) throw new Error('limit must be a whole number.');
          result = await pluginGitHubRuns(requireRepo('Open a repository to use GitHub.'), workflow, limit);
          break;
        }
        case 'github.run': {
          requireGithub();
          result = await pluginGitHubRun(requireRepo('Open a repository to use GitHub.'), stringParam('id'));
          break;
        }
        case 'github.log': {
          requireGithub();
          const maxLines = optionalNumberParam('maxLines');
          if (maxLines !== undefined && !Number.isInteger(maxLines)) throw new Error('maxLines must be a whole number.');
          result = await pluginGitHubLog(requireRepo('Open a repository to use GitHub.'), stringParam('id'), {
            jobId: optionalStringParam('jobId'),
            failedOnly: optionalBooleanParam('failedOnly'),
            maxLines,
          });
          break;
        }
        case 'github.dispatch': {
          requireGithub();
          const rawInputs = params.inputs;
          if (rawInputs !== undefined && rawInputs !== null && (typeof rawInputs !== 'object' || Array.isArray(rawInputs))) {
            throw new Error('inputs must be an object of workflow_dispatch values.');
          }
          const inputs: Record<string, string> | undefined = rawInputs === undefined || rawInputs === null ? undefined : Object.fromEntries(Object.entries(rawInputs as Record<string, unknown>).map(([key, value]) => {
            if (typeof value !== 'string') throw new Error('input ' + key + ' must be a string.');
            return [key, value];
          }));
          result = await pluginGitHubDispatch(requireRepo('Open a repository to use GitHub.'), stringParam('workflow'), stringParam('ref'), inputs);
          break;
        }
        case 'github.rerun': {
          requireGithub();
          result = await pluginGitHubRerun(requireRepo('Open a repository to use GitHub.'), stringParam('id'), optionalBooleanParam('failedOnly') ?? false);
          break;
        }
        case 'github.cancel': {
          requireGithub();
          result = await pluginGitHubCancel(requireRepo('Open a repository to use GitHub.'), stringParam('id'));
          break;
        }
        case 'github.openRun': {
          requireGithub();
          result = await pluginGitHubOpenRun(requireRepo('Open a repository to use GitHub.'), stringParam('id'));
          break;
        }
        case 'github.pulls': {
          requireGithub();
          const state = optionalStringParam('state');
          const limit = optionalNumberParam('limit');
          if (limit !== undefined && !Number.isInteger(limit)) throw new Error('limit must be a whole number.');
          const raw = await pluginGitHubPulls(requireRepo('Open a repository to use GitHub.'), state, limit);
          result = { pulls: raw.pulls.map((pull) => ({ ...pull, labels: pull.labels, checks: pull.checks })) };
          break;
        }
        case 'github.pull': {
          requireGithub();
          const number = optionalNumberParam('number');
          if (number === undefined || !Number.isInteger(number)) throw new Error('number must be a whole number.');
          result = await pluginGitHubPull(requireRepo('Open a repository to use GitHub.'), number);
          break;
        }
        case 'github.issues': {
          requireGithub();
          const state = optionalStringParam('state');
          const limit = optionalNumberParam('limit');
          if (limit !== undefined && !Number.isInteger(limit)) throw new Error('limit must be a whole number.');
          result = await pluginGitHubIssues(requireRepo('Open a repository to use GitHub.'), state, limit);
          break;
        }
        case 'github.issue': {
          requireGithub();
          const number = optionalNumberParam('number');
          if (number === undefined || !Number.isInteger(number)) throw new Error('number must be a whole number.');
          result = await pluginGitHubIssue(requireRepo('Open a repository to use GitHub.'), number);
          break;
        }
        case 'github.branches': {
          requireGithub();
          const limit = optionalNumberParam('limit');
          if (limit !== undefined && !Number.isInteger(limit)) throw new Error('limit must be a whole number.');
          result = await pluginGitHubBranches(requireRepo('Open a repository to use GitHub.'), limit);
          break;
        }
        case 'github.openPath': {
          requireGithub();
          result = await pluginGitHubOpenPath(requireRepo('Open a repository to use GitHub.'), stringParam('target'));
          break;
        }
        case 'workspace.captureHtml': {
          requireWorkspaceRead();
          requireWorkspaceWrite();
          const source = stringParam('source');
          const output = stringParam('output');
          const widthParam = optionalNumberParam('width');
          const heightParam = optionalNumberParam('height');
          if (widthParam === undefined || heightParam === undefined || !Number.isInteger(widthParam) || !Number.isInteger(heightParam)) {
            throw new Error('width and height must be whole numbers.');
          }
          result = await pluginCaptureHtml(pluginId, requireRepo(), source, widthParam, heightParam, output);
          break;
        }
        case 'agent.requestVisualReview': {
          requireAgent();
          const parsed = normalizeVisualReviewRequest(params);
          if (parsed.error || !parsed.review) throw new Error(parsed.error ?? 'Visual review request is not valid.');
          if (!onAgentReviewRef.current) throw new Error('Visual review requests are not available.');
          onAgentReviewRef.current(parsed.review);
          break;
        }
        case 'agent.attachContext': {
          requireAgent();
          const rawLabel = params.label;
          const rawText = params.text;
          if (typeof rawLabel !== 'string' || typeof rawText !== 'string') {
            throw new Error('label and text must be strings.');
          }
          const label = rawLabel.replace(/\s+/g, ' ').trim();
          if (!label || label.length > 80) throw new Error('Context labels must be 1–80 characters.');
          if (!rawText.trim()) throw new Error('Context text cannot be empty.');
          const rawKey = typeof params.key === 'string' ? params.key.trim() : '';
          const suffix = (rawKey || label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'selection';
          const attachment = makeAgentAttachment('plugin:' + pluginId + ':' + suffix, label, rawText);
          if (!attachment) throw new Error('Context text cannot be empty.');
          if (!onAgentAttachRef.current) throw new Error('Agent context is not available.');
          onAgentAttachRef.current(attachment);
          break;
        }
        case 'agent.clearContext': {
          requireAgent();
          onAgentClearRef.current?.(pluginId);
          break;
        }
        case 'surface.setPanel': {
          const parsed = normalizeSurfacePanel(params);
          if (parsed.error || !parsed.panel) throw new Error(parsed.error ?? 'Surface panel is not valid.');
          onPanelRef.current?.(parsed.panel);
          break;
        }
        case 'agent.useSkill': {
          // The active surface selects which declared plugin skill guides this chat; injected at session start/switch/compact.
          requireAgent();
          const rawName = params.name;
          if (rawName !== null && rawName !== undefined && typeof rawName !== 'string') {
            throw new Error('name must be a skill name or null.');
          }
          const name = typeof rawName === 'string' ? rawName.trim() : '';
          if (name && !/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) throw new Error('name must be a lowercase skill name.');
          onAgentSkillRef.current?.(name || null);
          break;
        }
        default:
          throw new Error('Unknown plugin method: ' + method);
      }
      respond({ ok: true, result });
    } catch (reason) {
      if (reason instanceof GitHubBridgeError) {
        respond({ ok: false, code: reason.code, message: reason.message, error: reason.message });
        return;
      }
      respond({ ok: false, error: errorMessage(reason) });
    }
  };

  useEffect(() => {
    if (!panelEvent || phase !== 'ready') return;
    iframeRef.current?.contentWindow?.postMessage(
      { source: PLUGIN_UI_HOST_SOURCE, type: 'event', name: 'panel.select', id: panelEvent.id },
      '*',
    );
  }, [panelEvent, phase]);

  // Push the active theme's resolved tokens whenever the iframe is ready and on every theme change.
  // The parent App writes data-theme in its own effect, and child effects run before parent effects,
  // so read computed tokens in a deferred frame instead of synchronously with the theme change.
  useEffect(() => {
    if (phase !== 'ready') return;
    let cancelled = false;
    let frame = 0;
    let retries = 0;
    const send = () => {
      if (cancelled) return;
      const expected = themeRef.current;
      const applied = document.documentElement.dataset.theme;
      // Never post tokens from the previous theme: wait briefly if the DOM has not caught up yet.
      if (applied && applied !== expected && retries < 4) {
        retries += 1;
        frame = window.requestAnimationFrame(send);
        return;
      }
      // Name the payload after the theme the DOM actually applied so name and tokens always agree.
      const name: PluginThemeName = applied === 'dark' || applied === 'light' ? applied : expected;
      const win = iframeRef.current?.contentWindow;
      win?.postMessage(
        { source: PLUGIN_UI_HOST_SOURCE, type: 'event', name: 'theme', theme: collectThemePayload(name) },
        '*',
      );
    };
    frame = window.requestAnimationFrame(send);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, [theme, phase]);

  const sendInit = () => {
    const frame = iframeRef.current;
    frame?.contentWindow?.postMessage(
      {
        source: PLUGIN_UI_HOST_SOURCE,
        type: 'init',
        pluginId: definition.id,
        ui,
        theme: collectThemePayload(themeRef.current),
      },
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
