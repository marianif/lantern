import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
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

const EXPECTED_VERSION = '0.1.1';
const EXPECTED_SKILL_NAMES = ['tutor', 'examiner', 'track-author', 'interviewer', 'sparring'];

function findRepoRoot(): string {
  const candidates = [
    path.resolve(process.cwd(), '..'),
    process.cwd(),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'plugins', 'lume', 'plugin.json'))) return candidate;
  }
  throw new Error('Could not locate the repository root containing plugins/lume/plugin.json');
}

const REPO_ROOT = findRepoRoot();
const PLUGIN_DIR = path.join(REPO_ROOT, 'plugins', 'lume');
const UI_DIR = path.join(PLUGIN_DIR, 'ui');
const readPluginFile = (...segments: string[]): string => readFileSync(path.join(PLUGIN_DIR, ...segments), 'utf8');

type Json = Record<string, any>;

const requireNode = createRequire(import.meta.url);
interface LumeSchemaApi {
  LEVELS: { value: number; short: string; hint: string }[];
  LADDER_DAYS: number[];
  DAY_MS: number;
  DOMAINS: string[];
  LAB_KINDS: string[];
  ALL_LAB_KINDS: string[];
  SLUG_RE: RegExp;
  SHORT_SLUG_RE: RegExp;
  escapeHtml(value: unknown): string;
  inlineMd(value: unknown): string;
  rich(value: unknown): string;
  plainMd(value: unknown): string;
  normalizeCheck(raw: unknown, path: string, errors: string[], depth?: number): Json | null;
  evaluateCheck(spec: Json, text: string): boolean;
  evaluateChecks(checks: Json[], text: string): boolean[];
  normalizeTrack(raw: unknown, options?: { source?: string }): { ok: boolean; errors: string[]; track: Json | null };
  validateCalibration(raw: unknown): { ok: boolean; errors: string[]; calibration: Json | null };
  scheduleReview(now?: number): { step: number; dueAt: number };
  gradeReview(item: { step: number; dueAt: number }, grade: string, now?: number): { step: number; dueAt: number };
  computeProfile(cal: Json, calibration: Json): {
    words: Json[];
    solid: Json[];
    gaps: Json[];
    checkFirst: Json[];
    bridge: Json | null;
  };
  profileWordStatus(word: Json, cal?: Json): { cls: 'solid' | 'gap' | 'shaky' | 'pending'; label: string };
}
const schemaPath = path.join(UI_DIR, 'schema.js');
const schema = requireNode(schemaPath) as LumeSchemaApi;

const manifestText = readPluginFile('plugin.json');
const parsedManifest = parseLocalPluginManifest(manifestText);
if (parsedManifest.error || !parsedManifest.plugin) {
  throw new Error('The real Lume manifest did not parse: ' + (parsedManifest.error ?? 'unknown error'));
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
  adds?: { icon: string; title: string; text: string }[];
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
  throw new Error('The real Lume skills did not bundle: ' + (parsedSkillBundle.error ?? 'unknown error'));
}
const skillBundle = parsedSkillBundle.bundle;

const html = readPluginFile('ui', 'index.html');
const appJs = readPluginFile('ui', 'app.js');
const appJsPath = path.join(UI_DIR, 'app.js');
const lumeCss = readPluginFile('ui', 'lume.css');
const contentJs = readPluginFile('ui', 'content.js');
const buildScriptPath = path.join(PLUGIN_DIR, 'scripts', 'build-content.mjs');

interface CuratedTrackEntry {
  file: string;
  raw: Json;
  errors: string[];
  track: Json;
}
function loadCuratedTracks(): CuratedTrackEntry[] {
  const tracksDir = path.join(PLUGIN_DIR, 'content', 'tracks');
  return readdirSync(tracksDir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
      const raw = JSON.parse(readFileSync(path.join(tracksDir, file), 'utf8')) as Json;
      const result = schema.normalizeTrack(raw, { source: 'curated' });
      return { file, raw, errors: result.errors, track: result.track as Json };
    });
}
const curatedTracks = loadCuratedTracks();
function curatedTrack(file: string): CuratedTrackEntry {
  const entry = curatedTracks.find((candidate) => candidate.file === file);
  if (!entry) throw new Error('Missing curated track ' + file);
  return entry;
}
const devopsEntry = curatedTrack('devops-for-developers.json');
const rustEntry = curatedTrack('rust-for-typescript-developers.json');
const devopsRaw = devopsEntry.raw;
const rustRaw = rustEntry.raw;
const calibrationRaw = JSON.parse(readPluginFile('content', 'calibration.json')) as Json;
const devops = devopsEntry.track;
const rust = rustEntry.track;
const calibration = schema.validateCalibration(calibrationRaw).calibration as Json;

function errorList(track: unknown, source: 'curated' | 'generated' = 'curated'): string[] {
  return schema.normalizeTrack(track, { source }).errors;
}
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
function walkStrings(value: unknown, visit: (text: string, keyPath: string) => void, keyPath = ''): void {
  if (typeof value === 'string') { visit(value, keyPath); return; }
  if (Array.isArray(value)) { value.forEach((item, index) => walkStrings(item, visit, keyPath + '[' + index + ']')); return; }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value as Json)) walkStrings(item, visit, keyPath ? keyPath + '.' + key : key);
  }
}
function allLessons(track: Json): Json[] {
  return track.lessons as Json[];
}
function allBlocks(track: Json): Json[] {
  return allLessons(track).flatMap((lesson) => lesson.blocks as Json[]);
}

