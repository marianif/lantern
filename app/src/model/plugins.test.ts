import { describe, expect, it } from 'vitest';
import {
  BUNDLED_CATALOG,
  DEFAULT_PLUGINS_STATE,
  builtinById,
  builtinUpdateAvailable,
  builtinUpdates,
  builtinVersion,
  bundledById,
  changePluginScope,
  enabledBuiltinIds,
  enabledInstalledPlugins,
  installBundledPlugin,
  installLocalPlugin,
  installedDefinition,
  installedRecord,
  installedRecordsForRepo,
  isBuiltinId,
  localPluginKind,
  normalizeHostDocument,
  normalizePluginsState,
  parseLocalPluginManifest,
  permissionSummary,
  pluginStatus,
  reloadLocalPlugin,
  setPluginEnabled,
  togglePluginEnabled,
  uninstallPlugin,
  updateAvailableFor,
  updateBuiltinPlugin,
  updateInstalledPlugin,
  validatePluginSkillPath,
  type PluginDefinition,
  type PluginsState,
} from './plugins';

const spec = bundledById('spec-visualizer') as PluginDefinition;

function localManifest(overrides: Record<string, unknown> = {}) {
  return {
    id: 'course-notes',
    name: 'Course notes',
    version: '0.1.0',
    author: 'You',
    category: 'Study',
    icon: 'book',
    tagline: 'Private notes pinned to chapters.',
    description: 'A local plugin with static native blocks.',
    permissions: { repository: true, storage: true, network: [] },
    blocks: {
      title: 'Course notes',
      lede: 'Your notes, pinned to the pages where you wrote them.',
      sections: [{ heading: 'Recent notes', rows: [{ ref: 'Chapter 03', title: 'Ready check', text: 'A match waits for every invited player.' }] }],
    },
    ...overrides,
  };
}

