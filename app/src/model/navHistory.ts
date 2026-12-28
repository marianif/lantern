import type { SettingsSectionId, WorkbenchView } from '../types';
import type { PluginTab } from './plugins';
import type { BlastScenario } from './blast';
import type { FlowLens } from './flow';
import type { TourLens } from './syllabus';

export const MAX_NAV_HISTORY = 40;

/** Everything needed to put the workbench back exactly where it was. */
export interface NavLocation {
  view: WorkbenchView;
  selectedAreaId: string | null;
  selectedPartId: string | null;
  activeFlowId: string | null;
  userFlowStartId: string | null;
  selectedStepIndex: number;
  flowLens: FlowLens;
  activeChapterId: string | null;
  tourStep: number;
  tourLens: TourLens;
  tourRef: number;
  tourDeep: boolean;
  activeFilePath: string | null;
  selectedChangePath: string | null;
  selectedDecisionId: string | null;
  selectedCommitHash: string | null;
  selectedCommitFilePath: string | null;
  blastAnchorId: string | null;
  activeScenarioId: BlastScenario['id'];
  pluginTab: PluginTab;
  pluginDetail: string | null;
  activePluginId: string | null;
  settingsSection: SettingsSectionId;
  label: string;
}

export type NavLocationFields = Omit<NavLocation, 'label'>;

/**
 * Identity of a location for history purposes. Sub-state such as the selected
 * step, lens or tour position stays inside the snapshot and does not push a new
 * history entry; changing view or its subject does.
 */
/**
 * Coverage was absorbed into Syllabus (Itinerario): the legacy Coverage view is an
 * alias of the Syllabus index, so it never becomes a separate place in history.
 */
export function canonicalView(view: WorkbenchView): WorkbenchView {
  return view === 'coverage' ? 'syllabus' : view;
}

export function navKey(location: NavLocationFields | NavLocation): string {
  switch (canonicalView(location.view)) {
    case 'area':
      return ['area', location.selectedAreaId ?? ''].join('|');
    case 'flow':
    case 'stop':
      return [location.view, location.activeFlowId ?? ''].join('|');
    case 'chapter':
    case 'tour':
      return [location.view, location.activeChapterId ?? ''].join('|');
    case 'files':
      return ['files', location.activeFilePath ?? ''].join('|');
    case 'change-diff':
      return ['change-diff', location.selectedChangePath ?? ''].join('|');
    case 'history-decision':
      return ['history-decision', location.selectedDecisionId ?? ''].join('|');
    case 'history-commit':
      return ['history-commit', location.selectedCommitHash ?? ''].join('|');
    case 'blast-radius':
      return ['blast-radius', location.blastAnchorId ?? ''].join('|');
    case 'blast-scenario':
      return ['blast-scenario', location.blastAnchorId ?? '', location.activeScenarioId].join('|');
    case 'plugins':
      return ['plugins', location.pluginTab, location.pluginDetail ?? ''].join('|');
    case 'plugin':
      return ['plugin', location.activePluginId ?? ''].join('|');
    case 'settings':
      return 'settings';
    default:
      return canonicalView(location.view);
  }
}

/** A rail entry owns its own navigation history. */
export type NavSection = 'system' | 'files' | 'git' | 'coverage' | 'plugins' | 'settings' | `plugin:${string}`;

export type NavStacks = Record<string, NavLocation[]>;

export function navSection(location: Pick<NavLocationFields, 'view' | 'activePluginId'>): NavSection {
  switch (canonicalView(location.view)) {
    case 'overview':
    case 'area':
    case 'flow':
    case 'stop':
    case 'blast-radius':
    case 'blast-scenario':
      return 'system';
    case 'files':
      return 'files';
    case 'changes':
    case 'change-diff':
    case 'history':
    case 'history-decision':
    case 'history-commit':
      return 'git';
    case 'coverage':
    case 'syllabus':
    case 'chapter':
    case 'tour':
      return 'coverage';
    case 'plugins':
      return 'plugins';
    case 'plugin':
      return ('plugin:' + (location.activePluginId ?? '')) as NavSection;
    case 'settings':
      return 'settings';
    default:
      return 'system';
  }
}

export function topSectionNav(stacks: NavStacks, section: NavSection): NavLocation | null {
  const stack = stacks[section] ?? [];
  return stack.length > 0 ? stack[stack.length - 1] : null;
}

/** Push the previous location into its own section only; moving between rail items never crosses history. */
export function pushSectionNav(stacks: NavStacks, previous: NavLocation, next: NavLocationFields): NavStacks {
  const section = navSection(previous);
  if (navSection(next) !== section) return stacks;
  const current = stacks[section] ?? [];
  const nextStack = pushNavLocation(current, previous, navKey(next));
  if (nextStack === current) return stacks;
  return { ...stacks, [section]: nextStack };
}

export interface SectionTrailStep {
  view: WorkbenchView;
  activeChapterId?: string | null;
}

/**
 * Roots inside the destination section when a link jumps there from another rail item.
 * Coverage & syllabus is rooted at Syllabus (Itinerario); a chapter sits directly on it
 * and a tour on its chapter. The legacy coverage view redirects to the Syllabus root.
 */
export function sectionRootSteps(
  target: Pick<NavLocationFields, 'view' | 'activeFilePath' | 'activeChapterId' | 'pluginTab' | 'pluginDetail'>,
): SectionTrailStep[] {
  const view = canonicalView(target.view);
  const section = navSection({ view, activePluginId: null });
  if (section === 'system') return view === 'overview' ? [] : [{ view: 'overview' }];
  if (section === 'files') return target.activeFilePath ? [{ view: 'files' }] : [];
  if (section === 'git') return view === 'changes' ? [] : [{ view: 'changes' }];
  if (section === 'coverage') {
    if (view === 'syllabus') return [];
    if (view === 'chapter') return [{ view: 'syllabus' }];
    if (view === 'tour') {
      return [
        { view: 'syllabus' },
        { view: 'chapter', activeChapterId: target.activeChapterId ?? null },
      ];
    }
    return [];
  }
  if (section === 'plugins') {
    return target.pluginDetail || target.pluginTab !== 'discover' ? [{ view: 'plugins' }] : [];
  }
  return [];
}

/** Entering a section from another rail item starts from its section roots, never from the origin section. */
export function seedSectionNav(stacks: NavStacks, section: NavSection, trail: NavLocation[]): NavStacks {
  if (trail.length === 0 || (stacks[section] ?? []).length > 0) return stacks;
  return { ...stacks, [section]: trail };
}
/** Push the previous location when the new one is a different place; keeps the stack bounded. */
export function pushNavLocation(stack: NavLocation[], previous: NavLocation, nextKey: string): NavLocation[] {
  if (navKey(previous) === nextKey) return stack;
  const next = [...stack, previous];
  return next.length > MAX_NAV_HISTORY ? next.slice(next.length - MAX_NAV_HISTORY) : next;
}