describe('lume plugin manifest (real files)', () => {
  it('parses as a UI plugin with the expected identity, license and version', () => {
    expect(parsedManifest.error).toBeUndefined();
    expect(plugin.source).toBe('local');
    expect(plugin.id).toBe('lume');
    expect(plugin.name).toBe('Lume');
    expect(plugin.version).toBe(EXPECTED_VERSION);
    expect(rawManifest.version).toBe('0.1.1');
    expect(plugin.license).toBe('MIT');
    expect(rawManifest.license).toBe('MIT');

    expect(localPluginKind(plugin)).toBe('ui');
    expect(plugin.ui).toBe('ui/index.html');
    expect(plugin.entry).toBeUndefined();
    expect(rawManifest.ui).toBe('ui/index.html');
    expect(rawManifest.entry).toBeUndefined();
    expect(existsSync(path.join(PLUGIN_DIR, plugin.ui ?? ''))).toBe(true);

    expect(plugin.category).toBe('Study');
    expect(rawManifest.category).toBe('Study');
    expect(PLUGIN_CATEGORIES as readonly string[]).toContain(plugin.category);
    expect(plugin.icon).toBe('book');
    expect(rawManifest.icon).toBe('book');
    expect(PLUGIN_ICON_NAMES as readonly string[]).toContain(plugin.icon);
  });

  it('ships its own MIT LICENSE next to the manifest', () => {
    const license = readPluginFile('LICENSE');
    expect(license).toContain('The MIT License (MIT)');
    expect(license).toContain('Permission is hereby granted, free of charge');
    expect(existsSync(path.join(PLUGIN_DIR, 'LICENSE'))).toBe(true);
  });

  it('requests only plugin storage, plugin workspace and agent context — no repository permission and no network', () => {
    expect(plugin.permissions.repository).toBe(false);
    expect(rawManifest.permissions.repository).toBe(false);
    expect(plugin.permissions.storage).toBe(true);
    expect(plugin.permissions.network).toEqual([]);
    expect(rawManifest.permissions.network).toEqual([]);
    expect(plugin.capabilities?.storage).toBe(true);
    expect(plugin.capabilities?.workspace.read).toBe(true);
    expect(plugin.capabilities?.workspace.write).toBe(true);
    expect(plugin.capabilities?.agent).toBe(true);

    const summary = permissionSummary(plugin);
    expect(summary).toContain('Plugin data');
    expect(summary).toContain('Repo folder read/write');
    expect(summary).toContain('Agent context');
    expect(summary).toContain('Agent instructions');
    expect(summary).not.toContain('Network');
    expect(summary).not.toContain('Reads repo');
    expect(summary.match(/\b(?:Local data|Plugin data)\b/g) ?? []).toEqual(['Plugin data']);
  });

  it('specifies what the plugin adds with three valid capability cards', () => {
    const adds = rawManifest.adds ?? [];
    expect(adds).toHaveLength(3);
    for (const card of adds) {
      expect(card.title.trim().length).toBeGreaterThan(0);
      expect(card.text.trim().length).toBeGreaterThan(0);
      expect(PLUGIN_ICON_NAMES as readonly string[]).toContain(card.icon);
    }
  });

  it('lists exactly the skill files that exist on disk', () => {
    const declared = plugin.skills ?? [];
    expect(declared).toEqual([
      'skills/tutor/SKILL.md',
      'skills/examiner/SKILL.md',
      'skills/track-author/SKILL.md',
      'skills/interviewer/SKILL.md',
      'skills/sparring/SKILL.md',
    ]);
    expect(rawManifest.skills).toEqual(declared);
    const onDisk = readdirSync(path.join(PLUGIN_DIR, 'skills'))
      .filter((dir) => existsSync(path.join(PLUGIN_DIR, 'skills', dir, 'SKILL.md')))
      .map((dir) => 'skills/' + dir + '/SKILL.md')
      .sort();
    expect(onDisk).toEqual([...declared].sort());
    for (const relative of declared) {
      const parsed = parsePluginSkillFile(relative, readPluginFile(relative));
      expect(parsed.error, relative).toBeUndefined();
      expect(parsed.skill?.name).toBe(path.basename(path.dirname(relative)));
    }
  });
});

describe('lume plugin skills (real files)', () => {
  it('parses the five declared skills within per-file and total byte limits', () => {
    expect(skillFiles).toHaveLength(5);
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
      // The source must not carry escaped-quote or escaped-backtick leftovers from authoring.
      expect(file.text, file.path).not.toContain('\\"');
      expect(file.text, file.path).not.toContain('\\`');
    }
    expect(totalBytes).toBeLessThanOrEqual(PLUGIN_SKILL_MAX_TOTAL_BYTES);
  });

  it('keeps the shared contract in every skill: voice, content language, no execution, no writes', () => {
    const byName = new Map(skillFiles.map((file) => [path.basename(path.dirname(file.path)), file.text]));
    const tutor = byName.get('tutor') ?? '';
    const examiner = byName.get('examiner') ?? '';
    const trackAuthor = byName.get('track-author') ?? '';
    const interviewer = byName.get('interviewer') ?? '';
    const sparring = byName.get('sparring') ?? '';

    expect(tutor).toContain('one hint at a time');
    expect(tutor).toContain('Mentor');
    expect(tutor).toContain('You cannot run code, checks or commands');
    expect(tutor).toContain('No file writes');
    expect(tutor).toContain('Generate a path');

    expect(examiner).toContain('cannot run code, tests or static checks');
    expect(examiner).toContain('pass');
    expect(examiner).toContain('needs work');
    expect(examiner).toContain('No file writes');

    expect(trackAuthor).toContain('.lantern/lume/tracks/custom/');
    expect(trackAuthor).toContain('schemaVersion: 1');
    expect(trackAuthor).toContain('Do not use `pushback`; it is curated only.');
    expect(trackAuthor).toContain('Markdown-lite only');
    expect(trackAuthor).toContain('Write only:');

    expect(interviewer).toContain('30-second check');
    expect(interviewer).toContain('not a login');
    expect(interviewer).toContain('No file writes');

    expect(sparring).toContain('Use ONLY the facts');
    expect(sparring).toContain('Never invent');
    expect(sparring).toContain('debrief');
    expect(sparring).toContain('ungraded practice');
    expect(sparring).toContain('No file writes');
  });

  it('builds the bundle in manifest order with stable distinct signatures and one-skill preambles', () => {
    expect(parsedSkillBundle.error).toBeUndefined();
    expect(skillBundle.pluginId).toBe('lume');
    expect(skillBundle.pluginName).toBe('Lume');
    expect(skillBundle.pluginVersion).toBe(EXPECTED_VERSION);
    expect(skillBundle.skills.map((skill) => skill.name)).toEqual(EXPECTED_SKILL_NAMES);

    const signatures = EXPECTED_SKILL_NAMES.map((name) => pluginSkillSignature(skillBundle, name));
    expect(new Set(signatures).size).toBe(EXPECTED_SKILL_NAMES.length);
    for (const [index, name] of EXPECTED_SKILL_NAMES.entries()) {
      const signature = signatures[index];
      expect(signature?.startsWith('lume:' + name + ':' + EXPECTED_VERSION + ':')).toBe(true);
      const preamble = pluginSkillPreamble(skillBundle, name);
      expect(preamble).toContain('--- skill: ' + name + ' ---');
      expect(preamble?.match(/--- skill: /g) ?? []).toHaveLength(1);
    }
    expect(pluginSkillSignature(skillBundle, null)).toBe(signatures[0]);
    expect(skillBundle.preamble).toBe(pluginSkillPreamble(skillBundle, 'tutor'));
  });
});