describe('plugin lifecycle', () => {
  it('keeps installation and enabling as separate states', () => {
    let state = DEFAULT_PLUGINS_STATE;
    expect(pluginStatus(state, 'spec-visualizer')).toBe('not-installed');
    state = installBundledPlugin(state, spec, 1000);
    expect(pluginStatus(state, 'spec-visualizer')).toBe('installed-enabled');
    expect(installedRecord(state, 'spec-visualizer')).toMatchObject({ version: '1.0.0', enabled: true, source: 'bundled', installedAt: 1000 });
    expect(enabledInstalledPlugins(state).map((entry) => entry.definition.id)).toEqual(['spec-visualizer']);

    // Installing again is a no-op.
    expect(installBundledPlugin(state, spec, 2000)).toBe(state);

    state = togglePluginEnabled(state, 'spec-visualizer');
    expect(pluginStatus(state, 'spec-visualizer')).toBe('installed-disabled');
    expect(installedRecord(state, 'spec-visualizer')).not.toBeNull();
    expect(enabledInstalledPlugins(state)).toEqual([]);

    state = togglePluginEnabled(state, 'spec-visualizer');
    expect(pluginStatus(state, 'spec-visualizer')).toBe('installed-enabled');

    state = uninstallPlugin(state, 'spec-visualizer');
    expect(pluginStatus(state, 'spec-visualizer')).toBe('not-installed');
    expect(state.installed).toEqual([]);
  });

  it('built-in plugins can be disabled but never uninstalled', () => {
    let state = DEFAULT_PLUGINS_STATE;
    expect(enabledBuiltinIds(state)).toEqual(['system', 'files', 'git', 'coverage']);
    expect(isBuiltinId('git')).toBe(true);
    expect(builtinById('git')?.name).toBe('Git');
    state = togglePluginEnabled(state, 'git');
    expect(pluginStatus(state, 'git')).toBe('installed-disabled');
    expect(enabledBuiltinIds(state)).toEqual(['system', 'files', 'coverage']);
    expect(uninstallPlugin(state, 'git')).toBe(state);
    state = setPluginEnabled(state, 'git', true);
    expect(enabledBuiltinIds(state)).toEqual(['system', 'files', 'git', 'coverage']);
    expect(setPluginEnabled(state, 'git', true)).toBe(state);
  });

  it('tracks built-in versions and applies shipped built-in updates without changing enabled state', () => {
    let state = DEFAULT_PLUGINS_STATE;
    expect(builtinById('system')?.version).toBe('0.1.1');
    expect(builtinById('coverage')?.version).toBe('0.1.1');
    expect(builtinVersion(state, 'system')).toBe('0.1.1');
    expect(builtinUpdates(state)).toEqual([]);
    expect(builtinUpdateAvailable(state, builtinById('system')!)).toBe(false);

    // Legacy saved state (no builtinVersions) starts at the 0.1.0 baseline, so only surfaces bumped since then need an update.
    let legacy = normalizePluginsState({
      builtins: { system: true, files: true, git: false, coverage: true },
      installed: [],
    });
    expect(legacy.builtinVersions).toEqual({ system: '0.1.0', files: '0.1.0', git: '0.1.0', coverage: '0.1.0' });
    expect(builtinUpdates(legacy).map((builtin) => builtin.id)).toEqual(['system', 'coverage']);
    expect(builtinVersion(legacy, 'system')).toBe('0.1.0');

    legacy = updateBuiltinPlugin(legacy, 'system');
    expect(builtinVersion(legacy, 'system')).toBe('0.1.1');
    expect(builtinUpdates(legacy).map((builtin) => builtin.id)).toEqual(['coverage']);
    expect(legacy.builtins.git).toBe(false);
    expect(legacy.builtins.system).toBe(true);
    expect(updateBuiltinPlugin(legacy, 'system')).toBe(legacy);

    legacy = updateBuiltinPlugin(legacy, 'coverage');
    expect(builtinUpdates(legacy)).toEqual([]);
    expect(builtinVersion(legacy, 'coverage')).toBe('0.1.1');
    expect(legacy.builtins.coverage).toBe(true);

    // Fresh and empty states start up to date; a partial version map falls back to the baseline for missing ids.
    const fresh = { system: '0.1.1', files: '0.1.0', git: '0.1.0', coverage: '0.1.1' };
    expect(normalizePluginsState(undefined).builtinVersions).toEqual(fresh);
    expect(normalizePluginsState({}).builtinVersions).toEqual(fresh);
    const partial = normalizePluginsState({ builtins: { system: true, files: true, git: true, coverage: true }, installed: [], builtinVersions: { system: '0.1.1', files: 7 } });
    expect(partial.builtinVersions).toEqual({ system: '0.1.1', files: '0.1.0', git: '0.1.0', coverage: '0.1.0' });
    expect(builtinUpdates(partial).map((builtin) => builtin.id)).toEqual(['coverage']);
  });

  it('handles bundled updates only when the installed version is older', () => {
    let state = installBundledPlugin(DEFAULT_PLUGINS_STATE, spec, 1000);
    expect(updateAvailableFor(state, spec)).toBe(false);
    const newer: PluginDefinition = { ...spec, version: '1.1.0' };
    expect(updateAvailableFor(state, newer)).toBe(true);
    state = updateInstalledPlugin(state, newer);
    expect(installedRecord(state, 'spec-visualizer')?.version).toBe('1.1.0');
    expect(updateAvailableFor(state, newer)).toBe(false);
  });

  it('installs, reloads and uninstalls local plugins', () => {
    const parsed = parseLocalPluginManifest(JSON.stringify(localManifest()));
    expect(parsed.error).toBeUndefined();
    const local = parsed.plugin as PluginDefinition;
    expect(local.source).toBe('local');
    expect(local.surface?.sections[0].heading).toBe('Recent notes');

    let state = installLocalPlugin(DEFAULT_PLUGINS_STATE, local, '~/Developer/course-notes', 5000);
    expect(installedRecord(state, 'course-notes')).toMatchObject({ source: 'local', path: '~/Developer/course-notes', enabled: true });
    expect(installedDefinition(installedRecord(state, 'course-notes')!)).toBe(local);
    expect(permissionSummary(local)).toBe('Reads repo · Local data');

    const updated = parseLocalPluginManifest(JSON.stringify(localManifest({ version: '0.2.0', name: 'Course notes v2' }))).plugin as PluginDefinition;
    state = reloadLocalPlugin(state, 'course-notes', updated, '~/Developer/course-notes');
    expect(installedRecord(state, 'course-notes')?.version).toBe('0.2.0');
    expect(installedRecord(state, 'course-notes')?.enabled).toBe(true);

    state = uninstallPlugin(state, 'course-notes');
    expect(installedRecord(state, 'course-notes')).toBeNull();
  });
});

