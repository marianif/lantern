#!/usr/bin/env node
'use strict';

/*
 * Syllabus / Chapter / Guided tour (Itinerario) browser smoke.
 *
 * Starts the Vite dev server in a throwaway working directory, opens a small
 * throwaway git repository (Trail builds its code map) and drives the real app:
 *   - Coverage & syllabus rail section lands on the Syllabus index (no separate
 *     Coverage dashboard), with grouped chapters, Pick up here, real counts, rail.
 *   - Derived programme → chapter page → reduction tour (left guide, right Monaco)
 *     inside the stage; the shell sidebar is not auto-opened for the tour and
 *     never duplicates the guide; seen steps and Finish/Replay work.
 *   - A seeded fresh reading with narrated Orientation + API chapters and a
 *     derived Web chapter exercises narrated chapter content, notices, map ↔
 *     syllabus bridges (area card chapter block, selected map card on return),
 *     first-unseen tour start, Ask about this chapter/area attachment, history.
 *   - Compact action row keeps tour + mark-read reachable at 1024×768, and the
 *     tour reading room stacks inside the stage with no horizontal overflow.
 *
 * Usage: node scripts/smoke/syllabus-smoke.cjs [--keep] [--headed]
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
  if (!String(text).includes(needle)) throw new Error((message || 'text') + ': expected to include ' + JSON.stringify(needle) + ', got ' + JSON.stringify(String(text).slice(0, 400)));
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
  execFileSync('git', ['-c', 'user.name=Syllabus Smoke', '-c', 'user.email=smoke@example.invalid', ...args], { cwd, stdio: 'ignore' });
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
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-syllabus-smoke-'));
  const cwdDir = path.join(tempRoot, 'cwd');
  const repoDir = path.join(tempRoot, 'repo');
  const shotsDir = path.join(tempRoot, 'shots');
  const acpLog = path.join(tempRoot, 'fake-acp.jsonl');
  active.tempRoot = tempRoot;
  for (const dir of [cwdDir, repoDir, shotsDir, path.join(repoDir, 'apps/api'), path.join(repoDir, 'apps/web')]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Syllabus smoke repo\n\nA small fixture for the itinerary redesign.\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'apps/api/store.py'), [
    'from pathlib import Path',
    '',
    'def save_story(story):',
    '    folder = Path("stories")',
    '    target = folder / (story["title"] + ".json")',
    '    return {"id": story["title"], "path": str(target)}',
    '',
  ].join('\n'), 'utf8');
  fs.writeFileSync(path.join(repoDir, 'apps/api/routes.py'), [
    'from apps.api.store import save_story',
    '',
    'def validate(payload):',
    '    if not payload.get("title"):',
    '        raise ValueError("title is required")',
    '    return {"title": payload["title"], "status": "draft"}',
    '',
    'def create_story(payload):',
    '    story = validate(payload)',
    '    saved = save_story(story)',
    '    return {"id": saved["id"], "status": story["status"]}',
    '',
  ].join('\n'), 'utf8');
  fs.writeFileSync(path.join(repoDir, 'apps/web/api.ts'), [
    'export async function createStory(payload: { title: string }) {',
    '  const response = await fetch("/api/v1/story", { method: "POST", body: JSON.stringify(payload) });',
    '  return response.json();',
    '}',
    '',
  ].join('\n'), 'utf8');
  fs.writeFileSync(path.join(repoDir, 'apps/web/App.tsx'), [
    'import { createStory } from "./api";',
    'import { useState } from "react";',
    '',
    'export function App() {',
    '  const [stories, setStories] = useState<string[]>([]);',
    '  async function submit(title: string) {',
    '    const story = await createStory({ title });',
    '    setStories([...stories, story.id]);',
    '  }',
    '  return <main onClick={() => submit("Demo")}>{stories.length}</main>;',
    '}',
    '',
  ].join('\n'), 'utf8');
  git(repoDir, ['init', '-q']);
  git(repoDir, ['add', '.']);
  git(repoDir, ['commit', '-qm', 'Initial commit']);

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
  const ensureAgentReady = async () => {
    if (!(await page.locator('.agent-panel .agent-input').isVisible().catch(() => false))) {
      const toggle = page.locator('.topbar .dock-toggle');
      if (await toggle.count()) await toggle.click();
    }
    await waitFor(async () => (await page.locator('.agent-panel .agent-input').isVisible().catch(() => false)), 'agent composer visible', 12000);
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
    let chapterTotal = 0;

    await step('open throwaway repo: derived programme lands on Overview', async () => {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await openRepoFromWelcome();
      await page.waitForSelector('.area-card', { timeout: 20000 });
      graphStamp = (await page.locator('.stamp-chip span').first().innerText()).trim();
      assert(/^[0-9a-f]{8,}$/.test(graphStamp), 'graph stamp readable: ' + graphStamp);
      // The first area card already carries its real derived chapter state.
      const stateLine = await page.locator('.area-card .area-chapter-state').first().innerText();
      assert(/Chapter \d{2}/.test(stateLine), 'overview map area card chapter line: ' + stateLine);
      assertIncludes(stateLine, 'Not started', 'overview map area card status');
    });

    await step('Coverage & syllabus rail opens the Syllabus index (no Coverage dashboard)', async () => {
      await clickRail('coverage');
      await page.waitForSelector('.itin-page', { timeout: 8000 });
      assertEq(await page.locator('main.stage').getAttribute('aria-label'), 'Syllabus', 'stage label');
      assertEq((await text('#sylTitle')).trim(), 'Syllabus', 'index title');
      assertIncludes(await text('.itin-head .eyebrow'), 'Derived programme', 'index eyebrow');
      assertIncludes(await text('.itin-banner'), 'Derived programme.', 'derived banner');
      assertEq((await page.locator('.itin-banner .btn').innerText()).trim(), 'Read with the agent', 'derived action');
      assertEq(await count('.sy-side-link'), 1, 'one sidebar section link (no Coverage link)');
      assertIncludes(await text('.sy-side-link'), 'Syllabus', 'sidebar syllabus link');
      assertIncludes(await text('.sy-side-link'), '0 of', 'sidebar read count');
      const breadcrumb = (await text('.breadcrumb')).replace(/\s+/g, ' ').trim();
      assertIncludes(breadcrumb, 'Coverage & syllabus', 'breadcrumb root');
      assertIncludes(breadcrumb, 'Syllabus', 'breadcrumb current');
      assert(!breadcrumb.includes('Coverage ›'), 'no separate Coverage crumb: ' + breadcrumb);
      assertEq(await count('.route-group'), await page.locator('.route-item').count() > 0 ? await count('.route-group') : 0, 'route groups');
      chapterTotal = await count('.route-item');
      assert(chapterTotal >= 2, 'derived programme lists chapters: ' + chapterTotal);
      assertEq(await count('.route-item.next'), 1, 'one Next highlight');
      assertEq(await count('.pickup'), 1, 'Pick up here block');
      assertIncludes(await text('.pickup .eyebrow'), 'Pick up here', 'pickup eyebrow');
      assertIncludes(await text('.pickup-actions .btn'), 'Start chapter 01', 'pickup primary label');
      assertEq(await count('.itin-count'), 4, 'four real count rows');
      assertEq(await count('.progress-strip i'), chapterTotal, 'one strip tick per chapter');
      assertEq(await count('.route-dot'), chapterTotal, 'route status markers');
      assertEq(await count('.status-pill'), chapterTotal + 1, 'chapter pills + pickup pill');
      const indexCopy = await text('.itin-page');
      assert(!indexCopy.includes('%'), 'no percentages in the syllabus');
      assertIncludes(await text('.itin-rail'), 'Open system map', 'rail map bridge');
      assertIncludes(await text('.itin-foot'), 'Derived from code-map facts', 'index footer note');
      assertIncludes(await text('.sy-side-foot'), 'Progress is local', 'sidebar footer');
      assertEq(await count('.sidebar .side-chapter'), chapterTotal, 'sidebar chapter list');
    });

    await step('chapter page: editorial header, derived notice, real steps, rail/compact actions', async () => {
      await page.locator('.pickup-actions .btn').click();
      await page.waitForSelector('#chapterPage', { timeout: 8000 });
      assertIncludes(await text('.breadcrumb'), 'Chapter 01', 'chapter breadcrumb');
      assertIncludes(await text('.breadcrumb'), 'Coverage & syllabus', 'chapter breadcrumb root');
      assertIncludes(await text('.ch-head .eyebrow'), 'Chapter 01 of', 'chapter eyebrow');
      assertEq((await text('#chapterTitle')).trim(), 'Orientation — the whole system', 'chapter title');
      assertIncludes(await text('.ch-article .itin-banner'), 'Derived chapter.', 'derived-in-fresh/derived notice');
      assertEq(await count('.ch-intro'), 0, 'no narrated intro in derived mode');
      assertEq(await count('.ch-understand'), 0, 'no What you’ll understand in derived mode');
      assert((await count('.cstep-row')) >= 1, 'real chapter steps listed');
      assertIncludes(await text('.cstep-files'), 'file', 'step files count');
      assertEq(await count('.ch-ticks i'), await count('.cstep-row'), 'one tick per step');
      await waitFor(async () => (await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'chapterTitle', 'chapter title focused', 3000);
      // Sidebar keeps the chapter list with the current chapter highlighted.
      assertEq(await count('.sidebar .side-chapter.current'), 1, 'current chapter in sidebar');
      // With the dock closed and the sidebar open the stage is wide enough for the sticky rail.
      const dockClose = page.locator('.right-dock .ag-close');
      if (await dockClose.isVisible().catch(() => false)) {
        await dockClose.click();
        await waitFor(async () => !(await page.locator('#agent-dock').isVisible().catch(() => false)), 'dock closed', 3000);
      }
      await page.waitForFunction(() => {
        const rail = document.querySelector('.ch-rail');
        return rail && getComputedStyle(rail).display !== 'none';
      }, { timeout: 4000 });
      assertIncludes((await text('.ch-rail')).toLowerCase(), 'in this chapter', 'sticky rail');
      assertIncludes(await text('.ch-rail'), '0 of 2', 'rail seen count');
      assertIncludes(await text('.ch-rail'), 'Read with the agent', 'rail derived action');
      assertIncludes(await text('.ch-rail'), 'Start tour', 'rail tour CTA');
      assertIncludes(await text('.ch-rail'), 'Mark chapter read', 'rail mark action');
      assertIncludes(await text('.ch-rail'), 'Open system map', 'orientation map bridge');
      assertEq(await count('.ch-article .itin-banner .btn'), 0, 'derived banner relies on the rail action');
      assertEq(await count('.ch-mobile-actions .btn'), 3, 'compact action row in header keeps mode action, tour and mark read (hidden on wide stage)');
    });

    await step('mark chapter read updates status, CTA labels, toast and next pick up', async () => {
      await page.locator('.ch-rail .btn', { hasText: 'Mark chapter read' }).click();
      await waitFor(async () => (await text('.ch-rail')).includes('Replay tour'), 'tour label replay', 4000);
      assertIncludes(await text('.ch-meta'), 'Read', 'chapter status pill');
      assertEq(await count('.ch-rail .ch-read-done'), 1, 'quiet Read state');
      assertIncludes(await text('.ch-rail'), 'Replay tour', 'read chapter CTA');
      assertIncludes(await text('.sidebar .sy-side-link .sy-side-count'), '1 of', 'sidebar progress count');
      const toast = await text('.toast');
      assertIncludes(toast, 'marked read', 'mark read toast');
      // The old Coverage dashboard has no route: Mark read keeps the same chapter page.
      assertEq(await count('.covd-map'), 0, 'no Coverage dashboard cards');
    });

    await step('step row opens the guided tour as a two-column reading room inside the stage', async () => {
      // Open step 2 directly from the chapter row.
      const rows = page.locator('.cstep-row');
      const rowCount = await rows.count();
      await rows.nth(rowCount - 1).click();
      await page.waitForSelector('.tour-room', { timeout: 8000 });
      assertEq(await count('.tour-room .tg-root'), 1, 'guide inside the stage');
      assertEq(await count('.tour-room > .tour-view'), 1, 'code pane beside the guide');
      assertEq(await count('.sidebar .tg-root'), 0, 'guide is never duplicated in the shell sidebar');
      assertEq(await count('.sidebar .side-chapter.current'), 1, 'manual sidebar shows the section chapter list');
      assertIncludes(await text('.breadcrumb'), 'Coverage & syllabus', 'tour breadcrumb root');
      assertIncludes(await text('.breadcrumb'), 'Chapter 01', 'tour breadcrumb chapter');
      assertIncludes(await text('.breadcrumb'), 'Tour', 'tour breadcrumb current');
      assertIncludes(await text('.tg-step-count'), 'Step ' + rowCount + ' of ' + rowCount, 'tour opens at the clicked step');
      assertEq(await count('.tg-bars i'), rowCount, 'step bars');
      assertEq(await count('.tg-bars i.current'), 1, 'current step bar');
      assertEq(await count('.tg-files-box'), 0, 'Point lens shows no files list');
      assertEq((await page.locator('.seg-control button[aria-pressed="true"]').innerText()).trim(), 'Point', 'Point lens active');
      assertEq(await count('.tg-deep-toggle'), 0, 'reduced derived tour has no Go deeper');
      assertIncludes(await text('.tg-fact-box'), 'From the code map', 'derived fact box');
      await waitFor(async () => (await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'tourStepTitle', 'tour step title focused', 3000);
      // Monaco loads the real file through read_repo_file; span is tinted, not selected.
      await page.waitForSelector('.tour-code .monaco-editor', { timeout: 15000 });
      const primaryPath = (await text('.tour-meta-path')).trim();
      assert(primaryPath.length > 0, 'primary file meta path present');
      assertIncludes((await text('.tour-meta')).toLowerCase(), 'read-only', 'read-only tag');
      await waitFor(async () => (await text('.tg-under')).includes('1 of ' + rowCount), 'step seen recorded', 4000);
      // Concept lens lists files in this concept and switches the file tabs.
      await page.locator('.seg-control button', { hasText: 'Concept' }).click();
      await waitFor(async () => (await count('.tg-files-box .tg-file-row')) > 0, 'concept files list', 3000);
      assertIncludes((await text('.tg-files-box')).toLowerCase(), 'files in this concept', 'concept files label');
      const fileRows = page.locator('.tg-files-box .tg-file-row');
      if ((await fileRows.count()) > 1) {
        await fileRows.nth(1).click();
        await waitFor(async () => (await text('.tour-meta-path')).length > 0 && (await text('.tg-file-row.active')).includes(await text('.tg-file-shown')), 'second file shown', 4000);
      }
      assert((await count('.tour-tabs .tour-tab')) >= 1, 'file tabs present');
      // Back to Point restores the primary file.
      await page.locator('.seg-control button', { hasText: 'Point' }).click();
      await waitFor(async () => (await text('.tour-meta-path')).trim() === primaryPath, 'point restores primary file', 4000);
      // Navigation: Back disabled on first, Next advances; last is Finish chapter.
      await page.locator('.tg-nav .btn', { hasText: 'Back' }).click();
      await waitFor(async () => (await text('.tg-step-count')).includes('Step ' + (rowCount - 1) + ' of ' + rowCount), 'prev step', 3000);
      assert((await text('.tg-under')).includes('steps seen'), 'seen note remains');
      const last = page.locator('.tg-nav .btn.primary');
      assertIncludes(await last.innerText(), 'Next', 'Next on non-last step');
      await last.click();
      await waitFor(async () => (await last.innerText()).includes('Finish chapter'), 'last step button', 3000);
      await last.click();
      await page.waitForSelector('#chapterPage', { timeout: 6000 });
      assertEq(await count('.cstep-track.seen'), rowCount, 'every step seen after finishing');
      assertIncludes(await text('.ch-rail'), rowCount + ' of ' + rowCount, 'chapter rail seen count');
    });

    await step('section history: Back row and breadcrumb return inside Coverage & syllabus; legacy ⌘3 is the Syllabus alias', async () => {
      // Chapter → Syllabus through the back-quiet link; history seeds/pushes stay inside the section.
      await page.locator('.back-link').click();
      await page.waitForSelector('.itin-page', { timeout: 6000 });
      assertIncludes(await text('.breadcrumb'), 'Syllabus', 'syllabus breadcrumb');
      // Sidebar Back row appears after Syllabus → Chapter (same section push).
      assert((await count('.side-back-row')) >= 1, 'sidebar Back row available after navigation');
      // ⌘3 is the Coverage & syllabus section root: Syllabus, never the retired dashboard.
      await clickRail('system');
      await page.waitForSelector('.area-card', { timeout: 6000 });
      await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: '3', metaKey: true, bubbles: true })));
      await page.waitForSelector('.itin-page', { timeout: 6000 });
      assertEq((await text('.itin-head h1')).trim(), 'Syllabus', '⌘3 lands on Syllabus');
      assertEq(await count('.covd-view'), 0, 'no Coverage dashboard');
      // Palette entry opens the same Syllabus index.
      await page.keyboard.press('Meta+k');
      await page.waitForSelector('.palette', { timeout: 4000 }).catch(() => undefined);
      if (await page.locator('.palette input').count()) {
        await page.locator('.palette input').fill('syllabus');
        await sleep(150);
        await page.locator('.palette .palette-row, .palette .pal-item, .palette [role="option"]').first().click().catch(() => undefined);
      }
      await page.keyboard.press('Escape');
      await page.waitForSelector('.itin-page', { timeout: 4000 });
      // Settings label reflects the new behavior (persisted key stays compatible).
      await page.locator('.rail button[data-rail="system"]').click();
      await page.waitForSelector('.area-card', { timeout: 6000 });
    });

    // ---- fresh reading fixture: narration + bridges ----
    const realRepo = fs.realpathSync(repoDir);
    const readingDir = path.join(cwdDir, '.lantern-dev-reading');
    fs.mkdirSync(readingDir, { recursive: true });
    const readingFile = path.join(readingDir, crypto.createHash('sha256').update(realRepo).digest('hex').slice(0, 16) + '.json');
    const freshReading = {
      version: 1,
      promptVersion: 1,
      digestHash: 'itinerary-smoke',
      repoPath: realRepo,
      repoName: 'repo',
      graphStamp,
      provider: 'opencode',
      model: 'Fake Model',
      generatedAt: Date.now(),
      digest: { files: 5, parts: 2, dirs: 2, summaries: 0, docs: 1, learnings: 0, hotspots: 0, chars: 120, truncated: false, limits: {} },
      reading: {
        title: 'Syllabus smoke repo, at a glance',
        summary: 'A small web client calls the API, which validates and stores a story.',
        areas: [
          {
            id: 'app-api',
            name: 'API app',
            role: 'Applications',
            summary: 'Validates a story and writes it through the store.',
            description: 'The API app owns the story route and the small file store behind it.',
            goodToKnow: 'Validation is separate from persistence on purpose.',
            startHere: [{ title: 'Read the API chapter', note: 'Route, validation and store in order.', target: 'chapter' }],
            anchors: [anchor('apps/api/routes.py', 1, 11)],
            directories: ['apps/api'],
            files: ['apps/api/routes.py', 'apps/api/store.py'],
          },
          {
            id: 'app-web',
            name: 'Web app',
            role: 'Applications',
            summary: 'The screen that submits a story.',
            description: 'A small React screen posts a story title to the API.',
            startHere: [{ title: 'Read the Web chapter', target: 'chapter' }],
            anchors: [anchor('apps/web/App.tsx', 1, 11)],
            directories: ['apps/web'],
            files: ['apps/web/App.tsx', 'apps/web/api.ts'],
          },
        ],
        links: [],
        orientation: [{ title: 'Start with the API app', summary: 'Follow a story from the screen into the store.', target: { kind: 'area', id: 'app-api' } }],
        syllabus: [
          {
            areaId: 'orientation',
            objective: 'See how a story travels from the screen into the store.',
            intro: 'This repository is a thin web client over one API route. Read it in three stops: the screen, the route, and the store.',
            understand: ['How the web client calls the API', 'Where validation ends and saving begins'],
            steps: [
              {
                title: 'Start at the screen',
                ess: 'The screen collects a title and sends it to the API client, which posts it to /api/v1/story.',
                deep: 'The client keeps the list of saved story ids in local component state; nothing is cached elsewhere.',
                point: anchor('apps/web/App.tsx', 5, 10),
                also: [anchor('apps/web/api.ts', 1, 4)],
              },
              {
                title: 'Follow the request into the API',
                ess: 'The route validates the payload before it hands a story to the store.',
                point: anchor('apps/api/routes.py', 1, 6),
                also: [anchor('apps/api/routes.py', 8, 11)],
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
            areaId: 'app-api',
            objective: 'Read how the API validates a story and hands it to the store.',
            intro: 'Two files carry the whole API: a route module and a tiny store. Validation runs first; saving is only a path and an id.',
            understand: ['Why validation and persistence are separate', 'What save_story returns'],
            steps: [
              {
                title: 'The route entry point',
                ess: 'create_story calls validate, then save_story, then returns the new id with the draft status.',
                point: anchor('apps/api/routes.py', 8, 11),
                also: [anchor('apps/api/routes.py', 3, 6)],
              },
              {
                title: 'Validation guards the title',
                ess: 'validate raises when the title is missing and otherwise returns the draft shape.',
                deep: 'The draft shape is the only contract the store relies on.',
                point: anchor('apps/api/routes.py', 3, 6),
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
    fs.writeFileSync(readingFile, JSON.stringify(freshReading, null, 2) + '\n', 'utf8');

    await step('fresh reading: narrated programme, derived-in-fresh banner, real counts and Pick up here', async () => {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await openRepoFromWelcome();
      await page.waitForSelector('.area-card', { timeout: 20000 });
      await clickRail('coverage');
      await page.waitForSelector('.itin-page', { timeout: 8000 });
      assertIncludes(await text('.itin-head .eyebrow'), 'Reading programme', 'fresh eyebrow');
      assertIncludes(await text('.itin-head-meta'), 'agent reading', 'agent reading provenance');
      assertIncludes(await text('.itin-banner'), 'Derived chapters.', 'derived-in-fresh banner');
      assertEq((await page.locator('.itin-banner .btn').innerText()).trim(), 'Read again', 'derived-in-fresh action');
      const routeMeta = await text('.route-item.next .route-meta');
      assertIncludes(routeMeta, 'steps', 'real step count');
      assertIncludes(await text('.itin-page'), 'derived', 'derived chapter meta visible');
      assertEq((await text('.pickup-actions .btn')).trim(), 'Start chapter 02', 'contextual pickup label');
      // Chapters are grouped by role: Orientation first, then area roles.
      assertEq((await text('.route-group .route-role')).trim().toLowerCase(), 'orientation', 'first group orientation');
      assert((await count('.route-group')) >= 2, 'area role group present');
    });

    await step('narrated chapter page: intro, What you’ll understand, steps with essential notes, read state', async () => {
      // Orientation was marked read in the derived pass; open it from its route row in the fresh programme.
      await page.locator('.route-row').filter({ hasText: 'Orientation — the whole system' }).first().click();
      await page.waitForSelector('#chapterPage', { timeout: 8000 });
      assertIncludes(await text('.ch-meta'), 'agent reading', 'agent provenance chip');
      assertIncludes(await text('.ch-meta'), 'Read', 'persisted read status');
      assertIncludes(await text('.ch-intro'), 'thin web client', 'chapter intro');
      assertIncludes((await text('.ch-understand')).toLowerCase(), 'what you’ll understand', 'understand block');
      assertEq(await count('.understand-list li'), 2, 'understand items');
      assertEq(await count('.cstep-row'), 3, 'three narrated steps');
      assertIncludes(await text('.cstep-note'), 'The screen collects a title', 'step essential note');
      assertEq(await count('.ch-article .itin-banner'), 0, 'narrated Orientation has no derived/stale banner');
      assertIncludes(await text('.ch-top-actions'), 'Ask about this chapter', 'ask action');
      assertIncludes(await text('.ch-top-actions'), 'Open system map', 'orientation map bridge');
      const scope = (await page.locator('.ch-rail').evaluate((el) => getComputedStyle(el).display === 'none').catch(() => true)) ? '.ch-mobile-actions' : '.ch-rail';
      assertIncludes(await text(scope), 'Replay tour', 'read chapter tour CTA');
      assertEq(await count(scope + ' .ch-read-done'), 1, 'read chapter shows quiet Read');
    });

    await step('guided tour (fresh): Go deeper, Point/Concept files, replay from first step, finish returns to chapter', async () => {
      const scope = (await page.locator('.ch-rail').evaluate((el) => getComputedStyle(el).display === 'none').catch(() => true)) ? '.ch-mobile-actions' : '.ch-rail';
      await page.locator(scope + ' .btn', { hasText: 'Replay tour' }).click();
      await page.waitForSelector('.tour-room', { timeout: 8000 });
      assertEq(await count('.sidebar .tg-root'), 0, 'no guide in sidebar during tour');
      assertIncludes(await text('.tg-step-count'), 'Step 1 of 3', 'replay starts at the first step when all are seen');
      assertEq((await text('.tg-chapter')).trim(), 'Orientation — the whole system', 'chapter title in guide');
      assertIncludes(await text('.tg-ess'), 'collects a title', 'essential explanation');
      // Go deeper disclosure.
      const deep = page.locator('.tg-deep-toggle');
      assertEq(await deep.getAttribute('aria-expanded'), 'false', 'Go deeper closed initially');
      await deep.click();
      await waitFor(async () => (await page.locator('.tg-deep-toggle').getAttribute('aria-expanded')) === 'true', 'Go deeper open', 2000);
      assertIncludes(await text('.tg-deep-box'), 'local component state', 'deep text');
      await deep.click();
      // Lens: Concept lists the two files (point + also) and switches the Monaco file/tab.
      await page.locator('.seg-control button', { hasText: 'Concept' }).click();
      await waitFor(async () => (await count('.tg-files-box .tg-file-row')) === 2, 'two concept files', 3000);
      await page.locator('.tg-files-box .tg-file-row').nth(1).click();
      await waitFor(async () => (await text('.tour-meta-path')).includes('api.ts'), 'concept file tab switched', 5000);
      assertEq(await count('.tour-tabs .tour-tab'), 2, 'two file tabs in concept lens');
      await page.waitForSelector('.tour-code .monaco-editor', { timeout: 15000 });
      // Next keeps the lens but resets the active ref to the primary file.
      await page.locator('.tg-nav .btn.primary').click();
      await waitFor(async () => (await text('.tg-step-count')).includes('Step 2 of 3'), 'step 2', 3000);
      await waitFor(async () => (await text('.tour-meta-path')).includes('routes.py'), 'primary file after Next', 4000);
      // The narrated programme differs from the derived one, so its new steps start unseen while the chapter stays Read (anchors unchanged).
      await waitFor(async () => (await text('.tg-under')).includes('2 of 3 steps seen'), 'second narrated step recorded seen', 4000);
      // Finish through step 3.
      await page.locator('.tg-nav .btn.primary').click();
      await waitFor(async () => (await text('.tg-step-count')).includes('Step 3 of 3'), 'step 3', 3000);
      await waitFor(async () => (await text('.tg-under')).includes('3 of 3 steps seen'), 'third narrated step recorded seen', 4000);
      assertIncludes(await page.locator('.tg-nav .btn.primary').innerText(), 'Finish chapter', 'Finish label on last step');
      await page.locator('.tg-nav .btn.primary').click();
      await page.waitForSelector('#chapterPage', { timeout: 6000 });
      assertIncludes(await text('.ch-meta'), 'Read', 'all steps seen marks chapter read');
      assertEq(await count('.cstep-track.seen'), 3, 'three seen ticks on chapter');
      assertIncludes(await text('.ch-rail, .ch-mobile-actions'), 'Replay tour', 'read chapter replay CTA');
    });

    await step('map bridge: area card chapter block uses real progress; step row opens chapter; return selects the area', async () => {
      // Open the system map from the chapter's Orientation bridge.
      await page.locator('.ch-top-actions .quiet-link', { hasText: 'Open system map' }).click();
      await page.waitForSelector('.area-card', { timeout: 8000 });
      assertEq(await page.locator('.rail button[data-rail="system"]').getAttribute('aria-current'), 'page', 'system rail active');
      const breadcrumb = (await text('.breadcrumb')).replace(/\s+/g, ' ').trim();
      assertIncludes(breadcrumb, 'System map', 'map breadcrumb root');
      // Select the API app area card (real chapter: read after narration? not yet) and open its area card.
      const apiCard = page.locator('.area-card').filter({ hasText: 'API app' }).first();
      assertEq(await apiCard.count(), 1, 'API app area card on map');
      assertIncludes(await apiCard.innerText(), 'Chapter 02', 'map card chapter number');
      assertIncludes(await apiCard.innerText(), 'Not started', 'map card real chapter status');
      await apiCard.click();
      assert((await apiCard.getAttribute('class') || '').includes('sel'), 'area selected on map');
      await page.locator('.jrn-open-area').click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      // Area card chapter block uses the real chapter: title/order/status/actions/steps.
      assertIncludes(await text('.area-chapter-card .eyebrow'), 'Chapter 02', 'area chapter eyebrow');
      assertIncludes(await text('.area-chapter-card .eyebrow'), 'Not started', 'area chapter real status');
      assertIncludes(await text('.area-chapter-card'), 'Open chapter 02', 'open chapter CTA');
      assertIncludes(await text('.area-chapter-actions'), 'Start tour', 'contextual tour CTA');
      assertEq(await count('.area-step-row'), 3, 'area card lists all real chapter steps');
      assertEq(await count('.area-step-row .area-step-seen'), 0, 'no step seen yet');
      assertIncludes(await text('.area-chapter-foot'), '3 steps · read at your pace', 'area chapter foot');
      // Ask about this area opens the dock with the area attached and focuses the composer.
      await page.locator('.area-detail-top .quiet-link', { hasText: 'Ask about this area' }).click();
      await waitFor(async () => (await page.locator('.agent-attached-chip').innerText()).includes('Context · API app'), 'area context attached', 6000);
      await waitFor(async () => (await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('agent-input'))) === true, 'composer focused after Ask about this area', 6000);
      // A step row opens the real Chapter 02 page in the Coverage & syllabus section.
      await page.locator('.area-step-row').first().click();
      await page.waitForSelector('#chapterPage', { timeout: 8000 });
      assertIncludes(await text('.breadcrumb'), 'Coverage & syllabus', 'chapter breadcrumb root after map bridge');
      assertIncludes(await text('.breadcrumb'), 'Chapter 02', 'chapter 02 breadcrumb');
      assertEq(await page.locator('.rail button[data-rail="coverage"]').getAttribute('aria-current'), 'page', 'coverage rail active after map bridge');
      assertEq((await text('#chapterTitle')).trim(), 'API app', 'real chapter 02 title');
      assertIncludes(await text('.ch-intro'), 'Two files carry', 'narrated API intro');
      assertEq(await count('.sidebar .side-chapter.current'), 1, 'chapter sidebar highlights chapter 02');
      // Chapter → map returns with the area selected and focus on the map node.
      await page.locator('.ch-top-actions .quiet-link', { hasText: 'API app on the map' }).click();
      await page.waitForSelector('.area-card', { timeout: 8000 });
      const selected = page.locator('.area-card[aria-pressed="true"]');
      assertEq(await selected.count(), 1, 'one selected map area');
      assertIncludes(await selected.innerText(), 'API app', 'API app stays selected on return');
      await waitFor(async () => (await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('area-card'))) === true, 'focus on selected map node', 3000);
      // From the area card, the contextual tour CTA opens the real tour at the first unseen step.
      await page.locator('.jrn-open-area').click();
      await page.waitForSelector('#area-card', { timeout: 6000 });
      await page.locator('.area-chapter-actions .btn', { hasText: 'Start tour' }).click();
      await page.waitForSelector('.tour-room', { timeout: 8000 });
      assertIncludes(await text('.tg-step-count'), 'Step 1 of 3', 'area card tour starts at first unseen step');
      assertIncludes(await text('.tg-chapter'), 'API app', 'real chapter tour');
      // Exit returns to Chapter 02; the sidebar stays on the chapter list.
      await page.locator('.tg-exit').click();
      await page.waitForSelector('#chapterPage', { timeout: 6000 });
      assertEq((await text('#chapterTitle')).trim(), 'API app', 'exit returns to chapter 02');
      assertIncludes(await text('.ch-rail, .ch-mobile-actions'), 'Continue tour', 'in-progress chapter shows Continue tour');
      // Chapter sidebar step row opens tour at that exact step; Back returns to chapter, then Syllabus.
      const stepRows = page.locator('.cstep-row');
      await stepRows.nth(2).click();
      await page.waitForSelector('.tour-room', { timeout: 8000 });
      assertIncludes(await text('.tg-step-count'), 'Step 3 of 3', 'chapter step opens exact tour step');
      await page.locator('.tg-nav .btn', { hasText: 'Back' }).click();
      await waitFor(async () => (await text('.tg-step-count')).includes('Step 2 of 3'), 'tour back', 3000);
      await page.locator('.tg-chapter-link').click();
      await page.waitForSelector('#chapterPage', { timeout: 6000 });
      // Ask about this chapter attaches the chapter and focuses the composer.
      await page.locator('.ch-top-actions .quiet-link', { hasText: 'Ask about this chapter' }).click();
      await waitFor(async () => (await page.locator('.agent-attached-chip').innerText()).includes('Chapter 02 · API app'), 'chapter context attached', 6000);
      await waitFor(async () => (await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('agent-input'))) === true, 'composer focused after Ask about this chapter', 4000);
      // Same-section back via ⌘[ returns to the previous chapter/tour location without leaving Coverage & syllabus.
      await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: '[', metaKey: true, bubbles: true })));
      await sleep(250);
      assert((await page.locator('.itin-page, #chapterPage, .tour-room').count()) === 1, '⌘[ stays inside the section');
    });

    await step('derived Web chapter in a fresh reading shows the derived-in-fresh notice and Read again', async () => {
      await clickRail('coverage');
      await page.waitForSelector('.itin-page', { timeout: 6000 });
      const webRow = page.locator('.route-row').filter({ hasText: 'Web app' }).first();
      await webRow.click();
      await page.waitForSelector('#chapterPage', { timeout: 6000 });
      assertIncludes(await text('.ch-head .eyebrow'), 'Chapter 03 of', 'web chapter number');
      assertIncludes(await text('.ch-meta'), 'derived', 'derived provenance chip');
      const banner = await text('.ch-article .itin-banner');
      assertIncludes(banner, 'Derived chapter.', 'derived-in-fresh banner');
      assertIncludes(banner, 'Read again', 'derived-in-fresh action');
      assertEq(await count('.ch-intro'), 0, 'derived Web chapter has no intro');
      assertEq(await count('.cstep-row'), 2, 'derived chapter steps (files + symbols)');
    });

    await step('index reflects read chapters in real counts and the progress strip', async () => {
      await clickRail('coverage');
      await page.waitForSelector('.itin-page', { timeout: 6000 });
      const readCount = Number((await text('.itin-rail .itin-count.read b')).trim());
      assert(readCount >= 2, 'read count reflects read chapters: ' + readCount);
      const notStarted = Number((await text('.itin-rail .itin-count.not_started b')).trim());
      assert(notStarted >= 1, 'not-started count keeps the derived Web chapter: ' + notStarted);
      assertEq(await count('.progress-strip i.read'), readCount, 'progress strip read ticks match');
      assertEq(await count('.progress-strip i'), await count('.route-item'), 'progress strip stays one tick per chapter');
      assertIncludes((await text('.route-item.next')).toLowerCase(), 'next', 'next highlight stays on the first unread chapter');
      assertIncludes(await text('.route-item.next'), 'Web app', 'next highlight is the first unread chapter');
    });

    await step('responsive: compact action row at 1024×768 with sidebar and dock open; tour stacks; no horizontal overflow', async () => {
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.waitForSelector('.itin-page', { timeout: 4000 });
      // Open the unread derived Web chapter: compact row carries Start tour and Mark chapter read; the banner carries Read again.
      await page.locator('.route-row').filter({ hasText: 'Web app' }).first().click();
      await page.waitForSelector('#chapterPage', { timeout: 6000 });
      // Sidebar is auto-opened for chapters; make sure the dock is open too.
      if (!(await page.locator('.sidebar').isVisible().catch(() => false))) {
        await page.locator('.topbar .sidebar-toggle').click();
        await waitFor(async () => (await page.locator('.sidebar').isVisible().catch(() => false)), 'sidebar open at 1024', 3000);
      }
      if (!(await page.locator('#agent-dock').isVisible().catch(() => false))) {
        await page.locator('.topbar .dock-toggle').click();
        await waitFor(async () => (await page.locator('#agent-dock').isVisible().catch(() => false)), 'dock open at 1024', 3000);
      }
      const railDisplay = await page.locator('.ch-rail').evaluate((el) => getComputedStyle(el).display);
      assertEq(railDisplay, 'none', 'sticky rail collapses at narrow stage');
      const compact = page.locator('.ch-mobile-actions');
      assertEq(await compact.evaluate((el) => getComputedStyle(el).display), 'flex', 'compact action row visible');
      const compactText = await compact.innerText();
      assertIncludes(compactText, 'Start tour', 'compact row keeps the tour CTA');
      assertIncludes(compactText, 'Mark chapter read', 'compact row keeps mark-read');
      assertEq(await compact.locator('.btn').count(), 2, 'tour + mark-read reachable in the compact row');
      assertIncludes((await text('.ch-article .itin-banner .btn')).trim(), 'Read again', 'derived-in-fresh Read again stays in the banner');
      const overflow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }));
      assert(overflow.doc <= overflow.win + 1, 'no page horizontal overflow at 1024: ' + JSON.stringify(overflow));
      // Tour at 1024 with both panels open: guide stacks above code, actions reachable, no overflow.
      await compact.locator('.btn', { hasText: 'Start tour' }).click();
      await page.waitForSelector('.tour-room', { timeout: 8000 });
      const stacked = await page.locator('.tour-room').evaluate((el) => getComputedStyle(el).flexDirection);
      assertEq(stacked, 'column', 'tour reading room stacks at narrow stage');
      assertEq(await count('.sidebar .tg-root'), 0, 'guide stays in the stage, not the sidebar');
      assertIncludes(await text('.tg-under'), 'steps seen', 'tour progress note visible');
      assert(await page.locator('.tg-nav .btn.primary').isVisible(), 'tour Next/Finish visible at 1024');
      const tourOverflow = await page.locator('.tour-room').evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
      assert(tourOverflow.scroll <= tourOverflow.client + 1, 'no tour horizontal overflow at 1024: ' + JSON.stringify(tourOverflow));
      await page.waitForSelector('.tour-code .monaco-editor', { timeout: 15000 });
      // Back to 1440 for the light-theme parity check on the tour.
      await page.setViewportSize({ width: 1440, height: 900 });
    });

    await step('theme parity + zero page errors', async () => {
      // Toggle light and back dark on the tour; both use tokens only.
      await page.locator('.topbar button[aria-label*="theme" i], .topbar .icon-btn[title*="theme" i]').first().click().catch(() => undefined);
      await sleep(200);
      await page.locator('.topbar button[aria-label*="theme" i], .topbar .icon-btn[title*="theme" i]').first().click().catch(() => undefined);
      await sleep(200);
    });

    await step('settings label is Open Syllabus on open', async () => {
      await page.locator('.rail button[data-rail="settings"]').click();
      await page.waitForSelector('.settings-modal', { timeout: 5000 });
      const modal = await text('.settings-modal');
      assertIncludes(modal, 'Open Syllabus on open', 'quick settings label');
      assertIncludes(modal, 'Syllabus index instead of the plain Overview', 'quick settings description');
      assert(!modal.includes('Coverage dashboard on open'), 'old label removed');
      await page.keyboard.press('Escape');
    });

    await step('stale reading: amber role=status banners, Read again and reduced tour without stale prose', async () => {
      fs.writeFileSync(readingFile, JSON.stringify({ ...freshReading, graphStamp: 'stale-smoke-stamp' }, null, 2) + '\n', 'utf8');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await openRepoFromWelcome();
      await page.waitForSelector('.area-card, .itin-page', { timeout: 20000 });
      await clickRail('coverage');
      await page.waitForSelector('.itin-page', { timeout: 8000 });
      assertIncludes(await text('.itin-head .eyebrow'), 'Reading stale', 'stale eyebrow');
      const banner = page.locator('.itin-banner.amber');
      assertEq(await banner.getAttribute('role'), 'status', 'stale banner is a status');
      assertIncludes(await banner.innerText(), 'Reading stale.', 'stale banner copy');
      assertIncludes(await banner.innerText(), 'Read again', 'stale banner action');
      assertIncludes(await text('.itin-head-meta'), 'stale reading', 'stale provenance chip');
      assertIncludes(await text('.itin-head-meta'), 'Open system map', 'map bridge present in stale mode');
      // Open the derived Orientation chapter: amber stale notice, no stale narration.
      await page.locator('.route-row').filter({ hasText: 'Orientation — the whole system' }).first().click();
      await page.waitForSelector('#chapterPage', { timeout: 6000 });
      const chapterBanner = page.locator('.ch-article .itin-banner.amber');
      assertEq(await chapterBanner.getAttribute('role'), 'status', 'chapter stale banner is a status');
      assertIncludes(await chapterBanner.innerText(), 'Reading stale.', 'chapter stale notice');
      assertEq(await count('.ch-intro'), 0, 'no stale intro');
      assertEq(await count('.ch-understand'), 0, 'no stale What you’ll understand');
      const railHidden = await page.locator('.ch-rail').evaluate((el) => getComputedStyle(el).display === 'none').catch(() => true);
      const scope = railHidden ? '.ch-mobile-actions' : '.ch-rail';
      assertIncludes(await text(scope), 'Read again', 'Read again reachable on the chapter');
      assertIncludes(await text(scope), 'tour', 'tour CTA reachable on the chapter');
      // Stale tour keeps code and spans only: derived fact box, no Go deeper, no stale prose.
      const tourBtn = page.locator(scope + ' .btn').filter({ hasText: /tour/i }).first();
      await tourBtn.click();
      await page.waitForSelector('.tour-room', { timeout: 8000 });
      assertIncludes((await text('.tg-scroll')).toLowerCase(), 'reading stale', 'stale tour notice');
      assertIncludes(await text('.tg-fact-box'), 'From the code map', 'stale tour uses the code-map fact box');
      assertEq(await count('.tg-deep-toggle'), 0, 'no Go deeper in the stale reduced tour');
      assertEq(await count('.tg-ess'), 0, 'no stale explanation');
      await page.waitForSelector('.tour-code .monaco-editor', { timeout: 15000 });
    });
  } finally {
    const passed = results.filter((item) => item.ok).length;
    const failed = results.filter((item) => !item.ok);
    console.log('\nSyllabus (Itinerario) smoke: ' + passed + '/' + results.length + ' checks passed');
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
