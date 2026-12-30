#!/usr/bin/env node
'use strict';

/*
 * Settings browser smoke (Playwright + Vite dev bridge).
 *
 * Starts the Vite dev server inside a throwaway working directory, opens a
 * throwaway git repository and drives the Settings surfaces:
 *   - the gear / rail Settings button opens Quick settings (theme, motion and
 *     reading toggles only, no status or action blocks) and ⌘, toggles it
 *   - "Open all settings" lands on the Settings page: category sidebar, active
 *     rail item, Settings breadcrumb, one pane per category
 *   - Reading, Agent, Code map, Plugins (pointer to Plugins & Marketplace,
 *     no toggle list) and Data & about render their blocks
 *   - the Plugins link opens Plugins & Marketplace on the Installed tab
 *   - palette "Open settings page" reopens the last visited section
 *   - the Settings page reopens the sidebar when it was collapsed
 *
 * Usage: node scripts/smoke/settings-smoke.cjs [--keep] [--headed]
 */

const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const APP_DIR = path.resolve(__dirname, '..', '..');
const KEEP = process.argv.includes('--keep');
const HEADED = process.argv.includes('--headed');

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
async function waitFor(fn, label, timeout = 8000, interval = 100) {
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

async function main() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-settings-smoke-'));
  active.tempRoot = tempRoot;
  const cwdDir = path.join(tempRoot, 'cwd');
  const repoDir = path.join(tempRoot, 'repo');
  const shotsDir = path.join(tempRoot, 'shots');
  fs.mkdirSync(cwdDir, { recursive: true });
  fs.mkdirSync(repoDir, { recursive: true });
  fs.mkdirSync(shotsDir, { recursive: true });
  // Legacy app state saved before built-in plugins carried versions: System map and Coverage & syllabus have updates pending.
  fs.writeFileSync(
    path.join(cwdDir, '.lantern-dev-state.json'),
    JSON.stringify({ plugins: { builtins: { system: true, files: true, git: true, coverage: true }, installed: [] } }, null, 2) + '\n',
    'utf8',
  );
  execFileSync('git', ['init', '-q'], { cwd: repoDir });
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Settings smoke repo\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'app.js'), 'export function main() { return 1; }\n', 'utf8');
  execFileSync('git', ['add', '.'], { cwd: repoDir });
  execFileSync('git', ['-c', 'user.email=smoke@lantern.local', '-c', 'user.name=Smoke', 'commit', '-qm', 'Initial commit'], { cwd: repoDir });

  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  const viteLog = path.join(tempRoot, 'vite.log');
  const viteLogFd = fs.openSync(viteLog, 'w');
  const vite = spawn(path.join(APP_DIR, 'node_modules', '.bin', 'vite'), [APP_DIR, '--config', path.join(APP_DIR, 'vite.config.ts'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: cwdDir,
    stdio: ['ignore', viteLogFd, viteLogFd],
    env: { ...process.env, LANTERN_OPENCODE_BIN: path.join(__dirname, 'fake-opencode-acp.py') },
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
    const file = path.join(shotsDir, String(++shotIndex).padStart(2, '0') + '-' + slug(name) + '.png');
    try { await page.screenshot({ path: file }); } catch (error) { /* page may be closed */ }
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
    const context = await active.browser.newContext({ viewport: { width: 1440, height: 900 } });
    page = await context.newPage();
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.addInitScript(() => {
      try { window.localStorage.setItem('lantern-agent-provider-choice-v1', 'opencode'); } catch (error) { /* ignore */ }
    });

    const heading = () => page.locator('.set-stage h1').innerText();
    const quickOpen = async () => {
      await page.locator('.rail button[data-rail="settings"]').click();
      await page.waitForSelector('.settings-modal.quick-settings');
    };

    await step('open throwaway repo in the workbench', async () => {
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
      if ((await page.locator('.sidebar').count()) === 0) await page.locator('.topbar .sidebar-toggle').click();
    });

    await step('rail Settings opens Quick settings with only top-level controls', async () => {
      await quickOpen();
      const text = await page.locator('.quick-settings').innerText();
      assert(text.includes('Quick settings'), 'quick settings title missing');
      for (const label of ['Theme', 'Reduce motion', 'Show support folders', 'Open Syllabus on open']) {
        assert(text.includes(label), 'quick settings missing "' + label + '"');
      }
      assert(!/System reading|Check agent|Refresh now|Open Plugins/.test(text), 'quick settings still contains status/action blocks');
      assertEq(await page.locator('.quick-settings .st-seg').count(), 1, 'theme segmented count');
      assertEq(await page.locator('.quick-settings .switch').count(), 3, 'quick settings switch count');
      await shot('quick-dark');
    });

    await step('theme choice applies immediately and persists across close/reopen', async () => {
      await page.locator('.quick-settings .st-seg button', { hasText: 'Light' }).click();
      assertEq(await page.evaluate(() => document.documentElement.dataset.theme), 'light', 'theme after choosing Light');
      await page.locator('.quick-settings .st-seg button', { hasText: 'Dark' }).click();
      assertEq(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'theme after choosing Dark');
      const reduceMotion = page.locator('.quick-settings .switch').first();
      const before = await reduceMotion.getAttribute('aria-checked');
      await reduceMotion.click();
      const after = await reduceMotion.getAttribute('aria-checked');
      assert(before !== after, 'Reduce motion switch did not toggle');
      await page.keyboard.press('Escape');
      assertEq(await page.locator('.quick-settings').count(), 0, 'Escape should close quick settings');
      await page.keyboard.press('Meta+,');
      await page.waitForSelector('.quick-settings');
      assertEq(await page.locator('.quick-settings .switch').first().getAttribute('aria-checked'), after, 'Reduce motion did not persist');
      await page.locator('.quick-settings .switch').first().click();
      await page.keyboard.press('Escape');
    });

    await step('Open all settings lands on the Settings page (Appearance)', async () => {
      await quickOpen();
      await page.getByRole('button', { name: /Open all settings/ }).click();
      await page.waitForSelector('.set-stage');
      assertEq(await page.locator('.quick-settings').count(), 0, 'quick modal should close');
      const sections = await page.locator('.set-side .pg-side-item').allInnerTexts();
      assertEq(sections.join('|'), 'Appearance|Reading|Agent|Code map|Plugins|Data & about', 'settings sections');
      assertEq(await page.locator('.rail button[data-rail="settings"]').getAttribute('aria-current'), 'page', 'rail settings active state');
      assertEq((await page.locator('.topbar .breadcrumb').innerText()).trim(), 'Settings', 'breadcrumb');
      assertEq(await heading(), 'Appearance', 'default pane');
      await shot('page-appearance');
    });

    await step('Reading, Agent and Code map panes show their blocks', async () => {
      await page.locator('.set-side .pg-side-item', { hasText: 'Reading' }).click();
      await waitFor(async () => (await heading()) === 'Reading', 'Reading pane');
      const reading = await page.locator('.set-stage').innerText();
      assert(/Overview/.test(reading) && /System reading/.test(reading), 'Reading pane missing Overview/System reading');
      assertEq(await page.locator('.set-stage .switch').count(), 2, 'Reading pane switches');

      await page.locator('.set-side .pg-side-item', { hasText: 'Agent' }).click();
      await waitFor(async () => (await heading()) === 'Agent', 'Agent pane');
      assert((await page.locator('.set-stage').innerText()).includes('Check agent'), 'Agent pane missing Check agent');

      await page.locator('.set-side .pg-side-item', { hasText: 'Code map' }).click();
      await waitFor(async () => (await heading()) === 'Code map', 'Code map pane');
      const codeMap = await page.locator('.set-stage').innerText();
      assert(codeMap.includes('Refresh now') && codeMap.includes('Refresh on open'), 'Code map pane missing refresh controls');
      await shot('page-code-map');
    });

    await step('Plugins pane points to Plugins & Marketplace and opens Installed', async () => {
      await page.locator('.set-side .pg-side-item', { hasText: 'Plugins' }).click();
      await waitFor(async () => (await heading()) === 'Plugins', 'Plugins pane');
      assertEq(await page.locator('.set-stage .switch').count(), 0, 'Plugins pane must not duplicate plugin toggles');
      await page.locator('.set-stage').getByRole('button', { name: /Open Plugins & Marketplace/ }).click();
      await page.waitForSelector('.pg-side');
      await waitFor(async () => ((await page.locator('.pg-side .pg-side-item', { hasText: 'Installed' }).getAttribute('class')) || '').includes('active'), 'Installed tab active', 6000);
      assert((await page.locator('.pg-stage').innerText()).includes('Built in'), 'Installed tab missing Built in list');
    });

    await step('built-in plugins update from Updates and persist the applied version', async () => {
      const installed = await page.locator('.pg-stage').innerText();
      assert(installed.includes('2 updates available'), 'Built-in section should mention 2 updates available');
      assert(/System map[\s\S]*Update 0\.1\.1/.test(installed), 'System map row missing its update chip');
      assert(/Coverage & syllabus[\s\S]*Update 0\.1\.1/.test(installed), 'Coverage & syllabus row missing its update chip');
      assert(installed.includes('v0.1.1 · always installed'), 'Built-in row should show the shipped version');
      assertEq(await page.locator('.pg-side .pg-side-item', { hasText: 'Updates' }).locator('.pg-side-count').innerText(), '2', 'Updates badge counts built-in updates');

      await page.locator('.pg-side .pg-side-item', { hasText: 'Updates' }).click();
      await waitFor(async () => (await page.locator('.pg-stage h1').innerText()) === 'Updates', 'Updates tab');
      const updates = await page.locator('.pg-stage').innerText();
      assert(updates.includes('System map') && updates.includes('Coverage & syllabus'), 'Updates tab missing built-in updates');
      assert(updates.includes('0.1.0 → 0.1.1'), 'Updates tab missing the built-in version range');
      assert(updates.includes('nothing downloads on its own'), 'Updates lede should explain nothing downloads');

      const stateFile = path.join(cwdDir, '.lantern-dev-state.json');
      await page.locator('.pg-inst-row', { hasText: 'System map' }).getByRole('button', { name: /Update to 0\.1\.1/ }).click();
      await waitFor(async () => (await page.locator('.pg-inst-row', { hasText: 'System map' }).count()) === 0, 'System map update row cleared', 5000);
      assert((await page.locator('.toast').innerText()).includes('System map updated to 0.1.1'), 'update toast missing');
      await waitFor(() => {
        try {
          const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
          return saved && saved.plugins && saved.plugins.builtinVersions && saved.plugins.builtinVersions.system === '0.1.1';
        } catch (error) {
          return false;
        }
      }, 'system built-in update persisted');
      await page.locator('.pg-inst-row', { hasText: 'Coverage & syllabus' }).getByRole('button', { name: /Update to 0\.1\.1/ }).click();
      await waitFor(async () => (await page.locator('.pg-stage').innerText()).includes('You’re up to date'), 'updates cleared state', 5000);
      const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      assertEq(saved.plugins.builtinVersions.system, '0.1.1', 'system built-in version persisted');
      assertEq(saved.plugins.builtinVersions.coverage, '0.1.1', 'coverage built-in version persisted');
      assertEq(saved.plugins.builtins.system, true, 'updating keeps System map enabled');
      assertEq(saved.plugins.builtins.coverage, true, 'updating keeps Coverage & syllabus enabled');
      assertEq(await page.locator('.pg-side .pg-side-item', { hasText: 'Updates' }).locator('.pg-side-count').count(), 0, 'Updates badge clears');

      await page.locator('.pg-side .pg-side-item', { hasText: 'Installed' }).click();
      await waitFor(async () => (await page.locator('.pg-stage h1').innerText()) === 'Installed', 'Installed tab');
      const afterInstalled = await page.locator('.pg-stage').innerText();
      assert(!afterInstalled.includes('Update 0.1.1'), 'Installed tab still shows an update chip after applying updates');
      await page.locator('.pg-inst-row', { hasText: 'System map' }).locator('.pg-link-btn').click();
      await page.waitForSelector('.pg-detail');
      const detail = await page.locator('.pg-stage').innerText();
      assert(detail.includes('v0.1.1 · up to date'), 'Built-in detail should show the applied version as up to date');
      assert(!detail.includes('Update to 0.1.1'), 'Built-in detail should not offer the update again');
    });

    await step('palette reopens the Settings page on the last visited section', async () => {
      await page.keyboard.press('Meta+k');
      await page.waitForSelector('.palette');
      await page.locator('.palette input').fill('settings page');
      await sleep(150);
      await page.locator('.palette-item', { hasText: 'Open settings page' }).first().click();
      await page.waitForSelector('.set-stage');
      assertEq(await heading(), 'Plugins', 'settings should reopen on the last visited section');
    });

    await step('Data & about pane shows local data and change behaviour', async () => {
      await page.locator('.set-side .pg-side-item', { hasText: 'Data & about' }).click();
      await waitFor(async () => (await heading()) === 'Data & about', 'Data pane');
      const text = await page.locator('.set-stage').innerText();
      assert(text.includes('Local data') && text.includes('Changes apply immediately'), 'Data & about missing local data/changes cards');
      await shot('page-data');
    });

    await step('rail item leaves Settings; collapsed sidebar reopens on the page', async () => {
      await page.locator('.rail button[data-rail="system"]').click();
      await waitFor(async () => (await page.locator('.set-stage').count()) === 0, 'settings page closed');
      assertEq(await page.locator('.rail button[data-rail="settings"]').getAttribute('aria-current'), null, 'rail settings active after leaving');
      await page.locator('.topbar .sidebar-toggle').click();
      await waitFor(async () => (await page.locator('.sidebar').count()) === 0, 'sidebar collapsed', 4000);
      await quickOpen();
      await page.getByRole('button', { name: /Open all settings/ }).click();
      await page.waitForSelector('.set-side');
    });

    const failed = results.filter((result) => !result.ok);
    console.log('');
    console.log('settings smoke: ' + (results.length - failed.length) + '/' + results.length + ' passed; page errors: ' + pageErrors.length);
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
  console.error('settings smoke crashed: ' + error.message);
  cleanupSync(1);
});
