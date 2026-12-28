#!/usr/bin/env node
'use strict';

/*
 * System map (Atlante) browser smoke.
 *
 * Opens a throwaway repo with a seeded fresh reading and drives the real app:
 *   - map-first Overview (no panel, compact header, change strip, role lanes,
 *     orthogonal edges with graph-verified vs unverified semantics, legend,
 *     real coverage footer);
 *   - hover / focus / selection highlight the focused subgraph and dim the rest;
 *   - the selection inspector reads real area facts, switches neighbours, opens
 *     the area dossier, and Ask about this area attaches the area to the dock;
 *   - keyboard: spatial arrows, Enter select, Esc / clear returns focus, toggle,
 *     blank-canvas clear; ResizeObserver redraws edges on sidebar / dock changes;
 *   - area card dossier: header + provenance, How it connects neighbour chips,
 *     the real Itinerario chapter block, chapter + tour navigation, View on map;
 *   - compass sidebar real steps (area / concept chapter), dock open layout,
 *     dark/light parity, 1024 responsive overlay inspector + hidden rail,
 *     derived-only provenance without a reading, zero page errors.
 *
 * Usage: node scripts/smoke/map-smoke.cjs [--keep] [--headed]
 */

const { spawn, execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const APP_DIR = path.resolve(__dirname, '..', '..');
const FAKE_OPENCODE = path.join(__dirname, 'fake-opencode-acp.py');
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
  if (actual !== expected) throw new Error((message || 'value') + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
function assertIncludes(text, needle, message) {
  if (!String(text).includes(needle)) throw new Error((message || 'text') + ': expected to include ' + JSON.stringify(needle) + ', got ' + JSON.stringify(String(text).slice(0, 500)));
}
async function waitFor(fn, label, timeout = 9000, interval = 100) {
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
  execFileSync('git', ['-c', 'user.name=Map Smoke', '-c', 'user.email=smoke@example.invalid', ...args], { cwd, stdio: 'ignore' });
}

function anchor(filePath, startLine, endLine) {
  const name = filePath.split('/').pop();
  return {
    path: filePath,
    span: 'L' + startLine + '-L' + endLine,
    startLine,
    endLine,
    label: name + ' L' + startLine + '-' + endLine,
    verified: true,
  };
}

async function main() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-map-smoke-'));
  const cwdDir = path.join(tempRoot, 'cwd');
  const repoDir = path.join(tempRoot, 'repo');
  const shotsDir = path.join(tempRoot, 'shots');
  const acpLog = path.join(tempRoot, 'fake-acp.jsonl');
  active.tempRoot = tempRoot;
  for (const dir of [
    cwdDir,
    repoDir,
    shotsDir,
    path.join(repoDir, 'apps/api'),
    path.join(repoDir, 'apps/web'),
    path.join(repoDir, 'packages/binder'),
    path.join(repoDir, 'packages/operators'),
    path.join(repoDir, 'docs'),
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Map smoke repo\n\nA small fixture for the Atlante System map.\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'docs/notes.md'), '# Notes\n\nUnassigned documentation kept outside the areas.\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'apps/web/api.ts'), [
    'export async function createStory(payload: { title: string }) {',
    '  const response = await fetch("/api/v1/story", { method: "POST", body: JSON.stringify(payload) });',
    '  return response.json();',
    '}',
    '',
  ].join('\n'), 'utf8');
  fs.writeFileSync(path.join(repoDir, 'apps/web/Screen.tsx'), [
    'import { createStory } from "./api";',
    'import { useState } from "react";',
    '',
    'export function Screen() {',
    '  const [stories, setStories] = useState<string[]>([]);',
    '  async function submit(title: string) {',
    '    const story = await createStory({ title });',
    '    setStories([...stories, story.id]);',
    '  }',
    '  return <main onClick={() => submit("Demo")}>{stories.length}</main>;',
    '}',
    '',
  ].join('\n'), 'utf8');
  fs.writeFileSync(path.join(repoDir, 'apps/api/store.py'), [
    'from pathlib import Path',
    '',
    'def save_story(story):',
    '    folder = Path("stories")',
    '    target = folder / (story["title"] + ".json")',
    '    return {"id": story["title"], "path": str(target)}',
    '',
  ].join('\n'), 'utf8');
  fs.writeFileSync(path.join(repoDir, 'packages/operators/pipeline.py'), [
    'def run_operator(frame):',
    '    return frame + 1',
    '',
  ].join('\n'), 'utf8');
  fs.writeFileSync(path.join(repoDir, 'packages/binder/core.py'), [
    'from packages.operators.pipeline import run_operator',
    '',
    'def fill(values):',
    '    return run_operator(values[0])',
    '',
  ].join('\n'), 'utf8');
  fs.writeFileSync(path.join(repoDir, 'apps/api/routes.py'), [
    'from apps.api.store import save_story',
    'from packages.binder.core import fill',
    '',
    'def validate(payload):',
    '    if not payload.get("title"):',
    '        raise ValueError("title is required")',
    '    return {"title": payload["title"], "status": "draft"}',
    '',
    'def create_story(payload):',
    '    story = validate(payload)',
    '    filled = fill([1])',
    '    saved = save_story(story)',
    '    return {"id": saved["id"], "status": story["status"], "filled": filled}',
    '',
  ].join('\n'), 'utf8');
  git(repoDir, ['init', '-q']);
  git(repoDir, ['add', '.']);
  git(repoDir, ['commit', '-qm', 'Initial commit']);
  // One uncommitted edit so the change strip shows real working-tree stats.
  fs.appendFileSync(path.join(repoDir, 'apps/api/routes.py'), '# working tree edit for the change strip\n', 'utf8');

  const realRepo = fs.realpathSync(repoDir);
  const readingDir = path.join(cwdDir, '.lantern-dev-reading');
  const readingFile = path.join(readingDir, crypto.createHash('sha256').update(realRepo).digest('hex').slice(0, 16) + '.json');

  const writeFreshReading = (stamp) => {
    fs.mkdirSync(readingDir, { recursive: true });
    const reading = {
      version: 1,
      promptVersion: 1,
      digestHash: 'map-smoke',
      repoPath: realRepo,
      repoName: 'repo',
      graphStamp: stamp,
      provider: 'opencode',
      model: 'Fake Model',
      generatedAt: Date.now(),
      digest: { files: 8, parts: 6, dirs: 4, summaries: 0, docs: 2, learnings: 0, hotspots: 0, chars: 160, truncated: false, limits: {} },
      reading: {
        title: 'Map smoke repo, at a glance',
        summary: 'A small web client calls an API, which validates a story, saves it and asks Binder and Operators for a composition.',
        areas: [
          {
            id: 'screens',
            name: 'Screens',
            role: 'Experience',
            summary: 'The place where a story takes shape.',
            description: 'Screens own layout and local state only; every request leaves through Journey client.',
            goodToKnow: 'Nothing in Screens talks to the API directly.',
            anchors: [anchor('apps/web/Screen.tsx', 4, 11)],
            files: ['apps/web/Screen.tsx'],
            directories: [],
          },
          {
            id: 'journey-client',
            name: 'Journey client',
            role: 'Experience',
            summary: 'Typed calls into /api/v1.',
            description: 'The typed boundary between the screens and the API.',
            goodToKnow: 'No fetch call is written inside a screen; every endpoint returns a typed result.',
            anchors: [anchor('apps/web/api.ts', 1, 4)],
            files: ['apps/web/api.ts'],
            directories: [],
          },
          {
            id: 'journey-api',
            name: 'Journey API',
            role: 'Journey API',
            summary: 'The HTTP edge for a single studio story.',
            description: 'The HTTP edge for a single studio story.',
            goodToKnow: 'One router, one story at a time — there are no batch endpoints.',
            startHere: [{ title: 'Start with the route', note: 'Route, validation and store in order.', target: 'chapter' }],
            anchors: [anchor('apps/api/routes.py', 9, 13)],
            files: ['apps/api/routes.py'],
            directories: [],
          },
          {
            id: 'journey-store',
            name: 'Journey store',
            role: 'Journey API',
            summary: 'Disk is the truth: state checked before save.',
            description: 'Where a story is checked and saved.',
            goodToKnow: 'Writes are synchronous; the store refuses a state that has not been validated.',
            anchors: [anchor('apps/api/store.py', 3, 6)],
            files: ['apps/api/store.py'],
            directories: [],
          },
          {
            id: 'binder',
            name: 'Binder',
            role: 'Engine & data',
            summary: 'Fills preset compositions with story values.',
            description: 'Turns story values into a filled composition.',
            goodToKnow: 'Binder never renders pixels; it only produces the plan Operators execute.',
            anchors: [anchor('packages/binder/core.py', 1, 4)],
            files: ['packages/binder/core.py'],
            directories: [],
          },
          {
            id: 'operators',
            name: 'Operators',
            role: 'Engine & data',
            summary: 'The pixel operators behind every look.',
            description: 'The small filters that render a look.',
            goodToKnow: 'Operators are pure functions over frames — no IO, no globals.',
            anchors: [anchor('packages/operators/pipeline.py', 1, 2)],
            files: ['packages/operators/pipeline.py'],
            directories: [],
          },
        ],
        links: [
          { from: 'screens', to: 'journey-client', summary: 'Screens call the typed client', anchors: [anchor('apps/web/Screen.tsx', 6, 8)] },
          { from: 'journey-client', to: 'journey-api', summary: 'Typed calls into /api/v1', anchors: [anchor('apps/web/api.ts', 1, 4)] },
          { from: 'journey-api', to: 'journey-store', summary: 'Saves a validated story', anchors: [anchor('apps/api/routes.py', 9, 13)] },
          { from: 'journey-api', to: 'binder', summary: 'Hands a story composition to Binder', anchors: [anchor('apps/api/routes.py', 9, 13)] },
          { from: 'binder', to: 'operators', summary: 'Binder runs operator steps', anchors: [anchor('packages/binder/core.py', 3, 4)] },
        ],
        orientation: [
          { title: 'Start with the API app', summary: 'Follow a story from the screen into the store.', target: { kind: 'area', id: 'journey-api' } },
        ],
        syllabus: [
          {
            areaId: 'orientation',
            objective: 'See how a story travels from the screen into the store.',
            intro: 'This repository is a thin web client over one API route. Read it in three stops: the screen, the route, and the store.',
            understand: ['How the web client calls the API', 'Where validation ends and saving begins'],
            steps: [
              {
                title: 'Start at the screen',
                ess: 'The screen collects a title and sends it through the typed client, which posts it to /api/v1/story.',
                deep: 'The client keeps the list of story ids in local component state; nothing is cached elsewhere.',
                point: anchor('apps/web/Screen.tsx', 6, 10),
                also: [anchor('apps/web/api.ts', 1, 4)],
              },
              {
                title: 'Follow the request into the API',
                ess: 'The route validates the payload before asking Binder and saving the story.',
                point: anchor('apps/api/routes.py', 9, 13),
                also: [anchor('apps/api/routes.py', 4, 7)],
              },
              {
                title: 'See where the story is saved',
                ess: 'The store builds a path from the story title and returns its id and path.',
                point: anchor('apps/api/store.py', 3, 6),
                also: [],
              },
            ],
          },
          {
            areaId: 'journey-api',
            objective: 'Read how the API validates a story and hands it to the store.',
            intro: 'The route module validates, asks Binder and saves; the store is only a path and an id.',
            understand: ['Why validation and persistence are separate', 'What save_story returns'],
            steps: [
              {
                title: 'The route entry point',
                ess: 'create_story calls validate, then fill and save_story, then returns the new id with the draft status.',
                point: anchor('apps/api/routes.py', 9, 13),
                also: [anchor('apps/api/routes.py', 4, 7)],
              },
              {
                title: 'Validation guards the title',
                ess: 'validate raises when the title is missing and otherwise returns the draft shape.',
                deep: 'The draft shape is the only contract the store relies on.',
                point: anchor('apps/api/routes.py', 4, 7),
                also: [],
              },
              {
                title: 'The store write',
                ess: 'save_story builds a path from the title and returns the id and path without touching disk.',
                point: anchor('apps/api/store.py', 3, 6),
                also: [],
              },
            ],
          },
        ],
      },
    };
    fs.writeFileSync(readingFile, JSON.stringify(reading, null, 2) + '\n', 'utf8');
  };

  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  const viteLog = path.join(tempRoot, 'vite.log');
  const viteLogFd = fs.openSync(viteLog, 'w');
  const vite = spawn(path.join(APP_DIR, 'node_modules', '.bin', 'vite'), [APP_DIR, '--config', path.join(APP_DIR, 'vite.config.ts'), '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], {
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
  let page = null;
  let browser = null;

  const shot = async (name) => {
    if (!page) return;
    const file = path.join(shotsDir, String(results.length + 1).padStart(2, '0') + '-' + slug(name) + '.png');
    try { await page.screenshot({ path: file }); } catch (error) { /* page may be closed */ }
  };
  const step = async (name, fn) => {
    const started = Date.now();
    try {
      await fn();
      results.push({ name, ok: true, ms: Date.now() - started });
      console.log('  ok    ' + name + ' (' + (Date.now() - started) + 'ms)');
      if (KEEP) await shot('ok-' + name);
    } catch (error) {
      results.push({ name, ok: false, ms: Date.now() - started, error: error.message });
      console.log('  FAIL  ' + name + ' :: ' + error.message);
      await shot('fail-' + name);
    }
  };

  const text = (selector) => page.locator(selector).first().innerText();
  const count = (selector) => page.locator(selector).count();
  const clickRail = async (rail) => {
    await page.locator('.rail button[data-rail="' + rail + '"]').click();
  };
  const openRepoFromWelcome = async () => {
    await page.waitForSelector('.welcome-wrap', { timeout: 20000 });
    const recent = page.locator('.w-repo').first();
    if (await recent.count()) {
      await recent.click();
    } else {
      await page.getByRole('button', { name: /Open folder/ }).click();
      await page.waitForSelector('#folder-path');
      await page.fill('#folder-path', repoDir);
      await page.getByRole('button', { name: /Open repository/ }).click();
    }
    await page.waitForSelector('.rail', { timeout: 30000 });
    await sleep(900);
    if (await page.locator('#rf-explore').count()) {
      await page.locator('#rf-explore').click();
      await waitFor(async () => (await page.locator('#reading-layer').count()) === 0, 'reading layer closed', 6000);
    }
  };
  const activeInfo = () => page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    return {
      tag: el.tagName,
      areaId: el.getAttribute('data-area-id'),
      id: el.id || '',
      cls: typeof el.className === 'string' ? el.className : '',
    };
  });
  const node = (id) => page.locator('.atl-overview .area-card[data-area-id="' + id + '"]');
  const edgeSnapshot = () => page.evaluate(() => Array.from(document.querySelectorAll('.atl-edges .atl-edge')).map((el) => ({
    id: el.getAttribute('data-edge'),
    d: el.getAttribute('d'),
    cls: el.getAttribute('class'),
    marker: el.getAttribute('marker-end'),
  })));
  const ensureSidebarOpen = async () => {
    if (!(await page.locator('.sidebar').isVisible().catch(() => false))) {
      await page.locator('.topbar .sidebar-toggle').click();
      await waitFor(async () => (await page.locator('.sidebar').isVisible().catch(() => false)), 'sidebar open', 4000);
    }
  };
  const ensureSidebarClosed = async () => {
    if (await page.locator('.sidebar').isVisible().catch(() => false)) {
      const toggle = page.locator('.topbar .sidebar-toggle');
      if (await toggle.isVisible().catch(() => false)) await toggle.click();
      await waitFor(async () => !(await page.locator('.sidebar').isVisible().catch(() => false)), 'sidebar closed', 4000);
    }
  };
  const ensureDockOpen = async () => {
    if (!(await page.locator('#agent-dock').isVisible().catch(() => false))) {
      await page.locator('.topbar .dock-toggle').click();
      await waitFor(async () => (await page.locator('#agent-dock').isVisible().catch(() => false)), 'agent dock open', 6000);
    }
  };
  const ensureDockClosed = async () => {
    if (await page.locator('#agent-dock').isVisible().catch(() => false)) {
      const close = page.locator('.right-dock .ag-close');
      if (await close.count()) await close.first().click();
      await waitFor(async () => !(await page.locator('#agent-dock').isVisible().catch(() => false)), 'agent dock closed', 4000);
    }
  };
  const blankCanvasClick = async () => {
    const canvas = page.locator('.atl-canvas-scroll');
    const box = await canvas.boundingBox();
    // The grid sits centred in the scroller; the scrollbar-free top-left padding is blank canvas.
    await canvas.click({ position: { x: 6, y: 6 } });
    return box;
  };
  const scrollAreaTop = async () => {
    await page.locator('.atl-area-page').evaluate((el) => { el.scrollTop = 0; });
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
    await page.addInitScript(() => {
      try { window.localStorage.setItem('lantern-agent-provider-choice-v1', 'opencode'); } catch (error) { /* ignore */ }
    });
    page.on('console', (message) => {
      const type = message.type();
      if (type !== 'error' && type !== 'warning') return;
      consoleErrors.push({ type, text: message.text(), url: message.location().url || '' });
    });
    page.on('pageerror', (error) => pageErrors.push({ message: error.message, stack: error.stack || '' }));

    let graphStamp = '';
    let apiChapter = '';

    await step('open repo without a reading: derived map, honest notes, graph stamp captured; seed fresh reading', async () => {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await openRepoFromWelcome();
      await page.waitForSelector('.atl-overview .area-card', { timeout: 25000 });
      await waitFor(async () => (await text('.atl-sys-head-meta .atl-prov')).includes('derived areas'), 'derived provenance chip', 5000);
      assertIncludes(await text('#system-map-heading'), 'at a glance', 'derived heading');
      assertIncludes(await text('.atl-sys-lede'), 'derived path groups', 'derived lede');
      assertEq(await count('.atl-overview .area-card'), 4, 'derived fallback groups the code files into four areas');
      const derivedNodes = await page.locator('.atl-overview .area-card').allInnerTexts();
      const derivedText = derivedNodes.join(' | ');
      for (const name of ['API app', 'Web app', 'Binder', 'Operators']) {
        assertIncludes(derivedText, name, 'derived node ' + name);
      }
      assertEq(await count('.atl-inspector'), 0, 'empty selection on derived open');
      graphStamp = (await page.locator('.atl-graph-stamp span').first().innerText()).trim();
      assert(/^[0-9a-f]{8,}$/.test(graphStamp), 'graph stamp readable: ' + graphStamp);
      assertIncludes(await text('.atl-status-mid'), 'mapped files sit in areas', 'derived coverage footer');
      // Derived inspector: no invented prose, real stats only.
      const firstDerived = page.locator('.atl-overview .area-card').first();
      await firstDerived.click();
      await page.waitForSelector('.atl-inspector', { timeout: 4000 });
      assertIncludes(await text('.atl-inspector .atl-prov'), 'derived areas', 'inspector derived provenance');
      assertIncludes(await text('.atl-inspector .atl-prov-note'), 'Derived area', 'inspector derived note');
      assertEq(await count('.atl-inspector .atl-insp-prose'), 0, 'no invented prose in derived inspector');
      assertEq(await count('.atl-inspector .atl-insp-know'), 0, 'no invented Good to know in derived inspector');
      const derivedStats = (await text('.atl-insp-stats')).replace(/\s+/g, ' ');
      assert(/\d+\s+files/.test(derivedStats) && /\d+\s+nodes/.test(derivedStats), 'derived inspector keeps real stats: ' + derivedStats);
      // Derived dossier: code-map facts only, derived chapter.
      await page.locator('.atl-insp-actions .btn.primary', { hasText: 'Open area' }).click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      assertIncludes(await text('.atl-area-meta .atl-prov'), 'derived area', 'dossier derived provenance');
      assertIncludes(await text('.atl-area-head .atl-prov-note'), 'Derived area', 'dossier derived note');
      assertEq(await count('.atl-area-brief'), 0, 'no brief in derived dossier');
      assertEq(await count('.atl-area-know'), 0, 'no Good to know in derived dossier');
      assertIncludes(await text('.atl-area-article .area-chapter-card .eyebrow'), 'derived', 'derived chapter marker');
      assertIncludes(await text('.atl-area-article .area-chapter-foot'), 'derived from code-map facts', 'derived chapter foot');
      // Seed the fresh reading for the captured graph stamp and reopen.
      writeFreshReading(graphStamp);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await openRepoFromWelcome();
      await page.waitForSelector('.atl-overview .area-card', { timeout: 25000 });
    });

    await step('fresh map-first Overview: real header, provenance, change strip, nodes/links/legend/coverage', async () => {
      await page.waitForSelector('.atl-overview .area-card', { timeout: 25000 });
      await waitFor(async () => (await count('.atl-edges .atl-edge')) === 5, 'five routed edges', 6000);
      await waitFor(async () => (await text('.atl-sys-head-meta .atl-prov')).includes('agent reading'), 'fresh agent reading provenance', 5000);
      assertEq(await count('.panel.system-map-panel'), 0, 'old boxed system map panel removed');
      assertEq(await count('.change-callout'), 0, 'large change callout removed');
      const head = await text('.atl-sys-head');
      assertIncludes(head, 'Territory · Whole system', 'territory eyebrow');
      assertEq((await text('#system-map-heading')).trim(), 'Map smoke repo, at a glance', 'reading title as heading');
      assertIncludes(await text('.atl-sys-lede'), 'small web client', 'reading summary as lede');
      assertIncludes(await text('.atl-sys-head-meta .atl-prov'), 'agent reading', 'provenance chip');
      assert((await page.locator('.atl-sys-head-meta .atl-prov').getAttribute('class') || '').includes('narrated'), 'narrated provenance class');
      graphStamp = (await page.locator('.atl-stamp-chip, .atl-graph-stamp span').first().innerText()).trim();
      assert(/^[0-9a-f]{8,}$/.test(graphStamp), 'graph stamp readable: ' + graphStamp);
      const stampStyle = await page.locator('.atl-graph-stamp').evaluate((el) => {
        const cs = getComputedStyle(el);
        return { bg: cs.backgroundColor, border: cs.borderTopWidth };
      });
      assert(stampStyle.bg === 'rgba(0, 0, 0, 0)' || stampStyle.bg === 'transparent', 'graph stamp is quiet (no chip background): ' + stampStyle.bg);
      assertEq(stampStyle.border, '0px', 'graph stamp has no border');

      // Compact change strip from the real working tree.
      const strip = await text('.atl-change-strip');
      assertIncludes(strip, 'Change entry · Working tree', 'change strip label');
      assert(/\d+ changed files? across \d+ derived units?/.test(strip), 'change strip real file/unit counts: ' + strip);
      assert(/\+\d+ −\d+/.test(strip), 'change strip diff stats: ' + strip);
      assertIncludes(strip, 'Open change entry', 'change strip action');
      assert((await page.locator('.atl-change-strip').boundingBox()).height < 60, 'change strip is a compact single row');

      // Stage geometry: the map takes the remaining height, no page overflow.
      const layout = await page.evaluate(() => {
        const stage = document.querySelector('main.stage').getBoundingClientRect();
        const overview = document.querySelector('.atl-overview').getBoundingClientRect();
        const mapLayout = document.querySelector('.atl-map-layout').getBoundingClientRect();
        const status = document.querySelector('.atl-map-status').getBoundingClientRect();
        return { stageH: stage.height, overviewH: overview.height, mapH: mapLayout.height, statusH: status.height, doc: document.documentElement.scrollWidth, win: window.innerWidth };
      });
      assert(Math.abs(layout.stageH - layout.overviewH) <= 2, 'overview fills the stage: ' + JSON.stringify(layout));
      assert(layout.mapH > 300, 'map canvas takes the remaining height: ' + layout.mapH);
      assert(layout.statusH >= 30, 'footer status bar visible');
      assert(layout.doc <= layout.win + 1, 'no page horizontal overflow at 1440');

      // 6 areas across 3 role lanes, real node content, empty selection on open.
      assertEq(await count('.atl-overview .area-card'), 6, 'six area nodes');
      assertEq(await count('.atl-role-lane'), 3, 'three role lanes');
      const lanes = await page.locator('.atl-role-head').allInnerTexts();
      const laneText = lanes.join(' | ');
      assertIncludes(laneText, 'Experience', 'role lane Experience');
      assertIncludes(laneText, 'Journey API', 'role lane Journey API');
      assertIncludes(laneText, 'Engine & data', 'role lane Engine & data');
      assertEq(await count('.atl-overview .area-card[aria-pressed="true"]'), 0, 'empty selection on open');
      assertEq(await count('.atl-inspector'), 0, 'no inspector on open');
      const apiNode = node('journey-api');
      const apiText = await apiNode.innerText();
      assertIncludes(apiText, 'Journey API', 'API node name');
      assertIncludes(apiText, 'HTTP edge for a single studio story.', 'API node summary');
      assertIncludes(apiText, 'apps/api', 'API node path hint');
      assertIncludes(apiText, '1 files', 'API node file count text');
      assertIncludes(apiText, 'links out', 'API node links out');
      assertIncludes(apiText, 'Chapter', 'API node real chapter state');
      const chapterMatch = apiText.match(/Chapter\s+(\d+)/);
      assert(chapterMatch, 'API node chapter number readable: ' + apiText);
      apiChapter = chapterMatch[1];
      assert((await apiNode.getAttribute('aria-label') || '').includes('Journey API'), 'node aria-label includes name');
      assert((await apiNode.getAttribute('aria-label') || '').includes('files'), 'node aria-label includes files');
      assertEq(await apiNode.evaluate((el) => el.tagName), 'BUTTON', 'area node is a real button');

      // Edge semantics: 4 graph-verified solid, 1 agent-proposed dashed amber.
      const edges = await edgeSnapshot();
      assertEq(edges.length, 5, 'five routed edges');
      const hasClass = (edge, name) => edge.cls.split(/\s+/).includes(name);
      const verified = edges.filter((edge) => hasClass(edge, 'verified'));
      const unverified = edges.filter((edge) => hasClass(edge, 'unverified'));
      assertEq(verified.length, 4, 'four graph-verified links');
      assertEq(unverified.length, 1, 'one agent-proposed link');
      assertEq(unverified[0].id, 'journey-client->journey-api', 'unverified link id');
      assert(unverified[0].d.length > 0 && verified.every((edge) => edge.d.length > 0), 'every edge has a routed path');
      assert(unverified[0].marker.includes('atl-arrow-amber'), 'unverified edge uses amber arrow: ' + unverified[0].marker);
      assert(verified.every((edge) => edge.marker.includes('atl-arrow-muted')), 'verified edges use muted arrow at rest');
      const dash = await page.locator('.atl-edge.unverified').evaluate((el) => getComputedStyle(el).strokeDasharray);
      assert(dash && dash !== 'none', 'unverified edge is dashed: ' + dash);
      const verifiedStroke = await page.locator('.atl-edge.verified').first().evaluate((el) => getComputedStyle(el).strokeDasharray);
      assert(verifiedStroke === 'none', 'verified edge is solid: ' + verifiedStroke);
      assertEq(await page.locator('.atl-edges').getAttribute('aria-hidden'), 'true', 'edges svg is aria-hidden');
      assertEq(await page.locator('.atl-edges').evaluate((el) => getComputedStyle(el).pointerEvents), 'none', 'edges svg ignores pointer events');

      // Legend + real coverage footer.
      const legend = await text('.atl-legend');
      assertIncludes(legend, 'Graph-verified', 'legend verified label');
      assertIncludes(legend, 'Agent-proposed · unverified', 'legend unverified label');
      assertEq(await count('.atl-legend-line'), 2, 'two legend line samples');
      assertEq(await count('.atl-legend-line.dash'), 1, 'dashed legend sample');
      const status = await text('.atl-status-mid');
      const coverage = status.match(/(\d+) of (\d+) mapped files sit in areas/);
      assert(coverage, 'coverage sentence present: ' + status);
      assertEq(coverage[1], coverage[2], 'all mapped code files sit in reading areas: ' + status);
      assertIncludes(status, 'every mapped file is assigned', 'unassigned files honest state');
      assertIncludes(status, 'Open Files', 'Open Files action');
    });

    await step('hover and focus highlight the focused subgraph and dim unrelated nodes/edges', async () => {
      const apiNode = node('journey-api');
      await apiNode.hover();
      await waitFor(async () => (await count('.atl-edges .atl-edge.active')) === 3, 'three active incident edges on hover', 3000);
      const nodeClasses = await page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('.atl-overview .area-card')).map((el) => [el.getAttribute('data-area-id'), el.className])));
      assert(!nodeClasses['journey-api'].includes('dim'), 'focused node not dimmed');
      assert(nodeClasses['journey-client'].includes('related'), 'incoming neighbour related');
      assert(nodeClasses['journey-store'].includes('related'), 'outgoing neighbour related');
      assert(nodeClasses['binder'].includes('related'), 'second outgoing neighbour related');
      assert(nodeClasses['screens'].includes('dim'), 'unrelated screens dimmed');
      assert(nodeClasses['operators'].includes('dim'), 'unrelated operators dimmed');
      const edges = await edgeSnapshot();
      const byId = Object.fromEntries(edges.map((edge) => [edge.id, edge]));
      assert(byId['journey-client->journey-api'].cls.includes('active'), 'incoming unverified edge active');
      assert(byId['journey-api->journey-store'].cls.includes('active'), 'store edge active');
      assert(byId['journey-api->binder'].cls.includes('active'), 'binder edge active');
      assert(byId['screens->journey-client'].cls.includes('dim'), 'unrelated screen edge dimmed');
      assert(byId['binder->operators'].cls.includes('dim'), 'unrelated operators edge dimmed');
      assert(byId['journey-api->binder'].marker.includes('atl-arrow-active'), 'active verified edge gets active arrow');
      assert(byId['journey-client->journey-api'].marker.includes('atl-arrow-amber'), 'active unverified edge keeps amber arrow');
      assert(byId['screens->journey-client'].marker.includes('atl-arrow-muted'), 'dimmed verified edge muted arrow');
      // Moving off clears hover highlight (selection is still empty).
      await page.locator('.atl-sys-head h1').hover();
      await waitFor(async () => (await count('.atl-edges .atl-edge.active')) === 0 && (await count('.atl-overview .area-card.dim')) === 0, 'highlight cleared after hover', 3000);
      // Keyboard focus highlights too.
      await apiNode.focus();
      await waitFor(async () => (await count('.atl-edges .atl-edge.active')) === 3, 'three active incident edges on focus', 3000);
      assert((await node('operators').getAttribute('class') || '').includes('dim'), 'focus dims unrelated node');
      await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
      await waitFor(async () => (await count('.atl-overview .area-card.related')) === 0 && (await count('.atl-overview .area-card.dim')) === 0, 'focus highlight cleared', 3000);
    });

    await step('click selects an area: inspector reads real data, stays unfocused, neighbour switch + Ask area attach', async () => {
      const apiNode = node('journey-api');
      await apiNode.click();
      await page.waitForSelector('.atl-inspector', { timeout: 4000 });
      assertEq(await apiNode.getAttribute('aria-pressed'), 'true', 'clicked node pressed');
      assert((await apiNode.getAttribute('class') || '').includes('sel'), 'clicked node selected class');
      assertEq(await count('.atl-overview .area-card[aria-pressed="true"]'), 1, 'exactly one selected node');
      const active = await activeInfo();
      assert(active && active.areaId === 'journey-api', 'inspector does not steal focus from the clicked node: ' + JSON.stringify(active));
      // Selection keeps the subgraph lit while the pointer stays away.
      await page.locator('.atl-insp-title-row h2').hover();
      await waitFor(async () => (await count('.atl-edges .atl-edge.active')) === 3, 'selected subgraph stays highlighted', 3000);

      const insp = await text('.atl-inspector');
      assertIncludes(insp, 'Selected area', 'inspector eyebrow');
      assertEq((await text('.atl-insp-title-row h2')).trim(), 'Journey API', 'inspector title');
      assertIncludes(await text('.atl-insp-meta'), 'agent reading', 'inspector provenance chip');
      assertIncludes(await text('.atl-insp-meta'), 'Journey API', 'inspector role');
      assertEq((await page.locator('.atl-insp-meta .atl-lang-chip').first().innerText()).trim(), 'PY', 'language chip');
      assert((await page.locator('.atl-insp-meta .atl-lang-chip').first().getAttribute('title') || '').includes('Python'), 'language chip title');
      assertIncludes(await text('.atl-insp-prose'), 'HTTP edge for a single studio story.', 'inspector brief');
      assertIncludes(await text('.atl-insp-know'), 'Good to know', 'inspector Good to know label');
      assertIncludes(await text('.atl-insp-know'), 'One router, one story at a time', 'inspector Good to know text');
      const stats = (await text('.atl-insp-stats')).replace(/\s+/g, ' ');
      assert(/1\s+files/.test(stats), 'inspector files stat: ' + stats);
      assert(/\d+\s+nodes/.test(stats), 'inspector nodes stat: ' + stats);
      assert(/2\s+out/.test(stats), 'inspector out stat: ' + stats);
      assert(/1\s+in/.test(stats), 'inspector in stat: ' + stats);
      const rows = page.locator('.atl-insp-links .atl-link-row');
      assertEq(await rows.count(), 3, 'three incident link rows');
      const rowTexts = await rows.allInnerTexts();
      const clientRow = rowTexts.find((row) => row.includes('Journey client'));
      const storeRow = rowTexts.find((row) => row.includes('Journey store'));
      const binderRow = rowTexts.find((row) => row.includes('Binder'));
      assert(clientRow && storeRow && binderRow, 'incident rows name the three neighbours: ' + JSON.stringify(rowTexts));
      assertIncludes(clientRow, 'Typed calls into /api/v1', 'agent link summary');
      assertIncludes(clientRow, 'unverified', 'incoming agent link badge');
      assertIncludes(storeRow, 'Saves a validated story', 'verified store link summary');
      assertIncludes(storeRow, 'graph', 'store link graph badge');
      assertIncludes(binderRow, 'Hands a story composition to Binder', 'verified binder link summary');
      assertEq(await count('.atl-insp-links .atl-link-verify.unverified'), 1, 'one unverified badge');
      assertEq(await count('.atl-insp-links .atl-link-verify.ok'), 2, 'two graph badges');

      // Neighbour selection from the inspector row.
      await rows.filter({ hasText: 'Journey store' }).click();
      await waitFor(async () => (await text('.atl-insp-title-row h2')).trim() === 'Journey store', 'neighbour selected in inspector', 3000);
      assertEq(await node('journey-store').getAttribute('aria-pressed'), 'true', 'neighbour node selected');
      assertEq(await node('journey-api').getAttribute('aria-pressed'), 'false', 'previous node deselected');
      assertEq(await count('.atl-overview .area-card[aria-pressed="true"]'), 1, 'one selected node after neighbour switch');
      assertIncludes(await text('.atl-inspector'), 'Where a story is checked and saved.', 'neighbour brief');
      await page.locator('.atl-insp-links .atl-link-row').filter({ hasText: 'Journey API' }).click();
      await waitFor(async () => (await text('.atl-insp-title-row h2')).trim() === 'Journey API', 'back to Journey API', 3000);

      // Ask about this area opens the dock with the area attached and focuses the composer.
      await page.locator('.atl-insp-actions .quiet-link', { hasText: 'Ask about this area' }).click();
      await waitFor(async () => (await page.locator('#agent-dock').isVisible().catch(() => false)), 'agent dock opened', 6000);
      await waitFor(async () => (await page.locator('.agent-attached-chip').innerText()).includes('Journey API'), 'area attached to dock', 6000);
      await waitFor(async () => {
        const current = await activeInfo();
        return Boolean(current && current.cls.includes('agent-input'));
      }, 'composer focused after Ask about this area', 6000);
      await ensureDockClosed();
      await waitFor(async () => (await text('.atl-insp-title-row h2')).trim() === 'Journey API', 'inspector selection survives dock close', 3000);
      assertEq(await count('.atl-edges .atl-edge'), 5, 'edges still rendered after dock close');
    });

    await step('keyboard: arrow focus moves, Enter selects, Esc/clear returns focus, toggle and blank click clear', async () => {
      // Clear button returns focus to the selected node.
      await page.locator('.atl-insp-head .atl-icon-btn').click();
      await waitFor(async () => (await count('.atl-inspector')) === 0, 'inspector closed by clear button', 3000);
      await waitFor(async () => { const info = await activeInfo(); return Boolean(info && info.areaId === 'journey-api'); }, 'focus returned to selected node after clear', 3000);

      await node('screens').focus();
      const pressAndActive = async (key, expectedId) => {
        await page.keyboard.press(key);
        await waitFor(async () => { const info = await activeInfo(); return Boolean(info && info.areaId === expectedId); }, 'focus moves on ' + key + ' to ' + expectedId, 2000);
      };
      await pressAndActive('ArrowDown', 'journey-client');
      await pressAndActive('ArrowRight', 'journey-store');
      await pressAndActive('ArrowUp', 'journey-api');
      await pressAndActive('ArrowLeft', 'screens');
      // Enter selects natively and keeps focus on the node.
      await page.keyboard.press('Enter');
      await page.waitForSelector('.atl-inspector', { timeout: 3000 });
      assertEq(await node('screens').getAttribute('aria-pressed'), 'true', 'Enter selects focused node');
      assertEq((await text('.atl-insp-title-row h2')).trim(), 'Screens', 'Enter opened Screens inspector');
      assert((await activeInfo()).areaId === 'screens', 'focus stays on node after Enter');
      // Esc clears selection and returns focus to the selected node.
      await page.keyboard.press('Escape');
      await waitFor(async () => (await count('.atl-inspector')) === 0, 'Esc clears selection', 3000);
      assertEq(await count('.atl-overview .area-card[aria-pressed="true"]'), 0, 'no selected node after Esc');
      assert((await activeInfo()).areaId === 'screens', 'Esc returns focus to the selected node');

      // Clicking the selected node toggles it off.
      await node('screens').click();
      await page.waitForSelector('.atl-inspector', { timeout: 3000 });
      assertEq(await node('screens').getAttribute('aria-pressed'), 'true', 'node selected');
      await node('screens').click();
      await waitFor(async () => (await count('.atl-inspector')) === 0, 'second click toggles selection off', 3000);
      assertEq(await count('.atl-overview .area-card[aria-pressed="true"]'), 0, 'no selected node after toggle off');

      // Clicking blank canvas clears the selection.
      await node('journey-api').click();
      await page.waitForSelector('.atl-inspector', { timeout: 3000 });
      await blankCanvasClick();
      await waitFor(async () => (await count('.atl-inspector')) === 0, 'blank canvas click clears selection', 3000);
      assertEq(await count('.atl-overview .area-card[aria-pressed="true"]'), 0, 'no selected node after blank click');
    });

    await step('sidebar and dock toggles resize the stage: both orthogonal edge sets redraw and inspector moves to overlay', async () => {
      const before = await page.evaluate(() => {
        const grid = document.querySelector('.atl-map-grid').getBoundingClientRect();
        const stage = document.querySelector('main.stage').getBoundingClientRect();
        return { gridW: grid.width, gridH: grid.height, stageW: stage.width };
      });
      const edgesBefore = (await edgeSnapshot()).map((edge) => edge.d + '|' + edge.marker).join(';');
      await ensureSidebarOpen();
      await sleep(350);
      await waitFor(async () => {
        const current = await page.evaluate(() => document.querySelector('.atl-map-grid').getBoundingClientRect().width);
        return current < before.gridW - 5;
      }, 'grid shrinks with sidebar open', 3000);
      const after = await page.evaluate(() => {
        const grid = document.querySelector('.atl-map-grid').getBoundingClientRect();
        const stage = document.querySelector('main.stage').getBoundingClientRect();
        return { gridW: grid.width, gridH: grid.height, stageW: stage.width };
      });
      assert(after.stageW < before.stageW - 100, 'stage narrows with sidebar open: ' + JSON.stringify({ before, after }));
      await waitFor(async () => {
        const edges = await edgeSnapshot();
        return edges.length === 5 && edges.every((edge) => edge.d && edge.d.length > 0) && edges.map((edge) => edge.d + '|' + edge.marker).join(';') !== edgesBefore;
      }, 'edges re-routed after sidebar resize', 4000);
      assertEq(await count('.atl-edges .atl-edge'), 5, 'edges survive sidebar toggle');
      // Sidebar stays optional and does not open from selecting an area.
      assert(await page.locator('.sidebar .atl-compass').isVisible().catch(() => false), 'compass visible when sidebar open');
      await ensureSidebarClosed();
      await sleep(300);
      await ensureDockOpen();
      await waitFor(async () => {
        const current = await page.evaluate(() => document.querySelector('.atl-map-grid').getBoundingClientRect().width);
        return current < before.gridW - 5;
      }, 'grid shrinks with dock open', 3000);
      // With both narrow panels the stage falls under the container threshold; selecting an area shows the inspector as an overlay.
      await node('journey-api').click();
      await page.waitForSelector('.atl-inspector', { timeout: 3000 });
      const inspector = await page.evaluate(() => {
        const el = document.querySelector('.atl-inspector');
        const map = document.querySelector('.atl-map-layout').getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        return { position: getComputedStyle(el).position, right: rect.right, left: rect.left, top: rect.top, bottom: rect.bottom, mapRight: map.right, mapLeft: map.left, mapTop: map.top, mapBottom: map.bottom };
      });
      assertEq(inspector.position, 'absolute', 'inspector overlays the map at narrow stage width');
      assert(inspector.right <= inspector.mapRight + 1 && inspector.left >= inspector.mapLeft - 1, 'inspector stays inside the map layout: ' + JSON.stringify(inspector));
      assert(inspector.top >= inspector.mapTop - 1 && inspector.bottom <= inspector.mapBottom + 1, 'inspector stays vertically inside the map layout');
      assert(await page.locator('.atl-insp-head .atl-icon-btn').isVisible(), 'overlay inspector keeps a visible close button');
      await ensureDockClosed();
      await ensureSidebarClosed();
      // Closing the dock + sidebar restores the wide layout; selection stays and overlay class drops.
      await waitFor(async () => {
        const position = await page.locator('.atl-inspector').evaluate((el) => getComputedStyle(el).position);
        return position === 'static';
      }, 'inspector returns to the docked column at wide width', 5000);
      await waitFor(async () => {
        const edges = await edgeSnapshot();
        return edges.length === 5 && edges.every((edge) => edge.d && edge.d.length > 0);
      }, 'edges re-routed after panels close', 4000);
      // Clear selection for the next step.
      await page.locator('.atl-insp-head .atl-icon-btn').click();
      await waitFor(async () => (await count('.atl-inspector')) === 0, 'selection cleared', 3000);
    });

    await step('Open area dossier: header, provenance, How it connects chips, chapter order, rail; View on map returns with focus', async () => {
      await node('journey-api').click();
      await page.waitForSelector('.atl-inspector', { timeout: 3000 });
      await page.locator('.atl-insp-actions .btn.primary', { hasText: 'Open area' }).click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      assertEq(await page.locator('.atl-area-page').count(), 1, 'area dossier root');
      assertEq((await text('#area-detail-title')).trim(), 'Journey API', 'dossier title');
      assertIncludes(await text('.atl-area-head .eyebrow'), 'Area · Journey API', 'area eyebrow');
      await waitFor(async () => { const info = await activeInfo(); return Boolean(info && info.id === 'area-detail-title'); }, 'area title focused on navigation', 3000);
      assertIncludes(await text('.atl-area-meta .atl-prov'), 'agent reading', 'dossier provenance chip');
      assertEq((await page.locator('.atl-area-meta .atl-lang-chip').first().innerText()).trim(), 'PY', 'dossier language chip');
      assertIncludes(await text('.atl-area-brief'), 'HTTP edge for a single studio story.', 'dossier brief');
      assertIncludes(await text('.atl-area-know'), 'Good to know', 'dossier Good to know label');
      assertIncludes(await text('.atl-area-know'), 'One router, one story at a time', 'dossier Good to know text');
      const breadcrumb = (await text('.breadcrumb')).replace(/\s+/g, ' ').trim();
      assertIncludes(breadcrumb, 'Journey API', 'breadcrumb area name');
      const topActions = await text('.atl-area-top-actions');
      assertIncludes(topActions, 'Ask about this area', 'top Ask action');
      assertIncludes(topActions, 'View on map', 'top View on map action');
      assertIncludes(await text('.atl-area-top .back-quiet'), 'System map', 'top back link');

      // How it connects: real prose + clickable neighbour chips from real links.
      assertIncludes(await text('.atl-area-connect-line'), 'It connects Journey client with Journey store and Binder.', 'connects sentence from real links');
      const chips = page.locator('.atl-neighbor-chip');
      assertEq(await chips.count(), 3, 'three neighbour chips');
      const chipTexts = await chips.allInnerTexts();
      const clientChip = chipTexts.find((chip) => chip.includes('Journey client'));
      assert(clientChip && clientChip.includes('agent · unverified'), 'unverified neighbour chip: ' + JSON.stringify(chipTexts));
      assert(chipTexts.some((chip) => chip.includes('Journey store')), 'store neighbour chip');
      assert(chipTexts.some((chip) => chip.includes('Binder')), 'binder neighbour chip');

      // Editorial order: header → How it connects → Chapter → Flows → Files.
      const order = await page.evaluate(() => Array.from(document.querySelectorAll('.atl-area-article > .atl-area-head, .atl-area-article > section')).map((el) => el.id));
      assertEq(order[0], 'sec-head', 'header first');
      assertEq(order[1], 'sec-connect', 'How it connects before chapter');
      assertEq(order[2], 'sec-chapter', 'chapter before flows/files');
      const flowsIndex = order.indexOf('sec-flows');
      const filesIndex = order.indexOf('sec-files');
      assert(flowsIndex === -1 || (flowsIndex > 2 && (filesIndex === -1 || filesIndex > flowsIndex)), 'flows/files come after chapter: ' + JSON.stringify(order));

      // Real chapter block and its labels/actions/steps.
      const chapterCard = page.locator('.atl-area-article .area-chapter-card');
      assertIncludes(await chapterCard.locator('.eyebrow').innerText(), 'Chapter ' + apiChapter, 'chapter eyebrow number');
      assertIncludes(await chapterCard.locator('.eyebrow').innerText(), 'Not started', 'chapter status');
      assertIncludes(await text('.area-chapter-title'), 'Start with the chapter', 'chapter title');
      assertIncludes(await text('.area-chapter-objective'), 'Read how the API validates a story', 'chapter objective');
      assertIncludes(await text('.area-chapter-actions'), 'Open chapter ' + apiChapter, 'Open chapter CTA');
      assertIncludes(await text('.area-chapter-actions'), 'Start tour', 'Start tour CTA');
      assertEq(await count('.atl-area-article .area-step-row'), 3, 'three real chapter steps');
      assertIncludes(await text('.atl-area-article .area-step-row'), 'The route entry point', 'first real step title');
      assertIncludes(await text('.atl-area-article .area-chapter-foot'), '3 steps · read at your pace', 'chapter foot');

      // Entry points and files last (and no invented stats/coverage).
      assertIncludes(await text('#sec-files'), 'Entry points and files', 'files section title');
      const fileRow = page.locator('#sec-files .atl-dest-row').filter({ hasText: 'routes.py' });
      assertEq(await fileRow.count(), 1, 'routes.py file row');
      assertIncludes(await fileRow.innerText(), 'entry', 'entry tag on routes.py');
      assertIncludes(await fileRow.innerText(), 'apps/api/routes.py', 'file row real path');
      assert(!(await text('.atl-area-article')).includes('%'), 'no invented percentages in the dossier');

      // Sticky rail (wide stage) with real targets + View on map.
      const rail = page.locator('.atl-area-rail');
      assert(await rail.isVisible(), 'rail visible on wide stage');
      const railText = await rail.innerText();
      for (const label of ['On this page', 'Overview', 'How it connects', 'Chapter ' + apiChapter, 'Flows', 'Files', 'View on map']) {
        assertIncludes(railText, label, 'rail target ' + label);
      }
      await rail.locator('.atl-rail-link', { hasText: 'Files' }).click();
      await waitFor(async () => (await page.locator('.atl-area-page').evaluate((el) => el.scrollTop)) > 40, 'rail link scrolls the dossier', 3000);
      await scrollAreaTop();

      // Neighbour chip opens the neighbour's dossier (real link navigation).
      await page.locator('.atl-neighbor-chip').filter({ hasText: 'Binder' }).click();
      await waitFor(async () => (await text('#area-detail-title')).trim() === 'Binder', 'neighbour dossier opens', 4000);
      assertIncludes(await text('.atl-area-brief'), 'Turns story values into a filled composition.', 'neighbour brief');
      assertEq(await count('.atl-neighbor-chip'), 2, 'Binder has two neighbour chips');
      assertIncludes(await text('.atl-area-connect-line'), 'Journey API', 'Binder connects to Journey API');
      await scrollAreaTop();

      // View on map from the rail returns to Overview with this area selected and focused.
      await page.locator('.atl-area-rail .btn', { hasText: 'View on map' }).click();
      await page.waitForSelector('.atl-overview', { timeout: 6000 });
      await waitFor(async () => (await node('binder').getAttribute('aria-pressed')) === 'true', 'Binder selected on return to map', 4000);
      await waitFor(async () => { const info = await activeInfo(); return Boolean(info && info.areaId === 'binder'); }, 'focus on Binder node after View on map', 4000);
      assertEq(await count('.atl-inspector'), 1, 'inspector shows selection on return to map');
    });

    await step('area card back link, Open chapter and guided tour work with real navigation and map return focus', async () => {
      // Select Journey API and open the dossier from the inspector.
      await node('journey-api').click();
      await page.waitForSelector('.atl-inspector', { timeout: 3000 });
      await page.locator('.atl-insp-actions .btn.primary', { hasText: 'Open area' }).click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      // Top back link returns to the System map with the area selected and focused.
      await page.locator('.atl-area-top .back-quiet').click();
      await page.waitForSelector('.atl-overview', { timeout: 6000 });
      await waitFor(async () => (await node('journey-api').getAttribute('aria-pressed')) === 'true', 'Journey API selected after back to map', 4000);
      await waitFor(async () => { const info = await activeInfo(); return Boolean(info && info.areaId === 'journey-api'); }, 'focus on Journey API node after back', 4000);

      // Open the dossier again and open the real chapter.
      await page.locator('.atl-insp-actions .btn.primary', { hasText: 'Open area' }).click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      const chapterBtn = page.locator('.area-chapter-actions .btn.primary', { hasText: 'Open chapter ' + apiChapter });
      await chapterBtn.click();
      await page.waitForSelector('#chapterPage', { timeout: 6000 });
      assertIncludes(await text('.breadcrumb'), 'Coverage & syllabus', 'chapter breadcrumb root');
      assertEq((await text('#chapterTitle')).trim(), 'Journey API', 'real chapter title from the area card');
      assertIncludes(await text('.ch-head .eyebrow'), 'Chapter ' + apiChapter + ' of', 'real chapter number');
      assertEq(await count('.cstep-row'), 3, 'three chapter steps');
      assertEq(await page.locator('.rail button[data-rail="coverage"]').getAttribute('aria-current'), 'page', 'coverage rail active on chapter');
      // Chapter → map bridge selects the area and focuses its node.
      await page.locator('.ch-top-actions .quiet-link', { hasText: 'Journey API on the map' }).click();
      await page.waitForSelector('.atl-overview', { timeout: 6000 });
      await waitFor(async () => (await node('journey-api').getAttribute('aria-pressed')) === 'true', 'chapter map bridge selects the area', 4000);
      await waitFor(async () => { const info = await activeInfo(); return Boolean(info && info.areaId === 'journey-api'); }, 'chapter map bridge focuses the node', 4000);

      // Open the dossier and start the real guided tour at the first unseen step.
      await page.locator('.atl-insp-actions .btn.primary', { hasText: 'Open area' }).click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      await page.locator('.area-chapter-actions .btn', { hasText: 'Start tour' }).click();
      await page.waitForSelector('.tour-room', { timeout: 6000 });
      assertIncludes(await text('.tg-chapter'), 'Journey API', 'tour chapter title');
      assertIncludes(await text('.tg-step-count'), 'Step 1 of 3', 'tour starts at first unseen step');
      await page.locator('.tg-exit').click();
      await page.waitForSelector('#chapterPage', { timeout: 6000 });
      assertEq((await text('#chapterTitle')).trim(), 'Journey API', 'tour exit returns to chapter');
      // Back to the map via the breadcrumb rail, keeping the selection.
      await clickRail('system');
      await page.waitForSelector('.atl-overview', { timeout: 6000 });
      assertEq(await count('.atl-inspector'), 1, 'selection persists returning from chapter to map');
    });

    await step('dossier rows use real handlers: a flow opens Flow and an entry file opens Files', async () => {
      await page.waitForSelector('.atl-overview', { timeout: 4000 });
      if ((await page.locator('.atl-inspector').count()) === 0) {
        await node('journey-api').click();
        await page.waitForSelector('.atl-inspector', { timeout: 3000 });
      }
      await page.locator('.atl-insp-actions .btn.primary', { hasText: 'Open area' }).click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      const flowRows = page.locator('#sec-flows .atl-dest-row');
      const flowCount = await flowRows.count();
      assert(flowCount > 0, 'real flow proposals listed for Journey API');
      const flowTitle = (await flowRows.first().locator('.atl-dest-title').innerText()).trim();
      assertIncludes(await flowRows.first().innerText(), 'steps', 'flow row shows real step count');
      await flowRows.first().click();
      await page.waitForSelector('main.stage[aria-label="Flow"]', { timeout: 6000 });
      await waitFor(async () => (await text('main.stage')).includes(flowTitle.slice(0, 12)), 'Flow view shows the chosen flow title', 4000);

      await clickRail('system');
      await page.waitForSelector('.atl-overview', { timeout: 6000 });
      await page.waitForSelector('.atl-inspector', { timeout: 4000 });
      await page.locator('.atl-insp-actions .btn.primary', { hasText: 'Open area' }).click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      const fileRows = page.locator('#sec-files .atl-dest-row');
      assert((await fileRows.count()) >= 1, 'entry file rows present in the dossier');
      await fileRows.first().click();
      await waitFor(async () => (await page.locator('.rail button[data-rail="files"]').getAttribute('aria-current')) === 'page', 'file row opens the Files section', 6000);
      await waitFor(async () => (await text('body')).includes('apps/api/routes.py'), 'Files view opens the chosen entry file path', 6000);
      await clickRail('system');
      await page.waitForSelector('.atl-overview', { timeout: 6000 });
    });

    await step('compass sidebar: real steps (area + concept chapter), Open area, dock-open layout', async () => {
      // Clear selection first so the compass shows the system journey.
      if (await page.locator('.atl-insp-head .atl-icon-btn').count()) {
        await page.locator('.atl-insp-head .atl-icon-btn').click();
        await waitFor(async () => (await count('.atl-inspector')) === 0, 'selection cleared before compass', 3000);
      } else {
        await blankCanvasClick();
      }
      await ensureSidebarOpen();
      const compass = page.locator('.sidebar .atl-compass');
      await waitFor(async () => (await compass.isVisible().catch(() => false)), 'compass visible', 3000);
      assertEq((await text('.sidebar .atl-compass-title')).trim(), 'Overview', 'compass overview title');
      assertIncludes(await text('.sidebar .atl-compass-src'), 'from agent reading', 'compass journey source');
      const areaStep = page.locator('.sidebar .atl-compass-step[data-step-kind="area"]').first();
      assertEq(await areaStep.count(), 1, 'one area step from reading orientation');
      assertIncludes(await areaStep.innerText(), 'Start with the API app', 'orientation step title');
      assertIncludes(await areaStep.innerText(), 'Open area', 'area step action label');
      await areaStep.click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      assertEq((await text('#area-detail-title')).trim(), 'Journey API', 'compass area step opens the dossier');
      assertIncludes(await text('.sidebar .atl-compass-sub'), 'open in the stage', 'compass describes area view');
      const conceptStep = page.locator('.sidebar .atl-compass-step[data-step-kind="concept"]').first();
      assertEq(await conceptStep.count(), 1, 'one concept step from the reading startHere');
      assertIncludes(await conceptStep.innerText(), 'Open chapter ' + apiChapter, 'concept step action label');
      await conceptStep.click();
      await page.waitForSelector('#chapterPage', { timeout: 6000 });
      assertEq((await text('#chapterTitle')).trim(), 'Journey API', 'compass concept step opens the real chapter');
      await clickRail('system');
      await page.waitForSelector('.atl-overview', { timeout: 6000 });
      // Selection persists on return; compass now offers Open area on the map.
      await waitFor(async () => (await count('.sidebar .jrn-open-area')) === 1, 'compass shows Open area for selected map area', 3000);
      await page.locator('.sidebar .jrn-open-area').click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      assertEq((await text('#area-detail-title')).trim(), 'Journey API', 'compass Open area opens the dossier');
      await page.locator('.atl-area-top .back-quiet').click();
      await page.waitForSelector('.atl-overview', { timeout: 6000 });
      // Layout with sidebar open + dock open: narrow stage keeps selection stable and inspector visible as overlay.
      await ensureDockOpen();
      await sleep(350);
      assert(await page.locator('.atl-inspector').isVisible(), 'inspector visible with sidebar + dock open');
      const overlay = await page.locator('.atl-inspector').evaluate((el) => getComputedStyle(el).position);
      assertEq(overlay, 'absolute', 'inspector overlays map when sidebar and dock narrow the stage');
      assertEq(await count('.atl-edges .atl-edge'), 5, 'five edges with sidebar + dock open');
      if (KEEP) await shot('sidebar-dock-open');
      const overflow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }));
      assert(overflow.doc <= overflow.win + 1, 'no page overflow with sidebar + dock open: ' + JSON.stringify(overflow));
      await ensureDockClosed();
      await ensureSidebarClosed();
    });

    await step('1024 responsive: overlay inspector, top actions replace the rail, no page overflow', async () => {
      await page.setViewportSize({ width: 1024, height: 768 });
      await ensureSidebarOpen();
      await ensureDockOpen();
      await sleep(400);
      await page.waitForSelector('.atl-overview', { timeout: 4000 });
      // Make sure Journey API is selected.
      if ((await count('.atl-inspector')) === 0) await node('journey-api').click();
      await page.waitForSelector('.atl-inspector', { timeout: 4000 });
      const narrow = await page.evaluate(() => {
        const el = document.querySelector('.atl-inspector');
        const stage = document.querySelector('main.stage').getBoundingClientRect();
        const map = document.querySelector('.atl-map-layout').getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const head = document.querySelector('.atl-sys-head');
        return {
          position: getComputedStyle(el).position,
          left: rect.left,
          right: rect.right,
          stageLeft: stage.left,
          stageRight: stage.right,
          mapLeft: map.left,
          mapRight: map.right,
          headDir: getComputedStyle(head).flexDirection,
          doc: document.documentElement.scrollWidth,
          win: window.innerWidth,
          closeVisible: Boolean(document.querySelector('.atl-insp-head .atl-icon-btn')),
          statusVisible: Boolean(document.querySelector('.atl-map-status') && document.querySelector('.atl-map-status').getBoundingClientRect().height > 0),
          legendVisible: Boolean(document.querySelector('.atl-legend') && document.querySelector('.atl-legend').getBoundingClientRect().width > 0),
        };
      });
      assertEq(narrow.position, 'absolute', 'inspector overlays at 1024 with sidebar + dock');
      assert(narrow.left >= narrow.mapLeft - 1 && narrow.right <= narrow.mapRight + 1, 'inspector fits inside the map layout: ' + JSON.stringify(narrow));
      assert(narrow.closeVisible, 'inspector close button reachable on narrow stage');
      assertEq(narrow.headDir, 'column', 'header stacks at narrow stage');
      assert(narrow.statusVisible && narrow.legendVisible, 'legend/status remain visible at 1024');
      assert(narrow.doc <= narrow.win + 1, 'no page horizontal overflow at 1024: ' + JSON.stringify(narrow));
      if (KEEP) await shot('1024-overview-narrow');

      // Open the dossier at 1024 with both panels open: rail hidden, top actions available, no horizontal overflow.
      await page.locator('.atl-insp-actions .btn.primary', { hasText: 'Open area' }).click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      const area = await page.evaluate(() => {
        const pageEl = document.querySelector('.atl-area-page');
        const rail = document.querySelector('.atl-area-rail');
        const top = document.querySelector('.atl-area-top');
        const article = document.querySelector('.atl-area-article');
        const step = document.querySelector('.area-step-row');
        const actions = document.querySelector('.area-chapter-actions');
        return {
          railDisplay: rail ? getComputedStyle(rail).display : 'missing',
          pageScroll: pageEl.scrollWidth,
          pageClient: pageEl.clientWidth,
          topVisible: Boolean(top && top.getBoundingClientRect().height > 0),
          articleW: article.getBoundingClientRect().width,
          pageW: pageEl.getBoundingClientRect().width,
          stepVisible: Boolean(step && step.getBoundingClientRect().width > 0),
          actionsVisible: Boolean(actions && actions.getBoundingClientRect().width > 0),
          topText: top ? top.innerText : '',
          doc: document.documentElement.scrollWidth,
          win: window.innerWidth,
        };
      });
      assertEq(area.railDisplay, 'none', 'dossier rail hidden under 1000px stage');
      assert(area.pageScroll <= area.pageClient + 1, 'dossier has no horizontal overflow at 1024: ' + JSON.stringify(area));
      assert(area.stepVisible && area.actionsVisible, 'chapter steps and actions remain visible at 1024');
      assertIncludes(area.topText, 'Ask about this area', 'top Ask action available at 1024');
      assertIncludes(area.topText, 'View on map', 'top View on map action available at 1024');
      assert(area.doc <= area.win + 1, 'no page horizontal overflow on dossier: ' + JSON.stringify(area));
      if (KEEP) await shot('1024-dossier-narrow');
      await page.locator('.atl-area-top .quiet-link', { hasText: 'View on map' }).click();
      await page.waitForSelector('.atl-overview', { timeout: 6000 });
      await waitFor(async () => (await node('journey-api').getAttribute('aria-pressed')) === 'true', 'View on map selects the area at 1024', 4000);
      await ensureDockClosed();
      await ensureSidebarClosed();
      await page.setViewportSize({ width: 1440, height: 900 });
      await sleep(400);
    });

    await step('dark / light parity uses tokens only', async () => {
      await page.waitForSelector('.atl-overview', { timeout: 4000 });
      await waitFor(async () => (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'dark theme', 3000);
      const sample = () => page.evaluate(() => {
        const bg = (sel) => {
          const el = document.querySelector(sel);
          return el ? getComputedStyle(el).backgroundColor : '';
        };
        const stroke = (sel) => {
          const el = document.querySelector(sel);
          return el ? getComputedStyle(el).stroke : '';
        };
        const node = document.querySelector('.atl-overview .area-card');
        return {
          overview: bg('.atl-overview'),
          node: bg('.atl-overview .area-card'),
          inspector: bg('.atl-inspector'),
          verifiedEdge: stroke('.atl-edge.verified'),
          unverifiedEdge: stroke('.atl-edge.unverified'),
          nodeText: node ? getComputedStyle(node).color : '',
        };
      });
      const dark = await sample();
      await page.locator('.topbar button[aria-label="Switch to light theme"]').click();
      await waitFor(async () => (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'light theme', 3000);
      // Node surfaces animate their 0.15s color transition; wait for the theme tokens to land.
      await waitFor(async () => (await sample()).node !== dark.node, 'node surface repaint in light theme', 3000);
      const light = await sample();
      assert(dark.node !== light.node, 'node surface changes between dark and light: ' + dark.node + ' vs ' + light.node);
      assert(dark.overview !== light.overview, 'panel surface changes between themes');
      assert(dark.nodeText !== light.nodeText, 'text color changes between themes');
      assert(dark.verifiedEdge !== light.verifiedEdge && dark.unverifiedEdge !== light.unverifiedEdge, 'edge strokes follow theme tokens');
      assert(light.node && light.node !== 'rgba(0, 0, 0, 0)', 'light node has a real surface');
      if (KEEP) await shot('light-theme');
      await page.locator('.topbar button[aria-label="Switch to dark theme"]').click();
      await waitFor(async () => (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'back to dark theme', 3000);
    });

    await step('zero page errors', async () => {
      assertEq(pageErrors.length, 0, 'page errors: ' + JSON.stringify(pageErrors.slice(0, 3)));
    });
  } finally {
    const passed = results.filter((item) => item.ok).length;
    const failed = results.filter((item) => !item.ok);
    console.log('\nSystem map (Atlante) smoke: ' + passed + '/' + results.length + ' checks passed');
    if (consoleErrors.length) {
      console.log('Console errors/warnings (' + consoleErrors.length + '):');
      for (const item of consoleErrors.slice(0, 12)) console.log('  ' + item.type + ': ' + item.text + ' @ ' + item.url);
    }
    if (pageErrors.length) {
      console.log('Page errors (' + pageErrors.length + '):');
      for (const item of pageErrors.slice(0, 12)) console.log('  ' + item.message);
    }
    if (KEEP) console.log('Kept temp files at ' + tempRoot);
    try { if (browser) await browser.close(); } catch (error) { /* ignore */ }
    active.browser = null;
    try { if (vite.exitCode === null) vite.kill('SIGKILL'); } catch (error) { /* ignore */ }
    active.vite = null;
    if (!KEEP && active.tempRoot) {
      try { fs.rmSync(active.tempRoot, { recursive: true, force: true }); } catch (error) { /* ignore */ }
    }
    active.tempRoot = null;
    const exitCode = failed.length === 0 && pageErrors.length === 0 && results.length > 0 ? 0 : 1;
    if (failed.length > 0) {
      console.log('Failed checks:');
      for (const item of failed) console.log('  - ' + item.name + ': ' + item.error);
    }
    process.exitCode = exitCode;
    cleanupSync(exitCode);
  }
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : String(error));
  cleanupSync(1);
});
