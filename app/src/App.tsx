import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  detectLocalAgents,
  guideAsk,
  isTauriRuntime,
  loadAppState,
  lspDefinition,
  lspDiagnostics,
  lspHover,
  lspOpenFile,
  openRepo,
  pickFolder,
  readChangeSet,
  readCommitDetail,
  readHistory,
  readRepoFile,
  refreshCodeMap,
  saveAppState,
} from './api/bridge';
import {
  DEFAULT_APP_STATE,
  normalizeAppState,
  type AppState,
  type ChangeSet,
  type CommitDetail,
  type HistoryData,
  type RepoFile,
  type RepoSnapshot,
  type ResolvedTheme,
  type WorkbenchView,
} from './types';
import { baseName, codeMapStatusLabel, languageLabel, resolveTheme } from './model/format';
import { deriveTerritory, findFileInTerritory, findPart } from './model/territory';
import { choosePartAfterSnapshot, errorMessage, isTypingTarget, upsertRecent } from './model/state';
import { PALETTE_ENTRIES, plannedMessage, type PaletteItem } from './model/palette';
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
import { deriveComponentBoundary, deriveNodeConnections } from './model/component';
import {
  buildSyllabus,
  chapterForId,
  deriveCoverage,
  markChapterCovered,
  markConceptCovered,
  type SyllabusConcept,
} from './model/coverage';
import { deriveChangeEntry, parseUnifiedDiff } from './model/changes';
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
  buildComponentGuideScope,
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
import { FilesSidebar, FlowSidebar, SystemSidebar } from './components/Sidebar';
import { Overview } from './components/Overview';
import { ComponentZoom } from './components/ComponentZoom';
import { FlowInspector, FlowView } from './components/FlowView';
import { StopInspector, StopStage } from './components/StopView';
import { AskBox, OverviewInspector } from './components/Inspector';
import { ChangeDiffView, ChangeEntryView, ChangeInspector, ChangesSidebar } from './components/ChangesViews';
import {
  ChapterInspector,
  ChapterView,
  CoverageInspector,
  SyllabusInspector,
  SyllabusSidebar,
  SyllabusView,
} from './components/CoverageViews';
import {
  CommitInspector,
  CommitView,
  DecisionInspector,
  DecisionView,
  HistoryInspector,
  HistorySidebar,
  HistoryView,
  PartHistorySection,
} from './components/HistoryViews';
import { BlastInspector, BlastRadiusView, BlastScenarioView, BlastSidebar } from './components/BlastViews';
import { LspSection } from './components/LspSection';
import { FootBar } from './components/FootBar';
import { BottomPanel, type BottomPanelKind } from './components/BottomPanel';
import { SettingsModal } from './components/SettingsModal';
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
  const [changeSet, setChangeSet] = useState<ChangeSet | null>(null);
  const [changeLoading, setChangeLoading] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);
  const [selectedChangePath, setSelectedChangePath] = useState<string | null>(null);
  const changeSeqRef = useRef(0);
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
  const [blastAnchorId, setBlastAnchorId] = useState<string | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<BlastScenario['id']>('return_shape');

  const [localAgents, setLocalAgents] = useState<string[] | null>(null);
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

  // Detect local CLI agents for the optional guide (names only; no agent is launched here).
  useEffect(() => {
    void refreshLocalAgents();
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
  const selectedPart = findPart(territory, selectedPartId);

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

  const syllabus = useMemo(
    () =>
      territory && snapshot?.graph
        ? buildSyllabus(territory, snapshot.graph, snapshot.repoPath, snapshot.codeMap.graphStamp ?? '', proposals)
        : null,
    [territory, snapshot?.graph, snapshot?.repoPath, snapshot?.codeMap.graphStamp, proposals],
  );
  const coverageOverview = useMemo(
    () => deriveCoverage(syllabus, appState.coverage),
    [syllabus, appState.coverage],
  );
  const selectedChapter = useMemo(() => {
    const item = chapterForId(coverageOverview, activeChapterId);
    return item ?? coverageOverview.nextChapter ?? coverageOverview.chapters[0] ?? null;
  }, [coverageOverview, activeChapterId]);

  const changeEntry = useMemo(
    () => deriveChangeEntry(changeSet, snapshot?.graph ?? null),
    [changeSet, snapshot?.graph],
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
  const selectedCommitCheck = useMemo(
    () =>
      selectedCommit
        ? currentCheckForCommit({ files: selectedCommit.files }, snapshot?.graph ?? null, snapshot?.repoFiles ?? [])
        : null,
    [selectedCommit, snapshot?.graph, snapshot?.repoFiles],
  );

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

  const componentBoundary = useMemo(
    () =>
      view === 'component' && snapshot?.graph && selectedPartId
        ? deriveComponentBoundary(snapshot.graph, selectedPartId)
        : null,
    [view, snapshot, selectedPartId],
  );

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

  /* ---------- optional scoped guide scope ---------- */

  const guideReady = localAgents?.includes('codex') === true;

  const guideScope = useMemo<GuideScope | null>(() => {
    if (!snapshot || !territory) return null;
    if ((view === 'overview' || view === 'component') && selectedPart) {
      const boundary =
        componentBoundary ?? (snapshot.graph ? deriveComponentBoundary(snapshot.graph, selectedPart.id) : null);
      const entries = territory.entryPoints.filter((entry) => entry.partId === selectedPart.id);
      return buildComponentGuideScope(selectedPart, boundary, entries);
    }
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
    selectedPart,
    componentBoundary,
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
  const canAsk = guideReady && Boolean(guideScope && guideScope.anchors.length > 0);

  const submitAsk = (question: string) => {
    if (!snapshot || !guideScope || !canAsk) return;
    const trimmed = question.trim();
    if (!trimmed) return;
    const scope = guideScope;
    const seq = askSeqRef.current + 1;
    askSeqRef.current = seq;
    setAskState({ scopeKey: scope.key, state: { status: 'loading', question: trimmed } });
    const prompt = buildGuidePrompt(scope, trimmed);
    void guideAsk(snapshot.repoPath, prompt)
      .then((raw) => {
        if (askSeqRef.current !== seq) return;
        const next = toGuideAskState(raw, scope, trimmed);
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

  const askHint = !guideReady
    ? 'Local guide is off · no supported Codex CLI found. Deterministic graph facts and Flow/Proof stay available.'
    : !guideScope || guideScope.anchors.length === 0
      ? 'No resolvable code anchors are available for this object, so scoped Ask is disabled.'
      : 'Local guide · Codex CLI read-only sandbox · answers are validated against allowed anchors or dropped.';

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

  const loadCommitDetail = async (repoPath: string, hash: string) => {
    const seq = commitSeqRef.current + 1;
    commitSeqRef.current = seq;
    setCommitLoading(true);
    setCommitError(null);
    setCommitDetail(null);
    try {
      const detail = await readCommitDetail(repoPath, hash);
      if (commitSeqRef.current !== seq) return;
      setCommitDetail(detail);
    } catch (error) {
      if (commitSeqRef.current !== seq) return;
      setCommitError(errorMessage(error));
    } finally {
      if (commitSeqRef.current === seq) setCommitLoading(false);
    }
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
      setChangeSet(null);
      setChangeError(null);
      setSelectedChangePath(null);
      setHistory(null);
      setHistoryError(null);
      setSelectedDecisionId(null);
      setSelectedCommitHash(null);
      setCommitDetail(null);
      setCommitError(null);
      commitSeqRef.current += 1;
      setBlastAnchorId(null);
      setActiveScenarioId('return_shape');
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

  const openComponent = (partId: string) => {
    setSelectedPartId(partId);
    setView('component');
    closeOverlays();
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

  const openFlowFromPart = (partId: string) => {
    const target = proposals.find((flow) => flow.steps[0].partId === partId) ?? proposals[0] ?? null;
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

  const showInMap = (partId: string) => openComponent(partId);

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
    closeOverlays();
  };

  const markConcept = (chapterId: string, concept: SyllabusConcept) => {
    if (!syllabus) return;
    const item = chapterForId(coverageOverview, chapterId);
    const chapter = item?.chapter ?? syllabus.chapters.find((candidate) => candidate.id === chapterId);
    if (!chapter) return;
    const now = Date.now();
    setAppState((prev) => ({
      ...prev,
      coverage: markConceptCovered(prev.coverage, syllabus.repoPath, chapter, concept, now),
    }));
    showToast('Marked covered · ' + concept.title + ' (anchor hashes saved locally)');
  };

  const markChapter = (chapterId: string) => {
    if (!syllabus) return;
    const item = chapterForId(coverageOverview, chapterId);
    if (!item) return;
    const now = Date.now();
    setAppState((prev) => ({
      ...prev,
      coverage: markChapterCovered(prev.coverage, syllabus.repoPath, item, now),
    }));
    showToast(item.status === 'stale' ? 'Chapter refreshed · stale anchors re-recorded' : 'Chapter marked covered · progress saved locally');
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

  const goHistory = () => {
    setView('history');
    closeOverlays();
  };

  const openHistory = () => {
    if (!snapshot) return;
    goHistory();
    void loadHistory(snapshot.repoPath);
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

  const showOverviewOpenFlow = Boolean(selectedPart && proposals.length > 0);

  const partHistorySlot = selectedPart ? (
    <PartHistorySection
      part={selectedPart}
      decisions={history?.decisions ?? null}
      commits={history?.commits ?? null}
      loading={historyLoading}
      error={historyError}
      onOpenHistory={openHistory}
      onOpenDecision={openDecision}
    />
  ) : null;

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
            selectedPartId={selectedPartId}
            activeFilePath={files.activePath}
            activeFlow={activeFlow}
            selectedStepIndex={safeStepIndex}
            refreshing={refreshing}
            resolvedTheme={resolvedTheme}
            onOverview={gotoOverview}
            onOpenComponent={openComponent}
            onOpenFlow={backToFlow}
            onPalette={() => {
              setSettingsOpen(false);
              setPaletteOpen(true);
            }}
            onCoverage={openCoverage}
            onSettings={() => setSettingsOpen(true)}
            onToggleTheme={toggleTheme}
            onOpenSyllabus={openSyllabus}
            onOpenChanges={goChanges}
            onOpenHistory={goHistory}
            onOpenBlastRadius={backToBlastRadius}
            chapterLabel={selectedChapter ? String(selectedChapter.chapter.order).padStart(2, '0') + ' · ' + selectedChapter.chapter.title : null}
            changePath={selectedChangeFile?.path ?? null}
            decisionLabel={selectedDecision?.title ?? null}
            commitLabel={selectedCommit?.shortHash ?? selectedCommitHash}
            scenarioLabel={activeScenario?.title ?? null}
            blastAnchorName={blastRadius?.anchor.name ?? null}
          />

          <div className="workspace">
            <Rail
              view={view}
              changesCount={snapshot.workingTreeChanges}
              onOverview={gotoOverview}
              onFiles={() => setView('files')}
              onPalette={() => setPaletteOpen(true)}
              onChanges={openChanges}
              onCoverage={openCoverage}
              onSettings={() => setSettingsOpen(true)}
            />

            <aside className="sidebar">
              {view === 'files' ? (
                <FilesSidebar
                  repoFiles={snapshot.repoFiles}
                  activePath={files.activePath}
                  showSupport={appState.showSupportFolders}
                  onOpenFile={openFile}
                />
              ) : view === 'changes' || view === 'change-diff' ? (
                <ChangesSidebar
                  entry={changeEntry}
                  loading={changeLoading}
                  error={changeError}
                  selectedPath={selectedChangePath}
                  inDiff={view === 'change-diff'}
                  onOpenEntry={goChanges}
                  onOpenDiff={openChangeDiff}
                />
              ) : view === 'syllabus' || view === 'chapter' ? (
                <SyllabusSidebar
                  overview={coverageOverview}
                  activeChapterId={selectedChapter?.chapter.id ?? null}
                  onOpenSyllabus={openSyllabus}
                  onOpenChapter={openChapter}
                />
              ) : view === 'history' || view === 'history-decision' || view === 'history-commit' ? (
                <HistorySidebar
                  history={history}
                  loading={historyLoading}
                  error={historyError}
                  activeDecisionId={view === 'history-decision' ? selectedDecision?.id ?? null : null}
                  activeCommitHash={view === 'history-commit' ? selectedCommit?.hash ?? selectedCommitHash : null}
                  onOpenHistory={goHistory}
                  onOpenDecision={openDecision}
                  onOpenCommit={openCommit}
                />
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
              ) : territory ? (
                <SystemSidebar
                  model={territory}
                  repoName={snapshot.repoName}
                  status={snapshot.codeMap.status}
                  selectedPartId={selectedPartId}
                  showSupport={appState.showSupportFolders}
                  partCoverage={coverageOverview.byPartId}
                  onSelectPart={openComponent}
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

            {view === 'overview' && (
              <>
                <main className="stage" aria-label="Territory overview">
                  <Overview
                    snapshot={snapshot}
                    model={territory}
                    selectedPartId={selectedPartId}
                    showSupport={appState.showSupportFolders}
                    refreshing={refreshing}
                    onSelectPart={openComponent}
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
                <OverviewInspector
                  model={territory}
                  part={selectedPart}
                  onOpenFile={openFile}
                  onSelectPart={openComponent}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onOpenFlow={showOverviewOpenFlow && selectedPart ? () => openFlowFromPart(selectedPart.id) : null}
                  askSlot={askSlot}
                  historySlot={partHistorySlot}
                />
              </>
            )}

            {view === 'coverage' && (
              <>
                <main className="stage" aria-label="Territory overview with coverage overlay">
                  <Overview
                    snapshot={snapshot}
                    model={territory}
                    selectedPartId={selectedPartId}
                    showSupport={appState.showSupportFolders}
                    refreshing={refreshing}
                    onSelectPart={openComponent}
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
                    coverage={coverageOverview}
                    changeSummary={changeSummary}
                    onOpenChapter={openChapter}
                    onOpenSyllabus={openSyllabus}
                    onOpenChanges={openChanges}
                  />
                </main>
                <CoverageInspector
                  syllabus={syllabus}
                  overview={coverageOverview}
                  onOpenSyllabus={openSyllabus}
                  onOpenChapter={openChapter}
                />
              </>
            )}

            {view === 'component' && (
              <>
                <main className="stage" aria-label={selectedPartId ? `Component ${selectedPartId}` : 'Component'}>
                  {territory && selectedPart && componentBoundary ? (
                    <ComponentZoom
                      snapshot={snapshot}
                      model={territory}
                      part={selectedPart}
                      boundary={componentBoundary}
                      onSelectPart={openComponent}
                      onTraceFlow={traceFlowFromNode}
                      onOpenFiles={openFile}
                      onOverview={gotoOverview}
                    />
                  ) : (
                    <div className="stage-scroll">
                      <div className="panel empty-card">
                        <div className="empty-icon">
                          <Icon name="map" size={22} />
                        </div>
                        <h2>Component unavailable</h2>
                        <p>This part has no readable structure in the current code map. Return to the territory or refresh the code map.</p>
                        <div className="empty-actions">
                          <button type="button" className="btn primary" onClick={gotoOverview}>
                            Back to territory
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </main>
                <OverviewInspector
                  model={territory}
                  part={selectedPart}
                  onOpenFile={openFile}
                  onSelectPart={openComponent}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onOpenFlow={selectedPart && proposals.length > 0 ? () => openFlowFromPart(selectedPart.id) : null}
                  askSlot={askSlot}
                  historySlot={partHistorySlot}
                />
              </>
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
                    onOpenComponent={openComponent}
                    onOpenOverview={gotoOverview}
                  />
                </main>
                <FlowInspector
                  flow={activeFlow}
                  lens={flowLens}
                  selectedStepIndex={safeStepIndex}
                  onOpenStop={selectStopStep}
                  onOpenSettings={() => setSettingsOpen(true)}
                  askSlot={askSlot}
                />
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
                {activeFlow && activeStep ? (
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
                )}
              </>
            )}

            {view === 'syllabus' && (
              <>
                <main className="stage" aria-label="Territory syllabus">
                  <SyllabusView overview={coverageOverview} onOpenChapter={openChapter} />
                </main>
                <SyllabusInspector
                  syllabus={syllabus}
                  overview={coverageOverview}
                  onOpenChapter={openChapter}
                />
              </>
            )}

            {view === 'chapter' && (
              <>
                <main className="stage" aria-label="Syllabus chapter">
                  {selectedChapter ? (
                    <ChapterView
                      item={selectedChapter}
                      overview={coverageOverview}
                      onOpenSyllabus={openSyllabus}
                      onOpenChapter={openChapter}
                      onOpenAnchor={openFile}
                      onMarkConcept={(concept) => markConcept(selectedChapter.chapter.id, concept)}
                      onMarkChapter={() => markChapter(selectedChapter.chapter.id)}
                    />
                  ) : (
                    <div className="stage-scroll">
                      <div className="panel empty-card">
                        <div className="empty-icon"><Icon name="book" size={22} /></div>
                        <h2>No chapter selected</h2>
                        <p>The territory syllabus needs a readable code map with parts. Refresh the code map or open another repository.</p>
                        <div className="empty-actions">
                          <button type="button" className="btn primary" onClick={openSyllabus}>Open territory syllabus</button>
                          <button type="button" className="btn secondary" onClick={gotoOverview}>Back to Overview</button>
                        </div>
                      </div>
                    </div>
                  )}
                </main>
                <ChapterInspector
                  item={selectedChapter}
                  overview={coverageOverview}
                  onMarkChapter={() => {
                    if (selectedChapter) markChapter(selectedChapter.chapter.id);
                  }}
                  onOpenChapter={openChapter}
                  onOpenSyllabus={openSyllabus}
                />
              </>
            )}

            {view === 'changes' && (
              <>
                <main className="stage" aria-label="Change entry">
                  <ChangeEntryView
                    entry={changeEntry}
                    changeSet={changeSet}
                    loading={changeLoading}
                    error={changeError}
                    onOpenDiff={openChangeDiff}
                    onRetry={() => void loadChanges(snapshot.repoPath)}
                  />
                </main>
                <ChangeInspector
                  mode="entry"
                  entry={changeEntry}
                  file={null}
                  parsed={null}
                  canOpenFile={false}
                  onOpenFiles={openFile}
                />
              </>
            )}

            {view === 'change-diff' && (
              <>
                <main className="stage" aria-label="Diff proof">
                  <ChangeDiffView
                    file={selectedChangeFile}
                    entry={changeEntry}
                    parsed={selectedChangeDiff}
                    canOpenFile={selectedChangeCanOpen}
                    onBack={goChanges}
                    onOpenFiles={openFile}
                  />
                </main>
                <ChangeInspector
                  mode="diff"
                  entry={changeEntry}
                  file={selectedChangeFile}
                  parsed={selectedChangeDiff}
                  canOpenFile={selectedChangeCanOpen}
                  onOpenFiles={openFile}
                />
              </>
            )}

            {view === 'history' && (
              <>
                <main className="stage" aria-label="History and why">
                  <HistoryView
                    history={history}
                    loading={historyLoading}
                    error={historyError}
                    graph={snapshot.graph}
                    repoFiles={snapshot.repoFiles}
                    onOpenDecision={openDecision}
                    onOpenCommit={openCommit}
                    onRetry={() => void loadHistory(snapshot.repoPath)}
                  />
                </main>
                <HistoryInspector
                  history={history}
                  loading={historyLoading}
                  error={historyError}
                  graph={snapshot.graph}
                  repoFiles={snapshot.repoFiles}
                  onOpenDecision={openDecision}
                  onOpenCommit={openCommit}
                  onOpenHistory={goHistory}
                />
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
                      onOpenHistory={goHistory}
                      onOpenCommit={openCommit}
                    />
                  ) : (
                    <div className="stage-scroll">
                      <div className="panel empty-card">
                        <div className="empty-icon"><Icon name="book" size={22} /></div>
                        <h2>Decision not available</h2>
                        <p>This decision record is not loaded. Return to History &amp; why and choose a recorded ADR.</p>
                        <div className="empty-actions">
                          <button type="button" className="btn primary" onClick={goHistory}>Back to history &amp; why</button>
                        </div>
                      </div>
                    </div>
                  )}
                </main>
                {selectedDecision && selectedDecisionCheck ? (
                  <DecisionInspector
                    decision={selectedDecision}
                    check={selectedDecisionCheck}
                    onOpenHistory={goHistory}
                  />
                ) : (
                  <HistoryInspector
                    history={history}
                    loading={historyLoading}
                    error={historyError}
                    graph={snapshot.graph}
                    repoFiles={snapshot.repoFiles}
                    onOpenDecision={openDecision}
                    onOpenCommit={openCommit}
                    onOpenHistory={goHistory}
                  />
                )}
              </>
            )}

            {view === 'history-commit' && (
              <>
                <main className="stage" aria-label="Commit evidence">
                  <CommitView
                    commit={selectedCommit}
                    detail={commitDetail}
                    loading={commitLoading}
                    error={commitError}
                    check={selectedCommitCheck}
                    onOpenHistory={goHistory}
                    onOpenFiles={openFile}
                    onRetry={() => {
                      if (selectedCommit) void loadCommitDetail(snapshot.repoPath, selectedCommit.hash);
                    }}
                  />
                </main>
                {selectedCommit ? (
                  <CommitInspector
                    commit={selectedCommit}
                    check={selectedCommitCheck}
                    loading={commitLoading}
                    error={commitError}
                    onOpenHistory={goHistory}
                  />
                ) : (
                  <HistoryInspector
                    history={history}
                    loading={historyLoading}
                    error={historyError}
                    graph={snapshot.graph}
                    repoFiles={snapshot.repoFiles}
                    onOpenDecision={openDecision}
                    onOpenCommit={openCommit}
                    onOpenHistory={goHistory}
                  />
                )}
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
                  model={territory}
                  tabs={files.tabs}
                  activePath={files.activePath}
                  file={files.file}
                  loading={files.loading}
                  error={files.error}
                  theme={resolvedTheme}
                  cursor={cursor}
                  onCursor={setCursor}
                  markers={lspMarkers}
                  askSlot={askSlot}
                  lspSlot={lspSlot}
                  onOpenFile={openFile}
                  onCloseTab={closeTab}
                  onShowInMap={showInMap}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onOpenFlowFromFile={openFlowFromFile}
                  onPlanned={planned}
                />
              </Suspense>
            )}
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
            guideReady={guideReady}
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
              guideReady={guideReady}
              onDetectAgents={refreshLocalAgents}
              onClose={() => setSettingsOpen(false)}
            />
          )}

          {paletteOpen && <Palette items={paletteItems} onClose={() => setPaletteOpen(false)} />}
        </div>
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
