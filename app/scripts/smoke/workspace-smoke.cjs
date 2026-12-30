#!/usr/bin/env node
'use strict';

/*
 * Agent workspace multi-folder browser smoke (Playwright + Vite dev bridge).
 *
 * Drives the real Agent mode UI with seeded history across three folders:
 *   - rail lists threads from the workbench folder; filter menu counts folders
 *   - Choose folder adds new folders (second repo + plain notes folder) via the path dialog
 *   - choosing a folder starts a draft, an empty draft rebinds, a live thread stays intact
 *   - folder badges filter the rail and open that thread; search stays inside the view
 *   - archive + Undo, Archived read-only viewer, Restore + Undo, Delete permanently + Undo
 *   - running thread Stop & archive / Stop & delete confirmations cancel the turn and move away
 *   - rename and pin still work; no console/page errors
 *
 * Usage: node scripts/smoke/workspace-smoke.cjs [--keep] [--headed]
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

function loadPlaywright() {
  const candidates = ['playwright'];
  for (const dir of (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)) candidates.push(path.join(dir, 'playwright'));
  candidates.push(path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'playwright'));
  candidates.push('/Users/marianif/.nvm/versions/node/v24.24.0/lib/node_modules/playwright');
  for (const candidate of candidates) {
    try { return require(candidate); } catch (error) { /* try next */ }
  }
  console.error('Playwright is not installed for this Node runtime.');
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
function assert(condition, message) { if (!condition) throw new Error(message); }
function assertEq(actual, expected, message) {
  if (actual !== expected) throw new Error((message || 'value') + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
async function waitFor(fn, label, timeout = 8000, interval = 100) {
  const started = Date.now();
  let lastError = null;
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
      lastError = null;
    } catch (error) {
      lastError = error;
    }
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
  execFileSync('git', ['-c', 'user.name=Workspace Smoke', '-c', 'user.email=smoke@example.invalid', ...args], { cwd, stdio: 'ignore' });
}

async function main() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-workspace-smoke-'));
  const cwdDir = path.join(tempRoot, 'cwd');
  const repoA = path.join(tempRoot, 'alpha');
  const repoB = path.join(tempRoot, 'beta');
  const notes = path.join(tempRoot, 'notes');
  const shotsDir = path.join(tempRoot, 'shots');
  const acpLog = path.join(tempRoot, 'fake-acp.jsonl');
  active.tempRoot = tempRoot;
  for (const dir of [cwdDir, repoA, repoB, notes, shotsDir]) fs.mkdirSync(dir, { recursive: true });
  for (const dir of [repoA, repoB]) {
    git(dir, ['init', '-q']);
    fs.writeFileSync(path.join(dir, 'README.md'), '# ' + path.basename(dir) + '\n', 'utf8');
    git(dir, ['add', 'README.md']);
    git(dir, ['commit', '-qm', 'Initial commit']);
  }
  fs.writeFileSync(path.join(notes, 'todo.md'), '# Notes\n', 'utf8');
  // macOS /var is a symlink to /private/var: history and workspace folders are compared by canonical path.
  const repoAPath = fs.realpathSync(repoA);
  const repoBPath = fs.realpathSync(repoB);
  const notesPath = fs.realpathSync(notes);

  const T_A1 = 'First repo thread — summarize the shell layout';
  const T_A2 = 'Second repo thread — review the change panel';
  const T_B1 = 'Second folder thread — outline the notes';
  const T_N1 = 'Notes thread — group loose markdown';
  const folderAName = path.basename(repoA);
  const folderBName = path.basename(repoB);
  const notesName = path.basename(notes);

  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  const viteLog = path.join(tempRoot, 'vite.log');
  const viteLogFd = fs.openSync(viteLog, 'w');
  const viteBin = path.join(APP_DIR, 'node_modules', '.bin', 'vite');
  const vite = spawn(viteBin, [APP_DIR, '--config', path.join(APP_DIR, 'vite.config.ts'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: cwdDir,
    stdio: ['ignore', viteLogFd, viteLogFd],
    env: { ...process.env, LANTERN_OPENCODE_BIN: FAKE_OPENCODE, FAKE_ACP_LOG: acpLog },
  });
  active.vite = vite;
  let viteExited = false;
  vite.on('exit', () => { viteExited = true; });

  const results = [];
  const consoleErrors = [];
  const pageErrors = [];
  const shots = [];
  let page = null;
  let browser = null;

  const shot = async (name) => {
    if (!page) return;
    const file = path.join(shotsDir, String(shots.length + 1).padStart(2, '0') + '-' + slug(name) + '.png');
    try { await page.screenshot({ path: file }); shots.push(file); } catch (error) { /* page may be closed */ }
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

  const post = async (command, body) => {
    const response = await fetch(baseUrl + '/__lantern/' + command, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(command + ' failed: ' + text);
    try { return JSON.parse(text); } catch (error) { return text; }
  };
  const seedThread = async (folder, id, title, reply, updatedAt) => {
    const thread = {
      version: 1,
      repoPath: folder,
      provider: 'opencode',
      sessionId: null,
      model: null,
      effort: null,
      items: [
        { id: 'u-' + id, kind: 'user', text: title },
        { id: 'a-' + id, kind: 'assistant', text: reply, streaming: false, messageId: null },
      ],
      updatedAt,
    };
    const meta = { id, title, createdAt: updatedAt - 1000, updatedAt, model: null, sessionId: null, turns: 1, preview: reply };
    await post('agent_history_save', { repoPath: folder, scope: null, id, thread, meta });
  };

  // UI helpers
  const threadTitle = () => page.locator('.agent-thread-head-slot .agent-thread-head h1').innerText();
  const folderName = () => page.locator('#agent-folder-btn .agent-folder-name').innerText();
  const folderPath = () => page.locator('#agent-folder-btn .agent-folder-path').innerText();
  const filterLabel = () => page.locator('#agent-folder-filter .agent-rail-filter-label').innerText();
  const railCount = () => page.locator('.agent-rail-count').innerText();
  const row = (title) => page.locator('.agent-thread-rail .agent-rail-item').filter({ hasText: title }).first();
  const rowTitles = () => page.locator('.agent-thread-rail .agent-rail-item .agent-rail-title').allInnerTexts();
  const activeTitle = async () => (await page.locator('.agent-thread-rail .agent-rail-item.active .agent-rail-title').count())
    ? page.locator('.agent-thread-rail .agent-rail-item.active .agent-rail-title').innerText()
    : null;
  const openFilter = async () => {
    await page.click('#agent-folder-filter');
    await page.waitForSelector('.agent-rail-menu .agent-rail-pick-row');
  };
  const filterRows = () => page.$$eval('.agent-rail-menu .agent-rail-pick-row', (els) => els.map((el) => ({
    value: el.getAttribute('data-filter-value'),
    name: el.querySelector('.agent-rail-pick-name').childNodes[0].textContent.trim(),
    count: el.querySelector('.agent-rail-pick-count').textContent.trim(),
    checked: el.getAttribute('aria-checked') === 'true',
  })));
  const pickFilter = async (value) => { await page.click('.agent-rail-menu [data-filter-value="' + value + '"]'); };
  const openRowMenu = async (title) => {
    const item = row(title);
    await item.scrollIntoViewIfNeeded();
    await item.hover();
    await item.locator('.agent-rail-icon-btn[aria-label="Thread actions"]').click();
    await page.waitForSelector('.agent-rail-menu .agent-rail-menu-item');
  };
  const menuLabels = () => page.locator('.agent-rail-menu .agent-rail-menu-item').allInnerTexts();
  const clickMenuItem = async (label) => {
    const items = page.locator('.agent-rail-menu .agent-rail-menu-item');
    const count = await items.count();
    for (let i = 0; i < count; i++) {
      const text = (await items.nth(i).innerText()).trim();
      if (text === label) { await items.nth(i).click(); return; }
    }
    throw new Error('Menu item not found: ' + label + ' in ' + JSON.stringify(await menuLabels()));
  };
  const clickConfirm = async (label) => {
    const buttons = page.locator('.agent-rail-menu-confirm .btn');
    const count = await buttons.count();
    for (let i = 0; i < count; i++) {
      if ((await buttons.nth(i).innerText()).trim() === label) { await buttons.nth(i).click(); return; }
    }
    throw new Error('Confirm button not found: ' + label);
  };
  const chooseFolderPath = async (folderPathValue) => {
    await page.click('#agent-folder-btn');
    await page.waitForSelector('.agent-folder-menu');
    await page.click('.agent-folder-menu [data-folder-action="choose"]');
    await page.waitForSelector('#agent-folder-path');
    await page.fill('#agent-folder-path', folderPathValue);
    await page.getByRole('button', { name: /Use folder/ }).click();
    await waitFor(async () => (await page.locator('#agent-folder-path').count()) === 0, 'folder dialog closed', 8000);
  };
  const pickWorkingFolder = async (folderPathValue) => {
    await page.click('#agent-folder-btn');
    await page.waitForSelector('.agent-folder-menu');
    await page.locator('.agent-folder-menu [data-folder-path]').filter({ hasText: folderPathValue }).click();
    await waitFor(async () => (await page.locator('.agent-folder-menu').count()) === 0, 'folder menu closed', 3000);
  };
  const waitLiveThread = async (title) => {
    await waitFor(async () => (await page.locator('.agent-archived').count()) === 0
      && (await page.locator('.agent-workspace-dock .agent-panel:not(.agent-archived)').count()) === 1, 'live agent panel', 10000);
    await waitFor(async () => (await threadTitle()) === title, 'header title ' + title, 10000);
  };
  const waitArchived = async (title) => {
    await page.waitForSelector('.agent-archived', { timeout: 10000 });
    await waitFor(async () => (await page.locator('.agent-archived .agent-thread-head h1').innerText()) === title, 'archived title ' + title, 8000);
    await waitFor(async () => (await page.locator('.agent-archived-transcript').innerText()).length > 0, 'archived transcript', 8000);
  };
  const toastText = () => page.locator('.agent-rail-undo .agent-rail-undo-text').innerText();
  const undoLast = async () => { await page.locator('.agent-rail-undo button').click(); };

  try {
    await waitFor(async () => {
      if (viteExited) throw new Error('Vite exited early; see ' + viteLog);
      try { return (await fetch(baseUrl + '/')).ok; } catch (error) { return false; }
    }, 'Vite dev server', 30000, 200);

    const now = Date.now();
    await seedThread(repoAPath, 'c-a1', T_A1, 'Seeded reply for alpha one.', now - 5000);
    await seedThread(repoAPath, 'c-a2', T_A2, 'Seeded reply for alpha two.', now - 2500);
    await seedThread(repoBPath, 'c-b1', T_B1, 'Seeded reply for beta one.', now - 1000);
    await seedThread(notesPath, 'c-n1', T_N1, 'Seeded reply for notes one.', now - 1500);

    browser = await chromium.launch({ headless: !HEADED });
    active.browser = browser;
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    page = await context.newPage();
    await page.addInitScript(() => {
      try { window.localStorage.setItem('lantern-agent-provider-choice-v1', 'opencode'); } catch (error) { /* ignore */ }
    });
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      consoleErrors.push({ text: message.text(), url: message.location().url || '' });
    });
    page.on('pageerror', (error) => pageErrors.push({ message: error.message, stack: error.stack || '' }));

    const openWorkbench = async () => {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.welcome-wrap', { timeout: 20000 });
      await page.getByRole('button', { name: /Open folder/ }).click();
      await page.waitForSelector('#folder-path');
      await page.fill('#folder-path', repoAPath);
      await page.getByRole('button', { name: /Open repository/ }).click();
      await page.waitForSelector('.rail', { timeout: 30000 });
      await sleep(500);
      if (await page.locator('#rf-explore').count()) {
        await page.locator('#rf-explore').click();
        await waitFor(async () => (await page.locator('#reading-layer').count()) === 0, 'reading layer closed', 8000);
      }
    };
    const enterAgentMode = async () => {
      await page.locator('.shell-mode button[title="Agent mode"]').click();
      await page.waitForSelector('.agent-thread-rail', { timeout: 10000 });
      await waitFor(async () => (await page.locator('.agent-workspace-dock .agent-panel:not(.agent-archived)').count()) === 1, 'Agent panel mounted', 15000);
      await waitFor(async () => (await page.locator('.agent-panel .agent-provider').innerText()).includes('OpenCode'), 'OpenCode ready in Agent mode', 12000);
    };

    await step('Agent mode opens the workbench folder history and lists its threads', async () => {
      await openWorkbench();
      await enterAgentMode();
      await waitLiveThread(T_A2);
      assertEq(await filterLabel(), 'All folders', 'filter label');
      assertEq(await railCount(), '2', 'threads in view');
      assertEq(await folderName(), folderAName, 'working folder name');
      assertEq(await folderPath(), repoAPath, 'working folder path');
      assert((await page.locator('.agent-thread-head-slot .agent-thread-sub').innerText()).includes(folderAName), 'thread header should name the working folder');
      assert((await page.locator('.agent-thread-rail').innerText()).includes(T_A1), 'first thread missing from rail');
      assert(!(await page.locator('.agent-thread-rail').innerText()).includes(T_B1), 'other folders must not be listed before they are known');
      await waitFor(async () => (await page.locator('.agent-panel .agent-transcript').innerText()).includes('Seeded reply for alpha two.'), 'seeded active transcript', 8000);
      const contextToggle = page.locator('.agent-thread-head-slot .agent-context-toggle');
      assert(!(await contextToggle.isDisabled()), 'Context toggle should be enabled for a thread in the workbench folder');
      await contextToggle.click();
      await waitFor(async () => (await page.locator('.workspace.shell-agent.context-open').count()) === 1, 'Context pane opens for a workbench-folder thread', 6000);
      assert(await page.locator('.stage-wrap').isVisible(), 'Context stage should be visible');
      await shot('agent-mode-context-open');
      await contextToggle.click();
      await waitFor(async () => (await page.locator('.workspace.shell-agent.context-closed').count()) === 1, 'Context pane closes', 4000);
      await shot('agent-mode-seeded');
    });

    await step('filter menu counts folders and choosing a folder opens its first thread', async () => {
      await openFilter();
      await page.waitForTimeout(220);
      await shot('filter-menu');
      const rows = await filterRows();
      assertEq(rows.map((item) => item.name).join(','), 'All folders,' + folderAName + ',Archived', 'filter rows');
      assertEq(rows.map((item) => item.count).join(','), '2,2,0', 'filter counts');
      assert(rows[0].checked, 'All folders should be checked');
      await page.keyboard.press('Escape');
    });

    await step('Choose folder adds a repository folder and starts a draft there', async () => {
      await page.click('#agent-folder-btn');
      await page.waitForSelector('.agent-folder-menu');
      await page.waitForTimeout(220);
      await shot('folder-selector-menu');
      await page.click('.agent-folder-menu [data-folder-action="choose"]');
      await page.waitForSelector('#agent-folder-path');
      await page.fill('#agent-folder-path', path.join(tempRoot, 'does-not-exist'));
      await page.getByRole('button', { name: /Use folder/ }).click();
      await waitFor(async () => (await page.locator('.folder-dialog-error').count()) === 1 && (await page.locator('.folder-dialog-error').innerText()).includes('Folder not found'), 'missing folder error in dialog', 5000);
      await shot('folder-dialog-error');
      await page.fill('#agent-folder-path', repoBPath);
      await page.getByRole('button', { name: /Use folder/ }).click();
      await waitFor(async () => (await page.locator('#agent-folder-path').count()) === 0, 'folder dialog closed', 8000);
      await waitLiveThread('New thread');
      await waitFor(async () => (await folderName()) === folderBName && (await folderPath()) === repoBPath, 'folder selector on beta', 8000);
      await waitFor(async () => (await rowTitles()).includes(T_B1), 'beta history loaded into rail', 8000);
      assert((await page.locator('.agent-rail-item.agent-rail-draft').count()) === 1, 'draft row should be shown in the active folder');
      assertEq(await activeTitle(), 'New thread', 'active draft row');
      await waitFor(async () => (await page.locator('.agent-panel .agent-input').getAttribute('placeholder')).includes('Ask about ' + folderBName), 'composer placeholder names the folder', 6000);
      await shot('draft-in-beta');
    });

    await step('an empty draft rebinds when choosing another folder; the folder is added to the rail', async () => {
      await chooseFolderPath(notes);
      await waitLiveThread('New thread');
      await waitFor(async () => (await folderName()) === notesName && (await folderPath()) === notesPath, 'folder selector on notes', 8000);
      await waitFor(async () => (await rowTitles()).includes(T_N1), 'notes history loaded into rail', 8000);
      assertEq(await page.locator('.agent-rail-item.agent-rail-draft').count(), 1, 'still exactly one draft row after rebinding');
      const draft = page.locator('.agent-rail-item.agent-rail-draft');
      assert((await draft.innerText()).includes(notesName), 'draft row should show the rebound folder');
      await openFilter();
      const rows = await filterRows();
      assertEq(rows.map((item) => item.name).join(','), 'All folders,' + folderAName + ',' + folderBName + ',' + notesName + ',Archived', 'folders after adding both');
      assertEq(rows.map((item) => item.count).join(','), '4,2,1,1,0', 'active counts across folders');
      await page.keyboard.press('Escape');
      await shot('folders-added');
    });

    await step('selecting a live thread in another folder and choosing a folder starts a new draft', async () => {
      await page.locator('.agent-rail-item').filter({ hasText: T_B1 }).click();
      await waitLiveThread(T_B1);
      await waitFor(async () => (await folderName()) === folderBName, 'selector follows selected thread folder', 5000);
      await waitFor(async () => (await page.locator('.agent-panel .agent-transcript').innerText()).includes('Seeded reply for beta one.'), 'beta transcript', 8000);
      assert(await page.locator('.agent-thread-head-slot .agent-context-toggle').isDisabled(), 'Context should be disabled for a thread outside the workbench folder');
      assertEq(await page.locator('.workspace.shell-agent.context-closed').count(), 1, 'Context stays closed for another folder');
      await page.keyboard.press('Escape').catch(() => undefined);
      // select alpha thread first so choosing beta creates a separate draft
      await page.locator('.agent-rail-item').filter({ hasText: T_A1 }).click();
      await waitLiveThread(T_A1);
      await pickWorkingFolder(repoBPath);
      await waitLiveThread('New thread');
      await waitFor(async () => (await folderName()) === folderBName && (await folderPath()) === repoBPath, 'draft started in beta', 8000);
      assert((await rowTitles()).includes(T_B1), 'existing beta thread must stay in the rail');
      assert((await page.locator('.agent-rail-item.agent-rail-draft').count()) === 1, 'new draft row visible');
      await shot('new-draft-beta');
    });

    await step('folder badge filters the rail, opens that thread and search stays inside the view', async () => {
      const item = row(T_B1);
      await item.hover();
      await item.locator('.agent-rail-folder-link').click();
      await waitLiveThread(T_B1);
      assertEq(await filterLabel(), folderBName, 'filter label after folder badge');
      await waitFor(async () => (await page.locator('.agent-thread-rail .agent-rail-item').count()) === 1, 'rail shows only beta threads', 4000);
      assertEq(await activeTitle(), T_B1, 'active row after badge filter');
      await page.click('.agent-rail-head-btn[aria-label="Search threads"]');
      await page.fill('.agent-rail-search input', 'outline');
      await waitFor(async () => (await railCount()) === '1/1', 'search count inside folder view', 4000);
      assert((await rowTitles()).includes(T_B1), 'matching thread visible in folder search');
      await page.click('.agent-rail-search button[aria-label="Clear search"]');
      await page.click('.agent-rail-head-btn[aria-label="Search threads"]');
      await openFilter();
      const rows = await filterRows();
      assert(rows.find((itemRow) => itemRow.name === folderBName).checked, 'beta should be checked in the filter menu');
      await pickFilter('all');
      await waitFor(async () => (await filterLabel()) === 'All folders', 'back to all folders', 4000);
      await waitFor(async () => (await page.locator('.agent-thread-rail .agent-rail-item').count()) >= 4, 'all active threads visible again', 4000);
    });

    await step('archiving is undoable and Archived is a read-only view', async () => {
      await openRowMenu(T_A1);
      assertEq((await menuLabels()).join(' | '), 'Pin to top | Rename | Move up | Move down | Archive | Delete thread', 'active row menu labels');
      await clickMenuItem('Archive');
      await waitFor(async () => (await toastText()) === 'Archived “' + T_A1 + '”', 'archive toast', 5000);
      await waitFor(async () => !(await rowTitles()).includes(T_A1), 'archived thread leaves active list', 4000);
      await undoLast();
      await waitFor(async () => (await rowTitles()).includes(T_A1), 'Undo restores archived thread', 5000);
      await openFilter();
      assertEq((await filterRows()).map((item) => item.name + ':' + item.count).join(','), 'All folders:4,' + folderAName + ':2,' + folderBName + ':1,' + notesName + ':1,Archived:0', 'counts after undo');

      await pickFilter('archived');
      await page.waitForSelector('.agent-thread-rail .agent-rail-empty');
      assert((await page.locator('.agent-thread-rail .agent-rail-empty').innerText()).includes('No archived threads'), 'empty archived state');
      await page.locator('.agent-thread-rail .agent-rail-empty .btn').click();
      await waitFor(async () => (await filterLabel()) === 'All folders', 'empty archived button returns to all', 4000);

      await openRowMenu(T_A1);
      await clickMenuItem('Archive');
      await waitFor(async () => (await toastText()) === 'Archived “' + T_A1 + '”', 'archive toast again', 5000);
      await openFilter();
      await pickFilter('archived');
      await waitArchived(T_A1);
      await waitFor(async () => (await page.locator('.agent-archived-transcript').innerText()).includes('Seeded reply for alpha one.'), 'archived transcript content', 6000);
      assert((await page.locator('.agent-archived-lock').innerText()).includes('This thread is archived — restore it to continue'), 'archived read-only lock text');
      assertEq(await page.locator('.agent-panel .agent-input').count(), 0, 'no live composer for archived thread');
      assertEq(await page.locator('.agent-thread-rail .agent-rail-item').count(), 1, 'only the archived thread in Archived view');
      await page.locator('.agent-thread-rail .agent-rail-item.active').hover();
      await openRowMenu(T_A1);
      assertEq((await menuLabels()).join(' | '), 'Restore to active | Rename | Delete permanently', 'archived row menu labels');
      await shot('archived-view');
      await page.waitForTimeout(220);
      await shot('archived-menu');
    });

    await step('Restore opens the live thread, Undo restore returns to Archived, Delete permanently is undoable', async () => {
      await clickMenuItem('Restore to active');
      await waitLiveThread(T_A1);
      await waitFor(async () => (await page.locator('.agent-panel .agent-transcript').innerText()).includes('Seeded reply for alpha one.'), 'restored transcript live', 8000);
      assertEq(await filterLabel(), 'All folders', 'Restore switches filter to All folders');
      await waitFor(async () => (await toastText()) === 'Restored “' + T_A1 + '”', 'restore toast', 5000);
      await undoLast();
      await waitArchived(T_A1);
      assertEq(await filterLabel(), 'Archived', 'Undo restore returns to the archived filter');
      await waitFor(async () => (await rowTitles()).join('|') === T_A1, 'archived row active again', 4000);

      await openRowMenu(T_A1);
      await clickMenuItem('Delete permanently');
      await waitFor(async () => (await toastText()) === 'Deleted “' + T_A1 + '”', 'delete toast', 5000);
      await waitFor(async () => (await filterLabel()) === 'All folders', 'deleting the last archived thread returns to active threads', 6000);
      await waitFor(async () => (await page.locator('.agent-archived').count()) === 0, 'live panel back after deleting archived thread', 8000);
      assert(!(await rowTitles()).includes(T_A1), 'deleted thread gone from the rail');
      await undoLast();
      await waitArchived(T_A1);
      await waitFor(async () => (await page.locator('.agent-archived-transcript').innerText()).includes('Seeded reply for alpha one.'), 'undo delete restores archived transcript', 6000);
      assertEq(await filterLabel(), 'Archived', 'undo delete restores the previous filter');
      await shot('archived-restored-by-undo');

      await openFilter();
      await pickFilter('all');
      await waitFor(async () => (await filterLabel()) === 'All folders', 'back to all', 4000);
      await waitFor(async () => (await page.locator('.agent-thread-rail .agent-rail-item.active').count()) === 1, 'one live thread selected in All folders', 8000);
      await waitFor(async () => (await page.locator('.agent-workspace-dock .agent-panel:not(.agent-archived)').count()) === 1, 'live panel visible in All folders', 8000);
      assert(!(await rowTitles()).includes(T_A1), 'a thread restored by Undo stays archived and out of All folders');
    });

    await step('running thread requires Stop confirmation to archive and Undo brings it back', async () => {
      await page.locator('.agent-rail-item').filter({ hasText: T_A2 }).click();
      await waitLiveThread(T_A2);
      await waitFor(async () => (await page.locator('.agent-panel .agent-input').count()) === 1 && !(await page.locator('.agent-panel .agent-input').isDisabled()), 'composer ready', 10000);
      await page.fill('.agent-panel .agent-input', 'ASK_QUESTION');
      await page.keyboard.press('Enter');
      await waitFor(async () => (await page.locator('.agent-question-dock .agent-question-card').count()) === 1, 'thread running with a pending question', 8000);
      await waitFor(async () => (await row(T_A2).locator('.agent-rail-state').innerText()).includes('Working'), 'running row shows Working', 4000);
      await openRowMenu(T_A2);
      const runningLabels = await menuLabels();
      assert(runningLabels.includes('Stop & archive…') && runningLabels.includes('Stop & delete…'), 'running menu should show Stop actions: ' + JSON.stringify(runningLabels));
      await page.waitForTimeout(220);
      await shot('running-row-menu');
      await clickMenuItem('Stop & archive…');
      assertEq((await page.locator('.agent-rail-menu .agent-rail-menu-note').innerText()).trim(), 'Stop the running turn and archive this thread?', 'archive confirmation text');
      await page.waitForTimeout(220);
      await shot('running-archive-confirm');
      await clickConfirm('Cancel');
      assertEq(await page.locator('.agent-rail-menu').count(), 0, 'cancel closes the menu');
      await waitFor(async () => (await page.locator('.agent-question-dock .agent-question-card').count()) === 1, 'thread keeps running after cancel', 4000);
      await openRowMenu(T_A2);
      await clickMenuItem('Stop & archive…');
      await clickConfirm('Stop & archive');
      await waitFor(async () => (await toastText()) === 'Archived “' + T_A2 + '”', 'running archive toast', 8000);
      await waitFor(async () => !(await rowTitles()).includes(T_A2), 'running thread archived', 6000);
      await waitFor(async () => (await page.locator('.agent-question-dock').count()) === 0 && (await page.locator('.agent-panel .agent-send-btn.stop').count()) === 0, 'turn stopped after archive', 8000);
      await waitFor(async () => (await page.locator('.agent-archived').count()) === 0 && (await page.locator('.agent-workspace-dock .agent-panel:not(.agent-archived)').count()) === 1, 'panel moved to another thread or draft', 8000);
      await undoLast();
      await waitFor(async () => (await rowTitles()).includes(T_A2), 'Undo archive restores running thread', 8000);
      await waitLiveThread(T_A2);
      await shot('running-archived-undone');
    });

    await step('running thread Stop & delete confirmation deletes and Undo restores it', async () => {
      await waitFor(async () => (await page.locator('.agent-panel .agent-input').count()) === 1 && !(await page.locator('.agent-panel .agent-input').isDisabled()), 'composer ready for second turn', 10000);
      await page.fill('.agent-panel .agent-input', 'ASK_QUESTION');
      await page.keyboard.press('Enter');
      await waitFor(async () => (await page.locator('.agent-question-dock .agent-question-card').count()) === 1, 'thread running again with a pending question', 8000);
      await openRowMenu(T_A2);
      await clickMenuItem('Stop & delete…');
      assertEq((await page.locator('.agent-rail-menu .agent-rail-menu-note').innerText()).trim(), 'Stop the running turn and delete this thread?', 'delete confirmation text');
      await clickConfirm('Stop & delete');
      await waitFor(async () => (await toastText()) === 'Deleted “' + T_A2 + '”', 'running delete toast', 8000);
      await waitFor(async () => !(await rowTitles()).includes(T_A2), 'running thread deleted', 6000);
      await waitFor(async () => (await page.locator('.agent-question-dock').count()) === 0 && (await page.locator('.agent-panel .agent-send-btn.stop').count()) === 0, 'turn stopped after delete', 8000);
      await undoLast();
      await waitFor(async () => (await rowTitles()).includes(T_A2), 'Undo delete restores thread', 8000);
      await waitLiveThread(T_A2);
      await waitFor(async () => (await page.locator('.agent-panel .agent-transcript').innerText()).includes('Seeded reply for alpha two.'), 'restored transcript after undo delete', 8000);
    });

    await step('a draft becomes a saved thread after the first turn without re-opening', async () => {
      await page.locator('.agent-rail-head-btn.add').click();
      await waitLiveThread('New thread');
      await waitFor(async () => (await page.locator('.agent-panel .agent-input').count()) === 1 && !(await page.locator('.agent-panel .agent-input').isDisabled()), 'draft composer ready', 10000);
      const folderBefore = await folderName();
      await page.fill('.agent-panel .agent-input', 'Draft hello');
      await page.keyboard.press('Enter');
      await waitFor(async () => (await page.locator('.agent-panel .agent-transcript').innerText()).includes('Hello from fake OpenCode'), 'fake reply in draft', 10000);
      await waitFor(async () => (await rowTitles()).includes('Draft hello'), 'saved draft appears in rail', 8000);
      await waitFor(async () => (await page.locator('.agent-rail-item.agent-rail-draft').count()) === 0, 'draft row replaced by the saved thread', 6000);
      await waitFor(async () => (await activeTitle()) === 'Draft hello' && (await threadTitle()) === 'Draft hello', 'saved thread active and titled', 6000);
      assertEq(await folderName(), folderBefore, 'saved draft keeps its working folder');
      await waitFor(async () => (await page.locator('.agent-panel .agent-send-btn.stop').count()) === 0, 'first turn finished', 6000);
      await shot('draft-saved');
    });

    await step('rename and pin still work across folders', async () => {
      await openRowMenu(T_B1);
      await clickMenuItem('Rename');
      const input = page.locator('.agent-rail-item .agent-rail-rename');
      await waitFor(async () => (await input.count()) === 1, 'rename input', 3000);
      await input.fill('Renamed beta thread');
      await page.keyboard.press('Enter');
      await waitFor(async () => (await rowTitles()).includes('Renamed beta thread'), 'renamed row title', 4000);
      const betaRow = row('Renamed beta thread');
      await betaRow.hover();
      await betaRow.locator('.agent-rail-icon-btn[aria-label="Pin thread"]').click();
      await waitFor(async () => (await page.locator('.agent-thread-rail .agent-rail-section[aria-label="Pinned threads"]').count()) === 1, 'pinned section appears', 4000);
      assert((await page.locator('.agent-thread-rail .agent-rail-section[aria-label="Pinned threads"]').innerText()).includes('Renamed beta thread'), 'pinned thread moved to Pinned');
      await shot('renamed-pinned');
    });

    await step('folders, archive, pin, rename and active thread persist across reload', async () => {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.welcome-wrap', { timeout: 20000 });
      await page.getByRole('button', { name: /Open folder/ }).click();
      await page.waitForSelector('#folder-path');
      await page.fill('#folder-path', repoAPath);
      await page.getByRole('button', { name: /Open repository/ }).click();
      await page.waitForSelector('.agent-thread-rail', { timeout: 30000 });
      if (await page.locator('#rf-explore').count()) {
        await page.locator('#rf-explore').click();
        await waitFor(async () => (await page.locator('#reading-layer').count()) === 0, 'reading layer closed after reload', 8000);
      }
      await waitFor(async () => (await page.locator('.agent-workspace-dock .agent-panel:not(.agent-archived)').count()) === 1, 'live panel after reload', 15000);
      await waitFor(async () => (await page.locator('.agent-panel .agent-provider').innerText()).includes('OpenCode'), 'provider ready after reload', 12000);
      await waitLiveThread('Draft hello');
      await waitFor(async () => (await page.locator('.agent-panel .agent-transcript').innerText()).includes('Hello from fake OpenCode'), 'saved draft transcript after reload', 10000);
      assertEq(await filterLabel(), 'All folders', 'filter resets to All folders after reload');
      assertEq(await folderName(), folderAName, 'working folder restored with the active saved thread');
      const titles = await rowTitles();
      assert(titles.includes('Renamed beta thread') && titles.includes(T_A2) && titles.includes(T_N1), 'saved threads from all folders should be listed: ' + JSON.stringify(titles));
      assert(!titles.includes(T_A1), 'archived thread stays out of the active list after reload');
      assert((await page.locator('.agent-thread-rail .agent-rail-section[aria-label="Pinned threads"]').innerText()).includes('Renamed beta thread'), 'pin and rename persisted');
      await openFilter();
      const rows = await filterRows();
      assertEq(rows.map((item) => item.name + ':' + item.count).join(','), 'All folders:4,' + folderAName + ':2,' + folderBName + ':1,' + notesName + ':1,Archived:1', 'folder counts after reload');
      await pickFilter('archived');
      await waitArchived(T_A1);
      assertEq(await page.locator('.agent-archived-lock').count(), 1, 'archived thread is read-only after reload');
      await openFilter();
      await pickFilter('all');
      await waitFor(async () => (await filterLabel()) === 'All folders' && (await page.locator('.agent-workspace-dock .agent-panel:not(.agent-archived)').count()) === 1, 'back to All folders with a live panel after reload check', 8000);
      await shot('after-reload');
    });

    await step('no page errors and no unexpected console errors', async () => {
      assertEq(pageErrors.length, 0, 'page errors: ' + JSON.stringify(pageErrors));
      // The invalid-folder check expects the dev bridge's 500 for agent_resolve_folder; Chromium logs that failed request.
      const unexpected = consoleErrors.filter((entry) => !(entry.text.includes('status of 500') && entry.url.endsWith('/__lantern/agent_resolve_folder')));
      assertEq(unexpected.length, 0, 'console errors: ' + JSON.stringify(unexpected));
    });

    const passed = results.filter((item) => item.ok).length;
    const failed = results.filter((item) => !item.ok).length;
    console.log('\nAgent workspace smoke: ' + passed + '/' + results.length + ' checks passed' + (failed ? ' (' + failed + ' failed)' : ''));
    if (KEEP) console.log('Kept artifacts in ' + tempRoot + ' (log: ' + acpLog + ', screenshots: ' + shotsDir + ')');
    if (failed) process.exitCode = 1;
  } catch (error) {
    console.error('Agent workspace smoke aborted: ' + (error && error.stack ? error.stack : String(error)));
    if (!KEEP) {
      try { console.error('Vite log tail:\n' + fs.readFileSync(viteLog, 'utf8').slice(-2000)); } catch (logError) { /* ignore */ }
    }
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (vite.exitCode === null) vite.kill('SIGKILL');
    cleanupSync(KEEP ? undefined : process.exitCode || 0);
  }
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : String(error));
  cleanupSync(1);
});
