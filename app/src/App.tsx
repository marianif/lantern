import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import {
  agentAsk,
  agentProbe,
  agentProviders as fetchAgentProviders,
  detectLocalAgents,
  isTauriRuntime,
  loadAppState,
  lspDiagnostics,
  lspOpenFile,
  narrationStoreGet,
  narrationStoreSet,
  openRepo,
  pickFolder,
  pickWorkingFolder,
  pluginWorkspaceAgentRoot,
  pluginWorkspaceInfo,
  readChangeSet,
  readingStoreGet,
  readCommitDetail,
  readCommitFileDiff,
  readHistory,
  readLocalPluginManifest,
  readLocalPluginSkills,
  readRepoFile,
  refreshCodeMap,
  saveAppState,
} from './api/bridge';
import {
  DEFAULT_APP_STATE,
  normalizeAppState,
  type AgentProviderId,
  type AgentProviderInfo,
  type AppState,
  type ChangeSet,
  type CommitDetail,
  type CommitFileDiff,
  type CommitFileStat,
  type HistoryData,
  type ReadingDigest,
  type ReadingRecord,
  type RepoFile,
  type RepoSnapshot,
  type ResolvedTheme,
  type SettingsSectionId,
  type WorkbenchView,
} from './types';
import { baseName, codeMapStatusLabel, languageLabel, resolveTheme } from './model/format';
import { deriveTerritory, findFileInTerritory } from './model/territory';
import { buildSystemAreas, visibleAreas } from './model/areas';
import { incidentAreaLinks } from './model/areaMap';
import { isReadingStale, loadReadingRecord } from './model/reading';
import { choosePartAfterSnapshot, errorMessage, isTypingTarget, upsertRecent } from './model/state';
import { PALETTE_ENTRIES, plannedMessage, type PaletteItem } from './model/palette';
import {
  AGENT_PROVIDER_IDS,
  agentHistoryScope,
  agentProviderLabel,
  attachmentFromGuideScope,
  makeAgentAttachment,
  normalizeAgentProviderId,
  parseAgentProviderId,
  resolveStartupProviderChoice,
  type AgentAttachment,
} from './model/agent';
import {
  addAgentReadGrants,
  loadAgentReadGrants,
  removeAgentReadGrant,
  saveAgentReadGrants,
} from './model/agentGrants';
import {
  AGENT_CONTEXT_STORAGE_KEY,
  SHELL_MODE_STORAGE_KEY,
  contextThreadKey,
  parseContextStore,
  parseShellMode,
  serializeContextStore,
  type AgentContextPref,
  type AgentContextTab,
  type AgentWorkspaceApi,
  type AgentWorkspaceSnapshot,
  type ShellMode,
} from './model/agentWorkspace';
import { buildPluginSkillBundle, type PluginSkillState } from './model/pluginSkills';
import type { PluginUiPanel, VisualReviewRequest } from './model/pluginUi';
import {
  buildNarrative,
  deriveFlowFromNode,
  deriveFlowProposals,
  findFlowById,
  resolveHighlight,
  stepSpanLabel,
  type FlowLens,
} from './model/flow';
import { deriveNodeConnections } from './model/component';
import {
  buildSyllabusProgram,
  chapterProgressForId,
  deriveSyllabusOverview,
  markSyllabusChapterRead,
  markSyllabusStepSeen,
  tourStartStep,
  type SyllabusChapterProgress,
  type SyllabusOverview,
  type TourLens,
} from './model/syllabus';
import { deriveChangeEntry, parseUnifiedDiff } from './model/changes';
import {
  applyChangeNarration,
  buildChangeDigest,
  buildChangeNarrationPrompt,
  changeNarrationStatus,
  loadChangeNarrationRecord,
  changeSetFingerprint,
  parseChangeNarrationResult,
  type ChangeNarrationRecord,
  type ChangeNarrationState,
} from './model/changeNarration';
import { currentCheckForCommit, reasoningCheckForDecision } from './model/history';
import {
  buildScenarios,
  deriveBlastRadius,
  deriveLeaf,
  listLeafCandidates,
  pickDefaultBlastAnchor,
  type BlastScenario,
} from './model/blast';
import {
  buildLspMarkers,
  diagnosticProblems,
  EMPTY_LSP_STATE,
  lspLanguageFor,
  type LspLoadState,
} from './model/lsp';
import {
  buildAreaGuideScope,
  buildFileGuideScope,
  buildFlowGuideScope,
  buildStopGuideScope,
  type GuideScope,
} from './model/guide';
import { canonicalView, navKey, navSection, pushSectionNav, sectionRootSteps, seedSectionNav, topSectionNav, type NavLocation, type NavLocationFields, type NavSection, type NavStacks } from './model/navHistory';
import {
  AGENT_DOCK_STORAGE_KEY,
  DEFAULT_AGENT_DOCK_PREFS,
  clampAgentDockWidth,
  maxAgentDockWidth,
  parseAgentDockPrefs,
  serializeAgentDockPrefs,
  type AgentDockPrefs,
} from './model/dock';
import { ZOOM_STORAGE_KEY, nextZoom, parseStoredZoom, zoomActionFromEvent } from './model/zoom';
import {
  BUILTIN_IDS,
  BUNDLED_CATALOG,
  bundledById,
  builtinById,
  changePluginScope as changePluginScopeState,
  enabledInstalledPlugins,
  installBundledPlugin,
  installLocalPlugin,
  installedDefinition,
  installedRecord,
  isBuiltinId,
  parseLocalPluginManifest,
  pluginStatus,
  reloadLocalPlugin as reloadLocalPluginState,
  togglePluginEnabled,
  uninstallPlugin,
  updateBuiltinPlugin,
  updateInstalledPlugin,
  type BuiltinPluginId,
  type PluginCategory,
  type PluginDefinition,
  type PluginInstallScope,
  type PluginTab,
  type PluginsState,
} from './model/plugins';
import { PluginsSidebar, PluginsStage, PluginSurfaceSidebar, PluginSurfaceStage } from './components/PluginsView';
import { AddLocalPluginModal, PluginInstallModal, PluginUninstallModal } from './components/PluginDialogs';
import { Welcome } from './components/Welcome';
import { AgentProviderChooser, type AgentProviderChooserReason } from './components/AgentProviderChooser';
import { Syncing } from './components/Syncing';
import { TopBar } from './components/TopBar';
import { Rail } from './components/Rail';
import { FilesSidebar, FlowSidebar } from './components/Sidebar';
import { Overview } from './components/Overview';
import { FlowView } from './components/FlowView';
import { StopStage } from './components/StopView';
import { AgentPanel } from './components/AgentPanel';
import { AgentDock } from './components/AgentDock';
import { AgentContextBar, AgentFolderSelector, AgentThreadHeader, AgentThreadRail, type AgentContextTabDef } from './components/AgentWorkspace';
import { AgentArchivedThread } from './components/AgentArchivedThread';
import { AgentFolderDialog } from './components/AgentFolderDialog';
import { useAgentWorkspaceController } from './components/useAgentWorkspace';
import { ReadingControl } from './components/ReadingControl';
import { ReadingFlowLayer, type ReadingFlowOutcome, type ReadingFlowProgress } from './components/ReadingFlowLayer';
import { JourneySidebar } from './components/JourneySidebar';
import { AreaDetailView } from './components/AreaDetailView';
import { buildAreaCardModel, buildAreaJourney, buildSystemJourney, type JourneyStep } from './model/journey';
import { ChangeDiffView, ChangeEntryView, CommitView, GitSidebar, type GitTab } from './components/GitViews';
import {
  ChapterEmptyState,
  ChapterView,
  SyllabusSidebar,
  SyllabusView,
  TourGuide,
  TourStage,
} from './components/SyllabusViews';
import { DecisionView } from './components/HistoryViews';
import { BlastRadiusView, BlastScenarioView, BlastSidebar } from './components/BlastViews';
import { FootBar } from './components/FootBar';
import { BottomPanel, type BottomPanelKind } from './components/BottomPanel';
import { SettingsModal } from './components/SettingsModal';
import { SettingsSidebar, SettingsStage } from './components/SettingsView';
import { Palette } from './components/Palette';
import { OpenFolderDialog } from './components/OpenFolderDialog';
import { Toast } from './components/common';
import { Icon } from './components/Icon';
import type { CursorPosition } from './components/MonacoCode';

const FilesView = lazy(() => import('./components/FilesView').then((module) => ({ default: module.FilesView })));

type Phase = 'welcome' | 'syncing' | 'workbench';

interface FilesSession {
  tabs: string[];
  activePath: string | null;
  file: RepoFile | null;
  loading: boolean;
  error: string | null;
}

interface StopLoadState {
  key: string;
  file: RepoFile | null;
  loading: boolean;
  error: string | null;
}

const EMPTY_FILES: FilesSession = { tabs: [], activePath: null, file: null, loading: false, error: null };
const EMPTY_STOP: StopLoadState = { key: '', file: null, loading: false, error: null };
const SIDEBAR_STORAGE_KEY = 'lantern-sidebar-open-v1';
const CONTEXTUAL_SIDEBAR_VIEWS: WorkbenchView[] = ['files', 'flow', 'stop', 'coverage', 'syllabus', 'chapter', 'changes', 'change-diff', 'history', 'history-decision', 'history-commit', 'blast-radius', 'blast-scenario', 'plugins', 'plugin', 'settings'];

const EMPTY_NAV_FIELDS: NavLocationFields = {
  view: 'overview',
  selectedAreaId: null,
  selectedPartId: null,
  activeFlowId: null,
  userFlowStartId: null,
  selectedStepIndex: 0,
  flowLens: 'map',
  activeChapterId: null,
  tourStep: 0,
  tourLens: 'point',
  tourRef: 0,
  tourDeep: false,
  activeFilePath: null,
  selectedChangePath: null,
  selectedDecisionId: null,
  selectedCommitHash: null,
  selectedCommitFilePath: null,
  blastAnchorId: null,
  activeScenarioId: 'return_shape',
  pluginTab: 'discover',
  pluginDetail: null,
  activePluginId: null,
  settingsSection: 'appearance',
};

type PluginDialogState = { kind: 'install'; id: string } | { kind: 'uninstall'; id: string } | { kind: 'add-local' };

function chapterAgentAttachment(item: SyllabusChapterProgress, overview: SyllabusOverview | null): AgentAttachment | null {
  const two = (value: number) => String(value).padStart(2, '0');
  const { chapter } = item;
  const lines = [
    'Syllabus chapter ' + two(chapter.num) + ' of ' + (overview?.total ?? 0) + ': ' + chapter.title + '.',
    'Objective: ' + chapter.objective,
    'Status: ' + item.status + '; seen ' + item.seenCount + ' of ' + item.total + '; provenance: ' + chapter.provenance + '.',
    'Steps:',
    ...item.steps.map((entry) => two(entry.step.index + 1) + '. ' + entry.step.title + ' [' + (entry.seen ? 'seen' : 'not seen') + ']' + (entry.step.ess ? ' — ' + entry.step.ess : entry.step.fact ? ' — ' + entry.step.fact : '') + ' Refs: ' + entry.step.refs.map((ref) => ref.path + ' ' + ref.span).join(', ') + '.'),
  ];
  return makeAgentAttachment('chapter:' + chapter.id, 'Chapter ' + two(chapter.num) + ' · ' + chapter.title, lines.join('\n'));
}

function viewUsesBuiltin(currentView: WorkbenchView, id: BuiltinPluginId): boolean {
  if (id === 'system') return ['overview', 'area', 'flow', 'stop', 'blast-radius', 'blast-scenario'].includes(currentView);
  if (id === 'files') return currentView === 'files';
  if (id === 'git') return ['changes', 'change-diff', 'history', 'history-decision', 'history-commit'].includes(currentView);
  return ['coverage', 'syllabus', 'chapter', 'tour'].includes(currentView);
}

function stopCacheKey(repoPath: string, flowId: string, nodeId: string, filePath: string, span: string): string {
  return [repoPath, flowId, nodeId, filePath, span].join('|');
}

