#!/usr/bin/env node
'use strict';

/*
 * GitDesk browser smoke (Playwright + Vite dev bridge + fake gh).
 *
 * Starts Vite with a throwaway cwd, creates a throwaway git repository with real
 * Auto queue / Spec audit workflows plus an illustrative Deploy site workflow,
 * points LANTERN_GH_BIN at a fake gh script that records argv and serves fixture
 * data, installs plugins/gitdesk and drives the real host + plugin surface:
 *   runs + failed log → cancel/re-run → filters → schedules → dispatch (plain and
 *   with inputs) → validation → Explain with Agent → setup states → host theme.
 *
 * Usage:
 *   node scripts/smoke/gitdesk-smoke.cjs [--keep] [--headed]
 */

const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const APP_DIR = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(APP_DIR, '..');
const PLUGIN_DIR = path.join(REPO_ROOT, 'plugins', 'gitdesk');
const KEEP = process.argv.includes('--keep');
const HEADED = process.argv.includes('--headed');
const REPO_NAME = 'marianif/lantern';

function loadPlaywright() {
  const tried = [];
  const candidates = ['playwright'];
  for (const dir of (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)) candidates.push(path.join(dir, 'playwright'));
  candidates.push(path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'playwright'));
  candidates.push('/Users/marianif/.nvm/versions/node/v24.24.0/lib/node_modules/playwright');
  for (const candidate of candidates) {
    try { return require(candidate); } catch (error) { tried.push(candidate); }
  }
  console.error('Playwright is not installed for this Node runtime.');
  console.error('Tried: ' + tried.join(', '));
  process.exit(2);
}
const { chromium } = loadPlaywright();

const active = { vite: null, tempRoot: null, browser: null };
let cleanedUp = false;
function cleanupSync(exitCode) {
  if (cleanedUp) return;
  cleanedUp = true;
  try { if (active.browser) active.browser.close().catch(() => undefined); } catch (error) { /* ignore */ }
  try { if (active.vite && active.vite.exitCode === null) active.vite.kill('SIGKILL'); } catch (error) { /* ignore */ }
  if (active.tempRoot && !KEEP) {
    try { fs.rmSync(active.tempRoot, { recursive: true, force: true }); } catch (error) { /* ignore */ }
  }
  if (exitCode !== undefined) process.exit(exitCode);
}
process.once('SIGINT', () => cleanupSync(130));
process.once('SIGTERM', () => cleanupSync(143));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function assertEq(actual, expected, message) {
  if (actual !== expected) throw new Error((message || 'value') + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
async function waitFor(fn, label, timeout = 8000, interval = 80) {
  const started = Date.now();
  let lastError = null;
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
      lastError = null;
    } catch (error) { lastError = error; }
    if (Date.now() - started > timeout) throw new Error('Timed out waiting for ' + label + (lastError ? ' (' + lastError.message + ')' : ''));
    await sleep(interval);
  }
}
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}
function git(cwd, args) {
  execFileSync('git', ['-c', 'user.name=GitDesk Smoke', '-c', 'user.email=smoke@example.invalid', ...args], { cwd, stdio: 'ignore' });
}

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
  'permissions: {}',
  'jobs:',
  '  deploy:',
  '    runs-on: ubuntu-latest',
  '    steps:',
  '      - run: echo deploy',
].join('\n') + '\n';

function buildState(now) {
  const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  const step = (number, name, conclusion, startedMinAgo, durationSec) => ({
    number, name, status: 'completed', conclusion,
    startedAt: iso(startedMinAgo), completedAt: new Date(now - startedMinAgo * 60000 + (durationSec || 1) * 1000).toISOString(),
  });
  const autoSteps = () => [
    step(1, 'Set up job', 'success', 170, 2), step(2, 'Run actions/checkout@v4', 'success', 170, 3),
    step(3, 'Run actions/setup-node@v4', 'success', 170, 4), step(4, 'Install dependencies', 'success', 169, 20),
    step(5, 'Install pinned OpenCode', 'success', 169, 12), step(6, 'Run Auto queue', 'success', 168, 438),
    step(7, 'Complete job', 'success', 160, 2),
  ];
  const auditSteps = () => [
    step(1, 'Set up job', 'success', 26, 1), step(2, 'Run actions/checkout@v4', 'success', 26, 1),
    step(3, 'Run actions/setup-node@v4', 'success', 26, 2), step(4, 'Run spec audit', 'success', 26, 1),
    step(5, 'Post Run actions/checkout@v4', 'success', 26, 1), step(6, 'Complete job', 'success', 26, 1),
  ];
  const deploySteps = () => [
    step(1, 'Set up job', 'success', 2900, 2), step(2, 'Run actions/checkout@v4', 'success', 2900, 2),
    step(3, 'Deploy to Cloudflare Pages', 'success', 2899, 11),
  ];
  const failedAutoSteps = () => [
    step(1, 'Set up job', 'success', 181, 2), step(2, 'Run actions/checkout@v4', 'success', 181, 3),
    step(3, 'Run actions/setup-node@v4', 'success', 181, 4), step(4, 'Install dependencies', 'success', 180, 20),
    step(5, 'Install pinned OpenCode', 'success', 180, 12), step(6, 'Run Auto queue', 'failure', 179, 104),
  ];
  const job = (id, name, conclusion, steps) => ({ databaseId: id, name, status: 'completed', conclusion, startedAt: steps[0].startedAt, completedAt: steps[steps.length - 1].completedAt, steps, url: 'https://github.com/' + REPO_NAME + '/actions/runs/x/job/' + id });
  const runBase = (overrides) => Object.assign({
    conclusion: 'success', event: 'push', headBranch: 'main', headSha: '61dc89faac30f9c772e294689bd2788750e27bf', attempt: 1,
    url: 'https://github.com/' + REPO_NAME + '/actions/runs/' + overrides.databaseId, jobs: [],
  }, overrides);
  const inProgressSteps = [
    step(1, 'Set up job', 'success', 5, 2), step(2, 'Run actions/checkout@v4', 'success', 5, 3),
    step(3, 'Run actions/setup-node@v4', 'success', 5, 4), step(4, 'Install dependencies', 'success', 5, 20),
    step(5, 'Install pinned OpenCode', 'success', 4, 12),
    { number: 6, name: 'Run Auto queue', status: 'in_progress', conclusion: '', startedAt: iso(3), completedAt: '' },
  ];
  return {
    auth: 'ok',
    repo: 'ok',
    nextRunNumber: 2000,
    workflows: [
      { id: 470238140, name: 'Auto queue', file: 'auto-queue.yml', path: '.github/workflows/auto-queue.yml', dispatch: true },
      { id: 470344207, name: 'Spec audit', file: 'spec-audit.yml', path: '.github/workflows/spec-audit.yml', dispatch: false },
      { id: 470991205, name: 'Deploy site', file: 'deploy-site.yml', path: '.github/workflows/deploy-site.yml', dispatch: true },
    ],
    runs: [
      runBase({
        databaseId: 52120448801, number: 58, workflowName: 'Auto queue', displayTitle: 'Auto queue', event: 'schedule',
        headSha: '61dc89faac30f9c772e294689bd2788750e27bf', status: 'in_progress', conclusion: '',
        createdAt: iso(5), startedAt: iso(5), updatedAt: iso(1),
        jobs: [{ databaseId: 161150037360, name: 'auto-queue', status: 'in_progress', conclusion: '', startedAt: iso(5), completedAt: '', steps: inProgressSteps }],
      }),
      runBase({
        databaseId: 52116131868, number: 131, workflowName: 'Spec audit', displayTitle: 'spec(lume): queue curated content harness and six curated paths',
        event: 'push', status: 'completed', createdAt: iso(26), startedAt: iso(26), updatedAt: iso(26),
        jobs: [job(161150037361, 'audit', 'success', auditSteps())],
      }),
      runBase({
        databaseId: 52103470236, number: 57, workflowName: 'Auto queue', displayTitle: 'Auto queue', event: 'workflow_dispatch',
        status: 'completed', createdAt: iso(170), startedAt: iso(170), updatedAt: iso(162),
        jobs: [job(161150037362, 'auto-queue', 'success', autoSteps())],
      }),
      runBase({
        databaseId: 52103121041, number: 56, workflowName: 'Auto queue', displayTitle: 'Auto queue', event: 'workflow_dispatch',
        status: 'completed', conclusion: 'failure', createdAt: iso(181), startedAt: iso(181), updatedAt: iso(179),
        jobs: [job(161150037363, 'auto-queue', 'failure', failedAutoSteps())],
      }),
      runBase({
        databaseId: 51900334420, number: 12, workflowName: 'Deploy site', displayTitle: 'Deploy site', event: 'workflow_dispatch',
        status: 'completed', createdAt: iso(2900), startedAt: iso(2900), updatedAt: iso(2899),
        jobs: [job(161150037364, 'deploy', 'success', deploySteps())],
      }),
    ],
  };
}

