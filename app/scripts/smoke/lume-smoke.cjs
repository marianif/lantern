#!/usr/bin/env node
'use strict';

/*
 * Lume browser smoke (Playwright + Vite dev bridge) for the D · Quaderno interface.
 *
 * Starts the Vite dev server with its working directory inside a throwaway temp
 * folder (so .lantern-dev-state.json never touches app/), opens a throwaway git
 * repository, installs plugins/lume as a project-scoped local plugin and drives
 * the real Lume surface inside the Lantern host:
 *   Desk (no native sidebar panel) → settings popover → Path overview →
 *   Sitting lesson (all lab kinds + Ask the tutor + Prepare lab files) →
 *   persistence across reopen → Review deck (empty state, Space/1/2 keys, drag) →
 *   single-page Calibration with live profile + interviewer attach → Profile →
 *   bridge card / At the table → debrief → Play it live (sparring) →
 *   Generate a path (modal focus/Escape, track-author brief, polling, invalid file) →
 *   re-calibrate and skip the check.
 *
 * Usage:
 *   node scripts/smoke/lume-smoke.cjs [--keep] [--headed]
 */

const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const APP_DIR = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(APP_DIR, '..');
const PLUGIN_DIR = path.join(REPO_ROOT, 'plugins', 'lume');
const TRACKS_DIR = path.join(PLUGIN_DIR, 'content', 'tracks');
const KEEP = process.argv.includes('--keep');
const HEADED = process.argv.includes('--headed');
const DAY_MS = 24 * 60 * 60 * 1000;

function durationLabel(minutes) {
  const total = Number(minutes);
  if (total >= 60) {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return h + 'h' + (m ? ' ' + String(m).padStart(2, '0') + 'm' : '');
  }
  return total + 'm';
}

function loadCuratedTracks() {
  return fs
    .readdirSync(TRACKS_DIR)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
      const raw = JSON.parse(fs.readFileSync(path.join(TRACKS_DIR, file), 'utf8'));
      return {
        id: String(raw.id),
        title: String(raw.title),
        summary: String(raw.summary),
        lessons: Array.isArray(raw.lessons) ? raw.lessons.length : 0,
        minutes: Number(raw.minutes),
        durationLabel: durationLabel(raw.minutes),
      };
    });
}

const CURATED_TRACKS = loadCuratedTracks();
function curatedTrack(id) {
  const track = CURATED_TRACKS.find((item) => item.id === id);
  if (!track) throw new Error('Missing curated track ' + id + ' in ' + TRACKS_DIR);
  return track;
}
const DEVOPS_TRACK = curatedTrack('devops-for-developers');
const RUST_TRACK = curatedTrack('rust-for-typescript-developers');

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
  if (actual !== expected) {
    throw new Error((message || 'value') + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
  }
}
function expectNoThrow(fn, message) {
  try {
    fn();
  } catch (error) {
    throw new Error(message + ' (' + error.message + ')');
  }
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
    if (Date.now() - started > timeout) {
      throw new Error('Timed out waiting for ' + label + (lastError ? ' (' + lastError.message + ')' : ''));
    }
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
  execFileSync('git', ['-c', 'user.name=Lume Smoke', '-c', 'user.email=smoke@example.invalid', ...args], { cwd, stdio: 'ignore' });
}

