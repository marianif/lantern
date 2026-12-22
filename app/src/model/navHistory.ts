import type { WorkbenchView } from '../types';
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
  label: string;
}

export type NavLocationFields = Omit<NavLocation, 'label'>;

/**
 * Identity of a location for history purposes. Sub-state such as the selected
 * step, lens or tour position stays inside the snapshot and does not push a new
 * history entry; changing view or its subject does.
 */
export function navKey(location: NavLocationFields | NavLocation): string {
  switch (location.view) {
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
    default:
      return location.view;
  }
}

/** Push the previous location when the new one is a different place; keeps the stack bounded. */
export function pushNavLocation(stack: NavLocation[], previous: NavLocation, nextKey: string): NavLocation[] {
  if (navKey(previous) === nextKey) return stack;
  const next = [...stack, previous];
  return next.length > MAX_NAV_HISTORY ? next.slice(next.length - MAX_NAV_HISTORY) : next;
}