#!/usr/bin/env node
'use strict';

/*
 * Lume browser smoke (Playwright + Vite dev bridge).
 *
 * Starts the Vite dev server with its working directory inside a throwaway temp
 * folder (so .lantern-dev-state.json never touches app/), opens a throwaway git
 * repository, installs plugins/lume as a project-scoped local plugin and drives
 * the real Lume surface inside the Lantern host:
 *   library → Dockerfile lesson (all lab kinds) → persisted progress → review
 *   ladder → calibration wizard → profile → bridge card / At the table →
 *   custom path generation (polling + invalid file + refresh).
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
  const ftext = async (selector) => String(await plugin().locator(selector).first().innerText()).replace(/\s+/g, ' ').trim();
  const findCard = async (title) => {
    const cards = plugin().locator('.lib-card');
    const count = await cards.count();
    for (let i = 0; i < count; i += 1) {
      const card = cards.nth(i);
      const heading = String(await card.locator('h2').first().innerText()).replace(/\s+/g, ' ').trim();
      if (heading === title) {
        const text = (await card.innerText()).replace(/\s+/g, ' ');
        return { card, text };
      }
    }
    throw new Error('Library card not found for "' + title + '" (' + count + ' cards)');
  };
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
  const latestPanel = async () => {
    const list = await requests();
    const panels = list.filter((item) => item.method === 'surface.setPanel');
    return panels.length ? panels[panels.length - 1].params : null;
  };
  const crumb = async () => ((await page.locator('.crumb.current').count()) ? String(await page.locator('.crumb.current').first().innerText()).trim() : '');
  const openLume = async () => {
    await page.locator('.rail button[data-rail-plugin="lume"]').click();
    await page.waitForSelector('.pg-ui-surface[data-plugin-ui-state="ready"]', { state: 'attached', timeout: 15000 });
    await frameWait(async (frame) => (await frame.locator('#view .lib, #view .path-page, #view .prof-page, #view .wiz-page, #view .review-page, #view .la-shell').count()) > 0, 'lume surface rendered', 12000);
  };
  const closeLume = async () => {
    // Leaving the plugin view unmounts the surface iframe entirely (the host only renders it when view === 'plugin').
    await page.locator('.rail button[data-rail="plugins"]').click();
    await waitFor(async () => (await page.locator('.pg-ui-surface').count()) === 0 && (await page.locator('.pg-side .pg-side-item').count()) > 0, 'lume surface unmounted', 8000);
  };
  const sidebarClick = async (text) => {
    await page.locator('.pg-side .pg-side-item', { hasText: text }).first().click();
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
    await step('open throwaway repo, install plugins/lume as a project-scoped local plugin and open it', async () => {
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
      await page.waitForSelector('#view .lib .lib-card', { timeout: 8000 }).catch(() => undefined);
      await frameWait(async (frame) => (await frame.locator('.lib').count()) === 1, 'library screen');
      const box = await page.evaluate(() => {
        const frame = document.querySelector('.pg-ui-frame');
        if (!frame) return null;
        const rect = frame.getBoundingClientRect();
        return { w: Math.round(rect.width), h: Math.round(rect.height) };
      });
      assert(box && box.w >= 380 && box.h >= 380, 'plugin stage too small in workbench: ' + JSON.stringify(box));
      console.log('        stage ' + box.w + 'x' + box.h + 'px');
      await shot('lume-open-library');
    });

    // ---------- 2. sidebar panel, title, theme tokens ----------
    await step('real host sidebar lists Lume + DevOps lessons; title and host theme tokens reach the plugin frame', async () => {
      const side = await page.locator('.pg-side').innerText();
      for (const label of ['Lume', 'Library', 'Review', 'Profile', DEVOPS_TRACK.title]) {
        assert(side.includes(label), 'sidebar missing "' + label + '": ' + side.replace(/\n+/g, ' | '));
      }
      const items = (await page.locator('.pg-side .pg-side-item').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
      assert(items.some((t) => t.startsWith('Read and write a Dockerfile')), 'lesson 2 missing from sidebar: ' + JSON.stringify(items));
      assert(items.some((t) => t === 'Library 2' || t.startsWith('Library')), 'Library item missing count: ' + JSON.stringify(items));
      await waitFor(async () => (await crumb()) === 'Lume', 'top bar title "Lume", got "' + (await crumb()) + '"', 4000);
      const panel = await waitFor(async () => {
        const model = await latestPanel();
        return model && model.sections && model.sections.length ? model : null;
      }, 'surface.setPanel model', 5000);
      assertEq(panel.sections[0].heading, CURATED_TRACKS[0].title, 'first panel section heading');
      assertEq(panel.sections.length, 2, 'panel section count');
      assert(panel.sections[1].items.some((item) => item.id === 'library'), 'Lume section must expose Library');

      const host = await page.evaluate(() => ({
        theme: document.documentElement.dataset.theme,
        panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(),
        blue: getComputedStyle(document.documentElement).getPropertyValue('--blue-fill').trim(),
      }));
      const frameTheme = await plugin().evaluate(() => ({
        theme: document.documentElement.dataset.theme,
        panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(),
        blue: getComputedStyle(document.documentElement).getPropertyValue('--blue-fill').trim(),
        inlinePanel: document.documentElement.style.getPropertyValue('--panel').trim(),
        inlineBlue: document.documentElement.style.getPropertyValue('--blue-fill').trim(),
      }));
      assert(host.panel.length > 0 && host.blue.length > 0, 'host theme tokens missing: ' + JSON.stringify(host));
      assertEq(frameTheme.theme, host.theme, 'plugin theme name');
      assertEq(frameTheme.panel, host.panel, 'plugin --panel matches host');
      assertEq(frameTheme.blue, host.blue, 'plugin --blue-fill matches host');
      assertEq(frameTheme.inlinePanel, host.panel, 'plugin applies --panel as inline custom property');
    });

    // ---------- 3. library ----------
    await step('library lists every curated path and the calibration entry; Generate card is present', async () => {
      assertEq(await plugin().locator('.lib-card').count(), CURATED_TRACKS.length + 1, 'library cards (' + CURATED_TRACKS.length + ' curated + generate)');
      const libText = await ftext('.lib');
      for (const label of [...CURATED_TRACKS.map((track) => track.title), 'Generate a path', 'Calibrate my path']) {
        assert(libText.includes(label), 'library missing "' + label + '"');
      }
      const devopsCard = await findCard(DEVOPS_TRACK.title);
      assert(devopsCard.text.includes(DEVOPS_TRACK.lessons + ' lessons') && devopsCard.text.includes(DEVOPS_TRACK.durationLabel) && devopsCard.text.includes('Not started yet'), 'DevOps card meta: ' + devopsCard.text);
      const rustCard = await findCard(RUST_TRACK.title);
      assert(rustCard.text.includes(RUST_TRACK.lessons + ' lessons') && rustCard.text.includes(RUST_TRACK.durationLabel) && rustCard.text.includes('Curated'), 'Rust card meta: ' + rustCard.text);
    });

    // ---------- 4. Dockerfile lesson end to end ----------
    await step('open lesson 2 from the real sidebar and complete every lab kind (predict, fill, order, build, guided, explain)', async () => {
      await sidebarClick('Read and write a Dockerfile');
      await frameWait(async (frame) => (await frame.locator('.la-shell').count()) === 1 && (await frame.locator('.guide-title').first().innerText()).trim() === 'Why this matters', 'Dockerfile lesson intro');
      await waitFor(async () => (await crumb()) === 'Lume — Read and write a Dockerfile', 'top bar title for lesson, got "' + (await crumb()) + '"', 4000);
      assert((await ftext('.guide-crumb')).includes('Lesson 2 of 6'), 'crumb should say Lesson 2 of 6: ' + (await ftext('.guide-crumb')));
      const blocks = await plugin().evaluate(() => window.LUME_CONTENT.tracks.find((t) => t.id === 'devops-for-developers').lessons[1].blocks);
      assertEq(blocks.map((b) => b.kind || b.type).join(','), 'theory,predict,fill,order,build,guided,explain', 'lesson 2 block order');
      await plugin().locator('.guide-foot [data-action="next-step"]').click();
      await frameWait(async (frame) => (await frame.locator('.guide-title').first().innerText()).trim() === blocks[0].title, 'theory step');

      for (const block of blocks) {
        if (block.type === 'theory') {
          assert((await plugin().locator('.code-card').count()) >= 1 || (await plugin().locator('.layers-vis, .sa-vis').count()) >= 1, 'theory step should show a code card or visual');
          await plugin().locator('.guide-foot [data-action="next-step"]').click();
          await sleep(140);
        } else if (block.kind === 'predict' || block.kind === 'scenario' || block.kind === 'diagnose') {
          await plugin().locator('.option[data-option="' + block.correct + '"]').click();
          await plugin().locator('.guide-foot [data-action="check-lab"]').click();
          await frameWait(async (frame) => (await frame.locator('.la-bench .feedback.ok').count()) === 1, block.id + ' passes');
          await plugin().locator('.guide-foot [data-action="next-step"]').click();
          await sleep(140);
        } else if (block.kind === 'fill') {
          for (const blank of block.blanks) {
            const inputs = plugin().locator('.fill-editor input[data-blank="' + blank.id + '"]');
            const count = await inputs.count();
            assert(count >= 1, 'no input rendered for blank ' + blank.id);
            for (let i = 0; i < count; i += 1) await inputs.nth(i).fill(blank.answers[0]);
          }
          await plugin().locator('.guide-foot [data-action="check-lab"]').click();
          await frameWait(async (frame) => (await frame.locator('.la-bench .feedback.ok').count()) === 1, block.id + ' passes');
          await plugin().locator('.guide-foot [data-action="next-step"]').click();
          await sleep(140);
        } else if (block.kind === 'order') {
          for (const lineId of block.correct) {
            await plugin().locator('.order-board [data-action="order-add"][data-id="' + lineId + '"]').click();
            await sleep(60);
          }
          await plugin().locator('.guide-foot [data-action="check-lab"]').click();
          await frameWait(async (frame) => (await frame.locator('.la-bench .feedback.ok').count()) === 1, block.id + ' passes');
          await plugin().locator('.guide-foot [data-action="next-step"]').click();
          await sleep(140);
        } else if (block.kind === 'build') {
          await plugin().locator('.guide-foot [data-action="check-lab"]').click();
          await frameWait(async (frame) => (await frame.locator('.check-row.fail').count()) === 5 && (await frame.locator('.check-row.pass').count()) === 1, 'build starter fails 5 checks');
          await shot('lume-build-starter-fails');
          await plugin().locator('[data-action="build-solution"]').click();
          await frameWait(async (frame) => (await frame.locator('.editor textarea').inputValue()) === block.solution, 'worked example loaded into editor');
          await plugin().locator('.guide-foot [data-action="check-lab"]').click();
          await frameWait(async (frame) => (await frame.locator('.check-row.pass').count()) === 6 && (await frame.locator('.la-bench .feedback.ok').count()) === 1, 'build solution passes 6 checks');
          await shot('lume-build-pass');
          await plugin().locator('.guide-foot [data-action="next-step"]').click();
          await sleep(140);
        } else if (block.kind === 'guided') {
          await plugin().locator('[data-action="prepare-lab"]').click();
          await waitToast(/Prepared 3 files/, 'guided files written toast');
          const labDir = path.join(lumeDir, 'labs', 'devops-for-developers', 'read-and-write-a-dockerfile');
          for (const file of block.files) {
            const target = path.join(labDir, file.path);
            assert(fs.existsSync(target), 'guided lab file missing on disk: ' + target);
            assertEq(fs.readFileSync(target, 'utf8'), file.content, 'guided file content ' + file.path);
          }
          assert(fs.readFileSync(path.join(labDir, 'Dockerfile'), 'utf8').includes('USER node'), 'Dockerfile should run as node');
          // The prepared server is a real CommonJS file: syntax-check it with Node (it starts a listening server, so do not run it here).
          expectNoThrow(() => execFileSync(process.execPath, ['--check', path.join(labDir, 'dist', 'server.js')], { encoding: 'utf8', timeout: 5000 }), 'prepared dist/server.js should be valid JavaScript');
          assert(fs.readFileSync(path.join(labDir, 'dist', 'server.js'), 'utf8').includes('hello from a container'), 'prepared server should serve the expected greeting');
          assert(fs.readFileSync(path.join(labDir, 'package.json'), 'utf8').includes('"start"'), 'prepared package.json should carry a start script');
          const boxes = plugin().locator('.self-checks input[data-field="guided"]');
          const labelCount = await boxes.count();
          assertEq(labelCount, block.checkLabels.length, 'guided self-check count');
          for (let i = 0; i < labelCount; i += 1) {
            await plugin().locator('.self-checks input[data-field="guided"]').nth(i).check();
            await sleep(140);
          }
          await frameWait(async (frame) => (await frame.locator('.la-bench .feedback.ok').count()) === 1, 'guided lab self-check passes');
          await plugin().locator('.guide-foot [data-action="next-step"]').click();
          await sleep(140);
        } else if (block.kind === 'explain') {
          const answer = 'Docker caches each layer; copying package.json first keeps npm ci cached while source edits only bust COPY . . and the layers after it.';
          await plugin().locator('textarea[data-field="explain"]').fill(answer);
          await plugin().locator('[data-action="explain-examiner"]').click();
          const attach = await waitFor(async () => await lastAttach('Explain · your answer'), 'examiner attach context', 5000);
          assert((await lastSkill('examiner')) !== null, 'examiner skill was not selected');
          assert(String(attach.params.text).includes('Docker caches each layer') && String(attach.params.text).includes('Rubric:'), 'examiner attach should carry answer and rubric');
          assert(String(attach.params.label).length <= 80 && String(attach.params.text).length <= 6000, 'attach limits respected');
          await waitToast(/Attached to the composer/, 'attach toast');
          await plugin().locator('.guide-foot [data-action="explain-mark"]').click();
          await frameWait(async (frame) => (await frame.locator('.guide-foot [data-action="next-step"]').count()) === 1, 'explain marked done → Continue');
          await plugin().locator('.guide-foot [data-action="next-step"]').click();
          await sleep(140);
        }
      }

      await frameWait(async (frame) => (await frame.locator('.done-wrap').count()) === 1, 'lesson done screen');
      const doneText = await ftext('.la-bench');
      const lessonContent = await plugin().evaluate(() => window.LUME_CONTENT.tracks.find((t) => t.id === 'devops-for-developers').lessons[1]);
      assert(doneText.includes('Review scheduled') && doneText.includes('Tomorrow'), 'done screen should schedule review tomorrow: ' + doneText.slice(0, 160));
      assert(doneText.includes('What you can do now') && doneText.includes(lessonContent.done.body), 'done screen should carry the lesson wrap-up: ' + doneText.slice(0, 200));
      for (const takeaway of lessonContent.done.takeaways) assert(doneText.includes(takeaway), 'done screen missing takeaway: ' + takeaway);
      assert(doneText.includes(lessonContent.pitfalls[0].title), 'done screen missing the pitfall card: ' + lessonContent.pitfalls[0].title);
      await shot('lume-lesson-done');
      const state = await waitFor(() => {
        try {
          const value = readState();
          return value.lessonDone && value.lessonDone['devops-for-developers::read-and-write-a-dockerfile'] ? value : null;
        } catch (error) { return null; }
      }, 'lume.json with completed lesson', 5000);
      assert(Object.keys(state.reviewItems).length >= 2, 'lesson completion should schedule review cards: ' + JSON.stringify(state.reviewItems));
      for (const item of Object.values(state.reviewItems)) {
        assert(Number.isFinite(item.dueAt) && item.dueAt > Date.now() && item.step === 0, 'review item should start at step 0 due in the future: ' + JSON.stringify(item));
      }
      assert(state.prepared && Object.keys(state.prepared).some((key) => key.includes('guided-local')), 'prepared guided lab should be recorded in state');
      assert(state.results && Object.keys(state.results).some((key) => key.endsWith('::build-dockerfile') && state.results[key].status === 'passed'), 'passed build lab result should be persisted');
      const prefsText = fs.readFileSync(stateFile, 'utf8');
      assert(prefsText.length < 1024 * 1024, 'plugin storage must stay under 1 MB');
    });

    // ---------- 5. persisted library + review ladder ----------
    await step('progress persists after leaving and reopening the surface; Review empty state lists scheduled cards', async () => {
      await sidebarClick('Library');
      await frameWait(async (frame) => (await frame.locator('.lib').count()) === 1, 'library via sidebar');
      const cardText = (await findCard(DEVOPS_TRACK.title)).text;
      assert(cardText.includes('1 of ' + DEVOPS_TRACK.lessons + ' done') && cardText.includes('Continue lesson') && cardText.includes('In progress'), 'DevOps card after lesson: ' + cardText);

      await closeLume();
      const opened = await (async () => {
        const list = await requests();
        return list.filter((item) => item.method === 'storage.get' && item.params.key === 'lume').length;
      })();
      await openLume();
      await frameWait(async (frame) => (await frame.locator('.lib').count()) === 1, 'library after reopen');
      await waitFor(async () => (await requests()).filter((item) => item.method === 'storage.get' && item.params.key === 'lume').length > opened, 'storage.get on reopen', 4000);
      const reopenedCard = (await findCard(DEVOPS_TRACK.title)).text;
      assert(reopenedCard.includes('1 of ' + DEVOPS_TRACK.lessons + ' done'), 'progress should survive reopen (storage.get found=true): ' + reopenedCard);

      await sidebarClick('Review');
      await frameWait(async (frame) => (await frame.locator('.review-page').count()) === 1 && (await frame.locator('.review-empty').count()) === 1, 'review empty state');
      await waitFor(async () => (await crumb()) === 'Lume — Review', 'top bar title Review, got "' + (await crumb()) + '"', 4000);
      const emptyText = await ftext('.review-empty');
      assert(/cards? scheduled/.test(emptyText) && /tomorrow/.test(emptyText), 'review empty state should mention scheduled cards: ' + emptyText);
      await shot('lume-review-empty');
    });

    await step('due cards can be revealed and graded; a "Got it" moves the card to the 3-day step (step 1)', async () => {
      await closeLume();
      // Make every scheduled card due now, simulating time passing while the surface is closed.
      const raw = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      const store = raw.lume || raw;
      const keys = Object.keys(store.reviewItems);
      assert(keys.length >= 2, 'expected scheduled review items');
      for (const key of keys) store.reviewItems[key].dueAt = Date.now() - 60000;
      if (!raw.lume) raw.lume = store;
      fs.writeFileSync(stateFile, JSON.stringify(raw, null, 2) + '\n', 'utf8');
      const before = JSON.parse(JSON.stringify(store.reviewItems));

      await openLume();
      await frameWait(async (frame) => (await frame.locator('.lib').count()) === 1, 'library after reopen with due cards');
      await sidebarClick('Review');
      await frameWait(async (frame) => (await frame.locator('.review-card').count()) === keys.length, 'due review cards rendered');
      assert((await ftext('.review-count')).includes(keys.length + ' cards due today'), 'review count should show all due cards: ' + (await ftext('.review-count')));
      await plugin().locator('.review-card').first().locator('[data-action="review-reveal"]').click();
      await frameWait(async (frame) => (await frame.locator('.review-a').count()) === 1, 'review answer revealed');
      const cardKey = keys.slice().sort((a, b) => before[a].dueAt - before[b].dueAt)[0];
      // Grade whichever card is rendered first: the plugin sorts due cards by dueAt ascending.
      const gradedAt = Date.now();
      await plugin().locator('.review-card').first().locator('[data-action="review-grade"][data-grade="got"]').click();
      await waitToast(/moves on to the next step/, 'review graded toast');
      const after = await waitFor(() => {
        try {
          const value = readState();
          return value.reviewItems && value.reviewItems[cardKey] && value.reviewItems[cardKey].step === 1 ? value.reviewItems[cardKey] : null;
        } catch (error) { return null; }
      }, 'graded review item moved to step 1', 5000);
      const deltaDays = (after.dueAt - gradedAt) / DAY_MS;
      assert(deltaDays > 2.95 && deltaDays < 3.05, 'step 1 should be due in 3 days, got ' + deltaDays.toFixed(3) + ' days');
      await frameWait(async (frame) => (await frame.locator('.review-card').count()) === keys.length - 1, 'remaining due cards after grading one');
      await shot('lume-review-due');
    });

    // ---------- 6. calibration wizard ----------
    await step('calibration wizard in the real host: profile → words → IAM probe (wrong) → interviewer attach → computed profile', async () => {
      await sidebarClick('Profile');
      await frameWait(async (frame) => (await frame.locator('.wiz-page').count()) === 1, 'wizard opens from Profile when not calibrated');
      await waitFor(async () => (await crumb()) === 'Lume — Calibration', 'top bar title Calibration, got "' + (await crumb()) + '"', 4000);
      assertEq(await ftext('.wiz-head h1'), 'Start from what you already do', 'wizard step 1 title');
      await plugin().locator('.wiz-pick[data-action="cal-role"][data-value="Full-stack developer"]').click();
      for (const stack of ['TypeScript', 'Node']) { await plugin().locator('.wiz-pick[data-action="cal-toggle-stack"][data-value="' + stack + '"]').click(); await sleep(80); }
      await plugin().locator('.wiz-pick[data-action="cal-toggle-domain"][data-value="Vendor calls"]').click();
      await sleep(80);
      await plugin().locator('#cal-goal').fill('Hold my own in vendor calls, with facts.');
      await sleep(450);
      await plugin().locator('.wiz-foot [data-action="cal-next"]').click();
      await frameWait(async (frame) => (await frame.locator('.wiz-word').count()) === 5, 'wizard step 2 with 5 words');
      const levels = { 'service-account': 1, 'iam-role': 2, ingress: 2, 'ci-runner': 3, 'image-layer': 2 };
      for (const [id, level] of Object.entries(levels)) {
        await plugin().locator('.wiz-level[data-word="' + id + '"][data-level="' + level + '"]').click();
        await sleep(70);
      }
      await plugin().locator('.wiz-foot [data-action="cal-next"]').click();
      await frameWait(async (frame) => (await frame.locator('.wiz-body .option').count()) === 3 && (await frame.locator('.wiz-levels').count()) === 0, 'wizard step 3 probe');
      await shot('lume-calibration-probe');
      await plugin().locator('.wiz-body .option[data-option="human-login"]').click();
      await sleep(80);
      await plugin().locator('.wiz-foot [data-action="cal-probe"]').click();
      await frameWait(async (frame) => (await frame.locator('.wiz-body .feedback.bad').count()) === 1, 'misconception feedback');
      const fbText = await ftext('.wiz-body .feedback');
      assert(fbText.includes('Not quite') && fbText.includes('not a password-bearing account') && fbText.includes('assumes'), 'probe feedback should explain the misconception: ' + fbText.slice(0, 160));
      await plugin().locator('[data-action="cal-interviewer"]').click();
      const probeAttach = await waitFor(async () => await lastAttach('Probe · IAM role'), 'interviewer attach context', 5000);
      assert((await lastSkill('interviewer')) !== null, 'interviewer skill was not selected');
      assert(String(probeAttach.params.text).includes('A login a person uses to access the cloud console.') && String(probeAttach.params.text).includes('Outcome in the quick check: misconception') && String(probeAttach.params.text).includes('Question: You marked IAM role as Explain'), 'interviewer context should carry the chosen option and outcome: ' + String(probeAttach.params.text).slice(0, 420));
      await waitToast(/Attached to the composer/, 'interviewer attach toast');
      await plugin().locator('.wiz-foot [data-action="cal-finish"]').click();
      await frameWait(async (frame) => (await frame.locator('.prof-page').count()) === 1, 'profile page after calibration');
      await waitFor(async () => (await crumb()) === 'Lume — Profile', 'top bar title Profile, got "' + (await crumb()) + '"', 4000);
      assertEq(await ftext('.prof-head h1'), 'Where you stand', 'profile title');
      const prof = await ftext('.prof-page');
      assert(prof.includes('Full-stack developer') && prof.includes('TypeScript · Node') && prof.includes('Vendor calls'), 'profile identity line: ' + prof.slice(0, 200));
      assert(prof.includes('Hold my own in vendor calls, with facts.'), 'profile goal missing');
      assert((await ftext('.next-step')).includes('Service accounts, conversation-ready'), 'next step should be the service-account bridge');
      assert((await ftext('.solid-line')).includes('Ingress') && (await ftext('.solid-line')).includes('CI runner') && (await ftext('.solid-line')).includes('Image layer'), 'solid line should list the three solid words');
      const shaky = await ftext('.also-row');
      assert(shaky.includes('IAM role') && shaky.includes('Shaky · misconception'), 'check-first row for IAM role: ' + shaky.slice(0, 140));
      await shot('lume-profile');
      const side = await page.locator('.pg-side').innerText();
      assert(side.includes('Service accounts · bridge'), 'sidebar should gain the bridge card after calibration: ' + side.replace(/\n+/g, ' | ').slice(0, 300));
      const panel = await latestPanel();
      assert(panel.sections[0].items.some((item) => item.id === 'bridge-card'), 'panel model should include bridge-card');
    });

    // ---------- 7. bridge card & At the table ----------
    await step('bridge card: theory then At the table (3 turns with always-visible Evidence) → debrief → Play it live attaches sparring context', async () => {
      await plugin().locator('.next-step [data-action="start-bridge"]').click();
      await frameWait(async (frame) => (await frame.locator('.la-shell').count()) === 1 && (await ftext('.guide-crumb')).includes('Bridge card'), 'bridge card intro').catch(() => undefined);
      await frameWait(async (frame) => (await frame.locator('.guide-title').first().innerText()).trim() === 'Why this matters', 'bridge intro step');
      assert((await ftext('.guide-crumb')).includes('Bridge card · 8 min'), 'bridge crumb: ' + (await ftext('.guide-crumb')));
      await plugin().locator('.guide-foot [data-action="next-step"]').click();
      await frameWait(async (frame) => (await frame.locator('.sa-vis').count()) === 1 || (await frame.locator('.code-card').count()) >= 1, 'bridge theory step');
      assert((await plugin().locator('.la-bench .sa-vis').count()) === 1, 'bridge theory should show the service-account visual');
      await plugin().locator('.guide-foot [data-action="next-step"]').click();
      await frameWait(async (frame) => (await frame.locator('.tbl-page').count()) === 1, 'At the table scene');
      const frameWidth = await plugin().evaluate(() => window.innerWidth);
      const geo = await plugin().evaluate(() => {
        const main = document.querySelector('.tbl-main').getBoundingClientRect();
        const ev = document.querySelector('.ev-panel').getBoundingClientRect();
        const view = document.getElementById('view').getBoundingClientRect();
        return {
          mainW: Math.round(main.width), evW: Math.round(ev.width),
          beside: ev.left >= main.right - 12 && Math.abs(ev.top - main.top) < 220,
          stacked: ev.top >= main.bottom - 2,
          evItems: document.querySelectorAll('.ev-panel .ev-item').length,
          evVisible: ev.top < view.bottom && ev.bottom > view.top,
          options: document.querySelectorAll('.reply-block .option').length,
          title: document.querySelector('.tbl-title').innerText,
        };
      });
      assertEq(geo.evItems, 3, 'evidence items');
      assert(geo.evVisible, 'Evidence panel should be visible without scrolling: ' + JSON.stringify(geo));
      assertEq(geo.options, 4, 'reply options on turn 1');
      assert(geo.title.length > 3, 'table title');
      if (frameWidth > 600) assert(geo.beside, 'Evidence should sit beside the transcript at ' + frameWidth + 'px: ' + JSON.stringify(geo));
      else assert(geo.stacked, 'Evidence should stack below the transcript at ' + frameWidth + 'px: ' + JSON.stringify(geo));
      console.log('        table stage ' + frameWidth + 'px: ' + (geo.beside ? 'two-column' : 'stacked'));
      await shot('lume-at-the-table');
      const table = await plugin().evaluate(() => window.LUME_CONTENT.calibration.bridgeLesson.blocks.find((b) => b.kind === 'pushback'));
      for (const turn of table.turns) {
        const strong = turn.options.find((option) => option.kind === 'strong');
        assert(strong, 'turn needs one strong option');
        await plugin().locator('.reply-block .option[data-option="' + strong.id + '"]').click();
        await sleep(80);
        await plugin().locator('.reply-send [data-action="table-send"]').click();
        await sleep(200);
      }
      await frameWait(async (frame) => (await frame.locator('.debrief').count()) === 1, 'debrief after three turns');
      assertEq(await plugin().locator('.debrief .fact-chip').count(), 3, 'debrief keeps three facts');
      assert((await plugin().locator('.debrief .debrief-actions [data-action="table-live"]').count()) === 1, 'Play it live button in debrief');
      const moreChips = await plugin().locator('.more-tables .table-chip').count();
      assert(moreChips >= 2, 'more scenarios listed: ' + moreChips);
      await plugin().locator('.debrief-actions [data-action="table-live"]').click();
      const live = await waitFor(async () => await lastAttach('Table scenario ·'), 'sparring attach context', 5000);
      assert((await lastSkill('sparring')) !== null, 'sparring skill was not selected');
      assert(String(live.params.text).includes('lume-vendor-bot') && String(live.params.text).includes('Ground truth') && String(live.params.text).includes('Opening line'), 'sparring context should carry evidence, ground truth and opening line');
      assert(String(live.params.text).includes('Vendor') && String(live.params.label).length <= 80, 'sparring label/role');
      await waitToast(/Attached to the composer/, 'sparring attach toast');
      await shot('lume-debrief');
      await plugin().locator('.debrief-actions [data-action="next-step"]').click();
      await frameWait(async (frame) => (await frame.locator('.done-wrap').count()) === 1, 'bridge done step');
      assert((await ftext('.guide-crumb')).includes('Profile'), 'bridge crumb should point back to Profile: ' + (await ftext('.guide-crumb')));
      await shot('lume-bridge-done');
      await plugin().locator('.done-wrap [data-action="go-profile"]').click();
      await frameWait(async (frame) => (await frame.locator('.prof-page').count()) === 1, 'back to profile');
      const state = await waitFor(() => {
        try {
          const value = readState();
          return value.lessonDone && value.lessonDone['devops-for-developers::service-account'] ? value : null;
        } catch (error) { return null; }
      }, 'bridge completion persisted', 5000);
      assert(state.reviewItems['devops-for-developers::service-account-owner'], 'bridge kept fact should join review: ' + Object.keys(state.reviewItems).join(','));
    });

    // ---------- 8. generate path + custom tracks ----------
    await step('library after calibration shows counts and adjusted DevOps path; Generate a path attaches track-author brief', async () => {
      await sidebarClick('Library');
      await frameWait(async (frame) => (await frame.locator('.lib').count()) === 1, 'library after calibration');
      const lib = await ftext('.lib');
      assert(lib.includes('3 solid') && lib.includes('1 conversation gap') && lib.includes('1 to check first'), 'calibration insight chips: ' + lib.slice(0, 260));
      const devopsCard = (await findCard(DEVOPS_TRACK.title)).text;
      assert(devopsCard.includes('Adjusted for you') && devopsCard.includes('1 of ' + DEVOPS_TRACK.lessons + ' done'), 'DevOps card should be adjusted + in progress: ' + devopsCard);
      await shot('lume-library-after-calibration');

      await plugin().locator('.lib-generate [data-action="open-generate"]').click();
      await frameWait(async (frame) => (await frame.locator('.modal').count()) === 1, 'generate modal');
      await plugin().locator('#gen-topic').fill('SQL indexing for backend developers');
      await plugin().locator('[data-action="generate-submit"]').click();
      const brief = await waitFor(async () => await lastAttach('Path brief · SQL indexing for backend developers'), 'track-author brief attached', 5000);
      assert((await lastSkill('track-author')) !== null, 'track-author skill was not selected');
      const briefText = String(brief.params.text);
      assert(briefText.includes('.lantern/lume/tracks/custom/sql-indexing-for-backend-developers.json') && briefText.includes('Learner level: practitioner') && briefText.includes('Content language: English') && briefText.includes('Voice: Mentor'), 'brief content: ' + briefText.slice(0, 260));
      await waitToast(/Attached to the composer/, 'generate brief toast');
      await frameWait(async (frame) => (await frame.locator('.custom-warn').count()) === 1 && (await frame.locator('.lib').innerText()).includes('Waiting for the tutor'), 'waiting-for-tutor note');
      await shot('lume-generate-pending');
    });

    await step('agent-written custom path is picked up by polling; generated path opens; invalid file warns; removing it clears the warning', async () => {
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
      await frameWait(async (frame) => (await frame.locator('.lib-card').count()) === CURATED_TRACKS.length + 2, 'generated path auto-picked up by polling', 10000);
      const generatedCard = plugin().locator('.lib-card').nth(CURATED_TRACKS.length);
      const generated = (await generatedCard.innerText()).replace(/\s+/g, ' ');
      assert(generated.includes('SQL indexing for backend developers') && generated.includes('Generated') && generated.includes('2 lessons'), 'generated card: ' + generated);
      assert((await plugin().locator('.custom-warn').count()) === 0, 'pending/warning note should clear once the path lands');
      await shot('lume-library-generated');

      await generatedCard.locator('[data-action="open-path"]').first().click();
      await frameWait(async (frame) => (await frame.locator('.path-page').count()) === 1, 'generated path overview');
      assertEq(await ftext('.path-hero h1'), 'SQL indexing for backend developers', 'generated path title');
      assertEq(await plugin().locator('.syl-row').count(), 2, 'generated path lessons');
      assert((await ftext('.path-hero')).includes('Generated path'), 'path overview should label the path Generated');
      await plugin().locator('.back-link[data-action="go-library"]').click();
      await frameWait(async (frame) => (await frame.locator('.lib').count()) === 1, 'back to library');

      const brokenPath = path.join(customDir, 'broken.json');
      fs.writeFileSync(brokenPath, JSON.stringify({ schemaVersion: 1, id: 'broken' }), 'utf8');
      await plugin().locator('[data-action="refresh-library"]').click();
      await frameWait(async (frame) => (await frame.locator('.custom-warn').count()) === 1 && (await frame.locator('.custom-warn').innerText()).includes('broken.json'), 'invalid custom track warning');
      assertEq(await plugin().locator('.lib-card').count(), CURATED_TRACKS.length + 2, 'invalid custom file must not add a card');
      const warnText = await ftext('.custom-warn');
      assert(warnText.includes('broken.json') && warnText.includes('Fix the file'), 'warning copy: ' + warnText.slice(0, 160));
      await shot('lume-custom-invalid');
      fs.unlinkSync(brokenPath);
      await plugin().locator('[data-action="refresh-library"]').click();
      await frameWait(async (frame) => (await frame.locator('.custom-warn').count()) === 0, 'warning clears after fixing the file');
      assertEq(await plugin().locator('.lib-card').count(), CURATED_TRACKS.length + 2, 'library back to ' + (CURATED_TRACKS.length + 2) + ' cards');
    });

    // ---------- 9. console / page errors ----------
    await step('no unexpected console errors, page errors or failed asset requests', async () => {
      assertEq(pageErrors.length, 0, 'page errors: ' + JSON.stringify(pageErrors));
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