function fakeGhSource(stateFile, argvLog) {
  return [
    "const fs = require('node:fs');",
    'const STATE_FILE = ' + JSON.stringify(stateFile) + ';',
    'const ARGV_LOG = ' + JSON.stringify(argvLog) + ';',
    'function readState() { return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); }',
    'function writeState(state) { fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)); }',
    'function fail(message) { process.stderr.write(message + "\\n"); process.exit(1); }',
    'const args = process.argv.slice(2);',
    'fs.appendFileSync(ARGV_LOG, JSON.stringify(args) + "\\n");',
    'const state = readState();',
    'function flag(name) { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : null; }',
    'if (args[0] === "auth" && args[1] === "status") {',
    '  if (state.auth !== "ok") fail("You are not logged into any GitHub hosts. Run gh auth login to authenticate.");',
    '  process.stdout.write(JSON.stringify({ hosts: { "github.com": [{ state: "success", active: true, host: "github.com", login: "marianif", tokenSource: "keyring", scopes: "repo, workflow" }] } }));',
    '  process.exit(0);',
    '}',
    'if (args[0] === "repo" && args[1] === "view") {',
    '  if (state.repo === "none") fail("none of the git remotes configured for this repository point to a known GitHub host.");',
    '  process.stdout.write(JSON.stringify({ defaultBranchRef: { name: "main" }, nameWithOwner: "marianif/lantern", url: "https://github.com/marianif/lantern" }));',
    '  process.exit(0);',
    '}',
    'if (args[0] === "workflow" && args[1] === "list") {',
    '  process.stdout.write(JSON.stringify(state.workflows.map((w) => ({ id: w.id, name: w.name, path: w.path, state: "active" }))));',
    '  process.exit(0);',
    '}',
    'if (args[0] === "workflow" && args[1] === "run") {',
    '  const file = args[2]; const wf = state.workflows.find((w) => w.file === file);',
    '  if (!wf) fail("could not find any workflow named " + file);',
    '  if (!wf.dispatch) fail("workflow " + file + " does not have a workflow_dispatch trigger");',
    '  const ref = flag("--ref") || "main"; const stamp = new Date().toISOString();',
    '  const pairs = []; for (let i = 0; i < args.length; i += 1) if (args[i] === "-f" && args[i + 1]) pairs.push(args[i + 1]);',
    '  state.nextRunNumber = (state.nextRunNumber || 2000) + 1;',
    '  const id = 80000000000 + state.nextRunNumber;',
    '  const max = state.runs.filter((r) => r.workflowName === wf.name).reduce((m, r) => Math.max(m, r.number || 0), 0);',
    '  state.runs.unshift({ databaseId: id, number: max + 1, workflowName: wf.name, displayTitle: wf.name, event: "workflow_dispatch", headBranch: ref, headSha: "abc1234def5678", status: "queued", conclusion: "", createdAt: stamp, startedAt: "", updatedAt: stamp, url: "https://github.com/marianif/lantern/actions/runs/" + id, attempt: 1, jobs: [], inputs: pairs });',
    '  writeState(state); process.stdout.write("Created workflow_dispatch event for " + file); process.exit(0);',
    '}',
    'if (args[0] === "run" && args[1] === "list") {',
    '  const limit = Number(flag("--limit") || 30); const wfArg = flag("--workflow"); let runs = state.runs.slice();',
    '  if (wfArg) { const wf = state.workflows.find((w) => w.file === wfArg || w.name === wfArg); runs = runs.filter((r) => r.workflowName === (wf ? wf.name : wfArg)); }',
    '  process.stdout.write(JSON.stringify(runs.slice(0, limit))); process.exit(0);',
    '}',
    'if (args[0] === "run" && args[1] === "view") {',
    '  const id = Number(args[2]); const run = state.runs.find((r) => r.databaseId === id); if (!run) fail("run " + args[2] + " not found");',
    '  const logMode = args.includes("--log") || args.includes("--log-failed");',
    '  if (logMode) {',
    '    if (run.status !== "completed") fail("run " + run.databaseId + " is still in progress");',
    '    if (run.conclusion === "failure") process.stdout.write("auto-queue\\tRun Auto queue\\t[auto-queue] starting opencode run\\nError: Auto queue stopped at the verification gate for spec 0091-lume-curated-content-harness.md\\nauto-queue\\tRun Auto queue\\tError: Process completed with exit code 1.\\n");',
    '    else if (run.conclusion === "cancelled") process.stdout.write("auto-queue\\tRun Auto queue\\tThe operation was canceled.\\n");',
    '    else process.stdout.write("audit\\tRun spec audit\\t$ node scripts/spec-audit.mjs --strict\\nspec-audit: 0 warnings, 0 errors\\n");',
    '    process.exit(0);',
    '  }',
    '  process.stdout.write(JSON.stringify(run)); process.exit(0);',
    '}',
    'if (args[0] === "run" && args[1] === "rerun") {',
    '  const id = Number(args[2]); const run = state.runs.find((r) => r.databaseId === id); if (!run) fail("run " + args[2] + " not found");',
    '  run.status = "queued"; run.conclusion = ""; run.attempt = (run.attempt || 1) + 1; run.updatedAt = new Date().toISOString(); run.jobs = [];',
    '  writeState(state); process.stdout.write("Requested rerun"); process.exit(0);',
    '}',
    'if (args[0] === "run" && args[1] === "cancel") {',
    '  const id = Number(args[2]); const run = state.runs.find((r) => r.databaseId === id); if (!run) fail("run " + args[2] + " not found");',
    '  run.status = "completed"; run.conclusion = "cancelled"; run.updatedAt = new Date().toISOString();',
    '  (run.jobs || []).forEach((j) => { j.status = "completed"; j.conclusion = "cancelled"; (j.steps || []).forEach((s) => { if (s.status !== "completed") { s.status = "completed"; s.conclusion = "cancelled"; } }); });',
    '  writeState(state); process.stdout.write("Requested cancel"); process.exit(0);',
    '}',
    'if (args[0] === "pr" && args[1] === "list") {',
    '  const stateArg = flag("--state") || "open"; const limit = Number(flag("--limit") || 30); const stamp = new Date().toISOString();',
    '  let prs = [',
    '    { number: 3, title: "Auto queue — 2026-12-28", state: "OPEN", isDraft: false, author: { login: "github-actions[bot]", is_bot: true }, headRefName: "auto/2026-12-28", baseRefName: "main", mergeable: "MERGEABLE", reviewDecision: "", updatedAt: stamp, url: "https://github.com/marianif/lantern/pull/3", labels: [], statusCheckRollup: [{ __typename: "CheckRun", name: "Spec audit", status: "COMPLETED", conclusion: "SUCCESS" }] },',
    '    { number: 4, title: "Lume: Dockerfile lab notes", state: "OPEN", isDraft: false, author: { login: "marianif", is_bot: false }, headRefName: "docs/lume-devops-notes", baseRefName: "main", mergeable: "MERGEABLE", reviewDecision: "CHANGES_REQUESTED", updatedAt: stamp, url: "https://github.com/marianif/lantern/pull/4", labels: [{ name: "docs" }], statusCheckRollup: [{ __typename: "CheckRun", name: "Spec audit", status: "COMPLETED", conclusion: "SUCCESS" }, { __typename: "CheckRun", name: "Docs links", status: "COMPLETED", conclusion: "FAILURE" }] },',
    '    { number: 2, title: "Auto queue — 2026-12-27", state: "MERGED", isDraft: false, author: { login: "github-actions[bot]", is_bot: true }, headRefName: "auto/2026-12-27", baseRefName: "main", mergeable: "MERGEABLE", reviewDecision: "", updatedAt: stamp, url: "https://github.com/marianif/lantern/pull/2", labels: [], statusCheckRollup: [{ __typename: "CheckRun", name: "Spec audit", status: "COMPLETED", conclusion: "SUCCESS" }] }',
    '  ];',
    '  if (stateArg === "open") prs = prs.filter((p) => p.state === "OPEN");',
    '  if (stateArg === "closed") prs = prs.filter((p) => p.state !== "OPEN");',
    '  process.stdout.write(JSON.stringify(prs.slice(0, limit))); process.exit(0);',
    '}',
    'if (args[0] === "pr" && args[1] === "view") {',
    '  const stamp = new Date().toISOString(); const base = { isDraft: false, baseRefName: "main", mergeable: "MERGEABLE", updatedAt: stamp, labels: [], body: "Fixture body for the GitDesk smoke.", additions: 12, deletions: 3, changedFiles: 2, comments: [], commits: [{ oid: "a" }, { oid: "b" }] };',
    '  const prs = {',
    '    3: Object.assign({}, base, { number: 3, title: "Auto queue — 2026-12-28", state: "OPEN", author: { login: "github-actions[bot]", is_bot: true }, headRefName: "auto/2026-12-28", url: "https://github.com/marianif/lantern/pull/3", reviewDecision: "APPROVED", statusCheckRollup: [{ __typename: "CheckRun", name: "Spec audit", status: "COMPLETED", conclusion: "SUCCESS" }] }),',
    '    4: Object.assign({}, base, { number: 4, title: "Lume: Dockerfile lab notes", state: "OPEN", author: { login: "marianif", is_bot: false }, headRefName: "docs/lume-devops-notes", url: "https://github.com/marianif/lantern/pull/4", reviewDecision: "CHANGES_REQUESTED", labels: [{ name: "docs" }], statusCheckRollup: [{ __typename: "CheckRun", name: "Spec audit", status: "COMPLETED", conclusion: "SUCCESS" }, { __typename: "CheckRun", name: "Docs links", status: "COMPLETED", conclusion: "FAILURE" }] }),',
    '    2: Object.assign({}, base, { number: 2, title: "Auto queue — 2026-12-27", state: "MERGED", author: { login: "github-actions[bot]", is_bot: true }, headRefName: "auto/2026-12-27", url: "https://github.com/marianif/lantern/pull/2", reviewDecision: "", statusCheckRollup: [{ __typename: "CheckRun", name: "Spec audit", status: "COMPLETED", conclusion: "SUCCESS" }] })',
    '  };',
    '  const pr = prs[Number(args[2])]; if (!pr) fail("Could not resolve to a PullRequest with the number of " + args[2]);',
    '  process.stdout.write(JSON.stringify(pr)); process.exit(0);',
    '}',
    'if (args[0] === "issue" && args[1] === "list") {',
    '  const stateArg = flag("--state") || "open"; const limit = Number(flag("--limit") || 30); const stamp = new Date().toISOString();',
    '  let issues = [',
    '    { number: 12, title: "Rust tests slow on a cold cache", state: "OPEN", author: { login: "marianif" }, labels: [{ name: "performance" }], comments: [{}, {}, {}], updatedAt: stamp, url: "https://github.com/marianif/lantern/issues/12" },',
    '    { number: 9, title: "Docs: explain the Auto queue schedule", state: "CLOSED", author: { login: "marianif" }, labels: [{ name: "docs" }], comments: [], updatedAt: stamp, url: "https://github.com/marianif/lantern/issues/9" }',
    '  ];',
    '  if (stateArg === "open") issues = issues.filter((i) => i.state === "OPEN");',
    '  if (stateArg === "closed") issues = issues.filter((i) => i.state !== "OPEN");',
    '  process.stdout.write(JSON.stringify(issues.slice(0, limit))); process.exit(0);',
    '}',
    'if (args[0] === "issue" && args[1] === "view") {',
    '  const stamp = new Date().toISOString(); const issues = {',
    '    12: { number: 12, title: "Rust tests slow on a cold cache", state: "OPEN", author: { login: "marianif" }, labels: [{ name: "performance" }], comments: [{}, {}, {}], updatedAt: stamp, url: "https://github.com/marianif/lantern/issues/12", body: "Fixture issue body from gh." },',
    '    9: { number: 9, title: "Docs: explain the Auto queue schedule", state: "CLOSED", author: { login: "marianif" }, labels: [{ name: "docs" }], comments: [], updatedAt: stamp, url: "https://github.com/marianif/lantern/issues/9", body: "Closed fixture issue." }',
    '  };',
    '  const issue = issues[Number(args[2])]; if (!issue) fail("Could not resolve to an Issue with the number of " + args[2]);',
    '  process.stdout.write(JSON.stringify(issue)); process.exit(0);',
    '}',
    'if (args[0] === "api" && String(args[1] || "").includes("/branches")) {',
    '  const stamp = new Date().toISOString();',
    '  process.stdout.write(JSON.stringify([',
    '    { name: "main", protected: true, commit: { sha: "fd8a709", commit: { message: "Merge pull request #2 from marianif/auto/2026-12-27", committer: { date: stamp } } } },',
    '    { name: "auto/2026-12-28", protected: false, commit: { sha: "c318f54", commit: { message: "spec(0098): verified by auto queue", committer: { date: stamp } } } }',
    '  ])); process.exit(0);',
    '}',
    'fail("unexpected gh command: " + args.join(" "));',
  ].join('\n') + '\n';
}