describe('lume UI static contract', () => {
  it('index.html loads only the three local classic scripts in order, with no inline code or remote assets', () => {
    const inlineHandlers = [...html.matchAll(/<[^>]*\s(on[a-z]+)\s*=/gi)].map((match) => match[1]);
    expect(inlineHandlers).toEqual([]);
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(scripts).toHaveLength(3);
    expect((html.match(/<script\b/gi) ?? []).length).toBe(3);
    for (const script of scripts) expect(script[2].trim()).toBe('');
    const sources = scripts.map((script) => /\bsrc\s*=\s*["']([^"']+)["']/.exec(script[1])?.[1] ?? '');
    expect(sources).toEqual(['schema.js', 'content.js', 'app.js']);
    for (const src of sources) {
      expect(src.startsWith('./') || !src.startsWith('/')).toBe(true);
      expect(existsSync(path.join(UI_DIR, src))).toBe(true);
    }
    // No inline event handlers, no eval-style javascript: URLs.
    expect(html).not.toMatch(/javascript:/i);
    const withoutXmlns = html.replace(/\sxmlns(?::[\w-]+)?\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    expect(withoutXmlns).not.toMatch(/https?:\/\//i);
  });

  it('index.html declares the view, modal root, toast and the v-a plugin surface classes', () => {
    const ids = [...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)].map((match) => match[1]);
    expect(ids).toEqual(expect.arrayContaining(['view', 'modal-root', 'toast']));
    expect(new Set(ids).size).toBe(ids.length);
    expect(html).toMatch(/<body[^>]*class\s*=\s*["'][^"']*\bv-a\b[^"']*\bplugin-surface\b[^"']*["']/);
    expect(html).toMatch(/<link[^>]*rel\s*=\s*["']stylesheet["'][^>]*href\s*=\s*["']lume\.css["']/);
  });

  it('lume.css is self-contained, flat (no gradients/glass), responsive via media queries and respects reduced motion', () => {
    expect(lumeCss.length).toBeGreaterThan(1000);
    expect(lumeCss).not.toMatch(/@import\b/i);
    expect(lumeCss).not.toMatch(/https?:\/\//i);
    expect(lumeCss).not.toMatch(/url\(\s*['"]?\s*(?:https?:)?\/\//i);
    expect(lumeCss).not.toMatch(/@container\b/i);
    // D · Quaderno: flat Lantern surfaces on host tokens. No gradients, glass or decorative backdrop filters.
    expect(lumeCss).not.toMatch(/(?:linear|radial|conic)-gradient\s*\(/i);
    expect(lumeCss).not.toMatch(/backdrop-filter\s*:/i);
    // Stage-responsive breakpoints for narrower plugin widths (dock/sidebar open).
    expect(lumeCss).toMatch(/@media\s*\(max-width:\s*\d+px\)/);
    expect(lumeCss).toContain('@media (prefers-reduced-motion: reduce)');
    // Dark and light fallback tokens cover the interface before the host theme payload arrives.
    expect(lumeCss).toMatch(/^:root\s*\{/m);
    expect(lumeCss).toContain("html[data-theme='light']");
    for (const token of ['--panel', '--surface', '--line', '--text', '--blue-fill', '--amber', '--green', '--red', '--code-bg', '--focus-ring']) {
      expect(lumeCss, token).toContain(token + ':');
    }
    const opens = (lumeCss.match(/\{/g) ?? []).length;
    const closes = (lumeCss.match(/\}/g) ?? []).length;
    expect(opens).toBe(closes);
  });

  it('app.js passes node --check and makes no network, storage or eval calls', () => {
    expect(() => execFileSync(process.execPath, ['--check', appJsPath], { encoding: 'utf8' })).not.toThrow();
    expect(appJs).not.toMatch(/\bfetch\s*\(/);
    expect(appJs).not.toMatch(/XMLHttpRequest/);
    expect(appJs).not.toMatch(/new\s+WebSocket/);
    expect(appJs).not.toMatch(/\b(?:localStorage|sessionStorage)\b/);
    expect(appJs).not.toMatch(/\beval\s*\(/);
    expect(appJs).not.toContain('new Function');
    expect(appJs).not.toMatch(/<script\b/i);
  });

  it('app.js guards the host bridge: host window from window.parent, source check, ready message, positive timeout', () => {
    expect(appJs).toContain('window.parent');
    expect(appJs).toContain(PLUGIN_UI_HOST_SOURCE);
    expect(appJs).toContain(PLUGIN_UI_PLUGIN_SOURCE);
    const listener = /addEventListener\(\s*['"]message['"][\s\S]{0,600}?event\.source\s*!==\s*([A-Za-z_$][\w$]*)/.exec(appJs);
    expect(listener, 'message handler must compare event.source against the host window').not.toBeNull();
    const comparedWindow = listener?.[1] ?? '';
    expect(comparedWindow.length).toBeGreaterThan(0);
    const assignment = new RegExp('\\b' + comparedWindow + '\\s*=\\s*[^;\\n]*window\\.parent').exec(appJs);
    expect(assignment, comparedWindow + ' must be derived from window.parent').not.toBeNull();

    const timeout = /const\s+([A-Z][A-Z0-9_]*TIMEOUT[A-Z0-9_]*)\s*=\s*(\d+)\s*;/.exec(appJs);
    expect(timeout, 'app.js must declare a request timeout constant').not.toBeNull();
    const name = timeout?.[1] ?? '';
    const ms = Number(timeout?.[2] ?? '0');
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThanOrEqual(60_000);
    expect(appJs).toMatch(new RegExp('setTimeout\\([\\s\\S]{0,400}?,\\s*' + name + '\\s*\\)'));
    expect(appJs).toContain('clearTimeout');
    expect(appJs).toMatch(/type\s*:\s*['"]ready['"]/);
  });

  it('app.js only talks to the documented bridge methods under the lume storage key and applies host themes', () => {
    expect(appJs).toContain("const STORE_KEY = 'lume'");
    expect(appJs).toContain('version: 1');
    const methods = [...appJs.matchAll(/request\(\s*'([a-z]+\.[a-zA-Z]+)'/g)].map((match) => match[1]);
    const allowed = new Set([
      'storage.get', 'storage.set',
      'surface.setTitle',
      'workspace.files', 'workspace.readText', 'workspace.writeText', 'workspace.stat',
      'agent.useSkill', 'agent.attachContext',
    ]);
    for (const method of methods) expect(allowed.has(method), method).toBe(true);
    expect(new Set(methods)).toEqual(new Set([
      'storage.get', 'storage.set', 'surface.setTitle',
      'workspace.files', 'workspace.readText', 'workspace.writeText',
      'agent.useSkill', 'agent.attachContext',
    ]));
    // D · Quaderno: Lume owns the whole stage, so it never publishes a native sidebar panel.
    expect(appJs).not.toContain('surface.setPanel');
    expect(appJs).not.toContain('panel.select');
    // Theme payload: init carries theme and host theme events are applied.
    expect(appJs).toContain('applyTheme(data.theme)');
    expect(appJs).toMatch(/data\.name\s*===\s*['"]theme['"][\s\S]{0,80}applyTheme\(data\.theme\)/);
    expect(appJs).toContain("document.documentElement.dataset.theme");
    expect(appJs).toContain("document.documentElement.style.setProperty");
    // No mock chrome or prototype furniture: the plugin renders only real stage content inside #view.
    expect(appJs).not.toContain('mock-topbar');
    expect(appJs).not.toMatch(/class="[^"]*\b(?:topbar|mock-dock|study-pill)\b/);
    expect(appJs).not.toMatch(/DOCK_SAMPLES|DOCK_REPLIES|sample-tag|notes-panel|study-nav/);
  });

  it('app.js ships the D · Quaderno surfaces: header tabs, settings popover, focus management, review deck and live calibration', () => {
    for (const surface of ['renderDesk', 'renderPath', 'renderSitting', 'renderTableScene', 'renderReview', 'renderCalibrate', 'renderProfile']) {
      expect(appJs, surface).toContain('function ' + surface + '(');
    }
    // No in-plugin sidebar: navigation is the header tabs plus a settings popover.
    expect(appJs).toContain('function lumeHead(');
    expect(appJs).toContain('aria-label="Lume sections"');
    expect(appJs).toContain('data-action="toggle-settings"');
    expect(appJs).toContain('Content language');
    expect(appJs).toContain('Tutor voice');
    // Focus management: modal trap, Escape closes modal/popover, focus returns to opener.
    expect(appJs).toContain('function trapFocus(');
    expect(appJs).toContain('function applyFocus(');
    expect(appJs).toContain("event.key === 'Escape'");
    expect(appJs).toContain("'#setLang'");
    expect(appJs).toContain("'.settings-btn'");
    // Review deck: keyboard Space / 1 / 2 and pointer drag with a 96px threshold.
    expect(appJs).toContain("event.code === 'Space'");
    expect(appJs).toContain("event.key === '1' || event.key === '2'");
    expect(appJs).toContain('function bindReviewDrag(');
    expect(appJs).toMatch(/Math\.abs\(dx\)\s*>=\s*96/);
    // Live calibration uses real computeProfile() through profileWordStatus(); no mock/sample lessons.
    expect(appJs).toContain('S.computeProfile(state.cal, calibration)');
    expect(appJs).toContain('S.profileWordStatus(w, state.cal)');
    expect(appJs).toContain('Your profile, so far');
    expect(appJs).toContain('Save &amp; open profile');
    // Real bridge-card awareness and real agent skills.
    expect(appJs).toContain('function bridgeInfo(');
    for (const skill of ['tutor', 'examiner', 'track-author', 'interviewer', 'sparring']) {
      expect(appJs, skill).toContain("'" + skill + "'");
    }
  });

  it('README describes the D · Quaderno interface at 0.1.1 and no longer promises a native sidebar panel', () => {
    const readme = readPluginFile('README.md');
    expect(readme).toContain('0.1.1');
    expect(readme).toContain('does not publish a native sidebar panel');
    expect(readme).toContain('surface.setPanel');
    expect(readme).toContain('Review deck');
    expect(readme).toContain('Calibration & Profile');
    expect(readme).toContain('No native sidebar panel');
    expect(readme).not.toContain('a split view: guidance on the left, workbench on the right');
    expect(readme).not.toContain('library a card');
  });
});

describe('lume content schema (schema.js)', () => {
  it('renders markdown-lite safely: escapes HTML first, supports bold, inline code, bullets and paragraphs', () => {
    const hostile = schema.rich('<img src=x onerror=alert(1)>\n\nSecond **bold** and `<script>` line');
    expect(hostile).not.toContain('<img');
    expect(hostile).not.toContain('<script>');
    expect(hostile).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(hostile).toContain('<strong>bold</strong>');
    expect(hostile).toContain('<code>&lt;script&gt;</code>');
    expect(hostile.match(/<p>/g) ?? []).toHaveLength(2);

    const bullets = schema.rich('Intro paragraph\n\n- first **item**\n- second `item`');
    expect(bullets).toContain('<ul><li>first <strong>item</strong></li><li>second <code>item</code></li></ul>');
    expect(schema.rich('- lonely bullet')).toContain('<ul><li>lonely bullet</li></ul>');
    // A bullet needs its own block: a single newline inside a paragraph is a line break, not a list.
    expect(schema.rich('a\n- not a list')).toContain('<br>');
    expect(schema.rich('a\n- not a list')).not.toContain('<ul>');

    expect(schema.plainMd('Use **this** and `that` & <more>')).toBe('Use this and that & <more>');
    expect(schema.inlineMd('**x** <b>')).toBe('<strong>x</strong> &lt;b&gt;');
    expect(schema.escapeHtml('"a" <b> & \'c\'')).toBe('&quot;a&quot; &lt;b&gt; &amp; &#39;c&#39;');
  });

  it('evaluates every declarative check kind', () => {
    const ok = (spec: Json, text: string): boolean => {
      const errors: string[] = [];
      const normalized = schema.normalizeCheck(spec, 'check', errors, 0);
      expect(errors, JSON.stringify(spec)).toEqual([]);
      expect(normalized).not.toBeNull();
      return schema.evaluateCheck(normalized as Json, text);
    };
    expect(ok({ id: 'has', label: 'has EXPOSE', kind: 'regex', pattern: '^\\s*EXPOSE\\s+3000', flags: 'm' }, 'FROM x\nEXPOSE 3000\n')).toBe(true);
    expect(ok({ id: 'has', label: 'has EXPOSE', kind: 'regex', pattern: '^\\s*EXPOSE\\s+3000', flags: 'm' }, 'FROM x\nEXPOSE 8000\n')).toBe(false);
    expect(ok({ id: 'absent', label: 'no root', kind: 'absent', pattern: '^\\s*USER\\s+root\\b', flags: 'mi' }, 'FROM x\nUSER node\n')).toBe(true);
    expect(ok({ id: 'absent', label: 'no root', kind: 'absent', pattern: '^\\s*USER\\s+root\\b', flags: 'mi' }, 'FROM x\nUSER root\n')).toBe(false);
    expect(ok({ id: 'count', label: 'two FROM', kind: 'count', pattern: '^\\s*FROM\\s+', flags: 'mi', min: 2, max: 2 }, 'FROM a AS b\nFROM c\n')).toBe(true);
    expect(ok({ id: 'count', label: 'two FROM', kind: 'count', pattern: '^\\s*FROM\\s+', flags: 'mi', min: 2, max: 2 }, 'FROM a\n')).toBe(false);
    expect(ok({ id: 'count', label: 'two FROM', kind: 'count', pattern: '^\\s*FROM\\s+', flags: 'mi', min: 1, max: 1 }, 'FROM a\nFROM b\n')).toBe(false);
    expect(ok({ id: 'order', label: 'deps before source', kind: 'order', patterns: [{ pattern: 'COPY package\\.json' }, { pattern: 'RUN npm ci' }, { pattern: 'COPY \\. \\.' }] }, 'FROM x\nCOPY package.json ./\nRUN npm ci\nCOPY . .\n')).toBe(true);
    expect(ok({ id: 'order', label: 'deps before source', kind: 'order', patterns: [{ pattern: 'COPY package\\.json' }, { pattern: 'RUN npm ci' }, { pattern: 'COPY \\. \\.' }] }, 'FROM x\nCOPY . .\nCOPY package.json ./\nRUN npm ci\n')).toBe(false);
    expect(ok({ id: 'last', label: 'runtime base', kind: 'lastMatch', pattern: '^\\s*FROM\\s+\\S+', flags: 'mi', accept: 'alpine' }, 'FROM node:22 AS build\nFROM node:22-alpine AS runtime\n')).toBe(true);
    expect(ok({ id: 'last', label: 'runtime base', kind: 'lastMatch', pattern: '^\\s*FROM\\s+\\S+', flags: 'mi', accept: 'alpine' }, 'FROM node:22-alpine AS runtime\nFROM node:22 AS build\n')).toBe(false);
    expect(ok({ id: 'last', label: 'missing', kind: 'lastMatch', pattern: '^\\s*FROM\\s+\\S+', flags: 'mi', accept: 'anything' }, 'RUN true\n')).toBe(false);
    expect(ok({ id: 'all', label: 'both', kind: 'all', checks: [
      { id: 'alpha-ok', label: 'alpha', kind: 'regex', pattern: 'alpha' },
      { id: 'beta-no', label: 'no beta', kind: 'absent', pattern: 'beta' },
    ] }, 'alpha only')).toBe(true);
    expect(ok({ id: 'all', label: 'both', kind: 'all', checks: [
      { id: 'alpha-ok', label: 'alpha', kind: 'regex', pattern: 'alpha' },
      { id: 'beta-no', label: 'no beta', kind: 'absent', pattern: 'beta' },
    ] }, 'alpha beta')).toBe(false);
  });

  it('rejects malformed check specs with precise errors', () => {
    const errors = (spec: Json): string[] => { const out: string[] = []; schema.normalizeCheck(spec, 'c', out, 0); return out; };
    expect(errors({ id: 'x', label: 'x', kind: 'mystery' }).join(' ')).toContain('unknown check kind');
    expect(errors({ id: 'x', label: 'x', kind: 'regex', pattern: 'a', flags: 'gg' }).join(' ')).toContain('unique characters');
    expect(errors({ id: 'x', label: 'x', kind: 'regex', pattern: 'a', flags: 'z' }).join(' ')).toContain('unique characters');
    expect(errors({ id: 'x', label: 'x', kind: 'regex', pattern: '(' }).join(' ')).toContain('regex is invalid');
    expect(errors({ id: 'x', label: 'x', kind: 'count', pattern: 'a' }).join(' ')).toContain('needs min or max');
    expect(errors({ id: 'x', label: 'x', kind: 'count', pattern: 'a', min: 3, max: 1 }).join(' ')).toContain('min cannot exceed max');
    expect(errors({ id: 'x', label: 'x', kind: 'order', patterns: [{ pattern: 'a' }] }).join(' ')).toContain('2–6 patterns');
    expect(errors({ id: 'Bad Id!', label: '', kind: 'regex', pattern: 'a' }).join(' ')).toContain('kebab-case id');
    // A thrown regex inside evaluateCheck is treated as a failed check, never an exception.
    expect(schema.evaluateCheck({ kind: 'regex', pattern: '(', flags: '' }, 'x')).toBe(false);
  });

  it('validates every curated track: unique ids, minutes that add up, and the expected shape', () => {
    const trackIds: string[] = [];
    for (const entry of curatedTracks) {
      expect(entry.errors, entry.file).toEqual([]);
      const { raw, track } = entry;
      expect(track.source, entry.file).toBe('curated');
      expect(track.id, entry.file).toBe(raw.id);
      trackIds.push(track.id);
      expect(track.minutes, entry.file).toBe(raw.minutes);

      const lessons = allLessons(track);
      expect(lessons.length, entry.file).toBeGreaterThan(0);
      expect(lessons.map((lesson) => lesson.minutes).reduce((a, b) => a + b, 0), entry.file).toBe(track.minutes);
      const lessonIds = lessons.map((lesson) => lesson.id);
      expect(new Set(lessonIds).size, entry.file).toBe(lessonIds.length);

      const cardIds: string[] = [];
      const blockIds: string[] = [];
      for (const lesson of lessons) {
        const label = entry.file + '::' + lesson.id;
        const ids = (lesson.blocks as Json[]).map((block) => block.id);
        expect(new Set(ids).size, label).toBe(ids.length);
        blockIds.push(...ids.map((id) => track.id + '::' + lesson.id + '::' + id));
        const cards = lesson.reviewCards as Json[];
        expect(cards.length, label).toBeGreaterThan(0);
        cardIds.push(...cards.map((card) => card.id));
        expect((lesson.pitfalls as Json[]).length, label).toBeGreaterThan(0);
        expect((lesson.concepts as string[]).length, label).toBeGreaterThan(0);
        expect(lesson.done.body.length, label).toBeGreaterThan(0);
      }
      expect(new Set(cardIds).size, entry.file).toBe(cardIds.length);
      expect(new Set(blockIds).size, entry.file).toBe(blockIds.length);
    }
    expect(new Set(trackIds).size).toBe(trackIds.length);

    // Explicit regressions for the original two curated tracks.
    expect(devops.id).toBe('devops-for-developers');
    expect(devops.source).toBe('curated');
    expect(devops.minutes).toBe(123);
    expect(allLessons(devops).map((lesson) => lesson.minutes).reduce((a, b) => a + b, 0)).toBe(123);
    expect(allLessons(devops)).toHaveLength(6);
    expect(allLessons(devops).map((lesson) => lesson.id)).toEqual([
      'from-code-to-a-running-container', 'read-and-write-a-dockerfile', 'compose-your-local-stack',
      'pipelines-that-fail-fast', 'deploy-observe-roll-back', 'when-you-do-not-need-kubernetes',
    ]);

    expect(rust.id).toBe('rust-for-typescript-developers');
    expect(rust.domain).toBe('language');
    expect(rust.minutes).toBe(120);
    expect(allLessons(rust).map((lesson) => lesson.minutes).reduce((a, b) => a + b, 0)).toBe(120);
    expect(allLessons(rust)).toHaveLength(5);
  });

  it('keeps content markdown-lite only: no HTML, links, headings or table syntax in any string', () => {
    const problems: string[] = [];
    const scan = (root: unknown) => walkStrings(root, (text, keyPath) => {
      // Code-bearing fields (snippets, templates, guided files, order lines, commands) are literal code, not prose.
      const isCodeField = /\.(?:code|content|starter|solution|template|cmd|expected)$/.test(keyPath)
        || /\.lines\[\d+\]\.text$/.test(keyPath)
        || /\.steps\[\d+\]\.cmd$/.test(keyPath);
      if (isCodeField) return;
      // Inline code spans are literal text: generics like `Option<T>` are not HTML.
      const prose = text.replace(/`[^`\n]*`/g, '');
      if (/<\/?[a-z][a-z0-9-]*(\s[^>]*)?>/i.test(prose)) problems.push(keyPath + ': html tag');
      if (/\]\([^)]*\)/.test(prose)) problems.push(keyPath + ': markdown link');
      if (/(^|\n)#{1,6}\s/.test(prose)) problems.push(keyPath + ': heading');
      if (/\\["`]/.test(text)) problems.push(keyPath + ': escaped quote or backtick');
      const ticks = (text.match(/`/g) ?? []).length;
      if (ticks % 2 !== 0) problems.push(keyPath + ': odd backticks');
    });
    scan([...curatedTracks.map((entry) => entry.raw), calibrationRaw]);
    expect(problems).toEqual([]);
  });

  it('validates calibration.json: 5 words, deterministic IAM-role probe, bridge lesson with 3-turn pushback', () => {
    const result = schema.validateCalibration(calibrationRaw);
    expect(result.errors).toEqual([]);
    expect(calibration.words).toHaveLength(5);
    expect(calibration.probe.wordId).toBe('iam-role');
    expect(calibration.probe.correct).toBe('assumed-permissions');
    const wrong = (calibration.probe.options as Json[]).filter((option) => option.id !== calibration.probe.correct);
    expect(wrong).toHaveLength(2);
    for (const option of wrong) expect(String(option.reason ?? '').length).toBeGreaterThan(10);

    const bridge = calibration.bridgeLesson as Json;
    expect(bridge.id).toBe('service-account');
    expect(bridge.minutes).toBe(8);
    expect(bridge.reviewCards.map((card: Json) => card.id)).toEqual(['service-account-owner']);
    expect(calibration.reviewCard.id).toBe('service-account-owner');
    const pushback = (bridge.blocks as Json[]).find((block) => block.kind === 'pushback') as Json;
    expect(pushback).toBeDefined();
    expect(pushback.evidence).toHaveLength(3);
    expect(pushback.turns).toHaveLength(3);
    for (const turn of pushback.turns as Json[]) {
      expect(turn.options.some((option: Json) => option.kind === 'strong')).toBe(true);
      expect(turn.options.some((option: Json) => option.kind !== 'strong')).toBe(true);
      for (const option of turn.options as Json[]) expect(String(option.note ?? '').length).toBeGreaterThan(10);
    }
    expect(pushback.debrief.keepFacts).toHaveLength(3);
    expect(pushback.debrief.didWell.length).toBeGreaterThan(0);
    expect(pushback.live.opening.length).toBeGreaterThan(0);
    expect((calibration.tables as Json[]).filter((table) => table.current)).toHaveLength(1);
    expect((calibration.tables as Json[]).length).toBeGreaterThanOrEqual(3);
  });

  it('rejects invalid tracks: wrong version, generated pushback, traversal in guided files, curated id reuse, duplicates', () => {
    expect(errorList(null)).toContain('A track must be a JSON object.');
    expect(errorList({ ...clone(rustRaw), schemaVersion: 2 }).join(' ')).toContain('schemaVersion must be 1');
    expect(errorList({ ...clone(rustRaw), domain: 'cooking' }).join(' ')).toContain('domain must be one of');
    expect(errorList({ ...clone(rustRaw), minutes: 900 }).join(' ')).toContain('minutes must be 10–600');
    expect(errorList({ ...clone(rustRaw), title: 'x'.repeat(91) }).join(' ')).toContain('title is longer than 90');
    expect(errorList({ ...clone(rustRaw), id: 'devops-for-developers' }, 'generated').join(' ')).toContain('cannot reuse a curated path id');
    expect(errorList({ ...clone(rustRaw), id: 'Not A Slug' }).join(' ')).toContain('kebab-case slug');

    const dupLesson = clone(rustRaw);
    dupLesson.lessons[1].id = dupLesson.lessons[0].id;
    expect(errorList(dupLesson).join(' ')).toContain('Duplicate lesson id');

    const dupBlock = clone(rustRaw);
    dupBlock.lessons[0].blocks[1].id = dupBlock.lessons[0].blocks[0].id;
    expect(errorList(dupBlock).join(' ')).toContain('duplicate block id');

    const dupCard = clone(rustRaw);
    dupCard.lessons[1].reviewCards[0].id = dupCard.lessons[0].reviewCards[0].id;
    expect(errorList(dupCard).join(' ')).toContain('duplicate review card id');

    // A pushback lab is accepted in a curated track but refused in a generated one.
    const pushbackTrack = clone(rustRaw);
    pushbackTrack.lessons[0].blocks.push(clone(calibrationRaw.bridgeLesson.blocks.find((block: Json) => block.kind === 'pushback')));
    expect(errorList(pushbackTrack, 'curated').filter((message) => /pushback/i.test(message))).toEqual([]);
    expect(errorList(pushbackTrack, 'generated').join(' ')).toContain('pushback');

    // Guided file paths cannot escape the plugin workspace.
    const traversal = clone(devopsRaw);
    const guided = traversal.lessons[1].blocks.find((block: Json) => block.kind === 'guided') as Json;
    guided.files[0].path = '../escape.txt';
    expect(errorList(traversal).join(' ')).toMatch(/path/i);
    const absolute = clone(devopsRaw);
    const guidedAbs = absolute.lessons[1].blocks.find((block: Json) => block.kind === 'guided') as Json;
    guidedAbs.files[1].path = '/etc/passwd';
    expect(errorList(absolute).join(' ')).toMatch(/path/i);
  });

  it('rejects invalid calibration content: duplicate words, unknown probe word, missing correct option', () => {
    const dup = clone(calibrationRaw);
    dup.words[1].id = dup.words[0].id;
    expect(schema.validateCalibration(dup).errors.join(' ')).toContain('Duplicate calibration word id');

    const unknownProbe = clone(calibrationRaw);
    unknownProbe.probe.wordId = 'nonexistent-word';
    expect(schema.validateCalibration(unknownProbe).errors.join(' ')).toContain('probe.wordId must name a calibration word');

    const badCorrect = clone(calibrationRaw);
    badCorrect.probe.correct = 'no-such-option';
    expect(schema.validateCalibration(badCorrect).errors.length).toBeGreaterThan(0);
    expect(schema.validateCalibration({ words: [] }).ok).toBe(false);
  });

  it('evaluates the Dockerfile build lab: starter fails 5 of 6 checks, worked example passes 6 of 6, wrong variants fail', () => {
    const build = allBlocks(devopsRaw).find((block) => block.kind === 'build') as Json;
    expect(build.id).toBe('build-dockerfile');
    expect(build.checks).toHaveLength(6);
    const normalizedChecks: Json[] = [];
    for (const check of build.checks as Json[]) {
      const errors: string[] = [];
      const normalized = schema.normalizeCheck(check, 'check', errors, 0);
      expect(errors, check.id).toEqual([]);
      normalizedChecks.push(normalized as Json);
    }
    const starter = schema.evaluateChecks(normalizedChecks, build.starter);
    expect(starter.filter(Boolean)).toHaveLength(1);
    // The one passing starter check is the EXPOSE port that ships in the starter file.
    expect(normalizedChecks[starter.indexOf(true)].id).toBe('port');
    expect(schema.evaluateChecks(normalizedChecks, build.solution).every(Boolean)).toBe(true);

    const rootVariant = String(build.solution).replace(/USER\s+node/i, 'USER root');
    expect(schema.evaluateChecks(normalizedChecks, rootVariant).filter(Boolean)).toHaveLength(5);
    const bigBase = String(build.solution).replace(/FROM\s+node:22-alpine\s+AS\s+runtime/i, 'FROM node:22 AS runtime');
    expect(schema.evaluateChecks(normalizedChecks, bigBase).filter(Boolean)).toHaveLength(5);
    const sourceFirst = String(build.solution)
      .replace(/COPY\s+package\.json\s+package-lock\.json\s+\.\/\s*\nRUN\s+npm\s+ci\s*\nCOPY\s+\.\s+\./i, 'COPY . .\nCOPY package.json package-lock.json ./\nRUN npm ci');
    expect(schema.evaluateChecks(normalizedChecks, sourceFirst).filter(Boolean)).toHaveLength(5);
  });

  it('keeps every build lab honest: worked example passes every check and starter fails at least one', () => {
    let buildCount = 0;
    for (const entry of curatedTracks) {
      expect(entry.errors, entry.file).toEqual([]);
      for (const block of allBlocks(entry.track)) {
        if (block.kind !== 'build') continue;
        buildCount += 1;
        const label = entry.file + '::' + block.id;
        const checks = block.checks as Json[];
        expect(checks.length, label).toBeGreaterThan(0);
        expect(typeof block.solution, label).toBe('string');
        const onSolution = schema.evaluateChecks(checks, String(block.solution));
        expect(onSolution.every(Boolean), label + ' solution passes every check').toBe(true);
        const onStarter = schema.evaluateChecks(checks, String(block.starter));
        expect(onStarter.some((passed) => !passed), label + ' starter fails at least one check').toBe(true);
      }
    }
    expect(buildCount).toBeGreaterThan(0);
  });

  it('keeps order and fill labs consistent: permutations are valid and placeholders match blanks', () => {
    for (const entry of curatedTracks) {
      for (const block of allBlocks(entry.raw)) {
        if (block.kind === 'order') {
          const lineIds = (block.lines as Json[]).map((line) => line.id);
          expect([...block.correct].sort()).toEqual([...lineIds].sort());
          expect([...block.initial].sort()).toEqual([...lineIds].sort());
          expect(block.initial).not.toEqual(block.correct);
        } else if (block.kind === 'fill') {
          const blankIds = (block.blanks as Json[]).map((blank) => blank.id);
          const placeholders = [...String(block.template).matchAll(/\{\{([a-z0-9-]+)\}\}/g)].map((match) => match[1]);
          // Every blank appears at least once; a blank id may repeat when one value is used in two places.
          expect([...new Set(placeholders)]).toEqual(blankIds);
          for (const id of blankIds) expect(placeholders).toContain(id);
          for (const blank of block.blanks as Json[]) expect((blank.answers as string[]).length).toBeGreaterThan(0);
        } else if (block.kind === 'guided') {
          for (const file of block.files as Json[]) {
            expect(file.path.startsWith('/')).toBe(false);
            expect(file.path.split('/')).not.toContain('..');
            expect(String(file.content).length).toBeGreaterThan(0);
          }
          expect(block.steps.length).toBeGreaterThan(0);
          expect(block.checkLabels.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('keeps ui/content.js generated and in sync with the JSON sources (build-content --check)', () => {
    const check = execFileSync(process.execPath, [buildScriptPath, '--check'], { encoding: 'utf8' });
    expect(check).toContain('content OK: ' + curatedTracks.length + ' curated tracks + calibration');
    const prefix = '/* Generated by scripts/build-content.mjs from content/tracks/*.json and content/calibration.json. Do not edit directly. */\nwindow.LUME_CONTENT = ';
    expect(contentJs.startsWith(prefix)).toBe(true);
    const payload = JSON.parse(contentJs.slice(prefix.length).replace(/;\s*$/, '')) as { tracks: Json[]; calibration: Json };
    expect(payload.tracks.map((track) => track.id)).toEqual(curatedTracks.map((entry) => entry.raw.id));
    expect(payload.tracks.map((track) => track.minutes)).toEqual(curatedTracks.map((entry) => entry.raw.minutes));
    expect(payload.calibration.probe.correct).toBe('assumed-permissions');
    expect(payload.calibration.bridgeLesson.blocks.some((block: Json) => block.kind === 'pushback')).toBe(true);
  });
});

describe('lume review schedule and profile', () => {
  it('schedules every review card one day out and walks the 1 / 3 / 7 / 21-day ladder', () => {
    const now = 1_000_000;
    const day = schema.DAY_MS;
    expect(schema.LADDER_DAYS).toEqual([1, 3, 7, 21]);
    const first = schema.scheduleReview(now);
    expect(first).toEqual({ step: 0, dueAt: now + day });

    const second = schema.gradeReview(first, 'got', now + day);
    expect(second).toEqual({ step: 1, dueAt: now + day + 3 * day });
    const third = schema.gradeReview(second, 'got', now + 4 * day);
    expect(third).toEqual({ step: 2, dueAt: now + 4 * day + 7 * day });
    const fourth = schema.gradeReview(third, 'got', now + 11 * day);
    expect(fourth).toEqual({ step: 3, dueAt: now + 11 * day + 21 * day });
    const steady = schema.gradeReview(fourth, 'got', now + 32 * day);
    expect(steady).toEqual({ step: 3, dueAt: now + 32 * day + 21 * day });

    const missed = schema.gradeReview(fourth, 'missed', now + 40 * day);
    expect(missed).toEqual({ step: 0, dueAt: now + 40 * day + day });
    const againMissed = schema.gradeReview(first, 'missed', now);
    expect(againMissed).toEqual({ step: 0, dueAt: now + day });
  });

  it('computes the profile: solid at target, gaps below target, bridge for service-account, check-first on probe misconception', () => {
    const empty = { done: false, words: { 'service-account': 0, 'iam-role': 0, ingress: 0, 'ci-runner': 0, 'image-layer': 0 }, probeChecked: false, probeChoice: null };
    const blank = schema.computeProfile(empty, calibration);
    expect(blank.solid).toHaveLength(0);
    expect(blank.gaps).toHaveLength(5);
    expect(blank.checkFirst).toHaveLength(0);
    expect(blank.bridge?.id).toBe('service-account');

    const learned = {
      done: true,
      words: { 'service-account': 1, 'iam-role': 2, ingress: 2, 'ci-runner': 3, 'image-layer': 2 },
      probeChecked: true,
      probeChoice: 'misconception',
    };
    const afterWrongProbe = schema.computeProfile(learned, calibration);
    expect(afterWrongProbe.solid.map((word) => word.id)).toEqual(['ingress', 'ci-runner', 'image-layer']);
    expect(afterWrongProbe.gaps.map((word) => word.id)).toEqual(['service-account']);
    expect(afterWrongProbe.checkFirst.map((word) => word.id)).toEqual(['iam-role']);
    expect(afterWrongProbe.bridge?.id).toBe('service-account');
    expect(afterWrongProbe.bridge?.target).toBe(2);

    const afterRightProbe = schema.computeProfile({ ...learned, probeChoice: 'correct' }, calibration);
    expect(afterRightProbe.solid.map((word) => word.id)).toEqual(['iam-role', 'ingress', 'ci-runner', 'image-layer']);
    expect(afterRightProbe.checkFirst).toHaveLength(0);
    expect(afterRightProbe.gaps.map((word) => word.id)).toEqual(['service-account']);

    // Without a completed probe, the self-rating stands and nothing is flagged.
    const noProbe = schema.computeProfile({ ...learned, probeChecked: false, probeChoice: null }, calibration);
    expect(noProbe.checkFirst).toHaveLength(0);
    expect(noProbe.solid).toHaveLength(4);

    // Once the learner raises service-account to target, the bridge disappears.
    const bridged = schema.computeProfile({ ...learned, words: { ...learned.words, 'service-account': 2 } }, calibration);
    expect(bridged.bridge).toBeNull();
    expect(bridged.gaps).toHaveLength(0);
  });

  it('treats missing or out-of-range word levels as Never and keeps calibration words in content order', () => {
    const profile = schema.computeProfile({ words: { ingress: 99, 'ci-runner': 'Decide' } }, calibration);
    expect(profile.words.map((word) => word.id)).toEqual(['service-account', 'iam-role', 'ingress', 'ci-runner', 'image-layer']);
    expect(profile.words.find((word) => word.id === 'ingress')?.level).toBe(99);
    expect(profile.words.find((word) => word.id === 'ci-runner')?.level).toBe(0);
    expect(profile.words.find((word) => word.id === 'ingress')?.state).toBe('solid');
    expect(profile.bridge?.id).toBe('service-account');
    expect(schema.LEVELS.map((level) => level.short)).toEqual(['Never', 'Recognize', 'Explain', 'Use', 'Decide']);
  });

  it('derives display statuses for the live profile card: pending probe, shaky, solid and gap', () => {
    const words = { 'service-account': 1, 'iam-role': 2, ingress: 2, 'ci-runner': 3, 'image-layer': 2 };
    const checked = { done: false, words: { ...words }, probeChecked: false, probeChoice: null };
    const pending = schema.computeProfile(checked, calibration);
    const pendingWord = pending.words.find((word) => word.id === 'iam-role') as Json;
    expect(schema.profileWordStatus(pendingWord, checked)).toEqual({ cls: 'pending', label: 'Explain · to check' });
    expect(pending.solid.map((word) => word.id)).toContain('iam-role');
    expect(schema.profileWordStatus(pending.words.find((word) => word.id === 'ci-runner') as Json, checked)).toEqual({ cls: 'solid', label: 'Solid · Use' });
    expect(schema.profileWordStatus(pending.words.find((word) => word.id === 'service-account') as Json, checked)).toEqual({ cls: 'gap', label: 'Recognize · goal Explain' });

    const right = { ...checked, probeChecked: true, probeChoice: 'correct' };
    const rightWord = schema.computeProfile(right, calibration).words.find((word) => word.id === 'iam-role') as Json;
    expect(schema.profileWordStatus(rightWord, right)).toEqual({ cls: 'solid', label: 'Solid · Explain' });

    const wrong = { ...checked, probeChecked: true, probeChoice: 'misconception' };
    const wrongWord = schema.computeProfile(wrong, calibration).words.find((word) => word.id === 'iam-role') as Json;
    expect(schema.profileWordStatus(wrongWord, wrong)).toEqual({ cls: 'shaky', label: 'Shaky · check first' });
    // A probe word below target is an ordinary gap, never "to check".
    const low = { ...checked, words: { ...words, 'iam-role': 1 } };
    const lowWord = schema.computeProfile(low, calibration).words.find((word) => word.id === 'iam-role') as Json;
    expect(schema.profileWordStatus(lowWord, low)).toEqual({ cls: 'gap', label: 'Recognize · goal Explain' });
  });
});