describe('local plugin manifest validation', () => {
  it('rejects invalid JSON and missing core fields with plain messages', () => {
    expect(parseLocalPluginManifest('{ not json').error).toContain('not valid JSON');
    expect(parseLocalPluginManifest(JSON.stringify(localManifest({ name: '' }))).error).toContain('name');
    expect(parseLocalPluginManifest(JSON.stringify(localManifest({ category: 'Other' }))).error).toContain('category');
    expect(parseLocalPluginManifest(JSON.stringify(localManifest({ tagline: '' }))).error).toContain('tagline');
  });

  it('protects reserved ids and validates the id format', () => {
    expect(parseLocalPluginManifest(JSON.stringify(localManifest({ id: 'spec-visualizer' }))).error).toContain('reserved');
    expect(parseLocalPluginManifest(JSON.stringify(localManifest({ id: 'files' }))).error).toContain('reserved');
    expect(parseLocalPluginManifest(JSON.stringify(localManifest({ id: 'Bad Id' }))).error).toContain('id');
  });

  it('normalizes permissions and block rows', () => {
    const parsed = parseLocalPluginManifest(
      JSON.stringify(localManifest({ permissions: { repository: true, storage: false, network: ['Example.COM', 'bad host', 'example.com'] } })),
    );
    const plugin = parsed.plugin as PluginDefinition;
    expect(plugin.permissions.network).toEqual(['example.com']);
    const anyHost = parseLocalPluginManifest(JSON.stringify(localManifest({ permissions: { repository: false, storage: true, network: ['*'] } })));
    expect(anyHost.plugin?.permissions.network).toEqual(['*']);
    expect(permissionSummary(anyHost.plugin as PluginDefinition)).toContain('Network (any host)');
    expect(permissionSummary(plugin)).toBe('Reads repo · Network (example.com)');
    expect(parseLocalPluginManifest(JSON.stringify(localManifest({ blocks: { title: 'x', sections: [] } }))).error).toContain('blocks');
    const rowsDropped = parseLocalPluginManifest(
      JSON.stringify(localManifest({ blocks: { title: 'x', sections: [{ heading: 'Notes', rows: [{ title: 'Only title' }] }] } })),
    );
    expect(rowsDropped.error).toContain('blocks');
  });
});