async function main() {
  assert(fs.existsSync(path.join(PLUGIN_DIR, 'plugin.json')), 'Lume plugin not found at ' + PLUGIN_DIR);
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-lume-smoke-'));
  const cwdDir = path.join(tempRoot, 'cwd');
  const repoDir = path.join(tempRoot, 'repo');
  const shotsDir = path.join(tempRoot, 'shots');
  active.tempRoot = tempRoot;
  fs.mkdirSync(cwdDir, { recursive: true });
  fs.mkdirSync(repoDir, { recursive: true });
  fs.mkdirSync(shotsDir, { recursive: true });
  git(repoDir, ['init', '-q']);
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Lume smoke repo\n', 'utf8');
  git(repoDir, ['add', 'README.md']);
  git(repoDir, ['commit', '-qm', 'Initial commit']);

  const lumeDir = path.join(repoDir, '.lantern', 'lume');
  const customDir = path.join(lumeDir, 'tracks', 'custom');
  const stateFile = path.join(repoDir, '.lantern', 'plugin-data', 'lume.json');
  const readState = () => {
    const all = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    return all.lume || all;
  };
  const writeState = (mutate) => {
    const all = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const store = all.lume || all;
    mutate(store);
    if (!all.lume) all.lume = store;
    fs.writeFileSync(stateFile, JSON.stringify(all, null, 2) + '\n', 'utf8');
  };
  const customTrackPath = path.join(customDir, 'sql-indexing-for-backend-developers.json');

  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  const viteLog = path.join(tempRoot, 'vite.log');
  const viteLogFd = fs.openSync(viteLog, 'w');
  const viteBin = path.join(APP_DIR, 'node_modules', '.bin', 'vite');
  const vite = spawn(viteBin, [APP_DIR, '--config', path.join(APP_DIR, 'vite.config.ts'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: cwdDir,
    stdio: ['ignore', viteLogFd, viteLogFd],
    env: { ...process.env, LANTERN_OPENCODE_BIN: path.join(__dirname, 'fake-opencode-acp.py') },
  });
  active.vite = vite;
  let viteExited = false;
  vite.on('exit', () => { viteExited = true; });

  let browser = null;
  const results = [];
  const consoleErrors = [];
  const pageErrors = [];
  const httpFailures = [];
  const shots = [];
  let page = null;
  let pframe = null;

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

  const refreshFrame = () => {
    pframe = page.frames().find((frame) => frame.url().includes('/__lantern-plugin-ui/')) || null;
    return pframe;
  };
  const plugin = () => {
    const frame = refreshFrame();
    if (!frame) throw new Error('Lume plugin frame is not mounted');
    return frame;
  };
  const frameWait = (fn, label, timeout = 8000) => waitFor(async () => {
    const frame = refreshFrame();
    if (!frame) return null;
    try { return await fn(frame); } catch (error) { return null; }
  }, label, timeout, 80);
  // textContent (not innerText) so CSS uppercase eyebrows still match the authored copy in assertions.
  const ftext = async (selector) => String(await plugin().locator(selector).first().textContent() || '').replace(/\s+/g, ' ').trim();
  const fcount = async (selector) => plugin().locator(selector).count();
  const waitToast = (pattern, label) => frameWait(async (frame) => {
    const shown = await frame.evaluate(() => {
      const node = document.getElementById('toast');
      if (!node) return null;
      return { text: String(node.textContent || ''), show: node.classList.contains('show') };
    });
    return shown && shown.show && pattern.test(shown.text) ? shown.text : null;
  }, label || ('toast ' + pattern), 6000);
  const requests = () => page.evaluate(() => (window.__lumeSmoke.requests || []).slice());
  const lastAttach = async (labelPart) => {
    const list = await requests();
    const matches = list.filter((item) => item.method === 'agent.attachContext' && String(item.params.label || '').includes(labelPart));
    return matches.length ? matches[matches.length - 1] : null;
  };
  const lastSkill = async (name) => {
    const list = await requests();
    const matches = list.filter((item) => item.method === 'agent.useSkill' && item.params.name === name);
    return matches.length ? matches[matches.length - 1] : null;
  };
  const panelRequests = async () => {
    const list = await requests();
    return list.filter((item) => item.method === 'surface.setPanel');
  };
  const crumb = async () => ((await page.locator('.crumb.current').count()) ? String(await page.locator('.crumb.current').first().innerText()).trim() : '');
  const openLume = async () => {
    await page.locator('.rail button[data-rail-plugin="lume"]').click();
    await page.waitForSelector('.pg-ui-surface[data-plugin-ui-state="ready"]', { state: 'attached', timeout: 15000 });
    await frameWait(async (frame) => (await frame.locator('#view .desk, #view .path, #view .sit, #view .tbl, #view .review, #view .cal, #view .profile').count()) > 0, 'lume surface rendered', 12000);
    await frameWait(async (frame) => (await frame.locator('#view .desk').count()) === 1, 'lume lands on Desk', 8000);
  };
  const closeLume = async () => {
    // Leaving the plugin view unmounts the surface iframe entirely (the host only renders it when view === 'plugin').
    await page.locator('.rail button[data-rail="plugins"]').click();
    await waitFor(async () => (await page.locator('.pg-ui-surface').count()) === 0 && (await page.locator('.pg-side .pg-side-item').count()) > 0, 'lume surface unmounted', 8000);
  };
  const clickTab = async (tab) => {
    await plugin().locator('.lume-tabs [data-action="go-' + tab + '"]').click();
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

    browser = await chromium.launch({ headless: !HEADED });
    active.browser = browser;
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    page = await context.newPage();
    page.on('console', (message) => {
      const type = message.type();
      if (type !== 'error' && type !== 'warning') return;
      const loc = message.location();
      consoleErrors.push({ type, text: message.text(), url: loc.url || '', line: loc.lineNumber, column: loc.columnNumber });
    });
    page.on('pageerror', (error) => pageErrors.push({ message: error.message, stack: error.stack || '' }));
    page.on('response', async (response) => {
      if (response.status() < 400) return;
      let body = '';
      try { body = (await response.text()).slice(0, 240); } catch (error) { body = ''; }
      httpFailures.push({ status: response.status(), method: response.request().method(), url: response.url(), body });
    });
    await page.addInitScript(() => {
      try { window.localStorage.setItem('lantern-agent-provider-choice-v1', 'opencode'); } catch (error) { /* ignore */ }
      window.__lumeSmoke = { requests: [] };
      window.addEventListener('message', (event) => {
        const data = event.data;
        if (!data || data.source !== 'lantern-plugin' || data.type !== 'request') return;
        window.__lumeSmoke.requests.push({ method: data.method, params: data.params });
      });
    });

    // ---------- 1. open repo, install local plugin, open Lume ----------
    await step('open throwaway repo, install plugins/lume as a project-scoped local plugin and open Desk', async () => {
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
      assert(await page.locator('input[name="pg-local-scope"][value="project"]').isChecked(), 'install scope should default to "Only this project" when a repo is open');
      await page.getByRole('button', { name: /Add plugin/ }).click();
      await page.waitForSelector('.rail button[data-rail-plugin="lume"]', { timeout: 8000 });
      const state = JSON.parse(fs.readFileSync(path.join(cwdDir, '.lantern-dev-state.json'), 'utf8'));
      const record = state.plugins.installed.find((item) => item.id === 'lume');
      assert(record, 'lume record missing from dev app state');
      assertEq(record.scope, 'project', 'installed scope');
      assertEq(record.repoPath, fs.realpathSync(repoDir), 'installed repoPath');
      await openLume();
      assertEq(await ftext('.desk-hero h1'), 'A practice takes an afternoon.', 'Desk hero');
      assertEq(await fcount('.lume-tabs .lume-tab'), 3, 'three header tabs');
      const box = await page.evaluate(() => {
        const frame = document.querySelector('.pg-ui-frame');
        if (!frame) return null;
        const rect = frame.getBoundingClientRect();
        return { w: Math.round(rect.width), h: Math.round(rect.height) };
      });
      assert(box && box.w >= 380 && box.h >= 380, 'plugin stage too small in workbench: ' + JSON.stringify(box));
      console.log('        stage ' + box.w + 'x' + box.h + 'px');
      await shot('lume-desk');
    });

    // ---------- 2. no native sidebar panel, title, theme tokens ----------
    await step('no native sidebar panel: only identity/tagline/foot; surface.setPanel is never called; title and host theme tokens reach the frame', async () => {
      const side = await page.locator('.pg-side').innerText();
      assert(side.includes('Lume'), 'sidebar missing plugin name');
      assert(side.includes('Short paths that mix the why with hands-on practice.'), 'sidebar missing tagline: ' + side.replace(/\n+/g, ' | '));
      assert(side.includes('Custom interface · sandboxed surface · no network'), 'sidebar missing foot note');
      assertEq(await page.locator('.pg-side .pg-side-item').count(), 0, 'no native sidebar items published');
      assertEq((await panelRequests()).length, 0, 'surface.setPanel must never be requested');
      await waitFor(async () => (await crumb()) === 'Lume', 'top bar title "Lume", got "' + (await crumb()) + '"', 4000);
      const tabs = (await plugin().locator('.lume-tabs .lume-tab').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
      assert(tabs[0].startsWith('Desk') && tabs[1].startsWith('Review') && tabs[2].startsWith('Profile'), 'tab labels: ' + JSON.stringify(tabs));

      const host = await page.evaluate(() => ({
        theme: document.documentElement.dataset.theme,
        panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(),
        blue: getComputedStyle(document.documentElement).getPropertyValue('--blue-fill').trim(),
        surface: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(),
      }));
      const frameTheme = await plugin().evaluate(() => ({
        theme: document.documentElement.dataset.theme,
        panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(),
        blue: getComputedStyle(document.documentElement).getPropertyValue('--blue-fill').trim(),
        surface: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(),
        inlinePanel: document.documentElement.style.getPropertyValue('--panel').trim(),
        inlineBlue: document.documentElement.style.getPropertyValue('--blue-fill').trim(),
      }));
      assert(host.panel.length > 0 && host.blue.length > 0 && host.surface.length > 0, 'host theme tokens missing: ' + JSON.stringify(host));
      assertEq(frameTheme.theme, host.theme, 'plugin theme name');
      assertEq(frameTheme.panel, host.panel, 'plugin --panel matches host');
      assertEq(frameTheme.blue, host.blue, 'plugin --blue-fill matches host');
      assertEq(frameTheme.surface, host.surface, 'plugin --surface matches host');
      assertEq(frameTheme.inlinePanel, host.panel, 'plugin applies --panel as inline custom property');
    });

    await step('host theme toggle re-themes the plugin surface live (light and back to dark) through the host theme payload', async () => {
      const before = await page.evaluate(() => document.documentElement.dataset.theme);
      const next = before === 'dark' ? 'light' : 'dark';
      await page.locator('[data-action="toggle-theme"]').first().click();
      await waitFor(async () => (await page.evaluate(() => document.documentElement.dataset.theme)) === next, 'host theme -> ' + next, 5000);
      await frameWait(async (frame) => (await frame.evaluate(() => document.documentElement.dataset.theme)) === next, 'plugin follows host theme -> ' + next, 5000);
      const host = await page.evaluate(() => ({
        panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(),
        surface: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(),
        blue: getComputedStyle(document.documentElement).getPropertyValue('--blue-fill').trim(),
      }));
      const frame = await plugin().evaluate(() => ({
        panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(),
        surface: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(),
        blue: getComputedStyle(document.documentElement).getPropertyValue('--blue-fill').trim(),
        inlinePanel: document.documentElement.style.getPropertyValue('--panel').trim(),
      }));
      assertEq(frame.panel, host.panel, next + ' --panel matches host');
      assertEq(frame.surface, host.surface, next + ' --surface matches host');
      assertEq(frame.blue, host.blue, next + ' --blue-fill matches host');
      assertEq(frame.inlinePanel, host.panel, next + ' --panel applied inline');
      if (next === 'light') { await sleep(120); await shot('lume-desk-light'); }
      await page.locator('[data-action="toggle-theme"]').first().click();
      await waitFor(async () => (await page.evaluate(() => document.documentElement.dataset.theme)) === before, 'host theme back to ' + before, 5000);
      await frameWait(async (frame) => (await frame.evaluate(() => document.documentElement.dataset.theme)) === before, 'plugin follows host theme back to ' + before, 5000);
      const hostBack = await page.evaluate(() => ({ panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() }));
      const frameBack = await plugin().evaluate(() => ({ panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() }));
      assertEq(frameBack.panel, hostBack.panel, before + ' --panel matches host again');
    });

    // ---------- 3. Desk + settings popover ----------
    await step('Desk: Today block, 8 curated path rows, side notes; settings popover updates language and voice, Escape closes and restores focus', async () => {
      const today = await ftext('.today');
      assert(today.includes('From code to a running container') && today.includes('DevOps for developers') && today.includes('Lesson 01') && today.includes('18m'), 'Today block: ' + today.slice(0, 180));
      assert(today.includes('0 of 6 done') && today.includes('Start lesson'), 'Today progress/primary: ' + today.slice(0, 200));
      assertEq(await fcount('.path-row'), CURATED_TRACKS.length, 'path rows');
      const deskText = await ftext('.desk-main');
      for (const track of CURATED_TRACKS) assert(deskText.includes(track.title), 'Desk missing path "' + track.title + '"');
      const devopsRow = await ftext('.path-row[data-track="devops-for-developers"]');
      assert(devopsRow.includes(DEVOPS_TRACK.lessons + ' lessons') && devopsRow.includes(DEVOPS_TRACK.durationLabel) && devopsRow.includes('Not started'), 'DevOps row: ' + devopsRow);
      const rustRow = await ftext('.path-row[data-track="rust-for-typescript-developers"]');
      assert(rustRow.includes(RUST_TRACK.lessons + ' lessons') && rustRow.includes(RUST_TRACK.durationLabel), 'Rust row: ' + rustRow);
      assert((await ftext('.sec-meta')).includes(CURATED_TRACKS.length + ' curated'), 'section meta');
      const side = await ftext('.desk-side');
      for (const label of ['Review', 'Clear for today', 'Profile', 'Calibrate my path', 'Generate a path', 'Saved under .lantern/lume/tracks/custom/', 'Progress lives in this repository']) {
        assert(side.includes(label), 'Desk side notes missing "' + label + '": ' + side.slice(0, 240));
      }

      await plugin().locator('.settings-btn').click();
      await frameWait(async (frame) => (await frame.locator('.popover').count()) === 1, 'settings popover');
      assertEq(await ftext('#settingsLabel'), 'English · Mentor', 'settings label before');
      assertEq(await plugin().evaluate(() => document.activeElement && document.activeElement.id), 'setLang', 'focus moves into the popover');
      await plugin().locator('#setLang').selectOption('it');
      await plugin().locator('#setVoice').selectOption('challenger');
      await frameWait(async (frame) => (await frame.locator('#settingsLabel').innerText()).trim() === 'Italiano · Challenger', 'settings label live update');
      const persisted = await waitFor(() => {
        try { const value = readState(); return value.settings && value.settings.contentLocale === 'it' && value.settings.voice === 'challenger' ? value : null; } catch (error) { return null; }
      }, 'settings persisted', 5000);
      assert(persisted.settings.contentLocale === 'it' && persisted.settings.voice === 'challenger', 'persisted settings');
      await waitToast(/Tutor voice set to/, 'voice toast');
      await shot('lume-settings');
      await page.keyboard.press('Escape');
      await frameWait(async (frame) => (await frame.locator('.popover').count()) === 0, 'Escape closes popover');
      assertEq(await plugin().evaluate(() => document.activeElement && document.activeElement.className), 'settings-btn', 'focus returns to settings button');
      assertEq(await ftext('#settingsLabel'), 'Italiano · Challenger', 'settings label after close');
    });

    // ---------- 4. Path overview ----------
    await step('Path overview: editorial dossier with why, when-not, outcomes, real syllabus, progress and Start', async () => {
      await plugin().locator('.path-row[data-track="devops-for-developers"]').click();
      await frameWait(async (frame) => (await frame.locator('.path').count()) === 1, 'path overview');
      await waitFor(async () => (await crumb()) === 'Lume — DevOps for developers', 'title for path, got "' + (await crumb()) + '"', 4000);
      assertEq(await ftext('.path-hero h1'), DEVOPS_TRACK.title, 'path title');
      const hero = await ftext('.path-hero');
      assert(hero.includes('Curated path · DevOps') && hero.includes(DEVOPS_TRACK.summary) && hero.includes('6 lessons') && hero.includes(DEVOPS_TRACK.durationLabel) && hero.includes('Practitioner'), 'path hero: ' + hero.slice(0, 260));
      const main = await ftext('.path-main');
      assert(main.includes('Why this path') && main.includes('When you don’t need it') && main.includes('Syllabus'), 'path dossier sections: ' + main.slice(0, 200));
      assert((await fcount('.path-side .tick-list li')) === 3, 'outcomes listed');
      assertEq(await fcount('.syllabus .syl-row'), 6, 'six syllabus rows');
      assertEq(await ftext('.syl-row.current .syl-title'), 'From code to a running container', 'current syllabus row');
      assert((await ftext('.path-progressline')).includes('0 of 6 done'), 'progress line');
      assertEq(await ftext('.path-hero-actions [data-action="continue-track"]'), 'Start lesson 1', 'primary path action');
      assertEq(await fcount('.path-adjust'), 0, 'no bridge banner before calibration');
      await shot('lume-path-overview');
      await plugin().locator('.syl-btn[data-action="open-lesson"][data-lesson="read-and-write-a-dockerfile"]').click();
    });

    // ---------- 5. Sitting: lesson 2 end to end ----------
    await step('Sitting lesson 2: spine + sheet + footer, Ask the tutor with voice/language, every lab kind, guided lab writes and done screen persist', async () => {
      await frameWait(async (frame) => (await frame.locator('.sit').count()) === 1 && (await frame.locator('.sheet-title').first().innerText()).trim() === 'Why this matters', 'lesson intro');
      await waitFor(async () => (await crumb()) === 'Lume — Read and write a Dockerfile', 'title for lesson, got "' + (await crumb()) + '"', 4000);
      assertEq(await fcount('.sit-spine .spine-btn'), 9, 'spine steps for lesson 2');
      assertEq(await fcount('.sit-progress i'), 9, 'progress segments');
      const spineText = await ftext('.sit-spine');
      assert(spineText.includes('Why') && spineText.includes('Mental model') && spineText.includes('Done'), 'spine labels: ' + spineText.slice(0, 160));
      assert((await ftext('.spine-foot')).includes('Lesson 02 · 22 min') && (await ftext('.spine-foot')).includes('DevOps for developers'), 'spine foot: ' + (await ftext('.spine-foot')));
      assert((await ftext('.sit-head .head-meta')).includes('Step 1 of 9'), 'header step meta');
      assertEq(await fcount('.sit-foot [data-action="prev-step"][disabled]'), 1, 'Back disabled on the first step');
      assertEq(await fcount('.sit-foot [data-action="ask-tutor"]'), 1, 'Ask the tutor in footer');
      const intro = await ftext('.sheet');
      assert(intro.includes('By the end:') && intro.includes('You’ll use this when') && intro.includes('When it’s not worth it'), 'intro sheet: ' + intro.slice(0, 180));
      assertEq(await fcount('.why-col'), 2, 'why grid columns');

      // Ask the tutor attaches the step context with the preferred voice and content language.
      await plugin().locator('.sit-foot [data-action="ask-tutor"]').click();
      const tutor = await waitFor(async () => await lastAttach('Step 1 · Why'), 'tutor attach context', 5000);
      assert((await lastSkill('tutor')) !== null, 'tutor skill was not selected');
      const tutorText = String(tutor.params.text);
      assert(tutorText.includes('Track: DevOps for developers') && tutorText.includes('Lesson: Read and write a Dockerfile') && tutorText.includes('Preferred voice: Challenger (Socratic, pushes you)') && tutorText.includes('Content language: Italiano'), 'tutor context: ' + tutorText.slice(0, 320));
      await waitToast(/Attached to the composer/, 'tutor attach toast');

      // Continue to theory and back.
      await plugin().locator('#sitPrimary').click();
      await frameWait(async (frame) => (await frame.locator('.sheet-title').first().innerText()).trim() === 'An image is a recipe; a container is a dish', 'theory step');
      assert((await ftext('.sit-head .head-meta')).includes('Step 2 of 9 · Mental model'), 'theory step meta');
      assert((await fcount('.sheet .code-card')) === 1 && (await fcount('.sheet .layers-grid .layers-card')) === 2 && (await fcount('.layer-row.break')) === 3, 'theory example, layers visual and rebuilt layers');
      await shot('lume-theory-layers');
      await plugin().locator('.sit-foot [data-action="prev-step"]').click();
      await frameWait(async (frame) => (await frame.locator('.sheet-title').first().innerText()).trim() === 'Why this matters', 'back to intro');
      await plugin().locator('#sitPrimary').click();
      await frameWait(async (frame) => (await frame.locator('.sheet-title').first().innerText()).trim() === 'An image is a recipe; a container is a dish', 'forward to theory');
      await plugin().locator('#sitPrimary').click();

      const blocks = await plugin().evaluate(() => window.LUME_CONTENT.tracks.find((t) => t.id === 'devops-for-developers').lessons[1].blocks);
      assertEq(blocks.map((b) => b.kind || b.type).join(','), 'theory,predict,fill,order,build,guided,explain', 'lesson 2 block order');

      // Predict
      await frameWait(async (frame) => (await frame.locator('.sheet-title').first().innerText()).trim() === 'What gets rebuilt?', 'predict step');
      await plugin().locator('.option[data-action="option"][data-option="source"]').click();
      await frameWait(async (frame) => (await frame.locator('.option[aria-checked="true"]').count()) === 1, 'predict option selected');
      await plugin().locator('#sitPrimary[data-action="check-lab"]').click();
      await frameWait(async (frame) => (await frame.locator('.sheet .feedback.ok').count()) === 1, 'predict passes');
      await plugin().locator('#sitPrimary[data-action="next-step"]').click();
      await sleep(140);

      // Fill
      const fill = blocks.find((b) => b.kind === 'fill');
      await frameWait(async (frame) => (await frame.locator('.sheet-title').first().innerText()).trim() === fill.title, 'fill step');
      for (const blank of fill.blanks) {
        const inputs = plugin().locator('.fill-code input[data-blank="' + blank.id + '"]');
        const count = await inputs.count();
        assert(count >= 1, 'no input rendered for blank ' + blank.id);
        for (let i = 0; i < count; i += 1) await inputs.nth(i).fill(blank.answers[0]);
      }
      await plugin().locator('#sitPrimary[data-action="check-lab"]').click();
      await frameWait(async (frame) => (await frame.locator('.sheet .feedback.ok').count()) === 1, 'fill passes');
      await plugin().locator('#sitPrimary[data-action="next-step"]').click();
      await sleep(140);

      // Order
      const order = blocks.find((b) => b.kind === 'order');
      await frameWait(async (frame) => (await frame.locator('.sheet-title').first().innerText()).trim() === order.title, 'order step');
      for (const lineId of order.correct) {
        await plugin().locator('.order-grid [data-action="order-add"][data-id="' + lineId + '"]').click();
        await sleep(60);
      }
      await plugin().locator('#sitPrimary[data-action="check-lab"]').click();
      await frameWait(async (frame) => (await frame.locator('.sheet .feedback.ok').count()) === 1, 'order passes');
      await plugin().locator('#sitPrimary[data-action="next-step"]').click();
      await sleep(140);

      // Build
      const build = blocks.find((b) => b.kind === 'build');
      await frameWait(async (frame) => (await frame.locator('.sheet-title').first().innerText()).trim() === build.title, 'build step');
      await plugin().locator('#sitPrimary[data-action="check-lab"]').click();
      await frameWait(async (frame) => (await frame.locator('.check-row.fail').count()) === 5 && (await frame.locator('.check-row.pass').count()) === 1, 'build starter fails 5 checks');
      await shot('lume-build-starter-fails');
      await plugin().locator('[data-action="build-solution"]').click();
      await frameWait(async (frame) => (await frame.locator('.editor-area').inputValue()) === build.solution, 'worked example loaded into editor');
      await plugin().locator('#sitPrimary[data-action="check-lab"]').click();
      await frameWait(async (frame) => (await frame.locator('.check-row.pass').count()) === 6 && (await frame.locator('.sheet .feedback.ok').count()) === 1, 'build solution passes 6 checks');
      await shot('lume-build-pass');
      await plugin().locator('#sitPrimary[data-action="next-step"]').click();
      await sleep(140);

      // Guided
      const guided = blocks.find((b) => b.kind === 'guided');
      await frameWait(async (frame) => (await frame.locator('.sheet-title').first().innerText()).trim() === guided.title, 'guided step');
      await plugin().locator('[data-action="prepare-lab"]').click();
      await waitToast(/Prepared 3 files/, 'guided files written toast');
      const labDir = path.join(lumeDir, 'labs', 'devops-for-developers', 'read-and-write-a-dockerfile');
      for (const file of guided.files) {
        const target = path.join(labDir, file.path);
        assert(fs.existsSync(target), 'guided lab file missing on disk: ' + target);
        assertEq(fs.readFileSync(target, 'utf8'), file.content, 'guided file content ' + file.path);
      }
      assert(fs.readFileSync(path.join(labDir, 'Dockerfile'), 'utf8').includes('USER node'), 'Dockerfile should run as node');
      // The prepared server is a real CommonJS file: syntax-check it with Node (it starts a listening server, so do not run it here).
      expectNoThrow(() => execFileSync(process.execPath, ['--check', path.join(labDir, 'dist', 'server.js')], { encoding: 'utf8', timeout: 5000 }), 'prepared dist/server.js should be valid JavaScript');
      assert(fs.readFileSync(path.join(labDir, 'dist', 'server.js'), 'utf8').includes('hello from a container'), 'prepared server should serve the expected greeting');
      assert(fs.readFileSync(path.join(labDir, 'package.json'), 'utf8').includes('"start"'), 'prepared package.json should carry a start script');
      assert((await ftext('.guided-files-actions')).includes('Files written to .lantern/lume/labs/devops-for-developers/read-and-write-a-dockerfile/'), 'prepared note in guided plate');
      const labelCount = await plugin().locator('.self-checks input[data-field="guided"]').count();
      assertEq(labelCount, guided.checkLabels.length, 'guided self-check count');
      for (let i = 0; i < labelCount; i += 1) {
        await plugin().locator('.self-checks input[data-field="guided"]').nth(i).check();
        await sleep(160);
      }
      await frameWait(async (frame) => (await frame.locator('.sheet .feedback.ok').count()) === 1, 'guided lab self-check passes');
      await plugin().locator('#sitPrimary[data-action="next-step"]').click();
      await sleep(160);

      // Explain
      const explain = blocks.find((b) => b.kind === 'explain');
      await frameWait(async (frame) => (await frame.locator('.sheet-title').first().innerText()).trim() === explain.title, 'explain step');
      const answer = 'Docker caches each layer; copying package.json first keeps npm ci cached while source edits only bust COPY . . and the layers after it.';
      await plugin().locator('textarea[data-field="explain"]').fill(answer);
      await plugin().locator('[data-action="explain-examiner"]').click();
      const attach = await waitFor(async () => await lastAttach('Explain · your answer'), 'examiner attach context', 5000);
      assert((await lastSkill('examiner')) !== null, 'examiner skill was not selected');
      const examinerText = String(attach.params.text);
      assert(examinerText.includes('Docker caches each layer') && examinerText.includes('Rubric:') && examinerText.includes('Step 8 of 9 · Explain') && examinerText.includes('Content language: Italiano') && examinerText.includes('Preferred voice: Challenger (Socratic, pushes you)'), 'examiner attach should carry answer, rubric and prefs: ' + examinerText.slice(0, 360));
      assert(String(attach.params.label).length <= 80 && examinerText.length <= 6000, 'attach limits respected');
      await waitToast(/Attached to the composer/, 'explain attach toast');
      await plugin().locator('#sitPrimary[data-action="explain-mark"]').click();
      await frameWait(async (frame) => (await frame.locator('#sitPrimary[data-action="next-step"]').count()) === 1, 'explain marked done → Continue');
      await plugin().locator('#sitPrimary').click();
      await sleep(160);

      // Done
      await frameWait(async (frame) => (await frame.locator('.sheet .done-title-row').count()) === 1, 'lesson done sheet');
      const lessonContent = await plugin().evaluate(() => window.LUME_CONTENT.tracks.find((t) => t.id === 'devops-for-developers').lessons[1]);
      const doneText = await ftext('.sheet');
      assert(doneText.includes('Review scheduled') && doneText.includes('Tomorrow') && doneText.includes('2 cards'), 'done sheet should schedule review tomorrow: ' + doneText.slice(0, 200));
      assert(doneText.includes(lessonContent.done.body), 'done sheet should carry the lesson wrap-up: ' + doneText.slice(0, 240));
      for (const takeaway of lessonContent.done.takeaways) assert(doneText.includes(takeaway), 'done sheet missing takeaway: ' + takeaway);
      assert(doneText.includes(lessonContent.pitfalls[0].title) && doneText.includes(lessonContent.pitfalls[0].detail), 'done sheet missing the pitfall trap');
      assertEq(await fcount('.sit-foot'), 0, 'done sheet has no footer bar');
      assert((await fcount('.done-actions [data-action="open-path"]')) === 1 && (await fcount('.done-actions [data-action="go-review"]')) === 1, 'done actions');
      await shot('lume-lesson-done');

      // Spine jump revisits a passed step with its result intact, then returns to Done.
      await plugin().locator('.sit-spine .spine-btn[data-step="2"]').click();
      await frameWait(async (frame) => (await frame.locator('.sheet-title').first().innerText()).trim() === 'What gets rebuilt?' && (await frame.locator('.sheet .feedback.ok').count()) === 1, 'spine jumps back to passed predict');
      await plugin().locator('.sit-spine .spine-btn[data-step="8"]').click();
      await frameWait(async (frame) => (await frame.locator('.sheet .done-title-row').count()) === 1, 'spine returns to Done');

      const state = await waitFor(() => {
        try {
          const value = readState();
          return value.lessonDone && value.lessonDone['devops-for-developers::read-and-write-a-dockerfile'] ? value : null;
        } catch (error) { return null; }
      }, 'lume.json with completed lesson', 5000);
      assertEq(state.version, 1, 'storage snapshot version');
      assert(Object.keys(state.reviewItems).length >= 2, 'lesson completion should schedule review cards: ' + JSON.stringify(state.reviewItems));
      for (const item of Object.values(state.reviewItems)) {
        assert(Number.isFinite(item.dueAt) && item.dueAt > Date.now() && item.step === 0, 'review item should start at step 0 due in the future: ' + JSON.stringify(item));
      }
      assert(state.prepared && Object.keys(state.prepared).some((key) => key.includes('guided-local')), 'prepared guided lab should be recorded in state');
      assert(state.results && Object.keys(state.results).some((key) => key.endsWith('::build-dockerfile') && state.results[key].status === 'passed'), 'passed build lab result should be persisted');
      for (const suffix of ['::predict-cache', '::fill-multistage', '::order-cache', '::explain-cache']) {
        assert(Object.keys(state.results).some((key) => key.endsWith(suffix) && state.results[key].status === 'passed'), 'passed result persisted for ' + suffix);
      }
      assert(state.settings.contentLocale === 'it' && state.settings.voice === 'challenger', 'settings in snapshot');
      assert(fs.readFileSync(stateFile, 'utf8').length < 1024 * 1024, 'plugin storage must stay under 1 MB');
    });

    // ---------- 6. Path progress, persistence after reopen, Review empty state ----------
    await step('progress persists: path shows lesson 2 done, leaving and reopening hydrates via storage.get; Review empty state lists scheduled cards', async () => {
      await plugin().locator('.done-actions [data-action="open-path"]').click();
      await frameWait(async (frame) => (await frame.locator('.path').count()) === 1, 'back to path');
      const pathText = await ftext('.path');
      assert(pathText.includes('1 of 6 done') && pathText.includes('Continue lesson'), 'path progress after lesson: ' + pathText.slice(0, 240));
      assertEq(await fcount('.syl-btn[data-lesson] .syl-title'), 6, 'six syllabus lesson buttons');
      assertEq(await fcount('.syl-row.done'), 1, 'one done syllabus row');
      await plugin().locator('.back-quiet[data-action="go-desk"]').click();
      await frameWait(async (frame) => (await frame.locator('.desk').count()) === 1, 'desk via back');
      const devopsRow = await ftext('.path-row[data-track="devops-for-developers"]');
      assert(devopsRow.includes('1 of 6 done') && devopsRow.includes('Not started') === false, 'DevOps row after lesson: ' + devopsRow);
      assert((await ftext('.today')).includes('Continue lesson'), 'Today offers Continue lesson');

      await closeLume();
      const opened = (await requests()).filter((item) => item.method === 'storage.get' && item.params.key === 'lume').length;
      await openLume();
      await waitFor(async () => (await requests()).filter((item) => item.method === 'storage.get' && item.params.key === 'lume').length > opened, 'storage.get on reopen', 4000);
      await frameWait(async (frame) => (await frame.locator('.desk').count()) === 1, 'desk after reopen');
      assert((await ftext('.path-row[data-track="devops-for-developers"]')).includes('1 of 6 done'), 'progress survives reopen');
      assertEq(await ftext('#settingsLabel'), 'Italiano · Challenger', 'settings survive reopen');

      await clickTab('review');
      await frameWait(async (frame) => (await frame.locator('.review-empty').count()) === 1, 'review empty state');
      await waitFor(async () => (await crumb()) === 'Lume — Review', 'title Review, got "' + (await crumb()) + '"', 4000);
      const emptyText = await ftext('.review-empty');
      assert(/cards? scheduled/.test(emptyText) && /tomorrow/.test(emptyText), 'review empty state should mention scheduled cards: ' + emptyText);
      await shot('lume-review-empty');
    });

    // ---------- 7. Review deck: keyboard Space / 1 / 2 and ladder grading ----------
    await step('Review deck grades by keyboard (Space reveal, 1 Got it → step 1, 2 Missed it → step 0) and shows the cleared deck state', async () => {
      await closeLume();
      const before = JSON.parse(JSON.stringify(readState().reviewItems));
      const keys = Object.keys(before);
      assert(keys.length >= 2, 'expected scheduled review items');
      writeState((store) => {
        for (const key of keys) store.reviewItems[key].dueAt = Date.now() - 60000;
      });
      await openLume();
      await frameWait(async (frame) => (await frame.locator('.desk').count()) === 1, 'desk with due cards');
      const reviewTab = await ftext('.lume-tabs [data-action="go-review"]');
      assert(reviewTab.includes('Review') && reviewTab.includes(String(keys.length)), 'Review tab due count: ' + reviewTab);
      await clickTab('review');
      await frameWait(async (frame) => (await frame.locator('#reviewCard').count()) === 1, 'review deck card');
      assertEq(await fcount('.deck-ghost'), 2, 'fanned stack ghosts with two cards');
      const meta = await ftext('.review-meta');
      assert(meta.includes(keys.length + ' cards left today') && meta.includes('Deck · 1 of ' + keys.length), 'review meta: ' + meta);
      assertEq(await fcount('.rv-a'), 0, 'answer hidden first');
      await sleep(320);
      await shot('lume-review-deck');

      const firstFront = await ftext('.rv-q');
      await page.keyboard.press('Space');
      await frameWait(async (frame) => (await frame.locator('.rv-a').count()) === 1, 'Space reveals the answer');
      const cards = await plugin().evaluate(() => window.LUME_CONTENT.tracks.find((t) => t.id === 'devops-for-developers').lessons[1].reviewCards);
      const firstCard = cards.find((card) => firstFront.includes(card.front.replace(/\*\*/g, '').replace(/\`/g, '').slice(0, 24)));
      assert(firstCard, 'first review card matched content: ' + firstFront);
      assert((await ftext('.rv-a')).includes(firstCard.back.slice(0, 30)), 'revealed answer matches the card back');
      await sleep(260);
      await shot('lume-review-revealed');
      const gradedAt = Date.now();
      await page.keyboard.press('1');
      await waitToast(/moves on to the next step/, 'review got-it toast');
      const firstKey = 'devops-for-developers::' + firstCard.id;
      const afterGot = await waitFor(() => {
        try { const value = readState(); return value.reviewItems[firstKey] && value.reviewItems[firstKey].step === 1 ? value.reviewItems[firstKey] : null; } catch (error) { return null; }
      }, 'Got it moves card to step 1', 5000);
      const gotDelta = (afterGot.dueAt - gradedAt) / DAY_MS;
      assert(gotDelta > 2.95 && gotDelta < 3.05, 'step 1 should be due in 3 days, got ' + gotDelta.toFixed(3));
      await frameWait(async (frame) => (await frame.locator('.rv-a').count()) === 0 && (await frame.locator('.review-meta').innerText()).includes('1 card left today'), 'second card shown hidden');
      assertEq(await fcount('.deck-ghost'), 1, 'one ghost with one card left');

      const secondFront = await ftext('.rv-q');
      const secondCard = cards.find((card) => card !== firstCard && secondFront.includes(card.front.replace(/\*\*/g, '').replace(/\`/g, '').slice(0, 24)));
      assert(secondCard, 'second review card matched content: ' + secondFront);
      await page.keyboard.press('Space');
      await frameWait(async (frame) => (await frame.locator('.rv-a').count()) === 1, 'Space reveals the second answer');
      const missedAt = Date.now();
      await page.keyboard.press('2');
      await waitToast(/come back tomorrow/, 'review missed toast');
      const secondKey = 'devops-for-developers::' + secondCard.id;
      const afterMissed = await waitFor(() => {
        try { const value = readState(); return value.reviewItems[secondKey] && value.reviewItems[secondKey].step === 0 && value.reviewItems[secondKey].dueAt >= missedAt ? value.reviewItems[secondKey] : null; } catch (error) { return null; }
      }, 'Missed it resets card to step 0', 5000);
      const missedDelta = (afterMissed.dueAt - missedAt) / DAY_MS;
      assert(missedDelta > 0.95 && missedDelta < 1.05, 'step 0 should be due tomorrow, got ' + missedDelta.toFixed(3));
      await frameWait(async (frame) => (await frame.locator('.review-done').count()) === 1 && (await frame.locator('#reviewCard').count()) === 0, 'deck cleared state');
      const doneText = await ftext('.review-done');
      assert(doneText.includes('Deck cleared for today') && /next review/i.test(doneText), 'review done copy: ' + doneText.slice(0, 200));
      await shot('lume-review-done');
    });

    // ---------- 8. Calibration live + Profile ----------
    await step('Calibration is one page with a live profile card, inline probe and interviewer attach; Save & open Profile persists and shows the real next step', async () => {
      await clickTab('profile');
      await frameWait(async (frame) => (await frame.locator('.cal').count()) === 1, 'calibration page opens from Profile when not calibrated');
      await waitFor(async () => (await crumb()) === 'Lume — Calibration', 'title Calibration, got "' + (await crumb()) + '"', 4000);
      assertEq(await ftext('.cal-head h1'), 'Calibrate your path', 'calibration title');
      assertEq(await fcount('.cal-section'), 3, 'three sections on one page (no wizard steps)');
      assertEq(await fcount('.word-row'), 5, 'five words');
      assertEq(await fcount('.seg button'), 25, 'five levels per word');
      const initialLive = await ftext('#liveCard');
      assert(initialLive.includes('Your profile, so far') && initialLive.includes('Add one goal below.'), 'initial live card: ' + initialLive.slice(0, 160));
      assertEq(await fcount('.probe-notice'), 1, 'probe not applicable notice when word is below target');
      assertEq(await fcount('#probeCard'), 0, 'no probe card before the probe word is rated at target');

      await plugin().locator('.chip-pick[data-action="cal-role"][data-value="Full-stack developer"]').click();
      for (const stack of ['TypeScript', 'Node']) { await plugin().locator('.chip-pick[data-action="cal-toggle-stack"][data-value="' + stack + '"]').click(); await sleep(80); }
      await plugin().locator('.chip-pick[data-action="cal-toggle-domain"][data-value="Vendor calls"]').click();
      await sleep(80);
      await plugin().locator('#calGoal').fill('Hold my own in vendor calls, with facts.');
      await frameWait(async (frame) => {
        const live = await frame.locator('#liveCard').innerText();
        return live.includes('Full-stack developer · TypeScript · Node') && live.includes('Hold my own in vendor calls, with facts.');
      }, 'live profile card updates from goal and chips');
      const levels = { 'service-account': 1, 'iam-role': 2, ingress: 2, 'ci-runner': 3, 'image-layer': 2 };
      for (const [id, level] of Object.entries(levels)) {
        await plugin().locator('.seg button[data-action="cal-level"][data-word="' + id + '"][data-level="' + level + '"]').click();
        await sleep(70);
      }
      await frameWait(async (frame) => (await frame.locator('#probeCard').count()) === 1, 'inline probe appears when iam-role is rated at target');
      const statsBefore = await plugin().locator('.live-card .live-stat b').allInnerTexts();
      assertEq(statsBefore.join(','), '3,1,1', 'live stats before checking the probe (solid, gaps, to check)');
      const iamPending = await ftext('.live-card .lw-row:nth-child(2) .lw-state');
      assert(iamPending.includes('Explain · to check'), 'pending probe status in live card: ' + iamPending);

      await shot('lume-calibration-page');
      await plugin().locator('.probe .option[data-action="cal-probe-option"][data-option="human-login"]').click();
      await frameWait(async (frame) => (await frame.locator('.probe .option[aria-checked="true"]').count()) === 1, 'probe option selected');
      await plugin().locator('.probe [data-action="cal-probe"]').click();
      await frameWait(async (frame) => (await frame.locator('.probe .feedback.bad').count()) === 1, 'misconception feedback');
      const fbText = await ftext('.probe .feedback');
      assert(fbText.includes('Not quite') && fbText.includes('not a password-bearing account') && fbText.includes('assumes'), 'probe feedback should explain the misconception: ' + fbText.slice(0, 180));
      const statsAfter = await plugin().locator('.live-card .live-stat b').allInnerTexts();
      assertEq(statsAfter.join(','), '3,1,1', 'live stats after wrong probe');
      assertEq(await fcount('.live-card .lw-state.shaky'), 1, 'live card marks IAM role as shaky');
      const iamShaky = await ftext('.live-card .lw-row:nth-child(2) .lw-state');
      assert(iamShaky.includes('Shaky · check first'), 'shaky status in live card: ' + iamShaky);
      await shot('lume-calibration-probe');

      await plugin().locator('.probe [data-action="cal-interviewer"]').click();
      const probeAttach = await waitFor(async () => await lastAttach('Probe · IAM role'), 'interviewer attach context', 5000);
      assert((await lastSkill('interviewer')) !== null, 'interviewer skill was not selected');
      const probeText = String(probeAttach.params.text);
      assert(probeText.includes('A login a person uses to access the cloud console.') && probeText.includes('Outcome in the quick check: misconception') && probeText.includes('Question: You marked IAM role as Explain') && probeText.includes('Content language: Italiano') && probeText.includes('Preferred voice: Challenger (Socratic, pushes you)'), 'interviewer context: ' + probeText.slice(0, 420));
      await waitToast(/Attached to the composer/, 'interviewer attach toast');
      const savedProbe = await waitFor(() => {
        try { const value = readState(); return value.cal && value.cal.probeChecked === true && value.cal.probeChoice === 'misconception' && value.cal.probeOption === 'human-login' ? value : null; } catch (error) { return null; }
      }, 'probe outcome persisted', 5000);
      assert(savedProbe.cal.role === 'Full-stack developer' && savedProbe.cal.goal === 'Hold my own in vendor calls, with facts.', 'calibration fields persisted');

      await plugin().locator('.live-card [data-action="cal-finish"]').click();
      await frameWait(async (frame) => (await frame.locator('.profile').count()) === 1, 'profile page after Save & open profile');
      await waitFor(async () => (await crumb()) === 'Lume — Profile', 'title Profile, got "' + (await crumb()) + '"', 4000);
      assertEq(await ftext('.prof-head h1'), 'Where you stand', 'profile title');
      const prof = await ftext('.profile');
      assert(prof.includes('Full-stack developer') && prof.includes('TypeScript · Node') && prof.includes('Vendor calls'), 'profile identity line: ' + prof.slice(0, 220));
      assert(prof.includes('Hold my own in vendor calls, with facts.'), 'profile goal missing');
      const nextStep = await ftext('.next-step');
      assert(nextStep.includes('Service accounts, conversation-ready') && nextStep.includes('Start the 8-min card') && nextStep.includes('bridge card · target Explain'), 'profile next step: ' + nextStep.slice(0, 200));
      const solidLine = await ftext('.solid-line');
      assert(solidLine.includes('Solid · 3') && solidLine.includes('Ingress') && solidLine.includes('CI runner') && solidLine.includes('Image layer'), 'solid line: ' + solidLine);
      const shaky = await ftext('.also-row');
      assert(shaky.includes('IAM role') && shaky.includes('Shaky · misconception') && shaky.includes('not a password-bearing account') && shaky.includes('assumes'), 'shaky row: ' + shaky.slice(0, 240));
      assert((await fcount('.prof-top [data-action="recalibrate"]')) === 1, 're-calibrate action');
      assertEq(await fcount('.profile .next-step [data-action="fix-probe"]'), 0, 'bridge next step is primary, not check-first');
      await shot('lume-profile');
      const persisted = waitFor(() => { try { return readState().cal.done === true; } catch (error) { return false; } }, 'calibration done persisted', 5000);
      assert(await persisted, 'cal.done persisted');
    });

    // ---------- 9. bridge card & At the table ----------
    await step('bridge card: Why → theory visual → At the table (evidence rail beside the call, three turns, debrief, informational tables) → Play it live attaches sparring', async () => {
      await plugin().locator('.next-step [data-action="start-bridge"]').click();
      await frameWait(async (frame) => (await frame.locator('.sit').count()) === 1 && (await frame.locator('.spine-foot').innerText()).includes('Bridge card · 8 min'), 'bridge card intro');
      assert((await ftext('.sheet-title')).length > 0 && (await ftext('.sheet .why-grid')).length > 0, 'bridge intro sheet');
      await plugin().locator('#sitPrimary').click();
      await frameWait(async (frame) => (await frame.locator('.sheet .sa-vis').count()) === 1, 'bridge theory step with service-account visual');
      assert((await fcount('.sheet .code-card')) === 1 && (await ftext('.sheet-title')) === 'A name for the machine', 'bridge theory code + title');
      await plugin().locator('#sitPrimary').click();
      await frameWait(async (frame) => (await frame.locator('.tbl').count()) === 1, 'At the table scene');
      await waitFor(async () => (await ftext('.tbl-intro h1')) === 'The “your defect” call', 'table heading');
      const frameWidth = await plugin().evaluate(() => window.innerWidth);
      const geo = await plugin().evaluate(() => {
        const ev = document.querySelector('.evidence').getBoundingClientRect();
        const convo = document.querySelector('.convo').getBoundingClientRect();
        return {
          evItems: document.querySelectorAll('.evidence .ev-item').length,
          evVisible: ev.top < window.innerHeight && ev.bottom > 0,
          options: document.querySelectorAll('.reply-options .reply-option').length,
          beside: ev.right <= convo.left + 2 && Math.abs(ev.top - convo.top) < 220,
          stacked: convo.top >= ev.bottom - 2,
          evWidth: Math.round(ev.width),
          roll: document.querySelector('.evidence-head').textContent,
        };
      });
      assertEq(geo.evItems, 3, 'evidence items');
      assert(geo.evVisible, 'Evidence rail should be visible without scrolling: ' + JSON.stringify(geo));
      assertEq(geo.options, 4, 'reply options on turn 1');
      assert(geo.roll.includes('On the record') && geo.roll.includes('Facts you can cite'), 'evidence heading: ' + geo.roll);
      if (frameWidth > 640) assert(geo.beside, 'Evidence should sit beside the conversation at ' + frameWidth + 'px: ' + JSON.stringify(geo));
      else assert(geo.stacked, 'Evidence should stack above the conversation at ' + frameWidth + 'px: ' + JSON.stringify(geo));
      assertEq(await fcount('.reply-options .reply-option[aria-checked="true"]'), 0, 'nothing selected initially');
      assertEq(await fcount('.reply-foot [data-action="table-send"][disabled]'), 1, 'Send disabled until a reply is chosen');
      assert((await ftext('.turn-dots')).length >= 0 && (await fcount('.turn-dots i')) === 3, 'three turn dots');
      console.log('        table stage ' + frameWidth + 'px: ' + (geo.beside ? 'evidence rail ' + geo.evWidth + 'px beside the call' : 'stacked'));
      await shot('lume-at-the-table');

      const table = await plugin().evaluate(() => window.LUME_CONTENT.calibration.bridgeLesson.blocks.find((b) => b.kind === 'pushback'));
      for (const [index, turn] of table.turns.entries()) {
        const strong = turn.options.find((option) => option.kind === 'strong');
        assert(strong, 'turn needs one strong option');
        await plugin().locator('.reply-option[data-action="table-option"][data-option="' + strong.id + '"]').click();
        await frameWait(async (frame) => (await frame.locator('.reply-option[aria-checked="true"]').count()) === 1, 'reply selected');
        await plugin().locator('.reply-foot [data-action="table-send"]').click();
        await sleep(220);
        if (index < table.turns.length - 1) {
          await frameWait(async (frame) => (await frame.locator('.coach-note').count()) === index + 1 && (await frame.locator('.table-head-turn').innerText()).includes('Turn ' + (index + 2) + ' of 3'), 'turn ' + (index + 1) + ' coach note and next turn');
        }
      }
      await frameWait(async (frame) => (await frame.locator('.debrief').count()) === 1, 'debrief after three turns');
      assertEq(await fcount('.coach-note'), 3, 'one coach note per reply');
      assertEq(await fcount('.debrief .fact-chip'), 3, 'debrief keeps three facts');
      assert((await ftext('.debrief')).includes('Ground truth') && (await ftext('.debrief')).includes('What you did well') && (await ftext('.debrief')).includes('Say it sooner'), 'debrief sections');
      const chips = plugin().locator('.more-tables .table-chip');
      assert((await chips.count()) >= 2, 'more scenarios listed');
      const chipTags = await chips.evaluateAll((nodes) => nodes.map((node) => node.tagName));
      assert(chipTags.every((tag) => tag === 'SPAN'), 'more-table items are informational, not buttons: ' + JSON.stringify(chipTags));
      assert((await fcount('.debrief-actions [data-action="table-live"]')) === 1, 'Play it live button in debrief');
      const tableKey = Object.keys(readState().results).find((key) => key.endsWith('::pushback-defect'));
      assert(tableKey, 'pushback results key persisted');
      assert(readState().results[tableKey].status === 'passed' && readState().results[tableKey].turn === 3 && readState().results[tableKey].log.length === 3, 'table turn state persisted: ' + JSON.stringify(readState().results[tableKey]).slice(0, 200));
      await shot('lume-debrief');

      await plugin().locator('.debrief-actions [data-action="table-live"]').click();
      const live = await waitFor(async () => await lastAttach('Table scenario ·'), 'sparring attach context', 5000);
      assert((await lastSkill('sparring')) !== null, 'sparring skill was not selected');
      const liveText = String(live.params.text);
      assert(liveText.includes('lume-vendor-bot') && liveText.includes('Ground truth') && liveText.includes('Opening line') && liveText.includes('Content language: Italiano') && liveText.includes('Preferred voice: Challenger (Socratic, pushes you)'), 'sparring context: ' + liveText.slice(0, 360));
      assert(String(live.params.label).length <= 80 && String(live.params.label).includes('The “your defect” call'), 'sparring label');
      await waitToast(/Attached to the composer/, 'sparring attach toast');

      await plugin().locator('.debrief-actions [data-action="next-step"]').click();
      await frameWait(async (frame) => (await frame.locator('.sheet .done-title-row').count()) === 1, 'bridge done sheet');
      assert((await fcount('.done-actions [data-action="go-profile"]')) === 1, 'bridge done returns to profile');
      await shot('lume-bridge-done');
      await plugin().locator('.done-actions [data-action="go-profile"]').click();
      await frameWait(async (frame) => (await frame.locator('.profile').count()) === 1, 'back to profile');
      const state = await waitFor(() => {
        try { const value = readState(); return value.lessonDone && value.lessonDone['devops-for-developers::service-account'] ? value : null; } catch (error) { return null; }
      }, 'bridge completion persisted', 5000);
      assert(state.reviewItems['devops-for-developers::service-account-owner'], 'bridge kept fact joins review: ' + Object.keys(state.reviewItems).join(','));
      const doneNext = await ftext('.next-step');
      assert(doneNext.includes('bridge card done') && (await fcount('.next-step [data-action="go-review"]')) === 1, 'profile shows bridge done next step: ' + doneNext.slice(0, 200));
      await shot('lume-profile-bridge-done');

      // Replay the call starts a fresh table (the completed turn log is reset), while the bridge completion stays.
      await plugin().locator('.next-step [data-action="start-table"]').click();
      await frameWait(async (frame) => (await frame.locator('.tbl').count()) === 1 && (await frame.locator('.reply-box').count()) === 1, 'Replay the call opens a fresh table');
      assertEq(await fcount('.coach-note'), 0, 'replay clears previous coach notes');
      assertEq(await fcount('.reply-options .reply-option'), 4, 'replay shows turn 1 options again');
      assert((await ftext('.table-head-turn')).includes('Turn 1 of 3'), 'replay restarts at turn 1');
      assert((await readState().lessonDone['devops-for-developers::service-account']) > 0, 'bridge completion survives replay');
      await plugin().locator('.lume-head .back-quiet[data-action="go-profile"]').click();
      await frameWait(async (frame) => (await frame.locator('.profile').count()) === 1, 'back to profile after replay');
    });

    // ---------- 10. Desk after calibration + third review card with drag ----------
    await step('Desk after calibration shows the adjusted DevOps row and bridge-aware Today; the bridge review card is graded by dragging the card past 96px', async () => {
      await clickTab('desk');
      await frameWait(async (frame) => (await frame.locator('.desk').count()) === 1, 'desk after calibration');
      const devopsRow = plugin().locator('.path-row[data-track="devops-for-developers"]');
      assertEq(await devopsRow.locator('.path-dot-amber').count(), 1, 'adjusted marker on DevOps row');
      const rowText = (await devopsRow.textContent()).replace(/\s+/g, ' ');
      assert(rowText.includes('1 of 6 done') && rowText.includes('bridge done'), 'DevOps row after bridge: ' + rowText);
      assert((await ftext('.sec-meta')).includes('one adjusted for you'), 'desk section meta adjusted');
      const side = await ftext('.desk-side');
      assert(side.includes('Bridge card done') && side.includes('3 solid · 1 gap · 1 to check'), 'desk profile side note: ' + side.slice(0, 260));
      const today = await ftext('.today');
      assert(today.includes('From code to a running container') && today.includes('Continue lesson'), 'Today after bridge: ' + today.slice(0, 200));
      await shot('lume-desk-calibrated');

      await closeLume();
      writeState((store) => {
        store.reviewItems['devops-for-developers::service-account-owner'].dueAt = Date.now() - 60000;
      });
      await openLume();
      await frameWait(async (frame) => (await frame.locator('.desk').count()) === 1, 'desk with the bridge card due');
      const reviewTab = await ftext('.lume-tabs [data-action="go-review"]');
      assert(reviewTab.includes('Review') && reviewTab.includes('1'), 'Review tab count shows the single due bridge card: ' + reviewTab);
      await clickTab('review');
      await frameWait(async (frame) => (await frame.locator('#reviewCard').count()) === 1, 'bridge review card in deck');
      assertEq(await fcount('.deck-ghost'), 1, 'one ghost with one card left');
      assert((await ftext('.rv-q')).includes('What is a service account, and who owns it?'), 'bridge card front');
      await plugin().locator('.rv-actions [data-action="review-reveal"]').click();
      await frameWait(async (frame) => (await frame.locator('.rv-a').count()) === 1, 'bridge answer revealed');
      assert((await ftext('.rv-a')).includes('An identity for a workload or service'), 'bridge card back');
      const draggedAt = Date.now();
      const box = await plugin().locator('#reviewCard').boundingBox();
      assert(box && box.width > 100, 'review card box: ' + JSON.stringify(box));
      const startX = box.x + box.width / 2;
      const startY = box.y + Math.min(120, box.height / 2);
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX + 70, startY, { steps: 4 });
      await sleep(60);
      assertEq(await fcount('#reviewCard'), 1, 'drag below threshold does not grade');
      assert((await plugin().evaluate(() => document.getElementById('reviewCard').style.transform || '')).includes('translateX(70px)'), 'card follows the pointer while dragging');
      await page.mouse.move(startX + 140, startY, { steps: 5 });
      await page.mouse.up();
      await frameWait(async (frame) => (await frame.locator('.review-done').count()) === 1, 'drag past threshold grades and clears the deck');
      const afterDrag = await waitFor(() => {
        try { const value = readState(); return value.reviewItems['devops-for-developers::service-account-owner'].step === 1 ? value.reviewItems['devops-for-developers::service-account-owner'] : null; } catch (error) { return null; }
      }, 'dragged card moves to step 1', 5000);
      const dragDelta = (afterDrag.dueAt - draggedAt) / DAY_MS;
      assert(dragDelta > 2.95 && dragDelta < 3.05, 'dragged card due in 3 days, got ' + dragDelta.toFixed(3));
      assert((await ftext('.review-done')).includes('Deck cleared — all got it.'), 'all-got deck message');
      await shot('lume-review-dragged');
    });

    // ---------- 11. Generate a path + custom tracks ----------
    await step('Generate a path modal (focus trap, Escape, track-author brief) → polling picks up a valid custom path, opens it, warns on an invalid file and clears', async () => {
      await clickTab('desk');
      await frameWait(async (frame) => (await frame.locator('.desk').count()) === 1, 'desk before generate');
      await plugin().locator('.desk-side [data-action="open-generate"]').click();
      await frameWait(async (frame) => (await frame.locator('.modal').count()) === 1, 'generate modal');
      assertEq(await plugin().evaluate(() => document.activeElement && document.activeElement.id), 'gen-topic', 'modal focuses the topic field');
      await shot('lume-generate-modal');
      await page.keyboard.press('Escape');
      await frameWait(async (frame) => (await frame.locator('.modal').count()) === 0, 'Escape closes the modal');
      assertEq(await plugin().evaluate(() => document.activeElement && document.activeElement.dataset.action), 'open-generate', 'focus returns to the opener');
      await plugin().locator('.desk-side [data-action="open-generate"]').click();
      await frameWait(async (frame) => (await frame.locator('.modal').count()) === 1, 'generate modal reopened');
      await plugin().locator('#gen-topic').fill('SQL indexing for backend developers');
      assert((await ftext('.modal-note')).includes('Content language: Italiano') && (await ftext('.modal-note')).includes('Voice: challenger'), 'modal shows current preferences: ' + (await ftext('.modal-note')));
      await plugin().locator('[data-action="generate-submit"]').click();
      const brief = await waitFor(async () => await lastAttach('Path brief · SQL indexing for backend developers'), 'track-author brief attached', 5000);
      assert((await lastSkill('track-author')) !== null, 'track-author skill was not selected');
      const briefText = String(brief.params.text);
      assert(briefText.includes('.lantern/lume/tracks/custom/sql-indexing-for-backend-developers.json') && briefText.includes('Learner level: practitioner') && briefText.includes('Content language: Italiano') && briefText.includes('Voice: Challenger (Socratic, pushes you)'), 'brief content: ' + briefText.slice(0, 300));
      await waitToast(/Attached to the composer/, 'generate brief toast');
      await frameWait(async (frame) => (await frame.locator('.pending-note').count()) === 1 && (await frame.locator('.pending-note').innerText()).includes('Waiting for the tutor'), 'waiting-for-tutor note');
      await shot('lume-generate-pending');

      const rust = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'content', 'tracks', 'rust-for-typescript-developers.json'), 'utf8'));
      const custom = JSON.parse(JSON.stringify(rust));
      custom.id = 'sql-indexing-for-backend-developers';
      custom.title = 'SQL indexing for backend developers';
      custom.summary = 'Read a query plan, choose the right index, and know when an index makes things worse.';
      custom.domain = 'data';
      custom.source = 'generated';
      custom.lessons = custom.lessons.slice(0, 2);
      custom.minutes = custom.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);
      fs.mkdirSync(customDir, { recursive: true });
      fs.writeFileSync(customTrackPath, JSON.stringify(custom, null, 2) + '\n', 'utf8');

      // No Refresh click: the pending generation poll (2.5s) must pick the new file up on its own.
      await frameWait(async (frame) => (await frame.locator('.path-row').count()) === CURATED_TRACKS.length + 1, 'generated path auto-picked up by polling', 10000);
      assertEq(await fcount('.pending-note'), 0, 'pending note clears once the path lands');
      assertEq(await fcount('.custom-warn'), 0, 'no warning for a valid generated path');
      const genRow = plugin().locator('.path-row[data-track="sql-indexing-for-backend-developers"]');
      const genText = (await genRow.textContent()).replace(/\s+/g, ' ');
      assert(genText.includes('SQL indexing for backend developers') && genText.includes('Generated') && genText.includes('2 lessons'), 'generated row: ' + genText);
      await shot('lume-desk-generated');

      await genRow.click();
      await frameWait(async (frame) => (await frame.locator('.path').count()) === 1, 'generated path overview');
      assertEq(await ftext('.path-hero h1'), 'SQL indexing for backend developers', 'generated path title');
      assert((await ftext('.path-hero .eyebrow')).includes('Generated path') && (await ftext('.path-hero .eyebrow')).includes('Data'), 'generated path label: ' + (await ftext('.path-hero .eyebrow')));
      assertEq(await fcount('.syllabus .syl-row'), 2, 'generated path lessons');
      assertEq(await fcount('.path-adjust'), 0, 'no bridge banner on a generated path');
      await plugin().locator('.back-quiet[data-action="go-desk"]').click();
      await frameWait(async (frame) => (await frame.locator('.desk').count()) === 1, 'back to desk');

      const brokenPath = path.join(customDir, 'broken.json');
      fs.writeFileSync(brokenPath, JSON.stringify({ schemaVersion: 1, id: 'broken' }), 'utf8');
      await plugin().locator('[data-action="refresh-library"]').click();
      await frameWait(async (frame) => (await frame.locator('.custom-warn').count()) === 1 && (await frame.locator('.custom-warn').innerText()).includes('broken.json'), 'invalid custom track warning');
      const warnText = await ftext('.custom-warn');
      assert(warnText.includes('A custom path needs a fix') && warnText.includes('Fix the file') && warnText.includes('.lantern/lume/tracks/custom/'), 'warning copy: ' + warnText.slice(0, 200));
      assertEq(await fcount('.path-row'), CURATED_TRACKS.length + 1, 'invalid file adds no row');
      await shot('lume-custom-invalid');
      fs.unlinkSync(brokenPath);
      await plugin().locator('[data-action="refresh-library"]').click();
      await frameWait(async (frame) => (await frame.locator('.custom-warn').count()) === 0, 'warning clears after fixing the file');
      assertEq(await fcount('.path-row'), CURATED_TRACKS.length + 1, 'desk keeps the generated row');
    });

    // ---------- 12. Re-calibration: skip the check ----------
    await step('re-calibrating keeps saved answers and probe feedback; changing the pick clears the check and "Skip the check and save" persists without the probe flag', async () => {
      await clickTab('profile');
      await frameWait(async (frame) => (await frame.locator('.profile').count()) === 1, 'profile via tab');
      await plugin().locator('.prof-top [data-action="recalibrate"]').click();
      await frameWait(async (frame) => (await frame.locator('.cal').count()) === 1, 're-calibrate opens the single calibration page');
      assert((await ftext('.live-id')).includes('Full-stack developer · TypeScript · Node'), 'saved identity restored');
      assertEq(await plugin().locator('#calGoal').inputValue(), 'Hold my own in vendor calls, with facts.', 'saved goal restored');
      assertEq(await fcount('.probe .feedback.bad'), 1, 'saved probe feedback restored');
      assertEq(await fcount('.probe [data-action="cal-finish"]'), 0, 'no skip link while the probe is checked');
      await plugin().locator('.probe .option[data-action="cal-probe-option"][data-option="shared-script-account"]').click();
      await frameWait(async (frame) => (await frame.locator('.probe .feedback').count()) === 0 && (await frame.locator('.probe [data-action="cal-finish"]').count()) === 1, 'picking another option clears the check and offers Skip');
      await shot('lume-calibration-skip');
      await plugin().locator('.probe [data-action="cal-finish"]').click();
      await frameWait(async (frame) => (await frame.locator('.profile').count()) === 1, 'skip saves and opens profile');
      const state = await waitFor(() => {
        try { const value = readState(); return value.cal && value.cal.done === true && value.cal.probeChecked === false ? value : null; } catch (error) { return null; }
      }, 'skip persists calibration without a probe result', 5000);
      assertEq(state.cal.probeOption, 'shared-script-account', 'probe selection persisted');
      const prof = await ftext('.profile');
      assert((await ftext('.solid-line')).includes('IAM role'), 'skipping the check keeps the self-rating solid: ' + await ftext('.solid-line'));
      assert(!prof.includes('Shaky · misconception'), 'no misconception row after skip');
      assert((await ftext('.next-step')).includes('bridge card done'), 'bridge done next step persists');
    });

    // ---------- 13. legacy snapshot hydration ----------
    await step('an older 0.1.0 snapshot (no version field, no cal.probeOption) still hydrates progress, custom paths, settings and profile', async () => {
      await closeLume();
      writeState((store) => {
        delete store.version;
        if (store.cal) delete store.cal.probeOption;
      });
      await openLume();
      await frameWait(async (frame) => (await frame.locator('.desk').count()) === 1, 'desk hydrates legacy snapshot');
      assert((await ftext('.path-row[data-track="devops-for-developers"]')).includes('1 of 6 done'), 'legacy progress hydrates');
      assert((await ftext('.path-row[data-track="sql-indexing-for-backend-developers"]')).includes('2 lessons'), 'legacy custom path hydrates');
      assertEq(await ftext('#settingsLabel'), 'Italiano · Challenger', 'legacy settings hydrate');
      await clickTab('profile');
      await frameWait(async (frame) => (await frame.locator('.profile').count()) === 1, 'profile hydrates legacy snapshot');
      assert((await ftext('.prof-id')).includes('Full-stack developer'), 'legacy calibration identity hydrates');
      assert((await ftext('.next-step')).includes('bridge card done'), 'legacy bridge completion hydrates');
      await shot('lume-legacy-hydrated');
    });

    // ---------- 14. console / page errors ----------
    await step('no unexpected console errors, page errors or failed asset requests', async () => {
      assertEq(pageErrors.length, 0, 'page errors: ' + JSON.stringify(pageErrors));
      assertEq((await panelRequests()).length, 0, 'surface.setPanel was requested during the whole run');
      const knownBodies = /"(Folder not found: tracks\/custom)"/;
      const isKnownMissingOptional = (item) => (item.url.endsWith('/__lantern/plugin_workspace_files') || item.url.endsWith('/__lantern/plugin_workspace_read_text')) && knownBodies.test(item.body);
      const unexpectedHttp = httpFailures.filter((item) => !isKnownMissingOptional(item));
      assertEq(unexpectedHttp.length, 0, 'unexpected failed requests: ' + JSON.stringify(unexpectedHttp.slice(0, 6)));
      const knownConsole = consoleErrors.filter((item) => item.type === 'error' && /Failed to load resource: the server responded with a status of 500/.test(item.text) && (item.url.endsWith('/__lantern/plugin_workspace_read_text') || item.url.endsWith('/__lantern/plugin_workspace_files')));
      const unexpectedConsole = consoleErrors.filter((item) => !knownConsole.includes(item));
      assertEq(unexpectedConsole.length, 0, 'unexpected console errors/warnings: ' + JSON.stringify(unexpectedConsole.slice(0, 8)));
      if (knownConsole.length) {
        console.log('        note: ' + knownConsole.length + ' dev-bridge HTTP 500 console error(s) from probing missing optional workspace folder tracks/custom');
      }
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
    console.log('\nLume smoke: ' + (results.length - failed.length) + '/' + results.length + ' checks passed');
    if (failed.length) {
      console.log('\nFailed checks:');
      for (const item of failed) console.log('  - ' + item.name + ' :: ' + item.error);
    }
    if (consoleErrors.length) {
      console.log('\nConsole errors/warnings (' + consoleErrors.length + '):');
      const counts = new Map();
      for (const item of consoleErrors) {
        const key = '[' + item.type + '] ' + item.text + (item.url ? ' @ ' + item.url : '');
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      for (const [key, count] of counts) console.log('  ' + count + 'x ' + key);
    }
    if (httpFailures.length) {
      console.log('\nFailed HTTP responses (' + httpFailures.length + '):');
      const counts = new Map();
      for (const item of httpFailures) {
        const key = item.status + ' ' + item.method + ' ' + item.url + ' :: ' + item.body;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      for (const [key, count] of counts) console.log('  ' + count + 'x ' + key);
    }
    if (pageErrors.length) {
      console.log('\nPage errors:');
      for (const item of pageErrors) console.log('  ' + item.message);
    }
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