function readAgentDockPrefs(): AgentDockPrefs {
  try {
    return parseAgentDockPrefs(window.localStorage.getItem(AGENT_DOCK_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_AGENT_DOCK_PREFS };
  }
}

function readShellMode(): ShellMode {
  try {
    return parseShellMode(window.localStorage.getItem(SHELL_MODE_STORAGE_KEY));
  } catch {
    return 'workbench';
  }
}

function readAgentContextStore(): Record<string, AgentContextPref> {
  try {
    return parseContextStore(window.localStorage.getItem(AGENT_CONTEXT_STORAGE_KEY));
  } catch {
    return {};
  }
}

function readStoredZoomLevel(): number {
  try {
    return parseStoredZoom(window.localStorage.getItem(ZOOM_STORAGE_KEY));
  } catch {
    return 1;
  }
}

// Only an explicit user choice lives here. The old lantern-agent-provider-v1 key was also written
// by automatic fallbacks (always opencode when nothing was found), so it is intentionally ignored.
const AGENT_PROVIDER_STORAGE_KEY = 'lantern-agent-provider-choice-v1';

function readStoredAgentProviderChoice(): AgentProviderId | null {
  try {
    return parseAgentProviderId(window.localStorage.getItem(AGENT_PROVIDER_STORAGE_KEY));
  } catch {
    return null;
  }
}

function persistAgentProviderChoice(id: AgentProviderId): void {
  try {
    window.localStorage.setItem(AGENT_PROVIDER_STORAGE_KEY, id);
  } catch {
    // Persisting the preference is best-effort.
  }
}

function emptyProviderInfo(id: AgentProviderId, error: string | null = null): AgentProviderInfo {
  return {
    id,
    name: agentProviderLabel(id),
    available: false,
    acp: false,
    binary: null,
    version: null,
    error,
    present: false,
    cli: null,
  };
}

function fallbackAgentProviders(message: string): AgentProviderInfo[] {
  return AGENT_PROVIDER_IDS.map((id) => emptyProviderInfo(id, message));
}

function updateAgentProvider(
  list: AgentProviderInfo[],
  id: AgentProviderId,
  update: (existing: AgentProviderInfo | null) => AgentProviderInfo,
): AgentProviderInfo[] {
  let found = false;
  const next = list.map((item) => {
    if (item.id !== id) return item;
    found = true;
    return update(item);
  });
  if (!found) next.push(update(null));
  return next;
}

export default function App() {
  const [appState, setAppState] = useState<AppState>(DEFAULT_APP_STATE);
  const [stateLoaded, setStateLoaded] = useState(false);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('dark');

  const [phase, setPhase] = useState<Phase>('welcome');
  const [syncingName, setSyncingName] = useState('');
  const [snapshot, setSnapshot] = useState<RepoSnapshot | null>(null);
  const [view, setView] = useState<WorkbenchView>('overview');
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [readingRecord, setReadingRecord] = useState<ReadingRecord | null>(null);
  const [readingDigestState, setReadingDigestState] = useState<ReadingDigest | null>(null);
  const [readingPhase, setReadingPhase] = useState<'idle' | 'loading' | 'generating'>('idle');
  const [readingError, setReadingError] = useState<string | null>(null);
  const readingSeqRef = useRef(0);
  const [readingFlow, setReadingFlow] = useState<{ id: number; stage: 'choice' | 'setup'; gateEntry: boolean } | null>(null);
  const readingFlowIdRef = useRef(0);
  const [files, setFiles] = useState<FilesSession>(EMPTY_FILES);
  const [fileReloadTick, setFileReloadTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const [flowLens, setFlowLens] = useState<FlowLens>('map');
  const [activeFlowId, setActiveFlowId] = useState<string | null>(null);
  const [userFlowStartId, setUserFlowStartId] = useState<string | null>(null);
  const [selectedStepIndex, setSelectedStepIndex] = useState(0);
  const [stopLoad, setStopLoad] = useState<StopLoadState>(EMPTY_STOP);
  const [stopReloadTick, setStopReloadTick] = useState(0);

  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [tourStep, setTourStep] = useState(0);
  const [tourLens, setTourLens] = useState<TourLens>('point');
  const [tourRef, setTourRef] = useState(0);
  const [tourDeep, setTourDeep] = useState(false);
  const [changeSet, setChangeSet] = useState<ChangeSet | null>(null);
  const [changeLoading, setChangeLoading] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);
  const [selectedChangePath, setSelectedChangePath] = useState<string | null>(null);
  const changeSeqRef = useRef(0);
  const [changeNarration, setChangeNarration] = useState<ChangeNarrationState>({ phase: 'idle', record: null, error: null, dropped: 0 });
  const changeNarrationSeqRef = useRef(0);
  const changeNarrateInFlightRef = useRef(false);
  const changeNarrationCacheRef = useRef<Map<string, ChangeNarrationRecord>>(new Map());
  const [safeSkimFocusSignal, setSafeSkimFocusSignal] = useState(0);
  const [history, setHistory] = useState<HistoryData | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historySeqRef = useRef(0);
  const [selectedDecisionId, setSelectedDecisionId] = useState<string | null>(null);
  const [selectedCommitHash, setSelectedCommitHash] = useState<string | null>(null);
  const [commitDetail, setCommitDetail] = useState<CommitDetail | null>(null);
  const [commitLoading, setCommitLoading] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const commitSeqRef = useRef(0);
  const [selectedCommitFilePath, setSelectedCommitFilePath] = useState<string | null>(null);
  const [commitFileDiff, setCommitFileDiff] = useState<CommitFileDiff | null>(null);
  const [commitFileLoading, setCommitFileLoading] = useState(false);
  const [commitFileError, setCommitFileError] = useState<string | null>(null);
  const commitFileSeqRef = useRef(0);
  const commitFileCacheRef = useRef<Map<string, CommitFileDiff>>(new Map());
  const [blastAnchorId, setBlastAnchorId] = useState<string | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<BlastScenario['id']>('return_shape');

  const [localAgents, setLocalAgents] = useState<string[] | null>(null);
  const [agentProviders, setAgentProviders] = useState<AgentProviderInfo[]>([]);
  const [agentProvidersLoaded, setAgentProvidersLoaded] = useState(false);
  const [agentProviderLoadError, setAgentProviderLoadError] = useState<string | null>(null);
  const [agentProviderId, setAgentProviderId] = useState<AgentProviderId | null>(() => readStoredAgentProviderChoice());
  const [agentReadGrants, setAgentReadGrants] = useState<string[]>(() => loadAgentReadGrants());
  const grantAgentReadFolders = (folders: string[]) => {
    setAgentReadGrants((prev) => saveAgentReadGrants(addAgentReadGrants(prev, folders)));
  };
  const revokeAgentReadGrant = (folder: string) => {
    setAgentReadGrants((prev) => saveAgentReadGrants(removeAgentReadGrant(prev, folder)));
  };
  const [agentChooserReason, setAgentChooserReason] = useState<AgentProviderChooserReason | null>(null);
  const [agentChooserStaleId, setAgentChooserStaleId] = useState<AgentProviderId | null>(null);
  const [agentChooserDismissed, setAgentChooserDismissed] = useState(false);
  const [agentChooserProbingId, setAgentChooserProbingId] = useState<AgentProviderId | null>(null);
  const [agentChooserError, setAgentChooserError] = useState<{ id: AgentProviderId; message: string } | null>(null);
  const [agentProbing, setAgentProbing] = useState(false);
  const agentProbeSeqRef = useRef(0);
  const [agentModels, setAgentModels] = useState<Partial<Record<AgentProviderId, string | null>>>({});
  const [agentDockOpen, setAgentDockOpen] = useState<boolean>(() => readAgentDockPrefs().open);
  const [agentDockWidth, setAgentDockWidth] = useState<number>(() => readAgentDockPrefs().width);
  const [shellMode, setShellMode] = useState<ShellMode>(() => readShellMode());
  const agentMode = shellMode === 'agent';
  const [agentWorkspace, setAgentWorkspace] = useState<AgentWorkspaceSnapshot | null>(null);
  const agentWorkspaceApiRef = useRef<AgentWorkspaceApi | null>(null);
  const [agentContextStore, setAgentContextStore] = useState<Record<string, AgentContextPref>>(() => readAgentContextStore());
  const [agentFolderPromptOpen, setAgentFolderPromptOpen] = useState(false);
  const agentRailScope = agentProviderId ? agentHistoryScope(null, agentProviderId) : null;
  useEffect(() => {
    try {
      window.localStorage.setItem(AGENT_CONTEXT_STORAGE_KEY, serializeContextStore(agentContextStore));
    } catch {
      // Storing UI preferences is best-effort.
    }
  }, [agentContextStore]);
  const dockPrefsRef = useRef({ open: agentDockOpen, width: agentDockWidth });
  dockPrefsRef.current = { open: agentDockOpen, width: agentDockWidth };
  const [agentFocusSignal, setAgentFocusSignal] = useState(0);
  const [askAttachment, setAskAttachment] = useState<AgentAttachment | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() => window.innerWidth);
  const [zoomLevel, setZoomLevel] = useState<number>(() => readStoredZoomLevel());
  const [navStacks, setNavStacks] = useState<NavStacks>({});
  const lastNavKeyRef = useRef<string | null>(null);
  const lastNavLocRef = useRef<NavLocation | null>(null);
  const restoringNavRef = useRef(false);
  const goBackRef = useRef<() => void>(() => undefined);
  const focusRequestRef = useRef<(() => HTMLElement | null) | null>(null);
  const [focusRequestSeq, setFocusRequestSeq] = useState(0);
  const [cursor, setCursor] = useState<CursorPosition>({ line: 1, column: 1 });
  const [lspState, setLspState] = useState<LspLoadState>(EMPTY_LSP_STATE);
  const [bottomPanel, setBottomPanel] = useState<BottomPanelKind | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('appearance');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [openFolderPromptOpen, setOpenFolderPromptOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pluginTab, setPluginTab] = useState<PluginTab>('discover');
  const [pluginDetail, setPluginDetail] = useState<string | null>(null);
  const [activePluginId, setActivePluginId] = useState<string | null>(null);
  const [pluginSurfaceTitle, setPluginSurfaceTitle] = useState<string | null>(null);
  const [pluginPanel, setPluginPanel] = useState<PluginUiPanel | null>(null);
  const [pluginPanelEvent, setPluginPanelEvent] = useState<{ id: string; seq: number } | null>(null);
  const [pluginSkillState, setPluginSkillState] = useState<PluginSkillState | null>(null);
  const [pluginSkillName, setPluginSkillName] = useState<{ pluginId: string; name: string | null } | null>(null);
  const [activePluginWorkspacePath, setActivePluginWorkspacePath] = useState<string | null>(null);
  const [pluginWorkspaceTick, setPluginWorkspaceTick] = useState(0);
  const [pluginAgentAttachment, setPluginAgentAttachment] = useState<AgentAttachment | null>(null);
  const [pluginVisualReview, setPluginVisualReview] = useState<{ pluginId: string; seq: number; request: VisualReviewRequest } | null>(null);
  const [agentClearSignal, setAgentClearSignal] = useState<{ pluginId: string; seq: number } | null>(null);
  const activeRepoPath = snapshot?.repoPath ?? null;
  // Switching plugin or repository drops every per-surface value so a reopened plugin starts clean.
  useEffect(() => { setPluginSurfaceTitle(null); setPluginAgentAttachment(null); setPluginVisualReview(null); setPluginSkillName(null); setPluginPanel(null); setPluginPanelEvent(null); }, [activePluginId, activeRepoPath]);
  // Leaving the plugin view resets the selected skill too; a reopened surface must select its own via agent.useSkill.
  useEffect(() => { if (view !== 'plugin') { setPluginSkillName(null); setPluginVisualReview(null); setPluginPanel(null); setPluginPanelEvent(null); } }, [view]);
  const [pluginCategory, setPluginCategory] = useState<'all' | PluginCategory>('all');
  const [pluginDialog, setPluginDialog] = useState<PluginDialogState | null>(null);

  const showToast = (message: string) => setToast(message);
  const planned = (label: string, version: string) => setToast(plannedMessage(label, version));
  const closeOverlays = () => {
    setPaletteOpen(false);
    setSettingsOpen(false);
  };

  const refreshLocalAgents = async (): Promise<void> => {
    try {
      const found = await detectLocalAgents();
      setLocalAgents(found);
    } catch {
      setLocalAgents([]);
    }
  };

  const applyInitialProviderProbe = (providers: AgentProviderInfo[]): void => {
    setAgentProviders(providers);
    const stored = readStoredAgentProviderChoice();
    const choice = resolveStartupProviderChoice(providers, stored);
    setAgentProviderId(choice.providerId);
    if (choice.chooser === 'none') {
      setAgentChooserReason(null);
      setAgentChooserStaleId(null);
      return;
    }
    setAgentChooserReason(choice.chooser);
    setAgentChooserStaleId(choice.staleProviderId);
    setAgentChooserDismissed(false);
    setAgentChooserError(null);
  };

  // Fast initial list: reports which CLIs and adapters are present without installing anything.
  // It never picks a default provider: with no explicit choice the chooser asks the user.
  const loadAgentProviders = async (): Promise<void> => {
    setAgentProbing(true);
    try {
      const providers = await fetchAgentProviders();
      setAgentProviderLoadError(null);
      applyInitialProviderProbe(providers);
    } catch (error) {
      const message = errorMessage(error);
      setAgentProviderLoadError(message);
      applyInitialProviderProbe(fallbackAgentProviders(message));
    } finally {
      setAgentProvidersLoaded(true);
      setAgentProbing(false);
    }
  };

  // Refresh the provider list (chooser "Check again") without changing the current choice.
  const refreshAgentProviderList = async (): Promise<void> => {
    setAgentProbing(true);
    setAgentChooserError(null);
    try {
      const providers = await fetchAgentProviders();
      setAgentProviderLoadError(null);
      setAgentProviders(providers);
    } catch (error) {
      const message = errorMessage(error);
      setAgentProviderLoadError(message);
      setAgentProviders(fallbackAgentProviders(message));
    } finally {
      setAgentProbing(false);
    }
  };

  // Explicit probe of one provider: installs a missing adapter on demand and replaces its entry.
  const probeAgentProvider = async (id: AgentProviderId): Promise<AgentProviderInfo | null> => {
    const seq = ++agentProbeSeqRef.current;
    setAgentProbing(true);
    try {
      const info = await agentProbe(id);
      setAgentProviders((prev) => updateAgentProvider(prev, id, (existing) => ({
        ...(existing ?? emptyProviderInfo(id)),
        ...info,
        id,
      })));
      return info;
    } catch (error) {
      const message = errorMessage(error);
      const failed: AgentProviderInfo = { ...emptyProviderInfo(id, message), present: true };
      setAgentProviders((prev) => updateAgentProvider(prev, id, (existing) => ({
        ...(existing ?? failed),
        id,
        available: false,
        acp: false,
        binary: null,
        version: null,
        error: message,
      })));
      return failed;
    } finally {
      if (agentProbeSeqRef.current === seq) setAgentProbing(false);
    }
  };

  const refreshAgentProvider = async (): Promise<void> => {
    if (agentProviderId) await probeAgentProvider(agentProviderId);
  };

  // Explicit choice from the Agent panel or Settings: persists immediately and probes/installs.
  const changeAgentProvider = (id: string): void => {
    const nextId = normalizeAgentProviderId(id);
    persistAgentProviderChoice(nextId);
    setAgentProviderId(nextId);
    setAgentChooserReason(null);
    setAgentChooserStaleId(null);
    setAgentChooserError(null);
    setAgentChooserDismissed(true);
    void probeAgentProvider(nextId);
  };

  // Choice inside the chooser: install/probe first, persist only when the provider is ACP-ready.
  const chooseAgentFromChooser = async (id: AgentProviderId): Promise<void> => {
    if (agentChooserProbingId) return;
    setAgentChooserProbingId(id);
    setAgentChooserError(null);
    const info = await probeAgentProvider(id);
    setAgentChooserProbingId(null);
    if (info && info.available && info.acp) {
      persistAgentProviderChoice(id);
      setAgentProviderId(id);
      setAgentChooserReason(null);
      setAgentChooserStaleId(null);
      setAgentChooserError(null);
      return;
    }
    setAgentChooserError({ id, message: info?.error?.trim() || agentProviderLabel(id) + ' ACP is not ready.' });
  };

  const openAgentProviderChooser = (): void => {
    setAgentChooserReason('manual');
    setAgentChooserStaleId(null);
    setAgentChooserError(null);
    setAgentChooserDismissed(false);
  };

  const dismissAgentProviderChooser = (): void => {
    if (agentChooserProbingId) return;
    setAgentChooserDismissed(true);
  };

  const agentChooserOpen = agentProvidersLoaded && !agentChooserDismissed && (agentChooserReason !== null || agentProviderId === null);

  // Load local app state once.
  useEffect(() => {
    let cancelled = false;
    void loadAppState()
      .then((raw) => {
        if (!cancelled && raw) setAppState(normalizeAppState(raw));
      })
      .catch(() => {
        // Defaults are enough to open the Welcome layer.
      })
      .finally(() => {
        if (!cancelled) setStateLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Detect local CLI agents and load the fast ACP provider list (no adapter install or session starts here).
  useEffect(() => {
    void refreshLocalAgents();
    void loadAgentProviders();
  }, []);

  // Persist after user changes or initial hydration.
  useEffect(() => {
    if (!stateLoaded) return;
    void saveAppState(appState);
  }, [appState, stateLoaded]);

  // Resolve theme preference (including System) and reduced motion.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => setResolvedTheme(resolveTheme(appState.theme, media.matches));
    apply();
    if (appState.theme === 'system') {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
    return undefined;
  }, [appState.theme]);

  // Apply the resolved theme in a layout effect so a preference click paints (and reads) the new
  // dataset in the same commit instead of waiting for a later passive-effect pass.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = appState.reduceMotion ? 'true' : 'false';
  }, [appState.reduceMotion]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ZOOM_STORAGE_KEY, String(zoomLevel));
    } catch {
      // Local preference is best-effort.
    }
    if (!isTauriRuntime()) return;
    void getCurrentWebview().setZoom(zoomLevel).catch(() => undefined);
  }, [zoomLevel]);

  useEffect(() => {
    if (!isTauriRuntime()) return undefined;
    const isMac = navigator.userAgent.includes('Mac');
    const onKeyDown = (event: KeyboardEvent) => {
      const action = zoomActionFromEvent(event, isMac);
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      setZoomLevel((current) => nextZoom(current, action));
    };
    // Capture phase so Cmd+= / Cmd+- / Cmd+0 work even when Monaco or the terminal has focus.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          AGENT_DOCK_STORAGE_KEY,
          serializeAgentDockPrefs({ open: agentDockOpen, width: agentDockWidth }),
        );
      } catch {
        // Local preference is best-effort.
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [agentDockOpen, agentDockWidth]);

  useEffect(() => {
    const flushDockPrefs = () => {
      try {
        window.localStorage.setItem(AGENT_DOCK_STORAGE_KEY, serializeAgentDockPrefs(dockPrefsRef.current));
      } catch {
        // Local preference is best-effort.
      }
    };
    window.addEventListener('pagehide', flushDockPrefs);
    return () => window.removeEventListener('pagehide', flushDockPrefs);
  }, []);

  // Toast auto-dismiss.
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => {
      setToast((current) => (current === toast ? null : current));
    }, 4200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const territory = useMemo(() => (snapshot ? deriveTerritory(snapshot) : null), [snapshot]);

  const activeReadingRecord = useMemo(
    () => (readingRecord && snapshot && readingRecord.repoPath === snapshot.repoPath ? readingRecord : null),
    [readingRecord, snapshot],
  );
  const readingStale = Boolean(
    activeReadingRecord && snapshot && isReadingStale(activeReadingRecord, snapshot.repoPath, snapshot.codeMap.graphStamp ?? ''),
  );
  const areasModel = useMemo(
    () => (territory ? buildSystemAreas(territory, activeReadingRecord, snapshot?.graph ?? null, { stale: readingStale }) : null),
    [territory, activeReadingRecord, snapshot, readingStale],
  );
  const selectedArea = useMemo(
    () => areasModel?.areas.find((area) => area.id === selectedAreaId) ?? null,
    [areasModel, selectedAreaId],
  );

  useEffect(() => {
    const repoPath = snapshot?.repoPath ?? null;
    readingSeqRef.current += 1;
    setReadingDigestState(null);
    setReadingError(null);
    setReadingPhase('idle');
    if (!repoPath) {
      setReadingRecord(null);
      return;
    }
    let cancelled = false;
    const seq = readingSeqRef.current;
    void readingStoreGet(repoPath)
      .then((raw) => {
        if (cancelled || readingSeqRef.current !== seq) return;
        const record = loadReadingRecord(raw);
        setReadingRecord(record && record.repoPath === repoPath ? record : null);
      })
      .catch(() => {
        if (!cancelled && readingSeqRef.current === seq) setReadingRecord(null);
      });
    return () => {
      cancelled = true;
    };
  }, [snapshot?.repoPath]);

  useEffect(() => {
    const visible = visibleAreas(areasModel, appState.showSupportFolders);
    setSelectedAreaId((current) => (current && visible.some((area) => area.id === current) ? current : null));
  }, [areasModel, appState.showSupportFolders]);

  useEffect(() => {
    if (view === 'area' && !selectedArea) setView('overview');
  }, [view, selectedArea]);

  // Coverage was absorbed into the Syllabus (Itinerario): the legacy view aliases the index.
  useEffect(() => {
    if (view === 'coverage') setView('syllabus');
  }, [view]);

  // Move focus to the destination's anchor after a deliberate navigation (chapter title, map node…).
  useEffect(() => {
    if (!focusRequestSeq) return;
    const target = focusRequestRef.current;
    focusRequestRef.current = null;
    if (!target) return;
    const frame = window.requestAnimationFrame(() => target()?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [focusRequestSeq]);

  // A disabled plugin (or uninstalled surface) cannot stay open: fall back to the plugins page.
  useEffect(() => {
    if (phase !== 'workbench') return;
    if (view === 'plugin') {
      const stillAvailable = activePluginId !== null && pluginStatus(appState.plugins, activePluginId, snapshot?.repoPath ?? null) === 'installed-enabled';
      if (!stillAvailable) {
        setActivePluginId(null);
        setView('plugins');
        if (activePluginId) setPluginDetail(activePluginId);
      }
      return;
    }
    const disabledBuiltin = BUILTIN_IDS.find((id) => appState.plugins.builtins[id] === false && viewUsesBuiltin(view, id));
    if (disabledBuiltin) {
      setView('plugins');
      setPluginDetail(disabledBuiltin);
    }
  }, [view, phase, activePluginId, appState.plugins, snapshot?.repoPath]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarOpen ? '1' : '0');
    } catch {
      // Local preference is best-effort; the sidebar still works without storage.
    }
  }, [sidebarOpen]);

  useEffect(() => {
    if (CONTEXTUAL_SIDEBAR_VIEWS.includes(view)) setSidebarOpen(true);
  }, [view]);

  const proposals = useMemo(
    () => (snapshot ? deriveFlowProposals(snapshot.graph, snapshot.codeMap.graphStamp ?? '') : []),
    [snapshot],
  );
  const userFlow = useMemo(
    () =>
      snapshot?.graph && userFlowStartId
        ? deriveFlowFromNode(snapshot.graph, userFlowStartId, snapshot.codeMap.graphStamp ?? '')
        : null,
    [snapshot, userFlowStartId],
  );
  const allFlows = useMemo(() => (userFlow ? [userFlow, ...proposals] : proposals), [userFlow, proposals]);
  const activeFlow = useMemo(() => {
    if (allFlows.length === 0) return null;
    return findFlowById(allFlows, activeFlowId) ?? proposals[0] ?? allFlows[0] ?? null;
  }, [allFlows, proposals, activeFlowId]);
  const safeStepIndex = activeFlow ? Math.max(0, Math.min(selectedStepIndex, activeFlow.steps.length - 1)) : 0;
  const activeStep = activeFlow?.steps[safeStepIndex] ?? null;

  const readingIsFresh = Boolean(
    activeReadingRecord && areasModel && areasModel.source === 'agent' && areasModel.status === 'fresh',
  );
  const syllabusProgram = useMemo(
    () =>
      territory && snapshot?.graph && areasModel
        ? buildSyllabusProgram({
            repoPath: snapshot.repoPath,
            graphStamp: snapshot.codeMap.graphStamp ?? '',
            repoFiles: snapshot.repoFiles,
            territory,
            graph: snapshot.graph,
            areas: areasModel,
            reading: activeReadingRecord?.reading ?? null,
            readingFresh: readingIsFresh,
            readingStale,
          })
        : null,
    [territory, snapshot, areasModel, activeReadingRecord, readingIsFresh, readingStale],
  );
  const syllabusOverview = useMemo(
    () => (syllabusProgram ? deriveSyllabusOverview(syllabusProgram, appState.syllabusProgress) : null),
    [syllabusProgram, appState.syllabusProgress],
  );
  const selectedChapter = useMemo(() => {
    const item = chapterProgressForId(syllabusOverview, activeChapterId);
    return item ?? syllabusOverview?.nextChapter ?? syllabusOverview?.chapters[0] ?? null;
  }, [syllabusOverview, activeChapterId]);
  const programmeMode: 'fresh' | 'derived' | 'stale' = readingStale ? 'stale' : readingIsFresh ? 'fresh' : 'derived';
  const missingNarration = Boolean(programmeMode === 'fresh' && syllabusProgram && syllabusProgram.derivedChapters > 0);
  const systemJourney = useMemo(
    () =>
      buildSystemJourney({
        model: areasModel,
        readingRecord: activeReadingRecord,
        readingFresh: readingIsFresh,
        syllabus: syllabusOverview,
        proposals,
        showSupport: appState.showSupportFolders,
      }),
    [areasModel, activeReadingRecord, readingIsFresh, syllabusOverview, proposals, appState.showSupportFolders],
  );
  const areaJourney = useMemo(
    () =>
      buildAreaJourney({
        area: selectedArea,
        model: areasModel,
        readingRecord: activeReadingRecord,
        readingFresh: readingIsFresh,
        syllabus: syllabusOverview,
        proposals,
        showSupport: appState.showSupportFolders,
      }),
    [selectedArea, areasModel, activeReadingRecord, readingIsFresh, syllabusOverview, proposals, appState.showSupportFolders],
  );
  const areaCard = useMemo(
    () =>
      selectedArea
        ? buildAreaCardModel({
            area: selectedArea,
            model: areasModel,
            readingRecord: activeReadingRecord,
            readingFresh: readingIsFresh,
            proposals,
            syllabus: syllabusOverview,
          })
        : null,
    [selectedArea, areasModel, activeReadingRecord, readingIsFresh, proposals, syllabusOverview],
  );
  const selectedAreaNeighbors = useMemo(
    () =>
      selectedArea && areasModel
        ? incidentAreaLinks(areasModel, selectedArea.id).filter(
            (entry) => appState.showSupportFolders || entry.area.kind !== 'support',
          )
        : [],
    [selectedArea, areasModel, appState.showSupportFolders],
  );
  const compassJourney = view === 'overview' && !selectedArea ? systemJourney : areaJourney;

  const navLocationLabel = (loc: Omit<NavLocation, 'label'>): string => {
    const pad = (value: number) => String(value).padStart(2, '0');
    switch (loc.view) {
      case 'overview':
        return 'Overview';
      case 'area':
        return areasModel?.areas.find((area) => area.id === loc.selectedAreaId)?.name ?? 'Area';
      case 'flow':
        return (loc.activeFlowId ? findFlowById(allFlows, loc.activeFlowId)?.title : null) ?? 'Flow';
      case 'stop': {
        const flow = loc.activeFlowId ? findFlowById(allFlows, loc.activeFlowId) : null;
        return flow ? 'Stop ' + Math.min(loc.selectedStepIndex + 1, flow.steps.length) + ' of ' + flow.steps.length : 'Stop';
      }
      case 'coverage':
      case 'syllabus':
        return 'Syllabus';
      case 'chapter': {
        const item = chapterProgressForId(syllabusOverview, loc.activeChapterId);
        return item ? 'Chapter ' + pad(item.chapter.num) : 'Chapter';
      }
      case 'tour': {
        const item = chapterProgressForId(syllabusOverview, loc.activeChapterId);
        return item ? 'Chapter ' + pad(item.chapter.num) + ' tour' : 'Tour';
      }
      case 'files':
        return loc.activeFilePath ? baseName(loc.activeFilePath) : 'Files';
      case 'changes':
        return 'Changes';
      case 'change-diff':
        return loc.selectedChangePath ? baseName(loc.selectedChangePath) : 'Diff proof';
      case 'history':
        return 'History';
      case 'history-decision':
        return history?.decisions.find((decision) => decision.id === loc.selectedDecisionId)?.title ?? 'Decision';
      case 'history-commit':
        return loc.selectedCommitHash ? loc.selectedCommitHash.slice(0, 7) : 'Commit';
      case 'blast-radius':
        return 'Blast radius';
      case 'blast-scenario':
        return 'Break scenario';
      case 'plugins': {
        if (loc.pluginDetail) {
          const builtin = builtinById(loc.pluginDetail);
          if (builtin) return builtin.name;
          const record = installedRecord(appState.plugins, loc.pluginDetail, snapshot?.repoPath ?? null);
          const definition = record ? installedDefinition(record) : bundledById(loc.pluginDetail);
          return definition?.name ?? 'Plugins & Marketplace';
        }
        if (loc.pluginTab === 'installed') return 'Installed';
        if (loc.pluginTab === 'updates') return 'Updates';
        if (loc.pluginTab === 'local') return 'Local plugins';
        return 'Marketplace';
      }
      case 'plugin': {
        const record = loc.activePluginId ? installedRecord(appState.plugins, loc.activePluginId, snapshot?.repoPath ?? null) : null;
        return (record ? installedDefinition(record)?.name : null) ?? 'Plugin';
      }
      case 'settings':
        return 'Settings';
      default:
        return 'Back';
    }
  };
  const navLocationFields = {
    view: canonicalView(view),
    selectedAreaId,
    selectedPartId,
    activeFlowId,
    userFlowStartId,
    selectedStepIndex,
    flowLens,
    activeChapterId,
    tourStep,
    tourLens,
    tourRef,
    tourDeep,
    activeFilePath: files.activePath,
    selectedChangePath,
    selectedDecisionId,
    selectedCommitHash,
    selectedCommitFilePath,
    blastAnchorId,
    activeScenarioId,
    pluginTab,
    pluginDetail,
    activePluginId,
    settingsSection,
  };
  const locationKey = navKey(navLocationFields);
  const navLocation: NavLocation = { ...navLocationFields, label: navLocationLabel(navLocationFields) };
  const currentNavSection = navSection(navLocationFields);
  const navTarget = topSectionNav(navStacks, currentNavSection);
  const repoPathForNav = snapshot?.repoPath ?? null;

  const navFieldsFor = (view: WorkbenchView, overrides: Partial<NavLocationFields> = {}): NavLocationFields => ({
    ...EMPTY_NAV_FIELDS,
    view,
    ...overrides,
  });
  const navLocationFor = (fields: NavLocationFields): NavLocation => ({ ...fields, label: navLocationLabel(fields) });
  /** Roots inside the destination section when a link jumps there from another rail item. */
  const sectionRootTrail = (target: NavLocationFields): NavLocation[] =>
    sectionRootSteps(target).map((step) =>
      navLocationFor(navFieldsFor(step.view, step.activeChapterId ? { activeChapterId: step.activeChapterId } : {})),
    );

  // Reset every section history when the repository changes.
  useEffect(() => {
    setNavStacks({});
    lastNavKeyRef.current = null;
    lastNavLocRef.current = null;
    restoringNavRef.current = false;
  }, [repoPathForNav]);

  // Record the previous location in its own rail section; links across sections seed destination roots instead.
  useEffect(() => {
    if (phase !== 'workbench' || !snapshot) {
      lastNavKeyRef.current = null;
      return;
    }
    if (lastNavKeyRef.current === null) {
      lastNavKeyRef.current = locationKey;
      lastNavLocRef.current = navLocation;
      return;
    }
    if (restoringNavRef.current) {
      restoringNavRef.current = false;
      lastNavKeyRef.current = locationKey;
      lastNavLocRef.current = navLocation;
      return;
    }
    if (locationKey !== lastNavKeyRef.current) {
      const previous = lastNavLocRef.current;
      if (previous) {
        if (navSection(previous) === currentNavSection) {
          setNavStacks((stacks) => pushSectionNav(stacks, previous, navLocationFields));
        } else {
          const trail = sectionRootTrail(navLocationFields);
          setNavStacks((stacks) => seedSectionNav(stacks, currentNavSection, trail));
        }
      }
      lastNavKeyRef.current = locationKey;
    }
    lastNavLocRef.current = navLocation;
    // locationKey identifies the place; the latest snapshot lives in lastNavLocRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationKey, phase, snapshot?.repoPath]);

  // Keep the latest full location (step, lens, tour position) for the next push.
  useEffect(() => {
    if (phase !== 'workbench' || !snapshot) return;
    if (lastNavKeyRef.current === locationKey) lastNavLocRef.current = navLocation;
  });

  // A step counts as seen the moment its code appears in the tour; finishing all steps marks the chapter read.
  useEffect(() => {
    if (view !== 'tour' || !snapshot || !selectedChapter) return;
    const chapter = selectedChapter.chapter;
    const stepIndex = Math.max(0, Math.min(tourStep, chapter.steps.length - 1));
    const step = chapter.steps[stepIndex];
    if (!step) return;
    setAppState((prev) => {
      const record = prev.syllabusProgress[snapshot.repoPath]?.[chapter.id];
      if (record && record.key === chapter.key && record.seen.includes(step.id)) return prev;
      const next = markSyllabusStepSeen(prev.syllabusProgress, snapshot.repoPath, chapter, stepIndex, Date.now());
      return next === prev.syllabusProgress ? prev : { ...prev, syllabusProgress: next };
    });
  }, [view, snapshot, selectedChapter, tourStep]);

  const changeEntry = useMemo(
    () => deriveChangeEntry(changeSet, snapshot?.graph ?? null),
    [changeSet, snapshot?.graph],
  );
  const changeFingerprint = useMemo(() => changeSetFingerprint(changeSet, changeEntry), [changeSet, changeEntry]);
  const changeNarrationMatches = Boolean(
    changeNarration.record &&
      snapshot &&
      changeNarration.record.repoPath === snapshot.repoPath &&
      changeFingerprint &&
      changeNarration.record.fingerprint === changeFingerprint,
  );
  const displayChangeEntry = useMemo(
    () => applyChangeNarration(changeEntry, changeNarrationMatches ? changeNarration.record : null, changeFingerprint),
    [changeEntry, changeNarration.record, changeNarrationMatches, changeFingerprint],
  );
  const changeSummary = useMemo(
    () =>
      changeSet
        ? {
            files: changeEntry.stats.files,
            added: changeEntry.stats.added,
            removed: changeEntry.stats.removed,
            units: changeEntry.stats.units,
          }
        : null,
    [changeSet, changeEntry],
  );
  const selectedChangeFile = useMemo(() => {
    if (!selectedChangePath) return null;
    for (const unit of changeEntry.units) {
      const found = unit.files.find((file) => file.path === selectedChangePath);
      if (found) return found;
    }
    return changeEntry.noiseFiles.find((file) => file.path === selectedChangePath) ?? null;
  }, [selectedChangePath, changeEntry]);
  const selectedChangeDiff = useMemo(
    () => (selectedChangeFile ? parseUnifiedDiff(selectedChangeFile.diff, 500) : null),
    [selectedChangeFile],
  );
  const selectedChangeCanOpen = Boolean(
    selectedChangeFile && snapshot?.repoFiles.includes(selectedChangeFile.path),
  );

  const selectedDecision = useMemo(
    () => history?.decisions.find((decision) => decision.id === selectedDecisionId) ?? null,
    [history, selectedDecisionId],
  );
  const selectedDecisionCheck = useMemo(
    () =>
      selectedDecision
        ? reasoningCheckForDecision(selectedDecision, snapshot?.graph ?? null, snapshot?.repoFiles ?? [])
        : null,
    [selectedDecision, snapshot?.graph, snapshot?.repoFiles],
  );
  const selectedCommit = useMemo(
    () => history?.commits.find((commit) => commit.hash === selectedCommitHash) ?? null,
    [history, selectedCommitHash],
  );
  const selectedCommitCheck = useMemo(() => {
    if (!selectedCommit) return null;
    const files = commitDetail && commitDetail.hash === selectedCommit.hash && commitDetail.files.length > 0
      ? commitDetail.files
      : selectedCommit.files;
    return currentCheckForCommit({ files }, snapshot?.graph ?? null, snapshot?.repoFiles ?? []);
  }, [selectedCommit, commitDetail, snapshot?.graph, snapshot?.repoFiles]);

  const blastRadius = useMemo(
    () =>
      snapshot?.graph && blastAnchorId
        ? deriveBlastRadius(snapshot.graph, blastAnchorId, proposals, snapshot.codeMap.graphStamp ?? '')
        : null,
    [snapshot?.graph, blastAnchorId, proposals, snapshot?.codeMap.graphStamp],
  );
  const blastScenarios = useMemo(() => (blastRadius ? buildScenarios(blastRadius) : []), [blastRadius]);
  const activeScenario = blastScenarios.find((scenario) => scenario.id === activeScenarioId) ?? blastScenarios[0] ?? null;
  const blastLeaf = useMemo(() => (blastRadius ? deriveLeaf(blastRadius) : null), [blastRadius]);
  const leafCandidates = useMemo(() => listLeafCandidates(snapshot?.graph ?? null, 8), [snapshot?.graph]);
  const stopKey =
    view === 'stop' && snapshot && activeFlow && activeStep
      ? stopCacheKey(snapshot.repoPath, activeFlow.id, activeStep.nodeId, activeStep.path, activeStep.span)
      : '';
  const stopFile = stopKey && stopLoad.key === stopKey ? stopLoad.file : null;
  const stopFileLoading = Boolean(stopKey) && (stopLoad.key !== stopKey || stopLoad.loading);
  const stopFileError = stopKey && stopLoad.key === stopKey ? stopLoad.error : null;
  const stopHighlight = activeStep && stopFile ? resolveHighlight(activeStep.range, stopFile.lineCount) : null;
  const stopParagraphs = useMemo(() => (activeFlow ? buildNarrative(activeFlow) : []), [activeFlow]);
  const activeParagraph = activeFlow && activeStep ? stopParagraphs[safeStepIndex] ?? null : null;
  const stopConnections = useMemo(
    () => (activeStep && snapshot?.graph ? deriveNodeConnections(snapshot.graph, activeStep.nodeId) : { callers: [], callees: [] }),
    [activeStep, snapshot],
  );

  const stopStale = Boolean(
    activeParagraph?.stale || (stopFile && !stopHighlight) || (Boolean(stopFileError) && !stopFileLoading),
  );
  let stopStaleReason: string | null = null;
  if (activeStep && activeStep.range === null) {
    stopStaleReason = 'The Trail snapshot has no readable line span for this node.';
  } else if (stopFileError) {
    stopStaleReason = 'Could not read ' + (activeStep?.path ?? 'the file') + ': ' + stopFileError;
  } else if (activeStep && stopFile && !stopHighlight) {
    stopStaleReason = 'Span ' + stepSpanLabel(activeStep) + ' falls outside the current ' + stopFile.lineCount + ' lines.';
  }

  // Load the active Stop/Proof file locally; cache per flow step, retry on demand.
  useEffect(() => {
    if (view !== 'stop' || !snapshot || !activeFlow || !activeStep) return;
    const key = stopCacheKey(snapshot.repoPath, activeFlow.id, activeStep.nodeId, activeStep.path, activeStep.span);
    let cancelled = false;
    setStopLoad((prev) => ({
      key,
      file: prev.key === key && stopReloadTick === 0 ? prev.file : null,
      loading: true,
      error: null,
    }));
    readRepoFile(snapshot.repoPath, activeStep.path)
      .then((data) => {
        if (!cancelled) setStopLoad({ key, file: data, loading: false, error: null });
      })
      .catch((error) => {
        if (!cancelled) setStopLoad({ key, file: null, loading: false, error: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
    // stopReloadTick intentionally retries the same anchor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, snapshot?.repoPath, activeFlow?.id, activeStep?.nodeId, activeStep?.path, activeStep?.span, stopReloadTick]);

  /* ---------- LSP target, state and actions ---------- */

  const lspTarget = useMemo(() => {
    if (view === 'files' && files.file) {
      return { key: 'file:' + files.file.path, path: files.file.path, language: files.file.language, text: files.file.text };
    }
    if (view === 'stop' && activeStep && stopFile) {
      return {
        key: 'stop:' + (activeFlow?.id ?? '') + ':' + activeStep.nodeId,
        path: activeStep.path,
        language: stopFile.language,
        text: stopFile.text,
      };
    }
    return null;
  }, [view, files.file, activeStep, activeFlow?.id, stopFile]);
  const lspActiveKey = lspTarget?.key ?? '';
  const lspDisplay: LspLoadState = lspTarget
    ? lspState.key === lspTarget.key
      ? lspState
      : { ...EMPTY_LSP_STATE, key: lspTarget.key, status: 'loading' }
    : EMPTY_LSP_STATE;
  const lspMarkers = useMemo(
    () => (lspTarget && lspState.key === lspTarget.key && lspState.status === 'ready' ? buildLspMarkers(lspState.diagnostics) : []),
    [lspTarget, lspState],
  );
  const lspProblems = useMemo(
    () => (lspTarget && lspState.key === lspTarget.key && lspState.status === 'ready' ? diagnosticProblems(lspState.diagnostics) : []),
    [lspTarget, lspState],
  );

  useEffect(() => {
    setCursor({ line: 1, column: 1 });
  }, [lspActiveKey]);

  useEffect(() => {
    const target = lspTarget;
    if (!target) {
      setLspState(EMPTY_LSP_STATE);
      return undefined;
    }
    const language = lspLanguageFor(target.language);
    if (!language) {
      setLspState({
        ...EMPTY_LSP_STATE,
        key: target.key,
        status: 'unsupported',
        error: 'No language server is configured for ' + languageLabel(target.language) + '.',
      });
      return undefined;
    }
    if (!snapshot) return undefined;
    let cancelled = false;
    const repoPath = snapshot.repoPath;
    setLspState({ key: target.key, status: 'loading', server: null, diagnostics: [], error: null, diagnosticsPublished: false });
    const run = async () => {
      try {
        const opened = await lspOpenFile(repoPath, language, target.path, target.text);
        if (cancelled) return;
        setLspState({ key: target.key, status: 'ready', server: opened.server, diagnostics: [], error: null, diagnosticsPublished: false });
        for (let attempt = 0; attempt < 32; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          if (cancelled) return;
          const result = await lspDiagnostics(repoPath, language, target.path);
          if (cancelled) return;
          if (result.ready) {
            setLspState({
              key: target.key,
              status: 'ready',
              server: opened.server,
              diagnostics: result.diagnostics,
              error: null,
              diagnosticsPublished: true,
            });
            return;
          }
        }
      } catch (error) {
        if (!cancelled) {
          setLspState({
            key: target.key,
            status: 'unavailable',
            server: null,
            diagnostics: [],
            error: errorMessage(error),
            diagnosticsPublished: false,
          });
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lspActiveKey, snapshot?.repoPath]);

  /* ---------- agent scope and right-dock Agent panel ---------- */

  const activeAgentProvider = agentProviderId
    ? agentProviders.find((item) => item.id === agentProviderId) ?? null
    : null;
  const activeAgentProviderName = agentProviderId
    ? agentProviderLabel(agentProviderId, agentProviders)
    : 'No provider';
  const activeAgentModel = agentProviderId ? agentModels[agentProviderId] ?? null : null;
  const setActiveAgentModel = (model: string | null): void => {
    if (!agentProviderId) return;
    setAgentModels((prev) => ({ ...prev, [agentProviderId]: model }));
  };
  const agentReady = Boolean(agentProviderId && activeAgentProvider?.available && activeAgentProvider?.acp);
  const agentWorkspaceController = useAgentWorkspaceController({
    enabled: agentMode,
    workbenchRepo: snapshot ? { path: snapshot.repoPath, name: snapshot.repoName, branch: snapshot.branch ?? null } : null,
    recentRepos: appState.recentRepos,
    providerId: agentProviderId,
    providerName: activeAgentProviderName,
    ready: agentReady,
    panelSnapshot: agentWorkspace,
    apiRef: agentWorkspaceApiRef,
  });
  const agentCtl = agentWorkspaceController;
  const agentView = agentCtl.view;
  const chooseAgentWorkingFolder = async () => {
    if (isTauriRuntime()) {
      try {
        const selected = await pickWorkingFolder();
        if (selected) {
          const message = await agentCtl.chooseFolderByPath(selected);
          if (message) showToast('Could not choose working folder: ' + message);
        }
      } catch (error) {
        showToast('Could not open folder picker: ' + errorMessage(error));
      }
      return;
    }
    setAgentFolderPromptOpen(true);
  };
  const changeNarrationViewStatus = changeNarrationStatus({
    agentReady,
    phase: changeNarration.phase,
    error: changeNarration.error,
    record: changeNarration.record,
    fingerprint: changeFingerprint,
  });

  useEffect(() => {
    if (!snapshot) return;
    const repoPath = snapshot.repoPath;
    const fingerprint = changeFingerprint;
    let cancelled = false;
    changeNarrateInFlightRef.current = false;
    changeNarrationSeqRef.current += 1;
    const seq = changeNarrationSeqRef.current;
    const key = fingerprint ? repoPath + '|' + fingerprint : '';
    const cached = fingerprint ? changeNarrationCacheRef.current.get(key) ?? null : null;
    setChangeNarration((prev) => {
      let nextRecord: ChangeNarrationRecord | null;
      if (!fingerprint) nextRecord = null;
      else if (cached) nextRecord = cached;
      else if (prev.record && prev.record.repoPath === repoPath) nextRecord = prev.record;
      else nextRecord = null;
      if (nextRecord === prev.record && prev.phase === 'idle' && !prev.error) return prev;
      return { phase: 'idle', record: nextRecord, error: null, dropped: cached?.dropped ?? 0 };
    });
    if (!fingerprint || cached) return;
    void narrationStoreGet(repoPath, fingerprint)
      .then((raw) => {
        if (cancelled || changeNarrationSeqRef.current !== seq) return;
        const stored = loadChangeNarrationRecord(raw, repoPath, fingerprint);
        if (!stored) return;
        const cache = changeNarrationCacheRef.current;
        if (cache.size >= 12 && !cache.has(key)) {
          const oldest = cache.keys().next().value;
          if (oldest) cache.delete(oldest);
        }
        cache.set(key, stored);
        setChangeNarration((prev) =>
          prev.phase === 'generating'
            ? prev
            : { phase: 'idle', record: stored, error: null, dropped: stored.dropped },
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [snapshot?.repoPath, changeFingerprint]);

  const guideScope = useMemo<GuideScope | null>(() => {
    if (!snapshot || !territory) return null;
    if ((view === 'overview' || view === 'area') && selectedArea) return buildAreaGuideScope(selectedArea);
    if (view === 'flow' && activeFlow) return buildFlowGuideScope(activeFlow, flowLens, safeStepIndex);
    if (view === 'stop' && activeFlow && activeStep) {
      return buildStopGuideScope(activeFlow, safeStepIndex, activeStep, stopFile, stopConnections);
    }
    if (view === 'files' && files.activePath) {
      const inMap = findFileInTerritory(territory, files.activePath);
      return buildFileGuideScope(files.activePath, files.file, inMap ? { partId: inMap.part.id, span: inMap.file.span } : null);
    }
    return null;
  }, [
    snapshot,
    territory,
    view,
    selectedArea,
    activeFlow,
    flowLens,
    safeStepIndex,
    activeStep,
    stopFile,
    stopConnections,
    files.activePath,
    files.file,
  ]);

  const openReadingFlow = (stage: 'choice' | 'setup' = 'setup') => {
    if (!snapshot || !agentReady) return;
    if (readingFlow && readingPhase !== 'idle') return;
    setSettingsOpen(false);
    setReadingError(null);
    setReadingDigestState(null);
    setReadingPhase('idle');
    readingFlowIdRef.current += 1;
    setReadingFlow({ id: readingFlowIdRef.current, stage, gateEntry: false });
  };

  const closeReadingFlow = (outcome: ReadingFlowOutcome) => {
    setReadingFlow(null);
    setReadingPhase('idle');
    setReadingDigestState(null);
    if (outcome === 'overview') {
      closeOverlays();
      setView('overview');
      setSelectedAreaId(null);
      if (snapshot && !selectedPartId) setSelectedPartId(choosePartAfterSnapshot(snapshot, null));
    }
    if (outcome === 'syllabus') {
      closeOverlays();
      setView('syllabus');
    }
  };

  const handleReadingProgress = (progress: ReadingFlowProgress) => {
    setReadingPhase(progress.phase);
    setReadingDigestState(progress.digest);
    setReadingError(progress.error);
  };

  const handleReadingSaved = (record: ReadingRecord) => {
    readingSeqRef.current += 1;
    setReadingRecord(record);
  };

  const narrateChanges = () => {
    if (!snapshot || !changeSet || !agentReady || !agentProviderId || changeEntry.units.length === 0 || changeNarration.phase !== 'idle' || changeNarrateInFlightRef.current) return;
    const activeProvider = agentProviderId;
    changeNarrateInFlightRef.current = true;
    const repoPath = snapshot.repoPath;
    const repoName = snapshot.repoName;
    const units = changeEntry.units;
    const fingerprint = changeFingerprint;
    const model = activeAgentModel;
    const seq = changeNarrationSeqRef.current + 1;
    changeNarrationSeqRef.current = seq;
    setChangeNarration((prev) => ({ ...prev, phase: 'generating', error: null, dropped: 0 }));
    const digest = buildChangeDigest(changeEntry, changeSet, repoName);
    void agentAsk(repoPath, buildChangeNarrationPrompt(digest), model, activeProvider)
      .then((result) => {
        if (changeNarrationSeqRef.current !== seq) return;
        changeNarrateInFlightRef.current = false;
        const parsed = parseChangeNarrationResult(result.text, {
          repoPath,
          fingerprint,
          units,
          model: result.model || model || 'opencode',
          provider: result.provider || activeProvider,
        });
        if (!parsed.ok || !parsed.record) {
          setChangeNarration((prev) => ({ ...prev, phase: 'idle', error: parsed.error ?? 'Agent narration could not be validated.' }));
          return;
        }
        const cache = changeNarrationCacheRef.current;
        const key = repoPath + '|' + fingerprint;
        if (cache.size >= 12 && !cache.has(key)) {
          const oldest = cache.keys().next().value;
          if (oldest) cache.delete(oldest);
        }
        cache.set(key, parsed.record);
        void narrationStoreSet(repoPath, fingerprint, parsed.record).catch(() => undefined);
        setChangeNarration({ phase: 'idle', record: parsed.record, error: null, dropped: parsed.dropped });
      })
      .catch((error) => {
        if (changeNarrationSeqRef.current !== seq) return;
        changeNarrateInFlightRef.current = false;
        setChangeNarration((prev) => ({ ...prev, phase: 'idle', error: errorMessage(error) }));
      });
  };

  const showSafeSkimInSidebar = () => {
    setSidebarOpen(true);
    setSafeSkimFocusSignal((value) => value + 1);
  };

  const loadChanges = async (repoPath: string) => {
    const seq = changeSeqRef.current + 1;
    changeSeqRef.current = seq;
    setChangeLoading(true);
    setChangeError(null);
    try {
      const data = await readChangeSet(repoPath);
      if (changeSeqRef.current !== seq) return;
      setChangeSet(data);
    } catch (error) {
      if (changeSeqRef.current !== seq) return;
      setChangeSet(null);
      setChangeError(errorMessage(error));
    } finally {
      if (changeSeqRef.current === seq) setChangeLoading(false);
    }
  };

  const loadHistory = async (repoPath: string) => {
    const seq = historySeqRef.current + 1;
    historySeqRef.current = seq;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const data = await readHistory(repoPath);
      if (historySeqRef.current !== seq) return;
      setHistory(data);
    } catch (error) {
      if (historySeqRef.current !== seq) return;
      setHistoryError(errorMessage(error));
    } finally {
      if (historySeqRef.current === seq) setHistoryLoading(false);
    }
  };

  const loadCommitFileDiff = async (repoPath: string, hash: string, file: CommitFileStat) => {
    const cacheKey = hash + '|' + file.path + '|' + (file.oldPath ?? '');
    const cached = commitFileCacheRef.current.get(cacheKey);
    if (cached) {
      commitFileSeqRef.current += 1;
      setCommitFileDiff(cached);
      setCommitFileLoading(false);
      setCommitFileError(null);
      return;
    }
    const seq = commitFileSeqRef.current + 1;
    commitFileSeqRef.current = seq;
    setCommitFileLoading(true);
    setCommitFileError(null);
    setCommitFileDiff(null);
    try {
      const data = await readCommitFileDiff(repoPath, hash, file.path, file.oldPath);
      if (commitFileSeqRef.current !== seq) return;
      const cache = commitFileCacheRef.current;
      if (cache.size >= 200) {
        const oldest = cache.keys().next().value;
        if (oldest) cache.delete(oldest);
      }
      cache.set(cacheKey, data);
      setCommitFileDiff(data);
    } catch (error) {
      if (commitFileSeqRef.current !== seq) return;
      setCommitFileDiff(null);
      setCommitFileError(errorMessage(error));
    } finally {
      if (commitFileSeqRef.current === seq) setCommitFileLoading(false);
    }
  };

  const loadCommitDetail = async (repoPath: string, hash: string) => {
    const seq = commitSeqRef.current + 1;
    commitSeqRef.current = seq;
    commitFileSeqRef.current += 1;
    setCommitLoading(true);
    setCommitError(null);
    setCommitDetail(null);
    setSelectedCommitFilePath(null);
    setCommitFileDiff(null);
    setCommitFileLoading(false);
    setCommitFileError(null);
    try {
      const detail = await readCommitDetail(repoPath, hash);
      if (commitSeqRef.current !== seq) return;
      setCommitDetail(detail);
      const first = detail.files[0];
      if (first) {
        setSelectedCommitFilePath(first.path);
        void loadCommitFileDiff(repoPath, hash, first);
      }
    } catch (error) {
      if (commitSeqRef.current !== seq) return;
      setCommitError(errorMessage(error));
    } finally {
      if (commitSeqRef.current === seq) setCommitLoading(false);
    }
  };

  const selectCommitFile = (filePath: string) => {
    if (!snapshot || !commitDetail) return;
    if (filePath === selectedCommitFilePath) return;
    const file = commitDetail.files.find((candidate) => candidate.path === filePath);
    const hash = commitDetail.hash;
    if (!file) return;
    setSelectedCommitFilePath(filePath);
    void loadCommitFileDiff(snapshot.repoPath, hash, file);
  };

  const retryCommitFile = () => {
    if (!snapshot || !commitDetail) return;
    const file = commitDetail.files.find((candidate) => candidate.path === selectedCommitFilePath) ?? commitDetail.files[0];
    if (!file) return;
    void loadCommitFileDiff(snapshot.repoPath, commitDetail.hash, file);
  };

  /* ---------- app actions ---------- */

  const patchAppState = (patch: Partial<AppState>) => {
    if (patch.theme !== undefined) {
      setResolvedTheme(resolveTheme(patch.theme, window.matchMedia('(prefers-color-scheme: dark)').matches));
    }
    setAppState((prev) => ({ ...prev, ...patch }));
  };

  const toggleTheme = () => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    setResolvedTheme(next);
    setAppState((prev) => ({ ...prev, theme: next }));
  };

  async function openRepository(rawPath: string) {
    if (phase === 'workbench' && readingFlow && readingPhase !== 'idle') {
      setPaletteOpen(false);
      showToast('A reading is in progress. Stop it or let it finish before opening another repository.');
      return;
    }
    const previousSnapshot = snapshot;
    const previousPhase = phase;
    const previousSelection = selectedPartId;
    const displayName = baseName(rawPath.replace(/^~\/?/, '')) || rawPath;
    setSyncingName(displayName);
    setPaletteOpen(false);
    setSettingsOpen(false);
    setOpenFolderPromptOpen(false);
    setPhase('syncing');
    try {
      let next = await openRepo(rawPath);
      if (appState.refreshOnOpen && next.codeMap.status === 'behind') {
        try {
          setRefreshing(true);
          next = await refreshCodeMap(next.repoPath);
        } catch (error) {
          showToast('Refresh on open failed: ' + errorMessage(error));
        } finally {
          setRefreshing(false);
        }
      }
      setSnapshot(next);
      setSelectedPartId(choosePartAfterSnapshot(next, null));
      setView(appState.coverageOverlayOnOpen && next.graph ? 'syllabus' : 'overview');
      setFiles(EMPTY_FILES);
      setFlowLens('map');
      setActiveFlowId(null);
      setUserFlowStartId(null);
      setSelectedStepIndex(0);
      setStopLoad(EMPTY_STOP);
      setStopReloadTick(0);
      setBottomPanel(null);
      setActiveChapterId(null);
      setTourStep(0);
      setTourLens('point');
      setTourRef(0);
      setTourDeep(false);
      setChangeSet(null);
      setChangeError(null);
      setSelectedChangePath(null);
      setChangeNarration({ phase: 'idle', record: null, error: null, dropped: 0 });
      changeNarrationSeqRef.current += 1;
      changeNarrateInFlightRef.current = false;
      setSafeSkimFocusSignal(0);
      setHistory(null);
      setHistoryError(null);
      setSelectedDecisionId(null);
      setSelectedCommitHash(null);
      setCommitDetail(null);
      setCommitError(null);
      setSelectedCommitFilePath(null);
      setCommitFileDiff(null);
      setCommitFileLoading(false);
      setCommitFileError(null);
      commitSeqRef.current += 1;
      commitFileSeqRef.current += 1;
      commitFileCacheRef.current.clear();
      setBlastAnchorId(null);
      setActiveScenarioId('return_shape');
      setAgentModels({});
      let storedReading: ReadingRecord | null = null;
      try {
        const loaded = loadReadingRecord(await readingStoreGet(next.repoPath));
        storedReading = loaded && loaded.repoPath === next.repoPath ? loaded : null;
      } catch {
        storedReading = null;
      }
      readingSeqRef.current += 1;
      setReadingRecord(storedReading);
      setReadingDigestState(null);
      setReadingError(null);
      setReadingPhase('idle');
      readingFlowIdRef.current += 1;
      setReadingFlow(storedReading ? null : { id: readingFlowIdRef.current, stage: 'choice', gateEntry: true });
      setPhase('workbench');
      void loadChanges(next.repoPath);
      setAppState((prev) => ({
        ...prev,
        recentRepos: upsertRecent(prev.recentRepos, {
          path: next.repoPath,
          name: next.repoName,
          lastOpenedAt: Date.now(),
        }),
      }));
    } catch (error) {
      showToast('Could not open repository: ' + errorMessage(error));
      if (previousSnapshot) {
        setSnapshot(previousSnapshot);
        setSelectedPartId(previousSelection);
        setPhase(previousPhase === 'syncing' ? 'workbench' : previousPhase);
      } else {
        setPhase('welcome');
      }
    }
  }

  const handleOpenFolder = async () => {
    if (phase === 'workbench' && readingFlow && readingPhase !== 'idle') {
      showToast('A reading is in progress. Stop it or let it finish before opening another repository.');
      return;
    }
    if (!isTauriRuntime()) {
      setOpenFolderPromptOpen(true);
      return;
    }
    try {
      const selected = await pickFolder();
      if (selected) await openRepository(selected);
    } catch (error) {
      showToast('Could not open folder picker: ' + errorMessage(error));
    }
  };

  const handleRefresh = async () => {
    if (!snapshot || refreshing) return;
    setRefreshing(true);
    try {
      const next = await refreshCodeMap(snapshot.repoPath);
      setSnapshot(next);
      setSelectedPartId((current) => choosePartAfterSnapshot(next, current));
      showToast(
        next.codeMap.status === 'in_sync'
          ? 'Code map refreshed · In sync'
          : 'Code map refreshed · ' + codeMapStatusLabel(next.codeMap.status),
      );
    } catch (error) {
      showToast('Code map refresh failed: ' + errorMessage(error));
    } finally {
      setRefreshing(false);
    }
  };

  const handleRetry = () => {
    if (snapshot) void openRepository(snapshot.repoPath);
  };

  const gotoOverview = () => {
    closeOverlays();
    setView('overview');
    if (snapshot && !selectedPartId) setSelectedPartId(choosePartAfterSnapshot(snapshot, null));
  };

  const selectArea = (areaId: string | null) => {
    setSelectedAreaId(areaId);
    closeOverlays();
  };

  const openAreaById = (areaId: string) => {
    const area = areasModel?.areas.find((candidate) => candidate.id === areaId);
    if (!area) return;
    setSelectedAreaId(areaId);
    closeOverlays();
    setView('area');
    requestFocus(() => document.getElementById('area-detail-title'));
  };

  const openAreaCard = () => {
    if (!selectedArea) return;
    openAreaById(selectedArea.id);
  };

  const openFlowDefault = () => {
    const target = activeFlow ?? proposals[0] ?? null;
    if (!target) {
      showToast('No resolved call paths in this code map.');
      return;
    }
    setActiveFlowId(target.id);
    setFlowLens('map');
    setSelectedStepIndex(0);
    setSelectedPartId(target.steps[0].partId);
    setStopReloadTick(0);
    setView('flow');
    closeOverlays();
  };

  const selectFlow = (flowId: string) => {
    const target = findFlowById(allFlows, flowId);
    if (!target) return;
    setActiveFlowId(target.id);
    setFlowLens('map');
    setSelectedStepIndex(0);
    setSelectedPartId(target.steps[0].partId);
    setStopReloadTick(0);
    setView('flow');
    closeOverlays();
  };

  const selectLens = (lens: FlowLens) => {
    setFlowLens(lens);
    setStopReloadTick(0);
    if (view === 'stop') setView('flow');
    closeOverlays();
  };

  const selectStopStep = (stepIndex: number) => {
    if (!activeFlow) return;
    const clamped = Math.max(0, Math.min(stepIndex, activeFlow.steps.length - 1));
    setSelectedStepIndex(clamped);
    setStopReloadTick(0);
    setView('stop');
    closeOverlays();
  };

  const backToFlow = () => {
    setView('flow');
    closeOverlays();
  };

  const openFile = (filePath: string) => {
    closeOverlays();
    setView('files');
    setFiles((prev) => {
      const tabs = prev.tabs.includes(filePath) ? prev.tabs : [...prev.tabs, filePath];
      if (prev.activePath === filePath) {
        return { ...prev, tabs };
      }
      return { tabs, activePath: filePath, file: null, loading: true, error: null };
    });
    setFileReloadTick((tick) => tick + 1);
  };

  const closeTab = (filePath: string) => {
    setFiles((prev) => {
      const index = prev.tabs.indexOf(filePath);
      if (index === -1) return prev;
      const tabs = prev.tabs.filter((tab) => tab !== filePath);
      if (prev.activePath !== filePath) return { ...prev, tabs };
      const nextActive = tabs[Math.min(index, tabs.length - 1)] ?? null;
      return { tabs, activePath: nextActive, file: null, loading: Boolean(nextActive), error: null };
    });
  };

  // Load the active file from the local bridge for the Files view.
  useEffect(() => {
    const activePath = files.activePath;
    if (view !== 'files' || !activePath || !snapshot) return;
    let cancelled = false;
    setFiles((prev) => ({ ...prev, loading: true, error: null }));
    readRepoFile(snapshot.repoPath, activePath)
      .then((data) => {
        if (cancelled) return;
        setFiles((prev) =>
          prev.activePath === activePath ? { ...prev, file: data, loading: false, error: null } : prev,
        );
      })
      .catch((error) => {
        if (cancelled) return;
        setFiles((prev) =>
          prev.activePath === activePath
            ? { ...prev, file: null, loading: false, error: errorMessage(error) }
            : prev,
        );
      });
    return () => {
      cancelled = true;
    };
    // fileReloadTick makes re-opening the same tab or retrying re-read the file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, files.activePath, fileReloadTick, snapshot?.repoPath]);


  const requestFocus = (target: () => HTMLElement | null) => {
    focusRequestRef.current = target;
    setFocusRequestSeq((seq) => seq + 1);
  };
  const focusChapterTitle = () => requestFocus(() => document.getElementById('chapterTitle'));
  const focusSyllabusTitle = () => requestFocus(() => document.getElementById('sylTitle'));
  const focusTourTitle = () => requestFocus(() => document.getElementById('tourStepTitle'));

  /** The legacy Coverage route redirects to the Syllabus index (Itinerario). */
  const openCoverage = () => openSyllabus();

  const openSyllabus = () => {
    setView('syllabus');
    closeOverlays();
    focusSyllabusTitle();
  };

  const openChapter = (chapterId: string) => {
    setActiveChapterId(chapterId);
    setView('chapter');
    setTourStep(0);
    setTourLens('point');
    setTourRef(0);
    setTourDeep(false);
    closeOverlays();
    focusChapterTitle();
  };

  const openTour = (chapterId: string, stepIndex?: number) => {
    const item = chapterProgressForId(syllabusOverview, chapterId);
    if (!item || item.chapter.steps.length === 0) return;
    const requested = stepIndex === undefined ? tourStartStep(item) : stepIndex;
    const index = Math.max(0, Math.min(requested, item.chapter.steps.length - 1));
    setActiveChapterId(chapterId);
    setTourStep(index);
    setTourLens('point');
    setTourRef(0);
    setTourDeep(false);
    setView('tour');
    closeOverlays();
    focusTourTitle();
  };

  const exitTour = () => {
    setView('chapter');
    focusChapterTitle();
  };

  const tourPrev = () => {
    if (!selectedChapter) return;
    setTourStep((current) => Math.max(0, Math.min(current, selectedChapter.chapter.steps.length - 1) - 1));
    setTourRef(0);
    setTourDeep(false);
    focusTourTitle();
  };

  const tourNext = () => {
    if (!selectedChapter) return;
    const total = selectedChapter.chapter.steps.length;
    const current = Math.max(0, Math.min(tourStep, total - 1));
    if (current >= total - 1) {
      setView('chapter');
      focusChapterTitle();
      return;
    }
    setTourStep(current + 1);
    setTourRef(0);
    setTourDeep(false);
    focusTourTitle();
  };

  /** Chapter/Tour/Syllabus → System map, selecting the area that owns the chapter when there is one. */
  const openOnMap = (areaId?: string | null) => {
    const hasArea = Boolean(areaId && areasModel?.areas.some((area) => area.id === areaId));
    const targetAreaId = hasArea ? areaId ?? null : selectedAreaId;
    railJump('system', navFieldsFor('overview', { selectedAreaId: targetAreaId }), () => {
      if (hasArea && areaId) setSelectedAreaId(areaId);
      closeOverlays();
      setView('overview');
    });
    requestFocus(() => {
      if (targetAreaId) {
        const cards = Array.from(document.querySelectorAll<HTMLElement>('.area-card[data-area-id]'));
        const match = cards.find((card) => card.dataset.areaId === targetAreaId);
        if (match) return match;
      }
      return document.getElementById('system-map-heading');
    });
  };

  const chooseTourLens = (lens: TourLens) => {
    setTourLens(lens);
    if (lens === 'point') setTourRef(0);
  };

  const readFromProgramme = () => {
    if (!snapshot) return;
    if (!agentReady) {
      showToast(activeAgentProviderName + ' ACP is off — open Settings to enable the agent reading.');
      return;
    }
    openReadingFlow('setup');
  };

  const markChapterRead = (chapterId: string) => {
    if (!snapshot) return;
    const item = chapterProgressForId(syllabusOverview, chapterId);
    if (!item) return;
    setAppState((prev) => ({
      ...prev,
      syllabusProgress: markSyllabusChapterRead(prev.syllabusProgress, snapshot.repoPath, item.chapter, Date.now()),
    }));
    showToast('Chapter ' + String(item.chapter.num).padStart(2, '0') + ' marked read');
  };

  const followJourneyStep = (step: JourneyStep) => {
    if (step.kind === 'area') {
      if (!step.areaId) return;
      openAreaById(step.areaId);
      return;
    }
    if (step.kind === 'flow') {
      if (step.flowId) selectFlow(step.flowId);
      return;
    }
    if (step.kind === 'concept' && step.chapterId) {
      openChapter(step.chapterId);
    }
  };

  const goChanges = () => {
    setView('changes');
    setSelectedChangePath(null);
    closeOverlays();
  };

  const openChanges = () => {
    if (!snapshot) return;
    goChanges();
    void loadChanges(snapshot.repoPath);
  };

  /* ---------- plugins & marketplace ---------- */

  const pluginsState = appState.plugins;
  const setPluginsState = (next: PluginsState) => {
    setAppState((prev) => ({ ...prev, plugins: next }));
  };
  const activeRepoName = snapshot?.repoName ?? '';
  const enabledPluginEntries = enabledInstalledPlugins(pluginsState, activeRepoPath);
  const activePluginEntry = activePluginId
    ? enabledPluginEntries.find((entry) => entry.record.id === activePluginId) ?? null
    : null;
  const railPlugins = enabledPluginEntries.map((entry) => ({
    id: entry.record.id,
    name: entry.definition.name,
    icon: entry.definition.icon,
  }));
  const activePluginSkillKey = activePluginEntry ? (activePluginEntry.definition.skills ?? []).join('|') : '';
  const activePluginVersion = activePluginEntry?.definition.version ?? '';
  const activePluginDir = activePluginEntry?.record.path ?? '';
  useEffect(() => {
    if (view !== 'plugin' || !activePluginEntry) {
      setPluginSkillState(null);
      return;
    }
    const definition = activePluginEntry.definition;
    const pluginDir = activePluginEntry.record.path ?? '';
    const skills = definition.skills ?? [];
    if (!skills.length) {
      setPluginSkillState({ pluginId: definition.id, status: 'ready', bundle: null, error: null });
      return;
    }
    if (!pluginDir) {
      setPluginSkillState({ pluginId: definition.id, status: 'error', bundle: null, error: 'The plugin folder is missing.' });
      return;
    }
    let cancelled = false;
    setPluginSkillState({ pluginId: definition.id, status: 'loading', bundle: null, error: null });
    void readLocalPluginSkills(pluginDir, skills)
      .then((files) => {
        if (cancelled) return;
        const built = buildPluginSkillBundle({ id: definition.id, name: definition.name, version: definition.version }, files);
        if (built.bundle) setPluginSkillState({ pluginId: definition.id, status: 'ready', bundle: built.bundle, error: null });
        else setPluginSkillState({ pluginId: definition.id, status: 'error', bundle: null, error: built.error ?? 'The plugin skill could not be read.' });
      })
      .catch((reason) => {
        if (!cancelled) setPluginSkillState({ pluginId: definition.id, status: 'error', bundle: null, error: errorMessage(reason) });
      });
    return () => { cancelled = true; };
    // The primitive keys below identify the active plugin manifest/folder for the loader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, activePluginId, activePluginDir, activePluginVersion, activePluginSkillKey]);
  const activePluginSkill = view === 'plugin' && activePluginEntry && pluginSkillState?.pluginId === activePluginEntry.definition.id ? pluginSkillState : null;
  useEffect(() => {
    if (view !== 'plugin' || !activePluginEntry) {
      setActivePluginWorkspacePath(null);
      return;
    }
    const definition = activePluginEntry.definition;
    const pluginDir = activePluginEntry.record.path ?? '';
    if (!definition.capabilities?.workspace.write || !pluginDir || !activeRepoPath) {
      setActivePluginWorkspacePath(null);
      return;
    }
    const agentFolder = definition.capabilities.workspace.agentFolder;
    const repoPath = activeRepoPath;
    let cancelled = false;
    void pluginWorkspaceInfo(definition.id, repoPath)
      .then(async (info) => {
        if (cancelled) return;
        if (!info.granted || !info.write || !info.path) {
          setActivePluginWorkspacePath(null);
          return;
        }
        // A plugin may narrow agent writes to one folder inside its repository workspace.
        try {
          const scoped = await pluginWorkspaceAgentRoot(definition.id, repoPath, agentFolder ?? null);
          if (!cancelled) setActivePluginWorkspacePath(scoped);
        } catch {
          if (!cancelled) setActivePluginWorkspacePath(null);
        }
      })
      .catch(() => { if (!cancelled) setActivePluginWorkspacePath(null); });
    return () => { cancelled = true; };
    // Primitive deps identify the active plugin/folder; pluginWorkspaceTick refreshes after a workspace change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, activePluginId, activePluginDir, activePluginVersion, pluginWorkspaceTick, activeRepoPath]);
  const pluginDetailLabel = pluginDetail
    ? builtinById(pluginDetail)?.name ??
      (() => {
        const record = installedRecord(pluginsState, pluginDetail, activeRepoPath);
        const definition = record ? installedDefinition(record) : bundledById(pluginDetail);
        return definition?.name ?? null;
      })()
    : null;
  const openPluginsPage = () => {
    closeOverlays();
    setPluginTab('discover');
    setPluginDetail(null);
    setView('plugins');
  };
  const openPluginDetail = (id: string | null) => {
    setView('plugins');
    setPluginDetail(id);
  };
  const selectPluginTab = (tab: PluginTab) => {
    setPluginTab(tab);
    setPluginDetail(null);
    setView('plugins');
  };
  const selectPluginCategory = (category: 'all' | PluginCategory) => {
    setPluginCategory(category);
    setPluginTab('discover');
    setPluginDetail(null);
    setView('plugins');
  };
  const openPluginSurface = (id: string) => {
    if (pluginStatus(pluginsState, id, activeRepoPath) !== 'installed-enabled') return;
    setActivePluginId(id);
    setView('plugin');
    closeOverlays();
  };
  const openBuiltinSurface = (id: BuiltinPluginId) => {
    if (pluginsState.builtins[id] === false) return;
    if (id === 'system') gotoOverview();
    else if (id === 'files') {
      closeOverlays();
      setView('files');
    } else if (id === 'git') goChanges();
    else openCoverage();
  };
  const togglePlugin = (id: string) => {
    const previous = pluginsState;
    const next = togglePluginEnabled(previous, id, activeRepoPath);
    if (next === previous) return;
    setPluginsState(next);
    const enabledNow = pluginStatus(next, id, activeRepoPath) === 'installed-enabled';
    const builtin = builtinById(id);
    const record = installedRecord(previous, id, activeRepoPath);
    const name = builtin?.name ?? (record ? installedDefinition(record)?.name : null) ?? bundledById(id)?.name ?? 'Plugin';
    showToast(enabledNow ? name + ' enabled' : name + ' disabled · hidden from the rail');
    if (!enabledNow) {
      if (isBuiltinId(id) && viewUsesBuiltin(view, id)) {
        setView('plugins');
        setPluginDetail(id);
      } else if (!isBuiltinId(id) && view === 'plugin' && activePluginId === id) {
        setView('plugins');
        setPluginDetail(id);
      }
    }
  };
  const installPluginFromCatalog = (definition: PluginDefinition, scope: PluginInstallScope) => {
    if (definition.source !== 'bundled') return;
    const next = installBundledPlugin(pluginsState, definition, Date.now(), { scope, repoPath: activeRepoPath });
    setPluginDialog(null);
    if (next === pluginsState) return;
    setPluginsState(next);
    showToast(definition.name + (scope === 'project' && activeRepoPath ? ' installed in ' + activeRepoName : ' installed globally') + ' · added to the rail');
  };
  const changePluginScopeConfirmed = (id: string, scope: PluginInstallScope) => {
    const next = changePluginScopeState(pluginsState, id, scope, activeRepoPath);
    if (next === pluginsState) return;
    setPluginsState(next);
    const record = installedRecord(next, id, activeRepoPath);
    const definition = record ? installedDefinition(record) : null;
    const name = definition?.name ?? bundledById(id)?.name ?? 'Plugin';
    showToast(name + (scope === 'project' ? ' limited to ' + activeRepoName : ' available in every project'));
  };
  const uninstallPluginConfirmed = (definition: PluginDefinition) => {
    const next = uninstallPlugin(pluginsState, definition.id, activeRepoPath);
    setPluginDialog(null);
    if (next === pluginsState) return;
    setPluginsState(next);
    showToast(definition.name + ' uninstalled');
    if (view === 'plugin' && activePluginId === definition.id) {
      setActivePluginId(null);
      setView('plugins');
      setPluginDetail(definition.source === 'bundled' ? definition.id : null);
    } else if (pluginDetail === definition.id && definition.source === 'local') {
      setPluginDetail(null);
    }
  };
  const updatePlugin = (id: string) => {
    const builtin = builtinById(id);
    if (builtin) {
      const next = updateBuiltinPlugin(pluginsState, builtin.id);
      if (next === pluginsState) return;
      setPluginsState(next);
      showToast(builtin.name + ' updated to ' + builtin.version);
      return;
    }
    const definition = bundledById(id);
    if (!definition) return;
    const next = updateInstalledPlugin(pluginsState, definition, activeRepoPath);
    if (next === pluginsState) return;
    setPluginsState(next);
    showToast(definition.name + ' updated to ' + definition.version);
  };
  const reloadLocalManifest = async (id: string) => {
    const record = installedRecord(pluginsState, id, activeRepoPath);
    if (!record || record.source !== 'local' || !record.path) return;
    try {
      const text = await readLocalPluginManifest(record.path);
      const parsed = parseLocalPluginManifest(text);
      if (!parsed.plugin) {
        showToast(parsed.error ?? 'The manifest is not valid.');
        return;
      }
      if (parsed.plugin.id !== id) {
        showToast('The manifest id changed; add the folder again instead of reloading.');
        return;
      }
      const next = reloadLocalPluginState(pluginsState, id, parsed.plugin, record.path);
      if (next === pluginsState) return;
      setPluginsState(next);
      showToast(parsed.plugin.name + ' reloaded from its folder');
    } catch (error) {
      showToast(errorMessage(error));
    }
  };
  const addLocalPluginAdded = (definition: PluginDefinition, path: string, scope: PluginInstallScope) => {
    const next = installLocalPlugin(pluginsState, definition, path, Date.now(), { scope, repoPath: activeRepoPath });
    setPluginsState(next);
    setPluginDialog(null);
    showToast(definition.name + ' added as a local plugin · unreviewed · ' + (scope === 'project' && activeRepoPath ? 'only in ' + activeRepoName : 'every project'));
  };

  const openChangeDiff = (filePath: string) => {
    setSelectedChangePath(filePath);
    setView('change-diff');
    closeOverlays();
  };

  const openHistory = () => {
    if (!snapshot) return;
    setView('history');
    closeOverlays();
    if (!history && !historyLoading) void loadHistory(snapshot.repoPath);
  };

  const openDecision = (decisionId: string) => {
    setSelectedDecisionId(decisionId);
    setView('history-decision');
    closeOverlays();
    if (snapshot && !history && !historyLoading) void loadHistory(snapshot.repoPath);
  };

  const openCommit = (hash: string) => {
    if (!snapshot) return;
    setSelectedCommitHash(hash);
    setView('history-commit');
    closeOverlays();
    void loadCommitDetail(snapshot.repoPath, hash);
  };

  const selectGitTab = (next: GitTab) => {
    if (!snapshot) return;
    if (next === 'changes') {
      openChanges();
      return;
    }
    if (next === 'commits') {
      closeOverlays();
      if (history && history.commits.length > 0) {
        const hash = selectedCommitHash && history.commits.some((commit) => commit.hash === selectedCommitHash)
          ? selectedCommitHash
          : history.commits[0].hash;
        if (hash === selectedCommitHash && commitDetail && commitDetail.hash === hash) {
          setView('history-commit');
          return;
        }
        openCommit(hash);
        return;
      }
      setView('history');
      if (!history && !historyLoading) void loadHistory(snapshot.repoPath);
      return;
    }
    closeOverlays();
    if (history && history.decisions.length > 0) {
      const id = selectedDecisionId && history.decisions.some((decision) => decision.id === selectedDecisionId)
        ? selectedDecisionId
        : history.decisions[0].id;
      setSelectedDecisionId(id);
      setView('history-decision');
      return;
    }
    setView('history-decision');
    if (!history && !historyLoading) void loadHistory(snapshot.repoPath);
  };

  useEffect(() => {
    if (!snapshot) return;
    if (view === 'history') {
      if (!history) {
        if (!historyLoading) void loadHistory(snapshot.repoPath);
        return;
      }
      if (history.commits.length > 0) {
        const hash = selectedCommitHash && history.commits.some((commit) => commit.hash === selectedCommitHash)
          ? selectedCommitHash
          : history.commits[0].hash;
        openCommit(hash);
      }
    } else if (view === 'history-decision' && history && !selectedDecision && history.decisions.length > 0) {
      setSelectedDecisionId(history.decisions[0].id);
    }
    // The history object is the trigger: once it arrives the tab opens its first (or remembered) item.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, history, historyLoading, selectedCommitHash, selectedDecision, snapshot?.repoPath]);

  const backToBlastRadius = () => {
    setView('blast-radius');
    closeOverlays();
  };

  const openBlastRadius = (nodeId?: string) => {
    if (!snapshot?.graph) {
      showToast('No readable code map to derive a blast radius from.');
      return;
    }
    let target = nodeId ?? null;
    if (!target && blastAnchorId && snapshot.graph.nodes.some((node) => node.id === blastAnchorId)) {
      target = blastAnchorId;
    }
    if (!target) target = pickDefaultBlastAnchor(snapshot.graph);
    if (!target) {
      showToast('No resolved symbol in this code map to inspect.');
      return;
    }
    setBlastAnchorId(target);
    if (nodeId || !blastAnchorId) setActiveScenarioId('return_shape');
    setView('blast-radius');
    closeOverlays();
  };

  const openBlastScenario = (scenarioId: BlastScenario['id']) => {
    setActiveScenarioId(scenarioId);
    setView('blast-scenario');
    closeOverlays();
  };

  const selectBlastAnchor = (nodeId: string) => {
    setBlastAnchorId(nodeId);
    setActiveScenarioId('return_shape');
    setView('blast-radius');
    closeOverlays();
  };

  const togglePanel = (panel: BottomPanelKind) => {
    setBottomPanel((current) => (current === panel ? null : panel));
  };

  const agentDockMaxWidth = maxAgentDockWidth(viewportWidth, sidebarOpen);
  const agentDockRenderWidth = clampAgentDockWidth(agentDockWidth, viewportWidth, sidebarOpen);
  const resizeAgentDock = (nextWidth: number) => {
    setAgentDockWidth(clampAgentDockWidth(nextWidth, viewportWidth, sidebarOpen));
  };

  const applyNavLocation = (target: NavLocation) => {
    restoringNavRef.current = true;
    closeOverlays();
    const targetView = canonicalView(target.view);
    const chapterStillExists =
      targetView !== 'chapter' && targetView !== 'tour'
        ? true
        : Boolean(chapterProgressForId(syllabusOverview, target.activeChapterId));
    const pluginStillAvailable =
      targetView !== 'plugin' ||
      (target.activePluginId !== null && pluginStatus(appState.plugins, target.activePluginId, snapshot?.repoPath ?? null) === 'installed-enabled');
    setView(chapterStillExists ? (pluginStillAvailable ? targetView : 'plugins') : 'syllabus');
    setSelectedAreaId(target.selectedAreaId);
    setSelectedPartId(target.selectedPartId);
    setUserFlowStartId(target.userFlowStartId);
    setActiveFlowId(target.activeFlowId);
    setSelectedStepIndex(target.selectedStepIndex);
    setFlowLens(target.flowLens);
    setActiveChapterId(target.activeChapterId);
    setTourStep(target.tourStep);
    setTourLens(target.tourLens);
    setTourRef(target.tourRef);
    setTourDeep(target.tourDeep);
    setSelectedChangePath(target.selectedChangePath);
    setSelectedDecisionId(target.selectedDecisionId);
    setSelectedCommitHash(target.selectedCommitHash);
    setSelectedCommitFilePath(target.selectedCommitFilePath);
    setBlastAnchorId(target.blastAnchorId);
    setActiveScenarioId(target.activeScenarioId);
    setPluginTab(target.pluginTab);
    setPluginDetail(target.pluginDetail);
    setActivePluginId(target.activePluginId);
    setSettingsSection(target.settingsSection);
    if (target.view === 'files') {
      const targetPath = target.activeFilePath;
      setFiles((prev) => {
        if (!targetPath) return { ...prev, activePath: null, file: null, loading: false, error: null };
        const tabs = prev.tabs.includes(targetPath) ? prev.tabs : [...prev.tabs, targetPath];
        if (prev.activePath === targetPath) return prev;
        return { ...prev, tabs, activePath: targetPath, file: null, loading: true, error: null };
      });
      setFileReloadTick((tick) => tick + 1);
    }
    if (!snapshot) return;
    if ((target.view === 'changes' || target.view === 'change-diff') && !changeSet) void loadChanges(snapshot.repoPath);
    if ((target.view === 'history' || target.view === 'history-decision') && !history) void loadHistory(snapshot.repoPath);
    if (
      target.view === 'history-commit' &&
      target.selectedCommitHash &&
      (!commitDetail || commitDetail.hash !== target.selectedCommitHash)
    ) {
      void loadCommitDetail(snapshot.repoPath, target.selectedCommitHash);
    }
  };

  const goBack = () => {
    const target = navTarget;
    if (!target) return;
    setNavStacks((stacks) => ({
      ...stacks,
      [currentNavSection]: (stacks[currentNavSection] ?? []).slice(0, -1),
    }));
    applyNavLocation(target);
    const targetView = canonicalView(target.view);
    if (targetView === 'chapter') focusChapterTitle();
    else if (targetView === 'syllabus') focusSyllabusTitle();
    else if (targetView === 'tour') focusTourTitle();
    else if (targetView === 'overview' && target.selectedAreaId) {
      const areaId = target.selectedAreaId;
      requestFocus(() => Array.from(document.querySelectorAll<HTMLElement>('.area-card[data-area-id]')).find((card) => card.dataset.areaId === areaId) ?? null);
    }
  };
  goBackRef.current = goBack;

  /** A rail click selects that section: same section returns to its root and clears its stack; other sections keep theirs. */
  const railJump = (section: NavSection, target: NavLocationFields, go: () => void) => {
    const targetKey = navKey(target);
    setNavStacks((stacks) => {
      if (currentNavSection === section) return { ...stacks, [section]: [] };
      const stack = stacks[section] ?? [];
      let end = stack.length;
      while (end > 0 && navKey(stack[end - 1]) === targetKey) end -= 1;
      return end === stack.length ? stacks : { ...stacks, [section]: stack.slice(0, end) };
    });
    if (targetKey === locationKey) {
      go();
      return;
    }
    restoringNavRef.current = true;
    go();
  };
  const openRailPlugin = (id: string) => {
    const section = ('plugin:' + id) as NavSection;
    railJump(section, navFieldsFor('plugin', { activePluginId: id }), () => openPluginSurface(id));
  };
  const selectSettingsSection = (section: SettingsSectionId) => {
    setSettingsSection(section);
  };
  /** Quick settings hands off to the full Settings page (last visited section when none is named). */
  const openSettingsPage = (section: SettingsSectionId = settingsSection) => {
    setSettingsOpen(false);
    railJump('settings', navFieldsFor('settings', { settingsSection: section }), () => {
      setSettingsSection(section);
      setView('settings');
    });
  };

  // Global shortcuts.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (openFolderPromptOpen) {
          setOpenFolderPromptOpen(false);
          return;
        }
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        return;
      }
      const mod = event.metaKey || event.ctrlKey;
      if (phase === 'workbench' && event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.key === '[') {
        event.preventDefault();
        goBackRef.current();
        return;
      }
      if (mod && !event.altKey && !event.shiftKey && phase === 'workbench' && event.key.toLowerCase() === 'i') {
        event.preventDefault();
        setAgentDockOpen((open) => !open);
        return;
      }
      if (mod && event.key.toLowerCase() === 'k') {
        if (phase === 'workbench') {
          event.preventDefault();
          setSettingsOpen(false);
          setPaletteOpen((prev) => !prev);
        }
        return;
      }
      if (mod && !event.altKey && !event.shiftKey && phase === 'workbench' && event.key === ',') {
        event.preventDefault();
        setPaletteOpen(false);
        setSettingsOpen((prev) => !prev);
        return;
      }
      if (mod && !event.altKey && !event.shiftKey && phase === 'workbench') {
        if (event.key === '1') {
          event.preventDefault();
          setView('overview');
          closeOverlays();
        } else if (event.key === '2') {
          event.preventDefault();
          openFlowDefault();
        } else if (event.key === '3') {
          event.preventDefault();
          openSyllabus();
        }
        return;
      }
      if (phase !== 'workbench' || view !== 'stop' || !activeFlow || !snapshot) return;
      if (paletteOpen || settingsOpen || openFolderPromptOpen) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (isTypingTarget(target) || target?.closest?.('.monaco-editor, .bottom-panel')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        const nextIndex = Math.max(0, Math.min(activeFlow.steps.length - 1, safeStepIndex + delta));
        if (nextIndex !== safeStepIndex) {
          setSelectedStepIndex(nextIndex);
          setStopReloadTick(0);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, paletteOpen, settingsOpen, openFolderPromptOpen, view, activeFlow, proposals, safeStepIndex, snapshot]);

  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      if (event.button === 3 && phase === 'workbench') {
        event.preventDefault();
        goBackRef.current();
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [phase]);

  const paletteItems: PaletteItem[] = PALETTE_ENTRIES.map((entry) => {
    let run: () => void;
    if (!entry.available) {
      run = () => planned(entry.label.replace(/ · .*/, ''), entry.plannedVersion ?? 'a later milestone');
    } else {
      switch (entry.action) {
        case 'goto-overview':
          run = gotoOverview;
          break;
        case 'goto-files':
          run = () => {
            setView('files');
          };
          break;
        case 'goto-flow':
          run = openFlowDefault;
          break;
        case 'goto-coverage':
          run = openSyllabus;
          break;
        case 'goto-plugins':
          run = openPluginsPage;
          break;
        case 'goto-changes':
          run = openChanges;
          break;
        case 'goto-history':
          run = openHistory;
          break;
        case 'goto-blast-radius':
          run = () => openBlastRadius();
          break;
        case 'open-folder':
          run = () => {
            void handleOpenFolder();
          };
          break;
        case 'refresh-code-map':
          run = () => {
            if (!snapshot) showToast('Open a repository first.');
            else void handleRefresh();
          };
          break;
        case 'toggle-theme':
          run = toggleTheme;
          break;
        case 'open-settings':
          run = () => setSettingsOpen(true);
          break;
        case 'open-settings-page':
          run = () => openSettingsPage();
          break;
        default:
          run = () => undefined;
      }
    }
    return { ...entry, run };
  });

  const refreshPluginWorkspace = () => setPluginWorkspaceTick((value) => value + 1);

  const attachPluginAgentContext = (attachment: AgentAttachment) => {
    setPluginAgentAttachment(attachment);
    setAgentDockOpen(true);
    setAgentFocusSignal((value) => value + 1);
  };
  const clearPluginAgentContext = (pluginId: string) => {
    setPluginAgentAttachment(null);
    setAgentClearSignal((prev) => ({ pluginId, seq: (prev?.seq ?? 0) + 1 }));
  };
  const requestPluginVisualReview = (request: VisualReviewRequest) => {
    if (!activePluginEntry) return;
    setPluginVisualReview((prev) => ({ pluginId: activePluginEntry.definition.id, seq: (prev?.seq ?? 0) + 1, request }));
    // The review turn must be visible and running, so open the Agent dock when a capture asks for review.
    setAgentDockOpen(true);
  };
  const consumePluginVisualReview = (seq: number) => {
    setPluginVisualReview((prev) => (prev && prev.seq === seq ? null : prev));
  };

  /**
   * Ask about this chapter / area: open the Agent dock, attach the current object and focus
   * the composer. A null attachment reuses what the current view already exposes (e.g. the area).
   */
  const askAgentAbout = (attachment: AgentAttachment | null) => {
    if (attachment) setAskAttachment(attachment);
    setAgentDockOpen(true);
    setAgentFocusSignal((value) => value + 1);
  };
  const askAboutChapter = () => {
    if (!selectedChapter) return;
    askAgentAbout(chapterAgentAttachment(selectedChapter, syllabusOverview));
  };

  // An explicit Ask attachment only belongs to the place it was requested from.
  useEffect(() => {
    setAskAttachment(null);
  }, [locationKey, repoPathForNav]);

  const agentAttachment = useMemo<AgentAttachment | null>(() => {
    if (!snapshot) return null;
    if (view === 'plugin' && pluginAgentAttachment) return pluginAgentAttachment;
    if (askAttachment) return askAttachment;
    if (guideScope) return attachmentFromGuideScope(guideScope);
    const pad = (value: number) => String(value).padStart(2, '0');
    if ((view === 'coverage' || view === 'syllabus') && syllabusOverview) {
      const next = syllabusOverview.nextChapter;
      const lines = [
        'Local syllabus progress for ' + snapshot.repoName + '.',
        'Chapters read: ' + syllabusOverview.read + ' of ' + syllabusOverview.total + '; in progress: ' + syllabusOverview.inProgress + '; need another look: ' + syllabusOverview.needsLook + '; not started: ' + syllabusOverview.notStarted + '.',
        next ? 'Next chapter: ' + pad(next.chapter.num) + ' — ' + next.chapter.title + ' (' + next.status + ').' : 'No chapters are available.',
        'Chapters:',
        ...syllabusOverview.chapters.map((item) => pad(item.chapter.num) + '. ' + item.chapter.title + ' — ' + item.total + ' ' + (item.total === 1 ? 'step' : 'steps') + ' [' + item.status + ']' + (item.chapter.provenance === 'derived' ? ' (derived)' : '')),
      ];
      return makeAgentAttachment('syllabus', 'Syllabus', lines.join('\n'));
    }
    if (view === 'chapter' && selectedChapter) {
      return chapterAgentAttachment(selectedChapter, syllabusOverview);
    }
    if (view === 'tour' && selectedChapter) {
      const { chapter } = selectedChapter;
      const stepIndex = Math.max(0, Math.min(tourStep, chapter.steps.length - 1));
      const step = chapter.steps[stepIndex];
      if (step) {
        const lines = [
          'Guided tour: Chapter ' + pad(chapter.num) + ' — ' + chapter.title + ', step ' + (stepIndex + 1) + ' of ' + chapter.steps.length + '.',
          'Objective: ' + chapter.objective,
          'Step: ' + step.title,
          step.ess ? 'Explanation: ' + step.ess : 'Code-map fact: ' + (step.fact ?? 'none'),
          step.deep ? 'Go deeper: ' + step.deep : '',
          'Files: ' + step.refs.map((ref, index) => (index === 0 ? 'point ' : 'also ') + ref.path + ' ' + ref.span).join('; ') + '.',
        ].filter(Boolean);
        return makeAgentAttachment('tour:' + chapter.id + ':' + step.id, 'Tour · Chapter ' + pad(chapter.num) + ' · ' + step.title, lines.join('\n'));
      }
    }
    if (view === 'changes') {
      const units = changeEntry.units.map((unit) => pad(unit.order) + '. ' + unit.title + ' [' + unit.kind + '] — ' + unit.files.map((file) => file.path + ' (+' + file.added + ' −' + file.removed + ')').join(', '));
      const lines = [
        'Working-tree change entry for ' + snapshot.repoName + ' (' + (changeEntry.branch ?? 'detached HEAD') + ').',
        'Stats: ' + changeEntry.stats.files + ' files, +' + changeEntry.stats.added + ' −' + changeEntry.stats.removed + ', ' + changeEntry.stats.units + ' derived units, ' + changeEntry.stats.noise + ' safe-to-skim files.',
        changeEntry.units.length ? 'Derived units:\n' + units.join('\n') : 'No mapped code units; every changed file is Safe to skim.',
        changeEntry.noiseFiles.length ? 'Safe to skim: ' + changeEntry.noiseFiles.map((file) => file.path + ' (' + (file.reason ?? 'noise') + ')').join(', ') : 'No safe-to-skim files.',
      ];
      return makeAgentAttachment('changes', 'Change entry', lines.join('\n'));
    }
    if (view === 'change-diff' && selectedChangeFile) {
      const unit = changeEntry.units.find((item) => item.files.some((file) => file.path === selectedChangeFile.path)) ?? null;
      const lines = [
        'Diff proof in ' + snapshot.repoName + '.',
        'File: ' + selectedChangeFile.path + ' (' + selectedChangeFile.status + ', +' + selectedChangeFile.added + ' −' + selectedChangeFile.removed + ').',
        unit ? 'Derived unit: ' + unit.title + ' [' + unit.kind + '] in ' + unit.partId + '.' : 'Safe to skim: ' + (selectedChangeFile.reason ?? 'outside derived units') + '.',
        'Graph span: ' + (selectedChangeFile.graphSpan ?? 'none (not in code map)') + '.',
        'Read-only diff excerpt:\n' + selectedChangeFile.diff.slice(0, 2400),
      ];
      return makeAgentAttachment('change:' + selectedChangeFile.path, 'Diff proof · ' + baseName(selectedChangeFile.path), lines.join('\n'));
    }
    if (view === 'history') {
      const lines = [
        'Local history evidence for ' + snapshot.repoName + '.',
        'Decisions: ' + (history?.decisions.length ?? 0) + '; recent commits: ' + (history?.commits.length ?? 0) + '.',
        history && history.decisions.length > 0 ? 'Decision records: ' + history.decisions.map((item) => item.title + ' (' + item.sourceRef + ')').join('; ') : 'No ADR or decision note exists; no generated story.',
        history && history.commits.length > 0 ? 'Recent commits: ' + history.commits.slice(0, 8).map((commit) => commit.shortHash + ' ' + commit.subject).join('; ') : 'No commits readable.',
      ];
      return makeAgentAttachment('history', 'Git · commits & decisions', lines.join('\n'));
    }
    if (view === 'history-decision' && selectedDecision) {
      const lines = [
        'Decision record: ' + selectedDecision.title + ' (' + selectedDecision.sourceRef + ').',
        'Date: ' + (selectedDecision.date ?? 'not recorded') + '; status: ' + selectedDecision.status + '.',
        'Quote: ' + selectedDecision.quote,
        selectedDecisionCheck ? 'Current-tree check: ' + selectedDecisionCheck.result + ' — ' + selectedDecisionCheck.text : '',
      ];
      return makeAgentAttachment('decision:' + selectedDecision.id, selectedDecision.title, lines.join('\n'));
    }
    if (view === 'history-commit' && selectedCommit) {
      const detailFiles = commitDetail && commitDetail.hash === selectedCommit.hash ? commitDetail.files : null;
      const fileList = detailFiles
        ? detailFiles.map((file) => file.path + ' (' + file.status + (file.binary ? ', binary' : ', +' + file.added + ' −' + file.removed) + ')').join(', ')
        : selectedCommit.files.join(', ');
      const selectedFile = detailFiles?.find((file) => file.path === selectedCommitFilePath) ?? detailFiles?.[0] ?? null;
      const lines = [
        'Commit evidence: ' + selectedCommit.shortHash + ' — ' + selectedCommit.subject,
        'Author: ' + selectedCommit.author + '; date: ' + selectedCommit.date + '; parents: ' + (selectedCommit.parents.map((hash) => hash.slice(0, 7)).join(', ') || 'root') + '.',
        'Files: ' + (fileList || 'none listed') + '.',
        selectedFile ? 'Selected file: ' + selectedFile.path + ' (diff read-only from local git).' : '',
        selectedCommitCheck ? 'Current-tree check: ' + selectedCommitCheck.status + ' — ' + selectedCommitCheck.text : '',
      ].filter(Boolean);
      return makeAgentAttachment('commit:' + selectedCommit.hash, 'Commit ' + selectedCommit.shortHash, lines.join('\n'));
    }
    if (view === 'blast-radius' && blastRadius) {
      const nodeLine = (item: { name: string; path: string; span: string }) => item.name + ' (' + item.path + ' ' + item.span + ')';
      const lines = [
        'Blast radius for ' + blastRadius.anchor.name + ' (' + blastRadius.anchor.kind + ') at ' + blastRadius.anchor.path + ' ' + blastRadius.anchor.span + ' in ' + blastRadius.anchor.partId + '.',
        'Counts: ' + blastRadius.callers.length + ' direct callers, ' + blastRadius.indirectCallers.length + ' indirect callers, ' + blastRadius.callees.length + ' callees, ' + blastRadius.tests.length + ' tests; ' + blastRadius.unresolvedEdges + ' unresolved graph edges.',
        blastRadius.anchor.signature ? 'Recorded signature: ' + blastRadius.anchor.signature : 'No signature recorded.',
        'Direct callers: ' + (blastRadius.callers.slice(0, 12).map(nodeLine).join('; ') || 'none') + '.',
        'Indirect callers: ' + (blastRadius.indirectCallers.slice(0, 12).map(nodeLine).join('; ') || 'none') + '.',
        'Callees: ' + (blastRadius.callees.slice(0, 12).map(nodeLine).join('; ') || 'none') + '.',
        'Tests: ' + (blastRadius.tests.map((test) => test.name + ' (' + test.path + ' ' + test.span + ', ' + (test.direct ? 'direct' : 'indirect') + ')').join('; ') || 'none') + '.',
        'Affected flows: ' + (blastRadius.flows.map((flow) => flow.title + ' (' + flow.stepCount + ' steps)').join('; ') || 'none') + '.',
        blastLeaf?.isLeaf ? 'Leaf state: zero resolved links; no dead-code verdict.' : 'Derived from resolved graph edges; no runtime simulation and no dead-code verdict.',
      ];
      return makeAgentAttachment('blast:' + blastRadius.anchor.nodeId, 'Blast radius · ' + blastRadius.anchor.name, lines.filter(Boolean).join('\n'));
    }
    if (view === 'blast-scenario' && blastRadius && activeScenario) {
      const lines = [
        'Blast scenario: ' + activeScenario.title + ' for ' + blastRadius.anchor.name + ' (' + blastRadius.anchor.path + ' ' + blastRadius.anchor.span + ').',
        activeScenario.description,
        'Rows: ' + activeScenario.rows.slice(0, 24).map((row) => row.severity + ' — ' + row.name + ' (' + row.role + ', ' + row.path + ' ' + row.span + '): ' + row.reason).join('; ') + '.',
        'Affected flows: ' + (blastRadius.flows.map((flow) => flow.title).join('; ') || 'none') + '.',
        'No code is executed; no dead-code verdict.',
      ];
      return makeAgentAttachment('scenario:' + blastRadius.anchor.nodeId + ':' + activeScenario.id, 'Scenario · ' + activeScenario.kind + ' · ' + blastRadius.anchor.name, lines.join('\n'));
    }
    return null;
  }, [snapshot, askAttachment, guideScope, view, pluginAgentAttachment, syllabusOverview, selectedChapter, tourStep, changeEntry, selectedChangeFile, history, selectedDecision, selectedDecisionCheck, selectedCommit, selectedCommitCheck, commitDetail, selectedCommitFilePath, blastRadius, blastLeaf, activeScenario]);

  /* ---------- Agent workspace mode (B″) ---------- */
  const changeShellMode = (mode: ShellMode) => {
    setShellMode(mode);
    try {
      window.localStorage.setItem(SHELL_MODE_STORAGE_KEY, mode);
    } catch {
      // Persisting the mode is best-effort.
    }
  };
  const flowCanvasAvailable = Boolean(activeRepoPath && pluginStatus(pluginsState, 'flow-canvas', activeRepoPath) === 'installed-enabled');
  const agentContextTabs: AgentContextTabDef[] = [];
  if (flowCanvasAvailable) agentContextTabs.push({ id: 'flow', label: 'Flow canvas', icon: 'flow' });
  if (pluginsState.builtins.system !== false) agentContextTabs.push({ id: 'system', label: 'System map', icon: 'map' });
  if (pluginsState.builtins.files !== false) agentContextTabs.push({ id: 'files', label: 'Files', icon: 'files' });
  // Context shows the live workbench surfaces of the open repository, so it stays available only for
  // live threads (and drafts) working in the workbench folder.
  const agentContextFolderReady = !agentMode || Boolean(snapshot && agentCtl.target && agentView.currentFolder === snapshot.repoPath);
  const agentContextConversationId = agentMode
    ? (agentContextFolderReady ? agentCtl.target?.conversationId ?? null : null)
    : agentWorkspace?.conversationId ?? null;
  const agentContextKey = snapshot && agentContextFolderReady ? contextThreadKey(snapshot.repoPath, agentRailScope, agentContextConversationId) : null;
  const savedAgentContext = agentContextKey ? agentContextStore[agentContextKey] ?? null : null;
  const defaultAgentContextTab: AgentContextTab | null = agentContextTabs.some((tab) => tab.id === 'system')
    ? 'system'
    : (agentContextTabs[0]?.id ?? null);
  const effectiveAgentContextTab: AgentContextTab | null = savedAgentContext && agentContextTabs.some((tab) => tab.id === savedAgentContext.tab)
    ? savedAgentContext.tab
    : defaultAgentContextTab;
  const agentContextOpen = agentMode && agentContextFolderReady && Boolean(effectiveAgentContextTab) && Boolean(savedAgentContext?.open);
  const agentContextAvailable = agentContextTabs.length > 0 && agentContextFolderReady;
  const updateAgentContext = (next: AgentContextPref) => {
    if (!agentContextKey) return;
    setAgentContextStore((prev) => ({ ...prev, [agentContextKey]: next }));
  };
  const toggleAgentContext = () => {
    if (!effectiveAgentContextTab || !agentContextFolderReady) return;
    updateAgentContext({ open: !agentContextOpen, tab: effectiveAgentContextTab });
  };
  const selectAgentContextTab = (tab: AgentContextTab) => {
    if (!agentContextTabs.some((item) => item.id === tab)) return;
    updateAgentContext({ open: true, tab });
  };
  const closeAgentContext = () => {
    if (!effectiveAgentContextTab) return;
    updateAgentContext({ open: false, tab: effectiveAgentContextTab });
  };
  const agentContextNavRef = useRef({ view, activePluginId, openPluginSurface, openBuiltinSurface });
  agentContextNavRef.current = { view, activePluginId, openPluginSurface, openBuiltinSurface };
  const lastAgentContextViewRef = useRef('');
  useEffect(() => {
    if (!agentMode || !agentContextOpen || !effectiveAgentContextTab) {
      lastAgentContextViewRef.current = '';
      return;
    }
    const key = (agentContextKey ?? '') + '::' + effectiveAgentContextTab;
    if (lastAgentContextViewRef.current === key) return;
    lastAgentContextViewRef.current = key;
    const nav = agentContextNavRef.current;
    if (effectiveAgentContextTab === 'flow') {
      if (!(nav.view === 'plugin' && nav.activePluginId === 'flow-canvas')) nav.openPluginSurface('flow-canvas');
    } else if (effectiveAgentContextTab === 'system') {
      if (nav.view !== 'overview') nav.openBuiltinSurface('system');
    } else if (effectiveAgentContextTab === 'files') {
      if (nav.view !== 'files') nav.openBuiltinSurface('files');
    }
  }, [agentMode, agentContextOpen, agentContextKey, effectiveAgentContextTab]);

  return (
    <div className="app-root">
      {phase === 'welcome' && (
        <Welcome
          recentRepos={appState.recentRepos}
          resolvedTheme={resolvedTheme}
          onToggleTheme={toggleTheme}
          onOpenFolder={() => void handleOpenFolder()}
          onOpenRecent={(path) => void openRepository(path)}
          busy={false}
        />
      )}

      {phase === 'syncing' && <Syncing repoName={syncingName} resolvedTheme={resolvedTheme} onToggleTheme={toggleTheme} />}

      {phase === 'workbench' && snapshot && (
        <div className="workbench">
          <TopBar
            snapshot={snapshot}
            view={view}
            activeFilePath={files.activePath}
            activeFlow={activeFlow}
            selectedStepIndex={safeStepIndex}
            refreshing={refreshing}
            resolvedTheme={resolvedTheme}
            languages={snapshot.graph?.meta?.languages ?? territory?.languages ?? []}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((open) => !open)}
            agentOpen={agentDockOpen}
            onToggleAgent={() => setAgentDockOpen((open) => !open)}
            recentRepos={appState.recentRepos}
            onSwitchRepo={(path) => {
              void openRepository(path);
            }}
            onOpenFolder={() => {
              void handleOpenFolder();
            }}
            readingSlot={
              <ReadingControl
                record={activeReadingRecord}
                stale={readingStale}
                phase={readingPhase}
                error={readingError}
                digest={readingDigestState}
                agentReady={agentReady}
                providerName={activeAgentProviderName}
                graphStamp={snapshot.codeMap.graphStamp ?? undefined}
                onGenerateReading={() => openReadingFlow('setup')}
                onOpenSettings={() => setSettingsOpen(true)}
              />
            }
            onOverview={gotoOverview}
            onOpenFlow={backToFlow}
            onPalette={() => {
              setSettingsOpen(false);
              setPaletteOpen(true);
            }}
            onCoverage={openCoverage}
            onSettings={() => setSettingsOpen(true)}
            onToggleTheme={toggleTheme}
            onOpenSyllabus={openSyllabus}
            onOpenChapter={() => exitTour()}
            onOpenChanges={goChanges}
            onOpenBlastRadius={backToBlastRadius}
            chapterLabel={selectedChapter ? 'Chapter ' + String(selectedChapter.chapter.num).padStart(2, '0') : null}
            areaLabel={view === 'area' ? selectedArea?.name ?? null : null}
            changePath={selectedChangeFile?.path ?? null}
            decisionLabel={selectedDecision?.title ?? null}
            commitLabel={selectedCommit?.shortHash ?? (selectedCommitHash ? selectedCommitHash.slice(0, 7) : null)}
            scenarioLabel={activeScenario?.title ?? null}
            blastAnchorName={blastRadius?.anchor.name ?? null}
            pluginTitle={view === 'plugin' ? pluginSurfaceTitle ?? activePluginEntry?.definition.name ?? null : view === 'plugins' ? pluginDetailLabel : null}
            onOpenPlugins={openPluginsPage}
            shellMode={shellMode}
            onShellModeChange={changeShellMode}
          />

          <div className={'workspace' + (agentMode ? ' shell-agent' + (agentContextOpen ? ' context-open' : ' context-closed') : '')}>
            {agentMode && <AgentThreadRail controller={agentCtl} />}
            <div className="side-card">
            <Rail
              view={view}
              changesCount={snapshot.workingTreeChanges}
              builtinsEnabled={appState.plugins.builtins}
              plugins={railPlugins}
              activePluginId={activePluginId}
              onOverview={() => railJump('system', navFieldsFor('overview'), gotoOverview)}
              onFiles={() => railJump('files', navFieldsFor('files', { activeFilePath: files.activePath }), () => setView('files'))}
              onChanges={() => railJump('git', navFieldsFor('changes'), openChanges)}
              onCoverage={() => railJump('coverage', navFieldsFor('syllabus'), openSyllabus)}
              onPlugins={() => railJump('plugins', navFieldsFor('plugins', { pluginTab: 'discover' }), openPluginsPage)}
              onOpenPlugin={openRailPlugin}
              onSettings={() => setSettingsOpen(true)}
            />

            {sidebarOpen && (
            <aside className={'sidebar' + (navTarget ? ' has-back' : '')}>
              {navTarget && (
                <div className="side-back-row">
                  <button
                    type="button"
                    className="side-back-btn"
                    onClick={goBack}
                    title={navTarget.label ? `Back to ${navTarget.label}` : 'Back'}
                    aria-label={navTarget.label ? `Back to ${navTarget.label}` : 'Back'}
                  >
                    <Icon name="arrowLeft" size={13} />
                    <span>Back</span>
                  </button>
                  {navTarget.label && (
                    <span className="side-back-label">{navTarget.label}</span>
                  )}
                </div>
              )}
              {view === 'settings' ? (
                <SettingsSidebar section={settingsSection} onSection={selectSettingsSection} />
              ) : view === 'plugins' ? (
                <PluginsSidebar
                  tab={pluginTab}
                  state={appState.plugins}
                  category={pluginCategory}
                  catalog={BUNDLED_CATALOG}
                  onTab={selectPluginTab}
                  onCategory={selectPluginCategory}
                  onAddLocal={() => setPluginDialog({ kind: 'add-local' })}
                />
              ) : view === 'plugin' && activePluginEntry ? (
                <PluginSurfaceSidebar
                  definition={activePluginEntry.definition}
                  version={activePluginEntry.record.version}
                  panel={pluginPanel}
                  onPanelSelect={(id) => setPluginPanelEvent((prev) => ({ id, seq: (prev?.seq ?? 0) + 1 }))}
                />
              ) : view === 'files' ? (
                <FilesSidebar
                  repoFiles={snapshot.repoFiles}
                  activePath={files.activePath}
                  showSupport={appState.showSupportFolders}
                  onOpenFile={openFile}
                />
              ) : view === 'changes' || view === 'change-diff' || view === 'history' || view === 'history-decision' || view === 'history-commit' ? (
                <GitSidebar
                  tab={view === 'history-decision' ? 'decisions' : view === 'history' || view === 'history-commit' ? 'commits' : 'changes'}
                  branch={snapshot.branch ?? null}
                  changeCount={changeSet?.stats.files ?? 0}
                  changeLoading={changeLoading}
                  changeError={changeError}
                  changeEntry={displayChangeEntry}
                  safeSkimFocusSignal={safeSkimFocusSignal}
                  history={history}
                  historyLoading={historyLoading}
                  historyError={historyError}
                  selectedChangePath={view === 'change-diff' ? selectedChangePath : null}
                  inChangeDiff={view === 'change-diff'}
                  activeDecisionId={view === 'history-decision' ? selectedDecision?.id ?? selectedDecisionId : null}
                  activeCommitHash={view === 'history-commit' ? selectedCommit?.hash ?? selectedCommitHash : view === 'history' ? selectedCommit?.hash ?? null : null}
                  codeGraph={snapshot.graph}
                  repoFiles={snapshot.repoFiles}
                  onSelectTab={selectGitTab}
                  onOpenEntry={openChanges}
                  onOpenDiff={openChangeDiff}
                  onOpenCommit={openCommit}
                  onOpenDecision={openDecision}
                  onClose={() => setSidebarOpen(false)}
                />
              ) : view === 'coverage' || view === 'syllabus' || view === 'chapter' || view === 'tour' ? (
                syllabusOverview ? (
                  <SyllabusSidebar
                    overview={syllabusOverview}
                    activeChapterId={view === 'chapter' || view === 'tour' ? selectedChapter?.chapter.id ?? null : null}
                    mode={programmeMode}
                    view={view === 'chapter' ? 'chapter' : view === 'tour' ? 'tour' : 'syllabus'}
                    onOpenIndex={openSyllabus}
                    onOpenChapter={openChapter}
                  />
                ) : (
                  <div className="sidebar-inner">
                    <div className="side-head"><span className="side-title">Coverage &amp; syllabus</span></div>
                    <div className="side-empty">No code map structure is loaded.</div>
                  </div>
                )
              ) : view === 'blast-radius' || view === 'blast-scenario' ? (
                <BlastSidebar
                  radius={blastRadius}
                  scenarios={blastScenarios}
                  activeScenarioId={activeScenario?.id ?? null}
                  inScenario={view === 'blast-scenario'}
                  leafCandidates={leafCandidates}
                  onOpenRadius={backToBlastRadius}
                  onOpenScenario={openBlastScenario}
                  onSelectAnchor={selectBlastAnchor}
                  onOpenFile={openFile}
                />
              ) : view === 'flow' || view === 'stop' ? (
                <FlowSidebar
                  flows={allFlows}
                  activeFlowId={activeFlow?.id ?? null}
                  selectedStepIndex={safeStepIndex}
                  inStop={view === 'stop'}
                  onSelectFlow={selectFlow}
                  onSelectStep={selectStopStep}
                />
              ) : view === 'overview' || view === 'area' ? (
                <JourneySidebar
                  area={selectedArea}
                  inCard={view === 'area'}
                  journey={compassJourney}
                  onOpenArea={openAreaCard}
                  onFollowStep={followJourneyStep}
                  onClose={() => setSidebarOpen(false)}
                />
              ) : (
                <div className="sidebar-inner">
                  <div className="side-head">
                    <span className="side-title">System</span>
                    <span className="side-count">unavailable</span>
                  </div>
                  <div className="side-sub">{snapshot.repoName}</div>
                  <div className="side-empty">
                    No code map structure is loaded. Files remain available read-only in the rail.
                  </div>
                </div>
              )}
            </aside>
            )}
            </div>

            <section className={'stage-wrap' + (agentMode && agentContextOpen && effectiveAgentContextTab === 'files' ? ' files-context' : '')} aria-label={agentMode ? 'Reference context' : undefined}>
            {agentMode && agentContextOpen && effectiveAgentContextTab && (
              <AgentContextBar
                tabs={agentContextTabs}
                active={effectiveAgentContextTab}
                onSelect={selectAgentContextTab}
                onClose={closeAgentContext}
              />
            )}
            {agentMode && agentContextOpen && effectiveAgentContextTab === 'files' && (
              <aside className="agent-context-filetree" aria-label="Files in this repository">
                <FilesSidebar
                  repoFiles={snapshot.repoFiles}
                  activePath={files.activePath}
                  showSupport={appState.showSupportFolders}
                  onOpenFile={openFile}
                />
              </aside>
            )}

            {view === 'overview' && (
              <>
                <main className="stage" aria-label="Territory overview">
                  <Overview
                    snapshot={snapshot}
                    model={territory}
                    areas={areasModel}
                    selectedAreaId={selectedAreaId}
                    showSupport={appState.showSupportFolders}
                    refreshing={refreshing}
                    onSelectArea={selectArea}
                    onOpenArea={openAreaById}
                    onAskArea={() => askAgentAbout(null)}
                    readingRecord={activeReadingRecord}
                    onOpenFiles={(filePath) => {
                      if (filePath) {
                        openFile(filePath);
                      } else {
                        closeOverlays();
                        setView('files');
                      }
                    }}
                    onRefresh={() => void handleRefresh()}
                    onRetry={handleRetry}
                    changeSummary={changeSummary}
                    onOpenChanges={openChanges}
                    syllabus={syllabusOverview}
                  />
                </main>
              </>
            )}

            {view === 'area' && areaCard && (
              <main className="stage" aria-label={`Area card · ${areaCard.name}`}>
                <AreaDetailView
                  card={areaCard}
                  areaKind={selectedArea?.kind ?? 'other'}
                  neighbors={selectedAreaNeighbors}
                  onOpenNeighbor={openAreaById}
                  onBack={() => {
                    if (selectedArea) openOnMap(selectedArea.id);
                  }}
                  onViewOnMap={() => {
                    if (selectedArea) openOnMap(selectedArea.id);
                  }}
                  onOpenFile={openFile}
                  onOpenMoreFiles={(filePath) => {
                    if (filePath) {
                      openFile(filePath);
                    } else {
                      closeOverlays();
                      setView('files');
                    }
                  }}
                  onOpenFlow={selectFlow}
                  onOpenChapter={openChapter}
                  onStartTour={(chapterId) => openTour(chapterId)}
                  onAskAgent={() => askAgentAbout(null)}
                />
              </main>
            )}

            {view === 'flow' && (
              <>
                <main className="stage" aria-label="Flow">
                  <FlowView
                    flow={activeFlow}
                    lens={flowLens}
                    selectedStepIndex={safeStepIndex}
                    onSelectLens={selectLens}
                    onOpenStop={selectStopStep}
                    onOpenOverview={gotoOverview}
                  />
                </main>
              </>
            )}

            {view === 'stop' && (
              <>
                <main className="stage" aria-label={activeStep ? `Stop ${activeStep.order} Proof` : 'Stop Proof'}>
                  {activeFlow && activeStep ? (
                    <StopStage
                      flow={activeFlow}
                      cursor={cursor}
                      onCursor={setCursor}
                      stepIndex={safeStepIndex}
                      step={activeStep}
                      snapshot={snapshot}
                      file={stopFile}
                      loading={stopFileLoading}
                      error={stopFileError}
                      theme={resolvedTheme}
                      highlight={stopHighlight}
                      markers={lspMarkers}
                      stale={stopStale}
                      staleReason={stopStaleReason}
                      onSelectStep={selectStopStep}
                      onBackFlow={backToFlow}
                      onOpenFiles={openFile}
                      onRetry={() => setStopReloadTick((tick) => tick + 1)}
                    />
                  ) : (
                    <div className="stage-scroll">
                      <div className="panel empty-card">
                        <h2>No stop selected</h2>
                        <p>The flow has no readable steps in the current snapshot. Refresh the code map or trace a new flow.</p>
                        <div className="empty-actions">
                          <button type="button" className="btn primary" onClick={backToFlow}>
                            Back to flow
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </main>
              </>
            )}

            {(view === 'syllabus' || view === 'coverage') && (
              <main className="stage" aria-label="Syllabus">
                {syllabusOverview ? (
                  <SyllabusView
                    overview={syllabusOverview}
                    mode={programmeMode}
                    missingNarration={missingNarration}
                    onOpenChapter={openChapter}
                    onReadAgain={readFromProgramme}
                    onReadAgent={readFromProgramme}
                    onOpenMap={() => openOnMap(null)}
                  />
                ) : (
                  <div className="sy-view">
                    <div className="sy-empty">
                      <span className="sy-empty-ico"><Icon name="book" size={20} /></span>
                      <h2>No syllabus yet</h2>
                      <p>A readable code map with system areas is needed to build the syllabus. Refresh the code map or open another repository.</p>
                    </div>
                  </div>
                )}
              </main>
            )}

            {view === 'chapter' && (
              <main className="stage" aria-label="Syllabus chapter">
                {selectedChapter && syllabusOverview ? (
                  <ChapterView
                    item={selectedChapter}
                    totalChapters={syllabusOverview.total}
                    mode={programmeMode}
                    missingNarration={missingNarration}
                    overview={syllabusOverview}
                    onBack={openSyllabus}
                    onOpenStep={(stepIndex) => openTour(selectedChapter.chapter.id, stepIndex)}
                    onStartTour={() => openTour(selectedChapter.chapter.id)}
                    onMarkRead={() => markChapterRead(selectedChapter.chapter.id)}
                    onReadAgain={readFromProgramme}
                    onReadAgent={readFromProgramme}
                    onOpenMap={openOnMap}
                    onAskAgent={askAboutChapter}
                  />
                ) : (
                  <ChapterEmptyState onOpenSyllabus={openSyllabus} onOverview={gotoOverview} />
                )}
              </main>
            )}

            {view === 'tour' && (
              <main className="stage" aria-label="Guided tour">
                {selectedChapter && selectedChapter.chapter.steps.length > 0 ? (() => {
                  const total = selectedChapter.chapter.steps.length;
                  const stepIndex = Math.max(0, Math.min(tourStep, total - 1));
                  const step = selectedChapter.chapter.steps[stepIndex];
                  return (
                    <div className="tour-room">
                      <TourGuide
                        item={selectedChapter}
                        stepIndex={stepIndex}
                        lens={tourLens}
                        activeRef={tourRef}
                        deepOpen={tourDeep}
                        mode={programmeMode}
                        missingNarration={missingNarration}
                        onLens={chooseTourLens}
                        onRef={setTourRef}
                        onToggleDeep={() => setTourDeep((open) => !open)}
                        onPrev={tourPrev}
                        onNext={tourNext}
                        onExit={exitTour}
                        onReadAgain={readFromProgramme}
                        onReadAgent={readFromProgramme}
                      />
                      <TourStage
                        repoPath={snapshot.repoPath}
                        step={step}
                        lens={tourLens}
                        activeRef={tourRef}
                        theme={resolvedTheme}
                        onSelectRef={(index) => {
                          if (tourLens === 'concept') {
                            setTourRef(index);
                            return;
                          }
                          if (index === 0) return;
                          setTourLens('concept');
                          setTourRef(index);
                        }}
                      />
                    </div>
                  );
                })() : (
                  <div className="sy-view">
                    <div className="sy-empty">
                      <span className="sy-empty-ico"><Icon name="book" size={20} /></span>
                      <h2>No step selected</h2>
                      <p>Pick a chapter in the syllabus to start its tour.</p>
                      <div className="sy-empty-actions">
                        <button type="button" className="btn primary" onClick={openSyllabus}>Open syllabus</button>
                      </div>
                    </div>
                  </div>
                )}
              </main>
            )}

            {view === 'changes' && (
              <>
                <main className="stage" aria-label="Change entry">
                  <ChangeEntryView
                    entry={displayChangeEntry}
                    changeSet={changeSet}
                    repoName={snapshot.repoName}
                    loading={changeLoading}
                    error={changeError}
                    agentReady={agentReady}
                    providerName={activeAgentProviderName}
                    narrationStatus={changeNarrationViewStatus}
                    narrationError={changeNarration.error}
                    narrationDropped={changeNarration.dropped}
                    narrationModel={changeNarrationMatches ? changeNarration.record?.model ?? null : null}
                    onNarrate={narrateChanges}
                    onOpenDiff={openChangeDiff}
                    onRetry={() => void loadChanges(snapshot.repoPath)}
                    onOpenCommits={() => selectGitTab('commits')}
                    onShowSafeSkim={showSafeSkimInSidebar}
                    onOpenSettings={() => setSettingsOpen(true)}
                  />
                </main>
              </>
            )}

            {view === 'change-diff' && (
              <>
                <main className="stage" aria-label="Diff proof">
                  <ChangeDiffView
                    entry={displayChangeEntry}
                    file={selectedChangeFile}
                    parsed={selectedChangeDiff}
                    canOpenFile={selectedChangeCanOpen}
                    onBack={goChanges}
                    onOpenFiles={openFile}
                  />
                </main>
              </>
            )}

            {(view === 'history' || view === 'history-commit') && (
              <>
                <main className="stage" aria-label="Git commit evidence">
                  <CommitView
                    commit={selectedCommit}
                    allCommits={history?.commits ?? []}
                    detail={commitDetail}
                    loading={commitLoading || (view === 'history' && historyLoading)}
                    error={view === 'history' ? historyError ?? commitError : commitError}
                    check={selectedCommitCheck}
                    selectedPath={selectedCommitFilePath}
                    fileDiff={commitFileDiff}
                    fileLoading={commitFileLoading}
                    fileError={commitFileError}
                    onSelectFile={selectCommitFile}
                    onOpenParent={openCommit}
                    onOpenFiles={openFile}
                    onRetry={() => {
                      if (selectedCommit) void loadCommitDetail(snapshot.repoPath, selectedCommit.hash);
                      else void loadHistory(snapshot.repoPath);
                    }}
                    onRetryFile={retryCommitFile}
                  />
                </main>
              </>
            )}

            {view === 'history-decision' && (
              <>
                <main className="stage" aria-label="Decision record">
                  {selectedDecision && selectedDecisionCheck ? (
                    <DecisionView
                      decision={selectedDecision}
                      history={history}
                      check={selectedDecisionCheck}
                      onOpenCommit={openCommit}
                    />
                  ) : (
                    <div className="stage-scroll">
                      <div className="panel empty-card">
                        <div className="empty-icon"><Icon name="book" size={22} /></div>
                        <h2>No decision record selected</h2>
                        <p>{historyLoading ? 'Reading local decision records…' : 'No ADR or decision note is selected. Choose a recorded ADR in the Git sidebar; nothing is generated when none exists.'}</p>
                        <div className="empty-actions">
                          <button type="button" className="btn primary" onClick={() => selectGitTab('decisions')}>Open decisions</button>
                        </div>
                      </div>
                    </div>
                  )}
                </main>
              </>
            )}

            {view === 'blast-radius' && (
              <>
                <main className="stage" aria-label="Blast radius">
                  <BlastRadiusView
                    radius={blastRadius}
                    leaf={blastLeaf}
                    scenarios={blastScenarios}
                    onOpenScenario={openBlastScenario}
                    onOpenFile={openFile}
                    onOpenFlow={selectFlow}
                  />
                </main>
              </>
            )}

            {view === 'blast-scenario' && (
              <>
                <main className="stage" aria-label="Break scenario">
                  <BlastScenarioView
                    radius={blastRadius}
                    leaf={blastLeaf}
                    scenarios={blastScenarios}
                    scenario={activeScenario}
                    onSelectScenario={setActiveScenarioId}
                    onBackRadius={backToBlastRadius}
                    onOpenFile={openFile}
                    onOpenFlow={selectFlow}
                  />
                </main>
              </>
            )}

            {view === 'settings' && (
              <SettingsStage
                section={settingsSection}
                appState={appState}
                snapshot={snapshot}
                refreshing={refreshing}
                onPatch={patchAppState}
                onRefresh={() => void handleRefresh()}
                localAgents={localAgents}
                provider={activeAgentProvider}
                providerName={activeAgentProviderName}
                providerChosen={agentProviderId !== null}
                providerProbing={agentProbing}
                agentReady={agentReady}
                onProbe={() => void refreshAgentProvider()}
                onChooseProvider={openAgentProviderChooser}
                onDetectAgents={refreshLocalAgents}
                readingRecord={activeReadingRecord}
                readingStale={readingStale}
                readingPhase={readingPhase}
                readingError={readingError}
                readingDigest={readingDigestState}
                onGenerateReading={() => openReadingFlow('setup')}
                readGrants={agentReadGrants}
                onRevokeReadGrant={revokeAgentReadGrant}
                onOpenPlugins={() => {
                  railJump('plugins', navFieldsFor('plugins', { pluginTab: 'installed' }), () => {
                    setPluginTab('installed');
                    setPluginDetail(null);
                    setView('plugins');
                  });
                }}
              />
            )}

            {view === 'plugins' && (
              <PluginsStage
                state={appState.plugins}
                repoPath={activeRepoPath}
                repoName={activeRepoName}
                catalog={BUNDLED_CATALOG}
                tab={pluginTab}
                detail={pluginDetail}
                category={pluginCategory}
                onTab={selectPluginTab}
                onDetail={openPluginDetail}
                onCategory={selectPluginCategory}
                onInstallRequest={(definition) => setPluginDialog({ kind: 'install', id: definition.id })}
                onUninstallRequest={(definition) => setPluginDialog({ kind: 'uninstall', id: definition.id })}
                onToggle={togglePlugin}
                onUpdate={updatePlugin}
                onOpenPlugin={openPluginSurface}
                onOpenBuiltin={openBuiltinSurface}
                onAddLocal={() => setPluginDialog({ kind: 'add-local' })}
                onReloadLocal={(id) => { void reloadLocalManifest(id); }}
                onOpenFile={openFile}
                onScopeChange={changePluginScopeConfirmed}
              />
            )}

            {view === 'plugin' && activePluginEntry && (
              <main className="stage" aria-label={activePluginEntry.definition.name}>
                <PluginSurfaceStage
                  definition={activePluginEntry.definition}
                  record={activePluginEntry.record}
                  snapshot={snapshot}
                  onOpenFile={openFile}
                  onSurfaceTitle={setPluginSurfaceTitle}
                  onAgentAttach={attachPluginAgentContext}
                  onAgentClear={clearPluginAgentContext}
                  onAgentSkill={(name) => setPluginSkillName({ pluginId: activePluginEntry.definition.id, name })}
                  onAgentReview={requestPluginVisualReview}
                  onWorkspaceChanged={refreshPluginWorkspace}
                  onPanel={setPluginPanel}
                  panelEvent={pluginPanelEvent}
                  theme={resolvedTheme}
                />
              </main>
            )}

            {view === 'files' && (
              <Suspense
                fallback={
                  <main className="stage">
                    <div className="stage-loading">
                      <span className="spinner" aria-hidden="true" />
                      Loading read-only editor…
                    </div>
                  </main>
                }
              >
                <FilesView
                  snapshot={snapshot}
                  tabs={files.tabs}
                  activePath={files.activePath}
                  file={files.file}
                  loading={files.loading}
                  error={files.error}
                  theme={resolvedTheme}
                  cursor={cursor}
                  onCursor={setCursor}
                  markers={lspMarkers}
                  onOpenFile={openFile}
                  onCloseTab={closeTab}
                  onPlanned={planned}
                />
              </Suspense>
            )}
            </section>

            <AgentDock
              variant={agentMode ? 'workspace' : 'dock'}
              header={agentMode && agentView.loaded && !agentView.viewingArchived && agentCtl.target ? (
                <AgentThreadHeader
                  controller={agentCtl}
                  contextOpen={agentContextOpen}
                  contextAvailable={agentContextAvailable}
                  contextTitle="Context is available for threads in the open workbench repository"
                  onToggleContext={toggleAgentContext}
                  onOpenInWorkbench={() => changeShellMode('workbench')}
                />
              ) : null}
              open={agentMode ? true : agentDockOpen}
              width={agentDockRenderWidth}
              maxWidth={agentDockMaxWidth}
              ready={agentReady}
              onResize={resizeAgentDock}
              onClose={() => setAgentDockOpen(false)}
            >
              {agentMode && agentView.viewingArchived ? (
                <AgentArchivedThread
                  thread={agentView.viewingArchived}
                  titles={agentView.meta.titles}
                  scopeKey={agentRailScope}
                  providerName={activeAgentProviderName}
                  repoFiles={agentView.viewingArchived.folder === snapshot.repoPath ? snapshot.repoFiles : []}
                  onOpenFile={(path) => {
                    if (agentView.viewingArchived && agentView.viewingArchived.folder === snapshot.repoPath) openFile(path);
                  }}
                />
              ) : agentMode && (!agentView.loaded || !agentCtl.target || !agentCtl.sessionFolder) ? (
                <div className="agent-workspace-loading" role="status">
                  <span className="spinner" aria-hidden="true" />
                  <span>Loading threads…</span>
                </div>
              ) : (
                <AgentPanel
                  active={agentMode ? true : agentDockOpen}
                  repoPath={agentMode ? agentCtl.sessionFolder ?? snapshot.repoPath : snapshot.repoPath}
                  repoFiles={agentMode && agentCtl.sessionFolder !== snapshot.repoPath ? [] : snapshot.repoFiles}
                  providers={agentProviders}
                  provider={activeAgentProvider}
                  providerId={agentProviderId}
                  providersLoaded={agentProvidersLoaded}
                  onProviderChange={changeAgentProvider}
                  onChooseProvider={openAgentProviderChooser}
                  probing={agentProbing}
                  attachment={agentAttachment}
                  model={activeAgentModel}
                  onModelChange={setActiveAgentModel}
                  onProbe={() => void refreshAgentProvider()}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onOpenFile={(path) => {
                    if (!agentMode || agentCtl.sessionFolder === snapshot.repoPath) openFile(path);
                  }}
                  focusSignal={agentFocusSignal}
                  pluginContextClear={agentClearSignal}
                  threadScope={agentMode ? null : view === 'plugin' && activePluginEntry ? 'plugin:' + activePluginEntry.definition.id : null}
                  scopeLabel={agentMode ? null : view === 'plugin' && activePluginEntry ? activePluginEntry.definition.name : null}
                  pluginSkill={agentMode ? null : activePluginSkill}
                  pluginSkillName={agentMode ? null : pluginSkillName && activePluginEntry && pluginSkillName.pluginId === activePluginEntry.definition.id ? pluginSkillName.name : null}
                  visualReview={agentMode ? null : view === 'plugin' && pluginVisualReview && activePluginEntry && pluginVisualReview.pluginId === activePluginEntry.definition.id ? pluginVisualReview : null}
                  onVisualReviewConsumed={consumePluginVisualReview}
                  threadWorkspacePath={agentMode ? null : view === 'plugin' && activePluginEntry ? activePluginWorkspacePath : null}
                  pluginWorkspaceScoped={!agentMode && view === 'plugin' && Boolean(activePluginEntry?.definition.capabilities?.workspace.write)}
                  workspaceTarget={agentMode ? agentCtl.target : null}
                  folderSlot={agentMode ? <AgentFolderSelector controller={agentCtl} onChooseFolder={() => void chooseAgentWorkingFolder()} /> : null}
                  workspaceFolderName={agentMode ? agentView.currentFolderName : null}
                  readGrants={agentReadGrants}
                  onGrantReadFolders={grantAgentReadFolders}
                  syncWorkspace={agentMode}
                  onWorkspaceSync={setAgentWorkspace}
                  workspaceApiRef={agentWorkspaceApiRef}
                />
              )}
            </AgentDock>
          </div>

          {bottomPanel && (
            <BottomPanel
              panel={bottomPanel}
              repoPath={snapshot.repoPath}
              resolvedTheme={resolvedTheme}
              activePath={lspTarget?.path ?? null}
              lsp={lspDisplay}
              onSelect={(next) => setBottomPanel(next)}
              onClose={() => setBottomPanel(null)}
            />
          )}

          <FootBar
            snapshot={snapshot}
            refreshing={refreshing}
            panel={bottomPanel}
            agentReady={agentReady}
            providerName={activeAgentProviderName}
            problemsCount={lspProblems.length}
            onTogglePanel={togglePanel}
            onPlanned={planned}
          />

          {settingsOpen && (
            <SettingsModal
              appState={appState}
              onPatch={patchAppState}
              onOpenAll={() => openSettingsPage()}
              onClose={() => setSettingsOpen(false)}
            />
          )}

          {pluginDialog?.kind === 'install' && (() => {
            const definition = bundledById(pluginDialog.id);
            return definition ? (
              <PluginInstallModal
                definition={definition}
                repoPath={activeRepoPath}
                repoName={activeRepoName}
                onCancel={() => setPluginDialog(null)}
                onConfirm={(scope) => installPluginFromCatalog(definition, scope)}
              />
            ) : null;
          })()}

          {pluginDialog?.kind === 'uninstall' && (() => {
            const record = installedRecord(appState.plugins, pluginDialog.id, activeRepoPath);
            const definition = record ? installedDefinition(record) : null;
            return record && definition ? (
              <PluginUninstallModal
                definition={definition}
                version={record.version}
                onCancel={() => setPluginDialog(null)}
                onConfirm={() => uninstallPluginConfirmed(definition)}
              />
            ) : null;
          })()}

          {pluginDialog?.kind === 'add-local' && (
            <AddLocalPluginModal
              repoPath={activeRepoPath}
              repoName={activeRepoName}
              onCancel={() => setPluginDialog(null)}
              onAdded={addLocalPluginAdded}
            />
          )}

          {paletteOpen && <Palette items={paletteItems} onClose={() => setPaletteOpen(false)} />}
        </div>
      )}

      {phase === 'workbench' && readingFlow && snapshot && (
        <ReadingFlowLayer
          key={readingFlow.id}
          snapshot={snapshot}
          languages={snapshot.graph?.meta?.languages ?? territory?.languages ?? []}
          gateEntry={readingFlow.gateEntry}
          initialStage={readingFlow.stage}
          hasPreviousReading={Boolean(activeReadingRecord)}
          previousReading={activeReadingRecord}
          agentReady={agentReady}
          providerId={agentProviderId ?? undefined}
          providerName={activeAgentProviderName}
          onOpenSettings={() => setSettingsOpen(true)}
          onClose={closeReadingFlow}
          onReadingSaved={handleReadingSaved}
          onProgress={handleReadingProgress}
        />
      )}

      {openFolderPromptOpen && (
        <OpenFolderDialog
          onOpen={(path) => {
            void openRepository(path);
          }}
          onClose={() => setOpenFolderPromptOpen(false)}
        />
      )}

      {agentFolderPromptOpen && (
        <AgentFolderDialog
          initialPath={agentView.currentFolder || snapshot?.repoPath || ''}
          onClose={() => setAgentFolderPromptOpen(false)}
          onSubmit={async (path) => {
            const message = await agentCtl.chooseFolderByPath(path, false);
            if (!message) setAgentFolderPromptOpen(false);
            return message;
          }}
        />
      )}

      {agentChooserOpen && (
        <AgentProviderChooser
          providers={agentProviders}
          reason={agentChooserReason ?? 'first-run'}
          staleProviderId={agentChooserStaleId}
          probingId={agentChooserProbingId}
          error={agentChooserError}
          loadError={agentProviderLoadError}
          checking={agentProbing && agentChooserProbingId === null}
          onChoose={(id) => void chooseAgentFromChooser(id)}
          onCheckAgain={() => void refreshAgentProviderList()}
          onDismiss={dismissAgentProviderChooser}
        />
      )}

      <Toast message={toast} />
    </div>
  );
}