describe('code-bearing local plugins and host documents', () => {
  it('accepts an entry file instead of inline blocks', () => {
    const withoutBlocks = localManifest();
    delete (withoutBlocks as Record<string, unknown>).blocks;
    const parsed = parseLocalPluginManifest(JSON.stringify({ ...withoutBlocks, entry: 'main.js' }));
    expect(parsed.error).toBeUndefined();
    expect(parsed.plugin?.entry).toBe('main.js');
    expect(parsed.plugin?.surface).toBeUndefined();
    const both = parseLocalPluginManifest(JSON.stringify({ ...localManifest(), entry: 'main.js' }));
    expect(both.plugin?.surface?.sections).toHaveLength(1);
    expect(parseLocalPluginManifest(JSON.stringify({ ...withoutBlocks, entry: '../evil.js' })).error).toContain('entry');
    expect(parseLocalPluginManifest(JSON.stringify({ ...withoutBlocks, entry: 'lib/main.js' })).error).toContain('entry');
    expect(parseLocalPluginManifest(JSON.stringify({ ...withoutBlocks, entry: 'main.ts' })).error).toContain('entry');
    expect(parseLocalPluginManifest(JSON.stringify(withoutBlocks)).error).toContain('blocks');
  });

  it('accepts a ui entry as a third local plugin kind', () => {
    const withoutBlocks = localManifest();
    delete (withoutBlocks as Record<string, unknown>).blocks;
    const parsed = parseLocalPluginManifest(JSON.stringify({ ...withoutBlocks, ui: 'ui/index.html' }));
    expect(parsed.error).toBeUndefined();
    expect(parsed.plugin?.ui).toBe('ui/index.html');
    expect(parsed.plugin?.entry).toBeUndefined();
    expect(parsed.plugin && localPluginKind(parsed.plugin)).toBe('ui');
    const withBlocks = parseLocalPluginManifest(JSON.stringify({ ...localManifest(), ui: 'index.html' }));
    expect(withBlocks.plugin?.ui).toBe('index.html');
    expect(withBlocks.plugin && localPluginKind(withBlocks.plugin)).toBe('ui');
    for (const bad of ['ui/main.js', '/ui/index.html', '../index.html', 'ui/../index.html', 'ui//index.html', 'a/b/c/d/e.html', 'ui\\index.html', 'ui/in dex.html', 'ui/.index.html']) {
      expect(parseLocalPluginManifest(JSON.stringify({ ...withoutBlocks, ui: bad })).error, bad).toContain('ui');
    }
    expect(parseLocalPluginManifest(JSON.stringify({ ...withoutBlocks, ui: 42 })).error).toContain('ui');
    expect(parseLocalPluginManifest(JSON.stringify({ ...withoutBlocks, entry: 'main.js', ui: 'ui/index.html' })).error).toContain('either ui or entry');
    const stored = normalizePluginsState({
      installed: [{ id: 'course-notes', version: '0.1.0', enabled: true, source: 'local', installedAt: 1, path: '/tmp/plugin', manifest: { ...withoutBlocks, ui: 'ui/index.html' } }],
    });
    expect(stored.installed[0]?.manifest?.ui).toBe('ui/index.html');
  });

  it('parses declared runtime capabilities with strict booleans', () => {
    const withoutBlocks = localManifest();
    delete (withoutBlocks as Record<string, unknown>).blocks;
    const base = { ...withoutBlocks, ui: 'ui/index.html' };
    const defaults = parseLocalPluginManifest(JSON.stringify(base));
    expect(defaults.plugin?.capabilities).toEqual({ storage: false, workspace: { read: false, write: false }, github: false, agent: false });
    const declared = parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { storage: true, workspace: { read: true, write: true }, agent: true } }));
    expect(declared.error).toBeUndefined();
    expect(declared.plugin?.capabilities).toEqual({ storage: true, workspace: { read: true, write: true }, github: false, agent: true });
    expect(declared.plugin && permissionSummary(declared.plugin)).toContain('Plugin data');
    expect(declared.plugin && permissionSummary(declared.plugin)).not.toContain('Local data');
    const modernStorage = parseLocalPluginManifest(JSON.stringify({
      ...base,
      permissions: { repository: true, storage: true, network: [] },
      capabilities: { storage: true, workspace: { read: true, write: true }, agent: false },
    })).plugin as PluginDefinition;
    expect(permissionSummary(modernStorage)).toBe('Reads repo · Plugin data · Repo folder read/write');
    expect(permissionSummary(modernStorage)).not.toContain('Local data');
    expect(declared.plugin && permissionSummary(declared.plugin)).toContain('Repo folder read/write');
    expect(declared.plugin && permissionSummary(declared.plugin)).toContain('Agent context');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { workspace: { read: true, write: false } } })).plugin?.capabilities?.workspace.write).toBe(false);
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { workspace: { write: true } } })).error).toContain('requires');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { storage: 'yes' } })).error).toContain('storage');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { agent: 'yes' } })).error).toContain('agent');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: [] })).error).toContain('capabilities');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { workspace: { read: true, write: 'no' } } })).error).toContain('write');
    const scoped = parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { storage: true, workspace: { read: true, write: true, agentFolder: 'flow-canvas' }, agent: true } }));
    expect(scoped.error).toBeUndefined();
    expect(scoped.plugin?.capabilities?.workspace.agentFolder).toBe('flow-canvas');
    expect(scoped.plugin?.capabilities?.workspace.write).toBe(true);
    for (const bad of ['', '/flow', '../flow', 'flow/../x', 'a\\b', 'a/b/c/d/e', 'bad folder', 'flow//canvas']) {
      expect(parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { workspace: { read: true, write: true, agentFolder: bad } } })).error, bad).toBeTruthy();
    }
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { workspace: { read: true, write: false, agentFolder: 'flow' } } })).error).toContain('agentFolder');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { workspace: { read: true, write: true, agentFolder: 4 } } })).error).toContain('agentFolder');
    const stored = normalizePluginsState({
      installed: [{ id: 'workspace-demo', version: '0.1.0', enabled: true, source: 'local', installedAt: 1, path: '/tmp/plugin', manifest: { ...base, capabilities: { storage: true, workspace: { read: true, write: true } } } }],
    });
    expect(stored.installed[0]?.manifest?.capabilities?.workspace.write).toBe(true);
  });

  it('parses an optional SPDX license and keeps it in the validated snapshot', () => {
    const parsed = parseLocalPluginManifest(JSON.stringify(localManifest({ license: 'MIT' })));
    expect(parsed.error).toBeUndefined();
    expect(parsed.plugin?.license).toBe('MIT');
    expect(parseLocalPluginManifest(JSON.stringify(localManifest({ license: 'Apache-2.0 OR MIT' }))).plugin?.license).toBe('Apache-2.0 OR MIT');
    expect(parseLocalPluginManifest(JSON.stringify(localManifest())).plugin?.license).toBeUndefined();
    expect(parseLocalPluginManifest(JSON.stringify(localManifest({ license: 'MIT<script>' }))).error).toContain('license');
    expect(parseLocalPluginManifest(JSON.stringify(localManifest({ license: '   ' }))).plugin?.license).toBeUndefined();
    const stored = normalizePluginsState({
      installed: [{ id: 'course-notes', version: '0.1.0', enabled: true, source: 'local', installedAt: 1, path: '/tmp/plugin', manifest: localManifest({ license: 'MIT' }) }],
    });
    expect(stored.installed[0]?.manifest?.license).toBe('MIT');
  });

  it('parses declared plugin skill files and rejects unsafe paths', () => {
    expect(validatePluginSkillPath('skills/flow/SKILL.md').path).toBe('skills/flow/SKILL.md');
    expect(validatePluginSkillPath('skills/flow/SKILL.md').error).toBeUndefined();
    for (const bad of ['', 'skills/main.js', '/skills/SKILL.md', '../SKILL.md', 'skills/../SKILL.md', 'skills\\SKILL.md', 'a/b/c/d/e.md', 'skills/SKILL.md ']) {
      if (bad === 'skills/SKILL.md ') { expect(validatePluginSkillPath(bad).path).toBe('skills/SKILL.md'); continue; }
      expect(validatePluginSkillPath(bad).error, bad).toBeTruthy();
    }
    const withoutBlocks = localManifest();
    delete (withoutBlocks as Record<string, unknown>).blocks;
    const base = { ...withoutBlocks, ui: 'ui/index.html' };
    const parsed = parseLocalPluginManifest(JSON.stringify({ ...base, skills: ['skills/flow/SKILL.md', 'skills/second/SKILL.md'] }));
    expect(parsed.error).toBeUndefined();
    expect(parsed.plugin?.skills).toEqual(['skills/flow/SKILL.md', 'skills/second/SKILL.md']);
    expect(parsed.plugin && permissionSummary(parsed.plugin)).toContain('Agent instructions');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, skills: ['skills/flow/SKILL.md', 'skills/flow/SKILL.md'] })).error).toContain('more than once');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, skills: [] })).error).toContain('skills');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, skills: 'skills/a.md' })).error).toContain('skills');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, skills: ['skills/a.md', 'skills/b.md', 'skills/c.md', 'skills/d.md', 'skills/e.md', 'skills/f.md', 'skills/g.md', 'skills/h.md', 'skills/i.md'] })).error).toContain('skills');
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, skills: ['skills/a.js'] })).error).toContain('.md');
  });

  it('sanitizes documents returned by the extension host', () => {
    const doc = normalizeHostDocument({
      title: 'Host doc',
      lede: 'From a plugin',
      stats: [['2', 'specs'], ['too'], ['', 'drop'], ['3', 'rows']],
      sections: [
        { heading: '', rows: [{ title: 'Row', text: 'Text', status: 'Verified', ref: 'specs/a.md', file: 'specs/a.md' }, { title: 'No text' }] },
        { heading: 'Bad file', rows: [{ title: 'Row 2', text: 'Text 2', file: '../../secret' }] },
        { heading: 'Empty', rows: [] },
      ],
    });
    expect(doc).not.toBeNull();
    expect(doc?.stats).toEqual([['2', 'specs'], ['3', 'rows']]);
    expect(doc?.sections).toHaveLength(2);
    expect(doc?.sections[0].heading).toBe('Rows');
    expect(doc?.sections[0].rows).toHaveLength(1);
    expect(doc?.sections[1].rows[0].file).toBeUndefined();
    expect(normalizeHostDocument(null)).toBeNull();
    expect(normalizeHostDocument({ title: '', lede: 'x', sections: [] })).toBeNull();
    expect(normalizeHostDocument({ title: 'Only title' })).toBeNull();
    const ledeOnly = normalizeHostDocument({ title: 'Title', lede: 'Only a lede' });
    expect(ledeOnly?.sections).toEqual([]);
  });
});

