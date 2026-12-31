#!/usr/bin/env node
'use strict';

/*
 * Flow canvas browser smoke (Playwright + Vite dev bridge).
 *
 * Starts the Vite dev server with its working directory inside a throwaway temp
 * folder (so the dev bridge state file .lantern-dev-state.json never touches
 * app/), opens a throwaway git repository, installs plugins/flow-canvas as a
 * local plugin scoped to that project, and drives the Flow canvas UI.
 *
 * Layout: the plugin is first opened in Workbench mode (sidebar Surface panel).
 * The script then checks that the host stage is actually visible. If the
 * Workbench .stage-wrap layout is collapsed (known host bug at the time of
 * writing), that check fails and the script falls back to the Agent-mode
 * Context pane (Flow canvas tab) so the plugin scenarios can still be driven.
 *
 * Usage:
 *   node scripts/smoke/flow-canvas-smoke.cjs [--keep] [--headed]
 *
 * Playwright resolution: local node_modules, then NODE_PATH, then the global
 * node_modules next to the running node binary. If none has it:
 *   npm install -g playwright && npx playwright install chromium
 */

const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const APP_DIR = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(APP_DIR, '..');
const PLUGIN_DIR = path.join(REPO_ROOT, 'plugins', 'flow-canvas');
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

// Shared cleanup handles so a Ctrl+C / SIGTERM still stops Vite and removes the temp folder.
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
  execFileSync('git', ['-c', 'user.name=Flow Smoke', '-c', 'user.email=smoke@example.invalid', ...args], { cwd, stdio: 'ignore' });
}

