/* GitDesk plugin surface runtime. Vanilla browser JS; talks to Lantern only through the postMessage bridge. */
(function () {
  'use strict';

  const L = window.GitDeskLib;
  if (!L) return;
  const hostWindow = window.parent && window.parent !== window ? window.parent : window;
  const REQUEST_TIMEOUT_MS = 45000;
  const idPrefix = Math.floor(Math.random() * 0x3ffffff) * 0x4000000 + Math.floor(Math.random() * 0x3ffffff);
  let nextRequestId = 1;
  const pending = new Map();
  const view = document.getElementById('view');
  const modalRoot = document.getElementById('modal-root');
  const toastEl = document.getElementById('toast');

  /* ---------- host bridge ---------- */
  let started = false;

  window.addEventListener('message', (event) => {
    if (event.source !== hostWindow) return;
    const data = event.data;
    if (!data || data.source !== 'lantern-host') return;
    if (data.type === 'init') {
      applyTheme(data.theme);
      if (!started) {
        started = true;
        void start();
      }
      return;
    }
    if (data.type === 'event') {
      if (data.name === 'theme') applyTheme(data.theme);
      else if (data.name === 'panel.select' && typeof data.id === 'string') onPanelSelect(data.id);
      return;
    }
    if (data.type === 'response' && pending.has(data.id)) {
      const resolve = pending.get(data.id);
      pending.delete(data.id);
      resolve(data);
    }
  });

  function request(method, params) {
    return new Promise((resolve) => {
      const id = idPrefix + nextRequestId++;
      const timer = setTimeout(() => {
        if (!pending.has(id)) return;
        pending.delete(id);
        resolve({ ok: false, error: 'The host did not respond.', code: 'timeout' });
      }, REQUEST_TIMEOUT_MS);
      pending.set(id, (data) => { clearTimeout(timer); resolve(data); });
      try {
        hostWindow.postMessage({ source: 'lantern-plugin', type: 'request', id, method, params: params || {} }, '*');
      } catch (error) {
        pending.delete(id);
        clearTimeout(timer);
        resolve({ ok: false, error: 'The host did not respond.', code: 'gh_failed' });
      }
    });
  }

  async function gh(method, params) {
    const res = await request('github.' + method, params || {});
    if (res && res.ok) return { ok: true, data: res.result };
    return {
      ok: false,
      code: (res && res.code) || 'gh_failed',
      message: (res && (res.message || res.error)) || 'Request failed.',
    };
  }

  function applyTheme(theme) {
    if (!theme || typeof theme !== 'object') return;
    if (theme.name === 'dark' || theme.name === 'light') document.documentElement.dataset.theme = theme.name;
    const tokens = theme.tokens;
    if (!tokens || typeof tokens !== 'object') return;
    Object.keys(tokens).forEach((key) => {
      if (key.indexOf('--') === 0 && typeof tokens[key] === 'string' && tokens[key].trim()) {
        document.documentElement.style.setProperty(key, tokens[key]);
      }
    });
  }

  /* ---------- icons ---------- */
  const ICONS = {
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    chevronRight: '<path d="M9 6l6 6-6 6"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    gitBranch: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="7" r="2.2"/><path d="M6 8.2v7.6M18 9.2v11a4 4 0 0 1-4 4H8.2"/>',
    play: '<path d="M8 5.5v13l11-6.5z"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4"/>',
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    checkCircle: '<circle cx="12" cy="12" r="8.5"/><path d="M8.2 12.2l2.6 2.6 5-5.4"/>',
    xCircle: '<circle cx="12" cy="12" r="8.5"/><path d="M9 9l6 6M15 9l-6 6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    ban: '<circle cx="12" cy="12" r="8.5"/><path d="M5.8 5.8l12.4 12.4"/>',
    loader: '<path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5"/>',
    alert: '<path d="M12 4l9 15.5H3zM12 10v4M12 17.2v.1"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.8v.1"/>',
    terminal: '<path d="M4.5 7l4.5 4.5L4.5 16M12 17h7"/>',
    copy: '<rect x="9" y="9" width="10.5" height="10.5" rx="2"/><path d="M6 15H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 4h8a1.5 1.5 0 0 1 1.5 1.5V6"/>',
    external: '<path d="M14 5h5v5M19 5l-8 8M11 7H6.5A1.5 1.5 0 0 0 5 8.5v9A1.5 1.5 0 0 0 6.5 19h9a1.5 1.5 0 0 0 1.5-1.5V13"/>',
    sparkle: '<path d="M12 3.5l1.8 4.7 4.7 1.8-4.7 1.8L12 16.5l-1.8-4.7-4.7-1.8 4.7-1.8z"/>',
    shield: '<path d="M12 3.5l7 3v5c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9v-5z"/>',
    lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
    list: '<path d="M8.5 7h11M8.5 12h11M8.5 17h11M4.5 7h.1M4.5 12h.1M4.5 17h.1"/>',
    zap: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
    file: '<path d="M7 3.5h6l4 4V19A1.5 1.5 0 0 1 15.5 20.5h-8.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13 3.5V8h4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>',
    gitPull: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M6 8.2v7.6M18 15.8V11a5 5 0 0 0-5-5h-3"/><path d="M12 3.5L9.5 6 12 8.5"/>',
    issue: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  };
  const icon = (name, cls) => `<svg class="icon${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  const esc = L.escapeHtml;
  const repoLabel = () => {
    const repo = state.status && state.status.repo;
    return repo ? repo.owner + '/' + repo.name : 'this repository';
  };

  /* ---------- state ---------- */
  const state = {
    status: null,
    statusLoading: true,
    rechecking: false,
    workflows: [],
    workflowsLoaded: false,
    workflowsLoading: false,
    workflowsError: null,
    runs: [],
    runsLoaded: false,
    runsLoading: false,
    runsError: null,
    selectedRunId: null,
    detail: null,
    detailLoading: false,
    detailError: null,
    stepSel: null,
    collapsedJobs: {},
    logs: {},
    logKey: null,
    lastLogKey: null,
    logScroll: null,
    listScroll: null,
    view: 'overview',
    workflowFilter: 'all',
    statusFilter: 'all',
    updatedAt: 0,
    refreshing: false,
    backoffUntil: 0,
    rateLimited: false,
    lastListPoll: 0,
    lastDetailPoll: 0,
    pollBusy: false,
    modal: null,
    showListOnNarrow: false,
    agentAttachedRunId: null,
    busyAction: '',
    toastTimer: null,
    lastPanelSig: '',
    lastTitle: '',
    panelActions: {},
    prefsLoaded: false,
    pulls: [],
    pullsLoaded: false,
    pullsLoading: false,
    pullsError: null,
    pullsState: 'open',
    selectedPullNumber: null,
    pullDetail: null,
    pullDetailLoading: false,
    pullDetailError: null,
    issues: [],
    issuesLoaded: false,
    issuesLoading: false,
    issuesError: null,
    issuesState: 'open',
    selectedIssueNumber: null,
    issueDetail: null,
    issueDetailLoading: false,
    issueDetailError: null,
    branches: [],
    branchesLoaded: false,
    branchesLoading: false,
    branchesError: null,
    lastDeskPoll: 0,
  };
  let windowFocused = true;
  window.addEventListener('blur', () => { windowFocused = false; });
  window.addEventListener('focus', () => { windowFocused = true; });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isConnected()) void pollOnce(false);
  });

  /* ---------- error copy ---------- */
  function describeError(result) {
    const code = result && result.code ? result.code : 'gh_failed';
    const map = {
      gh_missing: "GitHub CLI (gh) isn't installed on this Mac. Install it and sign in once, then try again.",
      gh_unauthenticated: "Your GitHub CLI session isn't signed in. Run gh auth login in your terminal, then try again.",
      no_github_remote: 'This repository has no GitHub remote.',
      not_a_workflow: "That workflow file isn't in this repository anymore.",
      dispatch_disabled: "This workflow doesn't declare workflow_dispatch, so it can't be run by hand.",
      invalid_ref: 'Enter a branch or tag name without spaces (for example main).',
      invalid_input: 'Check the workflow inputs and try again.',
      invalid_id: "That run id isn't valid.",
      run_not_completed: 'This run is still in progress. Logs are published when the job finishes.',
      rate_limited: 'GitHub rate limit reached. Try again in a minute.',
      timeout: "GitHub didn't answer in time. Try again.",
      unsupported: 'Opening the browser is available in the Lantern desktop app.',
      gh_failed: "GitHub CLI couldn't complete that request. Try again.",
      host_unsupported: "This running copy of Lantern doesn't include GitHub yet. Update or rebuild the app, then reopen GitDesk.",
      capability_stale: 'Reload GitDesk from its folder so the new GitHub permission is saved, then click Check again.',
    };
    return map[code] || map.gh_failed;
  }

  function toast(message, iconName) {
    toastEl.innerHTML = `${icon(iconName || 'check')}<span>${esc(message)}</span>`;
    toastEl.classList.add('show');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 3200);
  }

  function copyText(text) {
    const fallback = () => {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', 'readonly');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(area);
        return ok;
      } catch (error) { return false; }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => toast('Command copied'), () => { if (fallback()) toast('Command copied'); else toast('Copy is not available here. Select the command and copy it.', 'info'); });
    } else if (fallback()) toast('Command copied');
    else toast('Copy is not available here. Select the command and copy it.', 'info');
  }

  /* ---------- connection and setup ---------- */
  function setupKind() {
    const st = state.status;
    if (!st) return 'missing';
    if (!st.available || st.error === 'gh_missing') return 'missing';
    if (st.error === 'host_unsupported' || st.error === 'capability_stale') return 'unavailable';
    const transient = st.error && ['rate_limited', 'timeout', 'gh_failed'].indexOf(st.error) >= 0;
    if (!st.authenticated) return transient ? 'unavailable' : 'unauthenticated';
    if (!st.repo) return transient ? 'unavailable' : 'no-remote';
    return 'connected';
  }
  function isConnected() { return setupKind() === 'connected'; }

  async function refreshStatus() {
    const res = await gh('status');
    if (res.ok && res.data && typeof res.data === 'object') {
      state.status = res.data;
      state.hostError = null;
    } else {
      // Never report a host-side refusal as a missing gh: distinguish an old build from a stale permission snapshot.
      const hostUnsupported = /unknown plugin method/i.test(res.message || '') || res.code === 'unsupported';
      const capabilityStale = /did not declare github access/i.test(res.message || '');
      state.status = { available: true, authenticated: false, account: null, host: null, repo: null, error: hostUnsupported ? 'host_unsupported' : capabilityStale ? 'capability_stale' : (res.code || 'gh_failed') };
      state.hostError = res.message || '';
    }
    state.statusLoading = false;
  }

  const SETUP_COPY = {
    missing: {
      icon: 'terminal',
      title: "GitHub CLI isn't installed",
      lede: 'GitDesk talks to GitHub through the GitHub CLI. Install it, sign in once, and the runs, schedules and manual triggers for this repository show up here.',
      steps: [
        { state: 'current', title: 'Install the GitHub CLI', text: 'Homebrew is the usual way on a Mac. Lantern looks for gh in the usual places and on PATH.', cmd: 'brew install gh' },
        { state: 'todo', title: 'Sign in to GitHub', text: 'One browser or device-code prompt in your terminal. No token is pasted into Lantern.', cmd: 'gh auth login' },
        { state: 'todo', title: 'Come back and check', text: 'GitDesk uses the gh session already on this Mac.' },
      ],
    },
    unauthenticated: {
      icon: 'lock',
      title: "GitHub CLI isn't signed in",
      lede: 'gh is installed, but it has no account yet. Sign in once in your terminal; GitDesk uses that session and never sees your token.',
      steps: [
        { state: 'done', title: 'GitHub CLI installed' },
        { state: 'current', title: 'Sign in to GitHub', text: 'Follow the browser or device-code prompt in your terminal.', cmd: 'gh auth login' },
        { state: 'todo', title: 'Come back and check' },
      ],
    },
    'no-remote': {
      icon: 'gitBranch',
      title: 'No GitHub remote in this repository',
      lede: "This repository isn't connected to GitHub yet, so there are no Actions to show for it. Point origin at the repository and check again.",
      steps: [
        { state: 'current', title: 'Add a GitHub remote', text: 'Use the repository slug on GitHub in place of owner/repo.', cmd: 'git remote add origin git@github.com:owner/repo.git' },
        { state: 'todo', title: 'Come back and check' },
      ],
    },
    unavailable: {
      icon: 'alert',
      title: "GitHub didn't answer",
      lede: "GitHub CLI couldn't load this repository's Actions right now. That is usually a connection or rate-limit problem; nothing is wrong with the plugin.",
      steps: [
        { state: 'current', title: 'Check your connection', text: 'Make sure GitHub is reachable from this Mac, then try the check again.' },
      ],
    },
  };

  const HOST_UNSUPPORTED_COPY = {
    icon: 'alert',
    title: 'This Lantern build is out of date',
    lede: "GitDesk needs the host's GitHub capability, which the running copy of Lantern doesn't include yet. Update or rebuild the desktop app, then open GitDesk again.",
    steps: [
      { state: 'current', title: 'Update the desktop app', text: 'The plugin folder is fine — the app hosting it is older than GitDesk. Reopen GitDesk after the update.' },
    ],
  };

  const CAPABILITY_STALE_COPY = {
    icon: 'alert',
    title: 'Reload GitDesk to grant GitHub',
    lede: 'GitDesk was added before this app knew the GitHub capability, so its saved permission snapshot is out of date. Reload the plugin from its folder (or remove it and add it again), then check again.',
    steps: [
      { state: 'current', title: 'Open Plugins & Marketplace', text: 'Installed → GitDesk → Reload manifest from folder (the reload icon next to the plugin). If you prefer, remove GitDesk and add the folder again.' },
      { state: 'todo', title: 'Come back and click Check again' },
    ],
  };

  function setupHtml() {
    const kind = setupKind();
    const errorCode = state.status && state.status.error;
    const cfg = kind === 'unavailable' && errorCode === 'host_unsupported' ? HOST_UNSUPPORTED_COPY
      : kind === 'unavailable' && errorCode === 'capability_stale' ? CAPABILITY_STALE_COPY
      : (SETUP_COPY[kind] || SETUP_COPY.missing);
    const steps = cfg.steps.map((step, i) => {
      const mark = step.state === 'done' ? icon('check') : String(i + 1);
      return `<div class="setup-step ${step.state}">
        <span class="setup-step-n">${mark}</span>
        <div class="setup-step-body">
          <div class="setup-step-title">${esc(step.title)}</div>
          ${step.text ? `<div class="setup-step-text">${esc(step.text)}</div>` : ''}
          ${step.cmd ? `<div class="cmd-row"><span class="cmd-text">${esc(step.cmd)}</span><button class="copy-btn" type="button" data-action="copy-cmd" data-cmd="${esc(step.cmd)}" aria-label="Copy command" title="Copy command">${icon('copy')}</button></div>` : ''}
        </div>
      </div>`;
    }).join('');
    return `<div class="ga-view"><div class="setup-wrap"><div class="setup-card">
      <div class="setup-ic">${icon(cfg.icon)}</div>
      <div>
        <div class="ga-eyebrow">${icon('gitBranch')} GitHub · ${esc(repoLabel())}</div>
        <h1 class="setup-title">${esc(cfg.title)}</h1>
      </div>
      <p class="setup-lede">${esc(cfg.lede)}</p>
      <div class="setup-steps">${steps}</div>
      <div class="setup-actions">
        <button class="btn primary" type="button" data-action="recheck"${state.rechecking ? ' disabled' : ''}>${state.rechecking ? `${icon('refresh', 'spin')} Checking…` : 'Check again'}</button>
        <span class="quiet-note">GitDesk uses your existing gh sign-in and never sees your token.</span>
      </div>
      <div class="setup-note">${icon('shield')}<span>Sandboxed interface. The host runs gh with a fixed allowlist: read runs and workflow files, and dispatch, re-run or cancel a workflow only when you confirm here.</span></div>
    </div></div></div>`;
  }

  /* ---------- data loading ---------- */
  function workflowByPanelId(panelId) {
    return state.workflows.find((wf) => wf.panelId === panelId) || null;
  }
  function dispatchableWorkflows() {
    return state.workflows.filter((wf) => wf.triggers && wf.triggers.dispatch && wf.triggers.dispatch.enabled);
  }
  function visibleRuns() {
    return state.runs.filter((run) => {
      if (state.statusFilter === 'in_progress') return run.status === 'in_progress' || run.status === 'queued' || run.status === 'waiting' || run.status === 'pending' || run.status === 'requested';
      if (state.statusFilter === 'failed') return run.conclusion === 'failure' || run.conclusion === 'timed_out';
      if (state.statusFilter === 'passed') return run.conclusion === 'success';
      return true;
    });
  }
  function allSteps(run) {
    const out = [];
    (run.jobs || []).forEach((job) => (job.steps || []).forEach((step) => out.push({ job, step })));
    return out;
  }
  function selectedStepInfo(detail) {
    if (!detail || !state.stepSel || state.stepSel.runId !== detail.id) return null;
    return allSteps(detail).find(({ job, step }) => job.id === state.stepSel.jobId && step.number === state.stepSel.step) || null;
  }
  function ensureSelectionForDetail() {
    const detail = state.detail;
    if (!detail) return;
    const steps = allSteps(detail);
    if (!steps.length) { state.stepSel = null; return; }
    if (selectedStepInfo(detail)) return;
    const failed = steps.find(({ step }) => step.conclusion === 'failure' || step.conclusion === 'timed_out');
    const meaningful = steps.filter(({ step }) => !/^Post /.test(step.name) && step.name !== 'Complete job' && step.status !== 'skipped');
    const chosen = failed || meaningful[meaningful.length - 1] || steps[steps.length - 1];
    state.stepSel = { runId: detail.id, jobId: chosen.job.id, step: chosen.step.number };
  }
  function mergeRunSummary(detail) {
    const run = state.runs.find((r) => r.id === detail.id);
    if (!run) return;
    run.runNumber = detail.runNumber;
    run.workflowName = detail.workflowName;
    run.title = detail.title;
    run.event = detail.event;
    run.branch = detail.branch;
    run.sha = detail.sha;
    run.status = detail.status;
    run.conclusion = detail.conclusion;
    run.startedAt = detail.startedAt;
    run.updatedAt = detail.updatedAt;
    run.url = detail.url;
    run.attempt = detail.attempt;
  }

  async function loadPrefs() {
    const res = await request('storage.get', { key: 'ui' });
    if (res && res.ok && res.result && res.result.found) {
      const prefs = L.normalizePrefs(res.result.value);
      state.view = prefs.view;
      state.workflowFilter = prefs.workflowFilter;
      state.statusFilter = prefs.statusFilter;
    }
    state.prefsLoaded = true;
  }
  function savePrefs() {
    const prefs = { version: 1, view: state.view, workflowFilter: state.workflowFilter, statusFilter: state.statusFilter };
    void request('storage.set', { key: 'ui', value: prefs });
  }

  async function loadWorkflows() {
    state.workflowsLoading = true;
    const res = await gh('workflows');
    state.workflowsLoading = false;
    if (!res.ok) {
      state.workflowsError = res.code || 'gh_failed';
      if (res.code === 'rate_limited') state.backoffUntil = Date.now() + 60000;
      return false;
    }
    state.workflowsError = null;
    const list = res.data && Array.isArray(res.data.workflows) ? res.data.workflows : [];
    const used = {};
    state.workflows = list.map((wf, index) => {
      const triggers = wf.source
        ? L.parseWorkflowSource(wf.source)
        : { parsed: false, events: [], schedules: [], dispatch: { enabled: false, inputs: [] }, push: false, pullRequest: false };
      const slug = String(wf.file || '').replace(/\.(ya?ml)$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || ('workflow-' + index);
      let id = 'wf-' + slug;
      if (used[id]) id = id + '-' + index;
      used[id] = true;
      return Object.assign({}, wf, { triggers, panelId: id });
    });
    state.workflowsLoaded = true;
    if (state.workflowFilter !== 'all' && !state.workflows.some((wf) => wf.file === state.workflowFilter)) {
      state.workflowFilter = 'all';
      state.runs = [];
      state.selectedRunId = null;
      state.detail = null;
    }
    return true;
  }

  function setSelectedRun(id) {
    if (state.selectedRunId === id) return;
    state.selectedRunId = id;
    state.stepSel = null;
    state.detail = null;
    state.detailError = null;
    state.logScroll = null;
    state.showListOnNarrow = false;
    state.agentAttachedRunId = null;
  }

  function reconcileSelection() {
    const visible = visibleRuns();
    if (state.selectedRunId && visible.some((run) => run.id === state.selectedRunId)) return false;
    const next = visible.find((run) => run.conclusion === 'failure') || visible[0] || null;
    setSelectedRun(next ? next.id : null);
    return true;
  }

  async function loadRuns(opts) {
    opts = opts || {};
    if (!isConnected()) return false;
    if (state.runsLoading && opts.silent) return false;
    const before = JSON.stringify(state.runs.map((r) => [r.id, r.status, r.conclusion, r.updatedAt, r.attempt]));
    state.runsLoading = true;
    if (!opts.silent) {
      state.runsError = null;
      render();
    }
    const wf = state.workflows.find((w) => w.file === state.workflowFilter) || null;
    const res = await gh('runs', { workflow: wf ? wf.file : undefined, limit: 30 });
    state.runsLoading = false;
    state.lastListPoll = Date.now();
    if (!res.ok) {
      if (res.code === 'rate_limited') { state.backoffUntil = Date.now() + 60000; state.rateLimited = true; }
      state.runsError = res.code || 'gh_failed';
      render();
      return false;
    }
    state.rateLimited = false;
    state.runsError = null;
    state.backoffUntil = 0;
    state.runs = res.data && Array.isArray(res.data.runs) ? res.data.runs : [];
    state.runsLoaded = true;
    state.updatedAt = Date.now();
    const after = JSON.stringify(state.runs.map((r) => [r.id, r.status, r.conclusion, r.updatedAt, r.attempt]));
    const selectionChanged = reconcileSelection();
    if (!opts.silent || before !== after || selectionChanged) {
      render();
    }
    return true;
  }

  async function loadSelectedDetail(opts) {
    opts = opts || {};
    const id = state.selectedRunId;
    if (!id) {
      state.detail = null;
      state.detailError = null;
      state.detailLoading = false;
      return;
    }
    if (state.detailLoading && opts.silent) return;
    if (!opts.silent) {
      state.detailLoading = true;
      state.detailError = null;
      render();
    }
    const res = await gh('run', { id });
    if (state.selectedRunId !== id) return;
    state.detailLoading = false;
    state.lastDetailPoll = Date.now();
    if (!res.ok) {
      if (res.code === 'rate_limited') { state.backoffUntil = Date.now() + 60000; state.rateLimited = true; }
      state.detailError = res.code || 'gh_failed';
      render();
      return;
    }
    const before = state.detail && state.detail.id === id ? JSON.stringify(state.detail) : '';
    state.detail = res.data.run;
    state.detailError = null;
    mergeRunSummary(state.detail);
    ensureSelectionForDetail();
    await ensureLogForSelection();
    const after = JSON.stringify(state.detail);
    if (!opts.silent || before !== after) render();
  }

  async function ensureLogForSelection() {
    const detail = state.detail;
    if (!detail || detail.status !== 'completed') return;
    const step = selectedStepInfo(detail);
    if (!step) return;
    const key = detail.id + ':job:' + step.job.id;
    if (state.logs[key]) return;
    state.logs[key] = { status: 'loading' };
    const res = await gh('log', { id: detail.id, jobId: step.job.id, maxLines: 200 });
    if (state.logs[key] && state.logs[key].status === 'loading') {
      if (res.ok) state.logs[key] = { status: 'ready', text: res.data.text || '', lines: res.data.lines || 0, truncated: !!res.data.truncated };
      else {
        if (res.code === 'rate_limited') state.backoffUntil = Date.now() + 60000;
        state.logs[key] = { status: 'error', code: res.code || 'gh_failed' };
      }
    }
  }

  async function pollOnce(force) {
    if (state.pollBusy || !isConnected() || !state.workflowsLoaded) return;
    if (!force && (state.modal || document.visibilityState === 'hidden' || !windowFocused || state.busyAction)) return;
    const now = Date.now();
    if (!force && now < state.backoffUntil) return;
    if (['overview', 'pulls', 'issues', 'branches'].includes(state.view)) {
      if (!force && now - (state.lastDeskPoll || 0) < 10000) return;
      state.lastDeskPoll = now;
      state.pollBusy = true;
      try { await loadDeskForView(!!force, true); if (!document.hidden) render(); } finally { state.pollBusy = false; }
      return;
    }
    const needList = force || now - (state.lastListPoll || 0) >= 10000;
    const needDetail = (force || now - (state.lastDetailPoll || 0) >= 5000) && state.selectedRunId && state.view === 'runs';
    if (!needList && !needDetail) return;
    state.pollBusy = true;
    try {
      if (needList) await loadRuns({ silent: true });
      if (state.selectedRunId && state.view === 'runs' && (needDetail || needList)) await loadSelectedDetail({ silent: true });
    } finally {
      state.pollBusy = false;
    }
  }

  async function refreshNow() {
    if (state.refreshing) return;
    state.refreshing = true;
    state.backoffUntil = 0;
    render();
    if (['overview', 'pulls', 'issues', 'branches'].includes(state.view)) {
      if (state.view === 'overview') {
        if (!state.workflowsLoaded || state.workflowsError) await loadWorkflows();
        await loadRuns({ silent: true });
      }
      await loadDeskForView(true, false);
      state.refreshing = false;
      state.updatedAt = Date.now();
      render();
      return;
    }
    if (!state.workflowsLoaded || state.workflowsError) await loadWorkflows();
    await loadRuns({ silent: false });
    if (state.selectedRunId && state.view === 'runs') await loadSelectedDetail({});
    state.refreshing = false;
    render();
  }

  async function recheck() {
    if (state.rechecking) return;
    const before = setupKind();
    state.rechecking = true;
    render();
    await refreshStatus();
    state.rechecking = false;
    if (isConnected()) {
      await loadWorkflows();
      if (state.workflowsError) { state.rechecking = false; render(); toast(describeError({ code: state.workflowsError }), 'alert'); return; }
      await loadRuns({ silent: false });
      if (state.selectedRunId) await loadSelectedDetail({});
      await loadWorkflows();
      await loadRuns({ silent: true });
      await loadDeskForView(true, true);
      toast('Connected as ' + (state.status.account || 'your account') + ' · gh');
    } else if (setupKind() === before) {
      toast(setupKind() === 'unavailable' ? describeError({ code: state.status && state.status.error }) : 'Still not ready. Follow the steps above, then check again.', 'alert');
    } else if (setupKind() !== before) {
      // state changed to another setup kind (for example an old host still answering unknown method)
      toast(describeError({ code: state.status && state.status.error }), 'alert');
    }
    render();
  }

  /* ---------- GitDesk repository data ---------- */
  function checkSummary(checks) {
    if (!checks || !checks.length) return { cls: 'plain', icon: 'clock', label: 'No checks' };
    const running = checks.some((c) => c.status !== 'completed');
    const failed = checks.some((c) => c.status === 'completed' && !['success', 'neutral', 'skipped'].includes(c.conclusion));
    if (running) return { cls: 'run', icon: 'loader', label: 'Checks running' };
    if (failed) return { cls: 'bad', icon: 'xCircle', label: 'Checks failed' };
    return { cls: 'ok', icon: 'checkCircle', label: 'Checks passed' };
  }
  function prStateMeta(p) {
    if (p.state === 'merged') return { cls: 'ok', icon: 'gitPull', label: 'Merged' };
    if (p.state === 'closed') return { cls: 'bad', icon: 'gitPull', label: 'Closed' };
    return { cls: 'run', icon: 'gitPull', label: p.isDraft ? 'Draft' : 'Open' };
  }
  function issueStateMeta(issue) {
    return issue.state === 'closed' ? { cls: 'neutral', icon: 'checkCircle', label: 'Closed' } : { cls: 'run', icon: 'issue', label: 'Open' };
  }
  function pill(meta) {
    const cls = meta.cls === 'neutral' ? '' : meta.cls;
    return `<span class="gd-pill ${cls}">${icon(meta.icon)}${esc(meta.label)}</span>`;
  }
  function mergeablePill(p) {
    if (p.state !== 'open') return '';
    if (p.mergeable === 'conflicting') return '<span class="gd-pill bad">Merge conflict</span>';
    if (p.mergeable === 'mergeable') return '<span class="gd-pill ok">Mergeable</span>';
    if (p.isDraft) return '<span class="gd-pill plain">Draft</span>';
    return '<span class="gd-pill plain">Mergeability pending</span>';
  }
  function reviewPill(p) {
    if (p.reviewDecision === 'changes_requested') return '<span class="gd-pill amber">Changes requested</span>';
    if (p.reviewDecision === 'approved') return '<span class="gd-pill ok">Approved</span>';
    return '';
  }
  function emptyBox(title, text, ic) {
    return `<div class="empty-state"><span class="empty-ic">${icon(ic || 'gitPull')}</span><div class="empty-title">${esc(title)}</div><div class="empty-text">${esc(text)}</div></div>`;
  }
  function loadingBox(label) {
    return `<div class="empty-state"><span class="empty-ic">${icon('loader', 'spin')}</span><div class="empty-text">${esc(label)}</div></div>`;
  }
  function errorBox(label) {
    return `<div class="empty-state"><span class="empty-ic">${icon('alert')}</span><div class="empty-title">GitHub didn't answer</div><div class="empty-text">${esc(label)}</div><div class="empty-actions"><button class="gd-btn" type="button" data-action="refresh">${icon('refresh')} Retry</button></div></div>`;
  }
  function activePull() {
    return state.pulls.find((p) => p.number === state.selectedPullNumber) || state.pulls[0] || null;
  }
  function activeIssue() {
    return state.issues.find((i) => i.number === state.selectedIssueNumber) || state.issues[0] || null;
  }

  async function loadPulls(opts) {
    const silent = !!(opts && opts.silent);
    if (state.pullsLoading) return;
    if (state.pullsLoaded && !(opts && opts.force)) return;
    state.pullsLoading = true;
    state.pullsError = null;
    const res = await gh('pulls', { state: state.pullsState, limit: 30 });
    state.pullsLoading = false;
    if (res.ok && res.data) {
      state.pulls = Array.isArray(res.data.pulls) ? res.data.pulls : [];
      state.pullsLoaded = true;
      if (state.selectedPullNumber && !state.pulls.some((p) => p.number === state.selectedPullNumber)) {
        state.selectedPullNumber = null;
        state.pullDetail = null;
      }
    } else {
      state.pullsError = (res && res.code) || 'gh_failed';
      if (!silent) toast(describeError(res), 'alert');
    }
  }
  async function loadPullDetail(number, opts) {
    if (!number) return;
    state.pullDetailLoading = true;
    const res = await gh('pull', { number });
    state.pullDetailLoading = false;
    if (res.ok && res.data && res.data.pull) {
      if (state.selectedPullNumber === number || !state.selectedPullNumber) state.pullDetail = res.data.pull;
      state.pullDetailError = null;
    } else {
      state.pullDetail = null;
      state.pullDetailError = (res && res.code) || 'gh_failed';
      if (!(opts && opts.silent)) toast(describeError(res), 'alert');
    }
  }
  async function loadIssues(opts) {
    const silent = !!(opts && opts.silent);
    if (state.issuesLoading) return;
    if (state.issuesLoaded && !(opts && opts.force)) return;
    state.issuesLoading = true;
    state.issuesError = null;
    const res = await gh('issues', { state: state.issuesState, limit: 30 });
    state.issuesLoading = false;
    if (res.ok && res.data) {
      state.issues = Array.isArray(res.data.issues) ? res.data.issues : [];
      state.issuesLoaded = true;
      if (state.selectedIssueNumber && !state.issues.some((i) => i.number === state.selectedIssueNumber)) {
        state.selectedIssueNumber = null;
        state.issueDetail = null;
      }
    } else {
      state.issuesError = (res && res.code) || 'gh_failed';
      if (!silent) toast(describeError(res), 'alert');
    }
  }
  async function loadIssueDetail(number, opts) {
    if (!number) return;
    state.issueDetailLoading = true;
    const res = await gh('issue', { number });
    state.issueDetailLoading = false;
    if (res.ok && res.data && res.data.issue) {
      if (state.selectedIssueNumber === number || !state.selectedIssueNumber) state.issueDetail = res.data.issue;
      state.issueDetailError = null;
    } else {
      state.issueDetail = null;
      state.issueDetailError = (res && res.code) || 'gh_failed';
      if (!(opts && opts.silent)) toast(describeError(res), 'alert');
    }
  }
  async function loadBranches(opts) {
    const silent = !!(opts && opts.silent);
    if (state.branchesLoading) return;
    if (state.branchesLoaded && !(opts && opts.force)) return;
    state.branchesLoading = true;
    state.branchesError = null;
    const res = await gh('branches', { limit: 30 });
    state.branchesLoading = false;
    if (res.ok && res.data) {
      state.branches = Array.isArray(res.data.branches) ? res.data.branches : [];
      state.branchesLoaded = true;
    } else {
      state.branchesError = (res && res.code) || 'gh_failed';
      if (!silent) toast(describeError(res), 'alert');
    }
  }

  async function loadDeskForView(force, silent) {
    if (!isConnected()) return;
    if (state.view === 'overview') {
      if (state.pullsState !== 'open') { state.pullsState = 'open'; state.pullsLoaded = false; state.pulls = []; state.selectedPullNumber = null; state.pullDetail = null; }
      if (state.issuesState !== 'open') { state.issuesState = 'open'; state.issuesLoaded = false; state.issues = []; state.selectedIssueNumber = null; state.issueDetail = null; }
      if (!state.workflowsLoaded) await loadWorkflows();
      if (!state.runsLoaded) await loadRuns({ silent: true });
      await Promise.all([
        loadPulls({ force, silent }),
        loadIssues({ force, silent }),
        loadBranches({ force, silent }),
      ]);
      state.updatedAt = Date.now();
      return;
    }
    if (state.view === 'pulls') {
      await loadPulls({ force, silent });
      const p = activePull();
      if (p) {
        if (!state.pullDetail || state.pullDetail.number !== p.number || force) await loadPullDetail(p.number, { silent });
      } else state.pullDetail = null;
      state.updatedAt = Date.now();
      return;
    }
    if (state.view === 'issues') {
      await loadIssues({ force, silent });
      const issue = activeIssue();
      if (issue) {
        if (!state.issueDetail || state.issueDetail.number !== issue.number || force) await loadIssueDetail(issue.number, { silent });
      } else state.issueDetail = null;
      state.updatedAt = Date.now();
      return;
    }
    if (state.view === 'branches') {
      await loadBranches({ force, silent });
      state.updatedAt = Date.now();
    }
  }

  function openView(view) {
    state.view = view;
    state.showListOnNarrow = false;
    state.listScroll = null;
    savePrefs();
    render();
    void (async () => {
      await loadDeskForView(false, false);
      if (state.view === view) render();
    })();
  }

  /* ---------- GitDesk renderers ---------- */
  function pullRowHtml(p) {
    const st = prStateMeta(p);
    const cs = checkSummary(p.checks);
    const iconCls = st.cls === 'run' ? 'st-run' : st.cls === 'ok' ? 'st-ok' : 'st-neutral';
    const selected = activePull();
    return `<button class="run-row${selected && selected.number === p.number ? ' sel' : ''}" type="button" data-action="select-pr" data-pr="${p.number}">
      <span class="run-ic ${iconCls}">${icon(st.icon)}</span>
      <span class="run-main">
        <span class="run-top"><span class="run-wf">#${p.number} · ${esc(p.author || 'unknown')}</span><span class="run-time" data-live="ago" data-at="${esc(p.updatedAt)}">${L.formatRelative(p.updatedAt, Date.now())}</span></span>
        <span class="run-title">${esc(p.title)}</span>
        <span class="run-meta">
          ${p.autoQueue ? '<span class="ev-badge auto">Auto queue</span>' : ''}
          ${p.isDraft ? '<span class="gd-label">Draft</span>' : ''}
          <span class="run-branch">${esc(p.headRefName)}</span><span class="gd-muted">→ ${esc(p.baseRefName)}</span>
          <span class="gd-pill ${cs.cls} gd-ml">${icon(cs.icon)}${cs.label}</span>
        </span>
      </span>
    </button>`;
  }
  function pullDetailHtml(summary, detail) {
    const p = detail || summary;
    const checks = p.checks && p.checks.length
      ? p.checks.map((c) => {
          const ok = c.status === 'completed' && ['success', 'neutral', 'skipped'].includes(c.conclusion);
          const running = c.status !== 'completed';
          const cls = running ? 'st-run' : ok ? 'st-ok' : 'st-bad';
          const ic = running ? 'loader' : ok ? 'checkCircle' : 'xCircle';
          const label = running ? (c.status === 'queued' ? 'Queued' : 'Running') : ok ? 'Passed' : 'Failed';
          return `<div class="gd-check"><span class="${cls}">${icon(ic)}</span><span class="name">${esc(c.name)}</span><span class="state">${label}</span></div>`;
        }).join('')
      : '<div class="gd-empty-mini">No checks reported for this head commit.</div>';
    const when = p.state === 'merged'
      ? `merged <span data-live="ago" data-at="${esc(p.updatedAt)}">${L.formatRelative(p.updatedAt, Date.now())}</span>`
      : `updated <span data-live="ago" data-at="${esc(p.updatedAt)}">${L.formatRelative(p.updatedAt, Date.now())}</span>`;
    const body = detail
      ? `<div class="gd-prose"><p>${esc((detail.body || '').trim() || 'No description provided.')}</p></div>`
      : `<div class="gd-empty-mini">${state.pullDetailLoading ? 'Loading description…' : state.pullDetailError ? describeError({ code: state.pullDetailError }) : 'Description unavailable.'}</div>`;
    const stats = detail
      ? `<div class="gd-statline"><span><b>${detail.changedFiles}</b> files</span><span class="add">+${detail.additions}</span><span class="del">−${detail.deletions}</span><span class="sep"></span><span>${detail.commitsCount} commit${detail.commitsCount === 1 ? '' : 's'}</span><span class="sep"></span><span>${detail.commentsCount} comment${detail.commentsCount === 1 ? '' : 's'}</span>${mergeablePill(p)}${reviewPill(p)}</div>`
      : `<div class="gd-statline">${mergeablePill(p)}${reviewPill(p)}</div>`;
    const labels = (p.labels || []).length ? `<div class="gd-detail-foot">${p.labels.map((label) => `<span class="gd-label">${esc(label)}</span>`).join('')}</div>` : '';
    return `<article class="run-detail" aria-label="Pull request #${p.number}">
      <div class="rd-inner">
        <button class="detail-back" type="button" data-action="show-list">${icon('arrowLeft')} All pull requests</button>
        <div class="rd-top">
          ${pill(prStateMeta(p))}
          ${p.autoQueue ? '<span class="ev-badge auto">Auto queue</span>' : ''}
          ${p.isDraft ? '<span class="gd-pill plain">Draft</span>' : ''}
          <div class="rd-actions">
            <button class="gd-btn" type="button" data-action="open-pr" data-pr="${p.number}">${icon('external')} Open on GitHub</button>
            <button class="gd-btn" type="button" data-action="explain-pr" data-pr="${p.number}">${icon('sparkle')} Explain with Agent</button>
          </div>
        </div>
        <h1 class="rd-title">${esc(p.title)}</h1>
        <div class="rd-meta">
          <span>${icon('gitPull')} <span class="m">${esc(p.author || 'unknown')}</span></span>
          <span>${icon('gitBranch')} <code>${esc(p.headRefName)}</code> → <code>${esc(p.baseRefName)}</code></span>
          <span>${icon('clock')} ${when}</span>
        </div>
        ${stats}
        <div class="rd-divider"></div>
        <section>
          <div class="sec-head"><span class="sec-title">${icon('checkCircle')} Checks</span><span class="sec-meta">${(p.checks || []).filter((c) => c.status === 'completed').length} of ${(p.checks || []).length} completed</span></div>
          <div class="gd-checks">${checks}</div>
        </section>
        <section>
          <div class="sec-head"><span class="sec-title">${icon('book')} Description</span></div>
          ${body}
        </section>
        ${labels}
        <div class="gd-readonly">${icon('lock')}<span><b>Read-only here.</b> Merging, approving and commenting stay on GitHub; GitDesk reads this repository through the sign-in on this Mac.</span></div>
      </div>
    </article>`;
  }
  function renderPulls() {
    const sel = activePull();
    const filters = [['open', 'Open'], ['closed', 'Closed'], ['all', 'All']]
      .map(([value, label]) => `<button class="fchip${state.pullsState === value ? ' active' : ''}" type="button" data-action="set-pr-filter" data-filter="${value}">${label}</button>`).join('');
    let listHtml;
    if (state.pullsLoading && !state.pullsLoaded) listHtml = loadingBox('Loading pull requests…');
    else if (state.pullsError && !state.pulls.length) listHtml = errorBox(describeError({ code: state.pullsError }));
    else if (!state.pulls.length) listHtml = emptyBox('No pull requests here', 'Nothing matches this filter. Choose another state or open the repository on GitHub.');
    else listHtml = state.pulls.map(pullRowHtml).join('');
    return `<section class="ga-view" aria-label="Pull requests">
      <header class="ga-head"><div class="ga-head-main"><div class="ga-eyebrow">${icon('gitPull')} GitHub · ${esc(repoLabel())}</div><h1 class="ga-title">Pull requests</h1><div class="ga-lede">Open, merged and closed pull requests for this repository. Auto queue trains carry a badge; merging stays a human decision on GitHub.</div></div><div class="ga-head-actions"><span class="ga-updated"><span class="live-dot"></span><span data-live="updated">Updated ${L.formatUpdated((Date.now() - state.updatedAt) / 1000)}</span></span><button class="gd-btn" type="button" data-action="refresh"${state.refreshing ? ' disabled' : ''}>${icon('refresh', state.refreshing ? 'spin' : '')} Refresh</button></div></header>
      <div class="ga-filters"><span class="chip-row">${filters}</span><span class="ga-count">${state.pulls.length} pull request${state.pulls.length === 1 ? '' : 's'}</span></div>
      <div class="ga-runs-wrap"><div class="runs-grid${sel ? ' has-detail' : ' no-detail'}${state.showListOnNarrow ? ' show-list' : ''}">
        <div class="runs-list">${listHtml}</div>
        ${sel ? pullDetailHtml(sel, state.pullDetail && state.pullDetail.number === sel.number ? state.pullDetail : null) : ''}
      </div></div>
    </section>`;
  }

  function issueRowHtml(issue) {
    const st = issueStateMeta(issue);
    const sel = activeIssue();
    return `<button class="run-row${sel && sel.number === issue.number ? ' sel' : ''}" type="button" data-action="select-issue" data-issue="${issue.number}">
      <span class="run-ic ${issue.state === 'closed' ? 'st-neutral' : 'st-run'}">${icon(st.icon)}</span>
      <span class="run-main">
        <span class="run-top"><span class="run-wf">#${issue.number} · ${esc(issue.author || 'unknown')}</span><span class="run-time" data-live="ago" data-at="${esc(issue.updatedAt)}">${L.formatRelative(issue.updatedAt, Date.now())}</span></span>
        <span class="run-title">${esc(issue.title)}</span>
        <span class="run-meta">
          ${(issue.labels || []).map((label) => `<span class="gd-label">${esc(label)}</span>`).join('')}
          <span class="gd-muted">${issue.commentsCount} comment${issue.commentsCount === 1 ? '' : 's'}</span>
        </span>
      </span>
    </button>`;
  }
  function issueDetailHtml(summary, detail) {
    const issue = detail || summary;
    const when = `updated <span data-live="ago" data-at="${esc(issue.updatedAt)}">${L.formatRelative(issue.updatedAt, Date.now())}</span>`;
    const body = detail
      ? `<div class="gd-prose"><p>${esc((detail.body || '').trim() || 'No description provided.')}</p></div>`
      : `<div class="gd-empty-mini">${state.issueDetailLoading ? 'Loading description…' : state.issueDetailError ? describeError({ code: state.issueDetailError }) : 'Description unavailable.'}</div>`;
    return `<article class="run-detail" aria-label="Issue #${issue.number}">
      <div class="rd-inner">
        <button class="detail-back" type="button" data-action="show-list">${icon('arrowLeft')} All issues</button>
        <div class="rd-top">
          ${pill(issueStateMeta(issue))}
          <div class="rd-actions">
            <button class="gd-btn" type="button" data-action="open-issue" data-issue="${issue.number}">${icon('external')} Open on GitHub</button>
            <button class="gd-btn" type="button" data-action="explain-issue" data-issue="${issue.number}">${icon('sparkle')} Explain with Agent</button>
          </div>
        </div>
        <h1 class="rd-title">${esc(issue.title)}</h1>
        <div class="rd-meta">
          <span>${icon('issue')} <span class="m">#${issue.number}</span></span>
          <span>${icon('gitBranch')} opened by <span class="m">${esc(issue.author || 'unknown')}</span></span>
          <span>${icon('clock')} ${when}</span>
          <span>${icon('book')} ${issue.commentsCount} comment${issue.commentsCount === 1 ? '' : 's'}</span>
        </div>
        ${(issue.labels || []).length ? `<div class="gd-detail-foot">${issue.labels.map((label) => `<span class="gd-label">${esc(label)}</span>`).join('')}</div>` : ''}
        <div class="rd-divider"></div>
        <section>
          <div class="sec-head"><span class="sec-title">${icon('book')} Description</span></div>
          ${body}
        </section>
        <div class="gd-readonly">${icon('lock')}<span><b>Read-only here.</b> Replying, labelling and closing stay on GitHub; GitDesk reads this repository through the sign-in on this Mac.</span></div>
      </div>
    </article>`;
  }
  function renderIssues() {
    const sel = activeIssue();
    const filters = [['open', 'Open'], ['closed', 'Closed'], ['all', 'All']]
      .map(([value, label]) => `<button class="fchip${state.issuesState === value ? ' active' : ''}" type="button" data-action="set-issue-filter" data-filter="${value}">${label}</button>`).join('');
    let listHtml;
    if (state.issuesLoading && !state.issuesLoaded) listHtml = loadingBox('Loading issues…');
    else if (state.issuesError && !state.issues.length) listHtml = errorBox(describeError({ code: state.issuesError }));
    else if (!state.issues.length) listHtml = emptyBox('No issues here', 'Nothing matches this filter. Choose another state or open the repository on GitHub.', 'issue');
    else listHtml = state.issues.map(issueRowHtml).join('');
    return `<section class="ga-view" aria-label="Issues">
      <header class="ga-head"><div class="ga-head-main"><div class="ga-eyebrow">${icon('issue')} GitHub · ${esc(repoLabel())}</div><h1 class="ga-title">Issues</h1><div class="ga-lede">Open and closed issues for this repository, with labels, comments and the description. Replying and labelling stay on GitHub.</div></div><div class="ga-head-actions"><span class="ga-updated"><span class="live-dot"></span><span data-live="updated">Updated ${L.formatUpdated((Date.now() - state.updatedAt) / 1000)}</span></span><button class="gd-btn" type="button" data-action="refresh"${state.refreshing ? ' disabled' : ''}>${icon('refresh', state.refreshing ? 'spin' : '')} Refresh</button></div></header>
      <div class="ga-filters"><span class="chip-row">${filters}</span><span class="ga-count">${state.issues.length} issue${state.issues.length === 1 ? '' : 's'}</span></div>
      <div class="ga-runs-wrap"><div class="runs-grid${sel ? ' has-detail' : ' no-detail'}${state.showListOnNarrow ? ' show-list' : ''}">
        <div class="runs-list">${listHtml}</div>
        ${sel ? issueDetailHtml(sel, state.issueDetail && state.issueDetail.number === sel.number ? state.issueDetail : null) : ''}
      </div></div>
    </section>`;
  }

  function renderBranches() {
    let inner;
    if (state.branchesLoading && !state.branchesLoaded) inner = loadingBox('Loading branches…');
    else if (state.branchesError && !state.branches.length) inner = errorBox(describeError({ code: state.branchesError }));
    else if (!state.branches.length) inner = emptyBox('No remote branches found', 'This repository has no branches readable on origin.');
    else inner = state.branches.map((b) => `<div class="gd-branch">
      <span class="ic">${icon(b.isDefault ? 'lock' : 'gitBranch')}</span>
      <div>
        <div class="gd-branch-name"><code>${esc(b.name)}</code>${b.isDefault ? '<span class="gd-label blue">default</span>' : ''}${b.protected ? '<span class="gd-label">protected</span>' : ''}${b.autoQueue ? '<span class="ev-badge auto">Auto queue</span>' : ''}</div>
        <div class="gd-branch-commit"><span class="sha">${esc(b.sha)}</span><span>${esc(b.commit || 'No commit message')}</span></div>
      </div>
      <div class="gd-branch-side">
        <span class="gd-branch-when" data-live="ago" data-at="${esc(b.updatedAt || '')}">${b.updatedAt ? L.formatRelative(b.updatedAt, Date.now()) : ''}</span>
        <div class="gd-branch-actions">
          <button class="gd-btn ghost" type="button" data-action="open-branch" data-branch="${esc(b.name)}">${icon('external')} Open</button>
        </div>
      </div>
    </div>`).join('');
    return `<section class="ga-view" aria-label="Branches">
      <header class="ga-head"><div class="ga-head-main"><div class="ga-eyebrow">${icon('gitBranch')} origin · ${esc(repoLabel())}</div><h1 class="ga-title">Branches</h1><div class="ga-lede">Remote branches on origin. The <code>auto/YYYY-MM-DD</code> train is the Auto queue integration branch; the protected default branch stays read-only here.</div></div><div class="ga-head-actions"><span class="ga-updated"><span class="live-dot"></span><span data-live="updated">Updated ${L.formatUpdated((Date.now() - state.updatedAt) / 1000)}</span></span><button class="gd-btn" type="button" data-action="refresh"${state.refreshing ? ' disabled' : ''}>${icon('refresh', state.refreshing ? 'spin' : '')} Refresh</button></div></header>
      <div class="gd-branches">
        <div class="gd-branch-list"${state.branches.length && !state.branchesLoading ? '' : ' hidden'}>${inner}</div>
        ${state.branches.length && !state.branchesLoading ? '' : inner}
        <div class="sch-footer">${icon('info')}<span><b>Read-only.</b> Creating, deleting and pushing branches happens in your terminal or on GitHub; GitDesk shows what is on origin through <code>gh</code>.</span></div>
      </div>
    </section>`;
  }

  function renderOverview() {
    const openPulls = state.pulls.filter((p) => p.state === 'open');
    const openIssues = state.issues.filter((i) => i.state === 'open');
    const latestRuns = state.runs.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 3);
    const prRows = openPulls.slice(0, 3).map((p) => {
      const cs = checkSummary(p.checks);
      return `<button class="gd-ov-row" type="button" data-action="select-pr" data-pr="${p.number}">
        <span class="ic st-run">${icon('gitPull')}</span>
        <span class="gd-ov-main"><span class="gd-ov-title">${esc(p.title)}</span><span class="gd-ov-meta"><span>#${p.number}</span>${p.autoQueue ? '<span class="ev-badge auto">Auto queue</span>' : ''}${p.isDraft ? '<span class="gd-label">Draft</span>' : ''}<span class="gd-pill ${cs.cls}">${icon(cs.icon)}${cs.label}</span></span></span>
        <span class="gd-ov-when" data-live="ago" data-at="${esc(p.updatedAt)}">${L.formatRelative(p.updatedAt, Date.now())}</span>
      </button>`;
    }).join('');
    const issueRows = openIssues.slice(0, 3).map((issue) => `<button class="gd-ov-row" type="button" data-action="select-issue" data-issue="${issue.number}">
        <span class="ic st-run">${icon('issue')}</span>
        <span class="gd-ov-main"><span class="gd-ov-title">${esc(issue.title)}</span><span class="gd-ov-meta"><span>#${issue.number}</span>${(issue.labels || []).map((label) => `<span class="gd-label">${esc(label)}</span>`).join('')}<span>${issue.commentsCount} comment${issue.commentsCount === 1 ? '' : 's'}</span></span></span>
        <span class="gd-ov-when" data-live="ago" data-at="${esc(issue.updatedAt)}">${L.formatRelative(issue.updatedAt, Date.now())}</span>
      </button>`).join('');
    const runRows = latestRuns.map((run) => {
      const st = L.statusInfo(run);
      const cls = st.kind === 'bad' ? 'st-bad' : st.kind === 'ok' ? 'st-ok' : st.kind === 'run' ? 'st-run' : 'st-neutral';
      return `<button class="gd-ov-row" type="button" data-action="overview-run" data-run="${esc(run.id)}">
        <span class="ic ${cls}">${icon(st.icon)}</span>
        <span class="gd-ov-main"><span class="gd-ov-title">${esc(run.workflowName)} · ${esc(run.title || ('#' + run.runNumber))}</span><span class="gd-ov-meta">${esc(L.eventMeta(run.event).label)}<span class="gd-muted">·</span><span class="run-branch">${esc(run.branch)}</span><span class="gd-muted">·</span><span>${esc(st.label)}</span></span></span>
        <span class="gd-ov-when" data-live="ago" data-at="${esc(run.createdAt)}">${L.formatRelative(run.createdAt, Date.now())}</span>
      </button>`;
    }).join('');
    const branchRows = state.branches.slice(0, 4).map((b) => `<button class="gd-ov-row" type="button" data-action="view-branches">
        <span class="ic">${icon(b.isDefault ? 'lock' : 'gitBranch')}</span>
        <span class="gd-ov-main"><span class="gd-ov-title"><code class="gd-code">${esc(b.name)}</code></span><span class="gd-ov-meta">${b.isDefault ? '<span class="gd-label blue">default</span>' : ''}${b.autoQueue ? '<span class="ev-badge auto">Auto queue</span>' : ''}<span>${esc(b.commit || '')}</span></span></span>
        <span class="gd-ov-when" data-live="ago" data-at="${esc(b.updatedAt || '')}">${b.updatedAt ? L.formatRelative(b.updatedAt, Date.now()) : ''}</span>
      </button>`).join('');
    const loading = (!state.pullsLoaded && state.pullsLoading) || (!state.issuesLoaded && state.issuesLoading) || (!state.branchesLoaded && state.branchesLoading);
    const repo = state.status && state.status.repo;
    const repoStrip = `<div class="gd-repo-strip"><span>${icon('book')} <b>GitHub repository</b></span><span>${icon('gitBranch')} default <b>${esc(repo ? repo.defaultBranch : '—')}</b></span><span>${icon('gitPull')} <b>${openPulls.length}</b> open PR${openPulls.length === 1 ? '' : 's'}</span><span>${icon('issue')} <b>${openIssues.length}</b> open issue${openIssues.length === 1 ? '' : 's'}</span></div>`;
    return `<section class="ga-view" aria-label="Repository overview">
      <header class="ga-head"><div class="ga-head-main"><div class="ga-eyebrow">${icon('gitPull')} GitHub · ${esc(repoLabel())}</div><h1 class="ga-title">Repository overview</h1><div class="ga-lede">Pull requests, issues, branches and Actions for this repository, read through your existing <code>gh</code> sign-in. Pick a row to open it here; mutating actions stay on GitHub.</div>${repoStrip}</div>
        <div class="ga-head-actions"><span class="ga-updated"><span class="live-dot"></span><span data-live="updated">Updated ${L.formatUpdated((Date.now() - state.updatedAt) / 1000)}</span></span><button class="gd-btn" type="button" data-action="refresh"${state.refreshing ? ' disabled' : ''}>${icon('refresh', state.refreshing ? 'spin' : '')} Refresh</button></div></header>
      <div class="gd-overview">
        <div class="gd-ov-grid">
          <div>
            <div class="gd-card">
              <div class="gd-card-head"><span class="gd-card-title">${icon('gitPull')} Open pull requests <span class="gd-count">${openPulls.length}</span></span><button class="gd-linkbtn" type="button" data-action="view-pulls">View all ${icon('arrowRight')}</button></div>
              <div class="gd-card-body">${prRows || (state.pullsLoading ? '<div class="gd-empty-mini">Loading pull requests…</div>' : '<div class="gd-empty-mini">No open pull requests right now.</div>')}</div>
            </div>
            <div class="gd-card">
              <div class="gd-card-head"><span class="gd-card-title">${icon('issue')} Open issues <span class="gd-count">${openIssues.length}</span></span><button class="gd-linkbtn" type="button" data-action="view-issues">View all ${icon('arrowRight')}</button></div>
              <div class="gd-card-body">${issueRows || (state.issuesLoading ? '<div class="gd-empty-mini">Loading issues…</div>' : '<div class="gd-empty-mini">No open issues right now.</div>')}</div>
            </div>
          </div>
          <div>
            <div class="gd-card">
              <div class="gd-card-head"><span class="gd-card-title">${icon('play')} Latest Actions runs <span class="gd-count">${state.runs.length}</span></span><button class="gd-linkbtn" type="button" data-action="view-runs">View all ${icon('arrowRight')}</button></div>
              <div class="gd-card-body">${runRows || '<div class="gd-empty-mini">No workflow runs yet.</div>'}</div>
            </div>
            <div class="gd-card">
              <div class="gd-card-head"><span class="gd-card-title">${icon('gitBranch')} Branches <span class="gd-count">${state.branches.length}</span></span><button class="gd-linkbtn" type="button" data-action="view-branches">View all ${icon('arrowRight')}</button></div>
              <div class="gd-card-body">${branchRows || (state.branchesLoading ? '<div class="gd-empty-mini">Loading branches…</div>' : '<div class="gd-empty-mini">No remote branches readable.</div>')}</div>
            </div>
          </div>
        </div>
        ${loading ? '' : ''}
      </div>
    </section>`;
  }

  async function openGithubTarget(target) {
    const res = await gh('openPath', { target });
    if (res && res.ok) toast('Opened on GitHub in your browser', 'external');
    else toast((res && (res.message || res.error)) || "Couldn't open GitHub in the browser.", 'alert');
  }
  async function explainPull(number) {
    const p = (state.pullDetail && state.pullDetail.number === number ? state.pullDetail : state.pulls.find((x) => x.number === number));
    if (!p) return;
    await request('agent.useSkill', { name: 'gitdesk' });
    const res = await request('agent.attachContext', { key: 'pull-' + number, label: 'Pull request #' + number, text: L.buildPullContext(p) });
    if (res && res.ok) toast('Pull request attached to the Agent chat', 'sparkle');
    else toast((res && (res.message || res.error)) || "Couldn't attach the pull request.", 'alert');
  }
  async function explainIssue(number) {
    const issue = (state.issueDetail && state.issueDetail.number === number ? state.issueDetail : state.issues.find((x) => x.number === number));
    if (!issue) return;
    await request('agent.useSkill', { name: 'gitdesk' });
    const res = await request('agent.attachContext', { key: 'issue-' + number, label: 'Issue #' + number, text: L.buildIssueContext(issue) });
    if (res && res.ok) toast('Issue attached to the Agent chat', 'sparkle');
    else toast((res && (res.message || res.error)) || "Couldn't attach the issue.", 'alert');
  }
  /* ---------- sidebar panel and title ---------- */
  function panelIdForRun() { return 'runs'; }
  function syncPanel() {
    const connected = isConnected();
    const actions = {};
    const openPullCount = connected && state.pullsLoaded && state.pullsState === 'open' ? state.pulls.filter((p) => p.state === 'open').length : undefined;
    const openIssueCount = connected && state.issuesLoaded && state.issuesState === 'open' ? state.issues.filter((i) => i.state === 'open').length : undefined;
    const repoViews = [
      { id: 'overview', label: 'Overview', active: connected && state.view === 'overview' },
      { id: 'pulls', label: 'Pull requests', count: openPullCount, active: connected && state.view === 'pulls' },
      { id: 'issues', label: 'Issues', count: openIssueCount, active: connected && state.view === 'issues' },
      { id: 'branches', label: 'Branches', count: connected && state.branchesLoaded ? state.branches.length : undefined, active: connected && state.view === 'branches' },
    ];
    const repoItems = repoViews.map((item) => {
      const entry = { id: item.id, label: item.label };
      if (item.count !== undefined) entry.count = item.count;
      if (item.active) entry.active = true;
      if (!connected) entry.disabled = true;
      actions[item.id] = () => openView(item.id);
      return entry;
    });
    const actionItems = [
      { id: 'runs', label: 'Runs', count: connected ? state.runs.length : undefined, active: connected && state.view === 'runs' && state.workflowFilter === 'all', disabled: !connected },
      { id: 'schedules', label: 'Schedules', count: connected ? state.workflows.filter((wf) => wf.triggers && wf.triggers.schedules && wf.triggers.schedules.length).length : undefined, active: connected && state.view === 'schedules', disabled: !connected },
    ].map((item) => {
      const entry = { id: item.id, label: item.label };
      if (item.count !== undefined) entry.count = item.count;
      if (item.active) entry.active = true;
      if (item.disabled) entry.disabled = true;
      actions[item.id] = item.id === 'runs' ? switchToRunsAll : switchToSchedules;
      return entry;
    });
    const sections = [
      { heading: 'Repository', items: repoItems },
      { heading: 'Actions', items: actionItems },
    ];
    if (connected && state.workflows.length) {
      const wfItems = state.workflows.map((wf) => {
        const active = state.view === 'runs' && state.workflowFilter === wf.file;
        const item = { id: wf.panelId, label: String(wf.name || wf.file).slice(0, 48) };
        if (active) item.active = true;
        actions[wf.panelId] = () => applyWorkflowFilter(wf.file);
        return item;
      });
      sections.push({ heading: 'Workflows', items: wfItems });
    }
    state.panelActions = actions;
    const panel = { sections };
    const sig = JSON.stringify(panel);
    if (sig === state.lastPanelSig) return;
    state.lastPanelSig = sig;
    void request('surface.setPanel', panel);
  }

  function syncTitle() {
    let title = 'GitDesk';
    if (isConnected()) {
      switch (state.view) {
        case 'overview': title = 'GitDesk — Overview'; break;
        case 'pulls': title = state.pullDetail ? ('GitDesk — Pull request #' + state.pullDetail.number).slice(0, 60) : 'GitDesk — Pull requests'; break;
        case 'issues': title = state.issueDetail ? ('GitDesk — Issue #' + state.issueDetail.number).slice(0, 60) : 'GitDesk — Issues'; break;
        case 'branches': title = 'GitDesk — Branches'; break;
        case 'schedules': title = 'GitDesk — Schedules'; break;
        default:
          if (state.detail) title = ('GitDesk — ' + state.detail.workflowName + ' #' + state.detail.runNumber).slice(0, 60);
          else if (state.workflowFilter !== 'all') {
            const wf = state.workflows.find((w) => w.file === state.workflowFilter);
            if (wf) title = ('GitDesk — ' + wf.name).slice(0, 60);
          }
      }
    }
    if (title === state.lastTitle) return;
    state.lastTitle = title;
    void request('surface.setTitle', { title });
  }

  function onPanelSelect(id) {
    const action = state.panelActions[id];
    if (action) action();
  }

  function switchToRunsAll() {
    const changed = state.view !== 'runs' || state.workflowFilter !== 'all' || state.statusFilter !== 'all';
    state.view = 'runs';
    state.workflowFilter = 'all';
    state.statusFilter = 'all';
    state.showListOnNarrow = false;
    state.listScroll = null;
    savePrefs();
    if (changed) {
      if (!state.runsLoaded || state.runs.length === 0) {
        state.runs = [];
        state.selectedRunId = null;
        state.detail = null;
        state.stepSel = null;
      }
      render();
      void (async () => { await loadRuns({}); if (state.selectedRunId) await loadSelectedDetail({}); })();
    } else {
      render();
    }
  }

  function switchToSchedules() {
    const needAll = state.workflowFilter !== 'all';
    state.view = 'schedules';
    state.showListOnNarrow = false;
    if (needAll) {
      state.workflowFilter = 'all';
      state.runs = [];
      state.selectedRunId = null;
      state.detail = null;
      state.stepSel = null;
    }
    savePrefs();
    render();
    if (needAll || !state.runsLoaded) void loadRuns({});
  }

  function applyWorkflowFilter(file) {
    state.view = 'runs';
    if (state.workflowFilter === file) { render(); return; }
    state.workflowFilter = file;
    state.runs = [];
    state.runsLoaded = false;
    state.selectedRunId = null;
    state.detail = null;
    state.stepSel = null;
    state.showListOnNarrow = false;
    state.listScroll = null;
    savePrefs();
    render();
    void (async () => { await loadRuns({}); if (state.selectedRunId) await loadSelectedDetail({}); })();
  }

  function openRunFromSchedules(id) {
    state.view = 'runs';
    state.workflowFilter = 'all';
    state.statusFilter = 'all';
    state.showListOnNarrow = false;
    state.listScroll = null;
    savePrefs();
    const known = state.runs.some((r) => r.id === id);
    if (known) {
      setSelectedRun(id);
      render();
      void loadSelectedDetail({});
    } else {
      state.runs = [];
      state.selectedRunId = null;
      state.detail = null;
      render();
      void (async () => { await loadRuns({}); if (state.selectedRunId) await loadSelectedDetail({}); })();
    }
  }

  /* ---------- actions ---------- */
  async function selectRun(id) {
    if (!id || state.selectedRunId === id) return;
    setSelectedRun(id);
    render();
    await loadSelectedDetail({});
  }

  async function selectStep(runId, jobId, stepNumber) {
    if (!state.detail || state.detail.id !== runId) return;
    state.stepSel = { runId, jobId, step: Number(stepNumber) };
    state.logScroll = null;
    state.lastLogKey = null;
    render();
    await ensureLogForSelection();
    render();
  }

  async function retryLog() {
    const detail = state.detail;
    if (!detail) return;
    const step = selectedStepInfo(detail);
    if (!step) return;
    const key = detail.id + ':job:' + step.job.id;
    delete state.logs[key];
    render();
    await ensureLogForSelection();
    render();
  }

  function makeDispatchModal(workflowPanelId) {
    const list = dispatchableWorkflows();
    const wf = list.find((w) => w.panelId === workflowPanelId) || list[0];
    if (!wf) return null;
    const repo = state.status && state.status.repo;
    return {
      type: 'dispatch',
      workflowId: wf.panelId,
      ref: (repo && repo.defaultBranch) || 'main',
      inputs: L.defaultInputValues(wf.triggers.dispatch.inputs),
      submitting: false,
      error: null,
    };
  }

  function openDispatch(workflowPanelId) {
    const modal = makeDispatchModal(workflowPanelId);
    if (!modal) return;
    state.modal = modal;
    render();
  }

  function openCancel(runId) {
    state.modal = { type: 'cancel', runId: runId, submitting: false, error: null };
    render();
  }

  function closeModal() {
    const modal = state.modal;
    if (modal && modal.submitting) return;
    state.modal = null;
    render();
  }

  async function submitDispatch() {
    const modal = state.modal;
    if (!modal || modal.type !== 'dispatch' || modal.submitting) return;
    const wf = workflowByPanelId(modal.workflowId);
    if (!wf) return;
    const inputsSchema = wf.triggers.dispatch.inputs;
    const ref = String(modal.ref || '').trim();
    const validation = L.validateDispatch(inputsSchema, ref, modal.inputs || {});
    if (validation) {
      modal.error = validation;
      renderModal();
      return;
    }
    modal.ref = ref;
    modal.error = null;
    modal.submitting = true;
    renderModal();
    const payloadInputs = {};
    inputsSchema.forEach((input) => {
      const value = modal.inputs && modal.inputs[input.name] != null ? String(modal.inputs[input.name]) : '';
      if (value !== '') payloadInputs[input.name] = value;
    });
    const res = await gh('dispatch', { workflow: wf.file, ref: ref, inputs: payloadInputs });
    if (state.modal !== modal) return;
    if (!res.ok) {
      modal.submitting = false;
      modal.error = describeError(res);
      renderModal();
      return;
    }
    state.modal = null;
    state.view = 'runs';
    state.workflowFilter = 'all';
    state.statusFilter = 'all';
    state.runs = [];
    state.runsLoaded = false;
    state.selectedRunId = null;
    state.detail = null;
    state.stepSel = null;
    state.showListOnNarrow = false;
    state.listScroll = null;
    savePrefs();
    render();
    toast(wf.name + ' dispatched on ' + ref, 'play');
    await loadWorkflows();
    await loadRuns({ initial: true });
    const match = state.runs.find((run) => run.workflowName === wf.name && run.event === 'workflow_dispatch' && run.branch === ref);
    if (match) setSelectedRun(match.id);
    render();
    if (state.selectedRunId) await loadSelectedDetail({});
    window.setTimeout(() => { if (isConnected() && !state.modal) void pollOnce(true); }, 2600);
  }

  async function refreshAfterMutation() {
    await loadRuns({ silent: true });
    if (state.selectedRunId) await loadSelectedDetail({});
    window.setTimeout(() => { if (isConnected() && !state.modal) void pollOnce(true); }, 2500);
  }

  async function doRerun(runId, failedOnly) {
    if (state.busyAction) return;
    const run = state.runs.find((r) => r.id === runId);
    state.busyAction = 'rerun';
    render();
    const res = await gh('rerun', { id: runId, failedOnly: failedOnly });
    state.busyAction = '';
    if (!res.ok) {
      toast(describeError(res), 'alert');
      render();
      return;
    }
    const label = run ? run.workflowName + ' #' + run.runNumber : 'the run';
    toast(failedOnly ? 'Re-running failed jobs for ' + label : 'Re-running all jobs for ' + label, 'refresh');
    render();
    await refreshAfterMutation();
  }

  async function confirmCancel() {
    const modal = state.modal;
    if (!modal || modal.type !== 'cancel' || modal.submitting) return;
    modal.submitting = true;
    modal.error = null;
    renderModal();
    const res = await gh('cancel', { id: modal.runId });
    if (state.modal !== modal) return;
    if (!res.ok) {
      modal.submitting = false;
      modal.error = describeError(res);
      renderModal();
      return;
    }
    const run = state.runs.find((r) => r.id === modal.runId);
    state.modal = null;
    state.busyAction = '';
    toast('Run cancelled' + (run ? ' · ' + run.workflowName + ' #' + run.runNumber : ''), 'ban');
    render();
    await refreshAfterMutation();
  }

  async function openRunOnGitHub(runId) {
    if (state.busyAction) return;
    state.busyAction = 'open';
    render();
    const res = await gh('openRun', { id: runId });
    state.busyAction = '';
    const run = state.runs.find((r) => r.id === runId);
    if (!res.ok) toast(describeError(res), 'alert');
    else toast('Opened ' + (run ? run.workflowName + ' #' + run.runNumber : 'the run') + ' on GitHub in your browser', 'external');
    render();
  }

  async function explainWithAgent(runId) {
    if (state.busyAction) return;
    const detail = state.detail && state.detail.id === runId ? state.detail : null;
    if (!detail) return;
    state.busyAction = 'agent';
    render();
    await ensureLogForSelection();
    const step = selectedStepInfo(detail);
    let logText = '';
    if (step) {
      const entry = state.logs[detail.id + ':job:' + step.job.id];
      if (entry && entry.status === 'ready') logText = entry.text;
    }
    const text = L.buildRunContext(detail, logText);
    const label = L.contextLabel(detail);
    await request('agent.useSkill', { name: 'gitdesk' });
    const res = await request('agent.attachContext', { key: 'run-' + detail.id, label: label, text: text });
    state.busyAction = '';
    if (res && res.ok) {
      state.agentAttachedRunId = detail.id;
      toast('Log excerpt attached to the Agent chat', 'sparkle');
    } else {
      toast((res && (res.error || res.message)) || "Couldn't attach the context to the Agent chat.", 'alert');
    }
    render();
  }

  /* ---------- time and log helpers ---------- */
  function elapsedSeconds(iso) {
    if (!iso) return 0;
    const t = new Date(iso).getTime();
    if (!isFinite(t)) return 0;
    return Math.max(0, Math.round((Date.now() - t) / 1000));
  }
  function runDurationSeconds(run) {
    const start = run.startedAt || run.createdAt;
    if (!start) return null;
    if (run.status === 'completed') {
      const a = new Date(start).getTime();
      const b = new Date(run.updatedAt || run.createdAt).getTime();
      if (isFinite(a) && isFinite(b) && b >= a) return Math.round((b - a) / 1000);
      return null;
    }
    return null;
  }
  function runDurationLabel(run) {
    if (run.status === 'queued' || run.status === 'waiting' || run.status === 'pending' || run.status === 'requested') return 'Queued';
    if (run.status === 'in_progress') {
      if (!run.startedAt) return 'running';
      return `<span data-live="elapsed" data-since="${esc(run.startedAt)}">${L.formatDuration(elapsedSeconds(run.startedAt))}</span>`;
    }
    const secs = runDurationSeconds(run);
    return secs != null ? L.formatDuration(secs) : '';
  }
  function durationDetail(run) {
    if (run.status === 'queued' || run.status === 'waiting' || run.status === 'pending' || run.status === 'requested') return 'waiting for a runner';
    if (run.status === 'in_progress') {
      if (!run.startedAt) return 'running';
      return `running <span data-live="elapsed" data-since="${esc(run.startedAt)}">${L.formatDuration(elapsedSeconds(run.startedAt))}</span>`;
    }
    const secs = runDurationSeconds(run);
    return secs != null ? 'took ' + L.formatDuration(secs) : '';
  }
  function stepDurationLabel(step, job) {
    if (step.status === 'in_progress') return 'running';
    if (step.status === 'queued') return 'queued';
    if (step.startedAt && step.completedAt) {
      const a = new Date(step.startedAt).getTime();
      const b = new Date(step.completedAt).getTime();
      if (isFinite(a) && isFinite(b) && b >= a) return L.formatDuration((b - a) / 1000);
    }
    return '';
  }
  function jobDurationLabel(job) {
    if (job.status === 'in_progress') return 'running';
    if (job.status === 'queued') return 'queued';
    const steps = job.steps || [];
    const total = steps.reduce((acc, step) => {
      if (!step.startedAt || !step.completedAt) return acc;
      const a = new Date(step.startedAt).getTime();
      const b = new Date(step.completedAt).getTime();
      if (!isFinite(a) || !isFinite(b) || b < a) return acc;
      return acc + (b - a) / 1000;
    }, 0);
    return total > 0 ? L.formatDuration(total) : '';
  }
  function logLineClass(line) {
    const raw = String(line || '');
    const text = raw.trim();
    if (text.includes('##[error]') || /(?:^|[\s\t])Error:/.test(raw) || /^(?:FAIL\s|npm error|curl: \()/i.test(text)) return 'err';
    if (text.includes('##[warning]') || /(?:^|[\s\t])warning:/.test(raw)) return 'warn';
    if (/^##\[/.test(text)) return 'dim';
    if (/^(?:\$ |\[auto-queue\])/.test(text)) return 'cmd';
    return '';
  }
  function updatedLabel() {
    if (!state.updatedAt) return 'not updated yet';
    return L.formatUpdated((Date.now() - state.updatedAt) / 1000);
  }

  /* ---------- rendering: runs ---------- */
  function runRowHtml(run) {
    const info = L.statusInfo(run);
    const ev = L.eventMeta(run.event);
    const sel = run.id === state.selectedRunId;
    const distinct = run.title && run.title !== run.workflowName;
    const sha = run.sha ? String(run.sha).slice(0, 7) : '';
    return `<button class="run-row${sel ? ' sel' : ''}${distinct ? '' : ' no-title'}" type="button" data-action="select-run" data-run="${esc(run.id)}"${sel ? ' aria-current="true"' : ''}>
      <span class="run-ic">${icon(info.icon, `${info.cls}${info.spin ? ' spin' : ''}`)}</span>
      <span class="run-main">
        <span class="run-top"><span class="run-wf">${esc(run.workflowName || 'Workflow')}</span><span class="run-time" data-live="ago" data-at="${esc(run.createdAt)}">${L.formatRelative(run.createdAt)}</span></span>
        ${distinct ? `<span class="run-title">${esc(run.title)}</span>` : ''}
        <span class="run-meta"><span class="ev-badge ${ev.cls}">${esc(ev.label)}</span><span class="run-branch">${esc(run.branch || '—')}</span>${sha ? `<span class="run-sha">${esc(sha)}</span>` : ''}<span class="run-dur">${runDurationLabel(run)}</span></span>
      </span>
    </button>`;
  }

  function detailActionsHtml(detail) {
    const busy = !!state.busyAction;
    const parts = [];
    if (detail.conclusion === 'failure' || detail.conclusion === 'timed_out') {
      parts.push(`<button class="btn secondary small" type="button" data-action="rerun" data-run="${esc(detail.id)}" data-mode="failed"${busy ? ' disabled' : ''} title="Re-run failed jobs">${icon(state.busyAction === 'rerun' ? 'refresh' : 'refresh', state.busyAction === 'rerun' ? 'spin' : '')} Re-run failed jobs</button>`);
    }
    if (detail.conclusion === 'cancelled') {
      parts.push(`<button class="btn secondary small" type="button" data-action="rerun" data-run="${esc(detail.id)}" data-mode="all"${busy ? ' disabled' : ''} title="Re-run all jobs">${icon('refresh', state.busyAction === 'rerun' ? 'spin' : '')} Re-run all jobs</button>`);
    }
    if (detail.status === 'in_progress' || detail.status === 'queued' || detail.status === 'waiting' || detail.status === 'pending' || detail.status === 'requested') {
      parts.push(`<button class="btn secondary small" type="button" data-action="ask-cancel" data-run="${esc(detail.id)}"${busy ? ' disabled' : ''}>${icon('ban')} Cancel run</button>`);
    }
    parts.push(`<button class="btn ghost small" type="button" data-action="open-run" data-run="${esc(detail.id)}"${busy ? ' disabled' : ''}>${icon('external')} Open on GitHub</button>`);
    if (detail.conclusion === 'failure' || detail.conclusion === 'timed_out') {
      const attached = state.agentAttachedRunId === detail.id;
      parts.push(`<button class="btn secondary small" type="button" data-action="explain-run" data-run="${esc(detail.id)}"${busy ? ' disabled' : ''}>${icon(state.busyAction === 'agent' ? 'refresh' : 'sparkle', state.busyAction === 'agent' ? 'spin' : '')} ${attached ? 'Attached to Agent' : 'Explain with Agent'}</button>`);
    }
    return parts.join('');
  }

  function logPanelHtml(detail) {
    if (detail.status === 'queued' || detail.status === 'waiting' || detail.status === 'pending' || detail.status === 'requested') {
      return `<div class="log-wait">${icon('clock')}<span>Waiting for a runner. Logs appear once the job starts.</span></div>`;
    }
    if (detail.status !== 'completed') {
      return `<div class="log-wait">${icon('loader', 'spin')}<span>Logs are published when the job finishes. This run is still in progress.</span></div>`;
    }
    const step = selectedStepInfo(detail);
    if (!step) {
      return `<div class="log-wait">${icon('file')}<span>No step selected.</span></div>`;
    }
    const key = detail.id + ':job:' + step.job.id;
    state.logKey = key;
    const entry = state.logs[key];
    if (!entry || entry.status === 'loading') {
      return `<div class="log-wait">${icon('loader', 'spin')}<span>Loading the tail of the ${esc(step.job.name)} job…</span></div>`;
    }
    if (entry.status === 'error') {
      return `<div class="log-wait">${icon('alert')}<span>${esc(describeError({ code: entry.code }))}</span><button class="link-btn accent" type="button" data-action="retry-log">Try again</button></div>`;
    }
    if (!entry.text) {
      return `<div class="log-wait">${icon('file')}<span>This job has no log output yet.</span></div>`;
    }
    const lines = String(entry.text).split('\n');
    const rows = lines.map((line, index) => `<div class="log-line ${logLineClass(line)}"><span class="lno">${index + 1}</span><span>${esc(line)}</span></div>`).join('');
    const meta = entry.truncated ? 'last ' + entry.lines + ' lines · clipped to 64 KB' : entry.lines + (entry.lines === 1 ? ' line' : ' lines') + ' · full excerpt';
    return `<div class="log-panel">
      <div class="log-head"><span class="log-title">${icon('terminal')}<span>Log tail · ${esc(step.job.name)} job</span></span><span class="log-meta">${esc(meta)}</span></div>
      <div class="log-body">${rows}</div>
    </div>`;
  }

  function runDetailHtml(detail) {
    const info = L.statusInfo(detail);
    const ev = L.eventMeta(detail.event);
    const jobs = detail.jobs || [];
    const stepCount = allSteps(detail).length;
    const sha = detail.sha && detail.sha !== '—' ? `<code>${esc(String(detail.sha).slice(0, 7))}</code>` : '';
    const jobsHtml = jobs.length ? jobs.map((job) => {
      const collapsed = !!state.collapsedJobs[job.id];
      const jinfo = L.statusInfo(job);
      const stepsHtml = (job.steps || []).map((step) => {
        const si = L.statusInfo(step);
        const isSel = !!(state.stepSel && state.stepSel.runId === detail.id && state.stepSel.jobId === job.id && state.stepSel.step === step.number);
        const failed = step.conclusion === 'failure' || step.conclusion === 'timed_out';
        return `<button class="step-row${isSel ? ' sel' : ''}${failed ? ' failed' : ''}" type="button" data-action="select-step" data-run="${esc(detail.id)}" data-job="${esc(job.id)}" data-step="${step.number}" aria-pressed="${isSel}">
          <span class="step-n">${step.number}</span>${icon(si.icon, `${si.cls}${si.spin ? ' spin' : ''}`)}<span class="step-name">${esc(step.name)}</span><span class="step-dur">${esc(stepDurationLabel(step, job))}</span>
        </button>`;
      }).join('');
      return `<div class="job-card">
        <button class="job-head" type="button" data-action="toggle-job" data-job="${esc(job.id)}" aria-expanded="${!collapsed}">
          ${icon(jinfo.icon, `${jinfo.cls}${jinfo.spin ? ' spin' : ''}`)}<span class="job-name">${esc(job.name)}</span><span class="job-dur">${esc(jobDurationLabel(job))}</span><span class="job-chev">${icon(collapsed ? 'chevronRight' : 'chevronDown')}</span>
        </button>
        ${collapsed ? '' : `<div class="steps">${stepsHtml || `<div class="step-row"><span class="step-name">No steps reported yet.</span></div>`}</div>`}
      </div>`;
    }).join('') : `<div class="log-wait">${icon('clock')}<span>Waiting for a runner. Jobs and steps appear when it starts.</span></div>`;
    const started = detail.startedAt || detail.createdAt;
    const stepName = selectedStepInfo(detail) ? selectedStepInfo(detail).step.name : 'no step selected';
    return `<div class="rd-inner">
      <button class="detail-back" type="button" data-action="show-list">${icon('arrowLeft')} All runs</button>
      <div class="rd-top">
        <span class="status-chip ${info.kind === 'neutral' ? '' : info.kind}">${icon(info.icon, info.spin ? 'spin' : '')}${esc(info.label)}</span>
        <span class="rd-wf">${esc(detail.workflowName || 'Workflow')}</span><span class="rd-num">#${esc(detail.runNumber || '?')}</span>
        <span class="rd-actions">${detailActionsHtml(detail)}</span>
      </div>
      <h2 class="rd-title">${esc(detail.title || detail.workflowName || 'Run')}</h2>
      <div class="rd-meta">
        <span>${icon('zap')}<span class="m">${esc(ev.label)}</span></span>
        <span>${icon('gitBranch')}<span class="m">${esc(detail.branch || '—')}</span>${sha}</span>
        <span>${icon('clock')}Started <span data-live="ago" data-at="${esc(started)}">${L.formatRelative(started)}</span>${durationDetail(detail) ? ` · ${durationDetail(detail)}` : ''}</span>
      </div>
      <div class="rd-divider"></div>
      <div class="sec-head"><span class="sec-title">Jobs</span><span class="sec-meta">${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}${stepCount ? ` · ${stepCount} ${stepCount === 1 ? 'step' : 'steps'}` : ''}</span></div>
      ${jobsHtml}
      <div class="rd-divider"></div>
      <div class="sec-head"><span class="sec-title">Log</span><span class="sec-meta">${esc(stepName)}</span></div>
      ${logPanelHtml(detail)}
    </div>`;
  }

  function renderRuns() {
    const visible = visibleRuns();
    const scoped = state.runs;
    const counts = {
      all: scoped.length,
      in_progress: scoped.filter((r) => r.status === 'in_progress' || r.status === 'queued' || r.status === 'waiting' || r.status === 'pending' || r.status === 'requested').length,
      failed: scoped.filter((r) => r.conclusion === 'failure' || r.conclusion === 'timed_out').length,
      passed: scoped.filter((r) => r.conclusion === 'success').length,
    };
    const chips = [['all', 'All'], ['in_progress', 'In progress'], ['failed', 'Failed'], ['passed', 'Passed']].map(([id, label]) =>
      `<button class="fchip${state.statusFilter === id ? ' active' : ''}" type="button" data-action="set-status" data-status="${id}" aria-pressed="${state.statusFilter === id}">${label}<span class="n">${counts[id]}</span></button>`
    ).join('');
    const wfOpts = [`<option value="all"${state.workflowFilter === 'all' ? ' selected' : ''}>All workflows</option>`]
      .concat(state.workflows.map((wf) => `<option value="${esc(wf.file)}"${state.workflowFilter === wf.file ? ' selected' : ''}>${esc(wf.name || wf.file)}</option>`)).join('');
    const canDispatch = dispatchableWorkflows().length > 0;
    const updated = state.updatedAt ? `<span class="live-dot pulse"></span><span data-live="updated">Updated ${esc(updatedLabel())}</span>` : '';
    const head = `<div class="ga-head">
      <div class="ga-head-main">
        <div class="ga-eyebrow">${icon('gitBranch')} GitHub · ${esc(repoLabel())}</div>
        <h1 class="ga-title">Runs</h1>
        <p class="ga-lede">What ran, what's running, and why it stopped — straight from this repository's GitHub.</p>
      </div>
      <div class="ga-head-actions">
        <span class="ga-updated">${updated}</span>
        <button class="icon-btn plain" type="button" data-action="refresh" aria-label="Refresh runs" title="Refresh runs"${state.refreshing || state.runsLoading ? ' disabled' : ''}>${icon('refresh', state.refreshing || state.runsLoading ? 'spin' : '')}</button>
        <button class="btn primary" type="button" data-action="open-dispatch"${canDispatch ? '' : ' disabled'}>${icon('play')} Run workflow…</button>
      </div>
    </div>`;
    const filters = `<div class="ga-filters">
      <select class="ga-select" data-change="workflow-filter" aria-label="Filter by workflow">${wfOpts}</select>
      <div class="chip-row" role="group" aria-label="Filter by status">${chips}</div>
      <span class="ga-count">${visible.length} ${visible.length === 1 ? 'run' : 'runs'}</span>
    </div>`;
    const banners = [];
    if (state.rateLimited || (state.runsError === 'rate_limited' && state.backoffUntil > Date.now())) {
      banners.push(`<div class="ga-banner">${icon('alert')}<span>GitHub rate limit reached. Updates are paused for a moment; Refresh tries now.</span></div>`);
    } else if (state.runsError && state.runsLoaded) {
      banners.push(`<div class="ga-banner">${icon('alert')}<span>${esc(describeError({ code: state.runsError }))}</span><button class="link-btn accent" type="button" data-action="refresh">Try again</button></div>`);
    }
    if (state.workflowsError && state.workflowsLoaded) {
      banners.push(`<div class="ga-banner">${icon('alert')}<span>Workflow files and schedules could not be loaded. ${esc(describeError({ code: state.workflowsError }))}</span><button class="link-btn accent" type="button" data-action="reload-workflows">Try again</button></div>`);
    }
    let content;
    if (state.runsLoading && !state.runs.length) {
      content = `<div class="ga-runs-wrap"><div class="runs-empty"><div class="loading-state">${icon('loader', 'spin')}<span>Loading runs…</span></div></div></div>`;
    } else if (!visible.length) {
      const noRuns = state.runs.length === 0;
      const failedLoad = !noRuns ? false : !!(state.runsError || !state.runsLoaded);
      content = `<div class="ga-runs-wrap"><div class="runs-empty"><div class="empty-state">
        <div class="empty-ic">${icon(failedLoad ? 'alert' : (noRuns ? 'play' : 'search'))}</div>
        <div class="empty-title">${failedLoad ? "Runs couldn't be loaded" : (noRuns ? 'Nothing has run yet' : 'No runs match these filters')}</div>
        <div class="empty-text">${failedLoad ? 'Check your connection and try again.' : (noRuns ? 'Start a workflow by hand, or push a commit — runs show up here.' : 'Try another workflow or status.')}</div>
        ${failedLoad ? `<div class="empty-actions"><button class="btn secondary small" type="button" data-action="refresh">Try again</button></div>` : (noRuns ? (canDispatch ? `<div class="empty-actions"><button class="btn primary" type="button" data-action="open-dispatch">${icon('play')} Run workflow…</button></div>` : '') : `<div class="empty-actions"><button class="btn secondary small" type="button" data-action="clear-filters">Clear filters</button></div>`)}
      </div></div></div>`;
    } else {
      let detailHtml;
      const selected = visible.find((r) => r.id === state.selectedRunId) || null;
      if (!selected) detailHtml = `<div class="empty-state"><div class="empty-title">Select a run</div><div class="empty-text">Pick a run from the list to see its jobs, steps and log.</div></div>`;
      else if (state.detailError) detailHtml = `<div class="empty-state"><div class="empty-ic">${icon('alert')}</div><div class="empty-title">This run couldn't be loaded</div><div class="empty-text">${esc(describeError({ code: state.detailError }))}</div><div class="empty-actions"><button class="btn secondary small" type="button" data-action="retry-detail">Try again</button></div></div>`;
      else if (state.detail && state.detail.id === selected.id) detailHtml = runDetailHtml(state.detail);
      else if (state.detailLoading) detailHtml = `<div class="loading-state">${icon('loader', 'spin')}<span>Loading the run…</span></div>`;
      else detailHtml = `<div class="loading-state">${icon('loader', 'spin')}<span>Loading the run…</span></div>`;
      content = `<div class="ga-runs-wrap"><div class="runs-grid has-detail${state.showListOnNarrow ? ' show-list' : ''}">
        <div class="runs-list" aria-label="Workflow runs">${visible.map(runRowHtml).join('')}</div>
        <div class="run-detail" aria-label="Run detail">${detailHtml}</div>
      </div></div>`;
    }
    return `<div class="ga-view">${head}${banners.join('')}${filters}${content}</div>`;
  }

  /* ---------- rendering: schedules ---------- */
  function scheduleRunRow(run) {
    const info = L.statusInfo(run);
    const ev = L.eventMeta(run.event);
    return `<button class="sch-run" type="button" data-action="view-run" data-run="${esc(run.id)}" title="Open run #${esc(run.runNumber || '?')}">
      ${icon(info.icon, `${info.cls}${info.spin ? ' spin' : ''}`)}
      <span class="num">#${esc(run.runNumber || '?')}</span>
      <span class="r-title">${esc(run.title || run.workflowName || 'Run')}</span>
      <span class="ev-badge ${ev.cls}">${esc(ev.label)}</span>
      <span class="when" data-live="ago" data-at="${esc(run.createdAt)}">${L.formatRelative(run.createdAt)}</span>
      <span class="dur">${runDurationLabel(run)}</span>
    </button>`;
  }

  function renderSchedules() {
    const updated = state.updatedAt ? `<span class="live-dot pulse"></span><span data-live="updated">Updated ${esc(updatedLabel())}</span>` : '';
    const head = `<div class="ga-head">
      <div class="ga-head-main">
        <div class="ga-eyebrow">${icon('gitBranch')} GitHub · ${esc(repoLabel())}</div>
        <h1 class="ga-title">Schedules</h1>
        <p class="ga-lede">When each workflow runs on its own, and what happened last time.</p>
      </div>
      <div class="ga-head-actions">
        <span class="ga-updated">${updated}</span>
        <button class="icon-btn plain" type="button" data-action="refresh" aria-label="Refresh schedules" title="Refresh runs"${state.refreshing || state.runsLoading ? ' disabled' : ''}>${icon('refresh', state.refreshing || state.runsLoading ? 'spin' : '')}</button>
      </div>
    </div>`;
    let body;
    if (state.workflowsLoading && !state.workflows.length) {
      body = `<div class="empty-state"><div class="loading-state">${icon('loader', 'spin')}<span>Reading workflow files…</span></div></div>`;
    } else if (state.workflowsError && !state.workflows.length) {
      body = `<div class="empty-state"><div class="empty-ic">${icon('alert')}</div><div class="empty-title">Workflows couldn't be loaded</div><div class="empty-text">${esc(describeError({ code: state.workflowsError }))}</div><div class="empty-actions"><button class="btn secondary small" type="button" data-action="reload-workflows">Try again</button></div></div>`;
    } else if (!state.workflows.length) {
      body = `<div class="empty-state"><div class="empty-ic">${icon('calendar')}</div><div class="empty-title">No workflows in this repository</div><div class="empty-text">Add a workflow under <code>.github/workflows/</code> and it shows up here with its schedule.</div></div>`;
    } else {
      const now = new Date();
      const cards = state.workflows.map((wf) => {
        const runs = state.runs.filter((r) => r.workflowName === wf.name).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        const last = runs[0];
        const triggers = wf.triggers;
        const sched = triggers.schedules && triggers.schedules[0];
        const next = sched ? L.nextCron(sched, now) : null;
        const tags = [];
        if (sched) tags.push(`<span class="sch-tag cron">${icon('calendar')} Scheduled</span>`);
        if (triggers.dispatch && triggers.dispatch.enabled) tags.push(`<span class="sch-tag manual">${icon('play')} Manual run</span>`);
        if (!sched && !(triggers.dispatch && triggers.dispatch.enabled)) tags.push(`<span class="sch-tag">${icon('zap')} ${esc(L.triggerText(triggers))}</span>`);
        const rows = [];
        if (sched) {
          const localSuffix = next ? ' · ' + L.formatLocalTime(next) : '';
          rows.push(`<div class="sch-k">Cron</div><div class="sch-v"><span class="cron-code">${esc(sched)}</span><span>${esc(L.humanCron(sched) + localSuffix)}</span></div>`);
          if (next) rows.push(`<div class="sch-k">Next run</div><div class="sch-v"><span class="strong" data-live="until" data-at="${esc(next.toISOString())}">${esc(L.formatUntil(next))}</span><span>· ${esc(L.formatNextExact(next))}</span></div>`);
          else rows.push(`<div class="sch-k">Next run</div><div class="sch-v">See GitHub — this cron expression isn't supported here.</div>`);
        } else {
          rows.push(`<div class="sch-k">Trigger</div><div class="sch-v">${esc(L.triggerText(triggers))}</div>`);
        }
        if (last) {
          const li = L.statusInfo(last);
          const dur = runDurationSeconds(last);
          rows.push(`<div class="sch-k">Last run</div><div class="sch-v">${icon(li.icon, `${li.cls}${li.spin ? ' spin' : ''}`)}<span class="strong">${esc(li.label)}</span><span>· <span data-live="ago" data-at="${esc(last.createdAt)}">${esc(L.formatRelative(last.createdAt))}</span>${dur != null ? ` · took ${esc(L.formatDuration(dur))}` : ''}</span><button class="link-btn accent" type="button" data-action="view-run" data-run="${esc(last.id)}">View run ${icon('arrowRight')}</button></div>`);
        } else {
          rows.push(`<div class="sch-k">Last run</div><div class="sch-v">No runs yet</div>`);
        }
        const recent = runs.slice(0, 3).map(scheduleRunRow).join('');
        const dispatchEnabled = !!(triggers.dispatch && triggers.dispatch.enabled);
        let note = '';
        if (!triggers.parsed) {
          note = `<div class="sch-note">${icon('info')}<span>The workflow's <code>on:</code> section couldn't be read, so its triggers and inputs are not shown.${wf.source == null ? ' The workflow file is not available in this repository.' : ''}</span></div>`;
        } else if (!dispatchEnabled) {
          note = `<div class="sch-note">${icon('info')}<span>${triggers.push || triggers.pullRequest ? `This workflow doesn't declare <code>workflow_dispatch</code>, so GitHub only starts it on ${esc(L.triggerSource(triggers))}. Add <code>workflow_dispatch:</code> under <code>on:</code> to run it by hand.` : `This workflow doesn't declare <code>workflow_dispatch</code>, so it can't be run by hand from GitHub or GitDesk.`}</span></div>`;
        }
        const action = dispatchEnabled
          ? `<button class="btn secondary small" type="button" data-action="open-dispatch" data-workflow="${esc(wf.panelId)}">${icon('play')} Run now…</button>`
          : '';
        return `<section class="sch-card" aria-labelledby="sch-${esc(wf.panelId)}">
          <div class="sch-head">
            <div class="sch-head-main"><div class="sch-name"><h2 id="sch-${esc(wf.panelId)}">${esc(wf.name || wf.file)}</h2>${tags.join('')}</div><div class="sch-desc">${esc(wf.path || '')}${wf.state && wf.state !== 'active' ? ' · ' + esc(wf.state) : ''}</div></div>
            ${action}
          </div>
          <div class="sch-grid">${rows.join('')}</div>
          ${recent ? `<div class="sch-recent"><div class="sch-recent-label">Recent runs</div>${recent}</div>` : ''}
          ${note}
        </section>`;
      }).join('');
      body = `<div class="sch-scroll"><div class="sch-list">${cards}</div><div class="sch-footer">${icon('shield')}<span>Schedules run on GitHub's clock in UTC. Lantern shows the next and last run and never dispatches a workflow on its own; <b>Run now…</b> sends the same <code>workflow_dispatch</code> event you would send from GitHub.</span></div></div>`;
    }
    return `<div class="ga-view">${head}${body}</div>`;
  }

  /* ---------- rendering: root, modal, ticker ---------- */
  function render() {
    if (!state.status || (state.statusLoading && !state.status)) {
      view.innerHTML = `<div class="ga-view"><div class="loading-state">${icon('loader', 'spin')}<span>Checking GitHub CLI…</span></div></div>`;
      syncTitle();
      return;
    }
    if (!isConnected()) {
      view.innerHTML = setupHtml();
      syncPanel();
      syncTitle();
      return;
    }
    const prevLog = view.querySelector('.log-body');
    if (prevLog) state.logScroll = prevLog.scrollTop;
    const prevList = view.querySelector('.runs-list');
    if (prevList) state.listScroll = prevList.scrollTop;
    state.logKey = null;
    let html;
    if (state.view === 'overview') html = renderOverview();
    else if (state.view === 'pulls') html = renderPulls();
    else if (state.view === 'issues') html = renderIssues();
    else if (state.view === 'branches') html = renderBranches();
    else if (state.view === 'schedules') html = renderSchedules();
    else html = renderRuns();
    view.innerHTML = html;
    const newList = view.querySelector('.runs-list');
    if (newList && state.listScroll != null) newList.scrollTop = state.listScroll;
    const newLog = view.querySelector('.log-body');
    if (newLog) {
      if (state.logKey !== state.lastLogKey) { newLog.scrollTop = newLog.scrollHeight; state.lastLogKey = state.logKey; }
      else if (state.logScroll != null) newLog.scrollTop = state.logScroll;
    }
    renderModal();
    syncPanel();
    syncTitle();
  }

  function renderModal() {
    const modal = state.modal;
    if (!modal) {
      if (modalRoot.innerHTML) modalRoot.innerHTML = '';
      return;
    }
    let html = '';
    if (modal.type === 'dispatch') {
      const wfs = dispatchableWorkflows();
      const wf = wfs.find((w) => w.panelId === modal.workflowId) || wfs[0];
      if (wf) {
        const inputs = wf.triggers.dispatch.inputs || [];
        const repo = state.status && state.status.repo;
        const repoFull = repo ? repo.owner + '/' + repo.name : 'owner/repo';
        const inputsHtml = inputs.length
          ? `<div class="inputs-stack">${inputs.map((input) => inputFieldHtml(input, modal.inputs ? modal.inputs[input.name] : '')).join('')}</div>`
          : `<div class="field-help">${esc(wf.name)} takes no inputs.</div>`;
        const preview = L.dispatchCommand({ file: wf.file, repo: repoFull, ref: modal.ref, inputs, values: modal.inputs || {} });
        html = `<div class="modal-scrim" data-scrim="1">
          <div class="modal" role="dialog" aria-modal="true" aria-labelledby="dispatch-title">
            <div class="modal-head">
              <div><h2 id="dispatch-title">Run workflow</h2><div class="modal-sub">Dispatches on GitHub with your gh account. The run appears at the top of the list.</div></div>
              <button class="modal-close" type="button" data-action="close-modal" aria-label="Close">${icon('x')}</button>
            </div>
            <div class="modal-body">
              <div class="field"><label class="field-label" for="dispatch-workflow">Workflow</label><select class="field-select" id="dispatch-workflow" data-modal-change="workflow">${wfs.map((w) => `<option value="${esc(w.panelId)}"${w.panelId === wf.panelId ? ' selected' : ''}>${esc(w.name)} · ${esc(w.file)}</option>`).join('')}</select></div>
              <div class="field"><label class="field-label" for="dispatch-ref">Branch or tag <span class="opt">ref on GitHub</span></label><input class="field-input" id="dispatch-ref" data-modal-input="ref" value="${esc(modal.ref)}" spellcheck="false" autocomplete="off" placeholder="${esc((repo && repo.defaultBranch) || 'main')}" data-autofocus><div class="field-help">The workflow file is read from this ref on GitHub.</div></div>
              <div class="field"><div class="field-label">Inputs <span class="opt">workflow_dispatch</span></div>${inputsHtml}</div>
              <div class="cmd-preview"><div class="cmd-preview-head"><span>Command preview</span><span>run through the host allowlist · no shell</span></div><pre id="dispatch-preview">${esc(preview)}</pre></div>
              ${modal.error ? `<div class="modal-error" role="alert">${icon('alert')}<span>${esc(modal.error)}</span></div>` : ''}
              <div class="modal-note">${icon('shield')}<span>This runs <code>gh workflow run</code> with a fixed allowlist. Nothing is dispatched until you press <b>Run workflow</b>.</span></div>
            </div>
            <div class="modal-foot">
              <button class="btn ghost" type="button" data-action="close-modal"${modal.submitting ? ' disabled' : ''}>Cancel</button>
              <button class="btn primary" type="button" data-action="submit-dispatch"${modal.submitting ? ' disabled' : ''}>${modal.submitting ? `${icon('refresh', 'spin')} Dispatching…` : `${icon('play')} Run workflow`}</button>
            </div>
          </div>
        </div>`;
      }
    } else if (modal.type === 'cancel') {
      const run = state.runs.find((r) => r.id === modal.runId);
      if (run) {
        html = `<div class="modal-scrim" data-scrim="1">
          <div class="modal small" role="alertdialog" aria-modal="true" aria-labelledby="cancel-title">
            <div class="modal-head">
              <div><h2 id="cancel-title">Cancel this run?</h2></div>
              <button class="modal-close" type="button" data-action="close-modal" aria-label="Close">${icon('x')}</button>
            </div>
            <div class="modal-body">
              <div class="confirm-row"><div class="confirm-icon danger">${icon('ban')}</div><p><b>${esc(run.workflowName)} #${esc(run.runNumber || '?')}</b> is still running. Cancelling stops it on GitHub; partial work is not undone.</p></div>
              ${modal.error ? `<div class="modal-error" role="alert">${icon('alert')}<span>${esc(modal.error)}</span></div>` : ''}
            </div>
            <div class="modal-foot">
              <button class="btn secondary" type="button" data-action="close-modal"${modal.submitting ? ' disabled' : ''} data-autofocus>Keep running</button>
              <button class="btn danger" type="button" data-action="confirm-cancel"${modal.submitting ? ' disabled' : ''}>${modal.submitting ? `${icon('refresh', 'spin')} Cancelling…` : 'Cancel run'}</button>
            </div>
          </div>
        </div>`;
      }
    }
    modalRoot.innerHTML = html;
    if (html && !modalRoot.contains(document.activeElement)) {
      const first = modalRoot.querySelector('[data-autofocus]');
      if (first) { first.focus(); if (first.select && first.tagName === 'INPUT') first.select(); }
    }
  }

  function inputFieldHtml(input, value) {
    const id = 'dispatch-input-' + input.name;
    const v = value != null ? String(value) : '';
    let control;
    if (input.type === 'choice' && input.options && input.options.length) {
      control = `<select class="field-select" id="${esc(id)}" data-modal-input="${esc(input.name)}">${input.options.map((o) => `<option value="${esc(o)}"${v === String(o) ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    } else if (input.type === 'boolean') {
      control = `<select class="field-select" id="${esc(id)}" data-modal-input="${esc(input.name)}"><option value="true"${v === 'true' ? ' selected' : ''}>true</option><option value="false"${v === 'false' ? ' selected' : ''}>false</option></select>`;
    } else {
      control = `<input class="field-input" id="${esc(id)}" data-modal-input="${esc(input.name)}" value="${esc(v)}" spellcheck="false" autocomplete="off">`;
    }
    return `<div class="field"><label class="field-label" for="${esc(id)}">${esc(input.name)} <span class="opt">${input.required ? 'required' : 'optional'}</span></label>${control}${input.description ? `<div class="field-help">${esc(input.description)}</div>` : ''}</div>`;
  }

  function updateDispatchPreview() {
    const modal = state.modal;
    if (!modal || modal.type !== 'dispatch') return;
    const wf = workflowByPanelId(modal.workflowId);
    const repo = state.status && state.status.repo;
    const preview = modalRoot.querySelector('#dispatch-preview');
    if (wf && preview) {
      preview.textContent = L.dispatchCommand({
        file: wf.file,
        repo: repo ? repo.owner + '/' + repo.name : 'owner/repo',
        ref: modal.ref,
        inputs: wf.triggers.dispatch.inputs || [],
        values: modal.inputs || {},
      });
    }
    const err = modalRoot.querySelector('.modal-error');
    if (err) err.remove();
  }

  /* ---------- event handlers ---------- */
  function handleAction(action, el) {
    switch (action) {
      case 'refresh': void refreshNow(); break;
      case 'recheck': void recheck(); break;
      case 'copy-cmd': copyText(el.dataset.cmd || ''); break;
      case 'reload-workflows': void (async () => { state.backoffUntil = 0; await loadWorkflows(); await loadRuns({}); if (state.selectedRunId) await loadSelectedDetail({}); render(); })(); break;
      case 'set-status': state.statusFilter = el.dataset.status || 'all'; state.showListOnNarrow = false; state.listScroll = null; savePrefs(); render(); break;
      case 'clear-filters': state.workflowFilter = 'all'; state.statusFilter = 'all'; state.runs = []; state.runsLoaded = false; state.selectedRunId = null; state.detail = null; state.stepSel = null; state.showListOnNarrow = false; savePrefs(); render(); void (async () => { await loadRuns({}); if (state.selectedRunId) await loadSelectedDetail({}); })(); break;
      case 'open-dispatch': openDispatch(el.dataset.workflow || null); break;
      case 'select-run': void selectRun(el.dataset.run || ''); break;
      case 'show-list': state.showListOnNarrow = true; render(); break;
      case 'toggle-job': state.collapsedJobs[el.dataset.job] = !state.collapsedJobs[el.dataset.job]; render(); break;
      case 'select-step': void selectStep(el.dataset.run || '', el.dataset.job || '', el.dataset.step || '0'); break;
      case 'rerun': void doRerun(el.dataset.run || '', el.dataset.mode !== 'all'); break;
      case 'ask-cancel': openCancel(el.dataset.run || ''); break;
      case 'open-run': void openRunOnGitHub(el.dataset.run || ''); break;
      case 'explain-run': void explainWithAgent(el.dataset.run || ''); break;
      case 'retry-log': void retryLog(); break;
      case 'retry-detail': void loadSelectedDetail({}); break;
      case 'view-run': openRunFromSchedules(el.dataset.run || ''); break;
      case 'close-modal': closeModal(); break;
      case 'submit-dispatch': void submitDispatch(); break;
      case 'confirm-cancel': void confirmCancel(); break;
      case 'view-overview': openView('overview'); break;
      case 'view-pulls': openView('pulls'); break;
      case 'view-issues': openView('issues'); break;
      case 'view-branches': openView('branches'); break;
      case 'set-pr-filter': {
        state.pullsState = el.dataset.filter || 'open';
        state.pulls = []; state.pullsLoaded = false; state.pullsLoading = false; state.selectedPullNumber = null; state.pullDetail = null; state.showListOnNarrow = false;
        render();
        void (async () => { await loadDeskForView(true, false); render(); })();
        break;
      }
      case 'select-pr': {
        const number = Number(el.dataset.pr);
        state.view = 'pulls'; state.selectedPullNumber = number; state.pullDetail = null; state.showListOnNarrow = false;
        savePrefs(); render();
        void (async () => { await loadPullDetail(number, {}); if (state.selectedPullNumber === number) render(); })();
        break;
      }
      case 'set-issue-filter': {
        state.issuesState = el.dataset.filter || 'open';
        state.issues = []; state.issuesLoaded = false; state.issuesLoading = false; state.selectedIssueNumber = null; state.issueDetail = null; state.showListOnNarrow = false;
        render();
        void (async () => { await loadDeskForView(true, false); render(); })();
        break;
      }
      case 'select-issue': {
        const number = Number(el.dataset.issue);
        state.view = 'issues'; state.selectedIssueNumber = number; state.issueDetail = null; state.showListOnNarrow = false;
        savePrefs(); render();
        void (async () => { await loadIssueDetail(number, {}); if (state.selectedIssueNumber === number) render(); })();
        break;
      }
      case 'open-pr': void openGithubTarget('pull/' + String(el.dataset.pr || '')); break;
      case 'open-issue': void openGithubTarget('issues/' + String(el.dataset.issue || '')); break;
      case 'open-branch': void openGithubTarget('tree/' + String(el.dataset.branch || '')); break;
      case 'explain-pr': void explainPull(Number(el.dataset.pr)); break;
      case 'explain-issue': void explainIssue(Number(el.dataset.issue)); break;
      case 'overview-run': openRunFromSchedules(el.dataset.run || ''); break;
      default: break;
    }
  }

  view.addEventListener('click', (event) => {
    const el = event.target.closest('[data-action]');
    if (!el || !view.contains(el)) return;
    handleAction(el.dataset.action, el);
  });
  view.addEventListener('change', (event) => {
    const target = event.target;
    if (target && target.matches && target.matches('[data-change="workflow-filter"]')) applyWorkflowFilter(target.value || 'all');
  });

  modalRoot.addEventListener('click', (event) => {
    const el = event.target.closest('[data-action]');
    if (el) { handleAction(el.dataset.action, el); return; }
    if (event.target && event.target.matches && event.target.matches('[data-scrim="1"]')) closeModal();
  });
  modalRoot.addEventListener('input', (event) => {
    const modal = state.modal;
    if (!modal || modal.type !== 'dispatch') return;
    const target = event.target;
    const field = target && target.dataset ? target.dataset.modalInput : '';
    if (!field) return;
    if (field === 'ref') modal.ref = target.value;
    else { modal.inputs = modal.inputs || {}; modal.inputs[field] = target.value; }
    updateDispatchPreview();
  });
  modalRoot.addEventListener('change', (event) => {
    const modal = state.modal;
    if (!modal || modal.type !== 'dispatch') return;
    const target = event.target;
    if (target && target.dataset && target.dataset.modalChange === 'workflow') {
      modal.workflowId = target.value;
      const wf = workflowByPanelId(modal.workflowId);
      modal.inputs = L.defaultInputValues(wf ? wf.triggers.dispatch.inputs : []);
      modal.error = null;
      renderModal();
      return;
    }
    const field = target && target.dataset ? target.dataset.modalInput : '';
    if (field) {
      if (field === 'ref') modal.ref = target.value;
      else { modal.inputs = modal.inputs || {}; modal.inputs[field] = target.value; }
      updateDispatchPreview();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.modal) {
      if (state.modal.submitting) return;
      closeModal();
      return;
    }
    if (event.key === 'Tab' && state.modal) {
      const nodes = Array.prototype.slice.call(modalRoot.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')).filter((node) => node.offsetParent !== null);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  // Live labels: relative times, elapsed counters, updated label and next-run countdowns.
  window.setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    view.querySelectorAll('[data-live="updated"]').forEach((el) => {
      el.textContent = 'Updated ' + L.formatUpdated((now - state.updatedAt) / 1000);
    });
    view.querySelectorAll('[data-live="elapsed"]').forEach((el) => {
      const since = el.getAttribute('data-since');
      if (since) el.textContent = L.formatDuration(elapsedSeconds(since));
    });
    view.querySelectorAll('[data-live="ago"]').forEach((el) => {
      const at = el.getAttribute('data-at');
      if (at) el.textContent = L.formatRelative(at, now);
    });
    view.querySelectorAll('[data-live="until"]').forEach((el) => {
      const at = el.getAttribute('data-at');
      if (at) el.textContent = L.formatUntil(at, now);
    });
  }, 1000);

  // Polling: runs every 10 s, selected run every 5 s, only while visible and focused.
  window.setInterval(() => {
    if (document.hidden) return;
    void pollOnce(false);
  }, 1000);

  async function start() {
    await loadPrefs();
    state.statusLoading = true;
    await refreshStatus();
    if (!isConnected()) {
      render();
      return;
    }
    const wfOk = await loadWorkflows();
    if (wfOk) {
      await loadRuns({ initial: true });
      if (state.selectedRunId) await loadSelectedDetail({});
      await loadDeskForView(false, true);
    }
    render();
  }

  // Tell the host the surface is alive; the host answers with init (and the theme tokens).
  try {
    hostWindow.postMessage({ source: 'lantern-plugin', type: 'ready' }, '*');
  } catch (error) { /* ignore */ }
})();