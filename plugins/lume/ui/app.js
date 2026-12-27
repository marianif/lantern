/* Lume plugin surface runtime. Vanilla browser JS; talks to Lantern only through the postMessage bridge. */
(function () {
  'use strict';

  const S = window.LumeSchema;
  if (!S) return;
  const CONTENT = window.LUME_CONTENT || { tracks: [], calibration: null };
  const hostWindow = window.parent && window.parent !== window ? window.parent : window;
  const STORE_KEY = 'lume';
  const REQUEST_TIMEOUT_MS = 15000;
  const idPrefix = Math.floor(Math.random() * 0x3ffffff) * 0x4000000 + Math.floor(Math.random() * 0x3ffffff);
  let nextRequestId = 1;
  const pending = new Map();
  const view = document.getElementById('view');
  const modalRoot = document.getElementById('modal-root');
  const toastEl = document.getElementById('toast');

  const ROLES = ['Student', 'Full-stack developer', 'Backend developer', 'Frontend developer', 'Platform / Infra', 'Data engineer', 'QA engineer'];
  const STACKS = ['TypeScript', 'JavaScript', 'Python', 'Go', 'SQL', 'React', 'Node', 'Postgres', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD', 'AWS / GCP / Azure'];
  const DOMAINS = ['Vendor calls', 'Cloud infrastructure', 'CI/CD', 'Databases', 'Security reviews', 'Kubernetes', 'Networking'];
  const VOICES = {
    mentor: 'Mentor (warm, encouraging)',
    peer: 'Peer (direct, between colleagues)',
    challenger: 'Challenger (Socratic, pushes you)'
  };
  const LANGUAGES = { en: 'English', it: 'Italiano', de: 'Deutsch' };
  const DOMAIN_LABELS = { language: 'Language', devops: 'DevOps', data: 'Data', security: 'Security', testing: 'Testing', architecture: 'Architecture', networking: 'Networking', other: 'Other' };
  const DOMAIN_TITLES = { devops: 'DevOps', language: 'Language', data: 'Data', security: 'Security', testing: 'Testing', architecture: 'Architecture', networking: 'Network', other: 'Topic' };

  /* ---------- host bridge ---------- */
  window.addEventListener('message', (event) => {
    if (event.source !== hostWindow) return;
    const data = event.data;
    if (!data || data.source !== 'lantern-host') return;
    if (data.type === 'init') {
      applyTheme(data.theme);
      return;
    }
    if (data.type === 'event') {
      if (data.name === 'theme') applyTheme(data.theme);
      else if (data.name === 'panel.select' && typeof data.id === 'string') {
        const action = panelActions[data.id];
        if (typeof action === 'function') action();
      }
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
        resolve({ ok: false, error: 'The host did not respond.' });
      }, REQUEST_TIMEOUT_MS);
      pending.set(id, (data) => { clearTimeout(timer); resolve(data); });
      try {
        hostWindow.postMessage({ source: 'lantern-plugin', type: 'request', id, method, params: params || {} }, '*');
      } catch (error) {
        pending.delete(id);
        clearTimeout(timer);
        resolve({ ok: false, error: 'The host did not respond.' });
      }
    });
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
    panelLeft: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    chevronRight: '<path d="M9 6l6 6-6 6"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
    sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 13.4a5.5 5.5 0 0 1 3 6.1"/>',
    shield: '<path d="M12 3.5l7 3v5c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9v-5z"/>',
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    play: '<path d="M8 5.5v13l11-6.5z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    layers: '<path d="M12 3.5l8.5 4.5L12 12.5 3.5 8z"/><path d="M4.5 12.5L12 16.5l7.5-4M4.5 16.5L12 20.5l7.5-4"/>',
    file: '<path d="M7 3.5h6l4 4V19A1.5 1.5 0 0 1 15.5 20.5h-8.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13 3.5V8h4"/>',
    terminal: '<path d="M4.5 7l4.5 4.5L4.5 16M12 17h7"/>',
    copy: '<rect x="9" y="9" width="10.5" height="10.5" rx="2"/><path d="M6 15H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 4h8a1.5 1.5 0 0 1 1.5 1.5V6"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/>',
    lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    review: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4"/>',
    lightbulb: '<path d="M9 18h6M10 21h4M8.5 14.5a6 6 0 1 1 7 0c-.7.6-1 1.2-1 2.5h-5c0-1.3-.3-1.9-1-2.5z"/>',
    alert: '<path d="M12 4l9 15.5H3zM12 10v4M12 17.2v.1"/>',
    eye: '<path d="M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>',
    edit: '<path d="M4 20h4l10.5-10.5a2 2 0 0 0-2.8-2.8L5 17.2zM14.5 8l2.8 2.8"/>',
    list: '<path d="M8.5 7h11M8.5 12h11M8.5 17h11M4.5 7h.1M4.5 12h.1M4.5 17h.1"/>',
    code: '<path d="M8.5 8L4 12l4.5 4M15.5 8L20 12l-4.5 4M13.5 5l-3 14"/>',
    message: '<path d="M4.5 5h15A1.5 1.5 0 0 1 21 6.5v9a1.5 1.5 0 0 1-1.5 1.5H12l-4.5 3.5V17H4.5A1.5 1.5 0 0 1 3 15.5v-9A1.5 1.5 0 0 1 4.5 5z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    grip: '<circle cx="9" cy="7" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="7" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="17" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="17" r="1.2" fill="currentColor" stroke="none"/>'
  };
  function icon(name, cls) {
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  function hl(code, lang) {
    const rules = {
      dockerfile: [/(#[^\n]*)|("(?:[^"\\]|\\.)*"|'[^']*')|(\b(?:FROM|AS|WORKDIR|COPY|ADD|RUN|CMD|ENTRYPOINT|EXPOSE|USER|ENV|ARG|VOLUME|LABEL|HEALTHCHECK|SHELL)\b)|(--[a-z][a-z-]*(?:=\S+)?)/g, 'flag'],
      rust: [/(\/\/[^\n]*)|("(?:[^"\\]|\\.)*")|(\b(?:fn|let|mut|struct|enum|impl|trait|pub|use|mod|match|if|else|for|while|loop|return|self|Self|String|Option|Result|Some|None|Ok|Err|Copy|clone|println)\b)|(\b\d+\b)/g, 'num'],
      yaml: [/(#[^\n]*)|("(?:[^"\\]|\\.)*"|'[^']*')|(^[ \t]*[A-Za-z0-9_.-]+(?=:))|(\b(?:true|false|null)\b)/gm, 'num']
    };
    const rule = rules[lang];
    if (!rule) return S.escapeHtml(code);
    const re = rule[0];
    let out = '';
    let last = 0;
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(code))) {
      out += S.escapeHtml(code.slice(last, m.index));
      let cls = '';
      if (m[1]) cls = 'tok-com';
      else if (m[2]) cls = 'tok-str';
      else if (m[3]) cls = 'tok-kw';
      else if (m[4]) cls = rule[1] === 'flag' ? 'tok-flag' : 'tok-num';
      out += '<span class="' + cls + '">' + S.escapeHtml(m[0]) + '</span>';
      last = m.index + m[0].length;
    }
    out += S.escapeHtml(code.slice(last));
    return out;
  }

  function codeCard(file, lang, code) {
    return '<div class="code-card"><div class="code-head"><span class="code-dots"><i></i><i></i><i></i></span><span class="code-file">' + icon('file') + ' ' + S.escapeHtml(file || 'snippet') + '</span><span class="code-lang">' + S.escapeHtml(lang || 'text') + '</span></div><pre class="code-body"><code>' + hl(code, lang) + '</code></pre></div>';
  }
  function feedbackHtml(kind, title, textHtml, actionHtml) {
    const cls = kind === 'ok' ? 'ok' : kind === 'bad' ? 'bad' : 'info';
    const ico = kind === 'ok' ? icon('check') : kind === 'bad' ? icon('x') : icon('target');
    return '<div class="feedback ' + cls + '"><span class="fb-icon">' + ico + '</span><div class="fb-body"><div class="fb-title">' + title + '</div><div class="fb-text">' + textHtml + '</div>' + (actionHtml ? '<div class="fb-action">' + actionHtml + '</div>' : '') + '</div></div>';
  }
  function layersVisual() {
    const before = [['FROM node:22-alpine', 'cached'], ['WORKDIR /app', 'cached'], ['COPY package.json package-lock.json ./', 'cached'], ['RUN npm ci', 'cached']];
    const after = [['COPY . .', 'rebuilt'], ['RUN npm run build', 'rebuilt'], ['CMD ["node", "dist/server.js"]', 'metadata']];
    return '<div class="layers-vis"><div class="layers-title">' + icon('layers') + ' What the cache sees, top to bottom</div>' +
      before.map(function (r) { return '<div class="layer cached"><span class="lico">' + icon('check') + '</span><span class="lcode">' + S.escapeHtml(r[0]) + '</span><span class="lix">' + r[1] + '</span></div>'; }).join('') +
      '<div class="layer-marker">' + icon('alert') + ' editing src/server.js breaks the cache here</div>' +
      after.map(function (r) { return '<div class="layer' + (r[1] === 'rebuilt' ? ' break' : '') + '"><span class="lico">' + (r[1] === 'rebuilt' ? icon('review') : '') + '</span><span class="lcode">' + S.escapeHtml(r[0]) + '</span><span class="lix">' + r[1] + '</span></div>'; }).join('') +
      '</div>';
  }
  function serviceAccountVisual() {
    return '<div class="sa-vis"><div class="sa-vis-title">' + icon('users') + ' Two kinds of identity, one question</div>' +
      '<div class="sa-vis-row"><span class="sa-vis-tag human">Human</span><span class="sa-vis-line">logs in with password + MFA</span><span class="sa-vis-side">a person</span></div>' +
      '<div class="sa-vis-row"><span class="sa-vis-tag workload">Workload</span><span class="sa-vis-line">runs as a service account</span><span class="sa-vis-side">a pod, a pipeline, a job</span></div>' +
      '<div class="sa-vis-foot">' + icon('alert') + ' When a call fails with 401 or 403, ask: <b>which identity is calling, and who rotates it?</b></div></div>';
  }

  /* ---------- persisted state + UI state ---------- */
  function freshCal() {
    const words = {};
    (calibration ? calibration.words : []).forEach(function (w) { words[w.id] = 0; });
    return { done: false, role: '', stack: [], domains: [], goal: '', words: words, probeChoice: null, probeChecked: false };
  }
  function freshPersisted() {
    return {
      settings: { contentLocale: 'en', voice: 'mentor' },
      results: {}, stepByLesson: {}, lessonDone: {}, prepared: {}, reviewItems: {},
      cal: freshCal()
    };
  }
  let calibration = CONTENT.calibration || null;
  let curatedTracks = (CONTENT.tracks || []).slice();
  let customTracks = [];
  let tracks = curatedTracks.slice();
  let state = freshPersisted();
  let ui = {
    booted: false,
    screen: 'library',
    pathId: null,
    lessonId: null,
    stepIndex: 0,
    calStep: 0,
    calChoice: null,
    choices: {}, fills: {}, orders: {}, build: {}, explain: {}, guided: {}, pushback: {}, reviewRevealed: {},
    generateOpen: false,
    generateDraft: { topic: '', level: 'practitioner', length: '5 lessons · 2–3 hours' },
    customErrors: [],
    customSig: '',
    pending: null,
    pendingTimer: null,
    panelSig: '',
    title: ''
  };
  let panelActions = {};

  function hydrate(saved) {
    if (!saved || typeof saved !== 'object') return;
    const base = freshPersisted();
    if (saved.settings && typeof saved.settings === 'object') {
      if (typeof saved.settings.contentLocale === 'string') base.settings.contentLocale = saved.settings.contentLocale;
      if (typeof saved.settings.voice === 'string' && VOICES[saved.settings.voice]) base.settings.voice = saved.settings.voice;
    }
    if (saved.results && typeof saved.results === 'object') base.results = saved.results;
    if (saved.stepByLesson && typeof saved.stepByLesson === 'object') base.stepByLesson = saved.stepByLesson;
    if (saved.lessonDone && typeof saved.lessonDone === 'object') base.lessonDone = saved.lessonDone;
    if (saved.prepared && typeof saved.prepared === 'object') base.prepared = saved.prepared;
    if (saved.reviewItems && typeof saved.reviewItems === 'object') base.reviewItems = saved.reviewItems;
    if (saved.cal && typeof saved.cal === 'object') {
      const cal = freshCal();
      if (typeof saved.cal.done === 'boolean') cal.done = saved.cal.done;
      if (typeof saved.cal.role === 'string') cal.role = saved.cal.role;
      if (Array.isArray(saved.cal.stack)) cal.stack = saved.cal.stack.filter(function (x) { return typeof x === 'string'; });
      if (Array.isArray(saved.cal.domains)) cal.domains = saved.cal.domains.filter(function (x) { return typeof x === 'string'; });
      if (typeof saved.cal.goal === 'string') cal.goal = saved.cal.goal;
      if (saved.cal.words && typeof saved.cal.words === 'object') {
        Object.keys(cal.words).forEach(function (id) {
          if (Number.isInteger(saved.cal.words[id])) cal.words[id] = Math.max(0, Math.min(4, saved.cal.words[id]));
        });
      }
      if (saved.cal.probeChoice === 'correct' || saved.cal.probeChoice === 'misconception') cal.probeChoice = saved.cal.probeChoice;
      if (typeof saved.cal.probeChecked === 'boolean') cal.probeChecked = saved.cal.probeChecked;
      base.cal = cal;
    }
    state = base;
  }
  let saveChain = Promise.resolve();
  function persist() {
    const snapshot = JSON.parse(JSON.stringify(state));
    saveChain = saveChain.then(function () { return request('storage.set', { key: STORE_KEY, value: snapshot }); }).catch(function () {});
    return saveChain;
  }

  /* ---------- toast ---------- */
  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3200);
  }

  /* ---------- small helpers ---------- */
  function esc(s) { return S.escapeHtml(s); }
  function inlineMd(s) { return S.inlineMd(s); }
  function rich(s) { return S.rich(s); }
  function plainMd(s) { return S.plainMd(s); }
  function slug(text) { return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48); }
  function fmtMinutes(min) { if (min >= 60) { const h = Math.floor(min / 60); const m = min % 60; return h + 'h' + (m ? ' ' + String(m).padStart(2, '0') + 'm' : ''); } return min + 'm'; }
  function levelName(level) { return (S.LEVELS[level] || S.LEVELS[0]).short; }
  function languageLabel(code) { return LANGUAGES[code] || 'English'; }
  function voiceLabel(key) { return VOICES[key] || VOICES.mentor; }
  function getTrack(trackId) { return tracks.filter(function (t) { return t.id === trackId; })[0] || null; }
  function getBridgeLesson() { return calibration && calibration.bridgeLesson ? calibration.bridgeLesson : null; }
  function isBridgeActive() { return ui.lessonId === 'service-account' && getBridgeLesson(); }
  function getCurrentLesson() {
    if (!ui.pathId) return null;
    if (ui.lessonId === 'service-account') return getBridgeLesson();
    const track = getTrack(ui.pathId);
    if (!track) return null;
    return track.lessons.filter(function (l) { return l.id === ui.lessonId; })[0] || null;
  }
  function lessonKey(trackId, lessonId) { return trackId + '::' + lessonId; }
  function labKey(trackId, lessonId, labId) { return trackId + '::' + lessonId + '::' + labId; }
  function isLessonDone(trackId, lessonId) { return !!state.lessonDone[lessonKey(trackId, lessonId)]; }
  function doneCount(track) { return track.lessons.filter(function (l) { return isLessonDone(track.id, l.id); }).length; }
  function firstIncompleteLesson(track) {
    return track.lessons.filter(function (l) { return !isLessonDone(track.id, l.id); })[0] || track.lessons[0];
  }
  function stepsFor(lesson) {
    const steps = [{ type: 'intro', id: 'why', label: 'Why', title: 'Why this matters' }];
    (lesson.blocks || []).forEach(function (b) { steps.push(b); });
    const done = lesson.done || {};
    steps.push({ type: 'done', id: 'done', label: 'Done', title: done.title || lesson.title || 'Done', body: done.body || '', takeaways: done.takeaways || [] });
    return steps;
  }
  function stepLabel(step) {
    if (step.type === 'intro') return { chip: 'Why', icon: 'target' };
    if (step.type === 'theory') return { chip: step.label || 'Mental model', icon: 'book' };
    if (step.type === 'done') return { chip: 'Done', icon: 'check' };
    const map = {
      scenario: { chip: step.label || 'Scenario', icon: 'message' },
      predict: { chip: step.label || 'Predict', icon: 'eye' },
      diagnose: { chip: step.label || 'Diagnose', icon: 'eye' },
      order: { chip: step.label || 'Order', icon: 'list' },
      fill: { chip: step.label || 'Fill in', icon: 'edit' },
      build: { chip: step.label || 'Write', icon: 'code' },
      explain: { chip: step.label || 'Explain', icon: 'message' },
      guided: { chip: step.label || 'Try locally', icon: 'terminal' },
      pushback: { chip: step.label || 'At the table', icon: 'users' }
    };
    return map[step.kind] || { chip: 'Practice', icon: 'play' };
  }
  function labHeading(step) {
    if (step.title) return step.title;
    const map = { scenario: 'Make the call', predict: 'Predict the outcome', diagnose: 'Diagnose it', order: 'Put it in order', fill: 'Fill in the blanks', build: 'Write it', explain: 'Explain it in your own words', guided: 'Try it on your machine', pushback: 'At the table' };
    return map[step.kind] || 'Practice';
  }
  function profileForCal() {
    if (!calibration) return { words: [], solid: [], gaps: [], checkFirst: [], bridge: null };
    return S.computeProfile(state.cal, calibration);
  }
  function calCounts() {
    const p = profileForCal();
    return { solid: p.solid.length, gaps: p.gaps.length, flag: p.checkFirst.length };
  }
  function bridgeNeeded() { if (!state.cal.done) return null; return profileForCal().bridge; }
  function dueReviewItems() {
    const now = Date.now();
    return Object.keys(state.reviewItems).map(function (key) { return { key: key, item: state.reviewItems[key] }; }).filter(function (x) { return x.item && x.item.dueAt <= now && findCard(x.key); });
  }
  function dueCount() { return dueReviewItems().length; }
  function findCard(key) {
    const parts = String(key).split('::');
    const trackId = parts[0];
    const cardId = parts[1];
    const track = getTrack(trackId);
    if (track) {
      for (let li = 0; li < track.lessons.length; li += 1) {
        const cards = track.lessons[li].reviewCards || [];
        for (let ci = 0; ci < cards.length; ci += 1) if (cards[ci].id === cardId) return cards[ci];
      }
    }
    if (calibration && trackId === 'devops-for-developers' && calibration.bridgeLesson) {
      const cards = calibration.bridgeLesson.reviewCards || [];
      for (let ci = 0; ci < cards.length; ci += 1) if (cards[ci].id === cardId) return cards[ci];
    }
    return null;
  }
  function panelBackground() {}
  /* ---------- persistence, custom tracks, polling ---------- */
  async function loadPersisted() {
    const res = await request('storage.get', { key: STORE_KEY });
    if (res && res.ok && res.result && res.result.found && res.result.value && typeof res.result.value === 'object') {
      hydrate(res.result.value);
    }
  }

  function customFilesSig(files) {
    return (files || []).map(function (f) { return f.path + ':' + f.size + ':' + f.mtime; }).join('|');
  }

  async function loadCustomTracks() {
    const errors = [];
    const accepted = [];
    let sig = '';
    try {
      const res = await request('workspace.files', { subpath: 'tracks/custom' });
      if (res && res.ok && res.result && Array.isArray(res.result.files)) {
        const files = res.result.files.filter(function (f) { return /\.json$/i.test(f.path); });
        sig = customFilesSig(files);
        for (let i = 0; i < files.length; i += 1) {
          const file = files[i];
          const rd = await request('workspace.readText', { path: file.path });
          if (!rd || !rd.ok || !rd.result) { errors.push({ path: file.path, message: 'could not read this file' }); continue; }
          let raw;
          try { raw = JSON.parse(rd.result.text); } catch (e) { errors.push({ path: file.path, message: 'not valid JSON' }); continue; }
          const norm = S.normalizeTrack(raw, { source: 'generated' });
          if (!norm.ok) { errors.push({ path: file.path, message: norm.errors[0] || 'does not match the Lume path format' }); continue; }
          if (curatedTracks.some(function (t) { return t.id === norm.track.id; }) || accepted.some(function (t) { return t.id === norm.track.id; })) {
            errors.push({ path: file.path, message: 'duplicate path id "' + norm.track.id + '"' });
            continue;
          }
          accepted.push(norm.track);
        }
      }
    } catch (e) { /* no workspace yet */ }
    customTracks = accepted;
    tracks = curatedTracks.concat(customTracks);
    ui.customErrors = errors;
    ui.customSig = sig;
  }

  async function refreshCustomTracks(manual) {
    await loadCustomTracks();
    if (ui.screen === 'library') render({ keepScroll: !!manual });
    if (manual) showToast(ui.customErrors.length ? 'Library refreshed — ' + ui.customErrors.length + ' custom path needs a fix.' : 'Library refreshed.');
  }

  function stopGenerationPolling() {
    if (ui.pendingTimer) clearInterval(ui.pendingTimer);
    ui.pendingTimer = null;
    ui.pending = null;
  }

  function startGenerationPolling(baseline) {
    stopGenerationPolling();
    ui.pending = { baseline: baseline, startedAt: Date.now() };
    ui.pendingTimer = setInterval(async function () {
      if (!ui.pending) return;
      if (Date.now() - ui.pending.startedAt > 180000) {
        stopGenerationPolling();
        if (ui.screen === 'library') render({ keepScroll: true });
        return;
      }
      const before = ui.customSig;
      await loadCustomTracks();
      if (ui.customSig !== before || ui.customSig !== baseline || ui.customErrors.length) {
        const changed = ui.customSig !== baseline;
        if (!changed) return;
        stopGenerationPolling();
        if (ui.screen === 'library') render({ keepScroll: true });
        showToast(ui.customErrors.length ? 'A custom path needs a fix — see Library.' : 'New path added to your library.');
      }
    }, 2500);
  }

  /* ---------- panel, title, navigation ---------- */
  function cut(text, max) { const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim(); return s.length <= max ? s : s.slice(0, Math.max(0, max - 1)).trimEnd() + '…'; }

  function buildPanel() {
    panelActions = {};
    const sections = [];
    const sidebarTrack = getTrack(ui.pathId) || tracks[0];
    if (sidebarTrack) {
      const items = [];
      sidebarTrack.lessons.forEach(function (lesson, index) {
        const id = 'lesson-' + index;
        panelActions[id] = function () { openLesson(sidebarTrack.id, lesson.id); };
        items.push({
          id: id,
          label: cut(lesson.title, 48),
          count: lesson.minutes,
          active: ui.screen === 'lesson' && ui.pathId === sidebarTrack.id && ui.lessonId === lesson.id
        });
      });
      if (sidebarTrack.id === 'devops-for-developers' && calibration && bridgeNeeded()) {
        panelActions['bridge-card'] = function () { openBridge(0); };
        const insertAt = Math.min(4, items.length);
        items.splice(insertAt, 0, {
          id: 'bridge-card',
          label: 'Service accounts · bridge',
          count: calibration.bridgeLesson.minutes,
          active: ui.screen === 'lesson' && ui.lessonId === 'service-account'
        });
      }
      sections.push({ heading: cut(sidebarTrack.title, 32), items: items });
    }
    panelActions.library = goLibrary;
    panelActions.review = goReview;
    panelActions.profile = goProfile;
    sections.push({
      heading: 'Lume',
      items: [
        { id: 'library', label: 'Library', count: tracks.length, active: ui.screen === 'library' },
        { id: 'review', label: 'Review', count: dueCount(), active: ui.screen === 'review' },
        { id: 'profile', label: 'Profile', active: ui.screen === 'profile' || ui.screen === 'calibrate' }
      ]
    });
    return sections;
  }

  function updateChrome() {
    let title = 'Lume';
    if (ui.screen === 'path' && getTrack(ui.pathId)) title = 'Lume — ' + getTrack(ui.pathId).title;
    else if (ui.screen === 'lesson') { const lesson = getCurrentLesson(); if (lesson) title = 'Lume — ' + lesson.title; }
    else if (ui.screen === 'review') title = 'Lume — Review';
    else if (ui.screen === 'profile') title = 'Lume — Profile';
    else if (ui.screen === 'calibrate') title = 'Lume — Calibration';
    title = cut(title, 60);
    if (title !== ui.title) { ui.title = title; request('surface.setTitle', { title: title }); }
    const panel = buildPanel();
    const sig = JSON.stringify(panel);
    if (sig !== ui.panelSig) { ui.panelSig = sig; request('surface.setPanel', { sections: panel }); }
  }

  function markLessonDone(trackId, lesson) {
    const key = lessonKey(trackId, ui.lessonId);
    if (state.lessonDone[key]) return;
    const stamp = Date.now();
    state.lessonDone[key] = stamp;
    (lesson.reviewCards || []).forEach(function (card) {
      const ck = trackId + '::' + card.id;
      if (!state.reviewItems[ck]) state.reviewItems[ck] = S.scheduleReview(stamp);
    });
  }

  function goLibrary() { ui.screen = 'library'; render(); }
  function goReview() { ui.screen = 'review'; render(); }
  function preferBridgeTrack() {
    if (getTrack('devops-for-developers')) ui.pathId = 'devops-for-developers';
  }
  function goCalibrate() {
    if (!calibration) return;
    preferBridgeTrack();
    ui.screen = 'calibrate'; ui.calStep = 0; ui.calChoice = null;
    state.cal.probeChecked = false; state.cal.probeChoice = null;
    persist(); render();
  }
  function goProfile() {
    if (!state.cal.done) { goCalibrate(); return; }
    preferBridgeTrack();
    ui.screen = 'profile'; render();
  }
  function openPath(trackId) {
    const track = getTrack(trackId);
    if (!track) return;
    ui.pathId = track.id; ui.screen = 'path'; render();
  }
  function openLesson(trackId, lessonId, options) {
    const track = getTrack(trackId);
    const lesson = track ? track.lessons.filter(function (l) { return l.id === lessonId; })[0] : null;
    if (!track || !lesson) return;
    ui.pathId = track.id; ui.lessonId = lesson.id; ui.screen = 'lesson';
    const key = lessonKey(track.id, lesson.id);
    let index = Number.isInteger(state.stepByLesson[key]) ? state.stepByLesson[key] : 0;
    if (options && Number.isInteger(options.step)) index = options.step;
    const steps = stepsFor(lesson);
    ui.stepIndex = Math.min(Math.max(0, index), steps.length - 1);
    render();
  }
  function openBridge(stepIndex) {
    const bridge = getBridgeLesson();
    if (!bridge || !getTrack('devops-for-developers')) return;
    ui.pathId = 'devops-for-developers'; ui.lessonId = 'service-account'; ui.screen = 'lesson';
    const key = lessonKey('devops-for-developers', 'service-account');
    let index = typeof stepIndex === 'number' ? stepIndex : (Number.isInteger(state.stepByLesson[key]) ? state.stepByLesson[key] : 0);
    const steps = stepsFor(bridge);
    ui.stepIndex = Math.min(Math.max(0, index), steps.length - 1);
    render();
  }
  function continueTrack(trackId) {
    const track = getTrack(trackId);
    if (!track) return;
    const done = doneCount(track);
    if (done >= track.lessons.length) { openLesson(track.id, track.lessons[0].id, { step: 0 }); return; }
    const next = firstIncompleteLesson(track);
    openLesson(track.id, next.id);
  }
  function goStep(next) {
    const track = getTrack(ui.pathId);
    const lesson = getCurrentLesson();
    if (!track || !lesson) return;
    const steps = stepsFor(lesson);
    const index = Math.min(Math.max(0, next), steps.length - 1);
    ui.stepIndex = index;
    const k = lessonKey(track.id, ui.lessonId);
    state.stepByLesson[k] = index;
    if (index === steps.length - 1) markLessonDone(track.id, lesson);
    persist();
    render();
  }

  /* ---------- render shell ---------- */
  function render(options) {
    options = options || {};
    const prevScroll = options.keepScroll ? view.scrollTop : 0;
    const prevBench = options.keepPanes ? (view.querySelector('.la-bench') || {}).scrollTop || 0 : 0;
    const prevGuide = options.keepPanes ? (view.querySelector('.la-guide-scroll') || {}).scrollTop || 0 : 0;
    let html = '';
    if (ui.screen === 'library') html = renderLibrary();
    else if (ui.screen === 'path') html = renderPath();
    else if (ui.screen === 'lesson') html = renderLesson();
    else if (ui.screen === 'review') html = renderReview();
    else if (ui.screen === 'profile') html = renderProfile();
    else if (ui.screen === 'calibrate') html = renderCalibrate();
    else html = renderLibrary();
    view.innerHTML = html;
    renderModal();
    updateChrome();
    if (options.scrollBottom) view.scrollTop = view.scrollHeight;
    else if (options.keepScroll) view.scrollTop = prevScroll;
    else view.scrollTop = 0;
    if (options.keepPanes) {
      const bench = view.querySelector('.la-bench');
      if (bench) bench.scrollTop = prevBench;
      const guide = view.querySelector('.la-guide-scroll');
      if (guide) guide.scrollTop = prevGuide;
    }
  }
  function rerenderPanes() { render({ keepPanes: true, keepScroll: true }); }
  function rerenderKeep() { render({ keepScroll: true }); }
  /* ---------- Library ---------- */
  function settingsControls() {
    return `<div class="lib-settings">
      <label class="lang-select"><span class="lang-label">Content language</span><select data-field="language" aria-label="Content language">${Object.keys(LANGUAGES).map((code) => `<option value="${code}"${state.settings.contentLocale === code ? ' selected' : ''}>${LANGUAGES[code]}</option>`).join('')}</select></label>
      <label class="lang-select"><span class="lang-label">Tutor voice</span><select data-field="voice" aria-label="Tutor voice">${Object.keys(VOICES).map((key) => `<option value="${key}"${state.settings.voice === key ? ' selected' : ''}>${key.charAt(0).toUpperCase() + key.slice(1)}</option>`).join('')}</select></label>
    </div>`;
  }

  function calibrationCardHtml() {
    const counts = calCounts();
    if (!state.cal.done) {
      return `<section class="cal-entry-card" aria-label="Calibration"><div class="cal-entry-main"><div class="eyebrow"><span class="dot blue"></span> Calibration · 6 min · no score, no labels</div><h2>Calibrate your path</h2><p>Tell Lume what you work with and where you get stuck. It skips what you already know and fills what is missing.</p></div><div class="cal-entry-actions"><button class="btn primary" type="button" data-action="calibrate">${icon('sparkles')} Calibrate my path</button></div></section>`;
    }
    const chips = `<span class="insight-chip"><span class="dot green"></span> ${counts.solid} solid</span><span class="insight-chip"><span class="dot amber"></span> ${counts.gaps} conversation gap${counts.gaps === 1 ? '' : 's'}</span>${counts.flag ? `<span class="insight-chip"><span class="dot amber"></span> ${counts.flag} to check first</span>` : ''}`;
    return `<section class="cal-entry-card" aria-label="Calibration"><div class="cal-entry-main"><div class="eyebrow"><span class="dot blue"></span> Calibration · 6 min · no score, no labels</div><h2>Calibrate your path</h2><p>Your profile is a snapshot, not a grade. Re-calibrate whenever the work changes.</p><div class="cal-insight">${chips}</div></div><div class="cal-entry-actions"><button class="btn primary" type="button" data-action="go-profile">${icon('target')} Open profile</button><button class="btn secondary" type="button" data-action="recalibrate">${icon('review')} Re-calibrate</button></div></section>`;
  }

  function trackCardHtml(track) {
    const total = track.lessons.length;
    const done = doneCount(track);
    const started = done > 0;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const isCuratedDevops = track.id === 'devops-for-developers';
    const adjusted = state.cal.done && isCuratedDevops && !!bridgeNeeded();
    const sourceLabel = track.source === 'generated' ? 'Generated' : 'Curated';
    const stateTag = adjusted ? '<span class="dot blue"></span> Adjusted for you' : (started ? '<span class="dot blue"></span> In progress' : (track.source === 'generated' ? 'Generated path' : 'Not started'));
    const primary = started
      ? `<button class="btn primary" type="button" data-action="continue-track" data-track="${esc(track.id)}">${icon('play')} Continue lesson</button>`
      : `<button class="btn primary" type="button" data-action="open-path" data-track="${esc(track.id)}">Open path</button>`;
    const progressLabel = done > 0
      ? `<b>${done} of ${total} done</b>${adjusted ? ' · bridge card ready' : ''}`
      : 'Not started yet';
    return `<article class="lib-card">
      <div class="lib-card-top"><span class="eyebrow">${icon(track.source === 'generated' ? 'sparkles' : 'book')} ${DOMAIN_LABELS[track.domain] || 'Other'} · ${sourceLabel}</span><span class="path-state${started || adjusted ? ' active' : ''}">${stateTag}</span></div>
      <h2>${esc(track.title)}</h2><p>${esc(track.summary)}</p>
      <div class="lib-meta"><span>${total} lesson${total === 1 ? '' : 's'}</span><span class="sep">·</span><span>${fmtMinutes(track.minutes)}</span><span class="sep">·</span><span>${track.level === 'starter' ? 'Starter' : 'Practitioner'}</span></div>
      <div class="lib-progress"><div class="progress-track"><span style="width:${pct}%"></span></div><span class="progress-label">${progressLabel}</span></div>
      <div class="lib-card-foot">${primary}<button class="btn secondary" type="button" data-action="open-path" data-track="${esc(track.id)}">Path overview</button></div>
    </article>`;
  }

  function renderLibrary() {
    const cards = tracks.map(trackCardHtml).join('');
    const errors = ui.customErrors;
    const warn = errors.length
      ? `<div class="panel custom-warn"><div class="bench-title">${icon('alert')} A custom path needs a fix</div>${errors.map((e) => `<div class="quiet-note" style="font-size:11.5px;line-height:1.55"><code>${esc(e.path)}</code> — ${esc(e.message)}</div>`).join('')}<p class="quiet-note" style="margin-top:6px">Fix the file under <code>.lantern/lume/tracks/custom/</code> and press Refresh library.</p></div>`
      : '';
    const pending = ui.pending
      ? `<div class="panel custom-warn"><div class="bench-title">${icon('sparkles')} Waiting for the tutor</div><p class="quiet-note" style="font-size:11.5px;line-height:1.55">A brief for <b>track-author</b> is in your composer. Send it in the Lume chat; when the new path lands in <code>tracks/custom/</code> the library picks it up by itself.</p></div>`
      : '';
    return `<div class="lib">
      <header class="lib-head"><div><div class="eyebrow"><span class="dot blue"></span> Lume · Library</div><h1 class="lib-title">Learn something new</h1><p class="lib-lede">Two to three hour paths that earn their time: the why first, then real practice at the workbench. Pick one up and leave with a skill you can use on Monday.</p></div>${settingsControls()}</header>
      ${calibrationCardHtml()}
      ${warn}${pending}
      <div class="lib-grid">${cards}
        <article class="lib-card lib-generate">
          <div class="lib-card-top"><span class="eyebrow">${icon('sparkles')} On request</span></div>
          <h2>Generate a path</h2>
          <p>Give the tutor a topic, your level and a couple of hours. It writes a new path into this repository in the same format as the curated ones — then you can edit or replace it.</p>
          <ul class="gen-points"><li>Any topic: Terraform, SQL indexing, threat modelling…</li><li>5–7 lessons, 2–3 hours</li><li>Saved under <code>.lantern/lume/tracks/custom/</code></li></ul>
          <div class="lib-card-foot"><button class="btn secondary" type="button" data-action="open-generate">${icon('sparkles')} Describe a path…</button></div>
        </article>
      </div>
      <p class="lib-note">${icon('lock')} Progress lives in this repository. Nothing leaves your machine. <button class="link-btn" type="button" data-action="refresh-library">Refresh library</button></p>
    </div>`;
  }

  /* ---------- Path ---------- */
  function lessonStatus(track, lesson) {
    if (isLessonDone(track.id, lesson.id)) return 'done';
    const next = firstIncompleteLesson(track);
    return next && next.id === lesson.id ? 'current' : 'todo';
  }

  function renderPath() {
    const track = getTrack(ui.pathId);
    if (!track) { ui.screen = 'library'; return renderLibrary(); }
    const done = doneCount(track);
    const total = track.lessons.length;
    const allDone = done >= total;
    const next = firstIncompleteLesson(track);
    const bridge = track.id === 'devops-for-developers' && calibration && bridgeNeeded() ? calibration.bridgeLesson : null;
    const primaryLabel = allDone ? 'Review path' : (done > 0 ? 'Continue lesson' : 'Start lesson 1');
    const primaryLg = `<button class="btn primary lg" type="button" data-action="continue-track" data-track="${esc(track.id)}">${icon('play')} ${primaryLabel}</button>`;
    const rows = track.lessons.map((lesson) => {
      const status = lessonStatus(track, lesson);
      const sub = `${lesson.minutes} min${status === 'done' ? ' · Done' : status === 'current' ? ' · In progress' : ''}`;
      const stateIcon = status === 'done' ? icon('check') : status === 'current' ? icon('play') : '';
      return `<li class="syl-row ${status}"><button class="syl-btn" type="button" data-action="open-lesson" data-track="${esc(track.id)}" data-lesson="${esc(lesson.id)}"><span class="syl-n">${String(track.lessons.indexOf(lesson) + 1).padStart(2, '0')}</span><span class="syl-main"><span class="syl-title">${esc(lesson.title)}</span><span class="syl-sub">${sub}</span></span><span class="syl-state">${stateIcon}</span></button></li>`;
    }).join('');
    const dots = track.lessons.map((lesson) => { const st = lessonStatus(track, lesson); return `<span class="${st === 'done' ? 'done' : st === 'current' ? 'current' : ''}"></span>`; }).join('');
    const bridgeBanner = bridge ? `<div class="path-adjust-banner">${icon('sparkles')}<span><b>Adjusted for you.</b> The ${bridge.minutes}-minute ${esc(bridge.title)} card sits before the later lessons.</span><button class="link-btn accent" type="button" data-action="open-bridge">Open bridge card</button><button class="link-btn accent" type="button" data-action="go-profile">View profile</button></div>` : '';
    return `<div class="path-page">
      <button class="back-link" type="button" data-action="go-library">${icon('arrowLeft')} Library</button>
      <div class="path-hero"><div>
        <div class="eyebrow"><span class="dot blue"></span> ${track.source === 'generated' ? 'Generated path' : 'Curated path'} · ${DOMAIN_LABELS[track.domain] || 'Other'}</div>
        <h1>${esc(track.title)}</h1><p class="path-lede">${esc(track.summary)}</p>
        <div class="path-meta"><span>${icon('book')} ${total} lesson${total === 1 ? '' : 's'}</span><span>${icon('clock')} ${fmtMinutes(track.minutes)}</span><span>${icon('layers')} ${track.level === 'starter' ? 'Starter' : 'Practitioner'}</span><span>${icon('target')} ${esc(track.outcomes[0] ? 'Outcomes first' : 'Practice first')}</span></div>
      </div>${primaryLg}</div>
      ${bridgeBanner}
      <div class="path-grid">
        <div class="path-main">
          <section class="panel"><div class="panel-title">${icon('target')} Why this path</div><div class="why-text">${rich(track.why.summary)}</div></section>
          <section class="panel"><div class="panel-title">${icon('shield')} When you don’t need it</div><ul class="whennot-list">${track.why.whenNot.map((t) => `<li>${icon('x')}<span>${esc(t)}</span></li>`).join('')}</ul></section>
          <section class="panel"><div class="syllabus-head"><div class="panel-title" style="margin-bottom:0">${icon('list')} Syllabus</div><span class="panel-note">${done} of ${total} done</span></div><ol class="syllabus">${rows}</ol></section>
        </div>
        <aside class="path-side">
          <section class="panel"><div class="panel-title">${icon('check')} What you’ll be able to do</div><ul class="tick-list outcomes">${track.outcomes.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul></section>
          <section class="panel"><div class="panel-title">${icon('layers')} Your progress</div><div class="mini-dots">${dots}</div><p class="quiet-note">${allDone ? 'All lessons done. Review cards keep the ideas warm.' : `Next up: ${esc(next.title)} · ${next.minutes} min.`}</p></section>
        </aside>
      </div>
    </div>`;
  }
  /* ---------- Review ---------- */
  function relativeDue(dueAt) {
    const diff = dueAt - Date.now();
    if (diff <= 0) return 'due today';
    const days = Math.ceil(diff / S.DAY_MS);
    if (days <= 1) return 'tomorrow';
    return 'in ' + days + ' days';
  }

  function renderReview() {
    const now = Date.now();
    const entries = Object.keys(state.reviewItems).map(function (key) {
      return { key: key, item: state.reviewItems[key], card: findCard(key) };
    }).filter(function (x) { return x.card && x.item && typeof x.item.dueAt === 'number'; });
    const due = entries.filter(function (x) { return x.item.dueAt <= now; }).sort(function (a, b) { return a.item.dueAt - b.item.dueAt; });
    const upcoming = entries.filter(function (x) { return x.item.dueAt > now; }).sort(function (a, b) { return a.item.dueAt - b.item.dueAt; });
    const intro = `<header class="review-head"><div class="eyebrow"><span class="dot blue"></span> Lume · Review</div><h1>Keep it warm</h1><p class="review-lede">Retrieval, not re-reading. Answer from memory before you reveal; no streaks, no points — the schedule is the only score.</p><div class="review-count">${icon('review')} ${due.length === 0 ? 'Nothing due today' : due.length + ' card' + (due.length === 1 ? '' : 's') + ' due today'}</div></header>`;
    if (!due.length) {
      const note = upcoming.length
        ? `${upcoming.length} card${upcoming.length === 1 ? '' : 's'} scheduled · next ${relativeDue(upcoming[0].item.dueAt)}. Come back then — there is nothing to grind.`
        : 'Review cards appear here after you finish a lesson. Each lesson adds its own retrieval cards on a 1 / 3 / 7 / 21-day ladder.';
      return `<div class="review-page">${intro}<div class="review-cards"><div class="panel review-empty"><div class="bench-title">${icon('check')} You’re clear for today</div><p class="quiet-note" style="font-size:12px;line-height:1.6">${esc(note)}</p><div class="done-actions" style="margin-top:12px"><button class="btn primary" type="button" data-action="go-library">${icon('arrowLeft')} Back to library</button></div></div></div></div>`;
    }
    const list = due.map(function (entry, idx) {
      const revealed = !!ui.reviewRevealed[entry.key];
      return `<article class="review-card"><div class="review-card-top">${icon('review')} Card ${idx + 1} · step ${(entry.item.step || 0) + 1}</div><h2 class="review-q">${inlineMd(entry.card.front)}</h2>${revealed ? `<div class="review-a">${inlineMd(entry.card.back)}</div><div class="review-actions"><button class="btn primary small" type="button" data-action="review-grade" data-card="${esc(entry.key)}" data-grade="got">${icon('check')} Got it</button><button class="btn secondary small" type="button" data-action="review-grade" data-card="${esc(entry.key)}" data-grade="missed">Missed it</button><span class="quiet-note">Missed cards come back tomorrow.</span></div>` : `<div class="review-actions"><button class="btn secondary small" type="button" data-action="review-reveal" data-card="${esc(entry.key)}">${icon('eye')} Show answer</button></div>`}</article>`;
    }).join('');
    const tail = upcoming.length ? `<p class="quiet-note" style="margin-top:14px">${upcoming.length} more card${upcoming.length === 1 ? '' : 's'} scheduled · next ${relativeDue(upcoming[0].item.dueAt)}.</p>` : '';
    return `<div class="review-page">${intro}<div class="review-cards">${list}</div>${tail}</div>`;
  }

  /* ---------- Profile ---------- */
  function solidLineHtml(profile) {
    if (!profile.solid.length) return '<p class="solid-line"><span class="solid-label">Solid</span> none yet — rate a word Explain or higher in your next calibration.</p>';
    const items = profile.solid.map(function (w) { return esc(w.term) + ' · ' + levelName(w.level); }).join(' &nbsp;&nbsp; ');
    return `<p class="solid-line"><span class="solid-label">Solid · ${profile.solid.length}</span> ${items}</p>`;
  }

  function nextStepHtml(profile) {
    if (profile.bridge) {
      const w = profile.bridge;
      const lead = w.level === 0
        ? 'You haven’t met the term yet. Eight minutes to'
        : 'You <b>recognize</b> the term. Eight minutes to';
      return `<section class="next-step" aria-labelledby="next-step-title">
        <div class="ns-label">Your next step</div>
        <h2 id="next-step-title">Service accounts, conversation-ready</h2>
        <div class="ns-meta">${icon('clock')} ${calibration.bridgeLesson.minutes} min · bridge card · target ${levelName(w.target)}</div>
        <p>${lead} <b>explain</b> it — and hold the call when a vendor calls it your defect.</p>
        <div class="ns-actions"><button class="btn primary lg" type="button" data-action="start-bridge">${icon('play')} Start the 8-min card</button><button class="link-btn" type="button" data-action="start-table">Skip to the call ${icon('arrowRight')}</button></div>
      </section>`;
    }
    const gaps = profile.gaps;
    const flag = profile.checkFirst[0];
    let title = 'Keep going from here';
    let copy = '';
    if (gaps.length) {
      copy = 'Still below your target: ' + gaps.map(function (w) { return '<b>' + esc(w.term) + '</b> (' + levelName(w.level) + ' → ' + levelName(w.target) + ')'; }).join(', ') + '. Try a curated path or re-calibrate after your next project.';
    } else if (flag) {
      title = 'Check first: ' + flag.term;
      copy = 'The quick check disagreed with your self-rating. Re-calibrate or talk it through with the interviewer before you rely on it in a call.';
    } else {
      title = 'You’re at target on these words';
      copy = 'Nothing to bridge right now. Open a curated path to go deeper, or re-calibrate after your next project.';
    }
    return `<section class="next-step" aria-labelledby="next-step-title">
      <div class="ns-label">Your next step</div>
      <h2 id="next-step-title">${esc(title)}</h2>
      <div class="ns-meta">${icon('clock')} ${state.cal.role ? esc(state.cal.role) : 'Your profile'} · updated today</div>
      <p>${copy}</p>
      <div class="ns-actions"><button class="btn primary lg" type="button" data-action="go-library">${icon('book')} Browse Library</button><button class="link-btn" type="button" data-action="recalibrate">Re-calibrate ${icon('arrowRight')}</button></div>
    </section>`;
  }

  function renderProfile() {
    if (!state.cal.done) { ui.screen = 'calibrate'; return renderCalibrate(); }
    const cal = state.cal;
    const profile = profileForCal();
    const rows = [];
    profile.checkFirst.forEach(function (w) {
      rows.push(`<div class="also-row"><div class="also-main"><span class="also-term">${esc(w.term)}</span><span class="tag-shaky">Shaky · misconception</span><p>The quick check disagreed with your self-rating: an IAM role is <b>not a login</b> — it is a set of permissions that a person, a service or a workload assumes. In a vendor call, the role is usually assumed by a service account.</p></div></div>`);
    });
    profile.gaps.forEach(function (w) {
      if (profile.bridge && w.id === profile.bridge.id) return;
      rows.push(`<div class="also-row"><div class="also-main"><span class="also-term">${esc(w.term)}</span><p>${esc(w.context)} · currently <b>${levelName(w.level)}</b> — target <b>${levelName(w.target)}</b>.</p></div></div>`);
    });
    const also = rows.length ? `<section class="prof-also" aria-labelledby="also-title"><h2 id="also-title">Also worth knowing</h2>${rows.join('')}</section>` : '';
    const stack = (cal.stack || []).join(' · ');
    const identity = [cal.role || 'Your profile', stack].filter(Boolean).join(' · ');
    return `<div class="prof-page">
      <div class="prof-top"><button class="back-link" type="button" data-action="go-library">${icon('arrowLeft')} Library</button><button class="link-btn" type="button" data-action="recalibrate">${icon('review')} Re-calibrate</button></div>
      <header class="prof-head">
        <div class="eyebrow"><span class="dot blue"></span> Profile · updated today</div>
        <h1>Where you stand</h1>
        <p class="prof-id"><b>${esc(identity)}</b>${cal.domains && cal.domains.length ? ' · ' + cal.domains.map(esc).join(' · ') : ''}</p>
        ${cal.goal ? `<p class="prof-goal"><span class="pg-label">Your goal</span>“${esc(cal.goal)}”</p>` : ''}
      </header>
      ${nextStepHtml(profile)}
      <section class="prof-also" aria-labelledby="solid-title"><h2 id="solid-title">Where you are solid</h2>${solidLineHtml(profile)}<p class="quiet-note">A snapshot, not a grade. Re-calibrate whenever the work changes — the quick check costs seconds, a call costs a day.</p></section>
      ${also}
    </div>`;
  }

  /* ---------- Calibration wizard ---------- */
  function probeWordRecord() { return calibration ? calibration.words.filter(function (w) { return w.id === calibration.probe.wordId; })[0] || null : null; }
  function probeApplies() {
    const w = probeWordRecord();
    if (!w) return false;
    const lv = state.cal.words[w.id] || 0;
    return lv >= w.target;
  }

  function renderCalibrate() {
    if (!calibration) return '<div class="wiz-page"><p>The calibration content is missing.</p></div>';
    const step = Math.min(Math.max(0, ui.calStep || 0), 2);
    const cal = state.cal;
    const probeWord = probeWordRecord();
    const applies = probeApplies();
    const meta = [
      { title: 'Start from what you already do', lede: 'Pick what is true this week — not what you wish you knew. Lume uses this to decide what to skip and what to explain.' },
      { title: 'Words you’ve heard', lede: 'Be honest: “Never” is a useful answer. It only decides what Lume explains next.' },
      { title: 'One claim to check', lede: applies ? 'One question, no grade — answer the way you would in a real call. It decides whether this word stays solid or goes on the check-first list.' : `You did not mark **${esc(probeWord ? probeWord.term : 'a word')}** as **Explain**, so there is no claim to verify this time.` }
    ][step];
    let body = '';
    if (step === 0) {
      body = `<div class="wiz-group"><div class="wiz-label">Your role</div><div class="wiz-chips">${ROLES.map(function (r) { return `<button class="wiz-pick${cal.role === r ? ' sel' : ''}" type="button" data-action="cal-role" data-value="${esc(r)}">${esc(r)}</button>`; }).join('')}</div></div>
        <div class="wiz-group"><div class="wiz-label">Your stack this week</div><div class="wiz-chips">${STACKS.map(function (s) { return `<button class="wiz-pick${(cal.stack || []).indexOf(s) !== -1 ? ' sel' : ''}" type="button" data-action="cal-toggle-stack" data-value="${esc(s)}">${esc(s)}</button>`; }).join('')}</div></div>
        <div class="wiz-group"><div class="wiz-label">What you meet at work</div><div class="wiz-chips">${DOMAINS.map(function (d) { return `<button class="wiz-pick${(cal.domains || []).indexOf(d) !== -1 ? ' sel' : ''}" type="button" data-action="cal-toggle-domain" data-value="${esc(d)}">${esc(d)}</button>`; }).join('')}</div></div>
        <div class="wiz-group wiz-goal"><label class="wiz-label" for="cal-goal">One goal for this calibration</label><textarea id="cal-goal" data-field="goal" rows="2" placeholder="e.g. Hold my own when infra vendors explain why it's our defect">${esc(cal.goal || '')}</textarea></div>`;
    } else if (step === 1) {
      body = `<div class="wiz-words">${calibration.words.map(function (w) {
        const lv = (cal.words && cal.words[w.id]) || 0;
        return `<div class="wiz-word"><div class="wiz-word-main"><div class="wiz-word-name">${esc(w.term)}</div><div class="wiz-word-ctx">${esc(w.context)} · goal: ${levelName(w.target)}</div></div><div class="wiz-levels" role="group" aria-label="${esc(w.term)} confidence">${S.LEVELS.map(function (l) { return `<button class="wiz-level${lv === l.value ? ' active' : ''}" type="button" data-action="cal-level" data-word="${esc(w.id)}" data-level="${l.value}" title="${esc(l.hint)}">${l.value === 0 ? 'Never' : esc(l.short)}</button>`; }).join('')}</div></div>`;
      }).join('')}</div>
      <p class="wiz-note">Recognize = you know it when you hear it. Explain = you can put it in your own words. Use = you can do the task. Decide = you choose and debug it.</p>`;
    } else if (!applies) {
      body = `<div class="panel"><div class="bench-title">${icon('shield')} Nothing to verify yet</div><p class="quiet-note" style="font-size:12px;line-height:1.6">The quick check runs only when you mark <b>${esc(probeWord ? probeWord.term : 'IAM role')}</b> as <b>Explain</b> or higher. Go back to step 2 and raise it if you want the check — otherwise continue to your profile.</p></div>`;
    } else {
      const chosen = ui.calChoice || null;
      const checked = state.cal.probeChecked;
      const opts = calibration.probe.options.map(function (o) {
        let cls = 'option';
        if (chosen === o.id) cls += ' sel';
        if (checked && chosen === o.id) cls += o.id === calibration.probe.correct ? ' correct' : ' wrong';
        const mark = checked && chosen === o.id ? icon(o.id === calibration.probe.correct ? 'check' : 'x') : '';
        return `<button type="button" class="${cls}" data-action="cal-option" data-option="${esc(o.id)}" role="radio" aria-checked="${chosen === o.id}"><span class="radio">${mark}</span><span>${inlineMd(o.text)}</span></button>`;
      }).join('');
      let fb = '';
      if (checked) {
        const chosenOpt = calibration.probe.options.filter(function (o) { return o.id === chosen; })[0];
        if (state.cal.probeChoice === 'correct') {
          fb = feedbackHtml('ok', 'Correct', rich(calibration.probe.explanation));
        } else {
          fb = feedbackHtml('bad', 'Not quite — this goes on the check-first list', `<p>${inlineMd((chosenOpt && chosenOpt.reason) || 'That is not the closest description.')}</p>` + rich(calibration.probe.explanation));
        }
      }
      body = `<div class="rich wiz-probe-q">${rich(calibration.probe.question)}</div><div class="options" role="radiogroup" aria-label="Probe options">${opts}</div>${fb}<div class="bench-actions"><button class="link-btn" type="button" data-action="cal-interviewer">${icon('sparkles')} Talk it through with the interviewer</button><span class="quiet-note">${checked ? 'The interviewer can go deeper in the chat.' : 'Optional — the quick check already gives you the answer.'}</span></div>`;
    }
    const canSkip = step === 2 && applies && !state.cal.probeChecked;
    const primary = step < 2
      ? `<button class="btn primary" type="button" data-action="cal-next">Continue ${icon('arrowRight')}</button>`
      : (applies && !state.cal.probeChecked
        ? `<button class="btn primary" type="button" data-action="cal-probe">${icon('sparkles')} Check my answer</button>`
        : `<button class="btn primary" type="button" data-action="cal-finish">See your profile ${icon('arrowRight')}</button>`);
    const skip = canSkip ? `<button class="link-btn wiz-skip" type="button" data-action="cal-finish">Skip the check and see your profile</button>` : '';
    const back = step > 0 ? `<button class="btn ghost" type="button" data-action="cal-back">${icon('arrowLeft')} Back</button>` : '';
    const topLabel = state.cal.done ? 'Profile' : 'Library';
    return `<div class="wiz-page">
      <div class="wiz-top"><button class="back-link" type="button" data-action="cal-cancel">${icon('arrowLeft')} ${topLabel}</button><span class="wiz-count">Step ${step + 1} of 3</span></div>
      <div class="wiz-segs" aria-hidden="true">${[0, 1, 2].map(function (j) { return `<span class="${j < step ? 'done' : j === step ? 'current' : ''}"></span>`; }).join('')}</div>
      <header class="wiz-head"><div class="eyebrow"><span class="dot blue"></span> Calibration</div><h1>${meta.title}</h1><p>${inlineMd(meta.lede)}</p></header>
      <div class="wiz-body">${body}</div>
      <footer class="wiz-foot"><div>${skip}</div><div class="wiz-foot-right">${back}${primary}</div></footer>
    </div>`;
  }

  /* ---------- generate modal ---------- */
  function renderModal() {
    if (!ui.generateOpen) { modalRoot.innerHTML = ''; return; }
    const d = ui.generateDraft;
    const lengths = ['4 lessons · about 1 hour', '5 lessons · 2–3 hours', '6 lessons · 2–3 hours'];
    modalRoot.innerHTML = `<div class="modal-scrim" data-action="modal-scrim"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="gen-title"><div class="modal-head"><h2 id="gen-title">Generate a path</h2><button class="icon-btn plain sm" type="button" data-action="close-generate" aria-label="Close">${icon('x')}</button></div><div class="modal-body"><p>The tutor writes a new path into this repository in the same format as the curated ones. You will send the brief in the Lume chat; the Library picks the file up when it lands.</p>
      <div class="field"><label for="gen-topic">Topic</label><input id="gen-topic" type="text" data-field="gen-topic" value="${esc(d.topic)}" placeholder="e.g. Terraform for a small team" autocomplete="off"></div>
      <div class="field-row"><div class="field"><label for="gen-level">Your level</label><select id="gen-level" data-field="gen-level"><option value="starter"${d.level === 'starter' ? ' selected' : ''}>Starting out</option><option value="practitioner"${d.level === 'practitioner' ? ' selected' : ''}>I already build software</option></select></div><div class="field"><label for="gen-length">Length</label><select id="gen-length" data-field="gen-length">${lengths.map(function (x) { return `<option value="${esc(x)}"${d.length === x ? ' selected' : ''}>${esc(x)}</option>`; }).join('')}</select></div></div>
      <p class="quiet-note">Content language: ${languageLabel(state.settings.contentLocale)} · Voice: ${state.settings.voice} · Saved under <code>.lantern/lume/tracks/custom/</code></p></div>
      <div class="modal-foot"><span class="modal-note">Nothing is written until you send the brief in the chat.</span><button class="btn ghost" type="button" data-action="close-generate">Cancel</button><button class="btn primary" type="button" data-action="generate-submit">${icon('sparkles')} Attach brief to the tutor</button></div></div></div>`;
    const input = document.getElementById('gen-topic');
    if (input) input.focus();
  }
  /* ---------- lesson shell ---------- */
  function currentContext() {
    const track = getTrack(ui.pathId);
    const lesson = getCurrentLesson();
    if (!track || !lesson) return null;
    const steps = stepsFor(lesson);
    const i = Math.min(Math.max(0, ui.stepIndex || 0), steps.length - 1);
    return { track: track, lesson: lesson, steps: steps, i: i, step: steps[i], key: lessonKey(track.id, ui.lessonId), bridge: ui.lessonId === 'service-account' };
  }
  function keyForLab(labId) { return ui.pathId + '::' + ui.lessonId + '::' + labId; }

  function renderLesson() {
    const ctx = currentContext();
    if (!ctx) { ui.screen = 'library'; return renderLibrary(); }
    if (ctx.step.type === 'lab' && ctx.step.kind === 'pushback') return renderTableScene(ctx.track, ctx.lesson, ctx.steps, ctx.i, ctx.step);
    return renderLessonSplit(ctx.track, ctx.lesson, ctx.steps, ctx.i);
  }

  function primaryButtonHtml(track, lesson, step, key, small) {
    const size = small ? ' small' : '';
    if (step.type === 'intro' || step.type === 'theory') return `<button class="btn primary${size}" type="button" data-action="next-step">Continue ${icon('arrowRight')}</button>`;
    if (step.type === 'done') return '';
    if (step.kind === 'guided') return `<button class="btn primary${size}" type="button" data-action="next-step">Continue ${icon('arrowRight')}</button>`;
    const res = state.results[key];
    if (res && res.status === 'passed') return `<button class="btn primary${size}" type="button" data-action="next-step">Continue ${icon('arrowRight')}</button>`;
    const retry = !!res;
    switch (step.kind) {
      case 'scenario': case 'predict': case 'diagnose':
        return `<button class="btn primary${size}" type="button" data-action="check-lab" data-kind="${step.kind}" data-lab="${esc(step.id)}">${retry ? 'Try again' : 'Check answer'}</button>`;
      case 'fill':
        return `<button class="btn primary${size}" type="button" data-action="check-lab" data-kind="fill" data-lab="${esc(step.id)}">${retry ? 'Try again' : 'Check answers'}</button>`;
      case 'order':
        return `<button class="btn primary${size}" type="button" data-action="check-lab" data-kind="order" data-lab="${esc(step.id)}">${retry ? 'Try again' : 'Check order'}</button>`;
      case 'build':
        return `<button class="btn primary${size}" type="button" data-action="check-lab" data-kind="build" data-lab="${esc(step.id)}">${retry ? 'Check again' : 'Check my ' + esc(step.filename || 'work')}</button>`;
      case 'explain':
        return `<button class="btn primary${size}" type="button" data-action="explain-mark" data-lab="${esc(step.id)}">Mark as done</button>`;
      default:
        return `<button class="btn primary${size}" type="button" data-action="next-step">Continue ${icon('arrowRight')}</button>`;
    }
  }

  function renderLessonSplit(track, lesson, steps, i) {
    const step = steps[i];
    const meta = stepLabel(step);
    const bridge = ui.lessonId === 'service-account';
    const body = step.type === 'intro' ? rich(lesson.why.summary) : step.type === 'theory' ? rich(step.body) : step.type === 'done' ? rich(step.body || '') : rich(step.prompt);
    const objective = step.type === 'intro' ? `<div class="objective-note">${icon('target')}<span><b>By the end:</b> ${esc(lesson.objective)}</span></div>` : '';
    const ask = step.type === 'done' ? '' : `<button class="guide-ask" type="button" data-action="ask-tutor">${icon('sparkles')} Ask the tutor</button>`;
    const crumb = bridge
      ? `<button type="button" data-action="go-profile">${icon('arrowLeft')} Profile</button><span class="lesson-pos">Bridge card · ${lesson.minutes} min</span>`
      : `<button type="button" data-action="open-path" data-track="${esc(track.id)}">${icon('arrowLeft')} ${esc(track.title)}</button><span class="lesson-pos">Lesson ${track.lessons.findIndex(function (l) { return l.id === lesson.id; }) + 1} of ${track.lessons.length}</span>`;
    const segments = `<div class="segments" aria-hidden="true">${steps.map(function (s, j) { return `<span class="${j < i ? 'done' : j === i ? 'current' : ''}"></span>`; }).join('')}</div>`;
    const labKey = step.type === 'lab' ? keyForLab(step.id) : '';
    const foot = step.type === 'done'
      ? `<footer class="guide-foot"><button class="btn ghost" type="button" data-action="prev-step">${icon('arrowLeft')} Back</button><span></span></footer>`
      : `<footer class="guide-foot"><button class="btn ghost" type="button" data-action="prev-step"${i === 0 ? ' disabled' : ''}>${icon('arrowLeft')} Back</button><div class="guide-foot-main">${primaryButtonHtml(track, lesson, step, labKey, false)}</div></footer>`;
    const title = step.type === 'theory' ? step.title : step.type === 'done' ? step.title : step.type === 'intro' ? step.title : labHeading(step);
    return `<div class="la-shell">
      <section class="la-guide" aria-label="Guidance">
        <div class="la-guide-scroll">
          <div class="guide-progress"><div class="guide-crumb">${crumb}</div>${segments}</div>
          <div class="step-eyebrow"><span class="step-kind-chip">${icon(meta.icon)} ${esc(meta.chip)}</span><span class="step-count">Step ${i + 1} of ${steps.length}</span></div>
          <h2 class="guide-title">${esc(title)}</h2>
          <div class="guide-body rich">${body}</div>
          ${objective}${ask}
        </div>
        ${foot}
      </section>
      <section class="la-bench" aria-label="Workbench"><div class="la-bench-inner">${benchBody(track, lesson, step, labKey)}</div></section>
    </div>`;
  }

  function introInner(lesson) {
    return `<div class="intro-grid">
      <div class="panel"><div class="bench-title">${icon('target')} You’ll use this when</div><ul class="tick-list">${lesson.why.useCases.map(function (t) { return `<li>${icon('check')}<span>${esc(t)}</span></li>`; }).join('')}</ul></div>
      <div class="panel"><div class="bench-title">${icon('shield')} When it’s not worth it</div><ul class="whennot-list">${lesson.why.whenNot.map(function (t) { return `<li>${icon('x')}<span>${esc(t)}</span></li>`; }).join('')}</ul></div>
    </div>`;
  }

  function theoryInner(step) {
    let html = '';
    if (step.example) {
      html += `<div class="bench-kicker">${icon('code')} ${esc(step.example.title || step.example.file || 'Example')}</div>` + codeCard(step.example.file, step.example.language, step.example.code);
    }
    if (step.visual === 'layers') html += layersVisual();
    else if (step.visual === 'sa') html += serviceAccountVisual();
    if (step.example && step.example.explanation) html += `<div class="example-note">${icon('lightbulb')}<span>${inlineMd(step.example.explanation)}</span></div>`;
    if (!html) html = `<div class="example-note">${icon('lightbulb')}<span>${esc(step.title || 'Keep the model in mind.')}</span></div>`;
    return html;
  }

  function choiceInner(step, key) {
    const res = state.results[key];
    const chosen = ui.choices[key] || (res && res.choice) || null;
    const code = step.code ? codeCard(step.code.file, step.code.language, step.code.code) : '';
    const options = step.options.map(function (o) {
      let cls = 'option';
      const isRes = res && res.choice === o.id;
      if (isRes) cls += res.status === 'passed' ? ' correct' : ' wrong';
      else if (chosen === o.id) cls += ' sel';
      const mark = isRes ? icon(res.status === 'passed' ? 'check' : 'x') : '';
      return `<button type="button" class="${cls}" data-action="option" data-lab="${esc(step.id)}" data-option="${esc(o.id)}" role="radio" aria-checked="${chosen === o.id}"><span class="radio">${mark}</span><span>${inlineMd(o.text)}</span></button>`;
    }).join('');
    let fb = '';
    if (res) {
      const opt = step.options.filter(function (o) { return o.id === res.choice; })[0];
      if (res.status === 'passed') fb = feedbackHtml('ok', 'Correct', rich(step.explanation || ''));
      else {
        const reason = opt && opt.reason ? `<p>${inlineMd(opt.reason)}</p>` : '';
        fb = feedbackHtml('bad', 'Not quite', reason + '<p>Pick another option and check again.</p>');
      }
    }
    return code + `<div class="options" role="radiogroup" aria-label="Answer options">${options}</div>` + fb;
  }

  function normalizeAnswer(value) { return String(value == null ? '' : value).trim().toLowerCase(); }
  function blankCorrect(blank, value) { const norm = normalizeAnswer(value); return blank.answers.some(function (a) { return normalizeAnswer(a) === norm; }); }

  function getFillValues(key, res) {
    const values = {};
    if (res && res.values && typeof res.values === 'object') Object.keys(res.values).forEach(function (k) { values[k] = res.values[k]; });
    if (ui.fills[key]) Object.keys(ui.fills[key]).forEach(function (k) { values[k] = ui.fills[key][k]; });
    return values;
  }

  function fillInner(step, key) {
    const res = state.results[key];
    const vals = getFillValues(key, res);
    const parts = step.template.split(/(\{\{[a-z0-9-]+\}\})/g);
    const body = parts.map(function (part) {
      const m = part.match(/^\{\{([a-z0-9-]+)\}\}$/);
      if (!m) return esc(part);
      const blank = step.blanks.filter(function (b) { return b.id === m[1]; })[0];
      if (!blank) return '';
      let cls = 'blank';
      if (res) cls += blankCorrect(blank, vals[blank.id] || '') ? ' ok' : ' bad';
      return `<input class="${cls}" data-field="fill" data-lab="${esc(step.id)}" data-blank="${esc(blank.id)}" value="${esc(vals[blank.id] || '')}" placeholder="${esc(blank.placeholder || '')}" style="width:calc(${blank.size || 10}ch + 18px)" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${esc(blank.placeholder || blank.id)}">`;
    }).join('');
    let fb = '';
    if (res) {
      if (res.status === 'passed') fb = feedbackHtml('ok', 'Correct', rich(step.explanation || ''));
      else {
        const wrong = step.blanks.filter(function (b) { return !blankCorrect(b, vals[b.id] || ''); }).length;
        fb = feedbackHtml('bad', 'Not quite', `<p>${wrong} of ${step.blanks.length} blanks still need another look. The highlighted gaps are the ones to revisit.</p>`);
      }
    }
    return `<div class="code-card fill-editor"><div class="code-head"><span class="code-dots"><i></i><i></i><i></i></span><span class="code-file">${icon('file')} ${esc(step.filename)}</span><span class="code-lang">${esc(step.language || 'text')}</span></div><pre class="code-body"><code>${body}</code></pre></div>${fb}`;
  }

  function orderStateFor(step, key) {
    const res = state.results[key];
    if (!ui.orders[key]) {
      if (res && Array.isArray(res.answer) && res.answer.every(function (id) { return step.lines.some(function (l) { return l.id === id; }); })) ui.orders[key] = { answer: res.answer.slice() };
      else ui.orders[key] = { answer: [] };
    }
    return ui.orders[key];
  }

  function orderInner(step, key) {
    const st = orderStateFor(step, key);
    const res = state.results[key];
    const byId = function (id) { return step.lines.filter(function (l) { return l.id === id; })[0]; };
    const pileIds = step.initial.filter(function (id) { return st.answer.indexOf(id) === -1; });
    const targetHtml = st.answer.length
      ? st.answer.map(function (id, idx) {
        const line = byId(id);
        const ok = res && step.correct[idx] === id;
        const cls = 'line-chip in' + (res ? (ok ? ' ok' : ' bad') : '');
        return `<button type="button" class="${cls}" data-action="order-remove" data-lab="${esc(step.id)}" data-id="${esc(id)}" title="Remove line"><span class="lnum">${idx + 1}</span><span class="ltext">${esc(line ? line.text : id)}</span><span class="lmark">${res ? icon(ok ? 'check' : 'x') : icon('x')}</span></button>`;
      }).join('')
      : '<div class="order-empty">Click a line from the pile to add it here, in order.</div>';
    const pileHtml = pileIds.length
      ? pileIds.map(function (id) {
        const line = byId(id);
        return `<button type="button" class="line-chip" data-action="order-add" data-lab="${esc(step.id)}" data-id="${esc(id)}" title="Add line"><span class="grip">${icon('grip')}</span><span class="ltext">${esc(line ? line.text : id)}</span><span class="lmark">${icon('plus')}</span></button>`;
      }).join('')
      : '<div class="order-empty">All lines are in your file. Click one there to send it back.</div>';
    let fb = '';
    if (res) {
      if (res.status === 'passed') fb = feedbackHtml('ok', 'Correct order', rich(step.explanation || ''));
      else {
        const left = step.correct.length - st.answer.length;
        fb = feedbackHtml('bad', 'Not yet', `<p>${left > 0 ? left + ' line' + (left === 1 ? ' is' : 's are') + ' still in the pile. ' : ''}The lines marked with an × are out of place. Move them and check again.</p>`);
      }
    }
    const reset = (st.answer.length || res) ? `<div class="bench-actions"><button class="btn ghost small" type="button" data-action="order-reset" data-lab="${esc(step.id)}">${icon('review')} Reset order</button></div>` : '';
    return `<div class="order-board">
      <div class="order-col"><div class="order-col-head"><span>Your order</span><span>${st.answer.length} of ${step.correct.length}</span></div><div class="order-target${st.answer.length ? ' has-items' : ''}">${targetHtml}</div></div>
      <div class="order-col"><div class="order-col-head"><span>Line pile</span><span>${pileIds.length} left</span></div><div class="order-pile">${pileHtml}</div></div>
    </div>${reset}${fb}`;
  }

  function getBuildText(step, key) {
    const res = state.results[key];
    if (ui.build[key] !== undefined) return ui.build[key];
    if (res && typeof res.text === 'string') return res.text;
    return step.starter || '';
  }

  function buildInner(step, key) {
    const res = state.results[key];
    const text = getBuildText(step, key);
    const states = res && Array.isArray(res.checkStates) ? res.checkStates : null;
    const passed = states ? states.filter(Boolean).length : 0;
    const rows = step.checks.map(function (check, idx) {
      let cls = 'check-row';
      let ico = '';
      if (states) { cls += states[idx] ? ' pass' : ' fail'; ico = states[idx] ? icon('check') : icon('x'); }
      return `<li class="${cls}"><span class="check-ico">${ico}</span><span class="check-text">${esc(check.label)}</span></li>`;
    }).join('');
    let fb = '';
    if (res) {
      if (res.status === 'passed') fb = feedbackHtml('ok', 'Correct', rich(step.explanation || ''));
      else fb = feedbackHtml('bad', 'Not yet', `<p>${passed} of ${step.checks.length} checks pass. Read the highlighted requirements and edit your ${esc(step.filename || 'file')}.</p>`, step.solution ? `<button class="link-btn accent" type="button" data-action="build-solution" data-lab="${esc(step.id)}">${icon('sparkles')} Load the worked example</button>` : '');
    }
    return `<div class="editor"><div class="editor-head">${icon('file')} ${esc(step.filename)}<span class="code-lang">editable</span></div><textarea data-field="build" data-lab="${esc(step.id)}" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="${esc(step.filename)} editor">${esc(text)}</textarea></div>
      <div class="checks-card"><div class="checks-head"><span class="checks-title">${icon('check')} Requirements</span><span class="checks-count">${res ? passed + ' of ' + step.checks.length + ' passing' : step.checks.length + ' checks'}</span></div><ul class="checks-list">${rows}</ul></div>${fb}`;
  }

  function explainInner(step, key) {
    const res = state.results[key];
    const answer = ui.explain[key] !== undefined ? ui.explain[key] : (res && res.answer) || '';
    const marked = res && res.status === 'passed' ? feedbackHtml('ok', 'Marked as done', '<p>You can still attach it to the examiner; either way this idea comes back in your review.</p>') : '';
    return `<div class="pad"><textarea data-field="explain" data-lab="${esc(step.id)}" placeholder="${esc(step.placeholder || 'In your own words…')}" aria-label="Your explanation">${esc(answer)}</textarea></div>
      <div class="rubric"><div class="rubric-title">${esc(step.rubricTitle || 'A strong answer mentions')}</div><ul>${step.rubric.map(function (r) { return `<li>${esc(r)}</li>`; }).join('')}</ul></div>
      <div class="bench-actions"><button class="btn secondary" type="button" data-action="explain-examiner" data-lab="${esc(step.id)}">${icon('sparkles')} Attach answer to the examiner</button><span class="quiet-note">Advisory: the examiner replies in the Lume chat and cannot run code.</span></div>${marked}`;
  }

  function guidedInner(track, lesson, step, key) {
    const res = state.results[key];
    const prepared = !!state.prepared[key];
    const g = ui.guided[key] || (res && res.status === 'passed' ? step.checkLabels.map(function () { return true; }) : []);
    const files = `<div class="files-card"><div class="bench-title">${icon('folder')} Prepared in your plugin workspace</div>${step.files.map(function (f) { return `<div class="file-row">${icon('file')}<span class="file-path">${esc(f.path)}</span><span class="file-note">${esc(f.note || '')}</span></div>`; }).join('')}<div class="guided-files-actions"><button class="btn secondary small" type="button" data-action="prepare-lab" data-lab="${esc(step.id)}">${icon('download')} ${prepared ? 'Rewrite lab files' : 'Prepare lab files'}</button><span class="quiet-note">${prepared ? 'Files written to .lantern/lume/labs/' + esc(track.id) + '/' + esc(lesson.id) + '/' : 'Writes real files into this repository’s Lume workspace.'}</span></div></div>`;
    const stepsRows = `<div class="guided-steps">${step.steps.map(function (s, idx) { return `<div class="gstep"><span class="gstep-n">${idx + 1}</span><div class="gstep-body"><div class="gstep-text">${esc(s.text)}</div><div class="cmd-row"><span class="cmd-text">${esc(s.cmd)}</span><button class="copy-btn" type="button" data-action="copy-cmd" data-cmd="${esc(s.cmd)}" aria-label="Copy command" title="Copy command">${icon('copy')}</button></div></div></div>`; }).join('')}</div>`;
    const expected = `<div class="expected-card"><div class="expected-label">${icon('terminal')} What you should see</div><pre class="expected-out">${esc(step.expected)}</pre><div class="self-checks">${step.checkLabels.map(function (label, idx) { return `<label class="check-label"><input type="checkbox" data-field="guided" data-lab="${esc(step.id)}" data-index="${idx}" ${g[idx] ? 'checked' : ''}> <span>${esc(label)}</span></label>`; }).join('')}</div></div>`;
    const fb = res && res.status === 'passed' ? feedbackHtml('ok', 'Optional lab complete', '<p>You ran it on your own machine. That is the part no simulator can give you.</p>') : '';
    return files + stepsRows + expected + fb;
  }

  function doneInner(track, lesson) {
    const bridge = ui.lessonId === 'service-account';
    const schedCount = (lesson.reviewCards || []).length;
    const sched = `<b>Tomorrow · ${schedCount} card${schedCount === 1 ? '' : 's'}</b><span>${bridge ? 'The kept fact joins your Review queue.' : 'One retrieval question from this lesson' + (schedCount > 1 ? ' and more to keep the ideas warm.' : '.')}</span>`;
    const actions = bridge
      ? `<button class="btn primary" type="button" data-action="go-profile">${icon('arrowLeft')} Back to profile</button><button class="btn secondary" type="button" data-action="go-review">${icon('review')} Open review</button>`
      : `<button class="btn primary" type="button" data-action="open-path" data-track="${esc(track.id)}">${icon('arrowLeft')} Back to path</button><button class="btn secondary" type="button" data-action="go-review">${icon('review')} Open review</button>`;
    return `<div class="done-wrap">
      <div class="panel"><div class="bench-title">${icon('check')} What you can do now</div><div class="done-para rich">${rich((lesson.done && lesson.done.body) || '')}</div><ul class="tick-list done-check-list" style="margin-top:10px">${((lesson.done && lesson.done.takeaways) || []).map(function (t) { return `<li>${icon('check')}<span>${esc(t)}</span></li>`; }).join('')}</ul></div>
      ${(lesson.pitfalls || []).map(function (p) { return `<div class="pitfall">${icon('alert')}<div><b>${esc(p.title)}</b><span>${esc(p.detail)}</span></div></div>`; }).join('')}
      <div class="panel"><div class="bench-title">${icon('calendar')} Review scheduled</div><div class="review-sched"><span class="sched-badge">${icon('calendar')}</span><div class="sched-text">${sched}</div></div></div>
      <div class="done-actions">${actions}</div>
    </div>`;
  }

  function benchBody(track, lesson, step, key) {
    if (step.type === 'intro') return introInner(lesson);
    if (step.type === 'theory') return theoryInner(step);
    if (step.type === 'done') return doneInner(track, lesson);
    switch (step.kind) {
      case 'scenario': case 'predict': case 'diagnose': return choiceInner(step, key);
      case 'fill': return fillInner(step, key);
      case 'order': return orderInner(step, key);
      case 'build': return buildInner(step, key);
      case 'explain': return explainInner(step, key);
      case 'guided': return guidedInner(track, lesson, step, key);
      default: return '';
    }
  }

  /* ---------- At the table (pushback, full stage) ---------- */
  function tableStateFor(key) {
    if (!ui.pushback[key]) ui.pushback[key] = { turn: 0, choice: null, log: [] };
    return ui.pushback[key];
  }

  function renderTableScene(track, lesson, steps, i, step) {
    const key = keyForLab(step.id);
    const pb = tableStateFor(key);
    const done = pb.turn >= step.turns.length;
    const turnNum = Math.min(pb.turn + 1, step.turns.length);
    let transcript = '';
    pb.log.forEach(function (entry) {
      const ico = entry.kind === 'strong' ? 'check' : entry.kind === 'ok' ? 'target' : 'alert';
      transcript += `<div class="mturn"><div class="mspeaker"><span class="mav">V</span><b>Vendor</b><span class="mspeaker-role">· ${esc(step.scenario.role.indexOf('Vendor') !== -1 ? 'platform engineer' : 'counterparty')}</span></div><div class="mbubble">${inlineMd(entry.vendor)}</div></div>
        <div class="mturn you"><div class="mspeaker"><b>You</b></div><div class="mbubble">${inlineMd(entry.text)}</div></div>
        <div class="coach-note ${entry.kind}">${icon(ico)}<span>${inlineMd(entry.note)}</span></div>`;
    });
    let main = '';
    if (!done) {
      const turn = step.turns[pb.turn];
      main = `<div class="tbl-transcript">${transcript}<div class="mturn"><div class="mspeaker"><span class="mav">V</span><b>Vendor</b><span class="mspeaker-role">· platform engineer</span></div><div class="mbubble">${inlineMd(turn.vendor)}</div></div></div>
        <div class="reply-block"><div class="reply-head">Your reply <span>· choose the one you would actually send</span></div><div class="options" role="radiogroup" aria-label="Reply options">${turn.options.map(function (o) { return `<button type="button" class="option${pb.choice === o.id ? ' sel' : ''}" data-action="table-option" data-lab="${esc(step.id)}" data-option="${esc(o.id)}" role="radio" aria-checked="${pb.choice === o.id}"><span class="radio"></span><span>${inlineMd(o.text)}</span></button>`; }).join('')}</div><div class="reply-send"><span class="quiet-note">Turn ${turnNum} of ${step.turns.length}</span><button class="btn primary" type="button" data-action="table-send" data-lab="${esc(step.id)}">Send reply ${icon('arrowRight')}</button></div></div>`;
    } else {
      const d = step.debrief;
      const more = (calibration.tables || []).filter(function (t) { return !t.current; }).map(function (t) { return `<span class="table-chip">${esc(t.title)} · ${esc(t.role)}</span>`; }).join('');
      main = `<div class="tbl-transcript">${transcript}</div>
        <div class="debrief"><div class="debrief-head"><span class="step-kind-chip">${icon('check')} Debrief</span><h2 class="debrief-title">The call, after the facts</h2></div>
        <div class="debrief-grid">
          <div class="debrief-item">${icon('check')}<div><b>What you did well</b>${d.didWell.map(function (x) { return `<div>${esc(x)}</div>`; }).join('')}</div></div>
          <div class="debrief-item">${icon('message')}<div><b>Say it sooner</b>${inlineMd(d.saySooner)}</div></div>
          <div class="debrief-item">${icon('target')}<div><b>Ground truth</b>${inlineMd(d.groundTruth)}</div></div>
        </div>
        <div><div class="mini-label">Facts to keep · added to Review tomorrow</div><div class="fact-chips">${d.keepFacts.map(function (f) { return `<span class="fact-chip">${icon('check')}${esc(f)}</span>`; }).join('')}</div></div>
        <div class="debrief-actions"><button class="btn primary" type="button" data-action="next-step">Continue ${icon('arrowRight')}</button><button class="btn secondary" type="button" data-action="table-live" data-lab="${esc(step.id)}">${icon('sparkles')} ${esc((step.live && step.live.label) || 'Play it live with the sparring partner')}</button><span class="quiet-note">Ungraded · the sparring partner stays in character in the Lume chat.</span></div>
        <div class="more-tables"><div class="mini-label">At the table · more scenarios in the library</div><div class="table-chips">${more}</div></div>
        </div>`;
    }
    return `<div class="tbl-page"><div class="tbl-wrap">
      <header class="tbl-head"><div class="tbl-head-left"><button class="back-link" type="button" data-action="go-profile">${icon('arrowLeft')} Profile</button><span class="tbl-meta">Bridge card · Step ${i + 1} of ${steps.length}</span></div><span class="tbl-turn">${done ? 'Debrief' : 'Turn ' + turnNum + ' of ' + step.turns.length}</span></header>
      <div class="tbl-titleblock"><div class="eyebrow"><span class="dot blue"></span> At the table · ${esc(step.scenario.chip)}</div><h1 class="tbl-title">${esc(step.scenario.title)}</h1><p class="tbl-role">${esc(step.scenario.role)}</p><div class="tbl-brief rich">${rich(step.prompt)}</div></div>
      <div class="tbl-grid">
        <section class="tbl-main" aria-label="The call">${main}</section>
        <aside class="ev-panel" aria-label="Evidence"><div class="ev-top"><h2>Evidence</h2><span>Facts you can cite</span></div>
          ${step.evidence.map(function (e) { return `<div class="ev-item"><div class="ev-head"><span class="ev-label">${esc(e.label)}</span><span class="ev-source">${esc(e.source)}</span></div><div class="ev-text">${inlineMd(e.text)}</div></div>`; }).join('')}
        </aside>
      </div>
    </div></div>`;
  }
  /* ---------- agent context helpers ---------- */
  function voicePref() { return state.settings.voice; }
  function localePref() { return state.settings.contentLocale; }
  function commonLines(track, lesson, step, index, extraLines) {
    const lines = ['Track: ' + track.title, 'Lesson: ' + lesson.title];
    if (step) {
      lines.push('Step ' + (index + 1) + ' of ' + stepsFor(lesson).length + ' · ' + stepLabel(step).chip + ' — ' + (step.type === 'lab' ? labHeading(step) : (step.title || '')));
      if (step.type === 'lab') lines.push('Task: ' + plainMd(step.prompt));
    }
    (extraLines || []).forEach(function (l) { if (l) lines.push(l); });
    lines.push('Preferred voice: ' + voiceLabel(voicePref()));
    lines.push('Content language: ' + languageLabel(localePref()));
    return lines;
  }
  function attemptText(step, key) {
    if (!step || step.type !== 'lab') return '';
    const res = state.results[key];
    if (step.kind === 'guided') {
      const g = ui.guided[key] || [];
      return step.checkLabels.map(function (label, i) { return label + ': ' + (g[i] ? 'yes' : 'not yet'); }).join('; ');
    }
    if (step.kind === 'explain') return ui.explain[key] !== undefined ? ui.explain[key] : ((res && res.answer) || '(nothing written yet)');
    if (step.kind === 'fill') {
      const vals = getFillValues(key, res);
      return step.blanks.map(function (b) { return (b.placeholder || b.id) + ': ' + (vals[b.id] || '(empty)'); }).join('; ');
    }
    if (step.kind === 'order') {
      const st = ui.orders[key] || (res && res.answer ? { answer: res.answer } : { answer: [] });
      const byId = function (id) { const line = step.lines.filter(function (l) { return l.id === id; })[0]; return line ? line.text : id; };
      return st.answer.length ? st.answer.map(byId).join(' → ') : 'Order is empty.';
    }
    if (step.kind === 'build') return 'Draft:\n' + getBuildText(step, key).slice(0, 900);
    if (step.kind === 'scenario' || step.kind === 'predict' || step.kind === 'diagnose') {
      const ch = ui.choices[key] || (res && res.choice);
      const opt = ch ? step.options.filter(function (o) { return o.id === ch; })[0] : null;
      return opt ? 'Selected: ' + plainMd(opt.text) : 'No option selected yet.';
    }
    if (step.kind === 'pushback') {
      const pb = ui.pushback[key];
      return pb ? 'At the table: turn ' + Math.min(pb.turn + 1, step.turns.length) + ' of ' + step.turns.length + '.' : 'Not started.';
    }
    return '';
  }
  async function attachViaChat(skill, label, text) {
    const safeLabel = cut(label, 80);
    const safeText = String(text || '').slice(0, 6000);
    await request('agent.useSkill', { name: skill });
    const res = await request('agent.attachContext', { key: skill, label: safeLabel, text: safeText });
    if (res && res.ok) showToast('Attached to the composer — finish your message in the Lume chat.');
    else showToast((res && res.error) || 'Could not attach context to the chat.');
  }
  function attachTutorForCurrentStep() {
    const ctx = currentContext();
    if (!ctx) return;
    const attempt = attemptText(ctx.step, keyForLab(ctx.step.id));
    const lines = commonLines(ctx.track, ctx.lesson, ctx.step, ctx.i, [attempt ? 'Learner attempt so far: ' + attempt : 'The learner is on this step and wants a nudge.']);
    attachViaChat('tutor', 'Step ' + (ctx.i + 1) + ' · ' + stepLabel(ctx.step).chip, lines.join('\n'));
  }
  function attachExaminer(lesson, step, key) {
    const answer = ui.explain[key] !== undefined ? ui.explain[key] : ((state.results[key] && state.results[key].answer) || '');
    const lines = commonLines(uiTrack(), lesson, step, 0, [
      'Rubric:', step.rubric.map(function (r) { return '- ' + r; }).join('\n'),
      'Learner answer:', answer || '(empty — the learner would like to talk about the rubric first)'
    ]);
    attachViaChat('examiner', 'Explain · your answer', lines.join('\n'));
  }
  function uiTrack() { return getTrack(ui.pathId) || tracks[0]; }

  function attachProbeToInterviewer() {
    if (!calibration) return;
    const probe = calibration.probe;
    const chosen = ui.calChoice ? probe.options.filter(function (o) { return o.id === ui.calChoice; })[0] : null;
    const lines = [
      'Calibration probe · ' + (probeWordRecord() ? probeWordRecord().term : 'concept'),
      'Question: ' + plainMd(probe.question),
      'Learner picked: ' + (chosen ? plainMd(chosen.text) : '(nothing yet)'),
      'Outcome in the quick check: ' + (state.cal.probeChoice || 'not checked yet'),
      'Preferred voice: ' + voiceLabel(voicePref()),
      'Content language: ' + languageLabel(localePref())
    ];
    attachViaChat('interviewer', 'Probe · ' + (probeWordRecord() ? probeWordRecord().term : 'concept'), lines.join('\n'));
  }

  function bridgePushbackStepIndex() {
    const bridge = getBridgeLesson();
    if (!bridge) return 0;
    const steps = stepsFor(bridge);
    const idx = steps.findIndex(function (s) { return s.type === 'lab' && s.kind === 'pushback'; });
    return idx >= 0 ? idx : Math.max(0, steps.length - 2);
  }

  function startTableLive(step) {
    const lines = [
      'At the table · ' + step.scenario.title,
      'Counterparty: ' + step.scenario.role.replace(/^You:\\s*/, ''),
      'Stay in character. Use only the facts below; never invent policies, numbers or new incidents. One objection at a time. Reply in short messages (1–3 sentences).',
      'Opening line: ' + plainMd(step.live && step.live.opening ? step.live.opening : 'Your API failed last night — that looks like a defect on your side.'),
      'Evidence:', step.evidence.map(function (e) { return '- ' + e.label + ': ' + e.text; }).join('\n'),
      'Ground truth (do not reveal until the learner says debrief): ' + plainMd(step.debrief.groundTruth),
      'Preferred voice: ' + voiceLabel(voicePref()),
      'Content language: ' + languageLabel(localePref())
    ];
    attachViaChat('sparring', 'Table scenario · ' + step.scenario.title, lines.join('\n'));
  }

  /* ---------- actions ---------- */
  function toggleIn(list, value) {
    const at = list.indexOf(value);
    if (at >= 0) list.splice(at, 1); else list.push(value);
  }
  function findLabStep(labId) {
    const ctx = currentContext();
    if (!ctx) return null;
    const step = ctx.lesson.blocks.filter(function (b) { return b.id === labId; })[0];
    if (!step) return null;
    return { track: ctx.track, lesson: ctx.lesson, step: step, key: keyForLab(step.id) };
  }

  let goalSaveTimer = null;
  function persistSoon() { clearTimeout(goalSaveTimer); goalSaveTimer = setTimeout(function () { persist(); }, 300); }

  async function checkLab(kind, labId) {
    const found = findLabStep(labId);
    if (!found) return;
    const step = found.step;
    const key = found.key;
    if (kind === 'scenario' || kind === 'predict' || kind === 'diagnose') {
      const choice = ui.choices[key];
      if (!choice) { showToast('Pick an option first.'); return; }
      state.results[key] = { status: choice === step.correct ? 'passed' : 'failed', choice: choice };
    } else if (kind === 'fill') {
      const prev = state.results[key];
      const vals = Object.assign({}, getFillValues(key, prev), ui.fills[key] || {});
      if (step.blanks.every(function (b) { return !normalizeAnswer(vals[b.id]); })) { showToast('Fill a blank first.'); return; }
      const results = step.blanks.map(function (b) { return blankCorrect(b, vals[b.id] || ''); });
      state.results[key] = { status: results.every(Boolean) ? 'passed' : 'failed', blanks: results, values: vals };
    } else if (kind === 'order') {
      const st = orderStateFor(step, key);
      if (!st.answer.length) { showToast('Add at least one line first.'); return; }
      const passed = st.answer.length === step.correct.length && st.answer.every(function (id, idx) { return id === step.correct[idx]; });
      state.results[key] = { status: passed ? 'passed' : 'failed', answer: st.answer.slice() };
    } else if (kind === 'build') {
      const text = getBuildText(step, key);
      const states = S.evaluateChecks(step.checks, text);
      state.results[key] = { status: states.every(Boolean) ? 'passed' : 'failed', checkStates: states, text: text };
    } else {
      return;
    }
    persist();
    rerenderPanes();
  }

  async function prepareGuidedLab(labId) {
    const found = findLabStep(labId);
    if (!found) return;
    const step = found.step;
    const key = found.key;
    const prefix = 'labs/' + found.track.id + '/' + found.lesson.id + '/';
    let ok = true;
    for (let i = 0; i < step.files.length; i += 1) {
      const file = step.files[i];
      const res = await request('workspace.writeText', { path: prefix + file.path, text: file.content });
      if (!res || !res.ok) { ok = false; showToast((res && res.error) || 'Could not write the lab files.'); break; }
    }
    if (ok) {
      state.prepared[key] = true;
      persist();
      rerenderPanes();
      showToast('Prepared ' + step.files.length + ' file' + (step.files.length === 1 ? '' : 's') + ' under .lantern/lume/' + prefix);
    }
  }

  function submitGenerateBrief() {
    const d = ui.generateDraft;
    const topic = String(d.topic || '').trim();
    if (!topic) { showToast('Give the path a topic first.'); const input = document.getElementById('gen-topic'); if (input) input.focus(); return; }
    if (!state.settings.contentLocale) state.settings.contentLocale = 'en';
    const fileName = (slug(topic) || 'custom-path') + '.json';
    const brief = [
      'Create a new Lume path from this brief.',
      'Topic: ' + topic,
      'Learner level: ' + d.level,
      'Length: ' + d.length + ' (choose 4–6 lessons within that length; 15–25 minutes each)',
      'Content language: ' + languageLabel(state.settings.contentLocale),
      'Voice: ' + voiceLabel(state.settings.voice),
      'Write the file to .lantern/lume/tracks/custom/' + fileName + ' as ONE JSON document, schemaVersion 1, source "generated", following the Lume track schema (top-level id/title/summary/domain/locale/level/minutes/outcomes/why/lessons; each lesson with why, pitfalls, concepts, blocks, reviewCards and done; markdown-lite only; use only scenario, predict, diagnose, order, fill, build, explain and guided labs). Do not edit any other file.'
    ].join('\n');
    const baseline = ui.customSig;
    ui.generateOpen = false;
    renderModal();
    attachViaChat('track-author', 'Path brief · ' + topic, brief);
    startGenerationPolling(baseline);
    if (ui.screen === 'library') render({ keepScroll: true });
  }

  function performAction(action, el, event) {
    switch (action) {
      case 'go-library': goLibrary(); break;
      case 'go-review': goReview(); break;
      case 'go-profile': goProfile(); break;
      case 'calibrate': case 'recalibrate': goCalibrate(); break;
      case 'open-path': openPath(el.dataset.track); break;
      case 'continue-track': continueTrack(el.dataset.track); break;
      case 'open-lesson': openLesson(el.dataset.track, el.dataset.lesson); break;
      case 'open-bridge': case 'start-bridge': openBridge(0); break;
      case 'start-table': openBridge(bridgePushbackStepIndex()); break;
      case 'next-step': goStep((ui.stepIndex || 0) + 1); break;
      case 'prev-step': goStep((ui.stepIndex || 0) - 1); break;
      case 'ask-tutor': attachTutorForCurrentStep(); break;
      case 'option': {
        const key = keyForLab(el.dataset.lab);
        ui.choices[key] = el.dataset.option;
        delete state.results[key];
        persist();
        rerenderPanes();
        break;
      }
      case 'check-lab': checkLab(el.dataset.kind, el.dataset.lab); break;
      case 'order-add': {
        const found = findLabStep(el.dataset.lab);
        if (!found) break;
        const st = orderStateFor(found.step, found.key);
        if (st.answer.indexOf(el.dataset.id) === -1) st.answer.push(el.dataset.id);
        delete state.results[found.key];
        persist();
        rerenderPanes();
        break;
      }
      case 'order-remove': {
        const found = findLabStep(el.dataset.lab);
        if (!found) break;
        const st = orderStateFor(found.step, found.key);
        st.answer = st.answer.filter(function (id) { return id !== el.dataset.id; });
        delete state.results[found.key];
        persist();
        rerenderPanes();
        break;
      }
      case 'order-reset': {
        const found = findLabStep(el.dataset.lab);
        if (!found) break;
        ui.orders[found.key] = { answer: [] };
        delete state.results[found.key];
        persist();
        rerenderPanes();
        break;
      }
      case 'build-solution': {
        const found = findLabStep(el.dataset.lab);
        if (!found || !found.step.solution) break;
        ui.build[found.key] = found.step.solution;
        delete state.results[found.key];
        persist();
        rerenderPanes();
        showToast('Worked example loaded — press Check to see it pass.');
        break;
      }
      case 'explain-mark': {
        const key = keyForLab(el.dataset.lab);
        const prev = state.results[key] || {};
        state.results[key] = { status: 'passed', marked: true, answer: ui.explain[key] !== undefined ? ui.explain[key] : (prev.answer || '') };
        persist();
        rerenderPanes();
        break;
      }
      case 'explain-examiner': {
        const found = findLabStep(el.dataset.lab);
        if (found) attachExaminer(found.lesson, found.step, found.key);
        break;
      }
      case 'prepare-lab': prepareGuidedLab(el.dataset.lab); break;
      case 'copy-cmd': {
        const cmd = el.dataset.cmd || '';
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(cmd).then(function () { showToast('Copied to clipboard.'); }, function () { showToast('Copy failed — select the command manually.'); });
        else showToast('Copy is not available here.');
        break;
      }
      case 'cal-back': {
        if ((ui.calStep || 0) > 0) { ui.calStep -= 1; render({ keepScroll: true }); }
        else if (state.cal.done) goProfile(); else goLibrary();
        break;
      }
      case 'cal-cancel': if (state.cal.done) goProfile(); else goLibrary(); break;
      case 'cal-next': if ((ui.calStep || 0) < 2) { ui.calStep = (ui.calStep || 0) + 1; render(); } break;
      case 'cal-role': state.cal.role = el.dataset.value; persist(); render({ keepScroll: true }); break;
      case 'cal-toggle-stack': toggleIn(state.cal.stack, el.dataset.value); persist(); render({ keepScroll: true }); break;
      case 'cal-toggle-domain': toggleIn(state.cal.domains, el.dataset.value); persist(); render({ keepScroll: true }); break;
      case 'cal-level': {
        state.cal.words[el.dataset.word] = Number(el.dataset.level);
        if (calibration && el.dataset.word === calibration.probe.wordId) {
          state.cal.probeChecked = false; state.cal.probeChoice = null; ui.calChoice = null;
        }
        persist();
        render({ keepScroll: true });
        break;
      }
      case 'cal-option': {
        ui.calChoice = el.dataset.option;
        state.cal.probeChecked = false;
        state.cal.probeChoice = null;
        render({ keepScroll: true });
        break;
      }
      case 'cal-probe': {
        if (!calibration) break;
        if (!ui.calChoice) { showToast('Pick the closest answer first.'); break; }
        state.cal.probeChecked = true;
        state.cal.probeChoice = ui.calChoice === calibration.probe.correct ? 'correct' : 'misconception';
        persist();
        render({ keepScroll: true });
        break;
      }
      case 'cal-interviewer': attachProbeToInterviewer(); break;
      case 'cal-finish': {
        state.cal.done = true;
        ui.calStep = 0;
        persist();
        preferBridgeTrack();
        ui.screen = 'profile';
        render();
        showToast('Profile ready — this is where you stand.');
        break;
      }
      case 'table-option': {
        const key = keyForLab(el.dataset.lab);
        const pb = tableStateFor(key);
        pb.choice = el.dataset.option;
        render({ keepScroll: true });
        break;
      }
      case 'table-send': {
        const found = findLabStep(el.dataset.lab);
        if (!found) break;
        const step = found.step;
        const key = found.key;
        const pb = tableStateFor(key);
        if (pb.turn >= step.turns.length) break;
        if (!pb.choice) { showToast('Choose a reply first.'); break; }
        const turn = step.turns[pb.turn];
        const option = turn.options.filter(function (o) { return o.id === pb.choice; })[0];
        if (!option) break;
        pb.log.push({ vendor: turn.vendor, text: option.text, kind: option.kind, note: option.note });
        pb.turn += 1;
        pb.choice = null;
        if (pb.turn >= step.turns.length) state.results[key] = { status: 'passed' };
        persist();
        render({ scrollBottom: true });
        break;
      }
      case 'table-live': {
        const found = findLabStep(el.dataset.lab);
        if (found) startTableLive(found.step);
        break;
      }
      case 'review-reveal':
        ui.reviewRevealed[el.dataset.card] = true;
        render({ keepScroll: true });
        break;
      case 'review-grade': {
        const key = el.dataset.card;
        if (!state.reviewItems[key]) break;
        state.reviewItems[key] = S.gradeReview(state.reviewItems[key], el.dataset.grade, Date.now());
        delete ui.reviewRevealed[key];
        persist();
        render({ keepScroll: true });
        showToast(el.dataset.grade === 'got' ? 'Nice — that card moves on to the next step.' : 'No problem — it will come back tomorrow.');
        break;
      }
      case 'open-generate': ui.generateOpen = true; renderModal(); break;
      case 'close-generate': ui.generateOpen = false; renderModal(); break;
      case 'generate-submit': submitGenerateBrief(); break;
      case 'refresh-library': refreshCustomTracks(true); break;
      case 'modal-scrim': if (event && event.target && event.target.classList && event.target.classList.contains('modal-scrim')) { ui.generateOpen = false; renderModal(); } break;
      default: break;
    }
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (event) {
    const el = event.target.closest('[data-action]');
    if (!el) return;
    if (el.dataset.action === 'modal-scrim' && !(event.target.classList && event.target.classList.contains('modal-scrim'))) return;
    performAction(el.dataset.action, el, event);
  });
  document.addEventListener('input', function (event) {
    const el = event.target.closest('[data-field]');
    if (!el) return;
    const field = el.dataset.field;
    if (field === 'fill') {
      const key = keyForLab(el.dataset.lab);
      if (!ui.fills[key]) ui.fills[key] = {};
      ui.fills[key][el.dataset.blank] = el.value;
      // One blank id can appear more than once in a template; mirror the value in every copy.
      const copies = document.querySelectorAll('[data-field="fill"][data-lab="' + el.dataset.lab + '"][data-blank="' + el.dataset.blank + '"]');
      for (let i = 0; i < copies.length; i += 1) if (copies[i] !== el && copies[i].value !== el.value) copies[i].value = el.value;
    } else if (field === 'build') {
      ui.build[keyForLab(el.dataset.lab)] = el.value;
    } else if (field === 'explain') {
      ui.explain[keyForLab(el.dataset.lab)] = el.value;
    } else if (field === 'goal') {
      state.cal.goal = el.value;
      persistSoon();
    } else if (field === 'gen-topic') {
      ui.generateDraft.topic = el.value;
    }
  });
  document.addEventListener('change', function (event) {
    const el = event.target.closest('[data-field]');
    if (!el) return;
    const field = el.dataset.field;
    if (field === 'language') {
      state.settings.contentLocale = LANGUAGES[el.value] ? el.value : 'en';
      persist();
      showToast('Content language set to ' + languageLabel(state.settings.contentLocale) + ' — the tutor and generated paths will use it.');
    } else if (field === 'voice') {
      state.settings.voice = VOICES[el.value] ? el.value : 'mentor';
      persist();
      showToast('Tutor voice set to ' + voiceLabel(state.settings.voice) + '.');
    } else if (field === 'guided') {
      const found = findLabStep(el.dataset.lab);
      if (!found) return;
      const key = found.key;
      const idx = Number(el.dataset.index);
      const cur = (ui.guided[key] || found.step.checkLabels.map(function () { return false; })).slice();
      cur[idx] = el.checked;
      ui.guided[key] = cur;
      if (cur.every(Boolean)) state.results[key] = { status: 'passed', self: true };
      else delete state.results[key];
      persist();
      rerenderPanes();
    } else if (field === 'gen-level') {
      ui.generateDraft.level = el.value;
    } else if (field === 'gen-length') {
      ui.generateDraft.length = el.value;
    }
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && ui.generateOpen) { ui.generateOpen = false; renderModal(); }
  });

  /* ---------- boot ---------- */
  async function boot() {
    await loadPersisted();
    await loadCustomTracks();
    if (!ui.pathId && tracks[0]) ui.pathId = tracks[0].id;
    ui.booted = true;
    hostWindow.postMessage({ source: 'lantern-plugin', type: 'ready' }, '*');
    render();
  }
  boot();
})();