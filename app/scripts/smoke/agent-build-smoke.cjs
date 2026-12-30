#!/usr/bin/env node
'use strict';

/*
 * Agent Plan/Build, subagent sessions and ACP question-card browser smoke.
 *
 * Starts Vite with a fake OpenCode ACP server (scripts/smoke/fake-opencode-acp.py)
 * in a throwaway working directory and git repository, then drives the real
 * Agent dock UI through Playwright:
 *   - client capabilities advertise form elicitation + subagents
 *   - repo chat starts in Plan and Build is always selectable (no grant gate)
 *   - Build allows repo edits/shell/web; Plan rejects them; subagent children inherit scope
 *   - OpenCode _meta child sessions and standard ACP subagent_update sessions render as cards
 *   - ACP form questions render an interactive card (validation, options, custom answer,
 *     decline, cancel, child attribution, Stop cancellation)
 *
 * Usage: node scripts/smoke/agent-build-smoke.cjs [--keep] [--headed]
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
  execFileSync('git', ['-c', 'user.name=Agent Smoke', '-c', 'user.email=smoke@example.invalid', ...args], { cwd, stdio: 'ignore' });
}

async function main() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-agent-smoke-'));
  const cwdDir = path.join(tempRoot, 'cwd');
  const repoDir = path.join(tempRoot, 'repo');
  const shotsDir = path.join(tempRoot, 'shots');
  const acpLog = path.join(tempRoot, 'fake-acp.jsonl');
  active.tempRoot = tempRoot;
  fs.mkdirSync(cwdDir, { recursive: true });
  fs.mkdirSync(repoDir, { recursive: true });
  fs.mkdirSync(shotsDir, { recursive: true });
  git(repoDir, ['init', '-q']);
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Agent smoke repo\n', 'utf8');
  git(repoDir, ['add', 'README.md']);
  git(repoDir, ['commit', '-qm', 'Initial commit']);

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

  const readLog = () => {
    if (!fs.existsSync(acpLog)) return [];
    return fs.readFileSync(acpLog, 'utf8').split('\n').filter(Boolean).map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean);
  };
  const logLen = () => readLog().length;
  const incomingSince = (index) => readLog().slice(index).filter((entry) => entry.dir === 'in').map((entry) => entry.msg);
  const waitIncoming = (index, predicate, label, timeout = 8000) => waitFor(
    () => incomingSince(index).find(predicate) || null,
    label,
    timeout,
  );
  const permissionOutcome = (entries, id) => {
    const match = entries.find((entry) => entry && entry.id === id && entry.result && entry.result.outcome);
    return match ? match.result.outcome.optionId : null;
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

    const modeButton = () => page.locator('.agent-panel .agent-tool-btn.mode');
    const input = () => page.locator('.agent-panel .agent-input');
    const card = () => page.locator('.agent-question-dock .agent-question-card');
    const composer = () => page.locator('.agent-panel .agent-composer');
    const cardAction = (action) => card().locator('[data-question-action="' + action + '"]');
    const waitQuestionFocus = () => waitFor(async () => await page.evaluate(() => Boolean(document.activeElement && document.activeElement.closest('.agent-question-dock'))), 'focus inside question dock', 4000);
    const openMode = async () => {
      await modeButton().click();
      await page.waitForSelector('.agent-composer-pop[aria-label="Session mode"]', { timeout: 4000 });
    };
    const chooseMode = async (label, logIndex) => {
      await openMode();
      const popover = page.locator('.agent-composer-pop[aria-label="Session mode"]');
      const item = popover.locator('.agent-pop-item', { hasText: label }).first();
      assert(!(await item.isDisabled()), 'mode ' + label + ' should be enabled');
      await item.click();
      await waitFor(async () => (await modeButton().innerText()).trim() === label, 'mode button ' + label, 5000);
      await waitIncoming(logIndex, (message) => message.method === 'session/set_mode' && message.params && message.params.modeId === label.toLowerCase(), 'session/set_mode ' + label, 6000);
    };
    const sendPrompt = async (text) => {
      await input().fill(text);
      await input().press('Enter');
    };
    const waitText = (text, label, timeout = 9000) => waitFor(async () => {
      const content = await page.locator('.agent-transcript').innerText();
      return content.includes(text) ? content : null;
    }, label || ('transcript text ' + text), timeout);

    await step('open throwaway repo and Agent dock shows OpenCode', async () => {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.welcome-wrap', { timeout: 20000 });
      await page.getByRole('button', { name: /Open folder/ }).click();
      await page.waitForSelector('#folder-path');
      await page.fill('#folder-path', repoDir);
      await page.getByRole('button', { name: /Open repository/ }).click();
      await page.waitForSelector('.rail', { timeout: 30000 });
      await sleep(700);
      if (await page.locator('#rf-explore').count()) {
        await page.locator('#rf-explore').click();
        await waitFor(async () => (await page.locator('#reading-layer').count()) === 0, 'reading layer closed', 6000);
      }
      if (!(await modeButton().isVisible().catch(() => false))) {
        const toggle = page.locator('button[aria-label="Open agent panel"]');
        if (await toggle.count()) await toggle.click();
      }
      await page.waitForSelector('.agent-panel .agent-tool-btn.mode', { state: 'visible', timeout: 12000 });
      await waitFor(async () => (await page.locator('.agent-panel .agent-provider').innerText()).includes('OpenCode'), 'OpenCode provider ready', 12000);
      await waitIncoming(0, (message) => message.method === 'session/new', 'session/new', 10000);
      await shot('repo-open-agent-panel');
    });

    await step('initialize advertises form elicitation + subagents and Plan is default with Build always selectable', async () => {
      const initialize = readLog().find((entry) => entry.dir === 'in' && entry.msg && entry.msg.method === 'initialize');
      assert(initialize, 'fake provider never received initialize');
      const caps = initialize.msg.params.clientCapabilities;
      assert(caps && caps.elicitation && caps.elicitation.form, 'initialize missing elicitation.form: ' + JSON.stringify(caps));
      assert(caps && caps.subagents && typeof caps.subagents === 'object', 'initialize missing subagents: ' + JSON.stringify(caps));
      assertEq((await modeButton().innerText()).trim(), 'Plan', 'default mode in repository chat');
      await openMode();
      const popover = page.locator('.agent-composer-pop[aria-label="Session mode"]');
      const popoverText = await popover.innerText();
      assert(popoverText.includes('Build'), 'mode popover should list Build');
      assert(!/Grant a writable folder/i.test(popoverText), 'mode popover must not ask for a folder grant: ' + popoverText);
      const build = popover.locator('.agent-pop-item', { hasText: 'Build' }).first();
      assert(!(await build.isDisabled()), 'Build must always be enabled');
      assert(popoverText.includes('inside this repository'), 'repo scope should be named in Build copy: ' + popoverText);
      await build.click();
      await waitFor(async () => (await modeButton().innerText()).trim() === 'Build', 'Build mode applied', 5000);
      await waitIncoming(0, (message) => message.method === 'session/set_mode' && message.params && message.params.modeId === 'build', 'session/set_mode build', 6000);
      await shot('mode-build-repo');
    });

    await step('Build renders OpenCode _meta child sessions and standard ACP subagents with inherited permissions', async () => {
      const start = logLen();
      await sendPrompt('SUBAGENT_TEST');
      await waitText('Subagents done.', 'subagent turn finished');
      await waitFor(async () => (await page.locator('.agent-subagent-card').count()) >= 2, 'two subagent cards', 5000);
      const transcript = await page.locator('.agent-transcript').innerText();
      assert(transcript.includes('Explore child'), 'OpenCode child card missing: ' + transcript);
      assert(transcript.includes('Review child'), 'standard ACP child card missing');
      assert(transcript.includes('Custom child working.'), 'OpenCode child message missing');
      assert(transcript.includes('Standard child reviewing.'), 'standard child message missing');
      assert(transcript.includes('From parent: Review the README'), 'session_message should appear inside the child transcript');
      const traceHeads = page.locator('.agent-subagent-card .agent-activity-head');
      const nestedCount = await traceHeads.count();
      assert(nestedCount >= 2, 'nested activity traces should render inside subagent cards: ' + nestedCount);
      for (let index = 0; index < nestedCount; index += 1) {
        if ((await traceHeads.nth(index).getAttribute('aria-expanded')) === 'false') await traceHeads.nth(index).click();
      }
      await waitFor(async () => {
        const text = await page.locator('.agent-transcript').innerText();
        return text.includes('Explore child: Read file') && text.includes('README.md') && text.includes('Reviewing the README carefully.');
      }, 'expanded nested traces show child tools and thought', 4000);
      const expandedTranscript = await page.locator('.agent-transcript').innerText();
      assert(expandedTranscript.includes('1 read · thinking'), 'standard child trace should summarize thought + read');
      assert(expandedTranscript.includes('3 lines'), 'child read output line count missing');
      const allowedRows = await page.locator('.agent-permission-row.allowed').allInnerTexts();
      const deniedRows = await page.locator('.agent-permission-row.denied').allInnerTexts();
      assert(allowedRows.some((text) => text.includes('Run shell in child') && text.includes('Shell allowed in Build')), 'child shell should be allowed in repository Build: ' + JSON.stringify(allowedRows));
      assert(allowedRows.some((text) => text.includes('Edit README.md') && text.includes('Write allowed')), 'child repo edit should be allowed in Build');
      assert(allowedRows.some((text) => text.includes('Fetch URL') && text.includes('Web access allowed')), 'child web fetch should be allowed in Build');
      assert(deniedRows.some((text) => text.includes('Edit outside repo')), 'out-of-repo child edit should be denied: ' + JSON.stringify(deniedRows));
      await waitFor(() => {
        const entries = incomingSince(start);
        return [9001, 9002, 9003, 9004, 9005].every((id) => permissionOutcome(entries, id));
      }, 'Build permission responses', 6000);
      const entries = incomingSince(start);
      assertEq(permissionOutcome(entries, 9001), 'once', 'child shell permission');
      assertEq(permissionOutcome(entries, 9005), 'once', 'child web permission');
      assertEq(permissionOutcome(entries, 9002), 'once', 'child repo edit permission');
      assertEq(permissionOutcome(entries, 9003), 'reject', 'child out-of-repo edit permission');
      assertEq(permissionOutcome(entries, 9004), 'once', 'standard child web permission');
      await shot('subagents-build');
    });

    await step('Plan rejects edits, shell and web for subagent children while staying selectable', async () => {
      const modeStart = logLen();
      await chooseMode('Plan', modeStart);
      const start = logLen();
      await sendPrompt('SUBAGENT_TEST');
      await waitFor(() => {
        const entries = incomingSince(start);
        return [9001, 9002, 9003, 9004, 9005].every((id) => permissionOutcome(entries, id));
      }, 'Plan permission responses', 8000);
      const entries = incomingSince(start);
      for (const id of [9001, 9002, 9003, 9004, 9005]) {
        assertEq(permissionOutcome(entries, id), 'reject', 'Plan permission response for request ' + id);
      }
      await waitFor(async () => (await page.locator('.agent-send-btn.stop').count()) === 0, 'plan turn finished', 4000);
      await waitFor(async () => {
        const denied = await page.locator('.agent-permission-row.denied').allInnerTexts();
        return denied.some((text) => text.includes('Run shell in child') && text.includes('read-only phase'))
          && denied.some((text) => text.includes('Edit README.md') && text.includes('read-only phase'));
      }, 'Plan denied permission rows in child cards', 5000);
      const cards = page.locator('.agent-subagent-card');
      assert((await cards.count()) >= 2, 'subagent cards should stay visible after Plan run');
      await shot('subagents-plan-readonly');
    });

    await step('question dock replaces the composer, validates choices and sends option + custom answer', async () => {
      const modeStart = logLen();
      await chooseMode('Build', modeStart);
      const start = logLen();
      await sendPrompt('ASK_QUESTION');
      await waitFor(async () => (await card().count()) === 1, 'question card visible', 8000);
      assertEq(await composer().count(), 0, 'composer must be hidden while a question is pending');
      assertEq(await page.locator('.agent-panel .agent-input').count(), 0, 'composer textarea must not be rendered under the question');
      assertEq((await card().locator('.agent-question-header-title').innerText()).trim(), 'Question', 'question header title');
      assertEq(await card().locator('.agent-question-seg').count(), 0, 'single question shows no progress ticks');
      const cardText = await card().innerText();
      assert(cardText.includes('Which package manager'), 'question message missing: ' + cardText);
      assert(cardText.includes('Package manager') && cardText.includes('Pick the package manager'), 'question title/description missing: ' + cardText);
      assert(cardText.includes('Bun') && cardText.includes('npm'), 'choice labels missing');
      const submit = cardAction('submit');
      assert(await submit.isDisabled(), 'Submit should wait for the required choice');
      await card().locator('label', { hasText: 'npm' }).locator('input[type="radio"]').check();
      await card().locator('.agent-question-custom-input').fill('pnpm');
      assertEq(await card().locator('.agent-question-custom-option').getAttribute('data-picked'), 'true', 'custom answer row should show as picked');
      await waitFor(async () => !(await submit.isDisabled()), 'Submit enabled after answering', 3000);
      assertEq(await submit.getAttribute('aria-keyshortcuts'), 'Meta+Enter Control+Enter', 'submit keyboard shortcut');
      assert((await submit.getAttribute('title') || '').includes('⏎'), 'submit tooltip shows the keyboard shortcut');
      await shot('question-card');
      await submit.click();
      const answer = await waitIncoming(start, (message) => message.id === 7001 && message.result && message.result.action === 'accept', 'elicitation accept response', 8000);
      assertEq(answer.result.content.pm, 'npm', 'selected option in content');
      assertEq(answer.result.content.pm_custom, 'pnpm', 'custom answer in content');
      await waitText('Answer: {"pm": "npm", "pm_custom": "pnpm"}', 'answer echoed by agent');
      await waitFor(async () => (await card().count()) === 0, 'question card cleared', 5000);
      await waitFor(async () => (await composer().count()) === 1, 'composer returns after the question', 4000);
      const transcript = await page.locator('.agent-transcript').innerText();
      assert(transcript.includes('Your answer') && transcript.includes('Package manager: npm') && transcript.includes('Other: pnpm'), 'answered question record missing: ' + transcript);
    });

    await step('multi-question dock navigates steps, minimizes, keeps shortcuts and sends every answer', async () => {
      const start = logLen();
      await sendPrompt('ASK_MULTI_QUESTION');
      await waitFor(async () => (await card().count()) === 1, 'multi-question card visible', 8000);
      assertEq(await composer().count(), 0, 'composer hidden during the multi-question dock');
      const next = cardAction('next');
      const firstText = await card().innerText();
      assert(firstText.includes('Plan the next slice with the agent'), 'question context missing: ' + firstText);
      assert(firstText.includes('Target slice'), 'first question title missing: ' + firstText);
      assert((await card().locator('.agent-question-header-title').innerText()).includes('Question 1 of 3'), 'header should show Question 1 of 3');
      assertEq(await card().locator('.agent-question-seg').count(), 3, 'progress should have 3 ticks');
      assert(!(await card().locator('.agent-question-seg').nth(2).isDisabled()), 'future progress ticks should be clickable like OpenCode');
      assert(await next.isDisabled(), 'Next should be disabled until the required choice is made');
      assert(!firstText.includes('Scope shelf'), 'only one question should be visible at a time');
      await waitQuestionFocus();
      await page.keyboard.press('1');
      assert(await card().locator('label', { hasText: 'Beat editing' }).locator('input[type="radio"]').isChecked(), 'number shortcut should pick the first option');
      await waitFor(async () => !(await next.isDisabled()), 'Next enabled after choice', 3000);
      await shot('question-card-multi-step1');
      await card().locator('.agent-question-minimize').click();
      assertEq(await card().locator('.agent-question-content').count(), 0, 'minimized dock hides the options');
      assert((await card().innerText()).includes('Question 1 of 3'), 'minimized dock keeps its header');
      assert(await next.isVisible(), 'minimized dock keeps the footer actions');
      await shot('question-card-minimized');
      await card().locator('.agent-question-minimize').click();
      await waitFor(async () => (await card().locator('.agent-question-content').count()) === 1, 'dock restored after minimize', 3000);
      await next.click();
      await waitFor(async () => (await card().innerText()).includes('Scope shelf'), 'second question shown', 3000);
      assert((await card().locator('.agent-question-header-title').innerText()).includes('Question 2 of 3'), 'header should show Question 2 of 3');
      assert(!(await card().innerText()).includes('Target slice'), 'first question should be hidden on step 2');
      await cardAction('back').click();
      await waitFor(async () => (await card().innerText()).includes('Target slice'), 'back to first question', 3000);
      assert(await card().locator('label', { hasText: 'Beat editing' }).locator('input[type="radio"]').isChecked(), 'answer preserved on Back');
      await card().locator('.agent-question-seg').nth(1).click();
      await waitFor(async () => (await card().innerText()).includes('Scope shelf'), 'progress tick jumps to question 2', 3000);
      await card().locator('label', { hasText: 'Editing in place' }).locator('input[type="checkbox"]').check();
      await card().locator('label', { hasText: 'Palette suggestion' }).locator('input[type="checkbox"]').check();
      await card().locator('.agent-question-custom-input').fill('Custom scope');
      await waitFor(async () => !(await cardAction('next').isDisabled()), 'Next enabled on multi choice', 3000);
      await cardAction('next').focus();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
      await waitFor(async () => (await card().innerText()).includes('Note for the agent'), 'third question shown via shortcut', 3000);
      assert((await card().locator('.agent-question-header-title').innerText()).includes('Question 3 of 3'), 'header should show Question 3 of 3');
      await card().locator('.agent-question-content input.agent-question-input').fill('Keep it small');
      await shot('question-card-multi-step3');
      await cardAction('submit').click();
      const answer = await waitIncoming(start, (message) => message.id === 7003 && message.result && message.result.action === 'accept', 'multi-question accept response', 8000);
      assertEq(answer.result.content.slice, 'beats', 'first question answer in content');
      assertEq(JSON.stringify(answer.result.content.scope), JSON.stringify(['edit', 'suggest']), 'multi choice in content');
      assertEq(answer.result.content.scope_custom, 'Custom scope', 'custom scope in content');
      assertEq(answer.result.content.note, 'Keep it small', 'third question answer in content');
      await waitFor(async () => (await card().count()) === 0, 'multi-question card cleared', 5000);
      await waitFor(async () => (await composer().count()) === 1, 'composer returns after the multi-question dock', 4000);
      const transcript = await page.locator('.agent-transcript').innerText();
      assert(transcript.includes('Your answer') && transcript.includes('Target slice: Beat editing') && transcript.includes('Scope shelf: Editing in place, Palette suggestion'), 'multi-question answer record missing: ' + transcript);
    });

    await step('activity trace folds thinking and tool calls into one collapsed group and reveals details on demand', async () => {
      await sendPrompt('TRACE_DEMO');
      await waitText('Trace finished with a failed read.', 'trace demo finished');
      await waitFor(async () => (await page.locator('.agent-activity').count()) > 0, 'activity trace group rendered', 5000);
      const group = page.locator('.agent-activity').filter({ hasText: '1 failed' }).last();
      const head = group.locator('.agent-activity-head');
      assert((await head.getAttribute('aria-expanded')) === 'false', 'trace group should start collapsed');
      assert(await group.locator('.agent-activity-body').isHidden(), 'collapsed trace body should be hidden');
      const headText = await head.innerText();
      assert(headText.includes('1 command · 1 read · thinking'), 'trace summary missing: ' + headText);
      assert(/1 failed/i.test(headText), 'failed badge missing: ' + headText);
      assert(!(await page.locator('.agent-transcript').innerText()).includes('shell [command=npm test -- --run]'), 'collapsed trace should hide command detail');
      await shot('activity-trace-collapsed');
      await head.click();
      await waitFor(async () => (await head.getAttribute('aria-expanded')) === 'true', 'trace group expanded', 3000);
      const body = group.locator('.agent-activity-body');
      assert(await body.isVisible(), 'expanded trace body should be visible');
      const bodyText = await body.innerText();
      assert(bodyText.includes('Thinking'), 'expanded trace thinking rows missing: ' + bodyText);
      assert(bodyText.includes('Checking how the build behaves. Run the tests next.'), 'streamed thought chunks should merge into one row: ' + bodyText);
      assert(bodyText.includes('Execute') && bodyText.includes('shell [command=npm test -- --run]'), 'command detail missing: ' + bodyText);
      assert(bodyText.includes('Output 3 lines'), 'command output line count missing: ' + bodyText);
      assert(bodyText.includes('Read') && bodyText.includes('README.md'), 'read tool detail missing: ' + bodyText);
      assert(/failed/i.test(bodyText) && bodyText.includes('2 lines'), 'failed read tag and output lines missing: ' + bodyText);
      assert(bodyText.includes('README is missing the required hint.'), 'second thought row missing: ' + bodyText);
      await shot('activity-trace-expanded');
      await head.click();
      assert(await group.locator('.agent-activity-body').isHidden(), 'trace group should collapse again');
    });

    await step('live activity header stays collapsed with spinner and settles to the summary while an open group stays open', async () => {
      await sendPrompt('TRACE_LIVE');
      const liveGroup = page.locator('.agent-activity').last();
      const liveHead = liveGroup.locator('.agent-activity-head');
      await waitFor(async () => {
        const text = await liveHead.innerText().catch(() => '');
        return text.includes('Running shell [command=npm run build]') && /\d+ steps/.test(text);
      }, 'live trace header shows running command and step count', 4000);
      assert((await liveHead.getAttribute('aria-expanded')) === 'false', 'live trace should stay collapsed by default');
      assert(await liveGroup.locator('.agent-activity-spinner').count() > 0, 'live trace should show a spinner');
      assert(await liveGroup.locator('.agent-activity-body').isHidden(), 'live trace body should be hidden while collapsed');
      await shot('activity-trace-live');
      await liveHead.click();
      await waitFor(async () => await liveGroup.locator('.agent-activity-body').isVisible(), 'live trace opened manually', 2000);
      await waitText('Live trace settled.', 'live trace finished');
      await waitFor(async () => {
        const text = await liveHead.innerText().catch(() => '');
        return text.includes('Executed 1 command · thinking') && (await liveGroup.locator('.agent-activity-spinner').count()) === 0;
      }, 'live trace settled to summary', 4000);
      assert((await liveHead.getAttribute('aria-expanded')) === 'true', 'manually opened live trace should stay open after settling');
      const liveText = await liveGroup.locator('.agent-activity-body').innerText();
      assert(liveText.includes('shell [command=npm run build]') && liveText.includes('Output 3 lines'), 'settled live trace detail missing: ' + liveText);
      await shot('activity-trace-live-settled');
    });

    await step('child subagent question is attributed and Dismiss cancels it', async () => {
      const start = logLen();
      await sendPrompt('ASK_CHILD_QUESTION');
      await waitFor(async () => (await card().count()) === 1, 'child question card visible', 8000);
      assertEq(await composer().count(), 0, 'composer hidden for a child question');
      const cardText = await card().innerText();
      assert(/child asking/i.test(cardText), 'child attribution missing in question card: ' + cardText);
      assert(cardText.includes('Enable the optional check?'), 'child question message missing');
      assert((await card().locator('.agent-question-header-title').innerText()).includes('Child asking'), 'child question header should name the child');
      const subagentText = await page.locator('.agent-transcript').innerText();
      assert(subagentText.includes('Waiting for your answer below.'), 'child card should show waiting indicator');
      await waitQuestionFocus();
      await cardAction('dismiss').click();
      await waitIncoming(start, (message) => message.id === 7002 && message.result && message.result.action === 'cancel', 'elicitation cancel response for child question', 8000);
      await waitFor(async () => (await card().count()) === 0, 'child question card cleared', 5000);
      await waitFor(async () => (await composer().count()) === 1, 'composer returns after child question', 5000);
      await waitText('Turn cancelled.', 'child question cancel turn echoed');
    });

    await step('Dismiss closes the question and restores the composer; Stop still cancels a running turn', async () => {
      const cancelStart = logLen();
      await sendPrompt('ASK_QUESTION');
      await waitFor(async () => (await card().count()) === 1, 'question card for dismiss', 8000);
      assertEq(await composer().count(), 0, 'composer hidden while question is waiting');
      await waitQuestionFocus();
      await page.keyboard.press('Escape');
      await waitIncoming(cancelStart, (message) => message.id === 7001 && message.result && message.result.action === 'cancel', 'Escape dismisses with cancel', 8000);
      await waitFor(async () => (await card().count()) === 0, 'dismissed question card cleared', 5000);
      await waitFor(async () => (await composer().count()) === 1, 'composer restored after Dismiss', 5000);
      await waitText('Turn cancelled.', 'dismissed turn cancelled notice');
      await waitFor(async () => (await page.locator('.agent-send-btn.stop').count()) === 0, 'cancelled turn settled', 4000);

      const stopStart = logLen();
      await sendPrompt('TRACE_LIVE');
      await waitFor(async () => (await page.locator('.agent-send-btn.stop').count()) === 1, 'running turn shows Stop', 4000);
      await page.locator('.agent-send-btn.stop').click();
      await waitIncoming(stopStart, (message) => message.method === 'session/cancel', 'Stop sends session/cancel', 6000);
      await waitFor(async () => (await page.locator('.agent-send-btn.stop').count()) === 0, 'turn stopped', 6000);
      await shot('questions-finished');
    });

    await step('no page errors and no unexpected console errors', async () => {
      assertEq(pageErrors.length, 0, 'page errors: ' + JSON.stringify(pageErrors));
      const realErrors = consoleErrors.filter((entry) => !/Failed to load resource: the server responded with a status of 500/.test(entry.text));
      assertEq(realErrors.length, 0, 'console errors: ' + JSON.stringify(realErrors));
    });

    const passed = results.filter((item) => item.ok).length;
    const failed = results.filter((item) => !item.ok).length;
    console.log('\nAgent smoke: ' + passed + '/' + results.length + ' checks passed' + (failed ? ' (' + failed + ' failed)' : ''));
    if (KEEP) console.log('Kept artifacts in ' + tempRoot + ' (log: ' + acpLog + ', screenshots: ' + shotsDir + ')');
    if (failed) process.exitCode = 1;
  } catch (error) {
    console.error('Agent smoke aborted: ' + (error && error.stack ? error.stack : String(error)));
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
