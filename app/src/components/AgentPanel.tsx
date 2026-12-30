import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { AgentCommandInfo, AgentHistoryIndex, AgentProviderInfo, AgentSessionInfo } from '../types';
import {
  agentAnswerElicitation,
  agentAnswerPermission,
  agentCancel,
  agentClose,
  agentDeleteSession,
  agentHistoryDelete,
  agentHistoryGet,
  agentHistoryList,
  agentHistorySave,
  agentHistorySetActive,
  agentLoadSession,
  agentNewSession,
  agentPrompt,
  agentSetConfig,
  agentSetSessionGrants,
  subscribeAgentEvents,
} from '../api/bridge';
import {
  agentHistoryGroup,
  agentHistoryScope,
  agentProviderDefaultName,
  agentProviderVersionLabel,
  applyAgentEvent,
  collectPendingPermissions,
  collectPendingQuestions,
  attachmentFromGuideScope,
  beginAgentUserTurn,
  beginVisualReviewTurn,
  buildAgentConversationMeta,
  buildAgentPrompt,
  buildAgentThread,
  commandPaletteQuery,
  configOptionsFor,
  currentConfigValue,
  currentModelFor,
  failAgentTurn,
  filterAgentCommands,
  groupModelOptions,
  modelOptionsFor,
  newAgentConversationId,
  normalizeAgentThread,
  parseAgentProviderId,
  openCodeCommandFor,
  sessionConfigOption,
  type AgentConversationState,
  type AgentEvent,
  type AgentHistoryGroup,
  type AgentItem,
  withConfigValue,
} from '../model/agent';
import { errorMessage } from '../model/state';
import type { AgentAttachment } from '../model/agent';
import type { AgentElicitationAction, AgentPermissionDecision } from '../api/bridge';
import { findPluginSkill, isCompactCommandName, pluginSkillPreamble, pluginSkillSignature, type PluginSkillState } from '../model/pluginSkills';
import type { AgentWorkspaceApi, AgentWorkspaceSnapshot, AgentWorkspaceTarget, DeletedAgentConversation } from '../model/agentWorkspace';
import type { GuideScope } from '../model/guide';
import type { VisualReviewItem, VisualReviewRequest } from '../model/pluginUi';
import { buildVisualReviewPrompt, VISUAL_REVIEW_MAX_ITEMS, VISUAL_REVIEW_MAX_ROUNDS } from '../model/visualReview';
import { Icon } from './Icon';
import { AgentPermissionCard } from './AgentPermissionCard';
import { AgentQuestionCard } from './AgentQuestionCard';
import { AgentTranscriptItems } from './AgentTranscriptItems';

const EMPTY_HISTORY: AgentHistoryIndex = { version: 1, activeId: null, conversations: [] };
const HISTORY_GROUPS: AgentHistoryGroup[] = ['Today', 'Yesterday', 'Previous 7 days', 'Older'];

