import { describe, expect, it } from 'vitest';
import { MAX_NAV_HISTORY, navKey, pushNavLocation, type NavLocation } from './navHistory';

function make(partial: Partial<NavLocation> = {}): NavLocation {
  return {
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
    label: 'Overview',
    ...partial,
  };
}

describe('navigation history', () => {
  it('keys by view and subject, ignoring step, lens, tour position and label', () => {
    const flow = make({ view: 'flow', activeFlowId: 'flow:a', label: 'Flow' });
    expect(navKey(flow)).toBe('flow|flow:a');
    expect(navKey({ ...flow, selectedStepIndex: 4, flowLens: 'data', label: 'Other' })).toBe(navKey(flow));
    expect(navKey({ ...flow, activeFlowId: 'flow:b' })).not.toBe(navKey(flow));
    expect(navKey(make({ view: 'stop', activeFlowId: 'flow:a', selectedStepIndex: 2 }))).toBe('stop|flow:a');
    expect(navKey(make({ view: 'chapter', activeChapterId: 'chapter:orientation' }))).toBe('chapter|chapter:orientation');
    expect(navKey(make({ view: 'tour', activeChapterId: 'chapter:orientation', tourStep: 3 }))).toBe('tour|chapter:orientation');
    expect(navKey(make({ view: 'files', activeFilePath: 'src/App.tsx' }))).toBe('files|src/App.tsx');
    expect(navKey(make({ view: 'blast-scenario', blastAnchorId: 'node:1', activeScenarioId: 'remove' }))).toBe('blast-scenario|node:1|remove');
    expect(navKey(make({ view: 'overview', selectedAreaId: 'api' }))).toBe('overview');
    expect(navKey(make({ view: 'coverage', selectedAreaId: 'api' }))).toBe('coverage');
    expect(navKey(make({ view: 'plugins', pluginTab: 'installed', pluginDetail: null }))).toBe('plugins|installed|');
    expect(navKey(make({ view: 'plugins', pluginTab: 'installed', pluginDetail: 'spec-visualizer' }))).toBe('plugins|installed|spec-visualizer');
    expect(navKey(make({ view: 'plugin', activePluginId: 'spec-visualizer' }))).toBe('plugin|spec-visualizer');
  });

  it('pushes the previous location only when the key actually changes', () => {
    const overview = make();
    expect(pushNavLocation([], overview, 'overview')).toEqual([]);
    const area = make({ view: 'area', selectedAreaId: 'api', label: 'Studio backend' });
    const flow = make({ view: 'flow', activeFlowId: 'flow:1', label: 'Call path' });
    const one = pushNavLocation([], area, navKey(flow));
    expect(one.map((item) => item.label)).toEqual(['Studio backend']);
    const two = pushNavLocation(one, flow, navKey(make({ view: 'chapter', activeChapterId: 'chapter:area:api' })));
    expect(two.map((item) => item.label)).toEqual(['Studio backend', 'Call path']);
    expect(pushNavLocation(two, flow, navKey(flow))).toBe(two);
  });

  it('keeps the most recent entries and never grows past the cap', () => {
    let stack: NavLocation[] = [];
    for (let index = 0; index < MAX_NAV_HISTORY + 8; index += 1) {
      const previous = make({ view: 'chapter', activeChapterId: 'chapter:' + index, label: 'Chapter ' + index });
      stack = pushNavLocation(stack, previous, 'chapter|chapter:' + (index + 1));
    }
    expect(stack).toHaveLength(MAX_NAV_HISTORY);
    expect(stack[0].label).toBe('Chapter 8');
    expect(stack[stack.length - 1].label).toBe('Chapter ' + (MAX_NAV_HISTORY + 7));
  });
});