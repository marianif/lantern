#!/usr/bin/env node
'use strict';

/*
 * Agent provider choice browser smoke (Playwright + Vite dev bridge).
 *
 * Simulates a Mac through a controlled PATH/HOME and managed tools folder:
 *   - first launch with only Claude installed shows the provider chooser (never OpenCode by default)
 *   - choosing Claude installs its ACP adapter on demand via the fake npm and persists the choice
 *   - the chosen provider survives reload, the Agent panel shows it, and it can be changed afterwards
 *   - a fresh Mac with OpenCode + Claude found lists both and picks neither until the user chooses
 *   - an explicit saved provider that disappeared reopens the chooser with a missing-provider notice
 *   - no provider found shows the empty state, Check again detects a newly installed CLI, and
 *     "Continue without agent" leaves the app usable without storing a provider
 *
 * Usage: node scripts/smoke/provider-choice-smoke.cjs [--keep] [--headed]
 */

const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const APP_DIR = path.resolve(__dirname, '..', '..');
const FAKE_OPENCODE = path.join(__dirname, 'fake-opencode-acp.py');
const KEEP = process.argv.includes('--keep');
const HEADED = process.argv.includes('--headed');
const CHOICE_KEY = 'lantern-agent-provider-choice-v1';

function loadPlaywright() {
  const tried = [];
  const candidates = ['playwright'];
  for (const dir of (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)) {
    candidates.push(path.join(dir, 'playwright'));
  }
  candidates.push(path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'playwright'));
  candidates.push('/Users/marianif/.nvm/versions/node/v24.24.0/lib/node_modules/playwright');
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (error) {
      tried.push(candidate);
    }
  }
  console.error('Playwright is not installed for this Node runtime.');
  console.error('Tried: ' + tried.join(', '));
  console.error('Install it with: npm install -g playwright && npx playwright install chromium');
  console.error('or run with NODE_PATH pointing at a node_modules folder that contains playwright.');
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
const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function assertEq(actual, expected, message) {
  if (actual !== expected) throw new Error(message + ' (expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual) + ')');
}
async function waitFor(fn, label, timeout = 12000, interval = 80) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  }
  throw new Error('timeout waiting for ' + label + (lastError ? ': ' + lastError.message : ''));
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

