import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  agentAsk,
  agentProbe,
  detectLocalAgents,
  isTauriRuntime,
  loadAppState,
  lspDefinition,
  lspDiagnostics,
  lspHover,
  lspOpenFile,
  openRepo,
  pickFolder,
  readChangeSet,
  readingStoreGet,
  readCommitDetail,
  readCommitFileDiff,
  readHistory,
  readRepoFile,
  refreshCodeMap,
  saveAppState,
} from './api/bridge';
import {
  DEFAULT_APP_STATE,
  normalizeAppState,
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
  type WorkbenchView,
} from './types';
import { baseName, codeMapStatusLabel, languageLabel, resolveTheme } from './model/format';
import { deriveTerritory, findFileInTerritory } from './model/territory';
import { buildSystemAreas, visibleAreas } from './model/areas';
import { isReadingStale, loadReadingRecord } from './model/reading';
import { choosePartAfterSnapshot, errorMessage, isTypingTarget, upsertRecent } from './model/state';
import { PALETTE_ENTRIES, plannedMessage, type PaletteItem } from './model/palette';
import { attachmentFromGuideScope, makeAgentAttachment, type AgentAttachment } from './model/agent';
import {
  buildNarrative,
  deriveFlowFromNode,
  deriveFlowProposals,
  findFlowById,
  pickFlowStartForFile,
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
  type TourLens,
} from './model/syllabus';
import { deriveChangeEntry, parseUnifiedDiff } from './model/changes';
import {
  applyChangeNarration,
  buildChangeDigest,
  buildChangeNarrationPrompt,
  changeNarrationStatus,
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
  cleanHoverText,
  diagnosticProblems,
  EMPTY_LSP_STATE,
  lspLanguageFor,
  type LspActionState,
  type LspLoadState,
} from './model/lsp';
import {
  buildAreaGuideScope,
  buildFileGuideScope,
  buildFlowGuideScope,
  buildGuidePrompt,
  buildStopGuideScope,
  toGuideAskState,
  type GuideAskState,
  type GuideScope,
} from './model/guide';
import { Welcome } from './components/Welcome';
import { Syncing } from './components/Syncing';
import { TopBar } from './components/TopBar';
import { Rail } from './components/Rail';
import { FilesSidebar, FlowSidebar } from './components/Sidebar';
import { Overview } from './components/Overview';
import { FlowInspector, FlowView } from './components/FlowView';
import { StopInspector, StopStage } from './components/StopView';
import { AreaAskInspector, AskBox, FileInspector } from './components/Inspector';
import { AgentPanel } from './components/AgentPanel';
import { ReadingControl } from './components/ReadingControl';
import { ReadingFlowLayer, type ReadingFlowOutcome, type ReadingFlowProgress } from './components/ReadingFlowLayer';
import { AreaGuideSidebar } from './components/AreaGuideSidebar';
import { JourneySidebar } from './components/JourneySidebar';
import { AreaDetailView } from './components/AreaDetailView';
import { buildAreaCardModel, buildAreaJourney, buildSystemJourney, type JourneyStep } from './model/journey';
import { ChangeInspector } from './components/ChangesViews';
import { ChangeDiffView, ChangeEntryView, CommitInspector, CommitView, GitSidebar, type GitTab } from './components/GitViews';
import {
  ChapterEmptyState,
  ChapterView,
  CoverageDashboard,
  SyllabusSidebar,
  SyllabusView,
  TourGuide,
  TourStage,
} from './components/SyllabusViews';
import { DecisionInspector, DecisionView } from './components/HistoryViews';
import { BlastInspector, BlastRadiusView, BlastScenarioView, BlastSidebar } from './components/BlastViews';
import { LspSection } from './components/LspSection';
import { FootBar } from './components/FootBar';
import { BottomPanel, type BottomPanelKind } from './components/BottomPanel';
import { SettingsModal } from './components/SettingsModal';
import { Palette } from './components/Palette';
import { OpenFolderDialog } from './components/OpenFolderDialog';
import { ProvChip, Toast } from './components/common';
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
const CONTEXTUAL_SIDEBAR_VIEWS: WorkbenchView[] = ['files', 'flow', 'stop', 'changes', 'change-diff', 'syllabus', 'chapter', 'tour', 'history', 'history-decision', 'history-commit', 'blast-radius', 'blast-scenario'];

