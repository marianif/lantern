import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildPluginSkillBundle, parsePluginSkillFile, pluginSkillPreamble } from './pluginSkills';
import {
  PLUGIN_CATEGORIES,
  PLUGIN_ICON_NAMES,
  localPluginKind,
  parseLocalPluginManifest,
  permissionSummary,
  type PluginDefinition,
} from './plugins';

type Json = Record<string, any>;

function findRepoRoot(): string {
  const candidates = [
    path.resolve(process.cwd(), '..'),
    process.cwd(),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'plugins', 'gitdesk', 'plugin.json'))) return candidate;
  }
  throw new Error('Could not locate the repository root containing plugins/gitdesk/plugin.json');
}

const REPO_ROOT = findRepoRoot();
const PLUGIN_DIR = path.join(REPO_ROOT, 'plugins', 'gitdesk');
const readPluginFile = (...segments: string[]): string => readFileSync(path.join(PLUGIN_DIR, ...segments), 'utf8');
const parsedManifest = parseLocalPluginManifest(readPluginFile('plugin.json'));
if (parsedManifest.error || !parsedManifest.plugin) throw new Error('The real GitDesk manifest did not parse: ' + parsedManifest.error);
const plugin = parsedManifest.plugin as PluginDefinition;

const requireNode = createRequire(import.meta.url);
interface GitDeskLibApi {
  parseWorkflowSource(source: string): Json;
  parseCronField(expr: string, min: number, max: number, mapDow?: boolean): Set<number> | null;
  nextCron(expr: string, from: Date): Date | null;
  humanCron(expr: string): string;
  formatLocalTime(target: Date | string, timeZone?: string): string;
  formatDuration(seconds: number | null): string;
  formatRelative(iso: string, nowMs?: number): string;
  formatUpdated(elapsedSeconds: number): string;
  formatUntil(target: Date | string, nowMs?: number): string;
  formatNextExact(target: Date | string, nowMs?: number): string;
  statusInfo(item: { status?: string; conclusion?: string | null }): { label: string; kind: string; icon: string; spin: boolean };
  eventMeta(event: string): { label: string; cls: string };
  triggerSource(triggers: Json): string;
  triggerText(triggers: Json): string;
  defaultInputValues(inputs: Json[]): Record<string, string>;
  quoteArg(value: string): string;
  dispatchCommand(options: { file: string; repo: string; ref: string; inputs?: Json[]; values?: Record<string, string> }): string;
  validateDispatch(inputs: Json[], ref: string, values: Record<string, string>): string | null;
  contextLabel(run: Json): string;
  buildRunContext(run: Json, logText: string, maxChars?: number): string;
  normalizePrefs(raw: unknown): { version: number; view: string; workflowFilter: string; statusFilter: string };
  [key: string]: any;
}
const L = requireNode(path.join(PLUGIN_DIR, 'ui', 'lib.js')) as GitDeskLibApi;

const DEPLOY_WORKFLOW = [
  'name: Deploy site',
  'on:',
  '  workflow_dispatch:',
  '    inputs:',
  '      environment:',
  '        description: "Where to publish"',
  '        required: true',
  '        type: choice',
  '        default: preview',
  '        options:',
  '          - preview',
  '          - production',
  '      note:',
  '        description: Release note shown with the deployment',
  '        required: false',
  '        type: string',
  '      dry_run:',
  '        type: boolean',
  '        default: true',
  'permissions: {}',
].join('\n');