async function main() {
  assert(fs.existsSync(path.join(PLUGIN_DIR, 'plugin.json')), 'Flow canvas plugin not found at ' + PLUGIN_DIR);
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-flow-smoke-'));
  const cwdDir = path.join(tempRoot, 'cwd');
  const repoDir = path.join(tempRoot, 'repo');
  const shotsDir = path.join(tempRoot, 'shots');
  active.tempRoot = tempRoot;
  fs.mkdirSync(cwdDir, { recursive: true });
  fs.mkdirSync(repoDir, { recursive: true });
  fs.mkdirSync(shotsDir, { recursive: true });
  // A real git working tree keeps the host's change-set call quiet.
  git(repoDir, ['init', '-q']);
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Flow smoke repo\n', 'utf8');
  git(repoDir, ['add', 'README.md']);
  git(repoDir, ['commit', '-qm', 'Initial commit']);

  const workspace = path.join(repoDir, '.lantern', 'flow-canvas');
  const wsPath = (rel) => path.join(workspace, rel);
  const readText = (rel) => fs.readFileSync(wsPath(rel), 'utf8');
  const writeText = (rel, text) => {
    const target = wsPath(rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text, 'utf8');
  };
  const readProject = () => JSON.parse(readText('project.json'));
  const writeProject = (project) => writeText('project.json', JSON.stringify(project, null, 2) + '\n');
  const listRevisions = () => {
    const dir = wsPath('revisions');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort().map((name) => {
      let snapshot = null;
      try { snapshot = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (error) { snapshot = null; }
      return { name, path: 'revisions/' + name, snapshot, label: snapshot && snapshot.label, files: snapshot && snapshot.files ? Object.keys(snapshot.files) : [] };
    });
  };
  const revisionLabels = () => listRevisions().map((rev) => rev.label);

  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  const viteLog = path.join(tempRoot, 'vite.log');
  const viteLogFd = fs.openSync(viteLog, 'w');
  const viteBin = path.join(APP_DIR, 'node_modules', '.bin', 'vite');
  const vite = spawn(viteBin, [APP_DIR, '--config', path.join(APP_DIR, 'vite.config.ts'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: cwdDir,
    stdio: ['ignore', viteLogFd, viteLogFd],
    env: { ...process.env, LANTERN_OPENCODE_BIN: path.join(__dirname, 'fake-opencode-acp.py'), FAKE_ACP_LOG: path.join(tempRoot, 'fake-acp.log') },
  });
  active.vite = vite;
  let viteExited = false;
  vite.on('exit', () => { viteExited = true; });

  let browser = null;
  const results = [];
  const consoleErrors = [];
  const pageErrors = [];
  const httpFailures = [];
  const requests = [];
  const shots = [];
  let page = null;
  let pframe = null;
  let layoutMode = 'workbench';

  const shot = async (name) => {
    if (!page) return;
    const file = path.join(shotsDir, String(shots.length + 1).padStart(2, '0') + '-' + slug(name) + '.png');
    try {
      await page.screenshot({ path: file });
      shots.push(file);
    } catch (error) { /* page may be closed */ }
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
    // Wait for Vite.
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
    page.on('request', (request) => requests.push({ url: request.url(), method: request.method(), at: Date.now() }));
    page.on('response', async (response) => {
      if (response.status() < 400) return;
      let body = '';
      try { body = (await response.text()).slice(0, 240); } catch (error) { body = ''; }
      httpFailures.push({ status: response.status(), method: response.request().method(), url: response.url(), body });
    });
    await page.addInitScript(() => {
      try { window.localStorage.setItem('lantern-agent-provider-choice-v1', 'opencode'); } catch (error) { /* ignore */ }
      window.__flowSmoke = { attach: [], requests: [] };
      window.addEventListener('message', (event) => {
        const data = event.data;
        if (!data || data.source !== 'lantern-plugin' || data.type !== 'request') return;
        window.__flowSmoke.requests.push({ method: data.method, params: data.params });
        if (data.method === 'agent.attachContext') window.__flowSmoke.attach.push(data.params);
      });
    });

    const refreshFrame = () => {
      pframe = page.frames().find((frame) => frame.url().includes('/__lantern-plugin-ui/')) || null;
      return pframe;
    };
    const plugin = () => {
      const frame = refreshFrame();
      if (!frame) throw new Error('Flow canvas plugin frame is not mounted');
      return frame;
    };
    const appAttr = (name) => plugin().locator('#app').getAttribute(name);
    const countText = async () => String(await plugin().locator('#count').textContent()).replace(/\s+/g, ' ').trim();
    const savedText = async () => String(await plugin().locator('#saved-status').textContent()).replace(/\s+/g, ' ').trim();
    const toast = async () => {
      const node = plugin().locator('#toast');
      if (await node.isHidden()) return null;
      return (await node.innerText()).trim();
    };
    const waitToast = (pattern, label) => waitFor(async () => {
      const text = await toast();
      return text && pattern.test(text) ? text : null;
    }, label || ('toast ' + pattern), 6000);
    const assetFrames = (needle) => page.frames().filter((frame) => frame.url().includes('/__lantern-plugin-assets/') && frame.url().includes(needle));
    const requestCount = (needle) => requests.filter((item) => item.url.includes(needle)).length;
    const selectView = async (label, view) => {
      if (layoutMode === 'workbench') {
        await page.locator('.pg-side .pg-side-item', { hasText: label }).first().click();
      } else {
        // Agent mode hides the side-card; deliver the same panel.select event the host sidebar sends.
        await page.evaluate((id) => {
          const frame = document.querySelector('.pg-ui-frame');
          if (!frame || !frame.contentWindow) throw new Error('No plugin frame to address');
          frame.contentWindow.postMessage({ source: 'lantern-host', type: 'event', name: 'panel.select', id }, '*');
        }, view);
      }
      await waitFor(async () => (await appAttr('data-view')) === view, 'view ' + view);
    };
    const sidePanel = () => page.locator('.pg-side').innerText();
    const smokeRequests = () => page.evaluate(() => window.__flowSmoke.requests.slice());
    const smokeAttach = () => page.evaluate(() => window.__flowSmoke.attach.slice());
    const latestPanel = async () => {
      const list = await smokeRequests();
      const panels = list.filter((item) => item.method === 'surface.setPanel');
      return panels.length ? panels[panels.length - 1].params : null;
    };

    // ---------- open repo, install local plugin (project scope), open Flow canvas ----------
    await step('open throwaway repo and install flow-canvas as a project-scoped local plugin', async () => {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.welcome-wrap', { timeout: 20000 });
      await page.getByRole('button', { name: /Open folder/ }).click();
      await page.waitForSelector('#folder-path');
      await page.fill('#folder-path', repoDir);
      await page.getByRole('button', { name: /Open repository/ }).click();
      await page.waitForSelector('.rail', { timeout: 30000 });
      // First open of a repository shows the Agent reading gate; dismiss it.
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
      await page.waitForSelector('.rail button[data-rail-plugin="flow-canvas"]', { timeout: 8000 });
      const state = JSON.parse(fs.readFileSync(path.join(cwdDir, '.lantern-dev-state.json'), 'utf8'));
      const record = state.plugins.installed.find((item) => item.id === 'flow-canvas');
      assert(record, 'flow-canvas record missing from dev app state');
      assertEq(record.scope, 'project', 'installed scope');
      assertEq(record.repoPath, fs.realpathSync(repoDir), 'installed repoPath');
      await page.locator('.rail button[data-rail-plugin="flow-canvas"]').click();
      // In Workbench the surface may be collapsed to 0 width by the host layout; wait for attachment, then for the plugin's ready state.
      await page.waitForSelector('.pg-ui-surface[data-plugin-ui-state="ready"]', { state: 'attached', timeout: 15000 });
      await waitFor(async () => (await appAttr('data-state')) === 'ready', 'plugin ready', 10000);
      await shot('flow-canvas-open-workbench');
    });

    await step('sidebar Surface panel lists Canvas / Design system / Components / Revisions', async () => {
      const text = await sidePanel();
      for (const label of ['Surface', 'Canvas', 'Design system', 'Components', 'Revisions']) {
        assert(text.includes(label), 'sidebar missing "' + label + '": ' + text.replace(/\n+/g, ' | '));
      }
      const items = await page.locator('.pg-side .pg-side-item').allInnerTexts();
      assertEq(items.length, 4, 'sidebar item count');
      assert(items[0].replace(/\s+/g, ' ').trim().startsWith('Canvas'), 'first sidebar item should be Canvas: ' + items[0]);
      const panel = await waitFor(async () => {
        const model = await latestPanel();
        return model && model.sections && model.sections.length ? model : null;
      }, 'surface.setPanel model', 5000);
      assertEq(panel.sections[0].heading, 'Surface', 'panel heading');
      assertEq(panel.sections[0].items.map((item) => item.id).join(','), 'canvas,system,components,revisions', 'panel item ids');
      assertEq(panel.sections[0].items[0].active, true, 'canvas item active');
    });

    // ---------- host layout check: Workbench stage must be visible ----------
    {
      const started = Date.now();
      const name = 'workbench: Flow canvas stage is visible (host .stage-wrap layout)';
      let error = null;
      let measured = null;
      try {
        measured = await page.evaluate(() => {
          const rect = (node) => {
            if (!node) return null;
            const box = node.getBoundingClientRect();
            return [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)];
          };
          return {
            wrap: rect(document.querySelector('.stage-wrap')),
            stage: rect(document.querySelector('.stage-wrap > .stage')),
            frame: rect(document.querySelector('.pg-ui-frame')),
          };
        });
        assert(
          measured.wrap && measured.wrap[2] >= 400 && measured.frame && measured.frame[2] >= 400,
          'Flow canvas is collapsed in Workbench: .stage-wrap=' + JSON.stringify(measured.wrap) +
            ', .stage=' + JSON.stringify(measured.stage) + ', .pg-ui-frame=' + JSON.stringify(measured.frame) +
            ' (App.tsx wraps the stage in .stage-wrap, but styles.css only styles .workspace.shell-agent .stage-wrap)',
        );
      } catch (caught) {
        error = caught;
      }
      if (!error) {
        results.push({ name, ok: true, ms: Date.now() - started });
        console.log('  ok    ' + name + ' (stage ' + measured.wrap[2] + 'px, frame ' + measured.frame[2] + 'px, ' + (Date.now() - started) + 'ms)');
      } else {
        results.push({ name, ok: false, ms: Date.now() - started, error: error.message });
        console.log('  FAIL  ' + name + ' :: ' + error.message);
        await shot('fail-workbench-stage-collapsed');
        layoutMode = 'agent';
        await step('fallback: open Flow canvas in the Agent-mode Context pane', async () => {
          await page.locator('.shell-mode button', { hasText: 'Agent' }).click();
          await waitFor(async () => (await page.locator('.agent-context-toggle').count()) === 1, 'agent context toggle', 6000);
          await page.locator('.agent-context-toggle').first().click();
          await page.waitForSelector('.agent-context-tab', { timeout: 6000 });
          const flowTab = page.locator('.agent-context-tab', { hasText: 'Flow canvas' });
          if ((await flowTab.count()) === 0) throw new Error('Flow canvas tab missing from Agent context bar');
          await flowTab.first().click();
          await waitFor(async () => (await page.locator('.pg-ui-frame').count()) === 1, 'plugin frame in Agent context', 8000);
          await waitFor(async () => {
            const frame = refreshFrame();
            if (!frame) return false;
            try { return (await frame.locator('#app').getAttribute('data-state')) === 'ready'; } catch (caught) { return false; }
          }, 'plugin ready in Agent context', 10000);
          const box = await page.evaluate(() => {
            const node = document.querySelector('.pg-ui-frame');
            if (!node) return null;
            const rect = node.getBoundingClientRect();
            return [Math.round(rect.width), Math.round(rect.height)];
          });
          assert(box && box[0] >= 300 && box[1] >= 300, 'Agent context frame too small: ' + JSON.stringify(box));
          await shot('flow-canvas-open-agent-context');
        });
      }
    }

    // ---------- 1. blank project creation ----------
    await step('blank project: project.json v2, Initial project revision, .lantern/.gitignore, prefs after 350ms', async () => {
      await waitFor(() => fs.existsSync(wsPath('project.json')), 'project.json written');
      const project = readProject();
      assertEq(project.version, 2, 'project.version');
      assertEq(project.viewMode, 'design', 'project.viewMode');
      assert(Array.isArray(project.artifacts) && project.artifacts.length === 0, 'blank project should have no artifacts');
      assert(Array.isArray(project.links) && project.links.length === 0, 'blank project should have no links');
      const revs = listRevisions();
      assertEq(revs.length, 1, 'initial revision count');
      assertEq(revs[0].label, 'Initial project', 'initial revision label');
      assertEq(revs[0].snapshot.project.version, 2, 'initial revision project.version');
      const gitignore = fs.readFileSync(path.join(repoDir, '.lantern', '.gitignore'), 'utf8');
      assertEq(gitignore, '*\n', '.lantern/.gitignore content');
      const prefsFile = path.join(repoDir, '.lantern', 'plugin-data', 'flow-canvas.json');
      await waitFor(() => fs.existsSync(prefsFile), 'plugin prefs file', 2500, 50);
      const prefs = JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
      assert(prefs.prefs && prefs.prefs.viewport && Number.isFinite(prefs.prefs.viewport.zoom), 'prefs.viewport missing: ' + JSON.stringify(prefs));
      assertEq(await countText(), '0 artifacts', 'toolbar count');
      assert(await plugin().locator('#empty-canvas').isVisible(), 'empty canvas card should be visible');
    });

    // ---------- 2. + Artifact ----------
    await step('+ Artifact adds an HTML artifact with "No HTML yet" placeholder and disabled preview', async () => {
      await plugin().locator('#add-artifact').click();
      await waitFor(async () => (await plugin().locator('.artboard[data-artifact-id="new-screen-1"]').count()) === 1, 'new artboard');
      const card = plugin().locator('.artboard[data-artifact-id="new-screen-1"]');
      assertEq((await card.locator('.missing-title').innerText()).trim(), 'No HTML yet', 'placeholder title');
      assertEq((await card.locator('.missing-path').innerText()).trim(), 'artifacts/new-screen-1/index.html', 'placeholder path');
      await waitFor(async () => await plugin().locator('#preview-btn').isDisabled(), 'toolbar preview disabled while missing');
      assert(await plugin().locator('#ins-preview').isHidden(), 'inspector preview should be hidden while HTML is missing');
      await waitToast(/Added New screen 1/);
      await waitFor(() => { try { return readProject().artifacts.length === 1; } catch (error) { return false; } }, 'artifact saved');
      const artifact = readProject().artifacts[0];
      assertEq(artifact.id, 'new-screen-1', 'artifact id');
      assertEq(artifact.type, 'html', 'artifact type');
      assertEq(artifact.source, 'artifacts/new-screen-1/index.html', 'artifact source');
      assertEq(artifact.rev, 0, 'artifact rev');
      await waitFor(() => revisionLabels().includes('Added New screen 1'), 'Added revision');
      assertEq(await countText(), '1 artifact', 'toolbar count');
      await shot('artifact-added-missing-html');
    });

    // ---------- 3. external HTML + rev bump + Reload ----------
    const artifactHtml = (heading) => [
      '<!doctype html>',
      '<html lang="en"><head><meta charset="utf-8"><title>Smoke artifact</title>',
      '<link rel="stylesheet" href="../../design-system/tokens.css">',
      '<style>html,body{margin:0;height:100%}body{background:var(--bg,#101010);color:#fff;font-family:system-ui,sans-serif;display:grid;place-items:center}</style>',
      '</head><body><h1 id="marker">' + heading + '</h1></body></html>',
      '',
    ].join('\n');

    await step('external index.html + rev bump is picked up by Reload and renders the iframe', async () => {
      writeText('design-system/tokens.css', ':root { --bg: #123456; --ink: #f5f5f5; }\n');
      writeText('artifacts/new-screen-1/index.html', artifactHtml('Hello Flow Smoke'));
      const project = readProject();
      project.artifacts[0].rev = 1;
      // Wait for a poll read of project.json so the next poll is ~3s away; then write + Reload immediately.
      const before = requestCount('/__lantern/plugin_workspace_read_text');
      await waitFor(() => requestCount('/__lantern/plugin_workspace_read_text') > before, 'poll tick', 5000, 50);
      writeProject(project);
      await plugin().locator('#reload-btn').click();
      await waitFor(async () => (await plugin().locator('.artboard[data-artifact-id="new-screen-1"] iframe.artifact-frame').count()) === 1, 'artifact iframe', 8000);
      const src = await plugin().locator('.artboard[data-artifact-id="new-screen-1"] iframe.artifact-frame').getAttribute('src');
      assert(/artifacts\/new-screen-1\/index\.html\?rev=1&/.test(src), 'iframe src should carry rev=1: ' + src);
      await waitFor(async () => {
        const frames = assetFrames('artifacts/new-screen-1/index.html');
        for (const candidate of frames) {
          try {
            if ((await candidate.locator('#marker').innerText()) === 'Hello Flow Smoke') return true;
          } catch (error) { /* navigating */ }
        }
        return false;
      }, 'artifact frame content', 8000);
      assertEq(await plugin().locator('.artboard[data-artifact-id="new-screen-1"] .html-missing').count(), 0, 'missing placeholder should be gone');
      const labels = revisionLabels();
      assert(labels.includes('Reloaded project.json') || labels.includes('External update'), 'expected a reload/external revision, got ' + JSON.stringify(labels));
      const toastText = await toast();
      assert(toastText && /reloaded|updated/i.test(toastText), 'expected reload toast, got ' + JSON.stringify(toastText));
      await shot('artifact-rendered');
    });

    // ---------- 3b. mandatory visual review ----------
    await step('changed mobile HTML is captured to previews/ and sent back as a mandatory visual review', async () => {
      const fakeLog = path.join(tempRoot, 'fake-acp.log');
      const project = readProject();
      project.artifacts[0].width = 390;
      project.artifacts[0].height = 844;
      project.artifacts[0].device = 'iphone';
      project.artifacts[0].rev = 2;
      writeText('artifacts/new-screen-1/index.html', artifactHtml('Hello Flow Smoke'));
      writeProject(project);
      await plugin().locator('#reload-btn').click();
      const capture = await waitFor(async () => {
        const list = await smokeRequests();
        return list.find((item) => item.method === 'workspace.captureHtml' && item.params.output === 'previews/new-screen-1.png' && item.params.width === 390 && item.params.height === 844) || null;
      }, 'workspace.captureHtml request for the mobile artifact', 8000);
      assertEq(capture.params.source, 'artifacts/new-screen-1/index.html', 'capture source');
      await waitFor(() => fs.existsSync(wsPath('previews/new-screen-1.png')), 'captured preview file', 6000);
      const png = fs.readFileSync(wsPath('previews/new-screen-1.png'));
      assert(png.length > 8 && png[0] === 0x89 && png[1] === 0x50 && png[2] === 0x4e && png[3] === 0x47, 'preview should be a PNG');
      const review = await waitFor(async () => {
        const list = await smokeRequests();
        const found = list.filter((item) => item.method === 'agent.requestVisualReview' && Array.isArray(item.params.items) && item.params.items.some((entry) => entry.image === 'previews/new-screen-1.png' && entry.width === 390 && entry.height === 844));
        return found.length ? found[found.length - 1].params : null;
      }, 'agent.requestVisualReview request', 8000);
      const item = review.items.find((entry) => entry.image === 'previews/new-screen-1.png');
      assertEq(item.kind, 'artifact', 'review item kind');
      assertEq(item.device, 'iphone', 'review item device');
      assertEq(item.source, 'artifacts/new-screen-1/index.html', 'review item source');
      assertEq(item.report && item.report.viewport, '390×844', 'review report viewport');
      await waitToast(/Visual review requested from the Agent/);
      await waitFor(async () => (await page.locator('.agent-msg-command', { hasText: 'Visual review · automatic' }).count()) > 0, 'automatic visual review turn in the transcript', 10000);
      const reviewPrompts = () => {
        if (!fs.existsSync(fakeLog)) return [];
        const prompts = [];
        for (const line of fs.readFileSync(fakeLog, 'utf8').split(String.fromCharCode(10))) {
          if (!line.trim()) continue;
          try {
            const entry = JSON.parse(line);
            const message = entry && entry.dir === 'in' ? entry.msg : null;
            if (message && message.method === 'session/prompt' && message.params && Array.isArray(message.params.prompt)) {
              prompts.push(message.params.prompt.map((block) => (block && block.text) || '').join(''));
            }
          } catch (error) { /* ignore partial log lines */ }
        }
        return prompts;
      };
      const reviewPrompt = await waitFor(() => {
        return reviewPrompts().find((text) => text.includes('[Lantern visual review · automatic') && text.includes('Frame: 390×844 · iPhone shell · screenshot: previews/new-screen-1.png')) || null;
      }, 'visual review prompt delivered to the provider', 10000);
      assert(reviewPrompt.includes('Mobile safe area: keep the top 47 px clear of content'), 'review prompt should include the mobile safe area note');
      assert(/tap targets under 44 px: 0/.test(reviewPrompt), 'review prompt should include the simulated render report');
      assert(/Open every screenshot below with your image-reading tool/.test(reviewPrompt), 'review prompt should require looking at the screenshot');
      await shot('visual-review-requested');
    });

    // ---------- 4. full preview modal ----------
    const ensurePreviewClosed = async () => {
      try {
        await plugin().evaluate(() => {
          const layer = document.getElementById('preview-layer');
          if (layer && !layer.hidden) {
            const close = document.getElementById('preview-close');
            if (close) close.click();
          }
        });
        await waitFor(async () => await plugin().locator('#preview-layer').isHidden(), 'preview cleaned up', 4000);
      } catch (error) { /* cleanup is best effort */ }
    };

    await step('full preview is modal: background inert, preview renders, Escape closes and restores focus', async () => {
      try {
        const card = plugin().locator('.artboard[data-artifact-id="new-screen-1"]');
        await card.locator('.card-label').click();
        await waitFor(async () => (await plugin().locator('#inspector').isVisible()) && (await plugin().locator('#ins-title').innerText()).trim() === 'New screen 1', 'inspector for New screen 1');
        assert(!(await plugin().locator('#preview-btn').isDisabled()), 'preview button should be enabled once HTML exists');
        await plugin().locator('#preview-btn').click();
        await waitFor(async () => await plugin().locator('#preview-layer').isVisible(), 'preview layer visible');
        assertEq((await plugin().locator('#preview-title').innerText()).trim(), 'New screen 1', 'preview title');
        const inert = await plugin().evaluate(() => {
          const root = document.getElementById('app');
          const layer = document.getElementById('preview-layer');
          return Array.from(root.children).filter((node) => node !== layer).map((node) => ({ id: node.id || node.className, inert: node.hasAttribute('inert') }));
        });
        assert(inert.length >= 3, 'expected toolbar/stage/toast siblings, got ' + JSON.stringify(inert));
        for (const item of inert) assert(item.inert, 'background sibling should be inert while preview is open: ' + JSON.stringify(item));
        assertEq(await plugin().evaluate(() => document.activeElement && document.activeElement.id), 'preview-close', 'initial preview focus');
        const previewMarker = plugin().frameLocator('#preview-frame').locator('#marker');
        await waitFor(async () => {
          try { return (await previewMarker.innerText()).trim() === 'Hello Flow Smoke'; } catch (error) { return false; }
        }, 'preview iframe content', 8000);
        // Fit mode must scale the 1440x900 artifact inside the preview body and keep it centered.
        const fitBox = await plugin().evaluate(() => {
          const box = (node) => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
          return { body: box(document.querySelector('.preview-body')), art: box(document.querySelector('.preview-art')), viewport: window.innerWidth };
        });
        const artCenter = (fitBox.art.left + fitBox.art.right) / 2;
        const bodyCenter = (fitBox.body.left + fitBox.body.right) / 2;
        const inside = fitBox.art.left >= fitBox.body.left - 1 && fitBox.art.right <= fitBox.body.right + 1 &&
          fitBox.art.top >= fitBox.body.top - 1 && fitBox.art.bottom <= fitBox.body.bottom + 1;
        await shot('full-preview-modal');
        assert(Math.abs(artCenter - bodyCenter) <= 2 && inside, 'full preview Fit must center and fit the artifact inside .preview-body (scaled art is offset/clipped): ' + JSON.stringify(fitBox));
        await page.keyboard.press('Escape');
        await waitFor(async () => await plugin().locator('#preview-layer').isHidden(), 'preview closed');
        const after = await plugin().evaluate(() => {
          const root = document.getElementById('app');
          return {
            active: document.activeElement && document.activeElement.id,
            inert: Array.from(root.children).filter((node) => node.hasAttribute('inert')).map((node) => node.id || node.className),
          };
        });
        assertEq(after.inert.length, 0, 'inert attributes left behind: ' + JSON.stringify(after.inert));
        assertEq(after.active, 'preview-btn', 'focus should return to the opener');
      } finally {
        await ensurePreviewClosed();
      }
    });

    await step('full preview focus trap cycles Fit -> 100% -> Close -> wrap and never reaches host buttons', async () => {
      try {
        await plugin().locator('#preview-btn').click();
        await waitFor(async () => await plugin().locator('#preview-layer').isVisible(), 'preview layer visible again');
        const frameTabIndex = await plugin().locator('#preview-frame').getAttribute('tabindex');
        assertEq(frameTabIndex, '-1', 'preview iframe should be removed from the Tab order (tabindex=-1)');
        const readFocus = () => plugin().evaluate(() => {
          const active = document.activeElement;
          const layer = document.getElementById('preview-layer');
          return { id: active ? (active.id || active.tagName) : 'none', inside: Boolean(active && layer.contains(active)) };
        });
        const focusTrail = [await readFocus()];
        for (let i = 0; i < 5; i += 1) {
          await page.keyboard.press('Tab');
          await sleep(70);
          focusTrail.push(await readFocus());
        }
        for (let i = 0; i < 2; i += 1) {
          await page.keyboard.press('Shift+Tab');
          await sleep(70);
          focusTrail.push(await readFocus());
        }
        const hostActive = await page.evaluate(() => {
          const node = document.activeElement;
          return node ? (node.id || node.getAttribute('aria-label') || node.tagName) : 'none';
        });
        const ids = focusTrail.map((item) => item.id);
        const expected = ['preview-close', 'preview-fit', 'preview-actual', 'preview-close', 'preview-fit', 'preview-actual', 'preview-fit', 'preview-close'];
        assert(focusTrail.every((item) => item.inside), 'Tab left the preview dialog (host focus: ' + hostActive + '): ' + JSON.stringify(focusTrail));
        assertEq(ids.join(' -> '), expected.join(' -> '), 'preview Tab cycle (host focus: ' + hostActive + ')');
      } finally {
        await ensurePreviewClosed();
      }
    });

    // ---------- 5. duplicate, drag, rename, delete confirm ----------
    await step('Duplicate creates a shared-source copy, drag moves it, rename updates inspector, delete needs confirm', async () => {
      await plugin().locator('#ins-duplicate').click();
      await waitFor(async () => (await plugin().locator('.artboard[data-artifact-id="new-screen-1-copy"]').count()) === 1, 'copy artboard');
      await waitToast(/Duplicated New screen 1 copy/);
      await waitFor(() => readProject().artifacts.length === 2, 'copy saved');
      let project = readProject();
      const original = project.artifacts.find((item) => item.id === 'new-screen-1');
      let copy = project.artifacts.find((item) => item.id === 'new-screen-1-copy');
      assert(copy, 'copy missing from project.json');
      assertEq(copy.title, 'New screen 1 copy', 'copy title');
      assertEq(copy.source, original.source, 'copy should share the source');
      assertEq(copy.rev, original.rev, 'copy rev');
      assertEq(copy.x, original.x + 32, 'copy x offset');
      assertEq(copy.y, original.y + 32, 'copy y offset');
      assertEq((await plugin().locator('#ins-title').innerText()).trim(), 'New screen 1 copy', 'inspector should show the copy');
      assertEq(await plugin().locator('.artboard[data-artifact-id="new-screen-1-copy"] iframe.artifact-frame').count(), 1, 'copy should render an iframe (shared source exists)');
      // Drag the copy by its label.
      const label = plugin().locator('.artboard[data-artifact-id="new-screen-1-copy"] .card-label');
      const box = await label.boundingBox();
      assert(box, 'copy label has no bounding box');
      const startX = box.x + box.width / 2;
      const startY = box.y + box.height / 2;
      const zoom = await plugin().evaluate(() => {
        const match = /scale\(([0-9.]+)\)/.exec(document.getElementById('world').style.transform);
        return match ? Number(match[1]) : 1;
      });
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX + 30, startY + 20, { steps: 5 });
      await page.mouse.move(startX + 60, startY + 40, { steps: 5 });
      await page.mouse.up();
      await waitFor(() => {
        try {
          const moved = readProject().artifacts.find((item) => item.id === 'new-screen-1-copy');
          return moved.x === copy.x + Math.round(60 / zoom) && moved.y === copy.y + Math.round(40 / zoom);
        } catch (error) { return false; }
      }, 'drag persisted', 6000);
      await waitFor(() => revisionLabels().some((text) => /^Moved New screen 1 copy/.test(text || '')), 'Moved revision');
      project = readProject();
      copy = project.artifacts.find((item) => item.id === 'new-screen-1-copy');
      assertEq(copy.x, original.x + 32 + Math.round(60 / zoom), 'copy x after drag');
      assertEq(copy.y, original.y + 32 + Math.round(40 / zoom), 'copy y after drag');
      // Rename via inspector.
      await plugin().locator('#ins-title-input').fill('Landing copy');
      await plugin().locator('#ins-rename-btn').click();
      await waitFor(() => readProject().artifacts.some((item) => item.id === 'new-screen-1-copy' && item.title === 'Landing copy'), 'rename saved');
      await waitToast(/Renamed artifact to Landing copy/);
      await waitFor(() => revisionLabels().includes('Renamed artifact to Landing copy'), 'Renamed revision');
      assertEq((await plugin().locator('#ins-title').innerText()).trim(), 'Landing copy', 'inspector title after rename');
      // Delete confirm: Escape cancels, then confirm deletes.
      await plugin().locator('#ins-delete').click();
      await waitFor(async () => await plugin().locator('#ins-confirm').isVisible(), 'delete confirm visible');
      assert(/Delete "Landing copy"\?/.test(await plugin().locator('#ins-confirm-text').innerText()), 'confirm text: ' + await plugin().locator('#ins-confirm-text').innerText());
      await page.keyboard.press('Escape');
      await waitFor(async () => await plugin().locator('#ins-confirm').isHidden(), 'delete confirm cancelled');
      assert(readProject().artifacts.some((item) => item.id === 'new-screen-1-copy'), 'Escape must not delete the artifact');
      await plugin().locator('#ins-delete').click();
      await waitFor(async () => await plugin().locator('#ins-confirm').isVisible(), 'delete confirm visible again');
      await plugin().locator('#ins-confirm-delete').click();
      await waitFor(() => !readProject().artifacts.some((item) => item.id === 'new-screen-1-copy'), 'copy deleted from project.json');
      await waitToast(/Deleted Landing copy/);
      await waitFor(() => revisionLabels().includes('Deleted Landing copy'), 'Deleted revision');
      assertEq(readProject().artifacts.length, 1, 'artifact count after delete');
      assertEq(await plugin().locator('.artboard').count(), 1, 'artboard count after delete');
      await shot('after-duplicate-drag-rename-delete');
    });

    // ---------- 6. wireframe (Wireframe view only) + Ask Agent to design ----------
    await step('wireframes live only in Wireframe view; Ask Agent to design lives in the inspector and asks for a NEW HTML artifact', async () => {
      await plugin().locator('#mode-seg button[data-mode="wireframe"]').click();
      await waitFor(async () => (await appAttr('data-viewmode')) === 'wireframe', 'wireframe view mode');
      await waitFor(() => readProject().viewMode === 'wireframe', 'viewMode saved');
      await plugin().locator('#add-artifact').click();
      await waitFor(async () => (await plugin().locator('.artboard[data-artifact-id="new-screen-2"]').count()) === 1, 'wireframe artboard');
      const wireCard = plugin().locator('.artboard[data-artifact-id="new-screen-2"]');
      assertEq(await wireCard.locator('.wire-page').count(), 1, 'wireframe page should render');
      assertEq(await wireCard.locator('.el').count(), 5, 'wireframe element count');
      await waitFor(() => readProject().artifacts.some((item) => item.id === 'new-screen-2' && item.type === 'wireframe'), 'wireframe saved');
      const wire = readProject().artifacts.find((item) => item.id === 'new-screen-2');
      assertEq(wire.elements.length, 5, 'wireframe elements in project.json');
      assertEq(wire.elements[1].text, 'What this screen is for', 'wireframe heading text');
      await shot('wireframe-starter');
      // Design view shows HTML designs only: the wireframe disappears and no CTA placeholder card remains.
      await plugin().locator('#mode-seg button[data-mode="design"]').click();
      await waitFor(async () => (await appAttr('data-viewmode')) === 'design', 'design view mode');
      await waitFor(async () => (await plugin().locator('.artboard[data-artifact-id="new-screen-2"]').count()) === 0, 'wireframe hidden in Design view');
      assertEq(await plugin().locator('.artboard').count(), 1, 'Design view artboard count (HTML only)');
      assertEq(await plugin().locator('.cta-page').count(), 0, 'no wireframe CTA placeholder card in Design view');
      assert(await plugin().locator('#empty-canvas').isHidden(), 'empty canvas hint stays hidden while an HTML artifact is visible');
      assert(await plugin().locator('#inspector').isHidden(), 'wireframe selection is cleared when Design view hides it');
      // Wireframe view brings it back; selecting it shows Ask Agent to design in the inspector.
      await plugin().locator('#mode-seg button[data-mode="wireframe"]').click();
      await waitFor(async () => (await appAttr('data-viewmode')) === 'wireframe', 'wireframe view mode again');
      await waitFor(async () => (await wireCard.count()) === 1 && (await wireCard.locator('.wire-page').count()) === 1, 'wireframe artboard back in Wireframe view');
      await wireCard.locator('.card-label').click();
      await waitFor(async () => (await plugin().locator('#inspector').isVisible()) && (await plugin().locator('#ins-title').innerText()).trim() === 'New screen 2', 'wireframe inspector');
      const designButton = plugin().locator('#ins-design');
      await waitFor(async () => (await designButton.count()) === 1 && (await designButton.isVisible()), 'Ask Agent to design in wireframe inspector');
      assertEq((await designButton.innerText()).trim(), 'Ask Agent to design →', 'design button label');
      // Fit must reserve room for the floating inspector so the selected wireframe stays fully visible.
      await plugin().locator('#zoom-fit').click();
      await sleep(250);
      const inspectorOverlaps = await plugin().evaluate(() => {
        const inspector = document.getElementById('inspector');
        const artboard = document.querySelector('.artboard[data-artifact-id="new-screen-2"]');
        if (!inspector || inspector.hidden || !artboard) return false;
        const a = inspector.getBoundingClientRect();
        const b = artboard.getBoundingClientRect();
        return !(b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom);
      });
      if (inspectorOverlaps) {
        results.push({ name: 'fitView reserves room for the inspector (rightmost artifact not covered)', ok: false, error: 'inspector overlay overlaps the selected wireframe artboard after Fit' });
        console.log('  FAIL  fitView reserves room for the inspector (rightmost artifact not covered)');
        await shot('fail-inspector-overlap');
      } else {
        results.push({ name: 'fitView reserves room for the inspector (rightmost artifact not covered)', ok: true });
        console.log('  ok    fitView reserves room for the inspector (rightmost artifact not covered)');
      }
      await designButton.click();
      const attach = await waitFor(async () => {
        const list = await smokeAttach();
        return list.find((item) => item && item.key === 'new-screen-2:artifact') || null;
      }, 'agent.attachContext request', 6000);
      assertEq(attach.label, 'New screen 2 · Wireframe', 'attached label');
      const text = attach.text;
      assert(/keep this wireframe artifact as it is and design a NEW HTML artifact from it/i.test(text), 'context should ask for a NEW HTML artifact and keep the wireframe: ' + text.slice(0, 240));
      assert(/Create a new artifact id with its own source folder artifacts\/<new-id>\/index\.html/.test(text), 'context should ask for a new artifact folder');
      assert(/Do not convert or remove the wireframe\./.test(text), 'context should say not to convert/remove the wireframe');
      assert(/Wireframe artifact: "New screen 2" \(id: new-screen-2, type: wireframe/.test(text), 'context should identify the wireframe artifact');
      assert(/\[heading\]: What this screen is for/.test(text), 'context should list wireframe elements');
      await waitToast(/Wireframe sent to the Agent/);
      // Host composer shows the attached context chip and the wireframe stays untouched on disk.
      await waitFor(async () => (await page.locator('.agent-attached-chip').count()) > 0, 'agent attached chip in host composer', 6000);
      const chip = (await page.locator('.agent-attached-chip').first().innerText()).replace(/\s+/g, ' ').trim();
      assert(/New screen 2 · Wireframe/.test(chip), 'host composer chip: ' + chip);
      const after = readProject();
      const kept = after.artifacts.find((item) => item.id === 'new-screen-2');
      assert(kept && kept.type === 'wireframe' && kept.elements.length === 5, 'wireframe artifact must stay unchanged');
      assertEq(after.artifacts.length, 2, 'artifact count after Ask Agent to design');
      await shot('wireframe-design-request-attached');
    });
    await step('nested wireframe card renders readable text, panels, rows, kv rows and link; nested selection works', async () => {
      await plugin().locator('#mode-seg button[data-mode="wireframe"]').click();
      await waitFor(async () => (await appAttr('data-viewmode')) === 'wireframe', 'wireframe view for rich card');
      const richCard = {
        id: 'rich-card', title: 'Rich card', type: 'wireframe', x: 1760, y: 120, width: 620, height: 640,
        elements: [
          { id: 'rc-eyebrow', kind: 'eyebrow', text: 'Proposal A · Recommended' },
          { id: 'rc-title', kind: 'heading', text: 'Context Dock' },
          { id: 'rc-lead', kind: 'body', text: 'One capsule, one set of tabs: Agent, Layers, Activity.' },
          { id: 'rc-mock', kind: 'panel', children: [
            { id: 'rc-cols', kind: 'row', children: [
              { id: 'rc-col-nav', kind: 'panel', tone: 'accent', children: [
                { id: 'rc-nav-label', kind: 'eyebrow', text: 'Agent' },
                { id: 'rc-nav-card', kind: 'card', text: 'Draft' },
              ] },
              { id: 'rc-col-main', kind: 'panel', children: [
                { id: 'rc-main-label', kind: 'eyebrow', text: 'Layers' },
                { id: 'rc-main-card', kind: 'card', text: 'Current zone' },
                { id: 'rc-main-button', kind: 'button', text: 'Apply' },
              ] },
            ] },
            { id: 'rc-dock', kind: 'kv', label: 'Dock', text: '372-404px right column on every section; the page keeps its own scroll.' },
            { id: 'rc-header', kind: 'kv', label: 'Header', text: 'One capsule, one set of tabs: Agent, Layers, Activity.' },
          ] },
          { id: 'rc-meta-row', kind: 'row', children: [
            { id: 'rc-meta-left', kind: 'caption', text: 'Dock' },
            { id: 'rc-meta-right', kind: 'caption', text: 'Right', align: 'right' },
          ] },
          { id: 'rc-link', kind: 'link', text: 'Open Proposal A' },
        ],
      };
      const baseProject = readProject();
      const beforePoll = requestCount('/__lantern/plugin_workspace_read_text');
      await waitFor(() => requestCount('/__lantern/plugin_workspace_read_text') > beforePoll, 'poll tick before rich card', 5000, 50);
      const richProject = Object.assign({}, baseProject, { viewMode: 'wireframe', artifacts: [richCard] });
      writeProject(richProject);
      await plugin().locator('#reload-btn').click();
      const rich = plugin().locator('.artboard[data-artifact-id="rich-card"]');
      await waitFor(async () => (await rich.locator('.wire-page').count()) === 1, 'rich card rendered', 8000);
      await plugin().locator('#zoom-fit').click();
      await sleep(300);
      assertEq(await rich.locator('.el').count(), 18, 'rich card nested element count');
      assertEq((await rich.locator('.wf-heading').innerText()).trim(), 'Context Dock', 'readable heading text');
      assert((await rich.locator('.wf-eyebrow').first().textContent()).includes('Proposal A · Recommended'), 'readable eyebrow');
      assertEq(await rich.locator('.wf-panel.wf-accent').count(), 1, 'accent panel');
      assertEq(await rich.locator('.wf-panel').count(), 3, 'nested panel count (mock + two columns)');
      assertEq(await rich.locator('.wf-row').count(), 2, 'row count (mock columns + metadata row)');
      assertEq(await rich.locator('.wf-kv').count(), 2, 'kv row count');
      const kvText = await rich.locator('.wf-kv').first().textContent();
      assert(kvText.includes('Dock') && kvText.includes('372-404px'), 'kv row text');
      assertEq((await rich.locator('.wf-button').innerText()).trim(), 'Apply', 'button text');
      assert((await rich.locator('.wf-link').textContent()).includes('Open Proposal A'), 'link text');
      assertEq((await rich.locator('.wf-caption[data-align="right"]').count()), 1, 'right-aligned caption');
      const pageBg = await rich.locator('.wire-page').evaluate((node) => getComputedStyle(node).backgroundColor);
      assertEq(pageBg, 'rgb(11, 13, 17)', 'wireframe page is dark');
      await rich.locator('[data-element-id="rc-main-button"]').click();
      await waitFor(async () => (await rich.locator('.el.selected[data-element-id="rc-main-button"]').count()) === 1, 'nested element selection', 4000);
      const title = (await plugin().locator('#ins-title').innerText()).trim();
      assertEq(title, 'Button', 'nested element inspector title');
      await shot('wireframe-rich-card');
      // Restore the original project (Design view) so later steps keep their artifacts and counts.
      writeProject(Object.assign({}, baseProject, { viewMode: 'design' }));
      await plugin().locator('#reload-btn').click();
      await waitFor(async () => (await plugin().locator('.artboard[data-artifact-id="rich-card"]').count()) === 0, 'rich card removed', 8000);
      await waitFor(async () => (await appAttr('data-viewmode')) === 'design', 'design view after rich card');
    });
    await step('empty Design system asks the Agent to interview first before writing tokens', async () => {
      await selectView('Design system', 'system');
      await waitFor(async () => (await plugin().locator('#system-view .studio-empty').count()) === 1, 'empty design system state', 6000);
      const empty = plugin().locator('#system-view .studio-empty');
      const copy = (await empty.innerText()).replace(/\s+/g, ' ').trim();
      assert(/No design system yet/.test(copy), 'empty DS title: ' + copy);
      assert(/first asks whether you want a short interview/i.test(copy), 'empty DS copy should mention the interview: ' + copy);
      const ask = empty.locator('[data-action="ds-ask"]');
      assertEq((await ask.innerText()).trim(), 'Ask Agent to set up the design system →', 'DS ask label');
      await ask.click();
      const attach = await waitFor(async () => {
        const list = await smokeAttach();
        return list.find((item) => item && item.label === 'Design system') || null;
      }, 'design system agent context', 6000);
      const text = String(attach.text || '');
      assert(/^Request: no design system exists yet/i.test(text), 'DS context should start from an empty system: ' + text.slice(0, 160));
      assert(/do not write design-system\/tokens\.json or design-system\/tokens\.css yet/i.test(text), 'DS context should forbid writing before consent');
      assert(/clickable options plus a free-text Other/i.test(text), 'DS context should require clickable options + Other');
      assert(/3-round interview/i.test(text), 'DS context should describe the structured interview');
      assert(/before the user answers/i.test(text), 'DS context should wait for the user answer');
      await waitToast(/Context sent to the Agent composer/);
      await shot('design-system-empty-interview-request');
      // Return to Canvas before the catalog step writes tokens.json externally.
      await selectView('Canvas', 'canvas');
    });

    // ---------- 7. design system ----------
    const tokensJson = {
      name: 'Smoke DS',
      description: 'Tokens for the browser smoke.',
      colors: [
        { name: 'bg', role: 'page background', value: '#123456' },
        { name: 'ink', role: 'body text', value: '#f5f5f5' },
      ],
      typography: {
        families: [{ name: 'Sans', stack: 'Inter, system-ui, sans-serif' }],
        scale: [{ name: 'Body', size: '16px', weight: 400, lineHeight: 1.5, family: 'Sans' }],
      },
      spacing: [{ name: 'sm', value: '8px' }, { name: 'md', value: '16px' }],
      radii: [{ name: 'card', value: '8px' }],
      shadows: [{ name: 'pop', value: '0 8px 24px rgba(0,0,0,.3)' }],
      motion: [{ name: 'fast', value: '120ms ease' }],
    };
    const tokensCss = (bg) => ':root { --bg: ' + bg + '; --ink: #f5f5f5; }\n';

    await step('Design system view renders the catalog; poll keeps DOM and focus; tokens.css edit reloads canvas frames', async () => {
      writeText('design-system/tokens.json', JSON.stringify(tokensJson, null, 2) + '\n');
      await selectView('Design system', 'system');
      await waitFor(async () => {
        const title = plugin().locator('#system-view .studio-title');
        return (await title.count()) === 1 && (await title.innerText()).trim() === 'Smoke DS';
      }, 'design system rendered', 8000);
      assertEq((await plugin().locator('#system-view .studio-title').innerText()).trim(), 'Smoke DS', 'design system title');
      assertEq(await plugin().locator('#system-view .ds-section').count(), 7, 'design system sections');
      assertEq(await plugin().locator('#system-view .ds-color').count(), 2, 'color tokens');
      assertEq(await plugin().locator('#system-view .ds-type-row').count(), 1, 'type scale rows');
      assertEq(await plugin().locator('#system-view .ds-bar-row').count(), 2, 'spacing bars');
      assertEq(await plugin().locator('#system-view .ds-tile').count(), 3, 'radii/shadows/motion tiles');
      assertEq(await countText(), '9 tokens', 'toolbar token count');
      const panel = await latestPanel();
      const systemItem = panel.sections[0].items.find((item) => item.id === 'system');
      assertEq(systemItem.count, 9, 'panel token count');
      // Mark the rendered DOM and focus a control; a poll tick must not rebuild either.
      await plugin().evaluate(() => {
        const scroll = document.querySelector('#system-view .studio-scroll');
        scroll.dataset.smokeMark = 'keep';
        const button = document.querySelector('#system-view .studio-btn[data-action="ds-send"]');
        button.focus();
      });
      const revsBefore = listRevisions().length;
      const reqBefore = requestCount('/__lantern/plugin_workspace_read_text');
      await waitFor(() => requestCount('/__lantern/plugin_workspace_read_text') > reqBefore, 'design system poll tick', 6000, 100);
      await sleep(350);
      const stable = await plugin().evaluate(() => ({
        mark: document.querySelector('#system-view .studio-scroll') ? document.querySelector('#system-view .studio-scroll').dataset.smokeMark : null,
        active: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.action : null,
      }));
      assertEq(stable.mark, 'keep', 'design system DOM was rebuilt by poll');
      assertEq(stable.active, 'ds-send', 'focus was lost during poll');
      assertEq(listRevisions().length, revsBefore, 'first load and poll must not create revisions');
      await shot('design-system');
      // Edit tokens.css while in the Design system view; the poll records one "Updated design system" revision.
      writeText('design-system/tokens.css', tokensCss('#654321'));
      await waitFor(() => revisionLabels().includes('Updated design system'), 'Updated design system revision', 7000);
      // Return to Canvas: the next poll sees the new tokens.css hash and reloads the artifact frame.
      const indexBefore = requestCount('artifacts/new-screen-1/index.html');
      await selectView('Canvas', 'canvas');
      await waitFor(async () => {
        const frames = assetFrames('artifacts/new-screen-1/index.html');
        for (const candidate of frames) {
          try {
            const bg = await candidate.evaluate(() => getComputedStyle(document.body).backgroundColor);
            if (bg === 'rgb(101, 67, 33)') return true;
          } catch (error) { /* navigating */ }
        }
        return false;
      }, 'artifact frame reloaded with new tokens.css', 9000, 150);
      assert(requestCount('artifacts/new-screen-1/index.html') > indexBefore, 'artifact index.html should be re-requested after tokens.css change');
      assertEq(await plugin().locator('.artboard[data-artifact-id="new-screen-1"] iframe.artifact-frame').count(), 1, 'artifact iframe should still be mounted');
      await shot('canvas-after-tokens-edit');
    });

    // ---------- 8. components ----------
    const componentsIndex = {
      components: [
        {
          id: 'button',
          name: 'Button',
          description: 'Primary action',
          chosen: 'primary',
          variants: [
            { id: 'primary', label: 'Primary', file: 'components/button/primary.html' },
            { id: 'ghost', label: 'Ghost', file: 'components/button/ghost.html' },
          ],
        },
        {
          id: 'badge',
          name: 'Badge',
          description: 'Status pill',
          chosen: 'soft',
          variants: [
            { id: 'soft', label: 'Soft', file: 'components/badge/soft.html' },
            { id: 'solid', label: 'Solid', file: 'components/badge/solid.html' },
          ],
        },
      ],
    };
    const variantHtml = (label, color) => [
      '<!doctype html><html lang="en"><head><meta charset="utf-8">',
      '<link rel="stylesheet" href="../../design-system/tokens.css">',
      '<style>html,body{margin:0;height:100%;display:grid;place-items:center;background:var(--bg,#111);color:#fff;font-family:system-ui,sans-serif}',
      'span{padding:8px 14px;border-radius:8px;background:' + color + '}</style></head>',
      '<body><span id="variant-label">' + label + '</span></body></html>',
      '',
    ].join('\n');

    await step('Components view: focus/hover does not reload iframes; choosing a variant writes chosen with exactly one revision and no follow-up', async () => {
      writeText('components/index.json', JSON.stringify(componentsIndex, null, 2) + '\n');
      writeText('components/button/primary.html', variantHtml('Primary button', '#2f5fb3'));
      writeText('components/button/ghost.html', variantHtml('Ghost button', '#333333'));
      writeText('components/badge/soft.html', variantHtml('Soft badge', '#225544'));
      writeText('components/badge/solid.html', variantHtml('Solid badge', '#884422'));
      const revsBeforeEnter = listRevisions().length;
      await selectView('Components', 'components');
      await waitFor(async () => (await plugin().locator('.comp-card').count()) === 2, 'component cards', 8000);
      assertEq(await countText(), '2 components', 'toolbar component count');
      assertEq((await plugin().locator('.comp-card[data-component-id="button"] .comp-chosen').innerText()).trim(), 'Chosen · Primary', 'initial chosen chip');
      // Each card renders one iframe for its focused variant: Button/Primary and Badge/Soft.
      const variantLabels = ['Primary button', 'Soft badge'];
      const componentFrameTexts = async () => {
        const frames = page.frames().filter((frame) => frame.url().includes('/__lantern-plugin-assets/') && frame.url().includes('/components/'));
        const seen = [];
        for (const frame of frames) {
          try { seen.push((await frame.locator('#variant-label').innerText()).trim()); } catch (error) { /* navigating */ }
        }
        return seen;
      };
      await waitFor(async () => {
        const seen = await componentFrameTexts();
        return seen.length === 2 && variantLabels.every((label) => seen.includes(label));
      }, 'component variant iframes', 9000, 150);
      assertEq(listRevisions().length, revsBeforeEnter, 'first Components load must not create revisions');
      // Tag iframe nodes so a rebuild is detectable, then hover/focus variants and wait through a poll tick.
      await plugin().evaluate(() => {
        document.querySelectorAll('.comp-preview iframe').forEach((node, index) => { node.dataset.smokeId = 'iframe-' + index; });
        document.querySelector('.comp-card[data-component-id="badge"] .comp-variant[data-variant="solid"]').focus();
      });
      const reqBefore = requestCount('/__lantern/plugin_workspace_read_text');
      const componentRequestsBefore = requestCount('/components/');
      const revsBefore = listRevisions().length;
      await plugin().locator('.comp-card[data-component-id="button"] .comp-variant[data-variant="ghost"]').hover();
      await plugin().locator('.comp-card[data-component-id="badge"] .comp-variant[data-variant="solid"]').hover();
      await plugin().evaluate(() => {
        document.querySelector('.comp-card[data-component-id="badge"] .comp-variant[data-variant="solid"]').focus();
      });
      await waitFor(() => requestCount('/__lantern/plugin_workspace_read_text') > reqBefore, 'components poll tick', 6000, 100);
      await sleep(350);
      const stable = await plugin().evaluate(() => ({
        ids: Array.from(document.querySelectorAll('.comp-preview iframe')).map((node) => node.dataset.smokeId || null),
        active: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.variant : null,
        focusedVariant: document.querySelector('.comp-card[data-component-id="badge"] .comp-variant.on') ? document.querySelector('.comp-card[data-component-id="badge"] .comp-variant.on').dataset.variant : null,
      }));
      assertEq(stable.ids.length, 2, 'component iframe count');
      assert(stable.ids.every((id) => id && id.startsWith('iframe-')), 'component iframes were rebuilt by poll/hover: ' + JSON.stringify(stable.ids));
      assertEq(stable.active, 'solid', 'focus on variant button was lost');
      assertEq(stable.focusedVariant, 'soft', 'hover/focus must not change the focused variant');
      assertEq(requestCount('/components/'), componentRequestsBefore, 'hover/focus/poll must not reload component iframes');
      assertEq(listRevisions().length, revsBefore, 'hover/focus/poll must not create revisions');
      // Focus the Ghost variant of Button: preview switches to Ghost, nothing is saved yet.
      await plugin().locator('.comp-card[data-component-id="button"] .comp-variant[data-variant="ghost"]').click();
      await waitFor(async () => (await plugin().locator('.comp-card[data-component-id="button"] .comp-variant.on').getAttribute('data-variant')) === 'ghost', 'ghost focused');
      await waitFor(async () => (await componentFrameTexts()).includes('Ghost button'), 'Ghost preview iframe loaded', 6000, 150);
      assertEq((await plugin().locator('.comp-card[data-component-id="button"] .comp-chosen').innerText()).trim(), 'Chosen · Primary', 'focusing must not change chosen');
      assertEq(JSON.parse(readText('components/index.json')).components[0].chosen, 'primary', 'index.json chosen after focus');
      assertEq(listRevisions().length, revsBefore, 'focusing a variant must not create a revision');
      assert(!(await plugin().locator('.comp-card[data-component-id="button"] [data-action="comp-choose"]').isDisabled()), 'Use this variant should be enabled for a non-chosen variant');
      // Choose it.
      const badgeRequestsBefore = requestCount('/components/badge/');
      const buttonRequestsBefore = requestCount('/components/button/');
      await plugin().locator('.comp-card[data-component-id="button"] [data-action="comp-choose"]').click();
      await waitFor(() => JSON.parse(readText('components/index.json')).components[0].chosen === 'ghost', 'chosen written to index.json', 6000);
      await waitToast(/Chosen variant · Button · Ghost/);
      await waitFor(() => revisionLabels().some((label) => /^Chosen variant: Button · Ghost/.test(label || '')), 'Chosen variant revision', 6000);
      await waitFor(async () => (await plugin().locator('.comp-card[data-component-id="button"] .comp-chosen').innerText()).trim() === 'Chosen · Ghost', 'chosen chip updated');
      assert(await plugin().locator('.comp-card[data-component-id="button"] [data-action="comp-choose"]').isDisabled(), 'Use this variant should be disabled once chosen');
      assertEq(await plugin().locator('.comp-card[data-component-id="button"] .comp-variant[data-variant="ghost"] .tick').count(), 1, 'tick should move to Ghost');
      assertEq(await plugin().locator('.comp-card[data-component-id="button"] .comp-variant[data-variant="primary"] .tick').count(), 0, 'tick should leave Primary');
      assertEq(requestCount('/components/badge/'), badgeRequestsBefore, 'choosing Button must not reload Badge iframes');
      assertEq(requestCount('/components/button/'), buttonRequestsBefore, 'choosing the already-focused variant must not reload Button iframes');
      const chosenRevs = listRevisions().filter((rev) => /^Chosen variant/.test(rev.label || ''));
      assertEq(chosenRevs.length, 1, 'exactly one Chosen variant revision');
      const revsAfterChoose = listRevisions().length;
      // Wait past a full poll tick (3s) plus margin: no follow-up "Updated components" revision.
      await sleep(4600);
      const labelsAfter = revisionLabels();
      assert(!labelsAfter.some((label) => /^Updated components/.test(label || '')), 'spurious "Updated components" revision after choosing: ' + JSON.stringify(labelsAfter));
      assertEq(listRevisions().length, revsAfterChoose, 'revision count after waiting >4s');
      assertEq(JSON.parse(readText('components/index.json')).components[0].chosen, 'ghost', 'index.json chosen after wait');
      assertEq((await plugin().locator('.comp-card[data-component-id="button"] .comp-chosen').innerText()).trim(), 'Chosen · Ghost', 'chosen chip after wait');
      await shot('components-chosen');
    });

    // ---------- 9. revisions ----------
    await step('Revisions view lists revisions, Restore is single-flight, bad copyPath entries are rejected', async () => {
      await selectView('Revisions', 'revisions');
      await waitFor(async () => (await plugin().locator('.rev-row').count()) >= 5, 'revision rows', 8000);
      const labels = await plugin().locator('.rev-row .rev-info b').allInnerTexts();
      for (const expected of ['Initial project', 'Added New screen 1', 'Chosen variant: Button · Ghost']) {
        assert(labels.some((label) => label.trim().startsWith(expected)), 'revision list missing "' + expected + '": ' + JSON.stringify(labels));
      }
      const total = listRevisions().length;
      assertEq(await countText(), total + ' revisions', 'toolbar revision count');
      // Bad copyPath revision: valid project, but a file copy path that escapes revision-files/<base>/<relPath>.
      const current = readProject();
      const badCopy = { at: Date.now(), label: 'Bad copy path', project: current, files: { 'artifacts/new-screen-1/index.html': 'revision-files/zzzzzzzzz-001-bad/../../project.json' } };
      writeText('revisions/zzzzzzzzz-002-bad-copy-path.json', JSON.stringify(badCopy, null, 2) + '\n');
      const badRel = { at: Date.now(), label: 'Bad rel path', project: current, files: { '../project.json': 'revision-files/zzzzzzzzz-001-bad/../project.json' } };
      writeText('revisions/zzzzzzzzz-001-bad-rel-path.json', JSON.stringify(badRel, null, 2) + '\n');
      await plugin().locator('#rev-refresh').click();
      await waitFor(async () => (await plugin().locator('.rev-row').count()) === total + 2, 'bad revisions listed', 6000);
      const projectBefore = readText('project.json');
      const revsBefore = listRevisions().length;
      for (const bad of ['revisions/zzzzzzzzz-002-bad-copy-path.json', 'revisions/zzzzzzzzz-001-bad-rel-path.json']) {
        await plugin().locator('button[data-restore="' + bad + '"]').click();
        const message = await waitToast(/invalid file list and cannot be restored/, 'bad revision toast for ' + bad);
        assert(/invalid file list/.test(message), 'unexpected toast: ' + message);
        // Wait until the restore attempt has settled (buttons re-enabled) before checking the next one.
        await waitFor(async () => {
          const label = await plugin().locator('button[data-restore="' + bad + '"]').innerText().catch(() => '');
          return label.trim() === 'Restore';
        }, 'restore button re-enabled after rejection', 4000);
        assertEq(readText('project.json'), projectBefore, 'project.json must not change after rejected restore');
        assertEq(listRevisions().length, revsBefore, 'rejected restore must not create revisions');
        assertEq(await appAttr('data-view'), 'revisions', 'rejected restore must stay in Revisions view');
      }
      // Toast is visible in the Revisions view (outside the canvas, not clipped); measure in plugin-viewport coordinates.
      const toastBox = await plugin().evaluate(() => {
        const node = document.getElementById('toast');
        const box = node.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height, vw: window.innerWidth, vh: window.innerHeight, hidden: node.hidden };
      });
      assert(!toastBox.hidden && toastBox.width > 0 && toastBox.x >= 0 && toastBox.y >= 0 && toastBox.x + toastBox.width <= toastBox.vw && toastBox.y + toastBox.height <= toastBox.vh, 'toast should be inside the plugin viewport in Revisions view: ' + JSON.stringify(toastBox));
      // Restore "Added New screen 1" (the revision with exactly one artifact) with a double click to prove single-flight.
      const target = listRevisions().find((rev) => rev.label === 'Added New screen 1');
      assert(target, 'Added New screen 1 revision not found');
      const beforeRestore = listRevisions().length;
      await plugin().evaluate((revPath) => {
        const button = document.querySelector('button[data-restore="' + revPath + '"]');
        button.click();
        button.click();
      }, target.path);
      await waitFor(async () => (await appAttr('data-view')) === 'canvas', 'restore returns to canvas', 10000);
      await waitToast(/Restored revision · saved as a new revision/, 'restore toast');
      await waitFor(() => listRevisions().some((rev) => rev.label === 'Restored Added New screen 1'), 'restored revision', 6000);
      await sleep(500);
      const afterRestore = listRevisions();
      assertEq(afterRestore.length, beforeRestore + 1, 'single-flight restore should add exactly one revision');
      assertEq(afterRestore.filter((rev) => rev.label === 'Restored Added New screen 1').length, 1, 'one Restored revision');
      const restored = readProject();
      assertEq(restored.artifacts.length, 1, 'restored artifact count');
      assertEq(restored.artifacts[0].id, 'new-screen-1', 'restored artifact id');
      assertEq(restored.artifacts[0].rev, 0, 'restored artifact rev');
      assertEq(restored.viewMode, 'design', 'restored viewMode');
      await waitFor(async () => (await plugin().locator('.artboard').count()) === 1, 'canvas shows restored artifact');
      await waitFor(async () => (await plugin().locator('.artboard[data-artifact-id="new-screen-1"] iframe.artifact-frame').count()) === 1, 'restored artifact iframe');
      // Toast in Design system view: trigger "Send to Agent" and check the toast is visible inside the viewport.
      await selectView('Design system', 'system');
      await waitFor(async () => (await plugin().locator('#system-view .studio-title').count()) === 1, 'design system rendered again');
      await plugin().locator('#system-view .studio-btn[data-action="ds-send"]').click();
      await waitToast(/Context sent to the Agent composer/, 'design system toast');
      const dsToastBox = await plugin().evaluate(() => {
        const node = document.getElementById('toast');
        const box = node.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height, vw: window.innerWidth, vh: window.innerHeight, hidden: node.hidden };
      });
      assert(!dsToastBox.hidden && dsToastBox.width > 0 && dsToastBox.x >= 0 && dsToastBox.y >= 0 && dsToastBox.x + dsToastBox.width <= dsToastBox.vw && dsToastBox.y + dsToastBox.height <= dsToastBox.vh, 'toast should be visible in Design system view: ' + JSON.stringify(dsToastBox));
      await shot('design-system-toast');
      await selectView('Canvas', 'canvas');
    });

    // ---------- 10. conflict guard (extra) ----------
    await step('conflict guard: external project.json edit makes the next local save show Conflict and keep disk content', async () => {
      const before = requestCount('/__lantern/plugin_workspace_read_text');
      await waitFor(() => requestCount('/__lantern/plugin_workspace_read_text') > before, 'poll tick before conflict', 5000, 50);
      const external = readProject();
      external.title = 'Edited on disk';
      writeProject(external);
      // Local action right after the external write: duplicate the artifact.
      await plugin().locator('.artboard[data-artifact-id="new-screen-1"] .card-label').click();
      await waitFor(async () => await plugin().locator('#inspector').isVisible(), 'inspector visible');
      await plugin().locator('#ins-duplicate').click();
      const saved = await waitFor(async () => {
        const text = await savedText();
        return /conflict/i.test(text) ? text : null;
      }, 'conflict indicator', 6000);
      assert(/Conflict/.test(saved), 'saved status should show conflict: ' + saved);
      assert(await plugin().locator('#saved-wrap').evaluate((node) => node.classList.contains('conflict')), 'saved indicator should carry the conflict class');
      const conflictToast = await waitToast(/changed on disk/, 'conflict toast');
      assert(/Reload/.test(conflictToast), 'conflict toast should mention Reload: ' + conflictToast);
      const disk = readProject();
      assertEq(disk.title, 'Edited on disk', 'external project.json must not be overwritten');
      assertEq(disk.artifacts.length, 1, 'conflicting save must not add the duplicate to disk');
      await shot('conflict-indicator');
      // Reload picks up the disk version and clears the conflict.
      await plugin().locator('#reload-btn').click();
      await waitFor(async () => (await savedText()) === 'Revision saved', 'reload clears conflict', 8000);
      assertEq(readProject().title, 'Edited on disk', 'reloaded project title');
      assertEq(await plugin().locator('.artboard').count(), 1, 'reloaded canvas should show one artifact');
    });

    // ---------- 11. responsive toolbar ----------
    await step('toolbar responsive rules hold at narrow widths', async () => {
      if (layoutMode === 'workbench') {
        // Close the agent dock if it is open so the plugin iframe gets the width.
        const closeAgent = page.locator('.dock-toggle[aria-pressed="true"]');
        if (await closeAgent.count()) {
          await closeAgent.first().click();
          await sleep(300);
        }
      }
      const measure = () => plugin().evaluate(() => {
        const bar = document.querySelector('.bar');
        const style = (selector) => {
          const node = document.querySelector(selector);
          return node ? getComputedStyle(node).display : null;
        };
        const rect = (selector) => {
          const node = document.querySelector(selector);
          if (!node) return null;
          const box = node.getBoundingClientRect();
          return { left: box.left, right: box.right, width: box.width };
        };
        return {
          width: window.innerWidth,
          height: window.innerHeight,
          savedText: style('.saved-text'),
          previewText: style('#preview-btn .btn-text'),
          previewWidth: rect('#preview-btn') ? rect('#preview-btn').width : null,
          segText: style('.seg button .seg-text'),
          countWord: style('.count .count-word'),
          addText: style('#add-artifact .btn-text'),
          addWidth: rect('#add-artifact') ? rect('#add-artifact').width : null,
          barGap: getComputedStyle(bar).gap,
          barOverflow: bar.scrollWidth - bar.clientWidth,
          brandLeft: rect('.brand') ? rect('.brand').left : null,
          addRight: rect('#add-artifact') ? rect('#add-artifact').right : null,
          reloadRight: rect('#reload-btn') ? rect('#reload-btn').right : null,
          modeVisible: !document.getElementById('mode-seg').hidden,
        };
      });
      const check = (m) => {
        if (m.width <= 900) assertEq(m.savedText, 'none', 'saved text hidden at ' + m.width);
        if (m.width <= 820) {
          assertEq(m.previewText, 'none', 'preview label hidden at ' + m.width);
          assert(Math.abs(m.previewWidth - 28) < 1.5, 'preview button should be 28px at ' + m.width + ', got ' + m.previewWidth);
        }
        if (m.width <= 720) {
          assertEq(m.segText, 'none', 'mode labels hidden at ' + m.width);
          assertEq(m.countWord, 'none', 'count word hidden at ' + m.width);
          assertEq(m.addText, 'none', 'add label hidden at ' + m.width);
          assert(Math.abs(m.addWidth - 28) < 1.5, 'add button should be 28px at ' + m.width + ', got ' + m.addWidth);
          assertEq(m.barGap, '7px', 'bar gap at ' + m.width);
        }
        assert(m.barOverflow <= 1, 'toolbar overflows horizontally at ' + m.width + ' by ' + m.barOverflow + 'px');
        assert(m.brandLeft !== null && m.brandLeft >= -0.5, 'brand clipped at ' + m.width + ': left=' + m.brandLeft);
        assert(m.addRight !== null && m.addRight <= m.width + 0.5, 'add button clipped at ' + m.width + ': right=' + m.addRight);
        assert(m.reloadRight !== null && m.reloadRight <= m.width + 0.5, 'reload button clipped at ' + m.width + ': right=' + m.reloadRight);
        assert(m.modeVisible, 'mode segmented control should be visible at ' + m.width);
      };
      const seen = [];
      const hostWidths = layoutMode === 'agent' ? [1440, 1200, 1050, 960] : [1440, 1220, 1140, 1060, 1024, 980, 940];
      for (const hostWidth of hostWidths) {
        await page.setViewportSize({ width: hostWidth, height: 860 });
        await sleep(450);
        const m = await measure();
        seen.push({ hostWidth, pluginWidth: m.width });
        check(m);
        if (m.width <= 720 && hostWidth < 1000) break;
      }
      const widths = seen.map((item) => item.pluginWidth);
      assert(widths.some((w) => w <= 720), 'never reached the <=720px toolbar breakpoint: ' + JSON.stringify(seen));
      if (layoutMode === 'workbench') assert(widths.some((w) => w > 900), 'workbench test should include a desktop-width toolbar: ' + JSON.stringify(seen));
      await shot('toolbar-narrow');
      await page.setViewportSize({ width: 1440, height: 900 });
      await sleep(400);
    });

    // ---------- 12. desktop-width preview Fit (extra) ----------
    await step('desktop-width full preview Fit is centered and fully visible', async () => {
      if (layoutMode === 'agent') {
        // Agent context stays narrow; the Fit check above already covered its width.
        const width = await plugin().evaluate(() => window.innerWidth);
        console.log('        skipped: Agent context width is ' + width + 'px (covered by the modal Fit check)');
        return;
      }
      const width = await plugin().evaluate(() => window.innerWidth);
      assert(width >= 900, 'expected a desktop-width workbench iframe with the agent dock closed, got ' + width);
      await plugin().locator('.artboard[data-artifact-id="new-screen-1"] .card-label').click();
      await waitFor(async () => await plugin().locator('#inspector').isVisible(), 'inspector visible for preview');
      await plugin().locator('#preview-btn').click();
      await waitFor(async () => await plugin().locator('#preview-layer').isVisible(), 'preview layer visible at desktop width');
      const fitBox = await plugin().evaluate(() => {
        const box = (node) => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
        return { body: box(document.querySelector('.preview-body')), art: box(document.querySelector('.preview-art')), viewport: window.innerWidth };
      });
      const artCenter = (fitBox.art.left + fitBox.art.right) / 2;
      const bodyCenter = (fitBox.body.left + fitBox.body.right) / 2;
      const inside = fitBox.art.left >= fitBox.body.left - 1 && fitBox.art.right <= fitBox.body.right + 1 &&
        fitBox.art.top >= fitBox.body.top - 1 && fitBox.art.bottom <= fitBox.body.bottom + 1;
      await shot('full-preview-desktop-fit');
      await page.keyboard.press('Escape');
      await waitFor(async () => await plugin().locator('#preview-layer').isHidden(), 'desktop preview closed');
      assert(Math.abs(artCenter - bodyCenter) <= 2 && inside, 'desktop Fit must center and fit the artifact: ' + JSON.stringify(fitBox));
    });

    // ---------- 12b. Design view vs wireframe-only / mixed projects ----------
    await step('Design view hides wireframes; a wireframe-only project offers Switch to Wireframe; Fit and links ignore hidden wireframes', async () => {
      const savedProject = readProject();
      const onlyWire = {
        version: 2, title: 'Wire only', viewMode: 'design', links: [],
        artifacts: [{
          id: 'only-wire', title: 'Only wire', type: 'wireframe', x: 80, y: 120, width: 390, height: 844,
          elements: [{ id: 'ow-heading', kind: 'heading', text: 'Just a wireframe' }],
        }],
      };
      writeProject(onlyWire);
      await plugin().locator('#reload-btn').click();
      await waitFor(async () => (await appAttr('data-viewmode')) === 'design' && (await plugin().locator('#empty-card-wireframes').isVisible()), 'wireframe-only Design view hint', 8000);
      assertEq(await plugin().locator('.artboard').count(), 0, 'no artboard in Design view when only wireframes exist');
      assert(await plugin().locator('#empty-card-blank').isHidden(), 'blank-project card hidden when wireframes exist');
      assertEq((await plugin().locator('#count').textContent()).replace(/\s+/g, ' ').trim(), '1 artifact', 'count pill still counts hidden wireframes');
      assert(await plugin().locator('#preview-btn').isDisabled(), 'Preview disabled with no HTML artifact');
      const hintText = (await plugin().locator('#empty-card-wireframes').innerText()).replace(/\s+/g, ' ').trim();
      assert(/Only wireframes here/.test(hintText) && /Switch to Wireframe/.test(hintText), 'wireframe-only hint copy: ' + hintText);
      await shot('wireframe-only-design-hint');
      await plugin().locator('#empty-switch-wireframe').click();
      await waitFor(async () => (await appAttr('data-viewmode')) === 'wireframe', 'switched to Wireframe view from hint');
      await waitFor(() => readProject().viewMode === 'wireframe', 'viewMode wireframe saved');
      await waitFor(async () => (await plugin().locator('.artboard[data-artifact-id="only-wire"]').count()) === 1, 'wireframe shown after switch');
      assert(await plugin().locator('#empty-canvas').isHidden(), 'empty hint hidden in Wireframe view');
      // Mixed project in Design view: only the existing HTML artifact is visible/selectable; links to hidden wireframes are not drawn.
      const mixed = {
        version: 2, title: 'Mixed', viewMode: 'design',
        artifacts: [savedProject.artifacts[0], {
          id: 'mixed-wire', title: 'Mixed wire', type: 'wireframe', x: 2600, y: 2400, width: 390, height: 844,
          elements: [{ id: 'mw-heading', kind: 'heading', text: 'Hidden wireframe' }],
        }],
        links: [{ from: savedProject.artifacts[0].id, to: 'mixed-wire', label: 'to wire' }],
      };
      writeProject(mixed);
      await plugin().locator('#reload-btn').click();
      await waitFor(async () => (await plugin().locator('.artboard').count()) === 1, 'mixed project renders one artboard in Design view', 8000);
      assertEq(await plugin().locator('.artboard[data-artifact-id="mixed-wire"]').count(), 0, 'hidden wireframe not rendered in Design view');
      assertEq(await plugin().locator('#wires path[marker-end]').count(), 0, 'links to hidden wireframes are not drawn');
      await plugin().locator('#zoom-fit').click();
      await sleep(250);
      const visibleInCanvas = await plugin().evaluate(() => {
        const view = document.getElementById('canvas-view').getBoundingClientRect();
        const art = document.querySelector('.artboard').getBoundingClientRect();
        return art.left >= view.left - 1 && art.right <= view.right + 1 && art.top >= view.top - 1 && art.bottom <= view.bottom + 1;
      });
      assert(visibleInCanvas, 'Fit frames the visible HTML artifact, ignoring the far-away hidden wireframe');
      await plugin().locator('#mode-seg button[data-mode="wireframe"]').click();
      await waitFor(async () => (await plugin().locator('.artboard').count()) === 2, 'Wireframe view shows both artifacts');
      assertEq(await plugin().locator('#wires path[marker-end]').count(), 1, 'link drawn in Wireframe view where both endpoints are visible');
      // Restore the original project for the remaining steps.
      writeProject(savedProject);
      await plugin().locator('#reload-btn').click();
      await waitFor(async () => (await appAttr('data-viewmode')) === 'design' && readProject().title === savedProject.title, 'original project restored', 8000);
      await waitFor(async () => (await plugin().locator('.artboard').count()) === 1, 'restored Design view shows one HTML artifact');
    });

    // ---------- console / page errors ----------
    await step('no unexpected console errors, page errors or failed asset requests', async () => {
      assertEq(pageErrors.length, 0, 'page errors: ' + JSON.stringify(pageErrors));
      // Known dev-bridge noise: the plugin probes optional workspace files (project.json before init,
      // tokens.css on every poll, components/index.json, folder listings for artifacts/design-system/components)
      // and the dev bridge answers "not found" with HTTP 500, which Chromium logs as a console error.
      const knownBodies = /"(File not found: (project\.json|design-system\/tokens\.css|design-system\/tokens\.json|components\/index\.json|revisions\/[^"]+)|Folder not found: (artifacts(\/[^"]*)?|design-system|components|revisions))"/;
      const isKnownMissingOptional = (item) => (item.url.endsWith('/__lantern/plugin_workspace_read_text') || item.url.endsWith('/__lantern/plugin_workspace_files')) && knownBodies.test(item.body);
      const unexpectedHttp = httpFailures.filter((item) => !isKnownMissingOptional(item));
      assertEq(unexpectedHttp.length, 0, 'unexpected failed requests: ' + JSON.stringify(unexpectedHttp.slice(0, 6)));
      const knownConsole = consoleErrors.filter((item) => item.type === 'error' && /Failed to load resource: the server responded with a status of 500/.test(item.text) && (item.url.endsWith('/__lantern/plugin_workspace_read_text') || item.url.endsWith('/__lantern/plugin_workspace_files')));
      const unexpectedConsole = consoleErrors.filter((item) => !knownConsole.includes(item));
      assertEq(unexpectedConsole.length, 0, 'unexpected console errors/warnings: ' + JSON.stringify(unexpectedConsole.slice(0, 8)));
      const assetFailures = httpFailures.filter((item) => item.url.includes('/__lantern-plugin-assets/'));
      assertEq(assetFailures.length, 0, 'failed asset loads: ' + JSON.stringify(assetFailures.slice(0, 6)));
      const traversal = httpFailures.filter((item) => /outside|traversal|invalid workspace asset/i.test(item.body));
      assertEq(traversal.length, 0, 'traversal errors: ' + JSON.stringify(traversal.slice(0, 6)));
      if (knownConsole.length) {
        console.log('        note: ' + knownConsole.length + ' dev-bridge HTTP 500 console error(s) from probing missing optional workspace files (not plugin failures)');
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
    console.log('\nFlow canvas smoke: ' + (results.length - failed.length) + '/' + results.length + ' checks passed (layout: ' + layoutMode + ')');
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
