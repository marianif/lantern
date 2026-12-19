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
} from './types';
import { baseName, codeMapStatusLabel, resolveTheme } from './model/format';
import { deriveTerritory, findPart } from './model/territory';
import { choosePartAfterSnapshot, upsertRecent } from './model/state';
import { PALETTE_ENTRIES, plannedMessage, type PaletteItem } from './model/palette';
import { Welcome } from './components/Welcome';
import { Syncing } from './components/Syncing';
import { TopBar } from './components/TopBar';
import { Rail } from './components/Rail';
import { SystemSidebar, FilesSidebar } from './components/Sidebar';
import { Overview } from './components/Overview';
import { OverviewInspector } from './components/Inspector';
import { FootBar } from './components/FootBar';
import { SettingsModal } from './components/SettingsModal';
import { Palette } from './components/Palette';
import { OpenFolderDialog } from './components/OpenFolderDialog';
import { Toast } from './components/common';
import { errorMessage } from './model/state';

const FilesView = lazy(() => import('./components/FilesView').then((module) => ({ default: module.FilesView })));

type Phase = 'welcome' | 'syncing' | 'workbench';
type View = 'overview' | 'files';

interface FilesSession {
  tabs: string[];
  activePath: string | null;
  file: RepoFile | null;
  loading: boolean;
  error: string | null;
}

const EMPTY_FILES: FilesSession = { tabs: [], activePath: null, file: null, loading: false, error: null };

export default function App() {
  const [appState, setAppState] = useState<AppState>(DEFAULT_APP_STATE);
  const [stateLoaded, setStateLoaded] = useState(false);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('dark');

  const [phase, setPhase] = useState<Phase>('welcome');
  const [syncingName, setSyncingName] = useState('');
  const [snapshot, setSnapshot] = useState<RepoSnapshot | null>(null);
  const [view, setView] = useState<View>('overview');
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [files, setFiles] = useState<FilesSession>(EMPTY_FILES);
  const [fileReloadTick, setFileReloadTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [openFolderPromptOpen, setOpenFolderPromptOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (message: string) => setToast(message);
  const planned = (label: string, version: string) => setToast(plannedMessage(label, version));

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
    setPaletteOpen(false);
    setSettingsOpen(false);
    setView('overview');
    if (snapshot && !selectedPartId) setSelectedPartId(choosePartAfterSnapshot(snapshot, null));
  };

  const selectPart = (partId: string) => {
    setSelectedPartId(partId);
    setView('overview');
  };

  const openFile = (filePath: string) => {
    setPaletteOpen(false);
    setSettingsOpen(false);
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

  // Load the active file from the local bridge.
  useEffect(() => {
    const activePath = files.activePath;
    if (!activePath || !snapshot) return;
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
  }, [files.activePath, fileReloadTick, snapshot?.repoPath]);

  const showInMap = (partId: string) => {
    setSelectedPartId(partId);
    setView('overview');
  };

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
          setPaletteOpen(false);
          setSettingsOpen(false);
        } else if (event.key === '2') {
          event.preventDefault();
          planned('Flow', 'V2.1');
        } else if (event.key === '3') {
          event.preventDefault();
          planned('Coverage & syllabus', 'V2.2');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, paletteOpen, settingsOpen, openFolderPromptOpen]);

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
            refreshing={refreshing}
            resolvedTheme={resolvedTheme}
            onOverview={gotoOverview}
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
              ) : territory ? (
                <SystemSidebar
                  model={territory}
                  repoName={snapshot.repoName}
                  status={snapshot.codeMap.status}
                  selectedPartId={selectedPartId}
                  showSupport={appState.showSupportFolders}
                  onSelectPart={selectPart}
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

            {view === 'overview' ? (
              <>
                <main className="stage" aria-label="Territory overview">
                  <Overview
                    snapshot={snapshot}
                    model={territory}
                    selectedPartId={selectedPartId}
                    showSupport={appState.showSupportFolders}
                    refreshing={refreshing}
                    onSelectPart={selectPart}
                    onOpenFiles={(filePath) => {
                      if (filePath) {
                        openFile(filePath);
                      } else {
                        setPaletteOpen(false);
                        setSettingsOpen(false);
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
                  onSelectPart={selectPart}
                  onOpenSettings={() => setSettingsOpen(true)}
                />
              </>
            ) : (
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