describe('plugins state normalization', () => {
  it('fills defaults and survives malformed persisted data', () => {
    const state = normalizePluginsState(undefined);
    expect(state.builtins).toEqual({ system: true, files: true, git: true, coverage: true });
    expect(state.builtinVersions).toEqual({ system: '0.1.1', files: '0.1.0', git: '0.1.0', coverage: '0.1.1' });
    expect(state.installed).toEqual([]);
    const raw = {
      builtins: { files: false, unknown: false },
      installed: [
        { id: 'spec-visualizer', version: '1.0.0', enabled: false, source: 'bundled', installedAt: 123 },
        { id: 'spec-visualizer', version: '9.9.9', enabled: true, source: 'bundled', installedAt: 456 },
        { id: 'missing-bundled', source: 'bundled' },
        { id: 'files', source: 'bundled' },
        { id: 'course-notes', source: 'local', enabled: true, path: '~/notes', installedAt: 789, manifest: localManifest() },
        { id: 'broken-local', source: 'local', manifest: { id: 'broken-local' } },
      ],
    };
    const normalized = normalizePluginsState(raw);
    expect(normalized.builtins).toEqual({ system: true, files: false, git: true, coverage: true });
    // Legacy saved state without builtinVersions starts at the baseline so newer built-ins surface as updates.
    expect(normalized.builtinVersions).toEqual({ system: '0.1.0', files: '0.1.0', git: '0.1.0', coverage: '0.1.0' });
    expect(normalized.installed.map((record) => record.id)).toEqual(['spec-visualizer', 'course-notes']);
    // Shared legacy enabled:false global records migrate to per-repo default enabled.
    expect(normalized.installed[0]).toMatchObject({ enabled: true, version: '1.0.0' });
    expect(normalized.installed[1]).toMatchObject({ source: 'local', path: '~/notes' });
    expect(normalized.installed[1].manifest?.surface?.sections).toHaveLength(1);
  });

  it('only installs known bundled catalog ids', () => {
    expect(BUNDLED_CATALOG.map((def) => def.id)).toContain('spec-visualizer');
    expect(bundledById('missing')).toBeNull();
  });
});