describe('gitdesk plugin manifest (real files)', () => {
  it('parses as a local UI plugin with the expected identity, license and version', () => {
    expect(parsedManifest.error).toBeUndefined();
    expect(plugin.source).toBe('local');
    expect(plugin.id).toBe('gitdesk');
    expect(plugin.name).toBe('GitDesk');
    expect(plugin.version).toBe('0.1.0');
    expect(plugin.license).toBe('MIT');
    expect(localPluginKind(plugin)).toBe('ui');
    expect(plugin.ui).toBe('ui/index.html');
    expect(plugin.entry).toBeUndefined();
    expect(existsSync(path.join(PLUGIN_DIR, 'ui', 'index.html'))).toBe(true);
    expect(plugin.category).toBe('Utility');
    expect(PLUGIN_CATEGORIES as readonly string[]).toContain(plugin.category);
    expect(plugin.icon).toBe('changes');
    expect(PLUGIN_ICON_NAMES as readonly string[]).toContain(plugin.icon);
    expect(readPluginFile('LICENSE')).toContain('The MIT License (MIT)');
  });

  it('declares only storage, GitHub and agent context — no repository access and no network', () => {
    expect(plugin.permissions.repository).toBe(false);
    expect(plugin.permissions.storage).toBe(true);
    expect(plugin.permissions.network).toEqual([]);
    expect(plugin.capabilities?.storage).toBe(true);
    expect(plugin.capabilities?.github).toBe(true);
    expect(plugin.capabilities?.agent).toBe(true);
    expect(plugin.capabilities?.workspace.read).toBe(false);
    expect(plugin.capabilities?.workspace.write).toBe(false);
    expect(plugin.skills).toEqual(['skills/gitdesk/SKILL.md']);
    expect(permissionSummary(plugin)).toBe('Plugin data · GitHub · Agent context · Agent instructions');
    expect(permissionSummary(plugin)).not.toContain('Local data');
    expect(permissionSummary(plugin)).not.toContain('Network');
    expect(permissionSummary(plugin)).not.toContain('Reads repo');
  });

  it('rejects a GitHub capability without a UI entry or with a non-boolean value', () => {
    const base = {
      id: 'notes-demo',
      name: 'Notes demo',
      category: 'Utility',
      icon: 'play',
      tagline: 'Demo plugin.',
      blocks: { title: 'Demo', lede: 'Demo', sections: [{ heading: 'Rows', rows: [{ title: 'Row', text: 'Text' }] }] },
    };
    expect(parseLocalPluginManifest(JSON.stringify(base)).plugin?.capabilities?.github).toBe(false);
    expect(parseLocalPluginManifest(JSON.stringify({ ...base, capabilities: { github: true } })).error).toContain('ui');
    const entryOnly = { ...base, ui: undefined, blocks: undefined, entry: 'main.js', capabilities: { github: true } };
    expect(parseLocalPluginManifest(JSON.stringify(entryOnly)).error).toContain('ui');
    const uiBase = { ...base, blocks: undefined, ui: 'ui/index.html' };
    expect(parseLocalPluginManifest(JSON.stringify({ ...uiBase, capabilities: { github: 'yes' } })).error).toContain('github');
    const ok = parseLocalPluginManifest(JSON.stringify({ ...uiBase, capabilities: { github: true } }));
    expect(ok.error).toBeUndefined();
    expect(ok.plugin?.capabilities).toEqual({ storage: false, workspace: { read: false, write: false }, github: true, agent: false });
    expect(ok.plugin && permissionSummary(ok.plugin)).toBe('Reads repo · GitHub');
  });

  it('ships a valid skill file and a CSP-friendly UI entry (no inline scripts)', () => {
    const skillText = readPluginFile('skills', 'gitdesk', 'SKILL.md');
    const parsedSkill = parsePluginSkillFile('skills/gitdesk/SKILL.md', skillText);
    expect(parsedSkill.error).toBeUndefined();
    expect(parsedSkill.skill?.name).toBe('gitdesk');
    expect(new TextEncoder().encode(skillText).length).toBeLessThanOrEqual(8 * 1024);
    const bundle = buildPluginSkillBundle({ id: 'gitdesk', name: 'GitDesk', version: '0.1.0' }, [{ path: 'skills/gitdesk/SKILL.md', text: skillText }]);
    expect(bundle.error).toBeUndefined();
    const preamble = pluginSkillPreamble(bundle.bundle!);
    expect(preamble).toContain('[Lantern plugin guidance · GitDesk v0.1.0]');
    expect(preamble).toContain('--- skill: gitdesk ---');
    expect(skillText).toContain('never claim');
    const html = readPluginFile('ui', 'index.html');
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(html).toMatch(/<script src="lib\.js"><\/script>\s*<script src="app\.js"><\/script>/);
    expect(html).toContain('rel="stylesheet" href="gitdesk.css"');
    const appJs = readPluginFile('ui', 'app.js');
    for (const method of ['github.status', 'github.workflows', 'github.runs', 'github.run', 'github.log', 'github.dispatch', 'github.rerun', 'github.cancel', 'github.openRun', 'github.pulls', 'github.pull', 'github.issues', 'github.issue', 'github.branches', 'github.openPath']) {
      expect(appJs).toContain("'" + method.slice('github.'.length) + "'");
    }
    expect(appJs).toContain("agent.attachContext");
    expect(appJs).toContain("agent.useSkill");
  });
});

