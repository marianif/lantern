import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { AgentProviderInfo, AgentSessionInfo } from '../types';
import {
  agentCancel,
  agentClose,
  agentLoadSession,
  agentNewSession,
  agentPrompt,
  agentSetConfig,
  agentSetSessionGrants,
  agentStoreGet,
  agentStoreSet,
  subscribeAgentEvents,
} from '../api/bridge';
import {
  applyAgentEvent,
  attachmentFromGuideScope,
  beginAgentUserTurn,
  buildAgentPrompt,
  buildAgentThread,
  createEmptyAgentThread,
  currentModelFor,
  failAgentTurn,
  groupModelOptions,
  mergeToolStatusLabel,
  modelOptionsFor,
  normalizeAgentThread,
  parseInlineAgentText,
  splitAgentMessage,
  type AgentConversationState,
  type AgentEvent,
  type AgentItem,
  type AgentThread,
} from '../model/agent';
import { errorMessage } from '../model/state';
import type { AgentAttachment } from '../model/agent';
import type { PluginSkillState } from '../model/pluginSkills';
import type { GuideScope } from '../model/guide';
import { Icon } from './Icon';

export interface AgentPanelProps {
  active?: boolean;
  repoPath: string;
  repoFiles: string[];
  provider: AgentProviderInfo | null;
  probing: boolean;
  attachment: AgentAttachment | null;
  model: string | null;
  onModelChange: (model: string | null) => void;
  onProbe: () => void;
  onOpenSettings: () => void;
  onOpenFile: (path: string) => void;
  focusSignal?: number;
  pluginContextClear?: { pluginId: string; seq: number } | null;
  /** Plugin-scoped conversation key (e.g. "plugin:flow-canvas"); null/absent is the repository thread. */
  threadScope?: string | null;
  /** Plugin name shown when this is a plugin-scoped conversation. */
  scopeLabel?: string | null;
  /** Loaded plugin skill state for the active plugin conversation. */
  pluginSkill?: PluginSkillState | null;
  /** Granted, writable plugin workspace folder for this conversation (null for repository/read-only chats). */
  threadWorkspacePath?: string | null;
}

export function attachmentFromScope(scope: GuideScope | null): AgentAttachment | null {
  return scope ? attachmentFromGuideScope(scope) : null;
}

function localNotice(items: AgentItem[], tone: 'info' | 'error', text: string): AgentItem[] {
  return [...items, { id: `notice-local-${Date.now()}-${items.length}`, kind: 'notice', tone, text }];
}

const AgentMessageBody = memo(function AgentMessageBody({
  text,
  repoFiles,
  onOpenFile,
}: {
  text: string;
  repoFiles: string[];
  onOpenFile: (path: string) => void;
}) {
  const segments = splitAgentMessage(text);
  return (
    <div className="agent-message-body">
      {segments.map((segment, index) => {
        if (segment.type === 'code') {
          return (
            <pre className="agent-code-block" key={index}>
              <code>{segment.text}</code>
            </pre>
          );
        }
        const tokens = parseInlineAgentText(segment.text, repoFiles);
        return (
          <span className="agent-text-segment" key={index}>
            {tokens.map((token, tokenIndex) => {
              if (token.type === 'code') {
                return (
                  <code className="agent-inline-code" key={tokenIndex}>
                    {token.text}
                  </code>
                );
              }
              if (token.type === 'citation') {
                if (token.resolved && token.path) {
                  return (
                    <button
                      type="button"
                      className="agent-cite verified"
                      key={tokenIndex}
                      onClick={() => onOpenFile(token.path!)}
                      title={`Verified in current repository files · open ${token.path} in Files`}
                    >
                      {token.text}
                    </button>
                  );
                }
                return (
                  <span className="agent-cite unresolved" key={tokenIndex} title="Path not found in the current repository file list">
                    {token.text}
                  </span>
                );
              }
              return <span key={tokenIndex}>{token.text}</span>;
            })}
          </span>
        );
      })}
    </div>
  );
});

