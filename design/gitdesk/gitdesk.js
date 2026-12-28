/* GitDesk — design study runtime (static, in-memory demo). */
(function () {
  const DATA = window.GITDESK_DATA;
  if (!DATA) return;

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pad2 = (n) => String(n).padStart(2, '0');

  const ICONS = {
    panelLeft: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    panelRight: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    layout: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M3.5 9h17M9 9v11"/>',
    sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    sparkle: '<path d="M12 3.5l1.8 4.7 4.7 1.8-4.7 1.8L12 16.5l-1.8-4.7-4.7-1.8 4.7-1.8z"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    gitBranch: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="7" r="2.2"/><path d="M6 8.2v7.6M18 9.2V11a4 4 0 0 1-4 4H8.2"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    chevronRight: '<path d="M9 6l6 6-6 6"/>',
    chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    map: '<path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4zM9 4v14M15 6v14"/>',
    files: '<path d="M7 3.5h6l4 4V19A1.5 1.5 0 0 1 15.5 20.5h-8.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13 3.5V8h4"/>',
    changes: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="7" r="2.2"/><path d="M6 8.2v7.6M18 9.2V11a4 4 0 0 1-4 4H8.2"/>',
    coverage: '<path d="M4 19V9M10 19V5M16 19v-7M20 19H4"/>',
    puzzle: '<path d="M9.5 4a2 2 0 0 1 4 0v1.5H17a1.5 1.5 0 0 1 1.5 1.5v3.5H17a2 2 0 0 0 0 4h1.5V18a1.5 1.5 0 0 1-1.5 1.5h-4V18a2 2 0 0 0-4 0v1.5H6.5A1.5 1.5 0 0 1 5 18v-3.5h1.5a2 2 0 0 0 0-4H5V7a1.5 1.5 0 0 1 1.5-1.5h3z"/>',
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
    shield: '<path d="M12 3.5l7 3v5c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9v-5z"/>',
    lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
    list: '<path d="M8.5 7h11M8.5 12h11M8.5 17h11M4.5 7h.1M4.5 12h.1M4.5 17h.1"/>',
    zap: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
    file: '<path d="M7 3.5h6l4 4V19A1.5 1.5 0 0 1 15.5 20.5h-8.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13 3.5V8h4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>'
  };
  const icon = (name, cls) => `<svg class="icon${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  Object.assign(ICONS, {
    gitPull: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M6 8.2v7.6M18 15.8V11a5 5 0 0 0-5-5h-3"/><path d="M12 3.5L9.5 6 12 8.5"/>',
    issue: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
    tag: '<path d="M20 12.5l-7.5 7.5L4 11.5V4h7.5z"/><circle cx="8.2" cy="8.2" r="1.2"/>'
  });

  const brandSvg = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2L19.2 12 12 20.8 4.8 12z" fill="currentColor"/><circle cx="12" cy="12" r="2.3" fill="var(--blue-fill)"/></svg>`;

  // theme (shared key with the Lume study)
  try {
    const t = localStorage.getItem('lantern-study-theme');
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  } catch (e) { /* ignore */ }

  const params = new URLSearchParams(location.search);
  const appEl = document.getElementById('app');
  const pillEl = document.getElementById('study-pill');
  const modalEl = document.getElementById('modal-root');
  const toastEl = document.getElementById('toast');

  // ---------- data helpers ----------
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const workflowById = (id) => DATA.workflows.find((w) => w.id === id) || null;
  const findRun = (id) => state.runs.find((r) => r.id === id) || null;
  const byNewest = (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  const dispatchable = () => DATA.workflows.filter((w) => w.triggers.dispatch);
  const repoLabel = () => `${DATA.repo.owner}/${DATA.repo.name}`;

  function eventMeta(event) {
    switch (event) {
      case 'workflow_dispatch': return { label: 'Manual', cls: 'manual' };
      case 'schedule': return { label: 'Schedule', cls: 'schedule' };
      case 'push': return { label: 'Push', cls: '' };
      case 'pull_request': return { label: 'Pull request', cls: '' };
      default: return { label: event.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), cls: '' };
    }
  }

  function statusInfo(run) {
    if (run.status === 'in_progress') return { label: 'In progress', kind: 'run', icon: 'loader', spin: true, cls: 'st-run' };
    if (run.status === 'queued' || run.status === 'waiting' || run.status === 'pending') return { label: 'Queued', kind: 'neutral', icon: 'clock', spin: false, cls: 'st-neutral' };
    switch (run.conclusion) {
      case 'success': return { label: 'Passed', kind: 'ok', icon: 'checkCircle', spin: false, cls: 'st-ok' };
      case 'failure': return { label: 'Failed', kind: 'bad', icon: 'xCircle', spin: false, cls: 'st-bad' };
      case 'timed_out': return { label: 'Timed out', kind: 'bad', icon: 'xCircle', spin: false, cls: 'st-bad' };
      case 'cancelled': return { label: 'Cancelled', kind: 'neutral', icon: 'ban', spin: false, cls: 'st-neutral' };
      case 'skipped': return { label: 'Skipped', kind: 'neutral', icon: 'clock', spin: false, cls: 'st-neutral' };
      default: return { label: 'Completed', kind: 'neutral', icon: 'checkCircle', spin: false, cls: 'st-neutral' };
    }
  }

  // ---------- time helpers ----------
  function elapsedSec(iso) { return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000)); }
  function fmtDur(total) {
    const s = Math.max(0, Math.round(total));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60), rem = s % 60;
    if (m < 60) return rem ? `${m}m ${rem}s` : `${m}m`;
    const h = Math.floor(m / 60), mm = m % 60;
    return mm ? `${h}h ${mm}m` : `${h}h`;
  }
  function timeAgo(iso) {
    const diff = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    if (diff < 45) return 'just now';
    const min = Math.floor(diff / 60);
    if (min < 1) return '1 min ago';
    if (min < 60) return `${min} min ago`;
    const h = Math.floor(min / 60), rem = min % 60;
    if (h < 24) return rem ? `${h} h ${rem} min ago` : `${h} h ago`;
    const d = Math.floor(h / 24);
    return d === 1 ? 'yesterday' : `${d} days ago`;
  }
  function updatedLabel() {
    const s = Math.max(0, Math.floor((Date.now() - state.updatedAt) / 1000));
    if (s < 10) return 'just now';
    if (s < 60) return `${s} s ago`;
    return `${Math.floor(s / 60)} min ago`;
  }
  function until(date) {
    const diff = Math.max(0, Math.round((date.getTime() - Date.now()) / 1000));
    if (diff < 60) return 'in less than a minute';
    const min = Math.round(diff / 60);
    if (min < 60) return `in ${min} min`;
    const h = Math.floor(min / 60), rem = min % 60;
    if (h < 24) return rem ? `in ${h} h ${rem} min` : `in ${h} h`;
    const d = Math.floor(h / 24), hh = h % 24;
    return hh ? `in ${d} d ${hh} h` : `in ${d} d`;
  }
  function localTime(date) {
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZoneName: 'short' }).format(date);
  }
  function fmtNextExact(date) {
    const nowD = new Date();
    const sameDay = date.getDate() === nowD.getDate() && date.getMonth() === nowD.getMonth() && date.getFullYear() === nowD.getFullYear();
    const hm = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
    if (sameDay) return `Today at ${hm}`;
    const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
    return `${day} at ${hm}`;
  }

  // ---------- cron helpers (UTC, standard 5-field subset) ----------
  function parseCronField(expr, min, max, mapDow) {
    const out = new Set();
    for (const part of String(expr).split(',')) {
      const m = part.match(/^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/);
      if (!m) return null;
      let lo, hi;
      if (m[1] === '*') { lo = min; hi = max; }
      else if (m[1].includes('-')) { const pair = m[1].split('-').map(Number); lo = pair[0]; hi = pair[1]; }
      else { lo = hi = Number(m[1]); }
      const step = m[2] ? Number(m[2]) : 1;
      if (step < 1 || lo < min || hi > max || lo > hi) return null;
      for (let v = lo; v <= hi; v += step) out.add(mapDow && v === 7 ? 0 : v);
    }
    return out.size ? out : null;
  }
  function nextCron(expr, from) {
    const p = String(expr).trim().split(/\s+/);
    if (p.length !== 5) return null;
    const mins = parseCronField(p[0], 0, 59);
    const hours = parseCronField(p[1], 0, 23);
    const doms = parseCronField(p[2], 1, 31);
    const mons = parseCronField(p[3], 1, 12);
    const dows = parseCronField(p[4], 0, 7, true);
    if (!mins || !hours || !doms || !mons || !dows) return null;
    const d = new Date(from.getTime());
    d.setUTCSeconds(0, 0);
    d.setUTCMinutes(d.getUTCMinutes() + 1);
    for (let i = 0; i < 366 * 24 * 60; i++) {
      if (mins.has(d.getUTCMinutes()) && hours.has(d.getUTCHours()) && doms.has(d.getUTCDate()) && mons.has(d.getUTCMonth() + 1) && dows.has(d.getUTCDay())) return new Date(d.getTime());
      d.setUTCMinutes(d.getUTCMinutes() + 1);
    }
    return null;
  }
  function humanCron(expr) {
    const p = String(expr).trim().split(/\s+/);
    if (p.length !== 5) return `Cron ${expr} (UTC)`;
    const [min, hour, dom, mon, dow] = p;
    if (/^\d+$/.test(min) && /^\d+$/.test(hour) && dom === '*' && mon === '*' && dow === '*') return `Every day at ${pad2(hour)}:${pad2(min)} UTC`;
    if (min === '0' && /^\*\/\d+$/.test(hour) && dom === '*' && mon === '*' && dow === '*') return `Every ${hour.slice(2)} hours, on the hour (UTC)`;
    return `Cron ${expr} (UTC)`;
  }

  // ---------- state ----------
  const initialRuns = clone(DATA.runs).sort(byNewest);
  const nextNumber = {};
  initialRuns.forEach((r) => { nextNumber[r.workflowId] = Math.max(nextNumber[r.workflowId] || 0, r.runNumber || 0); });
  const firstFailure = initialRuns.find((r) => r.conclusion === 'failure');

  const state = {
    view: 'overview',
    workflowFilter: 'all',
    statusFilter: 'all',
    selectedRunId: firstFailure ? firstFailure.id : (initialRuns[0] ? initialRuns[0].id : null),
    stepSel: null,
    collapsedJobs: {},
    connection: 'connected',
    sidebarOpen: true,
    dockOpen: false,
    agent: { attached: false, kind: null, runId: null, number: null },
    modal: null,
    updatedAt: Date.now(),
    refreshing: false,
    rechecking: false,
    runs: initialRuns,
    nextNumber,
    showListOnNarrow: false,
    logKey: null,
    lastLogKey: null,
    logScroll: null,
    listScroll: null,
    prFilter: 'open',
    selectedPrNumber: 3,
    issueFilter: 'open',
    selectedIssueNumber: 12
  };

  function defaultInputs(wf) {
    const out = {};
    if (!wf || !wf.dispatchInputs) return out;
    wf.dispatchInputs.forEach((inp) => {
      if (inp.default != null) out[inp.name] = String(inp.default);
      else if (inp.type === 'choice' && inp.options && inp.options.length) out[inp.name] = inp.options[0];
      else if (inp.type === 'boolean') out[inp.name] = 'false';
      else out[inp.name] = '';
    });
    return out;
  }
  function makeDispatchModal(workflowId) {
    const wf = dispatchable().find((w) => w.id === workflowId) || dispatchable()[0];
    if (!wf) return null;
    return { type: 'dispatch', workflowId: wf.id, ref: DATA.repo.defaultBranch, inputs: defaultInputs(wf), submitting: false, error: null };
  }

  // URL params (review page links and screenshots)
  const viewParam = params.get('view');
  if (['overview', 'pulls', 'issues', 'branches', 'runs', 'schedules'].includes(viewParam)) state.view = viewParam;
  if (params.get('pr')) { state.selectedPrNumber = Number(params.get('pr')); state.view = 'pulls'; }
  if (params.get('issue')) { state.selectedIssueNumber = Number(params.get('issue')); state.view = 'issues'; }
  if (params.get('filter') === 'closed' || params.get('filter') === 'all') { state.prFilter = params.get('filter'); state.issueFilter = params.get('filter'); }
  if (params.get('state') && DATA.setup[params.get('state')]) state.connection = params.get('state');
  if (params.get('sidebar') === '0') state.sidebarOpen = false;
  if (params.get('run')) { state.selectedRunId = params.get('run'); state.view = 'runs'; }
  if (params.get('modal') === 'dispatch') state.modal = makeDispatchModal(params.get('workflow'));
  if (params.get('modal') === 'cancel') {
    const target = initialRuns.find((r) => r.id === (params.get('run') || '')) || initialRuns.find((r) => r.status === 'in_progress');
    if (target) state.modal = { type: 'cancel', runId: target.id, submitting: false };
  }
  if (params.get('dock') === '1') {
    state.dockOpen = true;
    const target = initialRuns.find((r) => r.id === params.get('attach'));
    if (target) state.agent = { attached: true, kind: 'run', runId: target.id };
  }

  // ---------- toast ----------
  let toastTimer = null;
  function toast(message, iconName) {
    toastEl.innerHTML = `${icon(iconName || 'check')}<span>${esc(message)}</span>`;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 3000);
  }
  function copyText(text) {
    const done = () => toast('Command copied');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => toast('Copy is not available here', 'info'));
    else done();
  }

  // ---------- step helpers ----------
  function allSteps(run) {
    const out = [];
    (run.jobs || []).forEach((job) => (job.steps || []).forEach((step) => out.push({ job, step })));
    return out;
  }
  function defaultStep(run) {
    const steps = allSteps(run);
    if (!steps.length) return null;
    const failed = steps.find(({ step }) => step.conclusion === 'failure' || step.conclusion === 'timed_out' || step.conclusion === 'cancelled');
    if (failed) return failed;
    if (run.log) {
      const matched = steps.find(({ job, step }) => job.id === run.log.jobId && step.number === run.log.stepNumber);
      if (matched) return matched;
    }
    return steps[steps.length - 1];
  }
  function selectedStep(run) {
    if (state.stepSel && state.stepSel.runId === run.id) {
      const found = allSteps(run).find(({ job, step }) => job.id === state.stepSel.jobId && step.number === state.stepSel.step);
      if (found) return found;
    }
    const def = defaultStep(run);
    if (def) state.stepSel = { runId: run.id, jobId: def.job.id, step: def.step.number };
    else state.stepSel = null;
    return def;
  }
  function stepDurationLabel(step) {
    if (step.status === 'in_progress') return 'running';
    if (step.status === 'queued') return 'queued';
    if (step.durationSec == null) return '';
    return fmtDur(step.durationSec);
  }
  function jobDurationLabel(job) {
    if (job.status === 'in_progress') return 'running';
    if (job.status === 'queued') return 'queued';
    const sum = (job.steps || []).reduce((acc, step) => acc + (step.durationSec || 0), 0);
    return sum ? fmtDur(sum) : '';
  }
  function logLineClass(text) {
    const t = String(text).trim();
    if (/^(?:Error:|##\[error\]|npm error|curl: \()/i.test(t) || /^FAIL\s/.test(t)) return 'err';
    if (/^warning:|##\[warning\]/i.test(t)) return 'warn';
    if (/^##\[/.test(t)) return 'dim';
    if (/^\$ /.test(t) || /^\[auto-queue\]/.test(t)) return 'cmd';
    return '';
  }
  function runDurationLabel(run) {
    if (run.status === 'queued') return 'Queued';
    if (run.status === 'in_progress') return `<span data-live="elapsed" data-since="${run.startedAt}">${fmtDur(elapsedSec(run.startedAt))}</span>`;
    if (run.durationSec != null) return fmtDur(run.durationSec);
    if (run.startedAt) return fmtDur(elapsedSec(run.startedAt));
    return '';
  }
  function durationDetail(run) {
    if (run.status === 'queued') return 'waiting for a runner';
    if (run.status === 'in_progress') return `running <span data-live="elapsed" data-since="${run.startedAt}">${fmtDur(elapsedSec(run.startedAt))}</span>`;
    if (run.durationSec != null) return `took ${fmtDur(run.durationSec)}`;
    return '';
  }
  function filteredRuns() {
    return state.runs.filter((r) => {
      if (state.workflowFilter !== 'all' && r.workflowId !== state.workflowFilter) return false;
      if (state.statusFilter === 'in_progress' && !(r.status === 'in_progress' || r.status === 'queued')) return false;
      if (state.statusFilter === 'failed' && r.conclusion !== 'failure') return false;
      if (state.statusFilter === 'passed' && r.conclusion !== 'success') return false;
      return true;
    });
  }

  // ---------- dispatch helpers ----------
  function quoteArg(value) {
    const v = String(value);
    if (/^[A-Za-z0-9._\/:-]+$/.test(v)) return v;
    return `'${v.replace(/'/g, `'\\''`)}'`;
  }
  function dispatchCommand(wf, ref, inputs) {
    const base = `gh workflow run ${wf.file} --ref ${ref || '<ref>'} -R ${repoLabel()}`;
    const parts = [];
    (wf.dispatchInputs || []).forEach((inp) => {
      const value = inputs && inputs[inp.name] != null ? String(inputs[inp.name]) : '';
      const def = inp.default != null ? String(inp.default) : '';
      if (value === '' || value === def) return;
      parts.push(`-f ${inp.name}=${quoteArg(value)}`);
    });
    return parts.length ? `${base} \\\n  ${parts.join(' \\\n  ')}` : base;
  }
  function validateDispatch(wf, ref, inputs) {
    if (!/^[A-Za-z0-9._\/-]{1,100}$/.test(ref) || ref.startsWith('-') || ref.includes('..')) return 'Enter a branch or tag name without spaces (for example main).';
    for (const inp of wf.dispatchInputs || []) {
      const value = inputs[inp.name] != null ? String(inputs[inp.name]) : '';
      if (inp.required && !value.trim()) return `'${inp.name}' is required.`;
      if (value.length > 1024) return `'${inp.name}' is too long.`;
    }
    return null;
  }
  function nextRunNumber(workflowId) {
    state.nextNumber[workflowId] = (state.nextNumber[workflowId] || 0) + 1;
    return state.nextNumber[workflowId];
  }
  function createDispatchedRun(wf, ref, inputs) {
    const num = nextRunNumber(wf.id);
    const run = {
      id: 'local-' + Date.now(), runNumber: num, number: '#' + num, workflowId: wf.id, workflowName: wf.name,
      title: wf.name, event: 'workflow_dispatch', branch: ref, sha: '—', status: 'queued', conclusion: null,
      createdAt: new Date().toISOString(), startedAt: null, durationSec: null, attempt: 1, jobs: [], log: null, inputs: inputs || {}
    };
    state.runs.unshift(run);
    return run;
  }
  function genericJob(run) {
    const wf = workflowById(run.workflowId) || { id: run.workflowId };
    const jobName = wf.id === 'auto-queue' ? 'auto-queue' : wf.id === 'spec-audit' ? 'audit' : wf.id === 'deploy-site' ? 'deploy' : String(wf.id || 'job');
    const mainStep = wf.id === 'auto-queue' ? 'Run Auto queue' : wf.id === 'spec-audit' ? 'Run spec audit' : wf.id === 'deploy-site' ? 'Deploy to Cloudflare Pages' : 'Run workflow';
    return {
      id: 'job-' + run.id, name: jobName, status: 'in_progress', conclusion: null,
      steps: [
        { number: 1, name: 'Set up job', status: 'completed', conclusion: 'success', durationSec: 2 },
        { number: 2, name: 'Run actions/checkout@v4', status: 'completed', conclusion: 'success', durationSec: 2 },
        { number: 3, name: 'Run actions/setup-node@v4', status: 'completed', conclusion: 'success', durationSec: 3 },
        { number: 4, name: mainStep, status: 'in_progress', conclusion: null, durationSec: null }
      ]
    };
  }
  function progressRun(runId) {
    window.setTimeout(() => {
      const run = findRun(runId);
      if (!run || run.status !== 'queued') return;
      run.status = 'in_progress';
      run.startedAt = new Date().toISOString();
      run.jobs = [genericJob(run)];
      render();
    }, 2400);
  }
  function refreshNow() {
    if (state.refreshing) return;
    state.refreshing = true;
    render();
    window.setTimeout(() => {
      state.refreshing = false;
      state.updatedAt = Date.now();
      const n = state.runs.filter((r) => r.status === 'in_progress').length;
      render();
      if (n) toast(`${n} run${n === 1 ? '' : 's'} in progress`, 'refresh');
    }, 420);
  }

  // ---------- sidebar / connection ----------
  function connectionMeta() {
    switch (state.connection) {
      case 'connected': return { dot: 'green', html: `<b>Connected</b> as ${esc(DATA.account)} · gh` };
      case 'unauthenticated': return { dot: 'amber', html: `<b>gh isn't signed in</b>` };
      case 'missing': return { dot: 'amber', html: `<b>gh isn't installed</b>` };
      default: return { dot: 'amber', html: `<b>No GitHub remote</b>` };
    }
  }

  function renderTopbar() {
    return `<header class="topbar">
      <a class="brand" href="index.html" title="GitDesk — design study · Lantern"><span class="brand-mark">${brandSvg}</span><span class="brand-name">Lantern</span></a>
      <button class="icon-btn plain" type="button" data-action="toggle-sidebar" aria-label="Toggle sidebar" aria-pressed="${state.sidebarOpen}" title="Toggle sidebar">${icon('panelLeft')}</button>
      <button class="repo-pill" type="button" aria-label="Repository ${esc(DATA.repo.name)} on branch ${esc(DATA.repo.defaultBranch)}">${icon('folder')}<span class="repo-name">${esc(DATA.repo.name)}</span><span class="repo-branch">${icon('gitBranch')} ${esc(DATA.repo.defaultBranch)}</span>${icon('chevronDown', 'chev')}</button>
      <div class="top-context"><span class="crumb">Plugins</span><span class="crumb-sep">›</span><span class="crumb current">GitDesk</span></div>
      <div class="top-actions">
        <div class="mode-toggle" role="group" aria-label="Workspace mode"><span class="mode-opt active">${icon('layout')}Workbench</span><span class="mode-opt">${icon('sparkles')}Agent</span></div>
        <button class="icon-btn plain" type="button" data-action="toggle-dock" aria-label="Toggle Agent dock" aria-pressed="${state.dockOpen}" title="Toggle Agent dock">${icon('panelRight')}</button>
        <button class="icon-btn plain" type="button" data-action="theme" aria-label="Switch theme" title="Switch theme"><span class="icon-dark">${icon('sun')}</span><span class="icon-light">${icon('moon')}</span></button>
        <button class="icon-btn plain" type="button" aria-label="Settings" title="Settings">${icon('sliders')}</button>
      </div>
    </header>`;
  }

  function renderSide() {
    const online = state.connection === 'connected';
    const conn = connectionMeta();
    const openPulls = DATA.pulls.filter((p) => p.state === 'open').length;
    const openIssues = DATA.issues.filter((i) => i.state === 'open').length;
    const repoItem = (view, iconName, label, count) => {
      const active = online && state.view === view;
      return `<button class="sp-item${active ? ' sel' : ''}" type="button" data-action="view-${view}"${!online ? ' disabled' : ''}${active ? ' aria-current="page"' : ''}><span class="sp-ico">${icon(iconName)}</span><span class="sp-label">${label}</span>${count != null ? `<span class="sp-count">${count}</span>` : ''}</button>`;
    };
    const wfItems = DATA.workflows.map((wf) => {
      const cnt = state.runs.filter((r) => r.workflowId === wf.id).length;
      const active = online && state.view === 'runs' && state.workflowFilter === wf.id;
      return `<button class="sp-item${active ? ' sel' : ''}" type="button" data-action="filter-workflow" data-workflow="${wf.id}"${!online ? ' disabled' : ''}${active ? ' aria-current="page"' : ''}><span class="sp-ico">${icon('play')}</span><span class="sp-label">${esc(wf.name)}</span>${online ? `<span class="sp-count">${cnt}</span>` : ''}</button>`;
    }).join('');
    const runsActive = online && state.view === 'runs' && state.workflowFilter === 'all';
    const schedActive = online && state.view === 'schedules';
    const schedCount = DATA.workflows.filter((w) => w.triggers.schedules && w.triggers.schedules.length).length;
    return `<aside class="side-card" aria-label="Plugins">
      <nav class="rail" aria-label="Plugins">
        <div class="rail-top">
          <button class="rail-btn" type="button" title="System map" aria-label="System map">${icon('map')}</button>
          <button class="rail-btn" type="button" title="Files" aria-label="Files">${icon('files')}</button>
          <button class="rail-btn" type="button" title="Git" aria-label="Git">${icon('changes')}</button>
          <button class="rail-btn" type="button" title="Coverage & syllabus" aria-label="Coverage and syllabus">${icon('coverage')}</button>
          <button class="rail-btn active" type="button" title="GitDesk" aria-label="GitDesk" aria-current="page">${icon('gitPull')}</button>
        </div>
        <div class="rail-bottom"><button class="rail-btn" type="button" title="Plugins & Marketplace" aria-label="Plugins and Marketplace">${icon('puzzle')}</button></div>
      </nav>
      <aside class="side-panel" aria-label="GitDesk navigation">
        <div class="sp-head">
          <div class="sp-title-row"><span class="sp-icon">${icon('gitPull')}</span><span class="sp-title">GitDesk</span></div>
          <div class="sp-sub">Repository, pull requests, issues, branches and Actions.</div>
        </div>
        <div class="sp-scroll">
          <div class="sp-section">
            <div class="sp-heading">Repository</div>
            ${repoItem('overview', 'book', 'Overview')}
            ${repoItem('pulls', 'gitPull', 'Pull requests', online ? openPulls : null)}
            ${repoItem('issues', 'issue', 'Issues', online ? openIssues : null)}
            ${repoItem('branches', 'gitBranch', 'Branches', online ? DATA.branches.length : null)}
          </div>
          <div class="sp-section">
            <div class="sp-heading">Actions</div>
            <button class="sp-item${runsActive ? ' sel' : ''}" type="button" data-action="view-runs"${!online ? ' disabled' : ''}${runsActive ? ' aria-current="page"' : ''}><span class="sp-ico">${icon('list')}</span><span class="sp-label">Runs</span>${online ? `<span class="sp-count">${state.runs.length}</span>` : ''}</button>
            <button class="sp-item${schedActive ? ' sel' : ''}" type="button" data-action="view-schedules"${!online ? ' disabled' : ''}${schedActive ? ' aria-current="page"' : ''}><span class="sp-ico">${icon('calendar')}</span><span class="sp-label">Schedules</span>${online ? `<span class="sp-count">${schedCount}</span>` : ''}</button>
          </div>
          <div class="sp-section">
            <div class="sp-heading">Workflows</div>
            ${wfItems}
          </div>
        </div>
        <div class="sp-foot">
          <div class="ga-conn"><span class="dot ${conn.dot}"></span><span>${conn.html}</span></div>
          <div>Custom interface · sandboxed surface</div>
        </div>
      </aside>
    </aside>`;
  }
  function renderFootbar() {
    return `<footer class="footbar">
      <div class="foot-left"><button class="foot-tab" type="button">${icon('terminal')} Terminal</button><button class="foot-tab" type="button">Problems</button></div>
      <div class="foot-right"><span class="foot-meta">${icon('map')} code map</span><span class="foot-meta"><span class="dot green"></span>Agent</span><span class="foot-meta">Read-only</span></div>
    </footer>`;
  }

  // ---------- runs view ----------
  function runRowHtml(run) {
    const info = statusInfo(run);
    const ev = eventMeta(run.event);
    const sel = run.id === state.selectedRunId;
    const distinct = run.title && run.title !== run.workflowName;
    return `<button class="run-row${sel ? ' sel' : ''}${distinct ? '' : ' no-title'}" type="button" data-action="select-run" data-run="${run.id}"${sel ? ' aria-current="true"' : ''}>
      <span class="run-ic">${icon(info.icon, `${info.cls}${info.spin ? ' spin' : ''}`)}</span>
      <span class="run-main">
        <span class="run-top"><span class="run-wf">${esc(run.workflowName)}</span><span class="run-time" data-live="ago" data-at="${run.createdAt}">${timeAgo(run.createdAt)}</span></span>
        ${distinct ? `<span class="run-title">${esc(run.title)}</span>` : ''}
        <span class="run-meta"><span class="ev-badge ${ev.cls}">${esc(ev.label)}</span><span class="run-branch">${esc(run.branch)}</span>${run.sha && run.sha !== '—' ? `<span class="run-sha">${esc(run.sha)}</span>` : ''}<span class="run-dur">${runDurationLabel(run)}</span></span>
      </span>
    </button>`;
  }

  function detailActions(run) {
    const parts = [];
    if (run.conclusion === 'failure') parts.push(`<button class="btn secondary small" type="button" data-action="rerun" data-run="${run.id}" title="Re-run failed jobs">${icon('refresh')} Re-run failed jobs</button>`);
    if (run.conclusion === 'cancelled') parts.push(`<button class="btn secondary small" type="button" data-action="rerun" data-run="${run.id}" title="Re-run all jobs">${icon('refresh')} Re-run all jobs</button>`);
    if (run.status === 'in_progress' || run.status === 'queued') parts.push(`<button class="btn secondary small" type="button" data-action="ask-cancel" data-run="${run.id}">${icon('ban')} Cancel run</button>`);
    parts.push(`<button class="btn ghost small" type="button" data-action="open-run" data-run="${run.id}">${icon('external')} Open on GitHub</button>`);
    if (run.conclusion === 'failure') parts.push(`<button class="btn secondary small" type="button" data-action="explain-run" data-run="${run.id}">${icon('sparkle')} Explain with Agent</button>`);
    return parts.join('');
  }

  function runDetailHtml(run) {
    const info = statusInfo(run);
    const ev = eventMeta(run.event);
    const jobs = run.jobs || [];
    const sel = selectedStep(run);
    state.logKey = sel ? `${run.id}:${sel.job.id}:${sel.step.number}` : null;
    const stepCount = allSteps(run).length;

    let logHtml;
    if (run.status === 'in_progress' || run.status === 'queued') {
      logHtml = `<div class="log-wait">${icon(run.status === 'queued' ? 'clock' : 'loader', run.status === 'in_progress' ? 'spin' : '')}<span>${run.status === 'queued' ? 'Waiting for a runner. Logs appear once the job starts.' : 'Logs are published when the job finishes. This run is still in progress.'}</span></div>`;
    } else if (sel && run.log && run.log.jobId === sel.job.id && run.log.stepNumber === sel.step.number) {
      logHtml = `<div class="log-panel">
        <div class="log-head"><span class="log-title">${icon('terminal')}<span>Log tail · ${esc(run.log.stepName)}</span></span><span class="log-meta">last ${run.log.lines.length} lines · clipped at 64 KB</span></div>
        <div class="log-body">${run.log.lines.map((line, i) => `<div class="log-line ${logLineClass(line)}"><span class="lno">${(run.log.startLine || 1) + i}</span><span>${esc(line)}</span></div>`).join('')}</div>
      </div>`;
    } else {
      logHtml = `<div class="log-wait">${icon('file')}<span>No log excerpt for this step. The full log stays on GitHub.</span></div>`;
    }

    const jobsHtml = jobs.length ? jobs.map((job) => {
      const collapsed = !!state.collapsedJobs[job.id];
      const jinfo = statusInfo({ status: job.status, conclusion: job.conclusion });
      const stepsHtml = (job.steps || []).map((step) => {
        const si = statusInfo({ status: step.status, conclusion: step.conclusion });
        const isSel = !!(sel && sel.job.id === job.id && sel.step.number === step.number);
        return `<button class="step-row${isSel ? ' sel' : ''}${step.conclusion === 'failure' ? ' failed' : ''}" type="button" data-action="select-step" data-run="${run.id}" data-job="${job.id}" data-step="${step.number}" aria-pressed="${isSel}">
          <span class="step-n">${step.number}</span>${icon(si.icon, `${si.cls}${si.spin ? ' spin' : ''}`)}<span class="step-name">${esc(step.name)}</span><span class="step-dur">${stepDurationLabel(step)}</span>
        </button>`;
      }).join('');
      return `<div class="job-card">
        <button class="job-head" type="button" data-action="toggle-job" data-job="${job.id}" aria-expanded="${!collapsed}">
          ${icon(jinfo.icon, `${jinfo.cls}${jinfo.spin ? ' spin' : ''}`)}<span class="job-name">${esc(job.name)}</span><span class="job-dur">${jobDurationLabel(job)}</span><span class="job-chev">${icon(collapsed ? 'chevronRight' : 'chevronDown')}</span>
        </button>
        ${collapsed ? '' : `<div class="steps">${stepsHtml}</div>`}
      </div>`;
    }).join('') : `<div class="log-wait">${icon('clock')}<span>Queued · waiting for a runner. Jobs and steps appear when it starts.</span></div>`;

    return `<div class="rd-inner">
      <button class="detail-back" type="button" data-action="show-list">${icon('arrowLeft')} All runs</button>
      <div class="rd-top">
        <span class="status-chip ${info.kind === 'neutral' ? '' : info.kind}">${icon(info.icon, info.spin ? 'spin' : '')}${info.label}</span>
        <span class="rd-wf">${esc(run.workflowName)}</span><span class="rd-num">${esc(run.number)}</span>
        <span class="rd-actions">${detailActions(run)}</span>
      </div>
      <h2 class="rd-title">${esc(run.title)}</h2>
      <div class="rd-meta">
        <span>${icon('zap')}<span class="m">${esc(ev.label)}</span></span>
        <span>${icon('gitBranch')}<span class="m">${esc(run.branch)}</span>${run.sha && run.sha !== '—' ? `<code>${esc(run.sha)}</code>` : ''}</span>
        <span>${icon('clock')}Started <span data-live="ago" data-at="${run.startedAt || run.createdAt}">${timeAgo(run.startedAt || run.createdAt)}</span> · ${durationDetail(run)}</span>
      </div>
      <div class="rd-divider"></div>
      <div class="sec-head"><span class="sec-title">Jobs</span><span class="sec-meta">${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}${stepCount ? ` · ${stepCount} ${stepCount === 1 ? 'step' : 'steps'}` : ''}</span></div>
      ${jobsHtml}
      <div class="rd-divider"></div>
      <div class="sec-head"><span class="sec-title">Log</span><span class="sec-meta">${sel ? esc(sel.step.name) : 'no step selected'}</span></div>
      ${logHtml}
    </div>`;
  }

  function renderRuns() {
    const visible = filteredRuns();
    if (!visible.some((r) => r.id === state.selectedRunId)) {
      state.selectedRunId = visible.length ? visible[0].id : null;
      state.stepSel = null;
      state.logScroll = null;
    }
    const selected = visible.find((r) => r.id === state.selectedRunId) || null;
    if (!selected) state.logKey = null;
    const scoped = state.runs.filter((r) => state.workflowFilter === 'all' || r.workflowId === state.workflowFilter);
    const counts = {
      all: scoped.length,
      in_progress: scoped.filter((r) => r.status === 'in_progress' || r.status === 'queued').length,
      failed: scoped.filter((r) => r.conclusion === 'failure').length,
      passed: scoped.filter((r) => r.conclusion === 'success').length
    };
    const chips = [['all', 'All'], ['in_progress', 'In progress'], ['failed', 'Failed'], ['passed', 'Passed']].map(([id, label]) =>
      `<button class="fchip${state.statusFilter === id ? ' active' : ''}" type="button" data-action="set-status" data-status="${id}" aria-pressed="${state.statusFilter === id}">${label}<span class="n">${counts[id]}</span></button>`
    ).join('');
    const wfOpts = [`<option value="all"${state.workflowFilter === 'all' ? ' selected' : ''}>All workflows</option>`]
      .concat(DATA.workflows.map((wf) => `<option value="${wf.id}"${state.workflowFilter === wf.id ? ' selected' : ''}>${esc(wf.name)}</option>`)).join('');
    const canDispatch = dispatchable().length > 0;
    const head = `<div class="ga-head">
      <div class="ga-head-main">
        <div class="ga-eyebrow">${icon('gitBranch')} GitHub Actions · ${repoLabel()}</div>
        <h1 class="ga-title">Runs</h1>
        <p class="ga-lede">What ran, what's running, and why it stopped — straight from this repository's GitHub Actions.</p>
      </div>
      <div class="ga-head-actions">
        <span class="ga-updated"><span class="live-dot pulse"></span><span data-live="updated">Updated ${updatedLabel()}</span></span>
        <button class="icon-btn plain" type="button" data-action="refresh" aria-label="Refresh runs" title="Refresh runs"${state.refreshing ? ' disabled' : ''}>${icon('refresh', state.refreshing ? 'spin' : '')}</button>
        <button class="btn primary" type="button" data-action="open-dispatch"${canDispatch ? '' : ' disabled'}>${icon('play')} Run workflow…</button>
      </div>
    </div>`;
    const filters = `<div class="ga-filters">
      <select class="ga-select" data-change="workflow-filter" aria-label="Filter by workflow">${wfOpts}</select>
      <div class="chip-row" role="group" aria-label="Filter by status">${chips}</div>
      <span class="ga-count">${visible.length} ${visible.length === 1 ? 'run' : 'runs'}</span>
    </div>`;
    let content;
    if (!visible.length) {
      const noRuns = state.runs.length === 0;
      content = `<div class="ga-runs-wrap"><div class="runs-empty"><div class="empty-state">
        <div class="empty-ic">${icon(noRuns ? 'play' : 'search')}</div>
        <div class="empty-title">${noRuns ? 'Nothing has run yet' : 'No runs match these filters'}</div>
        <div class="empty-text">${noRuns ? 'Start a workflow by hand, or push a commit — runs show up here.' : 'Try another workflow or status.'}</div>
        ${noRuns ? (canDispatch ? `<div class="empty-actions"><button class="btn primary" type="button" data-action="open-dispatch">${icon('play')} Run workflow…</button></div>` : '') : `<div class="empty-actions"><button class="btn secondary small" type="button" data-action="clear-filters">Clear filters</button></div>`}
      </div></div></div>`;
    } else {
      content = `<div class="ga-runs-wrap"><div class="runs-grid has-detail${state.showListOnNarrow ? ' show-list' : ''}">
        <div class="runs-list" aria-label="Workflow runs">${visible.map(runRowHtml).join('')}</div>
        <div class="run-detail" aria-label="Run detail">${selected ? runDetailHtml(selected) : ''}</div>
      </div></div>`;
    }
    return `<div class="ga-view">${head}${filters}${content}</div>`;
  }

  // ---------- schedules view ----------
  function triggerSource(wf) {
    const p = [];
    if (wf.triggers.push) p.push('push');
    if (wf.triggers.pullRequest) p.push('pull request');
    if (!p.length) return 'manual dispatch';
    return p.join(' and ');
  }
  function triggerText(wf) {
    if (wf.triggers.push || wf.triggers.pullRequest) return `Runs on ${triggerSource(wf)}`;
    if (wf.triggers.dispatch) return 'Manual only';
    if (wf.triggers.schedules && wf.triggers.schedules.length) return 'On schedule';
    return 'No triggers found';
  }
  function scheduleRunRow(r) {
    const info = statusInfo(r);
    const ev = eventMeta(r.event);
    return `<button class="sch-run" type="button" data-action="view-run" data-run="${r.id}" title="Open run ${esc(r.number)}">
      ${icon(info.icon, `${info.cls}${info.spin ? ' spin' : ''}`)}
      <span class="num">${esc(r.number)}</span>
      <span class="r-title">${esc(r.title)}</span>
      <span class="ev-badge ${ev.cls}">${esc(ev.label)}</span>
      <span class="when" data-live="ago" data-at="${r.createdAt}">${timeAgo(r.createdAt)}</span>
      <span class="dur">${runDurationLabel(r)}</span>
    </button>`;
  }
  function renderSchedules() {
    const cards = DATA.workflows.map((wf) => {
      const runs = state.runs.filter((r) => r.workflowId === wf.id).sort(byNewest);
      const last = runs[0];
      const sched = wf.triggers.schedules && wf.triggers.schedules[0];
      const next = sched ? nextCron(sched, new Date()) : null;
      const tags = [];
      if (sched) tags.push(`<span class="sch-tag cron">${icon('calendar')} Scheduled</span>`);
      if (wf.triggers.dispatch) tags.push(`<span class="sch-tag manual">${icon('play')} Manual run</span>`);
      if (!sched && !wf.triggers.dispatch) tags.push(`<span class="sch-tag">${icon('zap')} ${esc(triggerText(wf))}</span>`);
      const rows = [];
      if (sched) {
        const localSuffix = next ? ` · ${localTime(next)}` : '';
        rows.push(`<div class="sch-k">Cron</div><div class="sch-v"><span class="cron-code">${esc(sched)}</span><span>${esc(humanCron(sched) + localSuffix)}</span></div>`);
        if (next) rows.push(`<div class="sch-k">Next run</div><div class="sch-v"><span class="strong" data-live="until" data-at="${next.toISOString()}">${until(next)}</span><span>· ${esc(fmtNextExact(next))}</span></div>`);
        else rows.push(`<div class="sch-k">Next run</div><div class="sch-v">See GitHub — this cron expression isn't supported here.</div>`);
      } else {
        rows.push(`<div class="sch-k">Trigger</div><div class="sch-v">${esc(triggerText(wf))}</div>`);
      }
      if (last) {
        const li = statusInfo(last);
        rows.push(`<div class="sch-k">Last run</div><div class="sch-v">${icon(li.icon, `${li.cls}${li.spin ? ' spin' : ''}`)}<span class="strong">${esc(li.label)}</span><span>· <span data-live="ago" data-at="${last.createdAt}">${timeAgo(last.createdAt)}</span>${last.durationSec != null ? ` · took ${fmtDur(last.durationSec)}` : ''}</span><button class="link-btn accent" type="button" data-action="view-run" data-run="${last.id}">View run ${icon('arrowRight')}</button></div>`);
      } else {
        rows.push(`<div class="sch-k">Last run</div><div class="sch-v">No runs yet</div>`);
      }
      const recent = runs.slice(0, 3).map(scheduleRunRow).join('');
      const note = !wf.triggers.dispatch
        ? `<div class="sch-note">${icon('info')}<span>${wf.triggers.push || wf.triggers.pullRequest ? `This workflow doesn't declare <code>workflow_dispatch</code>, so GitHub only starts it on ${esc(triggerSource(wf))}. Add <code>workflow_dispatch:</code> under <code>on:</code> to run it by hand.` : `This workflow doesn't declare <code>workflow_dispatch</code>, so it can't be run by hand from GitHub or GitDesk.`}</span></div>`
        : '';
      const action = wf.triggers.dispatch
        ? `<button class="btn secondary small" type="button" data-action="open-dispatch" data-workflow="${wf.id}">${icon('play')} Run now…</button>`
        : '';
      return `<section class="sch-card" aria-labelledby="sch-${wf.id}">
        <div class="sch-head">
          <div class="sch-head-main"><div class="sch-name"><h2 id="sch-${wf.id}">${esc(wf.name)}</h2>${tags.join('')}</div><div class="sch-desc">${esc(wf.description)}</div></div>
          ${action}
        </div>
        <div class="sch-grid">${rows.join('')}</div>
        ${recent ? `<div class="sch-recent"><div class="sch-recent-label">Recent runs</div>${recent}</div>` : ''}
        ${note}
      </section>`;
    }).join('');
    return `<div class="ga-view">
      <div class="ga-head">
        <div class="ga-head-main">
          <div class="ga-eyebrow">${icon('gitBranch')} GitHub Actions · ${repoLabel()}</div>
          <h1 class="ga-title">Schedules</h1>
          <p class="ga-lede">When each workflow runs on its own, and what happened last time.</p>
        </div>
        <div class="ga-head-actions">
          <span class="ga-updated"><span class="live-dot pulse"></span><span data-live="updated">Updated ${updatedLabel()}</span></span>
          <button class="icon-btn plain" type="button" data-action="refresh" aria-label="Refresh schedules" title="Refresh runs"${state.refreshing ? ' disabled' : ''}>${icon('refresh', state.refreshing ? 'spin' : '')}</button>
        </div>
      </div>
      <div class="sch-scroll">
        <div class="sch-list">${cards}</div>
        <div class="sch-footer">${icon('shield')}<span>Schedules run on GitHub's clock in UTC. Lantern shows the next and last run and never dispatches a workflow on its own; <b>Run now…</b> sends the same <code>workflow_dispatch</code> event you would send from GitHub.</span></div>
      </div>
    </div>`;
  }

  // ---------- setup view ----------
  function renderSetup() {
    const cfg = DATA.setup[state.connection] || DATA.setup.missing;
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
        <div class="ga-eyebrow">${icon('gitBranch')} GitHub Actions · ${repoLabel()}</div>
        <h1 class="setup-title">${esc(cfg.title)}</h1>
      </div>
      <p class="setup-lede">${esc(cfg.lede)}</p>
      <div class="setup-steps">${steps}</div>
      <div class="setup-actions">
        <button class="btn primary" type="button" data-action="recheck"${state.rechecking ? ' disabled' : ''}>${state.rechecking ? `${icon('refresh', 'spin')} Checking…` : 'Check again'}</button>
        <span class="quiet-note">GitDesk uses your existing gh sign-in and never sees your token.</span>
      </div>
      <div class="setup-note">${icon('shield')}<span>Sandboxed interface. The host runs ${
        'gh'
      } with a fixed allowlist: read runs and workflow files, and dispatch, re-run or cancel a workflow only when you confirm in GitDesk.</span></div>
    </div></div></div>`;
  }

  // ---------- stage ----------
  function renderStage() {
    let inner;
    if (state.connection !== 'connected') inner = renderSetup();
    else if (state.view === 'overview') inner = renderOverview();
    else if (state.view === 'pulls') inner = renderPulls();
    else if (state.view === 'issues') inner = renderIssues();
    else if (state.view === 'branches') inner = renderBranches();
    else if (state.view === 'schedules') inner = renderSchedules();
    else inner = renderRuns();
    return `<main class="stage" id="stage" tabindex="-1" aria-label="GitDesk">${inner}</main>`;
  }

  // ---------- GitDesk repository views ----------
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
    return { cls: 'run', icon: 'gitPull', label: p.draft ? 'Draft' : 'Open' };
  }
  function issueStateMeta(i) {
    return i.state === 'closed' ? { cls: 'neutral', icon: 'checkCircle', label: 'Closed' } : { cls: 'run', icon: 'issue', label: 'Open' };
  }
  function mergeablePill(p) {
    if (p.state !== 'open') return '';
    if (p.mergeable === 'CONFLICTING') return '<span class="gd-pill bad">Merge conflict</span>';
    if (p.mergeable === 'MERGEABLE') return '<span class="gd-pill ok">Mergeable</span>';
    if (p.draft) return '<span class="gd-pill plain">Draft</span>';
    return '<span class="gd-pill plain">Mergeability pending</span>';
  }
  function reviewPill(p) {
    if (p.review === 'changes_requested') return '<span class="gd-pill amber">Changes requested</span>';
    if (p.review === 'approved') return '<span class="gd-pill ok">Approved</span>';
    return '';
  }
  function chip(meta) {
    return `<span class="gd-pill ${meta.cls === 'neutral' ? '' : meta.cls}">${icon(meta.icon)}${esc(meta.label)}</span>`;
  }
  function prMatches(p) {
    if (state.prFilter === 'all') return true;
    if (state.prFilter === 'closed') return p.state === 'closed' || p.state === 'merged';
    return p.state === state.prFilter;
  }
  function issueMatches(i) { return state.issueFilter === 'all' || i.state === state.issueFilter; }
  function activePr() {
    const list = DATA.pulls.filter(prMatches);
    return list.find((p) => p.number === state.selectedPrNumber) || list[0] || null;
  }
  function activeIssue() {
    const list = DATA.issues.filter(issueMatches);
    return list.find((i) => i.number === state.selectedIssueNumber) || list[0] || null;
  }
  function emptyBox(title, text, ic) {
    return `<div class="empty-state"><span class="empty-ic">${icon(ic || 'gitPull')}</span><div class="empty-title">${esc(title)}</div><div class="empty-text">${esc(text)}</div></div>`;
  }
  function prRowHtml(p) {
    const st = prStateMeta(p);
    const cs = checkSummary(p.checks);
    const iconCls = st.cls === 'run' ? 'st-run' : st.cls === 'ok' ? 'st-ok' : 'st-neutral';
    return `<button class="run-row${activePr() && activePr().number === p.number ? ' sel' : ''}" type="button" data-action="select-pr" data-pr="${p.number}">
      <span class="run-ic ${iconCls}">${icon(st.icon)}</span>
      <span class="run-main">
        <span class="run-top"><span class="run-wf">#${p.number} · ${esc(p.author)}</span><span class="run-time" data-live="ago" data-at="${p.updatedAt}">${timeAgo(p.updatedAt)}</span></span>
        <span class="run-title">${esc(p.title)}</span>
        <span class="run-meta">
          ${p.autoQueue ? '<span class="ev-badge auto">Auto queue</span>' : ''}
          ${p.draft ? '<span class="gd-label">Draft</span>' : ''}
          <span class="run-branch">${esc(p.head)}</span><span class="gd-muted">→ ${esc(p.base)}</span>
          <span class="gd-pill ${cs.cls} gd-ml">${icon(cs.icon)}${cs.label}</span>
        </span>
      </span>
    </button>`;
  }
  function prDetailHtml(p) {
    const st = prStateMeta(p);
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
    const when = p.state === 'merged' && p.mergedAt
      ? `merged <span data-live="ago" data-at="${p.mergedAt}">${timeAgo(p.mergedAt)}</span>`
      : `updated <span data-live="ago" data-at="${p.updatedAt}">${timeAgo(p.updatedAt)}</span>`;
    return `<article class="run-detail" aria-label="Pull request #${p.number}">
      <div class="rd-inner">
        <button class="detail-back" type="button" data-action="show-list">${icon('arrowLeft')} All pull requests</button>
        <div class="rd-top">
          ${chip(st)}
          ${p.autoQueue ? '<span class="ev-badge auto">Auto queue</span>' : ''}
          ${p.draft ? '<span class="gd-pill plain">Draft</span>' : ''}
          <div class="rd-actions">
            <button class="gd-btn" type="button" data-action="open-pr" data-pr="${p.number}">${icon('external')} Open on GitHub</button>
            <button class="gd-btn" type="button" data-action="explain-pr" data-pr="${p.number}">${icon('sparkle')} Explain with Agent</button>
          </div>
        </div>
        <h1 class="rd-title">${esc(p.title)}</h1>
        <div class="rd-meta">
          <span>${icon('gitPull')} <span class="m">${esc(p.author)}</span></span>
          <span>${icon('gitBranch')} <code>${esc(p.head)}</code> → <code>${esc(p.base)}</code></span>
          <span>${icon('clock')} ${when}</span>
        </div>
        <div class="gd-statline">
          <span><b>${p.files}</b> files</span><span class="add">+${p.additions}</span><span class="del">−${p.deletions}</span>
          <span class="sep"></span><span>${p.commits} commit${p.commits === 1 ? '' : 's'}</span><span class="sep"></span><span>${p.comments} comment${p.comments === 1 ? '' : 's'}</span>
          ${mergeablePill(p)}${reviewPill(p)}
        </div>
        <div class="rd-divider"></div>
        <section>
          <div class="sec-head"><span class="sec-title">${icon('checkCircle')} Checks</span><span class="sec-meta">${p.checks.filter((c) => c.status === 'completed').length} of ${p.checks.length} completed</span></div>
          <div class="gd-checks">${checks}</div>
        </section>
        <section>
          <div class="sec-head"><span class="sec-title">${icon('book')} Description</span></div>
          <div class="gd-prose"><p>${esc(p.body)}</p></div>
        </section>
        ${p.labels && p.labels.length ? `<div class="gd-detail-foot">${p.labels.map((l) => `<span class="gd-label">${esc(l.name)}</span>`).join('')}</div>` : ''}
        <div class="gd-readonly">${icon('lock')}<span><b>Read-only here.</b> Merging, approving and commenting stay on GitHub; GitDesk reads this repository through the sign-in on this Mac.</span></div>
      </div>
    </article>`;
  }
  function renderPulls() {
    const list = DATA.pulls.filter(prMatches);
    const counts = {
      open: DATA.pulls.filter((p) => p.state === 'open').length,
      closed: DATA.pulls.filter((p) => p.state === 'closed' || p.state === 'merged').length,
      all: DATA.pulls.length
    };
    const sel = activePr();
    const filters = [['open', 'Open'], ['closed', 'Closed'], ['all', 'All']]
      .map(([v, l]) => `<button class="fchip${state.prFilter === v ? ' active' : ''}" type="button" data-action="set-pr-filter" data-filter="${v}">${l}<span class="n">${counts[v]}</span></button>`).join('');
    return `<section class="ga-view" aria-label="Pull requests">
      <header class="ga-head"><div class="ga-head-main"><div class="ga-eyebrow">${icon('gitPull')} GitHub · ${repoLabel()}</div><h1 class="ga-title">Pull requests</h1><div class="ga-lede">Open, merged and closed pull requests for this repository. Auto queue trains carry a badge; merging stays a human decision on GitHub.</div></div><div class="ga-head-actions"><span class="ga-updated"><span class="live-dot"></span><span data-live="updated">Updated ${updatedLabel()}</span></span><button class="gd-btn" type="button" data-action="refresh">${icon('refresh')} Refresh</button></div></header>
      <div class="ga-filters"><span class="chip-row">${filters}</span><span class="ga-count">${list.length} pull request${list.length === 1 ? '' : 's'}</span></div>
      <div class="ga-runs-wrap"><div class="runs-grid${sel ? ' has-detail' : ' no-detail'}${state.showListOnNarrow ? ' show-list' : ''}">
        <div class="runs-list">${list.length ? list.map(prRowHtml).join('') : emptyBox('No pull requests here', 'Nothing matches this filter. Choose another state or open the repository on GitHub.')}</div>
        ${sel ? prDetailHtml(sel) : ''}
      </div></div>
    </section>`;
  }

  function issueRowHtml(i) {
    const st = issueStateMeta(i);
    return `<button class="run-row${activeIssue() && activeIssue().number === i.number ? ' sel' : ''}" type="button" data-action="select-issue" data-issue="${i.number}">
      <span class="run-ic ${i.state === 'closed' ? 'st-neutral' : 'st-run'}">${icon(st.icon)}</span>
      <span class="run-main">
        <span class="run-top"><span class="run-wf">#${i.number} · ${esc(i.author)}</span><span class="run-time" data-live="ago" data-at="${i.updatedAt}">${timeAgo(i.updatedAt)}</span></span>
        <span class="run-title">${esc(i.title)}</span>
        <span class="run-meta">
          ${i.labels.map((l) => `<span class="gd-label">${esc(l.name)}</span>`).join('')}
          <span class="gd-muted">${i.comments} comment${i.comments === 1 ? '' : 's'}</span>
        </span>
      </span>
    </button>`;
  }
  function issueDetailHtml(i) {
    const st = issueStateMeta(i);
    const when = `updated <span data-live="ago" data-at="${i.updatedAt}">${timeAgo(i.updatedAt)}</span>`;
    return `<article class="run-detail" aria-label="Issue #${i.number}">
      <div class="rd-inner">
        <button class="detail-back" type="button" data-action="show-list">${icon('arrowLeft')} All issues</button>
        <div class="rd-top">
          ${chip(st)}
          <div class="rd-actions">
            <button class="gd-btn" type="button" data-action="open-issue" data-issue="${i.number}">${icon('external')} Open on GitHub</button>
            <button class="gd-btn" type="button" data-action="explain-issue" data-issue="${i.number}">${icon('sparkle')} Explain with Agent</button>
          </div>
        </div>
        <h1 class="rd-title">${esc(i.title)}</h1>
        <div class="rd-meta">
          <span>${icon('issue')} <span class="m">#${i.number}</span></span>
          <span>${icon('gitBranch')} opened by <span class="m">${esc(i.author)}</span></span>
          <span>${icon('clock')} ${when}</span>
          <span>${icon('book')} ${i.comments} comment${i.comments === 1 ? '' : 's'}</span>
        </div>
        ${i.labels.length ? `<div class="gd-detail-foot">${i.labels.map((l) => `<span class="gd-label">${esc(l.name)}</span>`).join('')}</div>` : ''}
        <div class="rd-divider"></div>
        <section>
          <div class="sec-head"><span class="sec-title">${icon('book')} Description</span></div>
          <div class="gd-prose"><p>${esc(i.body)}</p></div>
        </section>
        <div class="gd-readonly">${icon('lock')}<span><b>Read-only here.</b> Replying, labelling and closing stay on GitHub; GitDesk reads this repository through the sign-in on this Mac.</span></div>
      </div>
    </article>`;
  }
  function renderIssues() {
    const list = DATA.issues.filter(issueMatches);
    const counts = {
      open: DATA.issues.filter((i) => i.state === 'open').length,
      closed: DATA.issues.filter((i) => i.state === 'closed').length,
      all: DATA.issues.length
    };
    const sel = activeIssue();
    const filters = [['open', 'Open'], ['closed', 'Closed'], ['all', 'All']]
      .map(([v, l]) => `<button class="fchip${state.issueFilter === v ? ' active' : ''}" type="button" data-action="set-issue-filter" data-filter="${v}">${l}<span class="n">${counts[v]}</span></button>`).join('');
    return `<section class="ga-view" aria-label="Issues">
      <header class="ga-head"><div class="ga-head-main"><div class="ga-eyebrow">${icon('issue')} GitHub · ${repoLabel()}</div><h1 class="ga-title">Issues</h1><div class="ga-lede">Open and closed issues for this repository, with labels, comments and the description. Replying and labelling stay on GitHub.</div></div><div class="ga-head-actions"><span class="ga-updated"><span class="live-dot"></span><span data-live="updated">Updated ${updatedLabel()}</span></span><button class="gd-btn" type="button" data-action="refresh">${icon('refresh')} Refresh</button></div></header>
      <div class="ga-filters"><span class="chip-row">${filters}</span><span class="ga-count">${list.length} issue${list.length === 1 ? '' : 's'}</span></div>
      <div class="ga-runs-wrap"><div class="runs-grid${sel ? ' has-detail' : ' no-detail'}${state.showListOnNarrow ? ' show-list' : ''}">
        <div class="runs-list">${list.length ? list.map(issueRowHtml).join('') : emptyBox('No issues here', 'Nothing matches this filter. Choose another state or open the repository on GitHub.', 'issue')}</div>
        ${sel ? issueDetailHtml(sel) : ''}
      </div></div>
    </section>`;
  }

  function renderBranches() {
    const rows = DATA.branches.map((b) => `<div class="gd-branch">
      <span class="ic">${icon(b.default ? 'lock' : 'gitBranch')}</span>
      <div>
        <div class="gd-branch-name"><code>${esc(b.name)}</code>${b.default ? '<span class="gd-label blue">default</span>' : ''}${b.protected ? '<span class="gd-label">protected</span>' : ''}${b.autoQueue ? '<span class="ev-badge auto">Auto queue</span>' : ''}</div>
        <div class="gd-branch-commit"><span class="sha">${esc(b.sha)}</span><span>${esc(b.commit)}</span></div>
      </div>
      <div class="gd-branch-side">
        <span class="gd-branch-when" data-live="ago" data-at="${b.updatedAt}">${timeAgo(b.updatedAt)}</span>
        <div class="gd-branch-actions">
          ${b.pr ? `<button class="gd-btn" type="button" data-action="select-pr" data-pr="${b.pr}">${icon('gitPull')} PR #${b.pr}</button>` : ''}
          <button class="gd-btn ghost" type="button" data-action="open-branch" data-branch="${esc(b.name)}">${icon('external')} Open</button>
        </div>
      </div>
    </div>`).join('');
    return `<section class="ga-view" aria-label="Branches">
      <header class="ga-head"><div class="ga-head-main"><div class="ga-eyebrow">${icon('gitBranch')} origin · ${repoLabel()}</div><h1 class="ga-title">Branches</h1><div class="ga-lede">Remote branches on origin. The <code>auto/YYYY-MM-DD</code> train is the Auto queue integration branch; the protected default branch stays read-only here.</div></div><div class="ga-head-actions"><span class="ga-updated"><span class="live-dot"></span><span data-live="updated">Updated ${updatedLabel()}</span></span><button class="gd-btn" type="button" data-action="refresh">${icon('refresh')} Refresh</button></div></header>
      <div class="gd-branches">
        <div class="gd-branch-list">${rows}</div>
        <div class="sch-footer">${icon('info')}<span><b>Read-only.</b> Creating, deleting and pushing branches happens in your terminal or on GitHub; GitDesk shows what is on origin through <code>gh</code>.</span></div>
      </div>
    </section>`;
  }

  function renderOverview() {
    const openPulls = DATA.pulls.filter((p) => p.state === 'open');
    const openIssues = DATA.issues.filter((i) => i.state === 'open');
    const latestRuns = state.runs.slice().sort(byNewest).slice(0, 3);
    const prRows = openPulls.slice(0, 3).map((p) => {
      const cs = checkSummary(p.checks);
      return `<button class="gd-ov-row" type="button" data-action="select-pr" data-pr="${p.number}">
        <span class="ic st-run">${icon('gitPull')}</span>
        <span class="gd-ov-main"><span class="gd-ov-title">${esc(p.title)}</span><span class="gd-ov-meta"><span>#${p.number}</span>${p.autoQueue ? '<span class="ev-badge auto">Auto queue</span>' : ''}${p.draft ? '<span class="gd-label">Draft</span>' : ''}<span><span class="gd-pill ${cs.cls}">${icon(cs.icon)}${cs.label}</span></span></span></span>
        <span class="gd-ov-when" data-live="ago" data-at="${p.updatedAt}">${timeAgo(p.updatedAt)}</span>
      </button>`;
    }).join('');
    const issueRows = openIssues.slice(0, 3).map((i) => `<button class="gd-ov-row" type="button" data-action="select-issue" data-issue="${i.number}">
        <span class="ic st-run">${icon('issue')}</span>
        <span class="gd-ov-main"><span class="gd-ov-title">${esc(i.title)}</span><span class="gd-ov-meta"><span>#${i.number}</span>${i.labels.map((l) => `<span class="gd-label">${esc(l.name)}</span>`).join('')}<span>${i.comments} comment${i.comments === 1 ? '' : 's'}</span></span></span>
        <span class="gd-ov-when" data-live="ago" data-at="${i.updatedAt}">${timeAgo(i.updatedAt)}</span>
      </button>`).join('');
    const runRows = latestRuns.map((run) => {
      const st = statusInfo(run);
      return `<button class="gd-ov-row" type="button" data-action="overview-run" data-run="${run.id}">
        <span class="ic ${st.kind === 'bad' ? 'st-bad' : st.kind === 'ok' ? 'st-ok' : st.kind === 'run' ? 'st-run' : 'st-neutral'}">${icon(st.icon)}</span>
        <span class="gd-ov-main"><span class="gd-ov-title">${esc(run.workflowName)} · ${esc(run.title || run.number)}</span><span class="gd-ov-meta">${eventMeta(run.event).label}<span class="gd-muted">·</span><span class="run-branch">${esc(run.branch)}</span><span class="gd-muted">·</span><span>${st.label}</span></span></span>
        <span class="gd-ov-when" data-live="ago" data-at="${run.createdAt}">${timeAgo(run.createdAt)}</span>
      </button>`;
    }).join('');
    const branchRows = DATA.branches.slice(0, 4).map((b) => `<button class="gd-ov-row" type="button" data-action="view-branches">
        <span class="ic">${icon(b.default ? 'lock' : 'gitBranch')}</span>
        <span class="gd-ov-main"><span class="gd-ov-title"><code class="gd-code">${esc(b.name)}</code></span><span class="gd-ov-meta">${b.default ? '<span class="gd-label blue">default</span>' : ''}${b.autoQueue ? '<span class="ev-badge auto">Auto queue</span>' : ''}<span>${esc(b.commit)}</span></span></span>
        <span class="gd-ov-when" data-live="ago" data-at="${b.updatedAt}">${timeAgo(b.updatedAt)}</span>
      </button>`).join('');
    const lastPush = DATA.repo.pushedAt ? `<span>${icon('clock')} last push <span data-live="ago" data-at="${DATA.repo.pushedAt}">${timeAgo(DATA.repo.pushedAt)}</span></span>` : '';
    return `<section class="ga-view" aria-label="Repository overview">
      <header class="ga-head"><div class="ga-head-main"><div class="ga-eyebrow">${icon('gitPull')} GitHub · ${repoLabel()}</div><h1 class="ga-title">Repository overview</h1><div class="ga-lede">Pull requests, issues, branches and Actions for this repository, read through your existing <code>gh</code> sign-in. Pick a row to open it here; mutating actions stay on GitHub.</div>
        <div class="gd-repo-strip"><span>${icon('book')} <b>${esc(DATA.repo.visibility || 'Public')}</b></span><span>${icon('gitBranch')} default <b>${esc(DATA.repo.defaultBranch)}</b></span>${lastPush}</div></div>
        <div class="ga-head-actions"><span class="ga-updated"><span class="live-dot"></span><span data-live="updated">Updated ${updatedLabel()}</span></span><button class="gd-btn" type="button" data-action="refresh">${icon('refresh')} Refresh</button></div></header>
      <div class="gd-overview">
        <div class="gd-ov-grid">
          <div>
            <div class="gd-card">
              <div class="gd-card-head"><span class="gd-card-title">${icon('gitPull')} Open pull requests <span class="gd-count">${openPulls.length}</span></span><button class="gd-linkbtn" type="button" data-action="view-pulls">View all ${icon('arrowRight')}</button></div>
              <div class="gd-card-body">${prRows || '<div class="gd-empty-mini">No open pull requests right now.</div>'}</div>
            </div>
            <div class="gd-card">
              <div class="gd-card-head"><span class="gd-card-title">${icon('issue')} Open issues <span class="gd-count">${openIssues.length}</span></span><button class="gd-linkbtn" type="button" data-action="view-issues">View all ${icon('arrowRight')}</button></div>
              <div class="gd-card-body">${issueRows || '<div class="gd-empty-mini">No open issues right now.</div>'}</div>
            </div>
          </div>
          <div>
            <div class="gd-card">
              <div class="gd-card-head"><span class="gd-card-title">${icon('play')} Latest Actions runs <span class="gd-count">${state.runs.length}</span></span><button class="gd-linkbtn" type="button" data-action="view-runs">View all ${icon('arrowRight')}</button></div>
              <div class="gd-card-body">${runRows || '<div class="gd-empty-mini">No workflow runs yet.</div>'}</div>
            </div>
            <div class="gd-card">
              <div class="gd-card-head"><span class="gd-card-title">${icon('gitBranch')} Branches <span class="gd-count">${DATA.branches.length}</span></span><button class="gd-linkbtn" type="button" data-action="view-branches">View all ${icon('arrowRight')}</button></div>
              <div class="gd-card-body">${branchRows || '<div class="gd-empty-mini">No remote branches readable.</div>'}</div>
            </div>
          </div>
        </div>
      </div>
    </section>`;
  }

  function prSampleReply(p) {
    const cs = checkSummary(p.checks);
    return `<p><b>#${p.number} ${esc(p.title)}</b> is ${p.state === 'open' ? `open from <code>${esc(p.head)}</code> into <code>${esc(p.base)}</code>` : p.state} and its checks are <b>${esc(cs.label.toLowerCase())}</b>.</p>${p.autoQueue ? '<p>The head starts with <code>auto/</code>: this is the Auto queue train. Verified specs, fold-back changes and the handoff diary are in the PR; merge is a human decision.</p>' : '<p>Read the description and the failing check before merging; nothing here merges, approves or comments for you.</p>'}<p>I only have the attached metadata — I can't merge, approve or comment.</p>`;
  }
  function issueSampleReply(i) {
    return `<p><b>#${i.number} ${esc(i.title)}</b> is ${i.state}, labelled ${i.labels.map((l) => `<code>${esc(l.name)}</code>`).join(', ') || 'with no labels'}, with ${i.comments} comment${i.comments === 1 ? '' : 's'}.</p><p>This is a read-only excerpt attached from GitDesk; replying, labelling and closing happen on GitHub. I can't edit the issue.</p>`;
  }
  // ---------- agent dock ----------
  function sampleReply(run) {
    const failed = allSteps(run).find(({ step }) => step.conclusion === 'failure' || step.conclusion === 'timed_out');
    const stepName = failed ? failed.step.name : (run.log ? run.log.stepName : 'the last step');
    let err = '';
    if (run.log && run.log.lines) {
      const lines = run.log.lines;
      const errs = lines.filter((line) => logLineClass(line) === 'err');
      const warnings = lines.filter((line) => logLineClass(line) === 'warn');
      const isWrapUp = (line) => /Process completed with exit code/i.test(line);
      const pick = errs.find((line) => /error/i.test(line) && !isWrapUp(line))
        || errs.find((line) => !isWrapUp(line))
        || warnings[0]
        || errs[errs.length - 1];
      if (pick) err = pick.replace(/^##\[error\]/, '').replace(/^FAIL\s+/, 'Test run failed: ').trim();
    }
    const evidence = err ? ` The excerpt ends with <code>${esc(err)}</code>.` : '';
    const isGate = /verification gate/i.test(err);
    const next = isGate
      ? `<p>That points at the spec's verification gate, not at the runner or the install steps before it. Open the log around the gate, compare the spec's <code>## Verification</code> commands with what actually ran, then use <b>Re-run failed jobs</b> once the spec is fixed.</p>`
      : `<p>Earlier steps in the same job passed, so the failure is inside this step rather than in the setup. Start from that line, compare it with what the step was asked to do, then use <b>Re-run failed jobs</b> when it is fixed.</p>`;
    return `<p>The run stopped in <b>${esc(stepName)}</b>.${evidence}</p>${next}<p>I only have the attached excerpt — I can't run, re-run or cancel workflows.</p>`;
  }

  function renderDock() {
    if (!state.dockOpen) return `<aside class="right-dock" id="dock" aria-label="Agent" hidden></aside>`;
    const agent = state.agent;
    const run = agent.attached && (agent.kind || 'run') === 'run' ? findRun(agent.runId) : null;
    const pr = agent.attached && agent.kind === 'pull' ? DATA.pulls.find((p) => p.number === agent.number) : null;
    const issue = agent.attached && agent.kind === 'issue' ? DATA.issues.find((i) => i.number === agent.number) : null;
    const attached = !!(run || pr || issue);
    let title = 'Ask about this repository';
    if (run) title = 'Explain a failed run';
    if (pr) title = 'Explain pull request #' + pr.number;
    if (issue) title = 'Explain issue #' + issue.number;
    const reply = run ? sampleReply(run) : pr ? prSampleReply(pr) : issue ? issueSampleReply(issue) : '';
    const body = attached
      ? `<div class="dock-msg"><div class="dock-who"><span class="dock-av">${icon('sparkle')}</span><b>Agent</b><span class="dock-tag sample">sample</span></div><div class="dock-text">${reply}</div></div>`
      : `<div class="dock-empty"><b>Ask about a pull request, an issue or a failed run</b>Open a pull request, an issue or a failed run in GitDesk and choose <b>Explain with Agent</b>: a bounded excerpt is attached as context for this chat. The Agent explains; it can't merge, comment, run, re-run or cancel anything.</div>`;
    let chipText = '';
    if (run) chipText = `GitHub run · ${esc(run.workflowName)} ${esc(run.number)}`;
    else if (pr) chipText = `GitHub pull request · #${pr.number}`;
    else if (issue) chipText = `GitHub issue · #${issue.number}`;
    const chip = attached
      ? `<div class="composer-chips"><span class="ctx-chip">${icon('target')}<span>${chipText}</span><button type="button" data-action="clear-context" aria-label="Remove attached context">${icon('x')}</button></span></div>`
      : '';
    const scope = attached ? title : 'gitdesk chat';
    return `<aside class="right-dock" id="dock" aria-label="Agent">
      <div class="dock-head"><span class="dock-title">${icon('sparkle')} Agent</span><button class="dock-close" type="button" data-action="toggle-dock" aria-label="Close Agent dock">${icon('x')}</button></div>
      <div class="dock-scope"><span class="scope-chip">${icon('play')} gitdesk chat</span><span class="skill-pill">${icon('book')} GitDesk skill · <b>gitdesk</b></span><span class="ver">v0.2.0</span></div>
      <div class="dock-body">${body}</div>
      <div class="composer"><div class="composer-box">${chip}<textarea rows="2" placeholder="${attached ? 'Ask about this…' : 'Attach a pull request, issue or failed run first…'}" aria-label="Message the Agent"${attached ? '' : ' disabled'}></textarea><div class="composer-foot"><span class="composer-hint">Sample reply · read-only. The Agent can't merge, comment or run workflows.</span><button class="send-btn" type="button" data-action="send-sample" title="Sample only" aria-label="Send (sample only)">${icon('arrowUp')}</button></div></div></div>
    </aside>`;
  }

  // ---------- modal ----------
  function inputFieldHtml(inp, value) {
    const id = 'dispatch-input-' + inp.name;
    let control;
    const v = value != null ? String(value) : '';
    if (inp.type === 'choice' && inp.options && inp.options.length) {
      control = `<select class="field-select" id="${id}" data-modal-input="${esc(inp.name)}">${inp.options.map((o) => `<option value="${esc(o)}"${v === String(o) ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    } else if (inp.type === 'boolean') {
      control = `<select class="field-select" id="${id}" data-modal-input="${esc(inp.name)}"><option value="true"${v === 'true' ? ' selected' : ''}>true</option><option value="false"${v === 'false' ? ' selected' : ''}>false</option></select>`;
    } else {
      control = `<input class="field-input" id="${id}" data-modal-input="${esc(inp.name)}" value="${esc(v)}" spellcheck="false" autocomplete="off">`;
    }
    return `<div class="field"><label class="field-label" for="${id}">${esc(inp.name)} <span class="opt">${inp.required ? 'required' : 'optional'}</span></label>${control}${inp.description ? `<div class="field-help">${esc(inp.description)}</div>` : ''}</div>`;
  }

  function dispatchModalHtml(m) {
    const wfs = dispatchable();
    const wf = wfs.find((w) => w.id === m.workflowId) || wfs[0];
    if (!wf) return '';
    const inputs = wf.dispatchInputs || [];
    const inputsHtml = inputs.length
      ? `<div class="inputs-stack">${inputs.map((inp) => inputFieldHtml(inp, m.inputs ? m.inputs[inp.name] : '')).join('')}</div>`
      : `<div class="field-help">${esc(wf.name)} takes no inputs.</div>`;
    return `<div class="modal-scrim" data-scrim="1">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="dispatch-title">
        <div class="modal-head">
          <div><h2 id="dispatch-title">Run workflow</h2><div class="modal-sub">Dispatches on GitHub with your gh account. The run appears at the top of the list.</div></div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="Close">${icon('x')}</button>
        </div>
        <div class="modal-body">
          <div class="field"><label class="field-label" for="dispatch-workflow">Workflow</label><select class="field-select" id="dispatch-workflow" data-modal-change="workflow">${wfs.map((w) => `<option value="${esc(w.id)}"${w.id === wf.id ? ' selected' : ''}>${esc(w.name)} · ${esc(w.file)}</option>`).join('')}</select></div>
          <div class="field"><label class="field-label" for="dispatch-ref">Branch or tag <span class="opt">ref on GitHub</span></label><input class="field-input" id="dispatch-ref" data-modal-input="ref" value="${esc(m.ref)}" spellcheck="false" autocomplete="off" placeholder="main" data-autofocus><div class="field-help">The workflow file is read from this ref on GitHub.</div></div>
          <div class="field"><div class="field-label">Inputs <span class="opt">workflow_dispatch</span></div>${inputsHtml}</div>
          <div class="cmd-preview"><div class="cmd-preview-head"><span>Command preview</span><span>run through the host allowlist · no shell</span></div><pre id="dispatch-preview">${esc(dispatchCommand(wf, m.ref, m.inputs || {}))}</pre></div>
          ${m.error ? `<div class="modal-error" role="alert">${icon('alert')}<span>${esc(m.error)}</span></div>` : ''}
          <div class="modal-note">${icon('shield')}<span>This runs <code>gh workflow run</code> with a fixed allowlist. Nothing is dispatched until you press <b>Run workflow</b>.</span></div>
        </div>
        <div class="modal-foot">
          <button class="btn ghost" type="button" data-action="close-modal"${m.submitting ? ' disabled' : ''}>Cancel</button>
          <button class="btn primary" type="button" data-action="submit-dispatch"${m.submitting ? ' disabled' : ''}>${m.submitting ? `${icon('refresh', 'spin')} Dispatching…` : `${icon('play')} Run workflow`}</button>
        </div>
      </div>
    </div>`;
  }

  function cancelModalHtml(m) {
    const run = findRun(m.runId);
    if (!run) return '';
    return `<div class="modal-scrim" data-scrim="1">
      <div class="modal small" role="alertdialog" aria-modal="true" aria-labelledby="cancel-title">
        <div class="modal-head">
          <div><h2 id="cancel-title">Cancel this run?</h2></div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="Close">${icon('x')}</button>
        </div>
        <div class="modal-body">
          <div class="confirm-row"><div class="confirm-icon danger">${icon('ban')}</div><p><b>${esc(run.workflowName)} ${esc(run.number)}</b> is still running. Cancelling stops it on GitHub; partial work is not undone.</p></div>
        </div>
        <div class="modal-foot">
          <button class="btn secondary" type="button" data-action="close-modal"${m.submitting ? ' disabled' : ''} data-autofocus>Keep running</button>
          <button class="btn danger" type="button" data-action="confirm-cancel"${m.submitting ? ' disabled' : ''}>${m.submitting ? `${icon('refresh', 'spin')} Cancelling…` : 'Cancel run'}</button>
        </div>
      </div>
    </div>`;
  }

  function renderModal() {
    const m = state.modal;
    if (!m) {
      if (modalEl.innerHTML) modalEl.innerHTML = '';
      return;
    }
    modalEl.innerHTML = m.type === 'dispatch' ? dispatchModalHtml(m) : cancelModalHtml(m);
    if (!modalEl.contains(document.activeElement)) {
      const first = modalEl.querySelector('[data-autofocus]');
      if (first) { first.focus(); if (first.select && first.tagName === 'INPUT') first.select(); }
    }
  }

  function updateDispatchPreview() {
    const m = state.modal;
    if (!m || m.type !== 'dispatch') return;
    const wf = dispatchable().find((w) => w.id === m.workflowId);
    const preview = modalEl.querySelector('#dispatch-preview');
    if (wf && preview) preview.textContent = dispatchCommand(wf, m.ref, m.inputs || {});
    const err = modalEl.querySelector('.modal-error');
    if (err) err.remove();
  }

  // ---------- study pill ----------
  function renderPill() {
    const opts = [['connected', 'Connected'], ['unauthenticated', 'Not signed in'], ['missing', 'gh missing'], ['no-remote', 'No remote']];
    pillEl.innerHTML = `<div class="study-pill" role="region" aria-label="Design study controls">
      <span class="sp-variant">${icon('play')} GitDesk · design study</span>
      <span class="sp-sep"></span>
      <span class="sp-text">${icon('terminal')} Simula gh</span>
      <select class="sp-select" data-pill-change="connection" aria-label="Simulate gh connection">${opts.map(([v, l]) => `<option value="${v}"${state.connection === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <span class="sp-sep"></span>
      <button class="sp-btn" type="button" data-action="pill-reset">${icon('refresh')} Reset</button>
      <a class="sp-link" href="index.html">${icon('book')} Note</a>
    </div>`;
  }

  // ---------- render ----------
  function render() {
    const prevLog = appEl.querySelector('.log-body');
    if (prevLog) state.logScroll = prevLog.scrollTop;
    const prevList = appEl.querySelector('.runs-list');
    if (prevList) state.listScroll = prevList.scrollTop;
    appEl.innerHTML = `${renderTopbar()}<div class="workspace${state.sidebarOpen ? '' : ' side-closed'}" id="workspace">${renderSide()}${renderStage()}${renderDock()}</div>${renderFootbar()}`;
    const newList = appEl.querySelector('.runs-list');
    if (newList && state.listScroll != null) newList.scrollTop = state.listScroll;
    const newLog = appEl.querySelector('.log-body');
    if (newLog) {
      if (state.logKey !== state.lastLogKey) { newLog.scrollTop = newLog.scrollHeight; state.lastLogKey = state.logKey; }
      else if (state.logScroll != null) newLog.scrollTop = state.logScroll;
    }
    renderModal();
    renderPill();
  }

  // ---------- actions ----------
  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('lantern-study-theme', next); } catch (e) { /* ignore */ }
  }

  function openDispatch(workflowId) {
    const modal = makeDispatchModal(workflowId);
    if (!modal) return;
    state.modal = modal;
    render();
  }

  function closeModal() {
    const m = state.modal;
    if (m && m.submitting) return;
    state.modal = null;
    render();
  }

  function selectRun(id) {
    if (!id) return;
    state.selectedRunId = id;
    state.stepSel = null;
    state.logScroll = null;
    state.showListOnNarrow = false;
    render();
  }

  function openRunFromSchedule(id) {
    state.view = 'runs';
    state.workflowFilter = 'all';
    state.statusFilter = 'all';
    state.selectedRunId = id;
    state.stepSel = null;
    state.logScroll = null;
    state.listScroll = null;
    state.showListOnNarrow = false;
    state.updatedAt = Date.now();
    render();
  }

  function explainWithAgent(run) {
    state.agent = { attached: true, kind: 'run', runId: run.id };
    state.dockOpen = true;
    render();
  }
  function explainPr(p) {
    state.agent = { attached: true, kind: 'pull', number: p.number };
    state.dockOpen = true;
    render();
  }
  function explainIssue(i) {
    state.agent = { attached: true, kind: 'issue', number: i.number };
    state.dockOpen = true;
    render();
  }

  function submitDispatch() {
    const m = state.modal;
    if (!m || m.type !== 'dispatch' || m.submitting) return;
    const wf = dispatchable().find((w) => w.id === m.workflowId);
    if (!wf) return;
    const ref = String(m.ref || '').trim();
    const error = validateDispatch(wf, ref, m.inputs || {});
    if (error) { m.error = error; renderModal(); return; }
    m.ref = ref;
    m.error = null;
    m.submitting = true;
    renderModal();
    window.setTimeout(() => {
      if (state.modal !== m) return;
      const run = createDispatchedRun(wf, ref, m.inputs || {});
      state.modal = null;
      state.view = 'runs';
      state.workflowFilter = 'all';
      state.statusFilter = 'all';
      state.selectedRunId = run.id;
      state.stepSel = null;
      state.showListOnNarrow = false;
      state.listScroll = null;
      state.updatedAt = Date.now();
      toast(`${wf.name} dispatched on ${ref}`);
      render();
      progressRun(run.id);
    }, 700);
  }

  function confirmCancel() {
    const m = state.modal;
    if (!m || m.type !== 'cancel' || m.submitting) return;
    m.submitting = true;
    renderModal();
    window.setTimeout(() => {
      if (state.modal !== m) return;
      const run = findRun(m.runId);
      state.modal = null;
      if (!run) { render(); return; }
      if (run.startedAt && run.durationSec == null) run.durationSec = elapsedSec(run.startedAt);
      run.status = 'completed';
      run.conclusion = 'cancelled';
      (run.jobs || []).forEach((job) => {
        if (job.status !== 'completed') { job.status = 'completed'; job.conclusion = 'cancelled'; }
        (job.steps || []).forEach((step) => {
          if (step.status !== 'completed') { step.status = 'completed'; step.conclusion = 'cancelled'; step.durationSec = step.durationSec != null ? step.durationSec : 0; }
        });
      });
      state.updatedAt = Date.now();
      toast(`Run cancelled · ${run.workflowName} ${run.number}`, 'ban');
      render();
    }, 550);
  }

  function doRerun(runId) {
    const source = findRun(runId);
    if (!source) return;
    const failedOnly = source.conclusion === 'failure';
    const inFlight = state.runs.find((r) => r.rerunOf === source.id && (r.status === 'queued' || r.status === 'in_progress'));
    if (inFlight) {
      toast(`A re-run for ${source.workflowName} ${source.number} is already ${inFlight.status === 'queued' ? 'queued' : 'in progress'}`, 'info');
      return;
    }
    const num = nextRunNumber(source.workflowId);
    const run = {
      id: 'local-rerun-' + Date.now(), runNumber: num, number: '#' + num, workflowId: source.workflowId, workflowName: source.workflowName,
      title: source.title, event: source.event, branch: source.branch, sha: source.sha, status: 'queued', conclusion: null,
      createdAt: new Date().toISOString(), startedAt: null, durationSec: null, attempt: (source.attempt || 1) + 1, jobs: [], log: null,
      rerunOf: source.id, rerunMode: failedOnly ? 'failed' : 'all'
    };
    state.runs.unshift(run);
    state.view = 'runs';
    state.selectedRunId = run.id;
    state.stepSel = null;
    state.logScroll = null;
    state.listScroll = null;
    state.showListOnNarrow = false;
    state.updatedAt = Date.now();
    toast(failedOnly ? `Re-running failed jobs for ${source.workflowName} ${source.number}` : `Re-running all jobs for ${source.workflowName} ${source.number}`);
    render();
    progressRun(run.id);
  }

  function recheck() {
    if (state.rechecking) return;
    state.rechecking = true;
    render();
    window.setTimeout(() => {
      state.rechecking = false;
      state.connection = 'connected';
      state.updatedAt = Date.now();
      toast(`Connected as ${DATA.account} · gh`);
      render();
    }, 650);
  }

  function resetStudy() {
    state.view = 'runs';
    state.workflowFilter = 'all';
    state.statusFilter = 'all';
    state.connection = 'connected';
    state.sidebarOpen = true;
    state.dockOpen = false;
    state.agent = { attached: false, runId: null };
    state.modal = null;
    state.stepSel = null;
    state.collapsedJobs = {};
    state.runs = clone(DATA.runs).sort(byNewest);
    state.nextNumber = {};
    state.runs.forEach((r) => { state.nextNumber[r.workflowId] = Math.max(state.nextNumber[r.workflowId] || 0, r.runNumber || 0); });
    const failed = state.runs.find((r) => r.conclusion === 'failure');
    state.selectedRunId = failed ? failed.id : (state.runs[0] ? state.runs[0].id : null);
    state.logKey = null;
    state.lastLogKey = null;
    state.logScroll = null;
    state.listScroll = null;
    state.showListOnNarrow = false;
    state.updatedAt = Date.now();
    toast('Study reset', 'refresh');
    render();
  }

  function handleAction(action, el) {
    switch (action) {
      case 'toggle-sidebar': state.sidebarOpen = !state.sidebarOpen; render(); break;
      case 'toggle-dock': state.dockOpen = !state.dockOpen; render(); break;
      case 'theme': toggleTheme(); break;
      case 'filter-workflow': state.view = 'runs'; state.workflowFilter = el.dataset.workflow || 'all'; state.showListOnNarrow = false; state.listScroll = null; render(); break;
      case 'view-runs': state.view = 'runs'; state.workflowFilter = 'all'; state.showListOnNarrow = false; state.listScroll = null; render(); break;
      case 'view-schedules': state.view = 'schedules'; render(); break;
      case 'view-overview': state.view = 'overview'; state.showListOnNarrow = false; state.updatedAt = Date.now(); render(); break;
      case 'view-pulls': state.view = 'pulls'; state.showListOnNarrow = false; state.updatedAt = Date.now(); render(); break;
      case 'view-issues': state.view = 'issues'; state.showListOnNarrow = false; state.updatedAt = Date.now(); render(); break;
      case 'view-branches': state.view = 'branches'; state.updatedAt = Date.now(); render(); break;
      case 'set-pr-filter': state.prFilter = el.dataset.filter || 'open'; state.showListOnNarrow = false; state.updatedAt = Date.now(); render(); break;
      case 'select-pr': state.view = 'pulls'; state.showListOnNarrow = false; state.updatedAt = Date.now(); if (el.dataset.pr) state.selectedPrNumber = Number(el.dataset.pr); render(); break;
      case 'set-issue-filter': state.issueFilter = el.dataset.filter || 'open'; state.showListOnNarrow = false; state.updatedAt = Date.now(); render(); break;
      case 'select-issue': state.view = 'issues'; state.showListOnNarrow = false; state.updatedAt = Date.now(); if (el.dataset.issue) state.selectedIssueNumber = Number(el.dataset.issue); render(); break;
      case 'open-pr': { const p = DATA.pulls.find((x) => x.number === Number(el.dataset.pr)); if (p) toast(`Opens pull request #${p.number} on GitHub in your browser`, 'external'); break; }
      case 'open-issue': { const i = DATA.issues.find((x) => x.number === Number(el.dataset.issue)); if (i) toast(`Opens issue #${i.number} on GitHub in your browser`, 'external'); break; }
      case 'open-branch': toast(`Opens ${el.dataset.branch} on GitHub in your browser`, 'external'); break;
      case 'explain-pr': { const p = DATA.pulls.find((x) => x.number === Number(el.dataset.pr)); if (p) explainPr(p); break; }
      case 'explain-issue': { const i = DATA.issues.find((x) => x.number === Number(el.dataset.issue)); if (i) explainIssue(i); break; }
      case 'overview-run': state.view = 'runs'; state.workflowFilter = 'all'; state.statusFilter = 'all'; state.selectedRunId = el.dataset.run; state.showListOnNarrow = false; state.updatedAt = Date.now(); render(); break;
      case 'set-status': state.statusFilter = el.dataset.status || 'all'; state.showListOnNarrow = false; state.listScroll = null; render(); break;
      case 'refresh': refreshNow(); break;
      case 'open-dispatch': openDispatch(el.dataset.workflow || null); break;
      case 'select-run': selectRun(el.dataset.run); break;
      case 'show-list': state.showListOnNarrow = true; render(); break;
      case 'toggle-job': state.collapsedJobs[el.dataset.job] = !state.collapsedJobs[el.dataset.job]; render(); break;
      case 'select-step': state.stepSel = { runId: el.dataset.run, jobId: el.dataset.job, step: Number(el.dataset.step) }; state.logScroll = null; render(); break;
      case 'rerun': doRerun(el.dataset.run); break;
      case 'ask-cancel': state.modal = { type: 'cancel', runId: el.dataset.run, submitting: false }; render(); break;
      case 'open-run': { const r = findRun(el.dataset.run); if (r) toast(`Opens ${r.workflowName} ${r.number} on GitHub in your browser`, 'external'); break; }
      case 'explain-run': { const r = findRun(el.dataset.run); if (r) explainWithAgent(r); break; }
      case 'clear-context': state.agent = { attached: false, kind: null, runId: null, number: null }; render(); break;
      case 'send-sample': toast('Sample only — sending is off in the design study', 'info'); break;
      case 'recheck': recheck(); break;
      case 'copy-cmd': copyText(el.dataset.cmd || ''); break;
      case 'clear-filters': state.workflowFilter = 'all'; state.statusFilter = 'all'; render(); break;
      case 'view-run': openRunFromSchedule(el.dataset.run); break;
      case 'close-modal': closeModal(); break;
      case 'submit-dispatch': submitDispatch(); break;
      case 'confirm-cancel': confirmCancel(); break;
      case 'pill-reset': resetStudy(); break;
      default: break;
    }
  }

  appEl.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || !appEl.contains(el)) return;
    handleAction(el.dataset.action, el);
  });
  appEl.addEventListener('change', (e) => {
    if (e.target.matches('[data-change="workflow-filter"]')) {
      state.workflowFilter = e.target.value;
      state.showListOnNarrow = false;
      state.listScroll = null;
      render();
    }
  });

  modalEl.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (el) { handleAction(el.dataset.action, el); return; }
    if (e.target.matches('[data-scrim="1"]')) closeModal();
  });
  modalEl.addEventListener('input', (e) => {
    const m = state.modal;
    if (!m || m.type !== 'dispatch') return;
    const target = e.target;
    const field = target.dataset.modalInput;
    if (!field) return;
    if (field === 'ref') m.ref = target.value;
    else { m.inputs = m.inputs || {}; m.inputs[field] = target.value; }
    updateDispatchPreview();
  });
  modalEl.addEventListener('change', (e) => {
    const m = state.modal;
    if (!m || m.type !== 'dispatch') return;
    const target = e.target;
    if (target.dataset.modalChange === 'workflow') {
      m.workflowId = target.value;
      const wf = dispatchable().find((w) => w.id === m.workflowId);
      m.inputs = defaultInputs(wf);
      m.error = null;
      renderModal();
      return;
    }
    const field = target.dataset.modalInput;
    if (field) {
      if (field === 'ref') m.ref = target.value;
      else { m.inputs = m.inputs || {}; m.inputs[field] = target.value; }
      updateDispatchPreview();
    }
  });

  pillEl.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (el) handleAction(el.dataset.action, el);
  });
  pillEl.addEventListener('change', (e) => {
    if (e.target.matches('[data-pill-change="connection"]')) {
      state.connection = e.target.value;
      state.modal = null;
      state.updatedAt = Date.now();
      render();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.modal) {
      const m = state.modal;
      if (m.submitting) return;
      closeModal();
      return;
    }
    if (e.key === 'Tab' && state.modal) {
      const nodes = Array.prototype.slice.call(modalEl.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')).filter((el) => el.offsetParent !== null);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // live labels: relative times, elapsed counters, "updated" and next-run countdowns
  window.setInterval(() => {
    if (document.hidden) return;
    document.querySelectorAll('[data-live="updated"]').forEach((el) => { el.textContent = `Updated ${updatedLabel()}`; });
    document.querySelectorAll('[data-live="elapsed"]').forEach((el) => { const since = el.getAttribute('data-since'); if (since) el.textContent = fmtDur(elapsedSec(since)); });
    document.querySelectorAll('[data-live="ago"]').forEach((el) => { const at = el.getAttribute('data-at'); if (at) el.textContent = timeAgo(at); });
    document.querySelectorAll('[data-live="until"]').forEach((el) => { const at = el.getAttribute('data-at'); if (at) el.textContent = until(new Date(at)); });
  }, 1000);

  render();
})();