describe('gitdesk workflow trigger parser (lib.js)', () => {
  it('reads the real Auto queue workflow: daily cron and workflow_dispatch, no inputs', () => {
    const source = readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'auto-queue.yml'), 'utf8');
    const t = L.parseWorkflowSource(source);
    expect(t.parsed).toBe(true);
    expect(t.schedules).toEqual(['0 22 * * *']);
    expect(t.dispatch.enabled).toBe(true);
    expect(t.dispatch.inputs).toEqual([]);
    expect(t.push).toBe(false);
    expect(t.pullRequest).toBe(false);
    expect(t.events).toContain('workflow_dispatch');
  });

  it('reads the real Spec audit workflow: push and pull_request only, no dispatch', () => {
    const source = readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'spec-audit.yml'), 'utf8');
    const t = L.parseWorkflowSource(source);
    expect(t.parsed).toBe(true);
    expect(t.schedules).toEqual([]);
    expect(t.dispatch.enabled).toBe(false);
    expect(t.push).toBe(true);
    expect(t.pullRequest).toBe(true);
    expect(L.triggerText(t)).toBe('Runs on push and pull request');
  });

  it('parses workflow_dispatch inputs: choice, string, boolean, required and defaults', () => {
    const t = L.parseWorkflowSource(DEPLOY_WORKFLOW);
    expect(t.dispatch.enabled).toBe(true);
    expect(t.dispatch.inputs).toHaveLength(3);
    expect(t.dispatch.inputs[0]).toMatchObject({ name: 'environment', description: 'Where to publish', required: true, type: 'choice', default: 'preview', options: ['preview', 'production'] });
    expect(t.dispatch.inputs[1]).toMatchObject({ name: 'note', required: false, type: 'string', default: '' });
    expect(t.dispatch.inputs[2]).toMatchObject({ name: 'dry_run', type: 'boolean', default: 'true' });
    expect(L.triggerText(t)).toBe('Manual only');
  });

  it('handles inline lists, list form and missing or malformed sources without guessing', () => {
    expect(L.parseWorkflowSource('name: Inline\non: [push, workflow_dispatch]\n').dispatch.enabled).toBe(true);
    const listed = L.parseWorkflowSource('name: List\non:\n  - push\n  - workflow_dispatch\n');
    expect(listed.push).toBe(true);
    expect(listed.dispatch.enabled).toBe(true);
    const none = L.parseWorkflowSource('name: None\njobs:\n  workflow_dispatch:\n    runs-on: ubuntu-latest\n');
    expect(none.parsed).toBe(false);
    expect(none.dispatch.enabled).toBe(false);
    expect(L.triggerText(none)).toBe("Triggers couldn't be read");
    expect(L.parseWorkflowSource('').parsed).toBe(false);
    expect(L.parseWorkflowSource('name: Comment\non:\n  push: # workflow_dispatch later\n').dispatch.enabled).toBe(false);
    expect(L.parseWorkflowSource('name: Quoted\non:\n  schedule:\n    - cron: "*/15 * * * *"\n').schedules).toEqual(['*/15 * * * *']);
  });
});