describe('project-scoped plugin installs', () => {
  const REPO_A = '/repos/alpha';
  const REPO_B = '/repos/beta';
  const definition = bundledById('spec-visualizer')!;

  it('normalizes legacy records to global and keeps project records keyed by repository', () => {
    const state = normalizePluginsState({
      installed: [
        { id: 'spec-visualizer', version: '1.0.0', enabled: true, source: 'bundled', installedAt: 1 },
        { id: 'global-local', version: '0.1.0', enabled: true, source: 'local', installedAt: 2, path: '/p', manifest: localManifest({ id: 'global-local' }) },
        { id: 'course-notes', version: '0.1.0', enabled: true, source: 'local', installedAt: 3, path: '/p', manifest: localManifest(), scope: 'project', repoPath: REPO_A },
        { id: 'course-notes', version: '0.1.0', enabled: true, source: 'local', installedAt: 4, path: '/p', manifest: localManifest(), scope: 'project', repoPath: REPO_B },
        { id: 'global-local', version: '0.1.0', enabled: true, source: 'local', installedAt: 5, path: '/p', manifest: localManifest({ id: 'global-local' }), scope: 'project', repoPath: REPO_A },
      ],
    });
    expect(state.installed[0]).toMatchObject({ id: 'spec-visualizer', scope: 'global' });
    expect(state.installed.find((r) => r.id === 'global-local')).toMatchObject({ scope: 'global' });
    // A project record is kept next to the global record: it wins in its own repo, the global covers the rest.
    expect(state.installed.filter((r) => r.id === 'global-local')).toHaveLength(2);
    expect(installedRecord(state, 'global-local', REPO_A)).toMatchObject({ scope: 'project', repoPath: REPO_A });
    expect(installedRecord(state, 'global-local', REPO_B)).toMatchObject({ scope: 'global' });
    expect(installedRecordsForRepo(state, REPO_A).find((r) => r.id === 'global-local')).toMatchObject({ scope: 'project', repoPath: REPO_A });
    expect(installedRecordsForRepo(state, REPO_B).find((r) => r.id === 'global-local')).toMatchObject({ scope: 'global' });
    expect(state.installed.find((r) => r.repoPath === REPO_A)).toMatchObject({ id: 'course-notes', scope: 'project', repoPath: REPO_A });
    expect(state.installed.filter((r) => r.id === 'course-notes')).toHaveLength(2);
    expect(installedRecord(state, 'course-notes', REPO_B)?.manifest).toBeTruthy();
    expect(installedRecord(state, 'course-notes', '/repos/gamma')).toBeNull();
  });

  it('drops project records without a repository instead of widening them to global', () => {
    const state = normalizePluginsState({
      installed: [
        { id: 'course-notes', version: '0.1.0', enabled: true, source: 'local', installedAt: 1, path: '/p', manifest: localManifest(), scope: 'project' },
        { id: 'spec-visualizer', version: '1.0.0', enabled: true, source: 'bundled', installedAt: 2, scope: 'project', repoPath: '   ' },
        { id: 'spec-visualizer', version: '1.0.0', enabled: true, source: 'bundled', installedAt: 3 },
      ],
    });
    expect(state.installed.filter((r) => r.id === 'course-notes')).toEqual([]);
    expect(state.installed).toHaveLength(1);
    expect(state.installed[0]).toMatchObject({ id: 'spec-visualizer', scope: 'global' });
  });

  it('prefers a project record in its repo while the global record stays available elsewhere', () => {
    const state: PluginsState = {
      builtins: { ...DEFAULT_PLUGINS_STATE.builtins },
      builtinVersions: { ...DEFAULT_PLUGINS_STATE.builtinVersions },
      installed: [
        { id: 'spec-visualizer', version: '1.0.0', enabled: true, source: 'bundled', installedAt: 1, scope: 'global' },
        { id: 'spec-visualizer', version: '1.0.0', enabled: false, source: 'bundled', installedAt: 2, scope: 'project', repoPath: REPO_A },
      ],
    };
    expect(installedRecord(state, 'spec-visualizer', REPO_A)).toMatchObject({ scope: 'project', repoPath: REPO_A, enabled: false });
    expect(installedRecord(state, 'spec-visualizer', REPO_B)).toMatchObject({ scope: 'global' });
    expect(pluginStatus(state, 'spec-visualizer', REPO_A)).toBe('installed-disabled');
    expect(pluginStatus(state, 'spec-visualizer', REPO_B)).toBe('installed-enabled');
    expect(enabledInstalledPlugins(state, REPO_A)).toEqual([]);
    expect(enabledInstalledPlugins(state, REPO_B).map((entry) => entry.record.scope)).toEqual(['global']);
    expect(installedRecordsForRepo(state, REPO_A)).toHaveLength(1);
    // Toggling in A changes only the project record; the global record still covers B.
    const toggled = togglePluginEnabled(state, 'spec-visualizer', REPO_A);
    expect(pluginStatus(toggled, 'spec-visualizer', REPO_A)).toBe('installed-enabled');
    expect(pluginStatus(toggled, 'spec-visualizer', REPO_B)).toBe('installed-enabled');
    expect(toggled.installed.find((r) => r.scope === 'global')).toMatchObject({ enabled: true });
    expect(toggled.installed.find((r) => r.scope === 'project')).toMatchObject({ enabled: true });
  });

  it('installs project-only plugins in one repo and global plugins everywhere', () => {
    let state = installBundledPlugin(DEFAULT_PLUGINS_STATE, definition, 10, { scope: 'project', repoPath: REPO_A });
    expect(state.installed[0]).toMatchObject({ id: 'spec-visualizer', scope: 'project', repoPath: REPO_A });
    expect(pluginStatus(state, 'spec-visualizer', REPO_A)).toBe('installed-enabled');
    expect(pluginStatus(state, 'spec-visualizer', REPO_B)).toBe('not-installed');
    expect(enabledInstalledPlugins(state, REPO_A).map((e) => e.definition.id)).toEqual(['spec-visualizer']);
    expect(enabledInstalledPlugins(state, REPO_B)).toEqual([]);
    expect(installedRecordsForRepo(state, REPO_B)).toEqual([]);

    // Installing the same bundled plugin project-only in B adds a separate record for B.
    state = installBundledPlugin(state, definition, 11, { scope: 'project', repoPath: REPO_B });
    expect(state.installed).toHaveLength(2);
    expect(pluginStatus(state, 'spec-visualizer', REPO_A)).toBe('installed-enabled');
    expect(pluginStatus(state, 'spec-visualizer', REPO_B)).toBe('installed-enabled');

    // Making it global supersedes the project records.
    state = changePluginScope(state, 'spec-visualizer', 'global', REPO_A);
    expect(state.installed).toHaveLength(1);
    expect(state.installed[0]).toMatchObject({ id: 'spec-visualizer', scope: 'global' });
    expect(state.installed[0].repoPath).toBeUndefined();
    expect(enabledInstalledPlugins(state, REPO_B).map((e) => e.definition.id)).toEqual(['spec-visualizer']);
  });

  it('scopes enable/disable per repository for global installs', () => {
    let state = installBundledPlugin(DEFAULT_PLUGINS_STATE, definition, 1, { scope: 'global' });
    expect(pluginStatus(state, 'spec-visualizer', REPO_A)).toBe('installed-enabled');
    expect(pluginStatus(state, 'spec-visualizer', REPO_B)).toBe('installed-enabled');
    state = togglePluginEnabled(state, 'spec-visualizer', REPO_A);
    expect(pluginStatus(state, 'spec-visualizer', REPO_A)).toBe('installed-disabled');
    expect(pluginStatus(state, 'spec-visualizer', REPO_B)).toBe('installed-enabled');
    expect(enabledInstalledPlugins(state, REPO_A)).toEqual([]);
    expect(enabledInstalledPlugins(state, REPO_B).map((e) => e.definition.id)).toEqual(['spec-visualizer']);
    expect(state.installed[0]).toMatchObject({ scope: 'global', enabled: true, repoEnabled: { [REPO_A]: false } });
    // Re-enabling in A removes the override; B stayed independently enabled/disabled.
    state = togglePluginEnabled(state, 'spec-visualizer', REPO_A);
    expect(state.installed[0].repoEnabled).toBeUndefined();
    state = togglePluginEnabled(state, 'spec-visualizer', REPO_B);
    expect(pluginStatus(state, 'spec-visualizer', REPO_A)).toBe('installed-enabled');
    expect(pluginStatus(state, 'spec-visualizer', REPO_B)).toBe('installed-disabled');

    // Scope changes preserve the current repository's enabled state.
    state = togglePluginEnabled(state, 'spec-visualizer', REPO_A);
    state = changePluginScope(state, 'spec-visualizer', 'project', REPO_A);
    expect(state.installed[0]).toMatchObject({ scope: 'project', repoPath: REPO_A, enabled: false });
    expect(pluginStatus(state, 'spec-visualizer', REPO_A)).toBe('installed-disabled');
    state = changePluginScope(state, 'spec-visualizer', 'global', REPO_A);
    expect(pluginStatus(state, 'spec-visualizer', REPO_A)).toBe('installed-disabled');
    expect(pluginStatus(state, 'spec-visualizer', REPO_B)).toBe('installed-enabled');
  });

  it('migrates legacy shared enabled:false global records to default enabled per repository', () => {
    const state = normalizePluginsState({
      installed: [
        { id: 'spec-visualizer', version: '1.0.0', enabled: false, source: 'bundled', installedAt: 1 },
        { id: 'course-notes', version: '0.1.0', enabled: false, source: 'local', installedAt: 2, path: '/p', manifest: localManifest(), scope: 'project', repoPath: REPO_A },
        { id: 'global-local', version: '0.1.0', enabled: true, source: 'local', installedAt: 3, path: '/p', manifest: localManifest({ id: 'global-local' }), scope: 'global', repoEnabled: { [REPO_A]: false, bad: 'x' } },
      ],
    });
    const bundled = state.installed.find((r) => r.id === 'spec-visualizer')!;
    expect(bundled).toMatchObject({ scope: 'global', enabled: true });
    expect(bundled.repoEnabled).toBeUndefined();
    expect(pluginStatus(state, 'spec-visualizer', REPO_A)).toBe('installed-enabled');
    expect(pluginStatus(state, 'spec-visualizer', REPO_B)).toBe('installed-enabled');
    const project = state.installed.find((r) => r.id === 'course-notes')!;
    expect(project).toMatchObject({ scope: 'project', repoPath: REPO_A, enabled: false });
    const globalLocal = state.installed.find((r) => r.id === 'global-local')!;
    expect(globalLocal.repoEnabled).toEqual({ [REPO_A]: false });
    expect(pluginStatus(state, 'global-local', REPO_A)).toBe('installed-disabled');
    expect(pluginStatus(state, 'global-local', REPO_B)).toBe('installed-enabled');
  });

  it('re-enables a global local plugin in the current repo when installed for this project', () => {
    const localDef = parseLocalPluginManifest(JSON.stringify(localManifest())).plugin!;
    let state = installLocalPlugin(DEFAULT_PLUGINS_STATE, localDef, '/plugins/notes', 1, { scope: 'global' });
    state = setPluginEnabled(state, 'course-notes', false, REPO_A);
    state = setPluginEnabled(state, 'course-notes', false, REPO_B);
    expect(pluginStatus(state, 'course-notes', REPO_A)).toBe('installed-disabled');
    state = installLocalPlugin(state, localDef, '/plugins/notes', 2, { scope: 'project', repoPath: REPO_A });
    expect(pluginStatus(state, 'course-notes', REPO_A)).toBe('installed-enabled');
    expect(state.installed.filter((r) => r.id === 'course-notes')).toHaveLength(1);
    expect(state.installed[0]).toMatchObject({ scope: 'global', repoEnabled: { [REPO_B]: false } });
    expect(pluginStatus(state, 'course-notes', REPO_B)).toBe('installed-disabled');
  });

  it('scopes enable, uninstall and scope changes to the active repository', () => {
    const localDef = parseLocalPluginManifest(JSON.stringify(localManifest())).plugin!;
    let state = installLocalPlugin(DEFAULT_PLUGINS_STATE, localDef, '/plugins/notes', 1, { scope: 'project', repoPath: REPO_A });
    const local = state.installed[0];
    expect(local).toMatchObject({ scope: 'project', repoPath: REPO_A, path: '/plugins/notes' });
    state = installLocalPlugin(state, localDef, '/plugins/notes', 2, { scope: 'project', repoPath: REPO_B });
    expect(state.installed).toHaveLength(2);
    state = togglePluginEnabled(state, 'course-notes', REPO_A);
    expect(pluginStatus(state, 'course-notes', REPO_A)).toBe('installed-disabled');
    expect(pluginStatus(state, 'course-notes', REPO_B)).toBe('installed-enabled');
    state = uninstallPlugin(state, 'course-notes', REPO_A);
    expect(pluginStatus(state, 'course-notes', REPO_A)).toBe('not-installed');
    expect(pluginStatus(state, 'course-notes', REPO_B)).toBe('installed-enabled');
    // Converting a project install to global drops records for other repos.
    state = changePluginScope(state, 'course-notes', 'global', REPO_B);
    expect(state.installed).toHaveLength(1);
    expect(state.installed[0].scope).toBe('global');
    // Converting back limits it to the active repo.
    state = changePluginScope(state, 'course-notes', 'project', REPO_B);
    expect(pluginStatus(state, 'course-notes', REPO_B)).toBe('installed-enabled');
    expect(pluginStatus(state, 'course-notes', REPO_A)).toBe('not-installed');
  });
});