function formatHistoryStamp(updatedAt: number): string {
  const date = new Date(updatedAt);
  if (agentHistoryGroup(updatedAt) === 'Today') {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function shortHistoryModel(model: string): string {
  const trimmed = model.trim();
  const tail = trimmed.includes('/') ? trimmed.slice(trimmed.lastIndexOf('/') + 1) : trimmed;
  return tail.replace(/-/g, ' ');
}

export interface AgentPanelProps {
  active?: boolean;
  repoPath: string;
  repoFiles: string[];
  providers?: AgentProviderInfo[];
  provider: AgentProviderInfo | null;
  providerId?: string | null;
  providersLoaded?: boolean;
  onProviderChange?: (id: string) => void;
  onChooseProvider?: () => void;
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
  /** Name of the surface skill selected by the plugin UI; null/unknown falls back to the first declared skill. */
  pluginSkillName?: string | null;
  /** Canonical plugin workspace folder for a plugin-scoped chat (null for repository chats and plugin scope without a declared writable workspace). */
  threadWorkspacePath?: string | null;
  /** True when this plugin chat declares a writable plugin workspace (edits stay scoped to it). */
  pluginWorkspaceScoped?: boolean;
  /** Publish conversation/history state for the Agent workspace shell (only while Agent mode is visible). */
  syncWorkspace?: boolean;
  onWorkspaceSync?: (snapshot: AgentWorkspaceSnapshot) => void;
  /** Imperative rail actions exposed to the Agent workspace shell. */
  workspaceApiRef?: { current: AgentWorkspaceApi | null };
  /** Controlled selection target in Agent workspace mode: open this conversation (or a blank draft) in repoPath. */
  workspaceTarget?: AgentWorkspaceTarget | null;
  /** Extra content rendered under the composer box (the working-folder selector in Agent workspace mode). */
  folderSlot?: ReactNode;
  /** Folder name shown in the Agent empty state and composer placeholder when working outside the workbench repository. */
  workspaceFolderName?: string | null;
  /** Canonical folders the user always allows the Agent to read (outside the chat scope). */
  readGrants?: string[];
  /** Persist folders after the user chose "Always allow this folder" on a read permission prompt. */
  onGrantReadFolders?: (folders: string[]) => void;
  /** Automatic visual review requested by the active plugin (Flow canvas captures changed HTML files). */
  visualReview?: { seq: number; request: VisualReviewRequest } | null;
  /** Called once the review request has been queued for the Agent. */
  onVisualReviewConsumed?: (seq: number) => void;
}

export function attachmentFromScope(scope: GuideScope | null): AgentAttachment | null {
  return scope ? attachmentFromGuideScope(scope) : null;
}

function localNotice(items: AgentItem[], tone: 'info' | 'error', text: string): AgentItem[] {
  return [...items, { id: `notice-local-${Date.now()}-${items.length}`, kind: 'notice', tone, text }];
}

function providerDotTone(provider: AgentProviderInfo): string {
  if (provider.available && provider.acp) return 'green';
  if (provider.available || provider.present) return 'amber';
  return 'gray';
}

function providerStatusHint(provider: AgentProviderInfo): string {
  if (provider.available && provider.acp) return 'ACP ready';
  if (provider.available) return provider.error?.trim() || 'ACP support unavailable in this build';
  if (provider.present) return 'CLI found · adapter installs when selected';
  return provider.error?.trim() || 'Not found on this machine';
}

function ProviderOption({
  info,
  current,
  disabled,
  probing = false,
  onSelect,
}: {
  info: AgentProviderInfo;
  current: boolean;
  disabled: boolean;
  probing?: boolean;
  onSelect: () => void;
}) {
  const name = info.name?.trim() || agentProviderDefaultName(info.id);
  const version = agentProviderVersionLabel(info.version);
  return (
    <button
      type="button"
      className="agent-pop-item agent-provider-option"
      data-provider-id={info.id}
      data-probing={probing ? 'true' : undefined}
      aria-pressed={current}
      aria-busy={probing || undefined}
      disabled={disabled}
      onClick={onSelect}
    >
      <span className="agent-provider-option-main">
        <span className="agent-provider-option-title">
          <span className={`dot ${probing ? 'amber pulse' : providerDotTone(info)}`} />
          <span>{name}</span>
          {version && <span className="minor-count">{version}</span>}
        </span>
        <span className="agent-pop-item-desc">
          {probing ? 'Checking ' + name + ' ACP and installing its adapter if needed…' : providerStatusHint(info)}
        </span>
      </span>
      {current && !probing && <span className="agent-pop-check"><Icon name="check" size={13} /></span>}
      {current && probing && <span className="spinner small" aria-hidden="true" />}
    </button>
  );
}

export function AgentPanel({
  active = true,
  repoPath,
  repoFiles,
  providers = [],
  provider,
  providerId = null,
  providersLoaded = true,
  onProviderChange = () => undefined,
  onChooseProvider = () => undefined,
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
  pluginSkillName = null,
  threadWorkspacePath = null,
  pluginWorkspaceScoped = false,
  syncWorkspace = false,
  onWorkspaceSync,
  workspaceApiRef,
  workspaceTarget = null,
  folderSlot = null,
  workspaceFolderName = null,
  readGrants = [],
  onGrantReadFolders = () => undefined,
  visualReview = null,
  onVisualReviewConsumed = () => undefined,
}: AgentPanelProps) {
  const chosenProviderId = parseAgentProviderId(providerId);
  const hasProviderChoice = chosenProviderId !== null;
  const activeProviderId = chosenProviderId ?? 'opencode';
  const providerName = provider?.name?.trim()
    || (chosenProviderId ? agentProviderDefaultName(chosenProviderId) : 'No provider');
  const providerVersion = agentProviderVersionLabel(provider?.version);
  const ready = Boolean(provider?.available && provider?.acp);
  const workspaceRoot = threadWorkspacePath?.trim() || null;
  const pluginScoped = Boolean(pluginWorkspaceScoped);
  const workspaceTargetNonce = workspaceTarget?.nonce ?? 0;
  const targetedWorkspace = workspaceTarget !== null;
  const targetConversationId = workspaceTarget?.conversationId ?? null;
  // Until the init effect has adopted the new target nonce, the composer and tools stay locked so a
  // prompt cannot land in the previous thread during the render before effects run.
  const [initializedTargetNonce, setInitializedTargetNonce] = useState(0);
  const workspaceTargetPending = targetedWorkspace && initializedTargetNonce !== workspaceTargetNonce;
  const defaultModeForScope = (): 'plan' | 'build' => (pluginScoped && workspaceRoot ? 'build' : 'plan');
  type ComposerPopover = 'mode' | 'model' | 'effort';
  const [conv, setConv] = useState<AgentConversationState>({ items: [], running: false });
  const [activated, setActivated] = useState(active);
  const pendingEventsRef = useRef<AgentEvent[]>([]);
  const flushTimerRef = useRef<number | null>(null);
  const [selectedModel, setSelectedModel] = useState<string | null>(model);
  const [selectedEffort, setSelectedEffort] = useState<string | null>(null);
  const [selectedMode, setSelectedMode] = useState<'plan' | 'build'>(() => (pluginScoped && workspaceRoot ? 'build' : 'plan'));
  const [answeringQuestionId, setAnsweringQuestionId] = useState<string | null>(null);
  const [answeringPermissionId, setAnsweringPermissionId] = useState<string | null>(null);
  const [popover, setPopover] = useState<ComposerPopover | null>(null);
  const [providerPopoverOpen, setProviderPopoverOpen] = useState(false);
  const providerButtonRef = useRef<HTMLButtonElement>(null);
  const providerPopRef = useRef<HTMLDivElement>(null);
  const [modelQuery, setModelQuery] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);
  const modelSearchRef = useRef<HTMLInputElement>(null);
  const [session, setSession] = useState<AgentSessionInfo | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const [initializing, setInitializing] = useState(false);
  const openingSession = initializing || workspaceTargetPending;
  const [persistReady, setPersistReady] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configBusy, setConfigBusy] = useState(false);
  const [attached, setAttached] = useState<AgentAttachment | null>(null);
  const [input, setInput] = useState('');
  const [retryTick, setRetryTick] = useState(0);
  const conversationSeqRef = useRef(0);
  const initTargetRef = useRef<string | null>(null);
  const pendingFocusRef = useRef(false);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const commandListRef = useRef<HTMLDivElement>(null);
  const [commands, setCommands] = useState<AgentCommandInfo[]>([]);
  const commandsBySessionRef = useRef<Map<string, AgentCommandInfo[]>>(new Map());
  const [commandIndex, setCommandIndex] = useState(0);
  const [paletteDismissed, setPaletteDismissed] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const conversationIdRef = useRef<string | null>(null);
  const conversationCreatedAtRef = useRef<number | null>(null);
  const [historyIndex, setHistoryIndex] = useState<AgentHistoryIndex>(EMPTY_HISTORY);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyPendingDelete, setHistoryPendingDelete] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const workspaceSyncSigRef = useRef('');
  // Surface skill guidance bookkeeping: the signature already inside the live session's context,
  // persisted with the thread so resumed sessions and app restarts do not resend it.
  const guidanceRef = useRef<{ sessionId: string | null; signature: string | null }>({ sessionId: null, signature: null });
  const skillSignatureRef = useRef<string | null>(null);
  // Automatic visual review queue: captured screenshots wait here until the session is idle.
  const [reviewQueue, setReviewQueue] = useState<VisualReviewItem[]>([]);
  const reviewRoundRef = useRef(0);
  const reviewSendingRef = useRef(false);
  const onVisualReviewConsumedRef = useRef(onVisualReviewConsumed);
  onVisualReviewConsumedRef.current = onVisualReviewConsumed;

  const providerReady = ready;
  const threadScopeKey = threadScope ?? null;
  const historyScope = agentHistoryScope(threadScopeKey, activeProviderId);
  const providerOptions = providers.length > 0 ? providers : provider ? [provider] : [];
  const providerSwitchLocked = conv.running || initializing || switching;
  const skillBundle = pluginSkill?.status === 'ready' ? pluginSkill.bundle ?? null : null;
  const activeSkill = skillBundle ? findPluginSkill(skillBundle, pluginSkillName) : null;
  const skillPreamble = skillBundle && activeSkill ? pluginSkillPreamble(skillBundle, activeSkill.name) : null;
  const skillSignature = skillBundle && activeSkill ? pluginSkillSignature(skillBundle, activeSkill.name) : null;
  const skillLoading = pluginSkill?.status === 'loading';
  const groups = useMemo(() => groupModelOptions(modelOptionsFor(session)), [session]);
  const effectiveModel = selectedModel ?? currentModelFor(session, null);
  const effortOptions = useMemo(() => configOptionsFor(session, 'effort'), [session]);
  const effectiveEffort = selectedEffort ?? currentConfigValue(session, 'effort');
  const effortLabel = effortOptions.find((option) => option.value === effectiveEffort)?.name?.trim() || effectiveEffort || 'Effort';
  const modeOption = sessionConfigOption(session, 'mode');
  const effectiveMode: 'plan' | 'build' = selectedMode;
  const workspaceParts = workspaceRoot ? workspaceRoot.split(/[\\/]/).filter(Boolean) : [];
  const workspaceName = workspaceParts.length ? workspaceParts.slice(-2).join('/') : '';
  const writeScopeName = workspaceRoot ? workspaceName : repoPath.split(/[\\/]/).filter(Boolean).pop() || 'repository';
  const currentModelOption = useMemo(() => {
    const raw = sessionConfigOption(session, 'model')?.options?.find((option) => option.value === effectiveModel);
    return raw?.name?.trim() || effectiveModel || '';
  }, [session, effectiveModel]);
  const modelGroupParts = currentModelOption ? currentModelOption.split(' / ') : [];
  const modelGroupPrefix = modelGroupParts.length > 1 ? modelGroupParts[0] : '';
  const modelDisplayName = modelGroupParts.length > 1 ? modelGroupParts.slice(1).join(' / ') : currentModelOption || 'Default model';
  const modelBadge = /\bgo\b/i.test(modelGroupPrefix) ? 'Go' : /free/i.test(modelGroupPrefix) ? 'Free' : '';

  // Flush the latest transcript when switching chat scopes or unmounting, even if the debounce has not fired yet.
  const latestThreadRef = useRef({
    items: conv.items as AgentItem[],
    sessionId: null as string | null,
    model: null as string | null,
    effort: null as string | null,
    persistReady: false,
    conversationId: null as string | null,
    createdAt: null as number | null,
    skillSignature: null as string | null,
  });
  latestThreadRef.current = {
    items: conv.items,
    sessionId,
    model: effectiveModel,
    effort: effectiveEffort,
    persistReady,
    conversationId: conversationIdRef.current,
    createdAt: conversationCreatedAtRef.current,
    skillSignature: skillSignatureRef.current,
  };
  const rememberSkillSignature = (value: string | null) => {
    skillSignatureRef.current = value;
    latestThreadRef.current.skillSignature = value;
  };

  const paletteQuery = commandPaletteQuery(input);
  const paletteCommands = paletteQuery === null ? [] : filterAgentCommands(commands, paletteQuery);
  const commandPaletteVisible = paletteQuery !== null
    && paletteCommands.length > 0
    && !paletteDismissed
    && !conv.running
    && !initializing
    && !switching
    && !configBusy;
  const activeCommandIndex = paletteCommands.length ? Math.min(commandIndex, paletteCommands.length - 1) : 0;
  const pendingQuestions = useMemo(() => collectPendingQuestions(conv.items), [conv.items]);
  const activeQuestion = pendingQuestions[0] ?? null;
  const pendingPermissions = useMemo(() => collectPendingPermissions(conv.items), [conv.items]);
  const activePermission = pendingPermissions[0] ?? null;
  const hadActiveQuestionRef = useRef(false);
  useEffect(() => {
    if (activeQuestion || activePermission) {
      hadActiveQuestionRef.current = true;
      return;
    }
    if (!hadActiveQuestionRef.current || conv.running) return;
    hadActiveQuestionRef.current = false;
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [activeQuestion, activePermission, conv.running]);

  const answerQuestion = async (
    requestId: string,
    action: AgentElicitationAction,
    content?: Record<string, unknown> | null,
  ) => {
    const active = sessionIdRef.current;
    if (!active) throw new Error('The agent session is not ready.');
    setAnsweringQuestionId(requestId);
    try {
      await agentAnswerElicitation(repoPath, active, requestId, action, content ?? null, activeProviderId);
    } finally {
      setAnsweringQuestionId((current) => (current === requestId ? null : current));
    }
  };

  const answerPermission = async (requestId: string, decision: AgentPermissionDecision) => {
    const active = sessionIdRef.current;
    if (!active) throw new Error('The agent session is not ready.');
    const pending = activePermission && activePermission.item.requestId === requestId ? activePermission.item : null;
    setAnsweringPermissionId(requestId);
    try {
      if (decision !== 'deny' && pending?.promptKind === 'plan_edit') {
        // The host only allows a Plan edit after the session really switched to Build.
        const nextOptions = await agentSetConfig(repoPath, active, 'mode', 'build', activeProviderId);
        setSelectedMode('build');
        setSession((prev) => (prev
          ? { ...prev, configOptions: nextOptions.length ? nextOptions : withConfigValue(prev.configOptions, 'mode', 'build') }
          : prev));
      }
      await agentAnswerPermission(repoPath, active, requestId, decision, activeProviderId);
      if (decision === 'allow_always' && pending?.promptKind === 'read' && pending.folders?.length) {
        onGrantReadFolders(pending.folders);
      }
    } finally {
      setAnsweringPermissionId((current) => (current === requestId ? null : current));
    }
  };

  useEffect(() => {
    if (!commandPaletteVisible) return;
    const node = commandListRef.current?.querySelector('.agent-command-item.is-active');
    if (node && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' });
  }, [commandPaletteVisible, activeCommandIndex, paletteQuery]);

  useEffect(() => {
    if (!historyOpen) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setHistoryOpen(false);
        setHistoryPendingDelete(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [historyOpen]);

  useEffect(() => {
    if (!providerPopoverOpen) return undefined;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && (providerButtonRef.current?.contains(target) || providerPopRef.current?.contains(target))) return;
      setProviderPopoverOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setProviderPopoverOpen(false);
        providerButtonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [providerPopoverOpen]);

  useEffect(() => {
    if (providerSwitchLocked) setProviderPopoverOpen(false);
  }, [providerSwitchLocked]);

  // Ask about this area / chapter: attach the current object and request composer focus.
  useEffect(() => {
    if (!focusSignal) return;
    if (attachment) setAttached(attachment);
    pendingFocusRef.current = true;
    // Only a new request should re-attach and request focus; attachment changes alone must not steal focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSignal]);

  // Focus once the dock is active and the session is not opening (the input is disabled while it opens).
  useEffect(() => {
    if (!pendingFocusRef.current) return undefined;
    const cancel = () => {
      pendingFocusRef.current = false;
    };
    if (!active || openingSession || configBusy) {
      document.addEventListener('pointerdown', cancel, true);
      return () => document.removeEventListener('pointerdown', cancel, true);
    }
    const node = inputRef.current;
    if (!node) return undefined;
    node.focus({ preventScroll: true });
    // Session start can briefly disable the input; clear the request only once focus has settled.
    const verify = window.setTimeout(() => {
      if (document.activeElement === node) pendingFocusRef.current = false;
    }, 300);
    document.addEventListener('pointerdown', cancel, true);
    return () => {
      window.clearTimeout(verify);
      document.removeEventListener('pointerdown', cancel, true);
    };
  }, [active, openingSession, configBusy, focusSignal, providerReady, sessionError]);

  useEffect(() => {
    if (active) setActivated(true);
  }, [active]);

  // Switching of the target, scope or provider cancels the old turn and clears its write grants on the provider that owned that session.
  useEffect(() => {
    return () => {
      const activeSession = sessionIdRef.current;
      if (activeSession) {
        void agentCancel(repoPath, activeSession, activeProviderId).catch(() => undefined);
        void agentSetSessionGrants(repoPath, activeSession, [], activeProviderId).catch(() => undefined);
      }
    };
  }, [repoPath, threadScopeKey, activeProviderId, workspaceTargetNonce]);

  // Keep the session's write scope and mode aligned. Repository chats write inside the repo;
  // plugin chats that declare a workspace stay scoped to that workspace instead.
  useEffect(() => {
    setSelectedMode(defaultModeForScope());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceRoot, repoPath, threadScopeKey, activeProviderId, pluginScoped]);

  useEffect(() => {
    if (!sessionId || !providerReady) return undefined;
    let cancelled = false;
    const writeRoot = pluginScoped ? workspaceRoot : repoPath;
    if (!writeRoot && selectedMode === 'build') {
      setConfigError('The plugin workspace is unavailable; staying in Plan.');
      setSelectedMode('plan');
      return undefined;
    }
    const desired: 'plan' | 'build' = writeRoot && selectedMode === 'build' ? 'build' : 'plan';
    const current = currentConfigValue(session, 'mode');
    setConfigBusy(true);
    const sync = async () => {
      try {
        await agentSetSessionGrants(repoPath, sessionId, writeRoot ? [writeRoot] : [], activeProviderId, readGrants);
        if (cancelled) return;
        if (modeOption && current && current !== desired) {
          await agentSetConfig(repoPath, sessionId, 'mode', desired, activeProviderId);
          if (cancelled) return;
          setSession((prev) => (prev ? { ...prev, configOptions: withConfigValue(prev.configOptions, 'mode', desired) } : prev));
        }
      } catch (error) {
        if (cancelled) return;
        setConfigError('Could not switch session mode: ' + errorMessage(error));
        if (desired === 'build') setSelectedMode('plan');
      } finally {
        if (!cancelled) setConfigBusy(false);
      }
    };
    void sync();
    return () => {
      cancelled = true;
    };
    // session/modeOption are read once to compare the advertised mode; config changes update the session explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoPath, sessionId, workspaceRoot, selectedMode, providerReady, activeProviderId, pluginScoped, readGrants]);

  useEffect(() => {
    if (!popover) return undefined;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && popoverRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-composer-pop]')) return;
      setPopover(null);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPopover(null);
        inputRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [popover]);

  useEffect(() => {
    if (!popover) return;
    if (popover === 'model') {
      requestAnimationFrame(() => modelSearchRef.current?.focus());
      return;
    }
    const first = popoverRef.current?.querySelector<HTMLButtonElement>('.agent-pop-item:not(:disabled)');
    first?.focus();
  }, [popover]);

  useEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    node.style.height = 'auto';
    const maxHeight = 132;
    const next = Math.min(node.scrollHeight, maxHeight);
    node.style.height = next + 'px';
    node.style.overflowY = node.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [input]);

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
      if (event.type === 'commands_update') {
        commandsBySessionRef.current.set(event.sessionId, event.commands);
        if (event.sessionId === sessionIdRef.current) setCommands(event.commands);
        return;
      }
      if (event.type === 'compacted') {
        // Compaction drops the earlier guidance from the session context: resend it with the next prompt.
        if (event.sessionId === sessionIdRef.current) {
          guidanceRef.current = { sessionId: event.sessionId, signature: null };
          rememberSkillSignature(null);
        }
        return;
      }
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

  // Close the active provider's ACP process for this repo when the repo/provider changes or the panel unmounts.
  useEffect(() => {
    const currentRepo = repoPath;
    return () => {
      void agentClose(currentRepo, activeProviderId).catch(() => undefined);
    };
  }, [repoPath, activeProviderId]);

  const saveActiveThread = useCallback(
    async (snapshot: {
      id: string | null;
      createdAt: number | null;
      items: AgentItem[];
      sessionId: string | null;
      model: string | null;
      effort: string | null;
      repoPath: string;
      scope: string | null;
      skillSignature: string | null;
    }): Promise<AgentHistoryIndex | null> => {
      if (!snapshot.id || snapshot.items.length === 0) return null;
      const now = Date.now();
      const createdAt = snapshot.createdAt && snapshot.createdAt > 0 ? snapshot.createdAt : now;
      const thread = buildAgentThread(snapshot.repoPath, snapshot.sessionId, snapshot.model, snapshot.items, now, snapshot.scope, snapshot.effort, activeProviderId, snapshot.skillSignature);
      const meta = buildAgentConversationMeta(snapshot.id, thread, createdAt, now);
      try {
        return await agentHistorySave(snapshot.repoPath, agentHistoryScope(snapshot.scope, activeProviderId), snapshot.id, thread, meta);
      } catch {
        return null;
      }
    },
    [activeProviderId],
  );

  const flushCurrentThread = useCallback(async () => {
    const latest = latestThreadRef.current;
    if (!latest.persistReady || !latest.conversationId || latest.items.length === 0) return;
    const index = await saveActiveThread({
      id: latest.conversationId,
      createdAt: latest.createdAt,
      items: latest.items,
      sessionId: latest.sessionId,
      model: latest.model,
      effort: latest.effort,
      repoPath,
      scope: threadScopeKey,
      skillSignature: latest.skillSignature,
    });
    if (index && conversationIdRef.current === latest.conversationId) setHistoryIndex(index);
  }, [repoPath, threadScopeKey, activeProviderId, saveActiveThread]);

  // Debounced history persistence while streaming or after a turn changes state.
  useEffect(() => {
    if (!persistReady) return undefined;
    const timer = window.setTimeout(() => {
      const id = conversationIdRef.current;
      if (!id || conv.items.length === 0) return;
      void saveActiveThread({
        id,
        createdAt: conversationCreatedAtRef.current,
        items: conv.items,
        sessionId,
        model: effectiveModel,
        effort: effectiveEffort,
        repoPath,
        scope: threadScopeKey,
        skillSignature: latestThreadRef.current.skillSignature,
      }).then((index) => {
        if (index && conversationIdRef.current === id) setHistoryIndex(index);
      });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [conv.items, sessionId, effectiveModel, effectiveEffort, persistReady, conversationId, repoPath, threadScopeKey, activeProviderId, historyScope, workspaceTargetNonce, saveActiveThread]);

  // Scope, target or unmount changes flush immediately so a just-finished turn never depends on the debounce timer.
  useEffect(() => {
    return () => {
      const latest = latestThreadRef.current;
      if (!latest.persistReady || !latest.conversationId || latest.items.length === 0) return;
      const now = Date.now();
      const createdAt = latest.createdAt && latest.createdAt > 0 ? latest.createdAt : now;
      const thread = buildAgentThread(repoPath, latest.sessionId, latest.model, latest.items, now, threadScopeKey, latest.effort, activeProviderId, latest.skillSignature);
      const meta = buildAgentConversationMeta(latest.conversationId, thread, createdAt, now);
      void agentHistorySave(repoPath, historyScope, latest.conversationId, thread, meta).catch(() => undefined);
    };
  }, [repoPath, threadScopeKey, activeProviderId, historyScope, workspaceTargetNonce]);

  // Initialize local history + transcript + ACP session when provider/repo/retry changes.
  useEffect(() => {
    let cancelled = false;
    const initTarget = [repoPath, threadScopeKey, activeProviderId ?? '', String(workspaceTargetNonce ?? '')].join('|');
    const sameTarget = initTargetRef.current === initTarget;
    initTargetRef.current = initTarget;
    setInitializedTargetNonce(workspaceTargetNonce);
    clearPendingEvents();
    const seq = conversationSeqRef.current + 1;
    conversationSeqRef.current = seq;
    guidanceRef.current = { sessionId: null, signature: null };
    rememberSkillSignature(null);
    setConv({ items: [], running: false });
    setSelectedModel(model);
    setSelectedEffort(null);
    setSelectedMode(defaultModeForScope());
    setPopover(null);
    setModelQuery('');
    setConfigBusy(false);
    setSession(null);
    setSessionId(null);
    sessionIdRef.current = null;
    // First activation, provider readiness or retry keep an explicitly attached context (Ask about this chapter/area);
    // switching repository, scope, provider or workspace target resets the composer.
    if (!sameTarget) setAttached(null);
    setInput('');
    setConfigError(null);
    setSessionError(null);
    setPersistReady(false);
    setCommands([]);
    setCommandIndex(0);
    setPaletteDismissed(false);
    setHistoryOpen(false);
    setHistoryError(null);
    setHistoryPendingDelete(null);
    setSwitching(false);
    setConversationId(null);
    conversationIdRef.current = null;
    conversationCreatedAtRef.current = null;
    if (!activated) {
      setInitializing(false);
      return () => {
        cancelled = true;
      };
    }
    if (!providerReady) {
      setInitializing(false);
      return () => {
        cancelled = true;
      };
    }
    commandsBySessionRef.current.clear();
    setInitializing(true);
    const start = async () => {
      let localItems: AgentItem[] = [];
      let preferredModel: string | null = model;
      let preferredEffort: string | null = null;
      let storedSessionId: string | null = null;
      let storedSkillSignature: string | null = null;
      let activeId: string | null = null;
      let createdAt: number | null = null;
      try {
        const index = await agentHistoryList(repoPath, historyScope);
        if (cancelled || conversationSeqRef.current !== seq) return;
        if (targetedWorkspace) {
          // Controlled workspace selection: open the requested thread (or a blank draft) and keep this folder's active pointer in sync.
          const requested = targetConversationId && index.conversations.some((item) => item.id === targetConversationId) ? targetConversationId : null;
          activeId = requested;
          try {
            const synced = await agentHistorySetActive(repoPath, historyScope, requested);
            if (cancelled || conversationSeqRef.current !== seq) return;
            setHistoryIndex({ ...synced, activeId: requested });
          } catch {
            if (cancelled || conversationSeqRef.current !== seq) return;
            setHistoryIndex({ ...index, activeId: requested });
          }
        } else {
          setHistoryIndex(index);
          activeId = index.activeId;
        }
        const activeMeta = activeId ? index.conversations.find((item) => item.id === activeId) ?? null : null;
        if (activeId && activeMeta) {
          const raw = await agentHistoryGet(repoPath, historyScope, activeId);
          if (cancelled || conversationSeqRef.current !== seq) return;
          if (raw) {
            const stored = normalizeAgentThread(raw, repoPath, threadScopeKey);
            localItems = stored.items;
            preferredModel = stored.model ?? model;
            preferredEffort = stored.effort ?? null;
            storedSessionId = stored.sessionId;
            storedSkillSignature = stored.skillSignature ?? null;
            createdAt = activeMeta.createdAt;
          } else {
            activeId = null;
          }
        } else {
          activeId = null;
        }
      } catch {
        // History storage failures should not block a fresh chat; start from the empty state.
        activeId = null;
      }
      if (cancelled || conversationSeqRef.current !== seq) return;
      if (activeId && localItems.length > 0) {
        conversationIdRef.current = activeId;
        conversationCreatedAtRef.current = createdAt ?? Date.now();
        setConversationId(activeId);
        setConv({ items: localItems, running: false });
      } else {
        conversationIdRef.current = null;
        conversationCreatedAtRef.current = null;
        setConversationId(null);
      }
      const prefer = preferredModel;
      const preferEffort = preferredEffort;
      const adopt = (info: AgentSessionInfo, extraNotice: string | null, resumed = false) => {
        if (cancelled || conversationSeqRef.current !== seq) return;
        sessionIdRef.current = info.sessionId;
        guidanceRef.current = { sessionId: info.sessionId, signature: resumed ? storedSkillSignature : null };
        rememberSkillSignature(resumed ? storedSkillSignature : null);
        setSession(info);
        setSessionId(info.sessionId);
        setCommands(commandsBySessionRef.current.get(info.sessionId) ?? []);
        const actual = currentModelFor(info, prefer);
        const actualEffort = currentConfigValue(info, 'effort', preferEffort) ?? currentConfigValue(info, 'effort');
        setSelectedModel(actual);
        onModelChange(actual);
        setSelectedEffort(actualEffort);
        const notes: string[] = [];
        if (prefer && actual && prefer !== actual) notes.push(`Model not available in this session; using ${actual}.`);
        if (preferEffort && actualEffort && preferEffort !== actualEffort) notes.push(`Effort ${preferEffort} is not available in this session; using ${actualEffort}.`);
        setConfigError(notes.length ? notes.join(' ') : null);
        if (extraNotice) {
          setConv((prev) => ({ items: localNotice(prev.items, 'info', extraNotice), running: false }));
        }
      };
      try {
        if (storedSessionId) {
          try {
            const info = await agentLoadSession(repoPath, storedSessionId, prefer, preferEffort, activeProviderId);
            adopt(info, null, true);
          } catch (loadError) {
            if (cancelled || conversationSeqRef.current !== seq) return;
            const info = await agentNewSession(repoPath, prefer, preferEffort, activeProviderId);
            adopt(info, `Previous ACP session could not be resumed (${errorMessage(loadError)}). Started a new session; the earlier transcript is kept as history only.`);
          }
        } else {
          const info = await agentNewSession(repoPath, prefer, preferEffort, activeProviderId);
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
    // workspaceTargetNonce is the only target field that triggers a re-initialization; conversationId may be adopted mid-session without a reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoPath, threadScopeKey, providerReady, retryTick, activated, activeProviderId, historyScope, workspaceTargetNonce]);

  useEffect(() => {
    const node = transcriptRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [conv.items, conv.running]);

  const ensureSession = async (): Promise<AgentSessionInfo> => {
    if (session && sessionIdRef.current) return session;
    const info = await agentNewSession(repoPath, selectedModel, selectedEffort, activeProviderId);
    sessionIdRef.current = info.sessionId;
    guidanceRef.current = { sessionId: info.sessionId, signature: null };
    rememberSkillSignature(null);
    setSession(info);
    setSessionId(info.sessionId);
    const actual = currentModelFor(info, selectedModel);
    setSelectedModel(actual);
    onModelChange(actual);
    setSelectedEffort((prev) => currentConfigValue(info, 'effort', prev));
    setPersistReady(true);
    return info;
  };

  useEffect(() => {
    if (!visualReview) return;
    const incoming = visualReview.request.items;
    setReviewQueue((prev) => {
      const next = prev.slice();
      for (const item of incoming) {
        const index = next.findIndex((entry) => entry.image === item.image && entry.source === item.source);
        if (index >= 0) next[index] = item;
        else next.push(item);
      }
      return next;
    });
    onVisualReviewConsumedRef.current?.(visualReview.seq);
  }, [visualReview]);

  // A new thread or plugin scope drops any queued review and resets the round budget.
  useEffect(() => {
    setReviewQueue([]);
    reviewRoundRef.current = 0;
    reviewSendingRef.current = false;
  }, [repoPath, threadScopeKey]);

  const submit = async () => {
    const trimmed = input.trim();
    if (!trimmed || conv.running || !providerReady || initializing || switching || configBusy || skillLoading || workspaceTargetPending) return;
    // A user prompt supersedes any pending automatic visual review from earlier captures.
    reviewRoundRef.current = 0;
    setReviewQueue([]);
    const advertised = openCodeCommandFor(trimmed, commands);
    const commandName = advertised ? advertised.name : null;
    const attachmentForTurn = commandName ? null : attached;
    const seq = conversationSeqRef.current;
    if (!conversationIdRef.current) {
      const now = Date.now();
      const nextId = newAgentConversationId(now);
      conversationIdRef.current = nextId;
      conversationCreatedAtRef.current = now;
      setConversationId(nextId);
    }
    setConv((prev) => beginAgentUserTurn(prev, trimmed, attachmentForTurn, commandName));
    setInput('');
    setAttached(null);
    setCommandIndex(0);
    setPaletteDismissed(false);
    try {
      const active = await ensureSession();
      const activeSessionId = active.sessionId;
      if (commandName && isCompactCommandName(commandName)) {
        // Compaction drops the earlier guidance from the session context: resend it with the next prompt.
        guidanceRef.current = { sessionId: activeSessionId, signature: null };
        rememberSkillSignature(null);
      }
      const known = guidanceRef.current.sessionId === activeSessionId ? guidanceRef.current.signature : null;
      // Skill guidance travels once at session start, again when the active surface skill changes,
      // and again after compaction; ordinary turns carry no repeated preamble.
      const includeGuidance = !commandName && Boolean(skillPreamble && skillSignature && known !== skillSignature);
      const promptText = commandName
        ? trimmed
        : buildAgentPrompt(trimmed, attachmentForTurn, includeGuidance ? skillPreamble : null, workspaceRoot);
      await agentPrompt(repoPath, activeSessionId, promptText, activeProviderId);
      if (includeGuidance && skillSignature) {
        guidanceRef.current = { sessionId: activeSessionId, signature: skillSignature };
        rememberSkillSignature(skillSignature);
      }
    } catch (error) {
      if (conversationSeqRef.current !== seq) return;
      setConv((prev) => failAgentTurn(prev, 'Could not send prompt: ' + errorMessage(error)));
    }
  };

  // Mandatory visual review: once the session is idle, send the captured screenshots back to the Agent.
  useEffect(() => {
    if (!active || reviewSendingRef.current) return;
    if (!reviewQueue.length) return;
    if (!providerReady || initializing || switching || configBusy || workspaceTargetPending || skillLoading || conv.running) return;
    if (reviewRoundRef.current >= VISUAL_REVIEW_MAX_ROUNDS) {
      setReviewQueue([]);
      return;
    }
    const items = reviewQueue.slice(0, VISUAL_REVIEW_MAX_ITEMS);
    const round = reviewRoundRef.current + 1;
    const promptText = buildVisualReviewPrompt(items, round, VISUAL_REVIEW_MAX_ROUNDS);
    reviewSendingRef.current = true;
    reviewRoundRef.current = round;
    const seq = conversationSeqRef.current;
    if (!conversationIdRef.current) {
      const now = Date.now();
      const nextId = newAgentConversationId(now);
      conversationIdRef.current = nextId;
      conversationCreatedAtRef.current = now;
      setConversationId(nextId);
    }
    setReviewQueue((prev) => prev.filter((entry) => !items.some((item) => item.image === entry.image && item.source === entry.source && item.kind === entry.kind)));
    setConv((prev) => beginVisualReviewTurn(prev, promptText));
    void (async () => {
      try {
        const activeSession = await ensureSession();
        const activeSessionId = activeSession.sessionId;
        const known = guidanceRef.current.sessionId === activeSessionId ? guidanceRef.current.signature : null;
        const includeGuidance = Boolean(skillPreamble && skillSignature && known !== skillSignature);
        const prompt = buildAgentPrompt(promptText, null, includeGuidance ? skillPreamble : null, workspaceRoot);
        await agentPrompt(repoPath, activeSessionId, prompt, activeProviderId);
        if (includeGuidance && skillSignature) {
          guidanceRef.current = { sessionId: activeSessionId, signature: skillSignature };
          rememberSkillSignature(skillSignature);
        }
      } catch (error) {
        if (conversationSeqRef.current === seq) {
          setConv((prev) => failAgentTurn(prev, 'Could not send visual review: ' + errorMessage(error)));
        }
      } finally {
        reviewSendingRef.current = false;
      }
    })();
  }, [active, reviewQueue, conv.running, providerReady, initializing, switching, configBusy, workspaceTargetPending, skillLoading]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (commandPaletteVisible) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const count = paletteCommands.length;
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        setCommandIndex((Math.min(commandIndex, count - 1) + delta + count) % count);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const command = paletteCommands[activeCommandIndex];
        if (command) applyCommand(command);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setPaletteDismissed(true);
        return;
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  };

  const handleStop = () => {
    reviewSendingRef.current = false;
    setReviewQueue([]);
    const active = sessionIdRef.current;
    if (!active) return;
    void agentCancel(repoPath, active, activeProviderId).catch((error) => {
      setConv((prev) => failAgentTurn(prev, 'Could not cancel turn: ' + errorMessage(error)));
    });
  };

  const applyCommand = (command: AgentCommandInfo) => {
    setInput('/' + command.name + ' ');
    setAttached(null);
    setCommandIndex(0);
    setPaletteDismissed(true);
    requestAnimationFrame(() => {
      const node = inputRef.current;
      if (!node) return;
      node.focus();
      const end = node.value.length;
      node.setSelectionRange(end, end);
    });
  };

  const startNewSession = async () => {
    if (!providerReady || initializing || switching) return;
    setHistoryOpen(false);
    setHistoryPendingDelete(null);
    setSwitching(true);
    await flushCurrentThread();
    clearPendingEvents();
    reviewRoundRef.current = 0;
    reviewSendingRef.current = false;
    setReviewQueue([]);
    const seq = conversationSeqRef.current + 1;
    conversationSeqRef.current = seq;
    setInitializing(true);
    setSessionError(null);
    setConfigError(null);
    setConfigBusy(false);
    setPopover(null);
    setModelQuery('');
    setSelectedMode(defaultModeForScope());
    setAttached(null);
    setInput('');
    setCommandIndex(0);
    setPaletteDismissed(false);
    setHistoryError(null);
    const oldSession = sessionIdRef.current;
    if (oldSession) {
      void agentCancel(repoPath, oldSession, activeProviderId).catch(() => undefined);
      void agentSetSessionGrants(repoPath, oldSession, [], activeProviderId).catch(() => undefined);
    }
    try {
      try {
        const index = await agentHistorySetActive(repoPath, historyScope, null);
        if (conversationSeqRef.current === seq) setHistoryIndex(index);
      } catch {
        // The active pointer is best-effort; a fresh chat still starts.
      }
      if (conversationSeqRef.current !== seq) return;
      conversationIdRef.current = null;
      conversationCreatedAtRef.current = null;
      setConversationId(null);
      setConv({ items: [], running: false });
      setSession(null);
      setSessionId(null);
      sessionIdRef.current = null;
      setCommands([]);
      const info = await agentNewSession(repoPath, effectiveModel, effectiveEffort, activeProviderId);
      if (conversationSeqRef.current !== seq) return;
      sessionIdRef.current = info.sessionId;
      guidanceRef.current = { sessionId: info.sessionId, signature: null };
      rememberSkillSignature(null);
      setSession(info);
      setSessionId(info.sessionId);
      setCommands(commandsBySessionRef.current.get(info.sessionId) ?? []);
      const actual = currentModelFor(info, effectiveModel);
      setSelectedModel(actual);
      onModelChange(actual);
      setSelectedEffort(currentConfigValue(info, 'effort', effectiveEffort));
      setPersistReady(true);
    } catch (error) {
      if (conversationSeqRef.current !== seq) return;
      setSessionError(errorMessage(error));
    } finally {
      if (conversationSeqRef.current === seq) {
        setInitializing(false);
        setSwitching(false);
      }
    }
  };

  const resetBlankConversation = async (closeProcess: boolean) => {
    clearPendingEvents();
    const seq = conversationSeqRef.current + 1;
    conversationSeqRef.current = seq;
    const active = sessionIdRef.current;
    if (active) {
      void agentCancel(repoPath, active, activeProviderId).catch(() => undefined);
      void agentSetSessionGrants(repoPath, active, [], activeProviderId).catch(() => undefined);
    }
    conversationIdRef.current = null;
    conversationCreatedAtRef.current = null;
    setConversationId(null);
    setConv({ items: [], running: false });
    setSession(null);
    setSessionId(null);
    sessionIdRef.current = null;
    guidanceRef.current = { sessionId: null, signature: null };
    rememberSkillSignature(null);
    setSessionError(null);
    setConfigError(null);
    setConfigBusy(false);
    setPopover(null);
    setModelQuery('');
    setSelectedMode(defaultModeForScope());
    setAttached(null);
    setInput('');
    setCommands([]);
    setCommandIndex(0);
    setPaletteDismissed(false);
    setHistoryOpen(false);
    setHistoryPendingDelete(null);
    if (closeProcess) {
      try {
        await agentClose(repoPath, activeProviderId);
      } catch {
        // The process may already be gone; local state is still cleared.
      }
    }
    if (conversationSeqRef.current !== seq) return;
    setPersistReady(true);
  };

  const clearSession = async () => {
    if (!providerReady || initializing || switching || conv.running) return;
    const id = conversationIdRef.current;
    const liveSession = id ? historyIndex.conversations.find((item) => item.id === id)?.sessionId ?? sessionIdRef.current : sessionIdRef.current;
    try {
      const index = id
        ? await agentHistoryDelete(repoPath, historyScope, id)
        : await agentHistorySetActive(repoPath, historyScope, null);
      setHistoryIndex(index);
      setHistoryError(null);
    } catch (error) {
      setHistoryError(errorMessage(error));
      setSessionError(errorMessage(error));
      return;
    }
    if (liveSession) await agentDeleteSession(repoPath, liveSession, activeProviderId).catch(() => undefined);
    await resetBlankConversation(true);
  };

  const openConversation = async (id: string) => {
    if (!providerReady || initializing || switching || conv.running) return;
    if (id === conversationIdRef.current) {
      setHistoryOpen(false);
      setHistoryPendingDelete(null);
      return;
    }
    setSwitching(true);
    setHistoryError(null);
    setHistoryPendingDelete(null);
    try {
      await flushCurrentThread();
      const raw = await agentHistoryGet(repoPath, historyScope, id);
      if (!raw) throw new Error('That conversation is no longer available.');
      const stored = normalizeAgentThread(raw, repoPath, threadScopeKey);
      if (!stored.items.length) throw new Error('That conversation has no messages.');
      const storedSkillSignature = stored.skillSignature ?? null;
      const meta = historyIndex.conversations.find((item) => item.id === id);
      clearPendingEvents();
      const seq = conversationSeqRef.current + 1;
      conversationSeqRef.current = seq;
      const oldSession = sessionIdRef.current;
      if (oldSession) void agentSetSessionGrants(repoPath, oldSession, [], activeProviderId).catch(() => undefined);
      setInitializing(true);
      setSessionError(null);
      setConfigError(null);
      setConfigBusy(false);
      setPopover(null);
      setModelQuery('');
      setSelectedMode(defaultModeForScope());
      setAttached(null);
      setInput('');
      setCommandIndex(0);
      setPaletteDismissed(false);
      setSession(null);
      setSessionId(null);
      sessionIdRef.current = null;
      setPersistReady(false);
      conversationIdRef.current = id;
      conversationCreatedAtRef.current = meta?.createdAt ?? Date.now();
      setConversationId(id);
      setConv({ items: stored.items, running: false });
      try {
        const index = await agentHistorySetActive(repoPath, historyScope, id);
        if (conversationSeqRef.current === seq) setHistoryIndex(index);
      } catch {
        // Keep the local selection even if the pointer update fails.
      }
      const prefer = stored.model ?? model;
      const preferEffort = stored.effort ?? null;
      const adopt = (info: AgentSessionInfo, extraNotice: string | null, resumed = false) => {
        if (conversationSeqRef.current !== seq) return;
        sessionIdRef.current = info.sessionId;
        guidanceRef.current = { sessionId: info.sessionId, signature: resumed ? storedSkillSignature : null };
        rememberSkillSignature(resumed ? storedSkillSignature : null);
        setSession(info);
        setSessionId(info.sessionId);
        setCommands(commandsBySessionRef.current.get(info.sessionId) ?? []);
        const actual = currentModelFor(info, prefer);
        const actualEffort = currentConfigValue(info, 'effort', preferEffort) ?? currentConfigValue(info, 'effort');
        setSelectedModel(actual);
        onModelChange(actual);
        setSelectedEffort(actualEffort);
        const notes: string[] = [];
        if (prefer && actual && actual !== prefer) notes.push(`Model not available in this session; using ${actual}.`);
        if (preferEffort && actualEffort && preferEffort !== actualEffort) notes.push(`Effort ${preferEffort} is not available in this session; using ${actualEffort}.`);
        setConfigError(notes.length ? notes.join(' ') : null);
        if (extraNotice) {
          setConv((prev) => ({ items: localNotice(prev.items, 'info', extraNotice), running: false }));
        }
      };
      try {
        if (stored.sessionId) {
          try {
            const info = await agentLoadSession(repoPath, stored.sessionId, prefer, preferEffort, activeProviderId);
            adopt(info, null, true);
          } catch (loadError) {
            if (conversationSeqRef.current !== seq) return;
            const info = await agentNewSession(repoPath, prefer, preferEffort, activeProviderId);
            adopt(info, `Previous ACP session could not be resumed (${errorMessage(loadError)}). Started a new session; the earlier transcript is kept as history only.`);
          }
        } else {
          const info = await agentNewSession(repoPath, prefer, preferEffort, activeProviderId);
          adopt(info, null);
        }
        if (conversationSeqRef.current === seq) {
          setPersistReady(true);
          setHistoryOpen(false);
        }
      } catch (error) {
        if (conversationSeqRef.current !== seq) return;
        setSessionError(errorMessage(error));
        setConv({ items: stored.items, running: false });
      } finally {
        if (conversationSeqRef.current === seq) {
          setInitializing(false);
          setSwitching(false);
        }
      }
    } catch (error) {
      setHistoryError(errorMessage(error));
      setSwitching(false);
    }
  };

  const deleteHistoryConversation = async (id: string) => {
    if (initializing || switching) return;
    setHistoryError(null);
    try {
      const meta = historyIndex.conversations.find((item) => item.id === id);
      const sessionToDelete = meta?.sessionId ?? (id === conversationIdRef.current ? sessionIdRef.current : null);
      const index = await agentHistoryDelete(repoPath, historyScope, id);
      setHistoryIndex(index);
      setHistoryPendingDelete(null);
      if (sessionToDelete) await agentDeleteSession(repoPath, sessionToDelete, activeProviderId).catch(() => undefined);
      if (id === conversationIdRef.current) {
        await resetBlankConversation(true);
      }
    } catch (error) {
      setHistoryError(errorMessage(error));
    }
  };

  const deleteConversationForWorkspace = async (id: string): Promise<DeletedAgentConversation | null> => {
    if (!providerReady || initializing || switching) return null;
    const meta = historyIndex.conversations.find((item) => item.id === id) ?? null;
    const wasActive = id === conversationIdRef.current;
    let raw: unknown = null;
    try {
      raw = await agentHistoryGet(repoPath, historyScope, id);
    } catch {
      raw = null;
    }
    setHistoryError(null);
    try {
      const sessionToDelete = meta?.sessionId ?? (wasActive ? sessionIdRef.current : null);
      const index = await agentHistoryDelete(repoPath, historyScope, id);
      setHistoryIndex(index);
      setHistoryPendingDelete(null);
      if (sessionToDelete) await agentDeleteSession(repoPath, sessionToDelete, activeProviderId).catch(() => undefined);
      if (wasActive) await resetBlankConversation(true);
      return raw && meta ? { id, meta, thread: raw, wasActive } : null;
    } catch (error) {
      setHistoryError(errorMessage(error));
      return null;
    }
  };

  const restoreConversationForWorkspace = async (deleted: DeletedAgentConversation) => {
    try {
      await agentHistorySave(repoPath, historyScope, deleted.id, deleted.thread, deleted.meta);
      const index = await agentHistorySetActive(repoPath, historyScope, conversationIdRef.current);
      setHistoryIndex(index);
      setHistoryError(null);
    } catch (error) {
      setHistoryError(errorMessage(error));
    }
  };

  const refreshWorkspaceHistory = async () => {
    if (!providerReady || initializing || switching) return;
    setHistoryError(null);
    setHistoryLoading(true);
    try {
      await flushCurrentThread();
      const index = await agentHistoryList(repoPath, historyScope);
      setHistoryIndex(index);
    } catch (error) {
      setHistoryError(errorMessage(error));
    } finally {
      setHistoryLoading(false);
    }
  };

  const retryHistory = async () => {
    setHistoryError(null);
    setHistoryLoading(true);
    try {
      const index = await agentHistoryList(repoPath, historyScope);
      setHistoryIndex(index);
    } catch (error) {
      setHistoryError(errorMessage(error));
    } finally {
      setHistoryLoading(false);
    }
  };

  const openHistory = async () => {
    if (historyOpen) {
      setHistoryOpen(false);
      setHistoryPendingDelete(null);
      return;
    }
    if (!providerReady || initializing || switching || conv.running) return;
    setHistoryOpen(true);
    setHistoryQuery('');
    setHistoryError(null);
    setHistoryPendingDelete(null);
    setHistoryLoading(true);
    try {
      await flushCurrentThread();
      const index = await agentHistoryList(repoPath, historyScope);
      setHistoryIndex(index);
    } catch (error) {
      setHistoryError(errorMessage(error));
    } finally {
      setHistoryLoading(false);
    }
  };
  const closeComposerPopover = () => {
    setPopover(null);
    inputRef.current?.focus();
  };

  const togglePopover = (kind: ComposerPopover) => {
    setPaletteDismissed(true);
    setModelQuery('');
    setPopover((current) => (current === kind ? null : kind));
  };

  const handleModelSelect = async (value: string) => {
    closeComposerPopover();
    if (value === effectiveModel) return;
    setConfigError(null);
    const previous = effectiveModel;
    setSelectedModel(value);
    onModelChange(value);
    if (!sessionIdRef.current) return;
    setConfigBusy(true);
    try {
      const options = await agentSetConfig(repoPath, sessionIdRef.current, 'model', value, activeProviderId);
      if (options.length > 0) {
        const nextSession = { ...(session ?? { provider: activeProviderId, sessionId: sessionIdRef.current, cwd: repoPath, configOptions: [] }), configOptions: options };
        setSession(nextSession);
        const actual = currentModelFor(nextSession, value);
        if (actual && actual !== value) {
          setSelectedModel(actual);
          onModelChange(actual);
          setConfigError(`Model not available in this session; using ${actual}.`);
        }
        const nextEffort = currentConfigValue(nextSession, 'effort', effectiveEffort);
        if (nextEffort && nextEffort !== effectiveEffort) setSelectedEffort(nextEffort);
      }
    } catch (error) {
      setConfigError('Could not change model: ' + errorMessage(error));
      setSelectedModel(previous);
      onModelChange(previous);
    } finally {
      setConfigBusy(false);
    }
  };

  const handleEffortSelect = async (value: string) => {
    closeComposerPopover();
    if (value === effectiveEffort) return;
    setConfigError(null);
    const previous = effectiveEffort;
    setSelectedEffort(value);
    if (!sessionIdRef.current) return;
    setConfigBusy(true);
    try {
      const options = await agentSetConfig(repoPath, sessionIdRef.current, 'effort', value, activeProviderId);
      if (options.length > 0) {
        const nextSession = { ...(session ?? { provider: activeProviderId, sessionId: sessionIdRef.current, cwd: repoPath, configOptions: [] }), configOptions: options };
        setSession(nextSession);
        const actual = currentConfigValue(nextSession, 'effort', value);
        if (actual && actual !== value) {
          setSelectedEffort(actual);
          setConfigError(`Effort ${value} is not available in this session; using ${actual}.`);
        }
      }
    } catch (error) {
      setConfigError('Could not change effort: ' + errorMessage(error));
      setSelectedEffort(previous);
    } finally {
      setConfigBusy(false);
    }
  };

  const chooseMode = (mode: 'plan' | 'build') => {
    setConfigError(null);
    setSelectedMode(mode);
    closeComposerPopover();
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

  useEffect(() => {
    if (!syncWorkspace || !onWorkspaceSync) {
      workspaceSyncSigRef.current = '';
      return;
    }
    const historySig = historyIndex.conversations.map((item) => [
      item.id,
      item.title,
      item.model,
      item.sessionId,
      item.turns,
      conv.running ? 0 : item.updatedAt,
    ]);
    const effectiveInitializing = initializing || workspaceTargetPending;
    // While a new target is pending, never report the previous thread's id under the new nonce.
    const effectiveConversationId = workspaceTargetPending ? targetConversationId : conversationId;
    const signature = JSON.stringify([
      repoPath,
      historyScope,
      activeProviderId,
      providerName,
      providerReady,
      effectiveConversationId,
      historyLoading,
      historyError,
      conv.running,
      effectiveInitializing,
      switching,
      historyIndex.activeId,
      historySig,
      workspaceTargetNonce,
    ]);
    if (signature === workspaceSyncSigRef.current) return;
    workspaceSyncSigRef.current = signature;
    onWorkspaceSync({
      repoPath,
      scopeKey: historyScope,
      providerId: activeProviderId,
      providerName,
      ready: providerReady,
      conversationId: effectiveConversationId,
      history: historyIndex,
      historyLoading,
      historyError,
      running: conv.running,
      initializing: effectiveInitializing,
      switching,
      workspaceNonce: workspaceTargetNonce,
    });
  }, [
    syncWorkspace,
    onWorkspaceSync,
    repoPath,
    historyScope,
    activeProviderId,
    providerName,
    providerReady,
    conversationId,
    historyIndex,
    historyLoading,
    historyError,
    conv.running,
    initializing,
    switching,
    workspaceTargetNonce,
    workspaceTargetPending,
  ]);

  useEffect(() => () => {
    if (workspaceApiRef) workspaceApiRef.current = null;
  }, [workspaceApiRef]);

  const retryInit = () => {
    setSessionError(null);
    setRetryTick((tick) => tick + 1);
  };

  if (workspaceApiRef) {
    workspaceApiRef.current = providerReady
      ? {
          flushActiveThread: flushCurrentThread,
          openConversation,
          startNewSession,
          deleteConversation: deleteConversationForWorkspace,
          restoreConversation: restoreConversationForWorkspace,
          refreshHistory: refreshWorkspaceHistory,
        }
      : null;
  }

  if (!providerReady) {
    const choosingProvider = !hasProviderChoice && !provider;
    return (
      <aside className="inspector agent-panel" aria-label="Agent panel">
        <div className="agent-off-state">
          <span className="agent-off-icon"><Icon name="code" size={20} /></span>
          {choosingProvider ? (
            <>
              <b>{providersLoaded ? 'Choose an agent provider' : 'Checking local agents…'}</b>
              <p>
                {providersLoaded
                  ? 'Pick which local CLI agent Lantern should use on this Mac. You can change it later here or in Settings.'
                  : 'Looking for OpenCode, Codex or Claude on this Mac.'}
              </p>
              {providersLoaded && (
                <div className="agent-off-actions">
                  <button type="button" className="btn small secondary" onClick={onChooseProvider}>
                    <Icon name="sparkle" size={13} /> Choose provider…
                  </button>
                  <button type="button" className="btn small secondary" onClick={onOpenSettings}>
                    Open Settings
                  </button>
                </div>
              )}
            </>
          ) : !provider && probing ? (
            <>
              <b>Checking {providerName} ACP…</b>
              <p>Looking for a local {providerName} CLI that exposes ACP.</p>
            </>
          ) : (
            <>
              <b>{probing ? 'Checking ' + providerName + ' ACP…' : providerName + ' ACP is off'}</b>
              <p>
                {probing
                  ? 'Installing or probing the ' + providerName + ' ACP adapter. This can take a moment the first time.'
                  : provider?.error ??
                    providerName + ' CLI was not found, or this build lacks ACP support. Install ' + providerName + ' or make it available on PATH.'}
              </p>
              {providerOptions.length > 0 && (
                <div className="agent-off-providers" role="group" aria-label="Agent providers">
                  <span className="agent-off-providers-label">Agent provider</span>
                  <div className="agent-pop-list">
                    {providerOptions.map((item) => (
                      <ProviderOption
                        key={item.id}
                        info={item}
                        current={item.id === activeProviderId}
                        disabled={providerSwitchLocked}
                        probing={probing && item.id === activeProviderId}
                        onSelect={() => {
                          setProviderPopoverOpen(false);
                          onProviderChange(item.id);
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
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

  const toolLocked = conv.running || initializing || switching || configBusy || workspaceTargetPending;
  const configLockTitle = conv.running ? 'Available after this turn finishes' : undefined;
  const modelQueryNorm = modelQuery.trim().toLowerCase();
  const filteredModelGroups = groups
    .map((group) => ({
      group: group.group,
      options: group.options.filter((option) => !modelQueryNorm
        || option.label.toLowerCase().includes(modelQueryNorm)
        || group.group.toLowerCase().includes(modelQueryNorm)
        || option.value.toLowerCase().includes(modelQueryNorm)),
    }))
    .filter((group) => group.options.length > 0);
  const modelMatchCount = filteredModelGroups.reduce((total, group) => total + group.options.length, 0);
  const historyQueryNorm = historyQuery.trim().toLowerCase();
  const filteredHistory = historyIndex.conversations.filter((item) => {
    if (!historyQueryNorm) return true;
    return item.title.toLowerCase().includes(historyQueryNorm)
      || item.preview.toLowerCase().includes(historyQueryNorm)
      || (item.model ?? '').toLowerCase().includes(historyQueryNorm);
  });

  return (
    <aside className="inspector agent-panel" aria-label="Agent panel">
      <div className="agent-head">
        <div className="agent-head-top">
          <div className="agent-provider-block">
            <span className="eyebrow">Agent · ACP</span>
            <button
              type="button"
              className="agent-provider agent-provider-btn"
              data-provider-selector
              data-probing={probing ? 'true' : undefined}
              ref={providerButtonRef}
              aria-haspopup="dialog"
              aria-expanded={providerPopoverOpen}
              aria-busy={probing || undefined}
              aria-label={'Agent provider: ' + providerName}
              title={provider?.binary ?? provider?.name ?? providerName}
              disabled={providerSwitchLocked}
              onClick={() => {
                setHistoryOpen(false);
                setHistoryPendingDelete(null);
                setProviderPopoverOpen((open) => !open);
              }}
            >
              <span className={`dot ${probing ? 'amber pulse' : initializing ? 'amber' : providerReady ? 'green' : 'gray'}`} />
              <span>{providerName}</span>
              {providerVersion && <span className="minor-count">{providerVersion}</span>}
              <Icon name="chevronDown" size={10} />
            </button>
            {scopeLabel && <span className="agent-scope-chip" title="This conversation is scoped to the active plugin"><Icon name="book" size={10} /> {scopeLabel} chat</span>}
          </div>
          <div className="agent-actions">
            <button
              type="button"
              className="btn small secondary agent-history-btn"
              onClick={() => void openHistory()}
              disabled={initializing || switching || conv.running}
              aria-label="Conversation history"
              aria-expanded={historyOpen}
              title="Conversation history"
            >
              <Icon name="history" size={12} />
            </button>
            <button
              type="button"
              className="btn small secondary agent-new-btn"
              onClick={() => void startNewSession()}
              disabled={initializing || switching || conv.running}
              title="Start a new chat (this conversation stays in History)"
            >
              <Icon name="refresh" size={12} /> New
            </button>
            <button
              type="button"
              className="btn small secondary agent-clear-btn"
              onClick={() => void clearSession()}
              disabled={initializing || switching || conv.running}
              title="Clear this transcript, close its session and remove the conversation from History"
            >
              Clear
            </button>
          </div>
        </div>
        {configError && <div className="agent-inline-note amber" role="status">{configError}</div>}
      </div>

      {providerPopoverOpen && (
        <div className="agent-provider-pop" role="dialog" aria-label="Agent provider" ref={providerPopRef}>
          <div className="agent-pop-head">
            <div className="agent-pop-title">Agent provider</div>
            <div className="agent-pop-sub">Choose which local ACP agent answers here. Each provider keeps its own conversation history.</div>
          </div>
          <div className="agent-pop-list">
            {providerOptions.map((item) => (
              <ProviderOption
                key={item.id}
                info={item}
                current={item.id === activeProviderId}
                disabled={providerSwitchLocked}
                probing={probing && item.id === activeProviderId}
                onSelect={() => {
                  setProviderPopoverOpen(false);
                  onProviderChange(item.id);
                }}
              />
            ))}
          </div>
        </div>
      )}

      {historyOpen && (
        <div className="agent-history-pop" role="dialog" aria-label="Conversation history">
          <div className="agent-history-head">
            <div className="agent-history-heading">
              <b>History</b>
              <span>{scopeLabel ? scopeLabel + ' chat' : 'Repository chat'}</span>
            </div>
            <button
              type="button"
              className="agent-history-close"
              onClick={() => { setHistoryOpen(false); setHistoryPendingDelete(null); }}
              aria-label="Close conversation history"
              title="Close history"
            >
              <Icon name="x" size={12} />
            </button>
          </div>
          <label className="agent-history-search">
            <Icon name="search" size={12} />
            <input
              value={historyQuery}
              onChange={(event) => setHistoryQuery(event.target.value)}
              placeholder="Search conversations"
              aria-label="Search conversations"
              spellCheck={false}
            />
          </label>
          {historyLoading ? (
            <div className="agent-history-state"><span className="spinner small" aria-hidden="true" /> Loading conversations…</div>
          ) : historyError ? (
            <div className="agent-history-state error" role="alert">
              <span>{historyError}</span>
              <button type="button" className="btn small secondary" onClick={() => void retryHistory()}>Try again</button>
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="agent-history-state">
              {historyIndex.conversations.length === 0
                ? 'No earlier conversations yet. Chats in this scope stay here on this machine.'
                : 'No conversations match your search.'}
            </div>
          ) : (
            <div className="agent-history-list" role="list">
              {HISTORY_GROUPS.map((group) => {
                const items = filteredHistory.filter((item) => agentHistoryGroup(item.updatedAt) === group);
                if (!items.length) return null;
                return (
                  <div className="agent-history-group" key={group}>
                    <div className="agent-history-group-label">{group}</div>
                    {items.map((item) => {
                      const isCurrent = item.id === conversationId;
                      const pending = historyPendingDelete === item.id;
                      return (
                        <div className={'agent-history-row' + (isCurrent ? ' current' : '') + (pending ? ' pending-delete' : '')} key={item.id} role="listitem">
                          <button
                            type="button"
                            className="agent-history-open"
                            onClick={() => void openConversation(item.id)}
                            disabled={switching || initializing || conv.running || pending || historyLoading}
                            title={item.title}
                          >
                            <span className="agent-history-item-title">
                              {item.title}
                              {isCurrent && <span className="agent-history-current-tag">Current</span>}
                            </span>
                            <span className="agent-history-item-meta">
                              {item.turns} {item.turns === 1 ? 'turn' : 'turns'} · {formatHistoryStamp(item.updatedAt)}{item.model ? ' · ' + shortHistoryModel(item.model) : ''}
                            </span>
                            {item.preview && <span className="agent-history-item-preview">{item.preview}</span>}
                          </button>
                          {pending ? (
                            <span className="agent-history-confirm">
                              <button type="button" className="btn small secondary" onClick={() => setHistoryPendingDelete(null)}>Cancel</button>
                              <button type="button" className="btn small secondary danger" onClick={() => void deleteHistoryConversation(item.id)} disabled={switching || initializing || conv.running}>Delete</button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="agent-history-delete"
                              aria-label={'Delete conversation ' + item.title}
                              title="Delete conversation"
                              onClick={() => setHistoryPendingDelete(item.id)}
                              disabled={switching || initializing || conv.running}
                            >
                              <Icon name="trash" size={11} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
          <div className="agent-history-foot">Stored locally on this machine · {historyIndex.conversations.length} {historyIndex.conversations.length === 1 ? 'conversation' : 'conversations'}</div>
        </div>
      )}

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
        <div className="agent-skill-bar" title={(activeSkill ? activeSkill.path + ' · ' : '') + 'sent at session start, on view change and after /compact'}>
          <span className="sk-mark">S</span>
          <span><b>{pluginSkill.bundle.pluginName} skill</b> · {activeSkill ? activeSkill.name + ' · ' : ''}sent at session start, on view change and after /compact</span>
          <span className="sk-meta">v{pluginSkill.bundle.pluginVersion}</span>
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
                ? '. Plan is read-only. Build edits only inside the plugin workspace and can use web; shell stays off here. Subagents inherit this scope.'
                : '. Plan is read-only. Build unlocks when the plugin workspace is available; subagents inherit the mode and scope.')
              : workspaceFolderName
                ? providerName + ' can read and search ' + workspaceFolderName + ' through ACP. Plan is read-only; switch to Build for edits, shell and web inside this folder. Subagents inherit the mode.'
                : providerName + ' can read and search this repository through ACP. Plan is read-only; switch to Build for edits, shell and web in this repository. Subagents inherit the mode.'}</p>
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
          <AgentTranscriptItems
            items={conv.items}
            context={{
              providerName,
              repoPath,
              repoFiles,
              onOpenFile,
              onAnswerQuestion: answerQuestion,
            }}
            running={conv.running}
          />
        )}
        {initializing && (
          <div className="agent-loading-row" role="status">
            <span className="spinner small" aria-hidden="true" />
            <span>Opening {providerName} ACP session…</span>
          </div>
        )}
        {conv.running && (
          <div className="agent-turn-indicator" role="status" aria-live="polite">
            <span className="agent-typing-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>{providerName} is working…</span>
          </div>
        )}
      </div>

      {activeQuestion ? (
        <div className="agent-question-dock" role="region" aria-label="Agent question" aria-busy={answeringQuestionId === activeQuestion.item.requestId || undefined}>
          {pendingQuestions.length > 1 && (
            <div className="agent-question-queue">1 of {pendingQuestions.length} · answer this to see the next</div>
          )}
          <AgentQuestionCard
            key={activeQuestion.item.requestId}
            item={activeQuestion.item}
            providerName={providerName}
            subagentLabel={activeQuestion.subagentTitles.length ? activeQuestion.subagentTitles.join(' / ') : null}
            variant="interactive"
            onSubmit={answerQuestion}
          />
        </div>
      ) : activePermission ? (
        <div
          className="agent-permission-dock"
          role="region"
          aria-label="Permission request"
          aria-busy={answeringPermissionId === activePermission.item.requestId || undefined}
        >
          {pendingPermissions.length > 1 && (
            <div className="agent-permission-queue">1 of {pendingPermissions.length} · answer this to see the next</div>
          )}
          <AgentPermissionCard
            key={activePermission.item.requestId ?? activePermission.item.id}
            item={activePermission.item}
            providerName={providerName}
            subagentLabel={activePermission.subagentTitles.length ? activePermission.subagentTitles.join(' / ') : null}
            busy={answeringPermissionId === activePermission.item.requestId}
            onSubmit={answerPermission}
          />
        </div>
      ) : (
      <div className="agent-composer">
        {commandPaletteVisible && (
          <div className="agent-command-palette" role="listbox" aria-label={providerName + ' commands and skills'}>
            <div className="agent-command-head">
              <span>Commands &amp; skills</span>
              <span className="agent-command-count">
                {paletteCommands.length === commands.length ? commands.length + ' available' : paletteCommands.length + ' matches'}
              </span>
            </div>
            <div className="agent-command-list" ref={commandListRef}>
              {paletteCommands.map((command, index) => (
                <button
                  key={command.name}
                  type="button"
                  role="option"
                  aria-selected={index === activeCommandIndex}
                  className={'agent-command-item' + (index === activeCommandIndex ? ' is-active' : '')}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => applyCommand(command)}
                  onMouseEnter={() => setCommandIndex(index)}
                  title={'/' + command.name + (command.description ? ' — ' + command.description : '')}
                >
                  <span className="agent-command-name">/{command.name}</span>
                  <span className="agent-command-desc">{command.description || providerName + ' command'}</span>
                </button>
              ))}
            </div>
            <div className="agent-command-foot">↑↓ move · Enter insert · Esc close · runs without attached context</div>
          </div>
        )}
        {popover === 'mode' && (
          <div className="agent-composer-pop" role="dialog" aria-label="Session mode" ref={popoverRef}>
            <div className="agent-pop-head">
              <div className="agent-pop-title">Session mode</div>
              <div className="agent-pop-sub">Choose what the agent may do in this chat. Applies to the next turn.</div>
            </div>
            <div className="agent-pop-list">
              <button
                type="button"
                className="agent-pop-item"
                aria-pressed={effectiveMode === 'plan'}
                onClick={() => chooseMode('plan')}
              >
                <span className="agent-pop-item-icon"><Icon name="lock" size={13} /></span>
                <span className="agent-pop-item-main">
                  <span className="agent-pop-item-title">Plan</span>
                  <span className="agent-pop-item-desc">Read-only exploration and planning. No file edits, shell or web. Subagents inherit read-only permissions.</span>
                </span>
                {effectiveMode === 'plan' && <span className="agent-pop-check"><Icon name="check" size={13} /></span>}
              </button>
              <button
                type="button"
                className="agent-pop-item"
                aria-pressed={effectiveMode === 'build'}
                onClick={() => chooseMode('build')}
              >
                <span className="agent-pop-item-icon"><Icon name="edit" size={13} /></span>
                <span className="agent-pop-item-main">
                  <span className="agent-pop-item-title">Build</span>
                  <span className="agent-pop-item-desc">{pluginScoped
                    ? 'Edits inside the plugin workspace and web access. Shell stays off here so other repository files stay untouched. Subagents inherit this scope.'
                    : workspaceFolderName
                      ? 'Edits, shell commands and web inside this folder. Subagents inherit these permissions.'
                      : 'Edits, shell commands and web inside this repository. Subagents inherit these permissions.'}</span>
                  <span className="agent-pop-item-meta">{pluginScoped
                    ? (workspaceRoot ? <>Writes only inside <code>{workspaceName}</code> · plugin workspace</> : 'Waiting for the plugin workspace')
                    : <>Writes inside <code>{writeScopeName}</code> · {workspaceFolderName ? 'folder' : 'repository'}</>}</span>
                </span>
                {effectiveMode === 'build' && <span className="agent-pop-check"><Icon name="check" size={13} /></span>}
              </button>
            </div>
            <div className="agent-pop-footer"><span>Plan is the read-only mode · subagents inherit the mode</span></div>
          </div>
        )}
        {popover === 'model' && (
          <div className="agent-composer-pop" role="dialog" aria-label="Model" ref={popoverRef}>
            <div className="agent-pop-head"><div className="agent-pop-title">Model</div></div>
            <label className="agent-pop-field">
              <Icon name="search" size={12} />
              <input
                ref={modelSearchRef}
                type="text"
                value={modelQuery}
                onChange={(event) => setModelQuery(event.target.value)}
                placeholder="Search models"
                aria-label="Search models"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <div className="agent-pop-list scroll">
              {modelMatchCount === 0 ? (
                <div className="agent-pop-empty">No models match “{modelQuery.trim()}”.</div>
              ) : filteredModelGroups.map((group) => (
                <div key={group.group}>
                  <div className="agent-pop-group">{group.group}</div>
                  {group.options.map((option) => {
                    const selected = option.value === effectiveModel;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className="agent-pop-item model"
                        aria-pressed={selected}
                        onClick={() => void handleModelSelect(option.value)}
                        title={option.value}
                      >
                        <span className="agent-pop-item-main">
                          <span className="agent-pop-item-title">{option.label}</span>
                          {option.description && <span className="agent-pop-item-desc">{option.description}</span>}
                        </span>
                        {selected && <span className="agent-pop-check"><Icon name="check" size={13} /></span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
        {popover === 'effort' && (
          <div className="agent-composer-pop" role="dialog" aria-label="Effort" ref={popoverRef}>
            <div className="agent-pop-head">
              <div className="agent-pop-title">Effort</div>
              <div className="agent-pop-sub">How much reasoning the model spends before it answers. Applies to the next turn.</div>
            </div>
            <div className="agent-pop-list">
              {effortOptions.map((option) => {
                const selected = option.value === effectiveEffort;
                return (
                  <button
                    key={option.value}
                    type="button"
                    className="agent-pop-item"
                    aria-pressed={selected}
                    onClick={() => void handleEffortSelect(option.value)}
                  >
                    <span className="agent-pop-item-main">
                      <span className="agent-pop-item-title">{option.name?.trim() || option.value}</span>
                      {option.description && <span className="agent-pop-item-desc">{option.description}</span>}
                    </span>
                    {selected && <span className="agent-pop-check"><Icon name="check" size={13} /></span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <form className="agent-composer-box" onSubmit={onSubmit}>
          <div className="agent-composer-chips">
            {pluginSkill?.status === 'ready' && pluginSkill.bundle && (
              <span className="agent-skill-chip" title={'Plugin skill guidance (' + (activeSkill?.name ?? 'default') + ') is sent when the session starts, when the active view skill changes, and after /compact'}><Icon name="book" size={11} /> {pluginSkill.bundle.pluginName} skill{activeSkill ? ' · ' + activeSkill.name : ''}</span>
            )}
            {attached && (
              <span className="agent-attached-chip">
                <span className="agent-ctx-label">⌖ Context · {attached.label}</span>
                <button type="button" onClick={() => setAttached(null)} aria-label="Remove attached context" title="Remove attached context">
                  <Icon name="x" size={10} />
                </button>
              </span>
            )}
          </div>
          <textarea
            ref={inputRef}
            className="agent-input"
            rows={1}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              setCommandIndex(0);
              setPaletteDismissed(false);
              setPopover(null);
            }}
            onKeyDown={onInputKeyDown}
            placeholder={openingSession
              ? 'Opening ' + providerName + ' session…'
              : (scopeLabel ? 'Ask about ' + scopeLabel + '…' : workspaceFolderName ? 'Ask about ' + workspaceFolderName + '…' : 'Ask about this repository…') + (commands.length > 0 ? ' · / for commands' : '')}
            disabled={openingSession || configBusy}
            aria-label={'Message ' + providerName}
            title="Enter to send · Shift+Enter for a new line"
          />
          <div className="agent-composer-foot">
            <div className="agent-composer-tools" role="group" aria-label="Session configuration">
              <button
                type="button"
                className="agent-tool-btn icon"
                onClick={attachCurrent}
                disabled={!attachment || attached?.key === attachment.key || conv.running || initializing || switching || workspaceTargetPending}
                aria-label="Attach current object"
                title={conv.running
                  ? configLockTitle
                  : attached?.key === attachment?.key
                    ? 'Selected object is already attached'
                    : attachment
                      ? `Attach context: ${attachment.label}`
                      : 'No attachable object is selected in this view'}
              >
                <Icon name="plus" size={13} />
              </button>
              {modeOption && (
                <button
                  type="button"
                  className={'agent-tool-btn mode mode-' + effectiveMode}
                  data-composer-pop="mode"
                  aria-haspopup="dialog"
                  aria-expanded={popover === 'mode'}
                  onClick={() => togglePopover('mode')}
                  disabled={toolLocked}
                  aria-label={effectiveMode === 'plan' ? 'Session mode: Plan, read-only' : pluginScoped ? 'Session mode: Build, plugin workspace edits and web' : 'Session mode: Build, repository edits, shell and web'}
                  title={configLockTitle ?? (effectiveMode === 'plan' ? 'Plan · read-only — no file edits, shell or web' : pluginScoped ? 'Build · edits only inside the plugin workspace + web' : 'Build · edits, shell and web inside this repository')}
                >
                  <span>{effectiveMode === 'plan' ? 'Plan' : 'Build'}</span>
                  <Icon name="chevronDown" size={10} />
                </button>
              )}
              <button
                type="button"
                className="agent-tool-btn model"
                data-composer-pop="model"
                aria-haspopup="dialog"
                aria-expanded={popover === 'model'}
                onClick={() => togglePopover('model')}
                disabled={toolLocked || (groups.length === 0 && !effectiveModel)}
                aria-label={'Model: ' + (currentModelOption || providerName + ' default model')}
                title={configLockTitle ?? (currentModelOption || providerName + ' default model')}
              >
                {modelGroupPrefix && (
                  <>
                    <span className="agent-tool-prefix">{modelGroupPrefix}</span>
                    <span className="agent-tool-slash">/</span>
                  </>
                )}
                <span className="agent-tool-model-name">{modelDisplayName}</span>
                {modelBadge && <span className="agent-tool-badge">{modelBadge}</span>}
                <Icon name="chevronDown" size={10} />
              </button>
              {effortOptions.length > 0 && (
                <button
                  type="button"
                  className="agent-tool-btn effort"
                  data-composer-pop="effort"
                  aria-haspopup="dialog"
                  aria-expanded={popover === 'effort'}
                  onClick={() => togglePopover('effort')}
                  disabled={toolLocked}
                  aria-label={'Effort: ' + effortLabel}
                  title={configLockTitle ?? 'Effort: ' + effortLabel}
                >
                  <span>{effortLabel}</span>
                  <Icon name="chevronDown" size={10} />
                </button>
              )}
            </div>
            {conv.running ? (
              <button type="button" className="agent-send-btn stop" onClick={handleStop} title="Stop turn (session/cancel)" aria-label="Stop turn">
                <span className="agent-stop-square" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                className="agent-send-btn"
                disabled={!input.trim() || openingSession || configBusy || skillLoading}
                title={'Send to ' + providerName + ' (Enter)'}
                aria-label={'Send to ' + providerName}
              >
                <Icon name="arrowRight" size={14} />
              </button>
            )}
          </div>
        </form>
        {folderSlot}
        <p className="agent-hint">
          <b>{providerName} ACP</b> · {effectiveMode === 'build'
            ? pluginScoped
              ? 'build · edits in the plugin workspace + web · shell off'
              : workspaceFolderName
                ? 'build · edits, shell and web inside this folder'
                : 'build · edits, shell and web inside the repository'
            : 'plan · read-only · subagents inherit read-only'}{scopeLabel ? ' · ' + scopeLabel + ' chat' : ''} · Enter to send · Shift+Enter newline
        </p>
      </div>
      )}
    </aside>
  );
}