function stopCacheKey(repoPath: string, flowId: string, nodeId: string, filePath: string, span: string): string {
  return [repoPath, flowId, nodeId, filePath, span].join('|');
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
  const [askFocusSignal, setAskFocusSignal] = useState(0);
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
  const [agentProvider, setAgentProvider] = useState<AgentProviderInfo | null>(null);
  const [agentProbing, setAgentProbing] = useState(false);
  const [agentModel, setAgentModel] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'inspector' | 'agent'>('agent');
  const [agentOpened, setAgentOpened] = useState(true);
  const [cursor, setCursor] = useState<CursorPosition>({ line: 1, column: 1 });
  const [lspState, setLspState] = useState<LspLoadState>(EMPTY_LSP_STATE);
  const [lspAction, setLspAction] = useState<LspActionState>(null);
  const [askState, setAskState] = useState<{ scopeKey: string; state: NonNullable<GuideAskState> } | null>(null);
  const askSeqRef = useRef(0);
  const [bottomPanel, setBottomPanel] = useState<BottomPanelKind | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [openFolderPromptOpen, setOpenFolderPromptOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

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

  const refreshAgentProvider = async (): Promise<void> => {
    setAgentProbing(true);
    try {
      const info = await agentProbe();
      setAgentProvider(info);
    } catch (error) {
      setAgentProvider({
        id: 'opencode',
        name: 'OpenCode',
        available: false,
        acp: false,
        binary: null,
        version: null,
        error: errorMessage(error),
      });
    } finally {
      setAgentProbing(false);
    }
  };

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

  // Detect local CLI agents and probe the primary OpenCode ACP provider (no session is launched here).
  useEffect(() => {
    void refreshLocalAgents();
    void refreshAgentProvider();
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

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = appState.reduceMotion ? 'true' : 'false';
  }, [appState.reduceMotion]);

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

  useEffect(() => {
    if (askFocusSignal === 0) return;
    const frame = window.requestAnimationFrame(() => {
      const element = document.getElementById('inspector-ask') as HTMLInputElement | null;
      if (element && !element.disabled) element.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [askFocusSignal, rightTab]);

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
  const compassJourney = view === 'overview' && !selectedArea ? systemJourney : areaJourney;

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
  const stopBlastTests = useMemo(() => {
    if (!activeStep || !snapshot?.graph || !activeStep) return 0;
    const radius = deriveBlastRadius(
      snapshot.graph,
      activeStep.nodeId,
      proposals,
      snapshot.codeMap.graphStamp ?? '',
    );
    return radius ? radius.tests.length : 0;
  }, [activeStep, snapshot?.graph, proposals, snapshot?.codeMap.graphStamp]);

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
    setLspAction(null);
    setAskState(null);
    askSeqRef.current += 1;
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
    setLspAction(null);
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

  const runLspHover = async () => {
    if (!snapshot || !lspTarget) return;
    const language = lspLanguageFor(lspTarget.language);
    if (!language) return;
    setLspAction({ kind: 'hover', status: 'loading' });
    try {
      const result = await lspHover(
        snapshot.repoPath,
        language,
        lspTarget.path,
        Math.max(0, cursor.line - 1),
        Math.max(0, cursor.column - 1),
      );
      setLspAction({ kind: 'hover', status: 'done', text: result.contents ? cleanHoverText(result.contents) : undefined });
    } catch (error) {
      setLspAction({ kind: 'hover', status: 'error', error: errorMessage(error) });
    }
  };

  const runLspDefinition = async () => {
    if (!snapshot || !lspTarget) return;
    const language = lspLanguageFor(lspTarget.language);
    if (!language) return;
    setLspAction({ kind: 'definition', status: 'loading' });
    try {
      const locations = await lspDefinition(
        snapshot.repoPath,
        language,
        lspTarget.path,
        Math.max(0, cursor.line - 1),
        Math.max(0, cursor.column - 1),
      );
      setLspAction({ kind: 'definition', status: 'done', locations });
    } catch (error) {
      setLspAction({ kind: 'definition', status: 'error', error: errorMessage(error) });
    }
  };

  /* ---------- agent scope, scoped Ask and right-dock Agent panel ---------- */

  const agentReady = Boolean(agentProvider?.available && agentProvider?.acp);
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
    changeNarrationSeqRef.current += 1;
    const cached = fingerprint ? changeNarrationCacheRef.current.get(repoPath + '|' + fingerprint) ?? null : null;
    setChangeNarration((prev) => {
      let nextRecord: ChangeNarrationRecord | null;
      if (!fingerprint) nextRecord = null;
      else if (cached) nextRecord = cached;
      else if (prev.record && prev.record.repoPath === repoPath) nextRecord = prev.record;
      else nextRecord = null;
      if (nextRecord === prev.record && prev.phase === 'idle' && !prev.error) return prev;
      return { phase: 'idle', record: nextRecord, error: null, dropped: cached?.dropped ?? 0 };
    });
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

  const guideScopeKey = guideScope?.key ?? '';
  useEffect(() => {
    askSeqRef.current += 1;
    setAskState(null);
  }, [guideScopeKey, snapshot?.repoPath, snapshot?.codeMap.graphStamp]);

  const visibleAskState: GuideAskState = askState && askState.scopeKey === guideScopeKey ? askState.state : null;
  const canAsk = agentReady && Boolean(guideScope && guideScope.anchors.length > 0);

  const submitAsk = (question: string) => {
    if (!snapshot || !guideScope || !canAsk) return;
    const trimmed = question.trim();
    if (!trimmed) return;
    const scope = guideScope;
    const seq = askSeqRef.current + 1;
    askSeqRef.current = seq;
    setAskState({ scopeKey: scope.key, state: { status: 'loading', question: trimmed } });
    const prompt = buildGuidePrompt(scope, trimmed);
    void agentAsk(snapshot.repoPath, prompt, agentModel)
      .then((result) => {
        if (askSeqRef.current !== seq) return;
        const next = toGuideAskState(result.text, scope, trimmed);
        if (next) setAskState({ scopeKey: scope.key, state: next });
      })
      .catch((error) => {
        if (askSeqRef.current !== seq) return;
        setAskState({
          scopeKey: scope.key,
          state: { status: 'failed', question: trimmed, error: errorMessage(error), dropped: 0 },
        });
      });
  };

  const openReadingFlow = (stage: 'choice' | 'setup' = 'setup') => {
    if (!snapshot || !agentReady) return;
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
    if (!snapshot || !changeSet || !agentReady || changeEntry.units.length === 0 || changeNarration.phase !== 'idle') return;
    const repoPath = snapshot.repoPath;
    const repoName = snapshot.repoName;
    const units = changeEntry.units;
    const fingerprint = changeFingerprint;
    const model = agentModel;
    const seq = changeNarrationSeqRef.current + 1;
    changeNarrationSeqRef.current = seq;
    setChangeNarration((prev) => ({ ...prev, phase: 'generating', error: null, dropped: 0 }));
    const digest = buildChangeDigest(changeEntry, changeSet, repoName);
    void agentAsk(repoPath, buildChangeNarrationPrompt(digest), model)
      .then((result) => {
        if (changeNarrationSeqRef.current !== seq) return;
        const parsed = parseChangeNarrationResult(result.text, {
          repoPath,
          fingerprint,
          units,
          model: result.model || model || 'opencode',
          provider: result.provider || 'opencode',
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
        setChangeNarration({ phase: 'idle', record: parsed.record, error: null, dropped: parsed.dropped });
      })
      .catch((error) => {
        if (changeNarrationSeqRef.current !== seq) return;
        setChangeNarration((prev) => ({ ...prev, phase: 'idle', error: errorMessage(error) }));
      });
  };

  const showSafeSkimInSidebar = () => {
    setSidebarOpen(true);
    setSafeSkimFocusSignal((value) => value + 1);
  };

  const askHint = !agentReady
    ? 'OpenCode ACP is off · no local agent ready. Deterministic graph facts and Flow/Proof stay available.'
    : !guideScope || guideScope.anchors.length === 0
      ? 'No resolvable code anchors are available for this object, so scoped Ask is disabled.'
      : 'OpenCode via ACP · read-only plan mode · answers are validated against allowed anchors or dropped.';

  const askSlot = (
    <AskBox
      label={guideScope?.label ?? 'Ask about this object'}
      placeholder={canAsk ? 'Ask about this object…' : 'Ask stays scoped to this object…'}
      hint={askHint}
      guideReady={canAsk}
      askState={canAsk ? visibleAskState : null}
      onSubmit={submitAsk}
      onOpenSettings={() => setSettingsOpen(true)}
    />
  );

  const lspSlot = lspTarget ? (
    <LspSection
      lsp={lspDisplay}
      languageName={languageLabel(lspTarget.language)}
      cursor={cursor}
      action={lspAction}
      onHover={() => void runLspHover()}
      onDefinition={() => void runLspDefinition()}
    />
  ) : null;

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
    setAppState((prev) => ({ ...prev, ...patch }));
  };

  const toggleTheme = () => {
    setAppState((prev) => ({ ...prev, theme: resolvedTheme === 'dark' ? 'light' : 'dark' }));
  };

  async function openRepository(rawPath: string) {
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
      setView(appState.coverageOverlayOnOpen && next.graph ? 'coverage' : 'overview');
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
      changeNarrationCacheRef.current.clear();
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
      setAgentModel(null);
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
      void loadHistory(next.repoPath);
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

  const showAreaForPart = (partId: string) => {
    const area = areasModel?.areas.find((item) => item.partIds.includes(partId));
    if (area) setSelectedAreaId(area.id);
    setView('overview');
    closeOverlays();
  };

  const selectArea = (areaId: string) => {
    setSelectedAreaId(areaId);
    closeOverlays();
  };

  const openAreaCard = () => {
    if (!selectedArea) return;
    closeOverlays();
    setView('area');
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

  const traceFlowFromNode = (nodeId: string) => {
    if (!snapshot?.graph) return;
    const flow = deriveFlowFromNode(snapshot.graph, nodeId, snapshot.codeMap.graphStamp ?? '');
    if (!flow) {
      showToast('No graph node to trace for this symbol.');
      return;
    }
    setUserFlowStartId(nodeId);
    setActiveFlowId(flow.id);
    setFlowLens('map');
    setSelectedStepIndex(0);
    setSelectedPartId(flow.steps[0].partId);
    setStopReloadTick(0);
    setView('flow');
    closeOverlays();
  };

  const openFlowFromFile = (filePath: string) => {
    if (!snapshot?.graph) {
      showToast('No code map is loaded for this file.');
      return;
    }
    const nodeId = pickFlowStartForFile(snapshot.graph, filePath);
    if (!nodeId) {
      showToast('No callable symbol in this file in the code map.');
      return;
    }
    traceFlowFromNode(nodeId);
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


  const openCoverage = () => {
    setView('coverage');
    closeOverlays();
  };

  const openSyllabus = () => {
    setView('syllabus');
    closeOverlays();
  };

  const openChapter = (chapterId: string) => {
    setActiveChapterId(chapterId);
    setView('chapter');
    setTourStep(0);
    setTourLens('point');
    setTourRef(0);
    setTourDeep(false);
    closeOverlays();
  };

  const openTour = (chapterId: string, stepIndex?: number) => {
    const item = chapterProgressForId(syllabusOverview, chapterId);
    if (!item || item.chapter.steps.length === 0) return;
    let index = stepIndex ?? 0;
    if (stepIndex === undefined && item.status === 'in_progress') {
      const firstUnseen = item.steps.findIndex((entry) => !entry.seen);
      if (firstUnseen >= 0) index = firstUnseen;
    }
    index = Math.max(0, Math.min(index, item.chapter.steps.length - 1));
    setActiveChapterId(chapterId);
    setTourStep(index);
    setTourLens('point');
    setTourRef(0);
    setTourDeep(false);
    setView('tour');
    closeOverlays();
  };

  const exitTour = () => {
    setView('chapter');
  };

  const tourPrev = () => {
    if (!selectedChapter) return;
    setTourStep((current) => Math.max(0, Math.min(current, selectedChapter.chapter.steps.length - 1) - 1));
    setTourRef(0);
    setTourDeep(false);
  };

  const tourNext = () => {
    if (!selectedChapter) return;
    const total = selectedChapter.chapter.steps.length;
    const current = Math.max(0, Math.min(tourStep, total - 1));
    if (current >= total - 1) {
      setView('chapter');
      return;
    }
    setTourStep(current + 1);
    setTourRef(0);
    setTourDeep(false);
  };

  const chooseTourLens = (lens: TourLens) => {
    setTourLens(lens);
    if (lens === 'point') setTourRef(0);
  };

  const readFromProgramme = () => {
    if (!snapshot) return;
    if (!agentReady) {
      showToast('OpenCode ACP is off — open Settings to enable the agent reading.');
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
      setSelectedAreaId(step.areaId);
      setView('area');
      closeOverlays();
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
      if (mod && event.key.toLowerCase() === 'k') {
        if (phase === 'workbench') {
          event.preventDefault();
          setSettingsOpen(false);
          setPaletteOpen((prev) => !prev);
        }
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
          setView('coverage');
          closeOverlays();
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
          run = openCoverage;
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
        default:
          run = () => undefined;
      }
    }
    return { ...entry, run };
  });

  const agentAttachment = useMemo<AgentAttachment | null>(() => {
    if (!snapshot) return null;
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
      return makeAgentAttachment(view === 'coverage' ? 'coverage' : 'syllabus', view === 'coverage' ? 'Coverage dashboard' : 'Syllabus', lines.join('\n'));
    }
    if (view === 'chapter' && selectedChapter) {
      const { chapter } = selectedChapter;
      const lines = [
        'Syllabus chapter ' + pad(chapter.num) + ' of ' + (syllabusOverview?.total ?? 0) + ': ' + chapter.title + '.',
        'Objective: ' + chapter.objective,
        'Status: ' + selectedChapter.status + '; seen ' + selectedChapter.seenCount + ' of ' + selectedChapter.total + '; provenance: ' + chapter.provenance + '.',
        'Steps:',
        ...selectedChapter.steps.map((entry) => pad(entry.step.index + 1) + '. ' + entry.step.title + ' [' + (entry.seen ? 'seen' : 'not seen') + ']' + (entry.step.ess ? ' — ' + entry.step.ess : entry.step.fact ? ' — ' + entry.step.fact : '') + ' Refs: ' + entry.step.refs.map((ref) => ref.path + ' ' + ref.span).join(', ') + '.'),
      ];
      return makeAgentAttachment('chapter:' + chapter.id, 'Chapter ' + pad(chapter.num) + ' · ' + chapter.title, lines.join('\n'));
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
  }, [snapshot, guideScope, view, syllabusOverview, selectedChapter, tourStep, changeEntry, selectedChangeFile, history, selectedDecision, selectedDecisionCheck, selectedCommit, selectedCommitCheck, commitDetail, selectedCommitFilePath, blastRadius, blastLeaf, activeScenario]);

  const renderInspector = () => {
    if (!snapshot) return null;
    if (view === 'overview' || view === 'area') {
      return (
        <AreaAskInspector
          area={selectedArea}
          hasAreas={Boolean(areasModel)}
          onOpenSettings={() => setSettingsOpen(true)}
          askSlot={askSlot}
        />
      );
    }
    if (view === 'coverage' || view === 'syllabus' || view === 'chapter' || view === 'tour') {
      const chapterArea = selectedChapter?.chapter.areaId
        ? areasModel?.areas.find((area) => area.id === selectedChapter.chapter.areaId) ?? null
        : view === 'coverage' || view === 'syllabus'
          ? selectedArea
          : null;
      return (
        <AreaAskInspector
          area={chapterArea}
          hasAreas={Boolean(areasModel)}
          onOpenSettings={() => setSettingsOpen(true)}
          askSlot={askSlot}
        />
      );
    }
    if (view === 'flow') {
      return (
        <FlowInspector
          flow={activeFlow}
          lens={flowLens}
          selectedStepIndex={safeStepIndex}
          onOpenStop={selectStopStep}
          onOpenSettings={() => setSettingsOpen(true)}
          askSlot={askSlot}
        />
      );
    }
    if (view === 'stop') {
      return activeFlow && activeStep ? (
        <StopInspector
          flow={activeFlow}
          stepIndex={safeStepIndex}
          step={activeStep}
          paragraph={activeParagraph}
          connections={stopConnections}
          stale={stopStale}
          staleReason={stopStaleReason}
          onSelectStep={selectStopStep}
          onBackFlow={backToFlow}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenBlastRadius={() => openBlastRadius(activeStep.nodeId)}
          testsCount={stopBlastTests}
          askSlot={askSlot}
          lspSlot={lspSlot}
        />
      ) : (
        <FlowInspector
          flow={null}
          lens={flowLens}
          selectedStepIndex={safeStepIndex}
          onOpenStop={selectStopStep}
          onOpenSettings={() => setSettingsOpen(true)}
          askSlot={askSlot}
        />
      );
    }

    if (view === 'changes') {
      return (
        <ChangeInspector
          mode="entry"
          entry={displayChangeEntry}
          file={null}
          parsed={null}
          canOpenFile={false}
          onOpenFiles={openFile}
        />
      );
    }
    if (view === 'change-diff') {
      return (
        <ChangeInspector
          mode="diff"
          entry={displayChangeEntry}
          file={selectedChangeFile}
          parsed={selectedChangeDiff}
          canOpenFile={selectedChangeCanOpen}
          onOpenFiles={openFile}
        />
      );
    }
    if (view === 'history-decision') {
      return selectedDecision && selectedDecisionCheck ? (
        <DecisionInspector decision={selectedDecision} check={selectedDecisionCheck} />
      ) : (
        <aside className="inspector" aria-label="Decision inspector">
          <div className="insp-head">
            <span className="eyebrow">Object · Decision</span>
            <div className="prov-row"><ProvChip type="history" /></div>
          </div>
          <h2 className="insp-title">Decision</h2>
          <div className="insp-path">docs/adr · local record</div>
          <p className="minor-empty">{historyLoading ? 'Reading local decision records…' : 'No decision record selected. Choose an ADR in the Git sidebar.'}</p>
        </aside>
      );
    }
    if (view === 'history' || view === 'history-commit') {
      return (
        <CommitInspector
          commit={selectedCommit}
          detail={commitDetail}
          check={selectedCommitCheck}
          loading={commitLoading || historyLoading}
          error={commitError}
          selectedPath={selectedCommitFilePath}
        />
      );
    }
    if (view === 'blast-radius') {
      return (
        <BlastInspector
          radius={blastRadius}
          leaf={blastLeaf}
          scenarios={blastScenarios}
          mode="radius"
          activeScenario={null}
          onOpenScenario={openBlastScenario}
          onBackRadius={backToBlastRadius}
          onOpenFile={openFile}
        />
      );
    }
    if (view === 'blast-scenario') {
      return (
        <BlastInspector
          radius={blastRadius}
          leaf={blastLeaf}
          scenarios={blastScenarios}
          mode="scenario"
          activeScenario={activeScenario}
          onOpenScenario={openBlastScenario}
          onBackRadius={backToBlastRadius}
          onOpenFile={openFile}
        />
      );
    }
    if (view === 'files') {
      return (
        <FileInspector
          snapshot={snapshot}
          model={territory}
          activePath={files.activePath}
          file={files.file}
          loading={files.loading}
          error={files.error}
          onShowInMap={showAreaForPart}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenFlow={openFlowFromFile}
          askSlot={askSlot}
          lspSlot={lspSlot}
        />
      );
    }
    return null;
  };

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
          />

          <div className="workspace">
            <Rail
              view={view}
              changesCount={snapshot.workingTreeChanges}
              onOverview={gotoOverview}
              onFiles={() => setView('files')}
              onChanges={openChanges}
              onCoverage={openCoverage}
              onSettings={() => setSettingsOpen(true)}
            />

            {sidebarOpen && (
            <aside className={view === 'tour' ? 'sidebar tour-sidebar' : 'sidebar'}>
              {view === 'files' ? (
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
              ) : view === 'syllabus' || view === 'chapter' ? (
                syllabusOverview ? (
                  <SyllabusSidebar
                    overview={syllabusOverview}
                    activeChapterId={view === 'chapter' ? selectedChapter?.chapter.id ?? null : null}
                    mode={programmeMode}
                    onOpenIndex={openSyllabus}
                    onOpenChapter={openChapter}
                  />
                ) : (
                  <div className="sidebar-inner">
                    <div className="side-head"><span className="side-title">Syllabus</span></div>
                    <div className="side-empty">No code map structure is loaded.</div>
                  </div>
                )
              ) : view === 'tour' ? (
                syllabusOverview && selectedChapter ? (
                  <TourGuide
                    item={selectedChapter}
                    stepIndex={tourStep}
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
                ) : null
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
              ) : areasModel ? (
                <AreaGuideSidebar
                  area={selectedArea}
                  model={areasModel}
                  readingRecord={activeReadingRecord}
                  overview={syllabusOverview}
                  mode={programmeMode}
                  repoName={snapshot.repoName}
                  onOpenSystemPath={() => setSelectedAreaId(null)}
                  onSelectArea={selectArea}
                  onOpenChapter={openChapter}
                  onStartTour={(chapterId) => openTour(chapterId)}
                  onReadAgain={readFromProgramme}
                  onReadAgent={readFromProgramme}
                  onAskArea={() => {
                    setRightTab('inspector');
                    setAskFocusSignal((value) => value + 1);
                  }}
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
                  />
                </main>
              </>
            )}

            {view === 'coverage' && (
              <main className="stage" aria-label="Coverage dashboard">
                {syllabusOverview ? (
                  <CoverageDashboard
                    overview={syllabusOverview}
                    areasModel={areasModel}
                    selectedAreaId={selectedAreaId}
                    mode={programmeMode}
                    missingNarration={missingNarration}
                    onSelectArea={selectArea}
                    onOpenChapter={openChapter}
                    onOpenSyllabus={openSyllabus}
                    onReadAgain={readFromProgramme}
                    onReadAgent={readFromProgramme}
                  />
                ) : (
                  <div className="sy-view">
                    <div className="sy-empty">
                      <span className="sy-empty-ico"><Icon name="coverage" size={18} /></span>
                      <h2>No syllabus yet</h2>
                      <p>A readable code map with system areas is needed to prepare the dashboard.</p>
                    </div>
                  </div>
                )}
              </main>
            )}

            {view === 'area' && areaCard && (
              <main className="stage" aria-label={`Area card · ${areaCard.name}`}>
                <AreaDetailView
                  card={areaCard}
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

            {view === 'syllabus' && (
              <main className="stage" aria-label="Syllabus">
                {syllabusOverview ? (
                  <SyllabusView
                    overview={syllabusOverview}
                    mode={programmeMode}
                    missingNarration={missingNarration}
                    onOpenChapter={openChapter}
                    onReadAgain={readFromProgramme}
                    onReadAgent={readFromProgramme}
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

            <div className="right-dock">
              <div className="right-tabs" role="tablist" aria-label="Right dock">
                <button
                  type="button"
                  role="tab"
                  id="right-tab-agent"
                  aria-selected={rightTab === 'agent'}
                  aria-controls="right-panel-agent"
                  className={`right-tab ${rightTab === 'agent' ? 'active' : ''}`}
                  onClick={() => {
                    setRightTab('agent');
                    setAgentOpened(true);
                  }}
                  title={agentReady ? 'OpenCode ACP agent session' : 'OpenCode ACP is off'}
                >
                  <span className={`agent-tab-dot ${agentReady ? 'ready' : 'off'}`} aria-hidden="true" />
                  Agent
                </button>
                <button
                  type="button"
                  role="tab"
                  id="right-tab-inspector"
                  aria-selected={rightTab === 'inspector'}
                  aria-controls="right-panel-inspector"
                  className={`right-tab ${rightTab === 'inspector' ? 'active' : ''}`}
                  onClick={() => setRightTab('inspector')}
                >
                  Inspector
                </button>
              </div>
              <div
                className="right-tab-panel"
                role="tabpanel"
                id="right-panel-inspector"
                aria-labelledby="right-tab-inspector"
                hidden={rightTab !== 'inspector'}
              >
                {rightTab === 'inspector' ? renderInspector() : null}
              </div>
              {agentOpened && (
                <div
                  className="right-tab-panel agent-tab-panel"
                  role="tabpanel"
                  id="right-panel-agent"
                  aria-labelledby="right-tab-agent"
                  hidden={rightTab !== 'agent'}
                >
                  <AgentPanel
                    repoPath={snapshot.repoPath}
                    repoFiles={snapshot.repoFiles}
                    provider={agentProvider}
                    probing={agentProbing}
                    attachment={agentAttachment}
                    model={agentModel}
                    onModelChange={setAgentModel}
                    onProbe={() => void refreshAgentProvider()}
                    onOpenSettings={() => setSettingsOpen(true)}
                    onOpenFile={openFile}
                  />
                </div>
              )}
            </div>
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
            problemsCount={lspProblems.length}
            onTogglePanel={togglePanel}
            onPlanned={planned}
          />

          {settingsOpen && (
            <SettingsModal
              appState={appState}
              snapshot={snapshot}
              refreshing={refreshing}
              onPatch={patchAppState}
              onRefresh={() => void handleRefresh()}
              localAgents={localAgents}
              provider={agentProvider}
              providerProbing={agentProbing}
              agentReady={agentReady}
              onProbe={() => void refreshAgentProvider()}
              onDetectAgents={refreshLocalAgents}
              readingRecord={activeReadingRecord}
              readingStale={readingStale}
              readingPhase={readingPhase}
              readingError={readingError}
              readingDigest={readingDigestState}
              onGenerateReading={() => openReadingFlow('setup')}
              onClose={() => setSettingsOpen(false)}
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
          agentReady={agentReady}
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

      <Toast message={toast} />
    </div>
  );
}
