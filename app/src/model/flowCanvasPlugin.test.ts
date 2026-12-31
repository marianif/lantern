import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PLUGIN_SKILL_MAX_FILE_BYTES,
  PLUGIN_SKILL_MAX_TOTAL_BYTES,
  buildPluginSkillBundle,
  parsePluginSkillFile,
  pluginSkillPreamble,
  pluginSkillSignature,
  type PluginSkill,
} from './pluginSkills';
import { PLUGIN_UI_HOST_SOURCE, PLUGIN_UI_PLUGIN_SOURCE } from './pluginUi';
import {
  PLUGIN_CATEGORIES,
  PLUGIN_ICON_NAMES,
  localPluginKind,
  parseLocalPluginManifest,
  permissionSummary,
  type PluginDefinition,
} from './plugins';

const EXPECTED_VERSION = '0.2.11';
const EXPECTED_SKILL_NAMES = ['flow-canvas', 'design-system', 'components'];

function findRepoRoot(): string {
  const candidates = [
    path.resolve(process.cwd(), '..'),
    process.cwd(),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'plugins', 'flow-canvas', 'plugin.json'))) return candidate;
  }
  throw new Error('Could not locate the repository root containing plugins/flow-canvas/plugin.json');
}

const REPO_ROOT = findRepoRoot();
const PLUGIN_DIR = path.join(REPO_ROOT, 'plugins', 'flow-canvas');
const UI_DIR = path.join(PLUGIN_DIR, 'ui');
const readPluginFile = (...segments: string[]): string => readFileSync(path.join(PLUGIN_DIR, ...segments), 'utf8');
const toPosix = (value: string): string => value.split(path.sep).join('/');

function listFilesRecursive(dir: string, prefix = ''): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relative = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isDirectory()) files.push(...listFilesRecursive(path.join(dir, entry.name), relative));
    else files.push(relative);
  }
  return files.sort();
}

const manifestText = readPluginFile('plugin.json');
const parsedManifest = parseLocalPluginManifest(manifestText);
if (parsedManifest.error || !parsedManifest.plugin) {
  throw new Error('The real Flow canvas manifest did not parse: ' + (parsedManifest.error ?? 'unknown error'));
}
const plugin: PluginDefinition = parsedManifest.plugin;
const rawManifest = JSON.parse(manifestText) as {
  id: string;
  license?: string;
  version: string;
  category: string;
  icon: string;
  ui?: string;
  entry?: string;
  permissions: { repository: boolean; storage: boolean; network: string[] };
  capabilities: { storage: boolean; workspace: { read: boolean; write: boolean }; github: boolean; agent: boolean };
  skills: string[];
};

const skillFiles = (plugin.skills ?? []).map((relativePath) => ({
  path: relativePath,
  text: readPluginFile(relativePath),
}));
const parsedSkillBundle = buildPluginSkillBundle(
  { id: plugin.id, name: plugin.name, version: plugin.version },
  skillFiles,
);
if (parsedSkillBundle.error || !parsedSkillBundle.bundle) {
  throw new Error('The real Flow canvas skills did not bundle: ' + (parsedSkillBundle.error ?? 'unknown error'));
}
const skillBundle = parsedSkillBundle.bundle;

const html = readPluginFile('ui', 'index.html');
const appJs = readPluginFile('ui', 'app.js');
const appJsPath = path.join(UI_DIR, 'app.js');
const styleCss = readPluginFile('ui', 'style.css');