function writeExecutable(file, body) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body, 'utf8');
  fs.chmodSync(file, 0o755);
}
const shQuote = (value) => "'" + String(value).replace(/'/g, "'\\''") + "'";

async function main() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-provider-smoke-'));
  active.tempRoot = tempRoot;
  const cwdDir = path.join(tempRoot, 'cwd');
  const repoDir = path.join(tempRoot, 'repo');
  const shotsDir = path.join(tempRoot, 'shots');
  const binDir = path.join(tempRoot, 'bin');
  const homeDir = path.join(tempRoot, 'home');
  const toolsDir = path.join(tempRoot, 'tools');
  for (const dir of [cwdDir, repoDir, shotsDir, binDir, homeDir, toolsDir]) fs.mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: repoDir });
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Provider smoke repo\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'app.js'), 'export function main() { return 1; }\n', 'utf8');
  execFileSync('git', ['add', '.'], { cwd: repoDir });
  execFileSync('git', ['-c', 'user.email=smoke@lantern.local', '-c', 'user.name=Smoke', 'commit', '-qm', 'Initial commit'], { cwd: repoDir });

  const claudeCli = () => writeExecutable(path.join(binDir, 'claude'), '#!/bin/sh\necho "claude 2.0.0-fake"\n');
  const removeClaudeCli = () => { try { fs.rmSync(path.join(binDir, 'claude'), { force: true }); } catch (error) { /* ignore */ } };
  const addOpencodeCli = () => {
    fs.copyFileSync(FAKE_OPENCODE, path.join(binDir, 'opencode'));
    fs.chmodSync(path.join(binDir, 'opencode'), 0o755);
  };
  const removeOpencodeCli = () => { try { fs.rmSync(path.join(binDir, 'opencode'), { force: true }); } catch (error) { /* ignore */ } };
  const clearTools = () => {
    fs.rmSync(toolsDir, { recursive: true, force: true });
    fs.mkdirSync(toolsDir, { recursive: true });
  };
  // Fake npm: installs the fake OpenCode ACP server as claude-agent-acp in the prefix managed tools folder.
  writeExecutable(path.join(binDir, 'npm'), [
    '#!/bin/sh',
    'prefix=""',
    'prev=""',
    'for arg in "$@"; do',
    '  if [ "$prev" = "--prefix" ]; then prefix="$arg"; fi',
    '  prev="$arg"',
    'done',
    'if [ -z "$prefix" ]; then echo "fake npm: missing --prefix" >&2; exit 1; fi',
    'mkdir -p "$prefix/node_modules/.bin"',
    'cp ' + shQuote(FAKE_OPENCODE) + ' "$prefix/node_modules/.bin/claude-agent-acp"',
    'chmod +x "$prefix/node_modules/.bin/claude-agent-acp"',
    'echo "fake npm installed claude-agent-acp into $prefix"',
    '',
  ].join('\n'));

  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  const viteLog = path.join(tempRoot, 'vite.log');
  const viteLogFd = fs.openSync(viteLog, 'w');
  const viteEnv = { ...process.env };
  for (const key of ['LANTERN_OPENCODE_BIN', 'LANTERN_CODEX_ACP_BIN', 'LANTERN_CLAUDE_AGENT_ACP_BIN', 'LANTERN_NPM_BIN', 'LANTERN_TOOLS_DIR']) delete viteEnv[key];
  viteEnv.HOME = homeDir;
  viteEnv.PATH = [binDir, path.dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(path.delimiter);
  viteEnv.LANTERN_TOOLS_DIR = toolsDir;
  const vite = spawn(path.join(APP_DIR, 'node_modules', '.bin', 'vite'), [APP_DIR, '--config', path.join(APP_DIR, 'vite.config.ts'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: cwdDir,
    stdio: ['ignore', viteLogFd, viteLogFd],
    env: viteEnv,
  });
  active.vite = vite;
  let viteExited = false;
  vite.on('exit', () => { viteExited = true; });

  const results = [];
  const pageErrors = [];
  let page = null;
  let shotIndex = 0;
  const shot = async (name) => {
    if (!page || !KEEP) return;
    shotIndex += 1;
    try { await page.screenshot({ path: path.join(shotsDir, String(shotIndex).padStart(2, '0') + '-' + slug(name) + '.png') }); } catch (error) { /* ignore */ }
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
      await shot('fail-' + name);
    }
  };
  const chooser = () => page.locator('.agent-chooser');
  const storedChoice = () => page.evaluate((key) => window.localStorage.getItem(key), CHOICE_KEY);
  const openNewContext = async () => {
    const context = await active.browser.newContext({ viewport: { width: 1440, height: 900 } });
    page = await context.newPage();
    page.on('pageerror', (error) => pageErrors.push(error.message));
    return context;
  };
  const openRepoFromWelcome = async () => {
    await page.waitForSelector('.welcome-wrap', { timeout: 20000 });
    await page.getByRole('button', { name: /Open folder/ }).click();
    await page.waitForSelector('#folder-path');
    await page.fill('#folder-path', repoDir);
    await page.getByRole('button', { name: /Open repository/ }).click();
    await page.waitForSelector('.rail', { timeout: 30000 });
    await sleep(700);
    if (await page.locator('#rf-explore').count()) {
      await page.locator('#rf-explore').click();
      await waitFor(async () => (await page.locator('#reading-layer').count()) === 0, 'reading layer closed', 8000);
    }
  };

  try {
    await waitFor(async () => {
      if (viteExited) throw new Error('Vite exited early; see ' + viteLog);
      try {
        const response = await fetch(baseUrl + '/');
        return response.ok;
      } catch (error) {
        return false;
      }
    }, 'Vite dev server', 30000, 200);

    active.browser = await chromium.launch({ headless: !HEADED });

    // ---------- A. Mac with only Claude: first launch asks, never defaults to OpenCode ----------
    claudeCli();
    let context = await openNewContext();
    await step('first launch on a Claude-only Mac shows the chooser listing Claude and never defaults to OpenCode', async () => {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await chooser().waitFor({ state: 'visible', timeout: 20000 });
      const text = await chooser().innerText();
      assert(text.includes('Choose your agent'), 'chooser title missing');
      const claude = chooser().locator('.agent-chooser-option[data-provider-id="claude"]');
      assertEq(await claude.count(), 1, 'Claude option count');
      const claudeText = await claude.innerText();
      assert(claudeText.includes('Claude'), 'Claude card missing name');
      assert(claudeText.includes('CLI found'), 'Claude card should say the CLI was found: ' + claudeText);
      assert(claudeText.includes('adapter installs when you select it'), 'Claude card should mention adapter install on selection: ' + claudeText);
      assertEq(await chooser().locator('.agent-chooser-option[data-provider-id="opencode"]').count(), 0, 'OpenCode must not be offered as found');
      const missing = await chooser().locator('.agent-chooser-missing-list').innerText();
      assert(missing.includes('OpenCode') && missing.includes('OpenCode CLI not found on PATH'), 'missing list should name OpenCode as not found: ' + missing);
      assert(missing.includes('Codex'), 'missing list should name Codex');
      await sleep(500);
      assertEq(await storedChoice(), null, 'startup must not persist an automatic provider choice');
      await shot('chooser-first-run-claude-only');
      assert(viteExited === false, 'Vite stopped early');
    });

    await step('choosing Claude installs the adapter on demand and persists only the explicit choice', async () => {
      const claude = chooser().locator('.agent-chooser-option[data-provider-id="claude"]');
      await claude.click();
      await waitFor(async () => (await claude.getAttribute('data-probing')) === 'true', 'Claude probing state', 4000, 40).catch(() => false);
      await waitFor(async () => (await chooser().count()) === 0, 'chooser closed after choosing Claude', 15000);
      assert(fs.existsSync(path.join(toolsDir, 'node_modules', '.bin', 'claude-agent-acp')), 'fake npm should install claude-agent-acp into managed tools');
      assertEq(await storedChoice(), 'claude', 'explicit Claude choice persisted');
      await sleep(300);
      assertEq(await chooser().count(), 0, 'chooser must stay closed');
    });

    await step('the chosen provider is used by the app and the chooser stays away on reload', async () => {
      await openRepoFromWelcome();
      await page.waitForSelector('.agent-panel .agent-provider', { timeout: 20000 });
      await waitFor(async () => (await page.locator('.agent-panel .agent-provider').innerText()).includes('Claude'), 'Agent panel shows Claude', 10000);
      assertEq(await chooser().count(), 0, 'chooser must not reopen with a valid saved choice');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.welcome-wrap', { timeout: 20000 });
      await sleep(800);
      assertEq(await chooser().count(), 0, 'chooser must not reopen on reload');
      assertEq(await storedChoice(), 'claude', 'saved Claude choice survives reload');
      await shot('reload-with-saved-claude');
    });

    await step('provider can be changed afterwards from Settings → Agent', async () => {
      await openRepoFromWelcome();
      await page.locator('.rail button[data-rail="settings"]').click();
      await page.waitForSelector('.settings-modal.quick-settings');
      await page.getByRole('button', { name: /Open all settings/ }).click();
      await page.waitForSelector('.set-side');
      await page.locator('.set-side .pg-side-item', { hasText: 'Agent' }).click();
      await waitFor(async () => (await page.locator('.set-stage h1').innerText()) === 'Agent', 'Agent settings pane');
      const pane = page.locator('.set-stage');
      const paneText = await pane.innerText();
      assert(paneText.includes('Agent · Claude ACP'), 'Agent settings should show Claude: ' + paneText);
      await pane.getByRole('button', { name: /Change provider/ }).click();
      await chooser().waitFor({ state: 'visible', timeout: 5000 });
      assert((await chooser().innerText()).includes('Choose your agent'), 'manual chooser title missing');
      assert((await chooser().locator('.agent-chooser-option[data-provider-id="claude"]').innerText()).includes('ACP ready'), 'manual chooser should show Claude ready');
      await page.getByRole('button', { name: 'Close provider chooser' }).click();
      await waitFor(async () => (await chooser().count()) === 0, 'manual chooser closed', 4000);
      assertEq(await storedChoice(), 'claude', 'closing the chooser must keep the existing choice');
    });
    await context.close();

    // ---------- B. Fresh Mac with OpenCode + Claude: no implicit default, switch from Agent panel ----------
    addOpencodeCli();
    context = await openNewContext();
    await step('with OpenCode and Claude present the chooser lists both and preselects neither', async () => {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await chooser().waitFor({ state: 'visible', timeout: 20000 });
      assertEq(await chooser().locator('.agent-chooser-option[data-provider-id="opencode"]').count(), 1, 'OpenCode offered when present');
      assertEq(await chooser().locator('.agent-chooser-option[data-provider-id="claude"]').count(), 1, 'Claude offered when present');
      assertEq(await chooser().locator('[aria-pressed="true"]').count(), 0, 'no provider may be preselected');
      assertEq(await storedChoice(), null, 'no implicit default provider stored');
      await shot('chooser-both-present');
      const opencode = chooser().locator('.agent-chooser-option[data-provider-id="opencode"]');
      assert((await opencode.innerText()).includes('ACP ready'), 'OpenCode should be ACP ready');
      await opencode.click();
      await waitFor(async () => (await chooser().count()) === 0, 'chooser closed after choosing OpenCode', 12000);
      assertEq(await storedChoice(), 'opencode', 'explicit OpenCode choice persisted');
    });

    await step('provider can be switched afterwards from the Agent panel selector', async () => {
      await openRepoFromWelcome();
      await page.waitForSelector('.agent-panel .agent-provider-btn', { timeout: 20000 });
      await waitFor(async () => (await page.locator('.agent-panel .agent-provider-btn').innerText()).includes('OpenCode'), 'Agent panel shows OpenCode', 10000);
      await page.locator('.agent-panel .agent-provider-btn').click();
      await page.waitForSelector('.agent-provider-pop[aria-label="Agent provider"]');
      const claudeOption = page.locator('.agent-provider-pop .agent-provider-option[data-provider-id="claude"]');
      assertEq(await claudeOption.count(), 1, 'Claude option missing in Agent panel provider popover');
      await claudeOption.click();
      await waitFor(async () => (await storedChoice()) === 'claude', 'explicit Claude choice persisted after switching', 5000);
      await waitFor(async () => (await page.locator('.agent-panel .agent-provider-btn').innerText()).includes('Claude'), 'Agent panel switched to Claude', 15000);
      assertEq(await chooser().count(), 0, 'switching from the Agent panel must not open the chooser');
      await shot('agent-panel-switched-claude');
    });
    await context.close();

    // ---------- C. Saved provider disappeared: chooser reopens with a missing notice ----------
    removeClaudeCli();
    clearTools();
    context = await openNewContext();
    await context.addInitScript((key) => {
      try { window.localStorage.setItem(key, 'claude'); } catch (error) { /* ignore */ }
    }, CHOICE_KEY);
    await step('a saved provider that disappeared reopens the chooser and reports it as missing', async () => {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await chooser().waitFor({ state: 'visible', timeout: 20000 });
      const text = await chooser().innerText();
      assert(text.includes('Claude is no longer available on this Mac'), 'missing-provider notice missing: ' + text);
      assertEq(await chooser().locator('.agent-chooser-option[data-provider-id="opencode"]').count(), 1, 'remaining OpenCode should be offered');
      assertEq(await chooser().locator('.agent-chooser-option[data-provider-id="claude"]').count(), 0, 'missing Claude must not be offered as found');
      assertEq(await storedChoice(), 'claude', 'stale saved choice is not cleared silently before the user chooses');
      await shot('chooser-missing-claude');
      await chooser().locator('.agent-chooser-option[data-provider-id="opencode"]').click();
      await waitFor(async () => (await chooser().count()) === 0, 'chooser closed after choosing OpenCode', 12000);
      assertEq(await storedChoice(), 'opencode', 'new explicit choice replaces the stale one');
    });
    await context.close();

    // ---------- D. No provider found: honest empty state, Check again, continue without agent ----------
    removeOpencodeCli();
    removeClaudeCli();
    clearTools();
    context = await openNewContext();
    await step('no provider found shows the empty state, Check again finds a new CLI and Continue without agent leaves no stored choice', async () => {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await chooser().waitFor({ state: 'visible', timeout: 20000 });
      const emptyText = await chooser().innerText();
      assert(emptyText.includes('No local agent CLI found on this Mac.'), 'empty state message missing: ' + emptyText);
      assertEq(await chooser().locator('.agent-chooser-option').count(), 0, 'no provider option when none found');
      assertEq(await chooser().locator('.agent-chooser-missing-row').count(), 3, 'all three providers listed as not found');
      assertEq(await storedChoice(), null, 'no provider stored when none found');
      assert((await chooser().innerText()).includes('Continue without agent'), 'empty state should offer Continue without agent');
      await shot('chooser-none-found');
      claudeCli();
      await page.getByRole('button', { name: /Check again/ }).click();
      await waitFor(async () => (await chooser().locator('.agent-chooser-option[data-provider-id="claude"]').count()) === 1, 'Check again detects Claude CLI', 8000);
      assert((await chooser().innerText()).includes('CLI found'), 'rechecked Claude should be listed as found CLI');
      assertEq(await storedChoice(), null, 'Check again alone must not store a choice');
      await page.getByRole('button', { name: /Not now/ }).click();
      await waitFor(async () => (await chooser().count()) === 0, 'chooser dismissed without agent', 4000);
      await page.waitForSelector('.welcome-wrap', { timeout: 4000 });
      assertEq(await storedChoice(), null, 'continuing without agent stores no provider');
      await shot('welcome-without-agent');
    });
    await context.close();

    const failed = results.filter((result) => !result.ok);
    console.log('');
    console.log('provider choice smoke: ' + (results.length - failed.length) + '/' + results.length + ' passed; page errors: ' + pageErrors.length);
    if (pageErrors.length) for (const message of pageErrors) console.log('  pageerror: ' + message);
    if (failed.length || pageErrors.length) process.exitCode = 1;
    if (KEEP) console.log('kept temp folder: ' + tempRoot);
  } finally {
    try { if (active.browser) await active.browser.close(); } catch (error) { /* ignore */ }
    active.browser = null;
    try { if (vite.exitCode === null) vite.kill('SIGTERM'); } catch (error) { /* ignore */ }
    active.vite = null;
    try { fs.closeSync(viteLogFd); } catch (error) { /* ignore */ }
    cleanupSync();
  }
}

main().catch((error) => {
  console.error('provider choice smoke crashed: ' + error.message);
  cleanupSync(1);
});
