import { describe, expect, it } from 'vitest';
import { MAX_NAV_HISTORY, canonicalView, navKey, navSection, pushNavLocation, pushSectionNav, sectionRootSteps, seedSectionNav, topSectionNav, type NavLocation, type NavStacks } from './navHistory';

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
    settingsSection: 'appearance',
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
    expect(navKey(make({ view: 'settings', settingsSection: 'agent' }))).toBe('settings');
    expect(navKey(make({ view: 'settings', settingsSection: 'data' }))).toBe(navKey(make({ view: 'settings' })));
    expect(navKey(make({ view: 'chapter', activeChapterId: 'chapter:orientation' }))).toBe('chapter|chapter:orientation');
    expect(navKey(make({ view: 'tour', activeChapterId: 'chapter:orientation', tourStep: 3 }))).toBe('tour|chapter:orientation');
    expect(navKey(make({ view: 'files', activeFilePath: 'src/App.tsx' }))).toBe('files|src/App.tsx');
    expect(navKey(make({ view: 'blast-scenario', blastAnchorId: 'node:1', activeScenarioId: 'remove' }))).toBe('blast-scenario|node:1|remove');
    expect(navKey(make({ view: 'overview', selectedAreaId: 'api' }))).toBe('overview');
    expect(navKey(make({ view: 'coverage', selectedAreaId: 'api' }))).toBe('syllabus');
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

describe('section-scoped navigation', () => {
  it('maps every view and plugin surface to its rail section', () => {
    expect(navSection(make({ view: 'overview' }))).toBe('system');
    expect(navSection(make({ view: 'area' }))).toBe('system');
    expect(navSection(make({ view: 'flow' }))).toBe('system');
    expect(navSection(make({ view: 'blast-scenario' }))).toBe('system');
    expect(navSection(make({ view: 'files' }))).toBe('files');
    expect(navSection(make({ view: 'changes' }))).toBe('git');
    expect(navSection(make({ view: 'history-decision' }))).toBe('git');
    expect(navSection(make({ view: 'coverage' }))).toBe('coverage');
    expect(navSection(make({ view: 'syllabus' }))).toBe('coverage');
    expect(navSection(make({ view: 'chapter', activeChapterId: 'chapter:1' }))).toBe('coverage');
    expect(navSection(make({ view: 'tour', activeChapterId: 'chapter:1' }))).toBe('coverage');
    expect(navSection(make({ view: 'plugins', pluginTab: 'installed' }))).toBe('plugins');
    expect(navSection(make({ view: 'settings' }))).toBe('settings');
    expect(navSection(make({ view: 'plugin', activePluginId: 'spec-visualizer' }))).toBe('plugin:spec-visualizer');
    expect(navSection(make({ view: 'plugin', activePluginId: 'course-notes' }))).not.toBe(
      navSection(make({ view: 'plugin', activePluginId: 'spec-visualizer' })),
    );
  });

  it('pushes history only inside the same section and never across rail items', () => {
    const overview = make({ view: 'overview', label: 'Overview' });
    const area = make({ view: 'area', selectedAreaId: 'api', label: 'API app' });
    const flow = make({ view: 'flow', activeFlowId: 'flow:1', label: 'Call path' });
    let stacks: NavStacks = {};
    stacks = pushSectionNav(stacks, overview, area);
    expect(topSectionNav(stacks, 'system')?.label).toBe('Overview');
    stacks = pushSectionNav(stacks, area, flow);
    expect((stacks.system ?? []).map((item) => item.label)).toEqual(['Overview', 'API app']);

    // Switching to Files or a plugin surface never writes into the other section.
    const pluginView = make({ view: 'plugin', activePluginId: 'spec-visualizer', label: 'Spec visualizer' });
    const unchanged = pushSectionNav(stacks, flow, pluginView);
    expect(unchanged).toBe(stacks);
    const filesRoot = make({ view: 'files', activeFilePath: null, label: 'Files' });
    const filesView = make({ view: 'files', activeFilePath: 'src/App.tsx', label: 'App.tsx' });
    stacks = pushSectionNav(stacks, filesRoot, filesView);
    expect(stacks.files?.map((item) => item.label)).toEqual(['Files']);
    expect(stacks.system?.map((item) => item.label)).toEqual(['Overview', 'API app']);
  });

  it('treats Coverage as a Syllabus alias and roots the section at Syllabus (Itinerario)', () => {
    expect(canonicalView('coverage')).toBe('syllabus');
    expect(canonicalView('chapter')).toBe('chapter');
    expect(navKey(make({ view: 'coverage' }))).toBe(navKey(make({ view: 'syllabus' })));
    const base = make();
    const target = (view: NavLocation['view'], activeChapterId: string | null = null) => ({
      ...base,
      view,
      activeChapterId,
    });
    // The section root is Syllabus; no Coverage entry is seeded behind chapters or tours.
    expect(sectionRootSteps(target('coverage'))).toEqual([]);
    expect(sectionRootSteps(target('syllabus'))).toEqual([]);
    expect(sectionRootSteps(target('chapter', 'chapter:area:api'))).toEqual([{ view: 'syllabus' }]);
    expect(sectionRootSteps(target('tour', 'chapter:area:api'))).toEqual([
      { view: 'syllabus' },
      { view: 'chapter', activeChapterId: 'chapter:area:api' },
    ]);
    // Other sections keep their own roots.
    expect(sectionRootSteps(target('area'))).toEqual([{ view: 'overview' }]);
    expect(sectionRootSteps(target('overview'))).toEqual([]);
    expect(sectionRootSteps({ ...target('files'), activeFilePath: 'src/App.tsx' })).toEqual([{ view: 'files' }]);
    expect(sectionRootSteps(target('change-diff'))).toEqual([{ view: 'changes' }]);
    expect(sectionRootSteps({ ...target('plugins'), pluginTab: 'installed' })).toEqual([{ view: 'plugins' }]);
    expect(sectionRootSteps({ ...target('plugins'), pluginTab: 'discover' })).toEqual([]);
  });

  it('keeps one bounded stack per section and seeds destination roots only when empty', () => {
    const overview = make({ view: 'overview', label: 'Overview' });
    const area = make({ view: 'area', selectedAreaId: 'api', label: 'API app' });
    const stacks = pushSectionNav({}, overview, area);
    const trail = [make({ view: 'syllabus', label: 'Syllabus' })];
    const seeded = seedSectionNav(stacks, 'coverage', trail);
    expect(seeded.coverage?.map((item) => item.label)).toEqual(['Syllabus']);
    expect(seeded.system?.map((item) => item.label)).toEqual(['Overview']);
    expect(seedSectionNav(seeded, 'coverage', [area])).toBe(seeded);
    expect(seedSectionNav(stacks, 'coverage', [])).toBe(stacks);

    let many: NavStacks = {};
    let previous = make({ view: 'chapter', activeChapterId: 'chapter:0', label: 'Chapter 0' });
    for (let index = 0; index < MAX_NAV_HISTORY + 4; index += 1) {
      const next = make({ view: 'chapter', activeChapterId: 'chapter:' + (index + 1), label: 'Chapter ' + (index + 1) });
      many = pushSectionNav(many, previous, next);
      previous = next;
    }
    expect(many.coverage).toHaveLength(MAX_NAV_HISTORY);
    expect(many.coverage?.[0].label).toBe('Chapter 4');
    expect(many.coverage?.[many.coverage.length - 1].label).toBe('Chapter ' + (MAX_NAV_HISTORY + 3));
  });
});