function sectionRange(source: string, id: string): { start: number; end: number } {
  const openPattern = new RegExp('<section\\b[^>]*\\bid\\s*=\\s*["\']' + id + '["\'][^>]*>', 'i');
  const open = openPattern.exec(source);
  if (!open) throw new Error('Missing <section id="' + id + '"> in index.html');
  const tagPattern = /<section\b[^>]*>|<\/section\s*>/gi;
  tagPattern.lastIndex = open.index;
  let depth = 0;
  for (let match = tagPattern.exec(source); match; match = tagPattern.exec(source)) {
    depth += match[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return { start: open.index, end: match.index + match[0].length };
  }
  throw new Error('Unclosed <section id="' + id + '"> in index.html');
}

describe('flow-canvas plugin manifest (real files)', () => {
  it('parses the real manifest as a UI plugin with the expected identity and version', () => {
    expect(parsedManifest.error).toBeUndefined();
    expect(plugin.source).toBe('local');
    expect(plugin.id).toBe('flow-canvas');
    expect(plugin.name.trim().length).toBeGreaterThan(0);
    expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(plugin.version).toBe(EXPECTED_VERSION);
    expect(rawManifest.version).toBe(plugin.version);
    expect(plugin.license).toBe('MIT');
    expect(rawManifest.license).toBe('MIT');

    expect(localPluginKind(plugin)).toBe('ui');
    expect(plugin.ui).toBe('ui/index.html');
    expect(plugin.entry).toBeUndefined();
    expect(rawManifest.ui).toBe(plugin.ui);
    expect(rawManifest.entry).toBeUndefined();

    const uiPath = path.join(PLUGIN_DIR, plugin.ui ?? '');
    expect(existsSync(uiPath)).toBe(true);
    expect(toPosix(path.relative(PLUGIN_DIR, uiPath))).toBe('ui/index.html');

    expect(plugin.category).toBe(rawManifest.category);
    expect(PLUGIN_CATEGORIES as readonly string[]).toContain(plugin.category);
    expect(plugin.icon).toBe(rawManifest.icon);
    expect(PLUGIN_ICON_NAMES as readonly string[]).toContain(plugin.icon);
  });

  it('ships its own MIT LICENSE next to the manifest', () => {
    const license = readPluginFile('LICENSE');
    expect(license).toContain('The MIT License (MIT)');
    expect(license).toContain('Permission is hereby granted, free of charge');
    expect(existsSync(path.join(PLUGIN_DIR, 'LICENSE'))).toBe(true);
  });

  it('declares the real permissions and runtime capabilities', () => {
    expect(plugin.permissions.repository).toBe(false);
    expect(rawManifest.permissions.repository).toBe(false);
    expect(plugin.permissions.network.length).toBeGreaterThan(0);
    expect(plugin.permissions.network.every((entry) => entry.trim().length > 0)).toBe(true);
    expect(rawManifest.permissions.network.length).toBeGreaterThan(0);

    const capabilities = plugin.capabilities;
    expect(capabilities).toBeDefined();
    expect(rawManifest.capabilities.storage).toBe(true);
    expect(rawManifest.capabilities.workspace.read).toBe(true);
    expect(rawManifest.capabilities.workspace.write).toBe(true);
    expect(rawManifest.capabilities.agent).toBe(true);
    expect(capabilities?.storage).toBe(true);
    expect(capabilities?.workspace.read).toBe(true);
    expect(capabilities?.workspace.write).toBe(true);
    expect(capabilities?.agent).toBe(true);
  });

  it('summarizes permissions without duplicate storage labels', () => {
    const summary = permissionSummary(plugin);
    expect(summary).not.toBe('No permissions requested');
    expect(summary).toContain('Plugin data');
    expect(summary).not.toContain('Local data');
    expect(summary).not.toContain('Reads repo');
    expect(summary).toContain('Repo folder read/write');
    expect(summary).toContain('Agent context');
    expect(summary).toContain('Network (any host)');
    expect(summary).toContain('Agent instructions');
    // The storage permission must be labelled once, not once per manifest field.
    expect(summary.match(/\b(?:Local data|Plugin data)\b/g) ?? []).toEqual(['Plugin data']);
  });

  it('lists exactly the skill files that exist on disk', () => {
    const declared = plugin.skills ?? [];
    expect(declared).toEqual([
      'skills/flow-canvas/SKILL.md',
      'skills/design-system/SKILL.md',
      'skills/components/SKILL.md',
    ]);
    expect(rawManifest.skills).toEqual(declared);

    const onDisk = listFilesRecursive(path.join(PLUGIN_DIR, 'skills'))
      .filter((relative) => relative.toLowerCase().endsWith('skill.md'))
      .map((relative) => 'skills/' + relative);
    expect(onDisk).toEqual([...declared].sort());
    for (const relative of declared) {
      const fullPath = path.join(PLUGIN_DIR, relative);
      expect(existsSync(fullPath), relative).toBe(true);
      const parsed = parsePluginSkillFile(relative, readFileSync(fullPath, 'utf8'));
      expect(parsed.error, relative).toBeUndefined();
      expect(parsed.skill?.name).toBeTruthy();
    }
  });
});

describe('flow-canvas plugin skills (real files)', () => {
  it('parses the three declared skills within per-file and total byte limits', () => {
    expect(skillFiles).toHaveLength(3);
    let totalBytes = 0;
    for (const file of skillFiles) {
      const bytes = Buffer.byteLength(file.text, 'utf8');
      expect(bytes, file.path).toBeGreaterThan(0);
      expect(bytes, file.path).toBeLessThanOrEqual(PLUGIN_SKILL_MAX_FILE_BYTES);
      totalBytes += bytes;
      const parsed = parsePluginSkillFile(file.path, file.text);
      expect(parsed.error, file.path).toBeUndefined();
      const skill = parsed.skill as PluginSkill;
      expect(skill.path).toBe(file.path);
      expect(skill.description.trim().length).toBeGreaterThan(0);
      expect(skill.body.trim().length).toBeGreaterThan(0);
    }
    expect(totalBytes).toBeLessThanOrEqual(PLUGIN_SKILL_MAX_TOTAL_BYTES);
  });

  it('gates an empty design system behind consent, clickable options and confirmation', () => {
    const dsSkill = readPluginFile('skills', 'design-system', 'SKILL.md');
    const flowSkill = readPluginFile('skills', 'flow-canvas', 'SKILL.md');
    const componentsSkill = readPluginFile('skills', 'components', 'SKILL.md');

    // The Design system skill owns the full interview protocol.
    expect(dsSkill).toContain('create nothing yet');
    expect(dsSkill).toContain('Consent first');
    expect(dsSkill).toContain('Every question needs clickable options plus a free-text Other answer');
    expect(dsSkill).toContain('never ask a text-only question');
    expect(dsSkill).toContain('interview in 3 rounds, one form per round');
    expect(dsSkill).toContain('Confirm before writing');
    expect(dsSkill).toContain('Only "Sì" writes');
    expect(dsSkill).toContain('If they cancel mid-interview');

    // Canvas and Components point to the same interview instead of inventing values.
    expect(flowSkill).toContain('If the design system is missing or empty and the user has not answered yet, do not invent values or write artifact files');
    expect(flowSkill).toContain('short Design system interview in the Design system view');
    expect(componentsSkill).toContain('check the design system first. If it is missing or has no tokens, do not create components or invent values yet');
    expect(componentsSkill).toContain('short Design system interview (in the Design system view)');
    for (const text of [dsSkill, flowSkill, componentsSkill]) {
      expect(text).toMatch(/clickable options plus/i);
    }
  });

  it('sends an interview-first create request from the empty Design system state', () => {
    expect(appJs).not.toContain('create a complete design system for this project');
    expect(appJs).toContain('Request: no design system exists yet (missing or no tokens). Do not write design-system/tokens.json or design-system/tokens.css yet.');
    expect(appJs).toContain('First ask the user, in the user language, whether they want a short guided interview to create the design system together');
    expect(appJs).toContain('every question offering 3–5 clickable choices plus Other');
    expect(appJs).toContain('Only after confirmation write design-system/tokens.json first');
    expect(appJs).toContain('Never write files before the user answers.');
    expect(appJs).toContain('The Agent first asks whether you want a short interview');
    expect(appJs).toContain('no usable design system tokens exist yet. Do not create components or invent values yet.');
    expect(appJs).not.toContain('use sensible values or ask the user first');
  });

  it('builds a bundle with the three skills in manifest order', () => {
    expect(parsedSkillBundle.error).toBeUndefined();
    expect(skillBundle.pluginId).toBe(plugin.id);
    expect(skillBundle.pluginName).toBe(plugin.name);
    expect(skillBundle.pluginVersion).toBe(plugin.version);
    expect(skillBundle.skills.map((skill) => skill.name)).toEqual(EXPECTED_SKILL_NAMES);
    expect(skillBundle.skills.map((skill) => skill.path)).toEqual(skillFiles.map((file) => file.path));
    for (const skill of skillBundle.skills) {
      const parsed = parsePluginSkillFile(skill.path, readPluginFile(skill.path));
      expect(parsed.error).toBeUndefined();
      expect(skill.description).toBe(parsed.skill?.description);
      expect(skill.body).toBe(parsed.skill?.body);
    }
  });

  it('builds one-skill preambles carrying the selected skill body marker', () => {
    const header = '[Lantern plugin guidance · ' + plugin.name + ' v' + plugin.version + ']';
    const markers = new Map<string, string>();
    for (const skill of skillBundle.skills) {
      const marker = skill.body.split('\n').map((line) => line.trim()).find((line) => line.length > 0) ?? '';
      expect(marker, skill.name).toMatch(/^#\s+\S/);
      markers.set(skill.name, marker);

      const preamble = pluginSkillPreamble(skillBundle, skill.name);
      expect(preamble, skill.name).not.toBeNull();
      expect(preamble).toContain(header);
      expect(preamble).toContain('--- skill: ' + skill.name + ' ---');
      expect(preamble).toContain(skill.description);
      expect(preamble).toContain(marker);
      expect(preamble).toContain(skill.body);
      expect(preamble).toContain('[End plugin guidance]');
      expect(preamble?.match(/--- skill: /g) ?? []).toHaveLength(1);
      for (const other of EXPECTED_SKILL_NAMES) {
        if (other === skill.name) continue;
        expect(preamble).not.toContain('--- skill: ' + other + ' ---');
        expect(preamble).not.toContain(markers.get(other) ?? '\u0000');
      }
    }

    const defaultMarker = markers.get(EXPECTED_SKILL_NAMES[0]);
    expect(defaultMarker).toBeTruthy();
    expect(skillBundle.preamble).toContain(header);
    expect(skillBundle.preamble).toContain('--- skill: ' + EXPECTED_SKILL_NAMES[0] + ' ---');
    expect(skillBundle.preamble).toContain(defaultMarker);
    expect(skillBundle.preamble.match(/--- skill: /g) ?? []).toHaveLength(1);
    expect(skillBundle.preamble).toBe(pluginSkillPreamble(skillBundle, EXPECTED_SKILL_NAMES[0]));
  });

  it('returns non-null, stable and distinct signatures for the three skills', () => {
    const signatures = EXPECTED_SKILL_NAMES.map((name) => pluginSkillSignature(skillBundle, name));
    for (const [index, signature] of signatures.entries()) {
      const name = EXPECTED_SKILL_NAMES[index];
      expect(signature, name).not.toBeNull();
      expect(signature, name).toBe(pluginSkillSignature(skillBundle, name));
      expect(signature?.startsWith(plugin.id + ':' + name + ':' + plugin.version + ':')).toBe(true);
      expect(signature?.split(':').pop()).toMatch(/^[0-9a-f]{8}$/);
    }
    expect(new Set(signatures).size).toBe(EXPECTED_SKILL_NAMES.length);
    // The default (no name) signature is the first declared skill.
    expect(pluginSkillSignature(skillBundle, null)).toBe(signatures[0]);
  });
});

describe('flow-canvas UI static contract', () => {
  it('index.html has no duplicate ids and every app.js id lookup resolves', () => {
    const ids = [...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)].map((match) => match[1]);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).toEqual(expect.arrayContaining(['app', 'canvas-view', 'world', 'toast']));
    const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
    expect(duplicates).toEqual([]);
    const idSet = new Set(ids);

    const lookupPattern = /getElementById\(\s*(['"])([^'"]+)\1\s*\)/g;
    const references = [...appJs.matchAll(lookupPattern)].map((match) => match[2]);
    expect(references.length).toBeGreaterThan(0);
    expect(references.filter((id) => !idSet.has(id))).toEqual([]);

    // Every getElementById call in app.js must be a string literal (covered by the check above).
    const allLookupArgs = [...appJs.matchAll(/getElementById\(([^)]*)\)/g)].map((match) => match[1].trim());
    expect(allLookupArgs.length).toBe(references.length);
    expect(allLookupArgs.every((arg) => /^(['"])[^'"]+\1$/.test(arg))).toBe(true);

    // Literal querySelector('#id') selectors must resolve to a declared id too.
    const selectorIds = [...appJs.matchAll(/querySelector(?:All)?\(\s*(['"])#([A-Za-z][\w-]*)\1\s*\)/g)].map((match) => match[2]);
    expect(selectorIds.filter((id) => !idSet.has(id))).toEqual([]);
  });

  it('index.html has no inline handlers, only the local app script and no remote assets', () => {
    const inlineHandlers = [...html.matchAll(/<[^>]*\s(on[a-z]+)\s*=/gi)].map((match) => match[1]);
    expect(inlineHandlers).toEqual([]);

    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(scripts).toHaveLength(1);
    expect((html.match(/<script\b/gi) ?? []).length).toBe(1);
    const scriptAttributes = scripts[0][1];
    const inlineBody = scripts[0][2].trim();
    expect(inlineBody).toBe('');
    expect((scriptAttributes.match(/\bsrc\s*=/g) ?? []).length).toBe(1);
    const srcMatch = /\bsrc\s*=\s*["']([^"']+)["']/.exec(scriptAttributes);
    expect(srcMatch).not.toBeNull();
    const src = srcMatch?.[1] ?? '';
    expect(src).toBe('./app.js');
    expect(src.startsWith('./')).toBe(true);
    const scriptFile = path.resolve(UI_DIR, src);
    expect(path.dirname(scriptFile)).toBe(path.resolve(UI_DIR));
    expect(path.basename(scriptFile)).toBe('app.js');
    expect(existsSync(scriptFile)).toBe(true);

    const assetValues = [...html.matchAll(/\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map(
      (match) => match[1] ?? match[2] ?? '',
    );
    expect(assetValues.length).toBeGreaterThan(0);
    const remoteValues = assetValues.filter((value) => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value.trim()));
    expect(remoteValues).toEqual([]);
    // The only absolute URL allowed is the SVG namespace declaration, not an asset fetch.
    const withoutXmlns = html.replace(/\sxmlns(?::[\w-]+)?\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    expect(withoutXmlns).not.toMatch(/https?:\/\//i);
  });

  it('style.css is self-contained with no @import or remote URLs', () => {
    expect(styleCss).not.toMatch(/@import\b/i);
    expect(styleCss).not.toMatch(/https?:\/\//i);
    expect(styleCss).not.toMatch(/url\(\s*['"]?\s*(?:https?:)?\/\//i);
  });

  it('keeps #toast outside #canvas-view and gives #world the region role', () => {
    const canvas = sectionRange(html, 'canvas-view');
    const toastMatch = /\bid\s*=\s*["']toast["']/.exec(html);
    expect(toastMatch).not.toBeNull();
    const toastIndex = toastMatch?.index ?? -1;
    expect(toastIndex).toBeGreaterThan(html.indexOf('<body'));
    expect(toastIndex).toBeLessThan(html.lastIndexOf('</body>'));
    const toastInsideCanvas = toastIndex > canvas.start && toastIndex < canvas.end;
    expect(toastInsideCanvas).toBe(false);
    // The canvas section must actually close where its own markup ends.
    expect(html.slice(canvas.start, canvas.end)).not.toMatch(/\bid\s*=\s*["']toast["']/);

    const worldTag = /<[a-z][\w-]*\b[^>]*\bid\s*=\s*["']world["'][^>]*>/i.exec(html)?.[0];
    expect(worldTag).toBeTruthy();
    expect(worldTag ?? '').toMatch(/\brole\s*=\s*["']region["']/i);
  });

  it('passes node --check syntax validation', () => {
    expect(() => execFileSync(process.execPath, ['--check', appJsPath], { encoding: 'utf8' })).not.toThrow();
  });
});

describe('flow-canvas host bridge guards (static app.js)', () => {
  it('accepts host messages only from the host window derived from window.parent', () => {
    expect(appJs).toContain('window.parent');
    const listener = /addEventListener\(\s*['"]message['"][\s\S]{0,800}?event\.source\s*(?:===|!==)\s*([A-Za-z_$][\w$]*)/.exec(appJs);
    expect(listener, 'message handler must compare event.source against the host window').not.toBeNull();
    const comparedWindow = listener?.[1] ?? '';
    expect(comparedWindow.length).toBeGreaterThan(0);
    const assignment = new RegExp('\\b' + comparedWindow + '\\s*=\\s*[^;\\n]*window\\.parent').exec(appJs);
    expect(assignment, comparedWindow + ' must be derived from window.parent').not.toBeNull();
  });

  it('uses the host/plugin bridge source literals from the UI protocol', () => {
    expect(PLUGIN_UI_HOST_SOURCE).toBe('lantern-host');
    expect(PLUGIN_UI_PLUGIN_SOURCE).toBe('lantern-plugin');
    expect(appJs).toContain("'" + PLUGIN_UI_HOST_SOURCE + "'");
    const postPattern = new RegExp('postMessage\\(\\s*\\{[^}]*source\\s*:\\s*[\'"]' + PLUGIN_UI_PLUGIN_SOURCE + '[\'"]');
    expect(appJs).toMatch(postPattern);
    expect(appJs).toMatch(/postMessage\([\s\S]{0,200}type\s*:\s*['"]ready['"]/);
  });

  it('applies a positive request timeout constant to host requests', () => {
    const timeout = /const\s+([A-Z][A-Z0-9_]*TIMEOUT[A-Z0-9_]*)\s*=\s*(\d+)\s*;/.exec(appJs);
    expect(timeout, 'app.js must declare a request timeout constant').not.toBeNull();
    const name = timeout?.[1] ?? '';
    const ms = Number(timeout?.[2] ?? '0');
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThanOrEqual(60_000);
    const usage = new RegExp('setTimeout\\([\\s\\S]{0,600}?,\\s*' + name + '\\s*\\)').exec(appJs);
    expect(usage, name + ' must be passed to setTimeout').not.toBeNull();
    expect(appJs).toContain('clearTimeout');
  });
});