describe('gitdesk cron and formatting (lib.js)', () => {
  it('computes the next UTC run and its human label', () => {
    expect(L.humanCron('0 22 * * *')).toBe('Every day at 22:00 UTC');
    expect(L.humanCron('*/15 * * * *')).toContain('Cron */15 * * * *');
    const sameDay = L.nextCron('0 22 * * *', new Date('2026-12-27T12:00:00Z'));
    expect(sameDay?.toISOString()).toBe('2026-12-27T22:00:00.000Z');
    const nextDay = L.nextCron('0 22 * * *', new Date('2026-12-27T22:00:00Z'));
    expect(nextDay?.toISOString()).toBe('2026-12-28T22:00:00.000Z');
    expect(L.nextCron('0 22 * * *', new Date('2026-12-31T23:00:00Z'))?.toISOString()).toBe('2027-01-01T22:00:00.000Z');
    expect(L.nextCron('not a cron', new Date('2026-12-27T12:00:00Z'))).toBeNull();
    expect(L.nextCron('61 22 * * *', new Date('2026-12-27T12:00:00Z'))).toBeNull();
    expect(L.formatLocalTime(new Date('2026-12-27T22:00:00Z'), 'Europe/Rome')).toBe('23:00 CET');
  });

  it('formats durations, relative times and countdowns', () => {
    expect(L.formatDuration(12)).toBe('12s');
    expect(L.formatDuration(146)).toBe('2m 26s');
    expect(L.formatDuration(482)).toBe('8m 2s');
    expect(L.formatDuration(3720)).toBe('1h 2m');
    const now = Date.parse('2026-12-27T16:00:00Z');
    expect(L.formatRelative(new Date(now - 20 * 1000).toISOString(), now)).toBe('just now');
    expect(L.formatRelative(new Date(now - 5 * 60 * 1000).toISOString(), now)).toBe('5 min ago');
    expect(L.formatRelative(new Date(now - 170 * 60 * 1000).toISOString(), now)).toBe('2 h 50 min ago');
    expect(L.formatRelative(new Date(now - 26 * 3600 * 1000).toISOString(), now)).toBe('yesterday');
    expect(L.formatUpdated(4)).toBe('just now');
    expect(L.formatUpdated(26)).toBe('26 s ago');
    expect(L.formatUpdated(125)).toBe('2 min ago');
    expect(L.formatUntil(new Date(now + 90 * 1000), now)).toBe('in 2 min');
    expect(L.formatUntil(new Date(now + 3 * 3600 * 1000 + 60000), now)).toBe('in 3 h 1 min');
    expect(L.formatNextExact(new Date(now + 60 * 1000), now)).toMatch(/^Today at \d{2}:\d{2}$/);
  });

  it('normalizes run and step statuses and event labels', () => {
    expect(L.statusInfo({ status: 'completed', conclusion: 'success' })).toMatchObject({ label: 'Passed', kind: 'ok', icon: 'checkCircle' });
    expect(L.statusInfo({ status: 'completed', conclusion: 'failure' })).toMatchObject({ label: 'Failed', kind: 'bad', icon: 'xCircle' });
    expect(L.statusInfo({ status: 'in_progress', conclusion: null })).toMatchObject({ label: 'In progress', kind: 'run', spin: true });
    expect(L.statusInfo({ status: 'queued', conclusion: null })).toMatchObject({ label: 'Queued', kind: 'neutral' });
    expect(L.statusInfo({ status: 'completed', conclusion: 'cancelled' })).toMatchObject({ label: 'Cancelled', kind: 'neutral' });
    expect(L.eventMeta('workflow_dispatch')).toEqual({ label: 'Manual', cls: 'manual' });
    expect(L.eventMeta('schedule')).toEqual({ label: 'Schedule', cls: 'schedule' });
    expect(L.eventMeta('pull_request')).toEqual({ label: 'Pull request', cls: '' });
  });
});

describe('gitdesk dispatch helpers (lib.js)', () => {
  const deployInputs = L.parseWorkflowSource(DEPLOY_WORKFLOW).dispatch.inputs as Json[];

  it('builds the exact gh command and only adds inputs that differ from their defaults', () => {
    expect(L.dispatchCommand({ file: 'auto-queue.yml', repo: 'marianif/lantern', ref: 'main', inputs: [], values: {} })).toBe('gh workflow run auto-queue.yml --ref main -R marianif/lantern');
    const defaults = L.defaultInputValues(deployInputs);
    expect(defaults).toEqual({ environment: 'preview', note: '', dry_run: 'true' });
    expect(L.dispatchCommand({ file: 'deploy-site.yml', repo: 'marianif/lantern', ref: 'main', inputs: deployInputs, values: defaults })).toBe('gh workflow run deploy-site.yml --ref main -R marianif/lantern');
    const changed = L.dispatchCommand({ file: 'deploy-site.yml', repo: 'marianif/lantern', ref: 'feature/demo', inputs: deployInputs, values: { ...defaults, environment: 'production', note: 'Spring release' } });
    expect(changed).toBe("gh workflow run deploy-site.yml --ref feature/demo -R marianif/lantern \\\n  -f environment=production \\\n  -f note='Spring release'");
    expect(L.quoteArg('a b')).toBe("'a b'");
  });

  it('validates refs and workflow inputs before calling the host', () => {
    expect(L.validateDispatch(deployInputs, 'main', { environment: 'production', note: '', dry_run: 'false' })).toBeNull();
    expect(L.validateDispatch(deployInputs, '--bad ref', { environment: 'preview' })).toContain('branch or tag');
    expect(L.validateDispatch(deployInputs, 'a..b', { environment: 'preview' })).toContain('branch or tag');
    expect(L.validateDispatch(deployInputs, 'main', { environment: '' })).toBe("'environment' is required.");
    expect(L.validateDispatch(deployInputs, 'main', { environment: 'staging' })).toContain('listed options');
    expect(L.validateDispatch(deployInputs, 'main', { environment: 'preview', dry_run: 'maybe' })).toContain('true or false');
    expect(L.validateDispatch([{ name: 'note', type: 'string', required: false, default: '' }], 'main', { note: 'x'.repeat(1025) })).toContain('too long');
  });
});