async function main() {
  assert(fs.existsSync(path.join(PLUGIN_DIR, 'plugin.json')), 'GitDesk plugin not found at ' + PLUGIN_DIR);
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-gitdesk-smoke-'));
  const cwdDir = path.join(tempRoot, 'cwd');
  const repoDir = path.join(tempRoot, 'repo');
  const shotsDir = path.join(tempRoot, 'shots');
  active.tempRoot = tempRoot;
  for (const dir of [cwdDir, repoDir, shotsDir]) fs.mkdirSync(dir, { recursive: true });
  git(repoDir, ['init', '-q']);
  const workflowsDir = path.join(repoDir, '.github', 'workflows');
  fs.mkdirSync(workflowsDir, { recursive: true });
  for (const name of ['auto-queue.yml', 'spec-audit.yml']) {
    fs.copyFileSync(path.join(REPO_ROOT, '.github', 'workflows', name), path.join(workflowsDir, name));
  }
  fs.writeFileSync(path.join(workflowsDir, 'deploy-site.yml'), DEPLOY_WORKFLOW, 'utf8');
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# GitDesk smoke repo\n', 'utf8');
  git(repoDir, ['add', '.']);
  git(repoDir, ['commit', '-qm', 'Initial commit']);

  const stateFile = path.join(tempRoot, 'gh-state.json');
  const argvLog = path.join(tempRoot, 'gh-argv.log');
  const fakeGh = path.join(tempRoot, 'fake-gh.cjs');
  fs.writeFileSync(stateFile, JSON.stringify(buildState(Date.now()), null, 2), 'utf8');
  fs.writeFileSync(argvLog, '', 'utf8');
  fs.writeFileSync(fakeGh, '#!' + process.execPath + '\n' + fakeGhSource(stateFile, argvLog), 'utf8');
  fs.chmodSync(fakeGh, 0o755);
  const readGhState = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const writeGhState = (next) => fs.writeFileSync(stateFile, JSON.stringify(next, null, 2), 'utf8');
  const argvEntries = () => fs.readFileSync(argvLog, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const hasArgv = (expected) => argvEntries().some((args) => JSON.stringify(args) === JSON.stringify(expected));
  const lastArgvMatching = (prefix) => argvEntries().reverse().find((args) => prefix.every((part, index) => args[index] === part));

  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  const viteLog = path.join(tempRoot, 'vite.log');
  const viteLogFd = fs.openSync(viteLog, 'w');
  const viteBin = path.join(APP_DIR, 'node_modules', '.bin', 'vite');
  const vite = spawn(viteBin, [APP_DIR, '--config', path.join(APP_DIR, 'vite.config.ts'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: cwdDir,
    stdio: ['ignore', viteLogFd, viteLogFd],
    env: { ...process.env, LANTERN_GH_BIN: fakeGh, LANTERN_OPENCODE_BIN: path.join(__dirname, 'fake-opencode-acp.py') },
  });
  active.vite = vite;
  let viteExited = false;
  vite.on('exit', () => { viteExited = true; });

  let browser = null;
  let page = null;
  let pframe = null;
  const results = [];
  const consoleErrors = [];
  const pageErrors = [];
  const httpFailures = [];
  const shots = [];

  const shot = async (name) => {
    if (!page) return;
    const file = path.join(shotsDir, String(shots.length + 1).padStart(2, '0') + '-' + name + '.png');
    try { await page.screenshot({ path: file }); shots.push(file); } catch (error) { /* ignore */ }
  };
  const step = async (name, fn) => {
    const started = Date.now();
    try {
      await fn();
      results.push({ name, ok: true, ms: Date.now() - started });
      console.log('  ok    ' + name + ' (' + (Date.now() - started) + 'ms)');
    } catch (error) {
      results.push({ name, ok: false, ms: Date.now() - started, error: error.message });
      console.log('  FAIL  ' + name + ' :: ' + error.message);
      await shot('fail-' + name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40));
    }
  };

  const refreshFrame = () => {
    pframe = page.frames().find((frame) => frame.url().includes('/__lantern-plugin-ui/')) || null;
    return pframe;
  };
  const pluginFrame = () => {
    const frame = refreshFrame();
    if (!frame) throw new Error('GitDesk plugin frame is not mounted');
    return frame;
  };
  const frameWait = (fn, label, timeout = 9000) => waitFor(async () => {
    for (const frame of page.frames()) {
      if (!frame.url().includes('/__lantern-plugin-ui/')) continue;
      try { const value = await fn(frame); if (value) { pframe = frame; return value; } } catch (error) { /* try next frame */ }
    }
    return null;
  }, label, timeout, 80);
  const ftext = async (selector) => String(await pluginFrame().locator(selector).first().innerText()).replace(/\s+/g, ' ').trim();
  const fcount = async (selector) => pluginFrame().locator(selector).count();
  const fvis = async (selector) => pluginFrame().locator(selector).first().isVisible().catch(() => false);
  const fc = async (selector) => pluginFrame().locator(selector).first().click();
  const waitToast = (pattern, label) => frameWait(async (frame) => {
    const shown = await frame.evaluate(() => { const node = document.getElementById('toast'); return node ? { text: String(node.textContent || ''), show: node.classList.contains('show') } : null; });
    return shown && shown.show && pattern.test(shown.text) ? shown.text : null;
  }, label || ('toast ' + pattern), 7000);
  const requests = () => page.evaluate(() => (window.__gaSmoke.requests || []).slice());
  const latestPanel = async () => {
    const list = await requests();
    const panels = list.filter((item) => item.method === 'surface.setPanel');
    return panels.length ? panels[panels.length - 1].params : null;
  };
  const crumb = async () => (await page.locator('.crumb.current').count() ? String(await page.locator('.crumb.current').first().innerText()).trim() : '');
  const openFromRail = async () => {
    await page.locator('.rail button[data-rail-plugin="gitdesk"]').click();
    await page.waitForSelector('.pg-ui-surface[data-plugin-ui-state="ready"]', { timeout: 15000 });
    await frameWait(async (frame) => (await frame.locator('.ga-view').count()) > 0, 'GitDesk surface rendered', 12000);
  };
  const closePlugin = async () => {
    await page.locator('.rail button[data-rail="plugins"]').click();
    await waitFor(async () => (await page.locator('.pg-ui-surface').count()) === 0 && (await page.locator('.pg-side .pg-side-item').count()) > 0, 'plugin surface unmounted', 8000);
  };
  const sidebarClick = async (label) => {
    await page.locator('.pg-side .pg-side-item', { hasText: label }).first().click();
  };
  const selectRunViaList = async (id) => {
    const listVisible = await pluginFrame().locator('.runs-list').isVisible().catch(() => false);
    if (!listVisible) {
      await pluginFrame().locator('[data-action="show-list"]').first().click();
      await frameWait(async () => pluginFrame().locator('.runs-list').isVisible(), 'runs list visible', 4000);
    }
    await pluginFrame().locator('.run-row[data-run="' + id + '"]').click();
  };

  try {
    await waitFor(async () => {
      if (viteExited) throw new Error('Vite exited early; see ' + viteLog);
      try { const response = await fetch(baseUrl + '/'); return response.ok; } catch (error) { return false; }
    }, 'Vite dev server', 30000, 200);

    browser = await chromium.launch({ headless: !HEADED });
    active.browser = browser;
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    page = await context.newPage();
    page.on('console', (message) => {
      const type = message.type();
      if (type !== 'error' && type !== 'warning') return;
      const loc = message.location();
      consoleErrors.push({ type, text: message.text(), url: loc.url || '' });
    });
    page.on('pageerror', (error) => pageErrors.push({ message: error.message, stack: error.stack || '' }));
    page.on('response', async (response) => {
      if (response.status() < 400) return;
      let body = '';
      try { body = (await response.text()).slice(0, 240); } catch (error) { /* ignore */ }
      httpFailures.push({ status: response.status(), method: response.request().method(), url: response.url(), body });
    });
    await page.addInitScript(() => {
      try { window.localStorage.setItem('lantern-agent-provider-choice-v1', 'opencode'); } catch (error) { /* ignore */ }
      window.__gaSmoke = { requests: [] };
      window.addEventListener('message', (event) => {
        const data = event.data;
        if (!data || data.source !== 'lantern-plugin' || data.type !== 'request') return;
        window.__gaSmoke.requests.push({ method: data.method, params: data.params });
      });
    });

    await step('open throwaway repo, install plugins/gitdesk and open it', async () => {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.welcome-wrap', { timeout: 20000 });
      await page.getByRole('button', { name: /Open folder/ }).click();
      await page.waitForSelector('#folder-path');
      await page.fill('#folder-path', repoDir);
      await page.getByRole('button', { name: /Open repository/ }).click();
      await page.waitForSelector('.rail', { timeout: 30000 });
      await sleep(800);
      if (await page.locator('#rf-explore').count()) {
        await page.locator('#rf-explore').click();
        await waitFor(async () => (await page.locator('#reading-layer').count()) === 0, 'reading layer closed', 6000);
      }
      await page.locator('.rail button[data-rail="plugins"]').click();
      await page.locator('.pg-side .pg-side-item', { hasText: 'Local plugins' }).click();
      await page.getByRole('button', { name: /Add local plugin/ }).first().click();
      await page.waitForSelector('#plugin-folder-path');
      await page.fill('#plugin-folder-path', PLUGIN_DIR);
      await page.getByRole('button', { name: /Add plugin/ }).click();
      await page.waitForSelector('.rail button[data-rail-plugin="gitdesk"]', { timeout: 8000 });
      const devState = JSON.parse(fs.readFileSync(path.join(cwdDir, '.lantern-dev-state.json'), 'utf8'));
      const record = devState.plugins.installed.find((item) => item.id === 'gitdesk');
      assert(record, 'gitdesk record missing from dev app state');
      assertEq(record.manifest.capabilities.github, true, 'github capability persisted');
      await openFromRail();
      await frameWait(async (frame) => (await frame.locator('.ga-title').first().textContent()).includes('Repository overview'), 'repository overview rendered', 12000);
      await shot('overview');
    });

    await step('sidebar panel, title and host theme tokens reach the plugin', async () => {
      const side = await page.locator('.pg-side').innerText();
      for (const label of ['GitDesk', 'Overview', 'Pull requests', 'Issues', 'Branches', 'Runs', 'Schedules', 'Auto queue', 'Spec audit', 'Deploy site']) {
        assert(side.includes(label), 'host sidebar missing "' + label + '": ' + side.replace(/\n+/g, ' | '));
      }
      await waitFor(async () => (await crumb()).includes('Overview'), 'title "GitDesk — Overview", got "' + (await crumb()) + '"', 5000);
      const panel = await waitFor(async () => { const model = await latestPanel(); return model && model.sections && model.sections.length ? model : null; }, 'surface.setPanel', 4000);
      assertEq(panel.sections[0].heading, 'Repository', 'first panel heading');
      assertEq(panel.sections[1].heading, 'Actions', 'second panel heading');
      assertEq(panel.sections[2].heading, 'Workflows', 'third panel heading');
      assert(panel.sections[0].items.some((item) => item.id === 'pulls'), 'Pull requests item missing');
      assert(panel.sections[1].items.some((item) => item.id === 'schedules'), 'Schedules item missing');
      const host = await page.evaluate(() => ({
        theme: document.documentElement.dataset.theme,
        panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(),
        blue: getComputedStyle(document.documentElement).getPropertyValue('--blue-fill').trim(),
      }));
      const frameTheme = await pluginFrame().evaluate(() => ({
        theme: document.documentElement.dataset.theme,
        panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(),
        blue: getComputedStyle(document.documentElement).getPropertyValue('--blue-fill').trim(),
      }));
      assertEq(frameTheme.theme, host.theme, 'plugin theme name');
      assertEq(frameTheme.panel, host.panel, 'plugin --panel matches host');
      assertEq(frameTheme.blue, host.blue, 'plugin --blue-fill matches host');
    });

    await step('GitDesk repository views: overview, pull requests, issues and branches', async () => {
      assert((await ftext('.ga-title')).includes('Repository overview'), 'overview title');
      assert((await pluginFrame().locator('.gd-card').count()) >= 4, 'overview cards missing');
      await sidebarClick('Pull requests');
      await frameWait(async () => (await ftext('.ga-title')) === 'Pull requests', 'pull requests view', 6000);
      await frameWait(async () => (await fcount('.runs-list .run-row')) === 2, 'open pull requests rows', 6000);
      assert((await pluginFrame().locator('.ev-badge.auto').count()) >= 1, 'Auto queue badge missing on pull request');
      if (!(await pluginFrame().locator('.runs-list').isVisible().catch(() => false))) await fc('[data-action="show-list"]');
      await frameWait(async () => pluginFrame().locator('.runs-list').isVisible(), 'pull request list visible', 4000);
      await pluginFrame().locator('[data-action="select-pr"][data-pr="4"]').click();
      await frameWait(async () => (await ftext('.rd-title')).includes('Lume'), 'pull request #4 detail', 6000);
      assert((await ftext('.gd-checks')).includes('Docs links'), 'check list missing failed check');
      assert((await fcount('[data-action="open-pr"]')) === 1, 'Open on GitHub action missing');
      await sidebarClick('Issues');
      await frameWait(async () => (await ftext('.ga-title')) === 'Issues', 'issues view', 6000);
      await frameWait(async () => (await fcount('.runs-list .run-row')) === 1, 'open issue rows', 6000);
      await frameWait(async () => (await ftext('.rd-title')).includes('Rust tests'), 'issue detail', 6000);
      await sidebarClick('Branches');
      await frameWait(async () => (await ftext('.ga-title')) === 'Branches', 'branches view', 6000);
      await frameWait(async () => (await fcount('.gd-branch')) === 2, 'branch rows', 6000);
      assert((await ftext('.gd-branch-list')).includes('auto/2026-12-28'), 'auto queue branch missing');
      await sidebarClick('Overview');
      await frameWait(async () => (await ftext('.ga-title')).includes('Repository overview'), 'back to overview', 6000);
    });
    await step('runs list, failed detail, selected failed step and bounded log tail from gh', async () => {
      await sidebarClick('Runs');
      await frameWait(async () => (await ftext('.ga-title')) === 'Runs', 'runs view', 6000);
      await frameWait(async () => (await fcount('.run-row')) === 5, 'run rows loaded', 6000);
      assertEq(await fcount('.run-row'), 5, 'run rows');
      assertEq(await ftext('.status-chip'), 'Failed', 'selected run status chip');
      assert((await ftext('.rd-top')).includes('#56'), 'run #56 not selected: ' + await ftext('.rd-top'));
      assert((await ftext('.step-row.failed')).includes('Run Auto queue'), 'failed step not highlighted: ' + await ftext('.step-row.failed'));
      assert((await ftext('.log-panel')).includes('verification gate'), 'failed log missing the gate error');
      assert((await pluginFrame().locator('.log-line.err').count()) >= 2, 'error lines should be tinted');
      assert(hasArgv(['run', 'list', '-R', REPO_NAME, '--limit', '30', '--json', 'databaseId,number,workflowName,displayTitle,event,headBranch,headSha,status,conclusion,createdAt,startedAt,updatedAt,url,attempt']), 'run list argv not recorded');
      const logArgv = lastArgvMatching(['run', 'view', '52103121041']);
      assert(logArgv && logArgv.includes('--job') && logArgv.includes('--log') && logArgv[logArgv.length - 2] === '-R' && logArgv[logArgv.length - 1] === REPO_NAME, 'job log argv: ' + JSON.stringify(logArgv));
      const rows = await pluginFrame().locator('.run-row .run-title').allInnerTexts();
      assert(rows.some((text) => text.includes('spec(lume)')), 'commit title should appear for Spec audit: ' + JSON.stringify(rows));
    });

    await step('in-progress run: logs wait, Cancel asks and confirms, Re-run all jobs records argv', async () => {
      await selectRunViaList('52120448801');
      await frameWait(async () => (await ftext('.status-chip')) === 'In progress', 'in-progress detail', 6000);
      assert((await ftext('.log-wait')).includes('Logs are published when the job finishes'), 'in-progress log note missing');
      await fc('[data-action="ask-cancel"]');
      await frameWait(async () => (await ftext('#cancel-title')) === 'Cancel this run?', 'cancel modal', 4000);
      await pluginFrame().locator('[data-action="close-modal"]').last().click();
      await frameWait(async () => (await fcount('.modal')) === 0, 'cancel modal closed by Keep running', 4000);
      await fc('[data-action="ask-cancel"]');
      await frameWait(async () => (await fcount('[data-action="confirm-cancel"]')) === 1, 'cancel confirm button', 4000);
      await fc('[data-action="confirm-cancel"]');
      await waitToast(/Run cancelled/, 'cancel toast');
      await frameWait(async () => (await ftext('.status-chip')) === 'Cancelled', 'run cancelled', 7000);
      assert(hasArgv(['run', 'cancel', '52120448801', '-R', REPO_NAME]), 'cancel argv not recorded');
      assert((await ftext('.rd-actions')).includes('Re-run all jobs'), 'cancelled run should offer Re-run all jobs');
      await fc('[data-action="rerun"]');
      await waitToast(/Re-running all jobs for Auto queue #58/, 'rerun toast');
      assert(hasArgv(['run', 'rerun', '52120448801', '-R', REPO_NAME]), 'rerun all argv not recorded');
      await frameWait(async () => (await ftext('.rd-top')).includes('#58') && (await ftext('.status-chip')) === 'Queued', 're-run turns the run queued', 7000);
    });

    await step('workflow and status filters, empty state and Clear filters', async () => {
      await pluginFrame().locator('select[data-change="workflow-filter"]').selectOption('auto-queue.yml');
      await frameWait(async () => (await fcount('.run-row')) === 3, 'auto-queue rows = 3', 7000);
      assert(hasArgv(['run', 'list', '-R', REPO_NAME, '--limit', '30', '--json', 'databaseId,number,workflowName,displayTitle,event,headBranch,headSha,status,conclusion,createdAt,startedAt,updatedAt,url,attempt', '--workflow', 'auto-queue.yml']), 'workflow filter argv not recorded');
      await pluginFrame().locator('[data-action="set-status"][data-status="failed"]').click();
      await frameWait(async () => (await fcount('.run-row')) === 1, 'failed filter rows = 1', 5000);
      await pluginFrame().locator('select[data-change="workflow-filter"]').selectOption('deploy-site.yml');
      await frameWait(async () => (await ftext('.empty-title')) === 'No runs match these filters', 'empty filter state', 7000);
      await pluginFrame().locator('[data-action="clear-filters"]').click();
      await frameWait(async () => (await fcount('.run-row')) === 5 && (await fcount('.empty-title')) === 0, 'clear filters restores rows', 7000);
    });

    await step('Schedules: cron, next run, honest notes and Run now entries', async () => {
      await sidebarClick('Schedules');
      await frameWait(async () => (await ftext('.ga-title')) === 'Schedules', 'schedules view', 6000);
      assertEq(await fcount('.sch-card'), 3, 'schedule cards');
      const text = await ftext('.sch-list');
      assert(text.includes('0 22 * * *') && text.includes('Every day at 22:00 UTC'), 'auto queue cron missing');
      assert(text.includes('Next run') && /in \d|in less than/.test(text), 'next run missing');
      assert(text.includes("doesn't declare") && text.includes('workflow_dispatch'), 'spec audit dispatch note missing');
      assert((await pluginFrame().locator('.sch-card[aria-labelledby="sch-wf-deploy-site"] [data-action="open-dispatch"]').count()) === 1, 'Deploy site Run now missing');
      await shot('schedules');
    });

    await step('dispatch Auto queue: preview, ref change, exact argv and queued selection', async () => {
      await pluginFrame().locator('.sch-card[aria-labelledby="sch-wf-auto-queue"] [data-action="open-dispatch"]').first().click();
      await frameWait(async () => (await fcount('#dispatch-title')) === 1, 'dispatch modal', 4000);
      const preview = await pluginFrame().locator('#dispatch-preview').innerText();
      assertEq(preview.trim(), 'gh workflow run auto-queue.yml --ref main -R ' + REPO_NAME, 'command preview');
      await pluginFrame().locator('#dispatch-ref').fill('feature/demo');
      assert((await pluginFrame().locator('#dispatch-preview').innerText()).includes('--ref feature/demo'), 'preview did not follow ref');
      await fc('[data-action="submit-dispatch"]');
      await waitToast(/Auto queue dispatched on feature\/demo/, 'dispatch toast');
      await frameWait(async () => (await ftext('.status-chip')) === 'Queued' && (await ftext('.rd-top')).includes('#59'), 'new queued run selected (#59)', 9000);
      assert(hasArgv(['workflow', 'run', 'auto-queue.yml', '--ref', 'feature/demo', '-R', REPO_NAME]), 'dispatch argv not recorded');
      assert((await ftext('.run-row.sel')).includes('feature/demo'), 'new run branch missing');
      await shot('dispatched-queued');
    });

    await step('dispatch with inputs: preview pairs and exact argv; validation keeps modal open', async () => {
      await pluginFrame().locator('[data-action="open-dispatch"]').first().click();
      await frameWait(async () => (await fcount('#dispatch-workflow')) === 1, 'dispatch modal open', 4000);
      await pluginFrame().locator('#dispatch-workflow').selectOption('wf-deploy-site');
      await frameWait(async () => (await fcount('#dispatch-input-environment')) === 1 && (await fcount('#dispatch-input-note')) === 1, 'deploy inputs rendered', 4000);
      await pluginFrame().locator('#dispatch-input-environment').selectOption('production');
      await pluginFrame().locator('#dispatch-input-note').fill('Spring release');
      const preview = await pluginFrame().locator('#dispatch-preview').innerText();
      assert(preview.includes('-f environment=production') && preview.includes("-f note='Spring release'"), 'input pairs missing from preview: ' + preview);
      await fc('[data-action="submit-dispatch"]');
      await waitToast(/Deploy site dispatched on main/, 'deploy dispatch toast');
      await frameWait(async () => (await ftext('.rd-top')).includes('#13') && (await ftext('.status-chip')) === 'Queued', 'deploy run queued selected', 9000);
      assert(hasArgv(['workflow', 'run', 'deploy-site.yml', '--ref', 'main', '-f', 'environment=production', '-f', 'note=Spring release', '-R', REPO_NAME]), 'deploy dispatch argv not recorded: ' + JSON.stringify(argvEntries().slice(-6)));
      await pluginFrame().locator('[data-action="open-dispatch"]').first().click();
      await frameWait(async () => (await fcount('#dispatch-ref')) === 1, 'dispatch modal reopened', 4000);
      await pluginFrame().locator('#dispatch-ref').fill('--bad ref');
      await fc('[data-action="submit-dispatch"]');
      await frameWait(async () => (await fcount('.modal-error')) === 1, 'validation error visible', 4000);
      assertEq(await fcount('.modal'), 1, 'modal should stay open on invalid ref');
      await pluginFrame().locator('[data-action="close-modal"]').first().click();
      await frameWait(async () => (await fcount('.modal')) === 0, 'modal closed', 4000);
    });

    await step('Explain with Agent attaches a bounded excerpt and selects the gitdesk skill', async () => {
      await selectRunViaList('52103121041');
      await frameWait(async () => (await ftext('.rd-top')).includes('#56') && (await ftext('.status-chip')) === 'Failed', 'failed run selected again', 7000);
      await frameWait(async () => (await fcount('[data-action="explain-run"]')) === 1, 'explain button', 4000);
      await fc('[data-action="explain-run"]');
      await waitToast(/attached to the Agent chat/i, 'attach toast');
      const list = await requests();
      const attach = list.filter((item) => item.method === 'agent.attachContext').pop();
      assert(attach, 'agent.attachContext was not requested');
      assertEq(attach.params.label, 'GitHub run · Auto queue #56', 'attach label');
      assert(attach.params.text.includes('Failed step: Run Auto queue'), 'attach text missing failed step');
      assert(attach.params.text.includes('verification gate'), 'attach text missing log line');
      assert(attach.params.text.length <= 5500, 'attach text too long');
      const skill = list.filter((item) => item.method === 'agent.useSkill').pop();
      assert(skill && skill.params.name === 'gitdesk', 'gitdesk skill was not selected');
      await frameWait(async () => (await ftext('[data-action="explain-run"]')).includes('Attached to Agent'), 'button reflects attached state', 4000);
    });

    await step('setup states: not signed in and no remote, then Check again reconnects', async () => {
      const state = readGhState();
      writeGhState({ ...state, auth: 'none' });
      await closePlugin();
      await openFromRail();
      await frameWait(async () => (await ftext('.setup-title')) === "GitHub CLI isn't signed in", 'unauthenticated setup', 9000);
      assert((await ftext('.setup-steps')).includes('gh auth login'), 'gh auth login step missing');
      await fc('[data-action="recheck"]');
      await sleep(500);
      assertEq(await ftext('.setup-title'), "GitHub CLI isn't signed in", 'still signed out after Check again');
      writeGhState({ ...readGhState(), auth: 'ok' });
      await fc('[data-action="recheck"]');
      await waitToast(/Connected as marianif/, 'connected toast');
      await frameWait(async () => (await ftext('.ga-title')) === 'Runs' && (await fcount('.run-row')) >= 5, 'runs after recheck', 9000);
      writeGhState({ ...readGhState(), repo: 'none' });
      await closePlugin();
      await openFromRail();
      await frameWait(async () => (await ftext('.setup-title')) === 'No GitHub remote in this repository', 'no remote setup', 9000);
      writeGhState({ ...readGhState(), repo: 'ok' });
      await fc('[data-action="recheck"]');
      await frameWait(async () => (await ftext('.ga-title')) === 'Runs' && (await fcount('.run-row')) >= 5, 'runs after remote check', 9000);
    });

    await step('host theme toggle reaches the plugin frame and back', async () => {
      await page.locator('[data-action="toggle-theme"]').first().click();
      await waitFor(async () => {
        const host = await page.evaluate(() => document.documentElement.dataset.theme);
        const frame = await pluginFrame().evaluate(() => document.documentElement.dataset.theme);
        return host === frame && host !== 'dark';
      }, 'plugin follows host theme', 5000);
      await page.locator('[data-action="toggle-theme"]').first().click();
      await waitFor(async () => {
        const host = await page.evaluate(() => document.documentElement.dataset.theme);
        const frame = await pluginFrame().evaluate(() => document.documentElement.dataset.theme);
        return host === frame && host === 'dark';
      }, 'plugin follows host theme back', 5000);
    });

    await step('no unexpected console errors, page errors or failed requests', async () => {
      assertEq(pageErrors.length, 0, 'page errors: ' + JSON.stringify(pageErrors));
      assertEq(httpFailures.length, 0, 'failed requests: ' + JSON.stringify(httpFailures.slice(0, 6)));
      const errors = consoleErrors.filter((item) => item.type === 'error');
      assertEq(errors.length, 0, 'console errors: ' + JSON.stringify(errors.slice(0, 8)));
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    active.browser = null;
    if (!viteExited) {
      vite.kill('SIGTERM');
      await sleep(400);
      if (!viteExited) vite.kill('SIGKILL');
    }
    active.vite = null;
    try { fs.closeSync(viteLogFd); } catch (error) { /* ignore */ }
    const failed = results.filter((item) => !item.ok);
    console.log('\nGitDesk smoke: ' + (results.length - failed.length) + '/' + results.length + ' checks passed');
    if (failed.length) {
      console.log('\nFailed checks:');
      for (const item of failed) console.log('  - ' + item.name + ' :: ' + item.error);
    }
    if (consoleErrors.length) {
      console.log('\nConsole errors/warnings (' + consoleErrors.length + '):');
      for (const item of consoleErrors.slice(0, 12)) console.log('  [' + item.type + '] ' + item.text + (item.url ? ' @ ' + item.url : ''));
    }
    if (httpFailures.length) {
      console.log('\nFailed HTTP responses (' + httpFailures.length + '):');
      for (const item of httpFailures.slice(0, 12)) console.log('  ' + item.status + ' ' + item.method + ' ' + item.url + ' :: ' + item.body);
    }
    if (pageErrors.length) {
      console.log('\nPage errors:');
      for (const item of pageErrors) console.log('  ' + item.message);
    }
    console.log('\nRecent gh argv:');
    for (const args of argvEntries().slice(-8)) console.log('  gh ' + args.join(' '));
    if (KEEP) {
      console.log('\nKept temp folder: ' + tempRoot);
      console.log('Screenshots: ' + shotsDir);
    } else {
      try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch (error) { /* ignore */ }
    }
    active.tempRoot = null;
    cleanedUp = true;
    process.exitCode = failed.length ? 1 : 0;
  }
}

main().catch((error) => {
  console.error('Smoke crashed: ' + (error && error.stack ? error.stack : error));
  process.exitCode = 1;
});