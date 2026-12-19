import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  detectLocalAgents,
  isTauriRuntime,
  loadAppState,
  openRepo,
  pickFolder,
  readRepoFile,
  refreshCodeMap,
  saveAppState,
} from './api/bridge';
import {
  DEFAULT_APP_STATE,
  normalizeAppState,
  type AppState,
  type RepoFile,
  type RepoSnapshot,
  type ResolvedTheme,
  type WorkbenchView,
} from './types';
import { baseName, codeMapStatusLabel, resolveTheme } from './model/format';
import { deriveTerritory, findPart } from './model/territory';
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
import { Welcome } from './components/Welcome';
import { Syncing } from './components/Syncing';
import { TopBar } from './components/TopBar';
import { Rail } from './components/Rail';
import { FilesSidebar, FlowSidebar, SystemSidebar } from './components/Sidebar';
import { Overview } from './components/Overview';
import { ComponentZoom } from './components/ComponentZoom';
import { FlowInspector, FlowView } from './components/FlowView';
import { StopInspector, StopStage } from './components/StopView';
import { OverviewInspector } from './components/Inspector';
import { FootBar } from './components/FootBar';
import { SettingsModal } from './components/SettingsModal';
import { Palette } from './components/Palette';
import { OpenFolderDialog } from './components/OpenFolderDialog';
import { Toast } from './components/common';
import { Icon } from './components/Icon';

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
    stopStaleReason = `Could not read ${activeStep?.path}: ${stopFileError}`;
  } else if (activeStep && stopFile && !stopHighlight) {
    stopStaleReason = `Span ${stepSpanLabel(activeStep)} falls outside the current ${stopFile.lineCount} lines.`;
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
      setView('overview');
      setFiles(EMPTY_FILES);
      setFlowLens('map');
      setActiveFlowId(null);
      setUserFlowStartId(null);
      setSelectedStepIndex(0);
      setStopLoad(EMPTY_STOP);
      setStopReloadTick(0);
      setPhase('workbench');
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
          : `Code map refreshed · ${codeMapStatusLabel(next.codeMap.status)}`,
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

  const showCoveragePlanned = () => planned('Coverage & syllabus', 'V2.2');
  const showChangesPlanned = () => planned('Change entry', 'V2.2');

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
          planned('Coverage & syllabus', 'V2.2');
        }
        return;
      }
      if (phase !== 'workbench' || view !== 'stop' || !activeFlow || !snapshot) return;
      if (paletteOpen || settingsOpen || openFolderPromptOpen) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (isTypingTarget(target) || target?.closest?.('.monaco-editor')) return;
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
  }, [phase, paletteOpen, settingsOpen, openFolderPromptOpen, view, activeFlow, proposals, safeStepIndex]);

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
            onCoverage={showCoveragePlanned}
            onSettings={() => setSettingsOpen(true)}
            onToggleTheme={toggleTheme}
          />

          <div className="workspace">
            <Rail
              view={view}
              changesCount={snapshot.workingTreeChanges}
              onOverview={gotoOverview}
              onFiles={() => setView('files')}
              onPalette={() => setPaletteOpen(true)}
              onChanges={showChangesPlanned}
              onCoverage={showCoveragePlanned}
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
                  />
                </main>
                <OverviewInspector
                  model={territory}
                  part={selectedPart}
                  onOpenFile={openFile}
                  onSelectPart={openComponent}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onOpenFlow={showOverviewOpenFlow && selectedPart ? () => openFlowFromPart(selectedPart.id) : null}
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
                />
              </>
            )}

            {view === 'stop' && (
              <>
                <main className="stage" aria-label={activeStep ? `Stop ${activeStep.order} Proof` : 'Stop Proof'}>
                  {activeFlow && activeStep ? (
                    <StopStage
                      flow={activeFlow}
                      stepIndex={safeStepIndex}
                      step={activeStep}
                      snapshot={snapshot}
                      file={stopFile}
                      loading={stopFileLoading}
                      error={stopFileError}
                      theme={resolvedTheme}
                      highlight={stopHighlight}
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
                    onPlanned={planned}
                  />
                ) : (
                  <FlowInspector
                    flow={null}
                    lens={flowLens}
                    selectedStepIndex={safeStepIndex}
                    onOpenStop={selectStopStep}
                    onOpenSettings={() => setSettingsOpen(true)}
                  />
                )}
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

          <FootBar snapshot={snapshot} refreshing={refreshing} onPlanned={planned} />

          {settingsOpen && (
            <SettingsModal
              appState={appState}
              snapshot={snapshot}
              refreshing={refreshing}
              onPatch={patchAppState}
              onRefresh={() => void handleRefresh()}
              onDetectAgents={detectLocalAgents}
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