export function AgentPanel({
  active = true,
  repoPath,
  repoFiles,
  provider,
  probing,
  attachment,
  model,
  onModelChange,
  onProbe,
  onOpenSettings,
  onOpenFile,
  focusSignal = 0,
  pluginContextClear = null,
  threadScope = null,
  scopeLabel = null,
  pluginSkill = null,
  threadWorkspacePath = null,
}: AgentPanelProps) {
  const ready = Boolean(provider?.available && provider?.acp);
  const [conv, setConv] = useState<AgentConversationState>({ items: [], running: false });
  const [activated, setActivated] = useState(active);
  const pendingEventsRef = useRef<AgentEvent[]>([]);
  const flushTimerRef = useRef<number | null>(null);
  const [selectedModel, setSelectedModel] = useState<string | null>(model);
  const [session, setSession] = useState<AgentSessionInfo | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const [initializing, setInitializing] = useState(false);
  const [persistReady, setPersistReady] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [modelBusy, setModelBusy] = useState(false);
  const [attached, setAttached] = useState<AgentAttachment | null>(null);
  const [input, setInput] = useState('');
  const [retryTick, setRetryTick] = useState(0);
  const conversationSeqRef = useRef(0);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const providerReady = ready;
  const threadScopeKey = threadScope ?? null;
  const workspaceRoot = threadWorkspacePath?.trim() || null;
  const skillPreamble = pluginSkill?.status === 'ready' ? pluginSkill.bundle?.preamble ?? null : null;
  const skillLoading = pluginSkill?.status === 'loading';
  const groups = useMemo(() => groupModelOptions(modelOptionsFor(session)), [session]);
  const effectiveModel = selectedModel ?? currentModelFor(session, null);

  // Flush the latest transcript when switching chat scopes or unmounting, even if the debounce has not fired yet.
  const latestThreadRef = useRef({ items: conv.items as AgentItem[], sessionId: null as string | null, model: null as string | null, persistReady: false });
  latestThreadRef.current = { items: conv.items, sessionId, model: effectiveModel, persistReady };

  // Ask about this area: attach the current object and focus the composer.
  useEffect(() => {
    if (!focusSignal) return;
    if (attachment) setAttached(attachment);
    inputRef.current?.focus();
    // Only a new request should re-attach and focus; attachment changes alone must not steal focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSignal]);

  useEffect(() => {
    if (active) setActivated(true);
  }, [active]);

  // Switching between the repository thread and a plugin-scoped thread cancels the old turn and clears its write grants; the ACP process stays.
  useEffect(() => {
    return () => {
      const activeSession = sessionIdRef.current;
      if (activeSession) {
        void agentCancel(repoPath, activeSession).catch(() => undefined);
        void agentSetSessionGrants(repoPath, activeSession, []).catch(() => undefined);
      }
    };
  }, [repoPath, threadScopeKey]);

  // Only the active writable plugin conversation tells the host which workspace the agent may edit.
  useEffect(() => {
    if (!sessionId) return;
    void agentSetSessionGrants(repoPath, sessionId, workspaceRoot ? [workspaceRoot] : []).catch(() => undefined);
  }, [repoPath, sessionId, workspaceRoot]);

  // A plugin cleared or unmounted its context: drop its attached chip from the composer.
  useEffect(() => {
    if (!pluginContextClear) return;
    const prefix = 'plugin:' + pluginContextClear.pluginId + ':';
    setAttached((prev) => (prev && prev.key.startsWith(prefix) ? null : prev));
  }, [pluginContextClear]);

  const clearPendingEvents = () => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    pendingEventsRef.current = [];
  };

  // Subscribe to normalized ACP events; stream chunks are batched ~33 ms so each token does not re-render the transcript.
  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | null = null;
    const flush = () => {
      flushTimerRef.current = null;
      const currentSession = sessionIdRef.current;
      const pending = pendingEventsRef.current.filter((event) => Boolean(currentSession) && event.sessionId === currentSession);
      pendingEventsRef.current = [];
      if (!pending.length) return;
      setConv((prev) => pending.reduce((state, event) => applyAgentEvent(state, event), prev));
    };
    void subscribeAgentEvents(repoPath, (event) => {
      if (disposed || event.repoPath !== repoPath) return;
      const current = sessionIdRef.current;
      if (!current || event.sessionId !== current) return;
      pendingEventsRef.current.push(event);
      if (flushTimerRef.current === null) flushTimerRef.current = window.setTimeout(flush, 33);
    }).then((cleanup) => {
      if (disposed) cleanup();
      else unsubscribe = cleanup;
    });
    return () => {
      disposed = true;
      if (unsubscribe) unsubscribe();
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingEventsRef.current = [];
    };
  }, [repoPath]);

  // Close this repo's ACP process when the repo changes or the panel unmounts.
  useEffect(() => {
    const currentRepo = repoPath;
    return () => {
      void agentClose(currentRepo).catch(() => undefined);
    };
  }, [repoPath]);

  const persistThread = useCallback(
    (nextItems: AgentItem[], nextSessionId: string | null, nextModel: string | null) => {
      if (!persistReady) return;
      const thread: AgentThread = buildAgentThread(repoPath, nextSessionId, nextModel, nextItems, Date.now(), threadScopeKey);
      void agentStoreSet(repoPath, thread, threadScopeKey).catch(() => undefined);
    },
    [persistReady, repoPath, threadScopeKey],
  );

  // Debounced local thread persistence while streaming or after a turn changes state.
  useEffect(() => {
    if (!persistReady) return undefined;
    const timer = window.setTimeout(() => {
      persistThread(conv.items, sessionId, effectiveModel);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [conv.items, sessionId, effectiveModel, persistReady, persistThread]);

  // Scope changes/unmount flush immediately so a just-finished turn never depends on the debounce timer.
  useEffect(() => {
    return () => {
      const latest = latestThreadRef.current;
      if (!latest.persistReady) return;
      const thread = buildAgentThread(repoPath, latest.sessionId, latest.model, latest.items, Date.now(), threadScopeKey);
      void agentStoreSet(repoPath, thread, threadScopeKey).catch(() => undefined);
    };
  }, [repoPath, threadScopeKey]);

  // Initialize local transcript + ACP session when provider/repo/retry changes.
  useEffect(() => {
    let cancelled = false;
    clearPendingEvents();
    const seq = conversationSeqRef.current + 1;
    conversationSeqRef.current = seq;
    setConv({ items: [], running: false });
    setSelectedModel(model);
    setSession(null);
    setSessionId(null);
    sessionIdRef.current = null;
    setAttached(null);
    setInput('');
    setModelError(null);
    setSessionError(null);
    setPersistReady(false);
    if (!activated) {
      setInitializing(false);
      return () => {
        cancelled = true;
      };
    }
    if (!providerReady) {
      setInitializing(Boolean(provider) && probing);
      return () => {
        cancelled = true;
      };
    }
    setInitializing(true);
    const start = async () => {
      let localItems: AgentItem[] = [];
      let preferredModel: string | null = model;
      let storedSessionId: string | null = null;
      try {
        const raw = await agentStoreGet(repoPath, threadScopeKey);
        const stored = normalizeAgentThread(raw, repoPath, threadScopeKey);
        localItems = stored.items;
        preferredModel = stored.model ?? model;
        storedSessionId = stored.sessionId;
        if (cancelled || conversationSeqRef.current !== seq) return;
        setConv({ items: localItems, running: false });
      } catch {
        // No local transcript is a valid first run.
      }
      const prefer = preferredModel;
      const adopt = (info: AgentSessionInfo, extraNotice: string | null) => {
        if (cancelled || conversationSeqRef.current !== seq) return;
        sessionIdRef.current = info.sessionId;
        setSession(info);
        setSessionId(info.sessionId);
        const actual = currentModelFor(info, prefer);
        setSelectedModel(actual);
        onModelChange(actual);
        if (prefer && actual && prefer !== actual) {
          setModelError(`Model not available in this session; using ${actual}.`);
        }
        if (extraNotice) {
          setConv((prev) => ({ items: localNotice(prev.items, 'info', extraNotice), running: false }));
        }
      };
      try {
        if (storedSessionId) {
          try {
            const info = await agentLoadSession(repoPath, storedSessionId, prefer);
            if (cancelled || conversationSeqRef.current !== seq) return;
            adopt(info, null);
          } catch (loadError) {
            if (cancelled || conversationSeqRef.current !== seq) return;
            const info = await agentNewSession(repoPath, prefer);
            if (cancelled || conversationSeqRef.current !== seq) return;
            adopt(info, `Previous ACP session could not be resumed (${errorMessage(loadError)}). Started a new session; the earlier transcript is kept as history only.`);
          }
        } else {
          const info = await agentNewSession(repoPath, prefer);
          if (cancelled || conversationSeqRef.current !== seq) return;
          adopt(info, null);
        }
        if (!cancelled && conversationSeqRef.current === seq) setPersistReady(true);
      } catch (error) {
        if (cancelled || conversationSeqRef.current !== seq) return;
        setSessionError(errorMessage(error));
        setConv({ items: localItems, running: false });
      } finally {
        if (!cancelled && conversationSeqRef.current === seq) setInitializing(false);
      }
    };
    void start();
    return () => {
      cancelled = true;
    };
    // model is intentionally read as the preferred fallback only when repo/provider/retry changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoPath, threadScopeKey, providerReady, retryTick, activated]);

  useEffect(() => {
    const node = transcriptRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [conv.items, conv.running]);

  const ensureSession = async (): Promise<AgentSessionInfo> => {
    if (session && sessionIdRef.current) return session;
    const info = await agentNewSession(repoPath, selectedModel);
    sessionIdRef.current = info.sessionId;
    setSession(info);
    setSessionId(info.sessionId);
    const actual = currentModelFor(info, selectedModel);
    setSelectedModel(actual);
    onModelChange(actual);
    setPersistReady(true);
    return info;
  };

  const submit = async () => {
    const trimmed = input.trim();
    if (!trimmed || conv.running || !providerReady || initializing || modelBusy || skillLoading) return;
    const attachmentForTurn = attached;
    const seq = conversationSeqRef.current;
    setConv((prev) => beginAgentUserTurn(prev, trimmed, attachmentForTurn));
    setInput('');
    setAttached(null);
    try {
      const active = await ensureSession();
      const promptText = buildAgentPrompt(trimmed, attachmentForTurn, skillPreamble, workspaceRoot);
      await agentPrompt(repoPath, active.sessionId, promptText);
    } catch (error) {
      if (conversationSeqRef.current !== seq) return;
      setConv((prev) => failAgentTurn(prev, 'Could not send prompt: ' + errorMessage(error)));
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  };

  const handleStop = () => {
    const active = sessionIdRef.current;
    if (!active) return;
    void agentCancel(repoPath, active).catch((error) => {
      setConv((prev) => failAgentTurn(prev, 'Could not cancel turn: ' + errorMessage(error)));
    });
  };

  const startNewSession = async () => {
    if (!providerReady || initializing) return;
    clearPendingEvents();
    const seq = conversationSeqRef.current + 1;
    conversationSeqRef.current = seq;
    setInitializing(true);
    setSessionError(null);
    setModelError(null);
    setAttached(null);
    try {
      if (sessionIdRef.current) void agentCancel(repoPath, sessionIdRef.current).catch(() => undefined);
      const info = await agentNewSession(repoPath, effectiveModel);
      if (conversationSeqRef.current !== seq) return;
      sessionIdRef.current = info.sessionId;
      setSession(info);
      setSessionId(info.sessionId);
      setConv({ items: [], running: false });
      const actual = currentModelFor(info, effectiveModel);
      setSelectedModel(actual);
      onModelChange(actual);
      setPersistReady(true);
      void agentStoreSet(repoPath, buildAgentThread(repoPath, info.sessionId, actual, [], Date.now(), threadScopeKey), threadScopeKey).catch(() => undefined);
    } catch (error) {
      if (conversationSeqRef.current !== seq) return;
      setSessionError(errorMessage(error));
    } finally {
      if (conversationSeqRef.current === seq) setInitializing(false);
    }
  };

  const clearSession = async () => {
    if (!providerReady || initializing) return;
    clearPendingEvents();
    const seq = conversationSeqRef.current + 1;
    conversationSeqRef.current = seq;
    const active = sessionIdRef.current;
    if (active) void agentCancel(repoPath, active).catch(() => undefined);
    setConv({ items: [], running: false });
    setSession(null);
    setSessionId(null);
    sessionIdRef.current = null;
    setSessionError(null);
    setModelError(null);
    setAttached(null);
    try {
      await agentClose(repoPath);
    } catch {
      // The process may already be gone; local state is still cleared.
    }
    if (conversationSeqRef.current !== seq) return;
    setPersistReady(true);
    void agentStoreSet(repoPath, createEmptyAgentThread(repoPath, effectiveModel, threadScopeKey), threadScopeKey).catch(() => undefined);
  };

  const handleModelSelect = async (value: string) => {
    setModelError(null);
    setSelectedModel(value);
    onModelChange(value);
    if (!sessionIdRef.current) return;
    setModelBusy(true);
    try {
      const options = await agentSetConfig(repoPath, sessionIdRef.current, 'model', value);
      if (options.length > 0) {
        const nextSession = { ...(session ?? { provider: 'opencode', sessionId: sessionIdRef.current, cwd: repoPath, configOptions: [] }), configOptions: options };
        setSession(nextSession);
        const actual = currentModelFor(nextSession, value);
        if (actual && actual !== value) {
          setSelectedModel(actual);
          onModelChange(actual);
          setModelError(`Model not available in this session; using ${actual}.`);
        }
      }
    } catch (error) {
      setModelError('Could not change model: ' + errorMessage(error));
    } finally {
      setModelBusy(false);
    }
  };

  const attachCurrent = () => {
    if (!attachment) return;
    setAttached(attachment);
    inputRef.current?.focus();
  };

  const useSuggestion = (text: string, attach: boolean) => {
    if (attach && attachment) setAttached(attachment);
    setInput(text);
    inputRef.current?.focus();
  };

  const retryInit = () => {
    setSessionError(null);
    setRetryTick((tick) => tick + 1);
  };

  if (!providerReady) {
    return (
      <aside className="inspector agent-panel" aria-label="Agent panel">
        <div className="agent-off-state">
          <span className="agent-off-icon"><Icon name="code" size={20} /></span>
          {!provider && probing ? (
            <>
              <b>Checking OpenCode ACP…</b>
              <p>Looking for an OpenCode CLI that exposes `opencode acp`.</p>
            </>
          ) : (
            <>
              <b>OpenCode ACP is off</b>
              <p>
                {provider?.error ??
                  'OpenCode CLI was not found, or this build lacks `opencode acp`. Install OpenCode or make it available on PATH.'}
              </p>
              <div className="agent-off-actions">
                <button type="button" className="btn small secondary" onClick={onProbe} disabled={probing}>
                  <Icon name="refresh" size={13} /> {probing ? 'Checking…' : 'Check again'}
                </button>
                <button type="button" className="btn small secondary" onClick={onOpenSettings}>
                  Open Settings
                </button>
              </div>
              <p className="agent-off-note">
                The map, Flow, Stop/Proof, Coverage, the Git area (changes, commits, decisions) and Blast radius stay fully deterministic without an agent.
              </p>
            </>
          )}
        </div>
      </aside>
    );
  }

  const selectValue = effectiveModel ?? '';
  const hasSelectedOption = groups.some((group) => group.options.some((option) => option.value === selectValue));

  return (
    <aside className="inspector agent-panel" aria-label="Agent panel">
      <div className="agent-head">
        <div className="agent-head-top">
          <div className="agent-provider-block">
            <span className="eyebrow">Agent · ACP</span>
            <div className="agent-provider" title={provider?.binary ?? provider?.name ?? 'OpenCode'}>
              <span className={`dot ${initializing ? 'amber' : 'green'}`} />
              <span>{provider?.name ?? 'OpenCode'}</span>
              {provider?.version && <span className="minor-count">{provider.version.replace(/^opencode\s+/i, '')}</span>}
            </div>
            {scopeLabel && <span className="agent-scope-chip" title="This conversation is scoped to the active plugin"><Icon name="book" size={10} /> {scopeLabel} chat</span>}
          </div>
          <div className="agent-actions">
            <button
              type="button"
              className="btn small secondary"
              onClick={() => void startNewSession()}
              disabled={initializing || conv.running}
              title="Start a new ACP session and clear the transcript"
            >
              <Icon name="refresh" size={12} /> New
            </button>
            <button
              type="button"
              className="btn small secondary agent-clear-btn"
              onClick={() => void clearSession()}
              disabled={initializing}
              title="Clear transcript and local thread, close the current ACP session"
            >
              Clear
            </button>
          </div>
        </div>
        <div className="agent-row2">
          <label className="agent-model-label" htmlFor="agent-model-select">
            <span className="visually-hidden">Model</span>
            <select
              id="agent-model-select"
              className="agent-model-select"
              value={selectValue}
              onChange={(event) => void handleModelSelect(event.target.value)}
              disabled={initializing || modelBusy || (groups.length === 0 && !effectiveModel)}
              title={selectValue || 'OpenCode default model'}
            >
              {!selectValue && <option value="">Default model…</option>}
              {selectValue && !hasSelectedOption && <option value={selectValue}>{selectValue}</option>}
              {groups.map((group) => (
                <optgroup label={group.group} key={group.group}>
                  {group.options.map((option) => (
                    <option key={option.value} value={option.value} title={option.value}>
                      {group.group === 'Models' ? option.label : group.group + ' / ' + option.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <span
            className={'readonly-tag' + (workspaceRoot ? ' workspace' : '')}
            title={workspaceRoot
              ? 'Edits are allowed only inside the granted plugin workspace; shell, web and subagent tools stay disabled and repository edits are rejected'
              : 'OpenCode runs in plan mode with shell, edit, web and subagent tools disabled; any remaining permission request is rejected'}
          >
            <Icon name="shield" size={11} /> {workspaceRoot ? 'workspace edit' : 'read-only'}
          </span>
        </div>
        {modelError && <div className="agent-inline-note amber" role="status">{modelError}</div>}
      </div>

      {pluginSkill && pluginSkill.status === 'loading' && (
        <div className="agent-skill-bar loading" role="status">
          <span className="spinner small" aria-hidden="true" />
          <span><b>Plugin skill</b> · loading instructions…</span>
        </div>
      )}
      {pluginSkill && pluginSkill.status === 'error' && (
        <div className="agent-skill-bar error" role="alert" title={pluginSkill.error ?? undefined}>
          <Icon name="alert" size={12} />
          <span><b>Plugin skill unavailable</b> · {pluginSkill.error ?? 'the skill could not be read'}</span>
        </div>
      )}
      {pluginSkill && pluginSkill.status === 'ready' && pluginSkill.bundle && (
        <div className="agent-skill-bar" title={pluginSkill.bundle.skills.map((skill) => skill.path).join(', ')}>
          <span className="sk-mark">S</span>
          <span><b>{pluginSkill.bundle.pluginName} skill</b> · injected in this plugin chat</span>
          <span className="sk-meta">v{pluginSkill.bundle.pluginVersion}</span>
        </div>
      )}
      {conv.running && (
        <div className="agent-turn-state" role="status" aria-live="polite">
          <span className="spinner small" aria-hidden="true" />
          <span><b>OpenCode is working…</b> · turn in progress</span>
        </div>
      )}

      {sessionError && (
        <div className="agent-session-error" role="alert">
          <div>
            <b>Agent session error</b>
            <p>{sessionError}</p>
          </div>
          <button type="button" className="btn small secondary" onClick={retryInit}>
            <Icon name="refresh" size={12} /> Try again
          </button>
        </div>
      )}

      <div className="agent-transcript" role="log" aria-label="Agent conversation" aria-live="polite" ref={transcriptRef}>
        {conv.items.length === 0 && !initializing ? (
          <div className="agent-empty">
            <span className="agent-off-icon"><Icon name="book" size={19} /></span>
            <b>{scopeLabel ? 'Work on ' + scopeLabel + ' with the Agent' : 'Start with the system or the selected object'}</b>
            <p>{scopeLabel
              ? 'This chat is scoped to ' + scopeLabel + '. Selected artifacts arrive as context' + (skillPreamble ? ' and the plugin skill guides the work' : '') + (workspaceRoot
                ? '. Edits are allowed only inside the granted workspace folder; repository writes, shell and web tools stay disabled.'
                : '. The agent stays read-only: shell, edit and web tools are disabled.')
              : 'OpenCode can read and search this repository through ACP. Shell, edit and web tools are disabled in this phase.'}</p>
            <div className="agent-suggestions">
              <button type="button" className="agent-suggestion" onClick={() => useSuggestion('Summarize what this repository does and where reading should start.', false)}>
                Summarize what this repository does
              </button>
              {attachment && (
                <button type="button" className="agent-suggestion" onClick={() => useSuggestion('Explain this object and what it depends on.', true)}>
                  Attach {attachment.label} and explain it
                </button>
              )}
            </div>
          </div>
        ) : (
          conv.items.map((item) => {
            if (item.kind === 'user') {
              return (
                <div className="agent-msg-user" key={item.id}>
                  <p>{item.text}</p>
                  {item.contextLabel && <span className="agent-ctx-chip" title={item.contextLabel}>⌖ Context · {item.contextLabel}</span>}
                </div>
              );
            }
            if (item.kind === 'assistant') {
              return (
                <div className="agent-msg-assistant" key={item.id}>
                  <div className="agent-msg-who"><span className="dot blue" /> <b>{provider?.name ?? 'OpenCode'}</b><span>· agent session</span></div>
                  <AgentMessageBody text={item.text} repoFiles={repoFiles} onOpenFile={onOpenFile} />
                  {item.streaming && <span className="agent-stream-cursor" aria-hidden="true" />}
                </div>
              );
            }
            if (item.kind === 'tool') {
              return (
                <div className="agent-tool-row" key={item.id} title={item.path ?? item.title}>
                  <span className="agent-tool-kind">{item.toolKind}</span>
                  <span className="agent-tool-main">
                    <span className="agent-tool-title">{item.title}</span>
                    {item.path && <span className="agent-tool-path">{item.path.replace(repoPath + '/', '')}</span>}
                  </span>
                  <span className={`agent-tool-status status-${item.status}`}>{mergeToolStatusLabel(item.status)}</span>
                </div>
              );
            }
            if (item.kind === 'permission') {
              return (
                <div className={`agent-permission-row ${item.allowed ? 'allowed' : 'denied'}`} key={item.id} role="status">
                  <span className="agent-permission-icon"><Icon name="shield" size={13} /></span>
                  <span className="agent-permission-main">
                    <b>{item.allowed ? (item.toolKind === 'edit' ? 'Write allowed in granted plugin workspace' : 'Permission allowed') : 'Read-only · write blocked'}</b>
                    <small>{item.title} · {item.reason}</small>
                  </span>
                  <span className={`agent-permission-tag ${item.allowed ? 'allowed' : 'denied'}`}>{item.allowed ? 'allowed' : 'denied'}</span>
                </div>
              );
            }
            return (
              <div className={`agent-notice ${item.tone}`} key={item.id} role={item.tone === 'error' ? 'alert' : 'status'}>
                {item.text}
              </div>
            );
          })
        )}
        {initializing && (
          <div className="agent-loading-row" role="status">
            <span className="spinner small" aria-hidden="true" />
            <span>Opening OpenCode ACP session…</span>
          </div>
        )}
      </div>

      <div className="agent-composer">
        <form className="agent-composer-box" onSubmit={onSubmit}>
          {pluginSkill?.status === 'ready' && pluginSkill.bundle && (
            <span className="agent-skill-chip" title="Plugin skill guidance is included in every prompt in this chat">◆ {pluginSkill.bundle.pluginName} skill</span>
          )}
          {attached && (
            <span className="agent-attached-chip">
              ⌖ Context · {attached.label}
              <button type="button" onClick={() => setAttached(null)} aria-label="Remove attached context" title="Remove attached context">
                <Icon name="x" size={11} />
              </button>
            </span>
          )}
          <textarea
            ref={inputRef}
            className="agent-input"
            rows={2}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder={initializing ? 'Opening OpenCode session…' : scopeLabel ? 'Ask about ' + scopeLabel + '…' : 'Ask OpenCode about this repository…'}
            disabled={initializing || modelBusy}
            aria-label="Message OpenCode"
            title="Enter to send · Shift+Enter for a new line"
          />
          <div className="agent-composer-foot">
            <button
              type="button"
              className="agent-attach-btn"
              onClick={attachCurrent}
              disabled={!attachment || attached?.key === attachment.key || conv.running}
              title={attachment ? `Attach context: ${attachment.label}` : 'No attachable object is selected in this view'}
            >
              + Attach current object
            </button>
            {conv.running ? (
              <button type="button" className="agent-send-btn stop" onClick={handleStop} title="Stop turn (session/cancel)" aria-label="Stop turn">
                <span className="agent-stop-square" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                className="agent-send-btn"
                disabled={!input.trim() || initializing || modelBusy || skillLoading}
                title="Send to OpenCode (Enter)"
                aria-label="Send to OpenCode"
              >
                <Icon name="arrowRight" size={14} />
              </button>
            )}
          </div>
        </form>
        <p className="agent-hint">
          <b>OpenCode ACP</b> · {workspaceRoot ? 'edits only in granted workspace' : 'read-only'} · {workspaceRoot ? 'shell/web tools disabled' : 'shell/edit/web tools disabled'}{scopeLabel ? ' · ' + scopeLabel + ' chat' : ''} · Enter to send · Shift+Enter newline
        </p>
      </div>
    </aside>
  );
}