describe('gitdesk Agent context and stored preferences (lib.js)', () => {
  const run = {
    id: '52103121041', runNumber: 56, workflowName: 'Auto queue', title: 'Auto queue', event: 'workflow_dispatch', branch: 'main', sha: '2f3a9c1f4b', status: 'completed', conclusion: 'failure',
    jobs: [{ id: '3101', name: 'auto-queue', status: 'completed', conclusion: 'failure', steps: [
      { number: 1, name: 'Set up job', status: 'completed', conclusion: 'success' },
      { number: 6, name: 'Run Auto queue', status: 'completed', conclusion: 'failure' },
    ] }],
  };

  it('labels and bounds the attached run excerpt', () => {
    expect(L.contextLabel(run)).toBe('GitHub run · Auto queue #56');
    const log = Array.from({ length: 400 }, (_, index) => 'line ' + index + ' ' + 'x'.repeat(30)).join('\n');
    const text = L.buildRunContext(run, log);
    expect(text.length).toBeLessThanOrEqual(5500);
    expect(text).toContain('Workflow: Auto queue');
    expect(text).toContain('Run: #56 — Auto queue');
    expect(text).toContain('Failed job: auto-queue');
    expect(text).toContain('Failed step: Run Auto queue');
    expect(text).toContain('Log excerpt (last 120 lines):');
    expect(text).toContain('line 399');
    expect(text).not.toContain('line 0 ');
    const noLog = L.buildRunContext(run, '');
    expect(noLog).not.toContain('Log excerpt');
    expect(L.buildRunContext(run, 'error: boom', 120).length).toBeLessThanOrEqual(120);
  });

  it('builds bounded pull request and issue excerpts for the Agent', () => {
    const pull = { number: 4, title: 'Lume: Dockerfile lab notes', state: 'open', isDraft: false, autoQueue: false, author: 'marianif', headRefName: 'docs/lume-devops-notes', baseRefName: 'main', mergeable: 'mergeable', reviewDecision: 'changes_requested', labels: ['docs'], changedFiles: 2, additions: 42, deletions: 3, commitsCount: 2, commentsCount: 1, checks: [{ name: 'Docs links', status: 'completed', conclusion: 'failure' }], body: 'B'.repeat(3000) };
    const pullText = L.buildPullContext(pull);
    expect(pullText).toContain('Pull request #4: Lume: Dockerfile lab notes');
    expect(pullText).toContain('Branch: docs/lume-devops-notes -> main');
    expect(pullText).toContain('- Docs links: completed / failure');
    expect(pullText.length).toBeLessThanOrEqual(5500);
    const issue = { number: 12, title: 'Rust tests slow on a cold cache', state: 'open', author: 'marianif', labels: ['performance'], commentsCount: 3, body: 'C'.repeat(3000) };
    const issueText = L.buildIssueContext(issue);
    expect(issueText).toContain('Issue #12: Rust tests slow on a cold cache');
    expect(issueText).toContain('Comments: 3');
    expect(issueText.length).toBeLessThanOrEqual(5500);
  });

  it('normalizes stored UI preferences and falls back on invalid values', () => {
    expect(L.normalizePrefs(null)).toEqual({ version: 1, view: 'overview', workflowFilter: 'all', statusFilter: 'all' });
    expect(L.normalizePrefs({ view: 'schedules', workflowFilter: 'auto-queue.yml', statusFilter: 'failed', version: 99 })).toEqual({ version: 1, view: 'schedules', workflowFilter: 'auto-queue.yml', statusFilter: 'failed' });
    expect(L.normalizePrefs({ view: 'other', workflowFilter: '../secret.yml', statusFilter: 'bogus' })).toEqual({ version: 1, view: 'overview', workflowFilter: 'all', statusFilter: 'all' });
    expect(L.normalizePrefs({ view: 'pulls' }).view).toBe('pulls');
    expect(L.normalizePrefs({ view: 'issues' }).view).toBe('issues');
  });
});