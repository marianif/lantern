/* Lume plugin surface runtime (D · Quaderno interface). Vanilla browser JS; talks to Lantern only through the postMessage bridge. */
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
  const KEEP_FOCUS = {
    option: 1, 'order-add': 1, 'order-remove': 1, 'order-reset': 1, 'build-solution': 1, 'explain-mark': 1,
    'explain-examiner': 1, 'table-option': 1, 'cal-role': 1, 'cal-toggle-stack': 1, 'cal-toggle-domain': 1,
    'cal-level': 1, 'cal-probe-option': 1, 'review-reveal': 1, 'review-grade': 1, 'prepare-lab': 1,
    'ask-tutor': 1, 'copy-cmd': 1, 'table-live': 1
  };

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

  /* ---------- icons (16px grid) ---------- */
  const ICONS = {
    folder: '<path d="M2 4.6A1.6 1.6 0 0 1 3.6 3h2.8L8 4.6h4.4A1.6 1.6 0 0 1 14 6.2v5.2A1.6 1.6 0 0 1 12.4 13H3.6A1.6 1.6 0 0 1 2 11.4z"/>',
    terminal: '<path d="M3 4.5 7 8l-4 3.5"/><path d="M8.5 12h4.5"/>',
    arrowLeft: '<path d="M9.5 3 4.5 8l5 5"/><path d="M4.8 8h8.2"/>',
    arrowRight: '<path d="M6.5 3l5 5-5 5"/><path d="M11.2 8H3"/>',
    chevronDown: '<path d="M4 6l4 4 4-4"/>',
    check: '<path d="M2.8 8.3 6.3 11.8 13.2 4.6"/>',
    x: '<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>',
    clock: '<circle cx="8" cy="8" r="5.5"/><path d="M8 4.6V8l2.2 1.4"/>',
    play: '<path d="M5 3.4v9.2L12.5 8z" fill="currentColor" stroke="none"/>',
    sparkles: '<path d="M8 2.2 9.3 5l3.1.4-2.2 2.2.5 3.1L8 9.3l-2.7 1.4.5-3.1L3.6 5.4 6.7 5z"/>',
    lightbulb: '<path d="M6 12h4M6.8 14h2.4M5.6 9.6a3.8 3.8 0 1 1 4.8 0c-.5.4-.7.9-.7 1.9H6.3c0-1-.2-1.5-.7-1.9z"/>',
    lock: '<rect x="3" y="7" width="10" height="6.5" rx="1.5"/><path d="M5.2 7V5.3a2.8 2.8 0 0 1 5.6 0V7"/>',
    target: '<circle cx="8" cy="8" r="5.3"/><circle cx="8" cy="8" r="2.2"/><path d="M8 1.2v1.8M8 13v1.8M1.2 8H3M13 8h1.8"/>',
    book: '<path d="M2.5 3.5c1.8-.6 3.6-.6 5.5.3 1.9-.9 3.7-.9 5.5-.3v8.4c-1.8-.6-3.6-.6-5.5.3-1.9-.9-3.7-.9-5.5-.3z"/><path d="M8 3.8v8.4"/>',
    copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.4"/><path d="M2.5 10.5v-7A1.5 1.5 0 0 1 4 2h7"/>',
    file: '<path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/>',
    calendar: '<rect x="2.5" y="3.5" width="11" height="10" rx="2"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/>',
    message: '<path d="M2.5 3.5h11v7.5h-6l-3 2.5V11h-2z"/>',
    alert: '<path d="M8 2.4 14 13H2z"/><path d="M8 6.5v3.4M8 11.2v.2"/>',
    eye: '<path d="M1.6 8S4 4 8 4s6.4 4 6.4 4S12 12 8 12 1.6 8 1.6 8z"/><circle cx="8" cy="8" r="1.6"/>',
    edit: '<path d="M9.5 2.8 13.2 6.5 6 13.7H2.3V10z"/><path d="M8.2 4.1 11.9 7.8"/>',
    list: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><circle cx="2.6" cy="4" r=".6" fill="currentColor" stroke="none"/><circle cx="2.6" cy="8" r=".6" fill="currentColor" stroke="none"/><circle cx="2.6" cy="12" r=".6" fill="currentColor" stroke="none"/>',
    layers: '<path d="M8 2.2 14 5.5 8 8.8 2 5.5z"/><path d="M2 8.5 8 11.8l6-3.3"/><path d="M2 11.2 8 14.5l6-3.3"/>',
    code: '<path d="M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4"/>',
    refresh: '<path d="M13 8a5 5 0 1 1-1.4-3.5"/><path d="M13 2.5v3h-3"/>',
    users: '<circle cx="6" cy="5.5" r="2"/><path d="M2.2 13c.3-2.3 1.8-3.6 3.8-3.6S9.5 10.7 9.8 13"/><circle cx="11.4" cy="6.2" r="1.5"/><path d="M10.8 9.7c1.7.1 3 1.3 3.2 3.3"/>',
    plus: '<path d="M8 3v10M3 8h10"/>',
    grip: '<circle cx="5.6" cy="5" r=".7" fill="currentColor" stroke="none"/><circle cx="10.4" cy="5" r=".7" fill="currentColor" stroke="none"/><circle cx="5.6" cy="8" r=".7" fill="currentColor" stroke="none"/><circle cx="10.4" cy="8" r=".7" fill="currentColor" stroke="none"/><circle cx="5.6" cy="11" r=".7" fill="currentColor" stroke="none"/><circle cx="10.4" cy="11" r=".7" fill="currentColor" stroke="none"/>',
    download: '<path d="M8 2.5v8M4.6 7.2 8 10.6l3.4-3.4"/><path d="M3 13h10"/>'
  };
  function icon(name, size) {
    const px = size || 14;
    return '<svg class="ico" width="' + px + '" height="' + px + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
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
    return '<div class="code-card"><div class="code-head"><span class="code-file">' + icon('file', 12) + ' ' + S.escapeHtml(file || 'snippet') + '</span><span class="code-lang">' + S.escapeHtml(lang || 'text') + '</span></div><pre class="code-body"><code>' + hl(code, lang) + '</code></pre></div>';
  }

  /* ---------- persisted state + UI state ---------- */
  function freshCal() {
    const words = {};
    (calibration ? calibration.words : []).forEach(function (w) { words[w.id] = 0; });
    return { done: false, role: '', stack: [], domains: [], goal: '', words: words, probeChoice: null, probeChecked: false, probeOption: null };
  }
  function freshPersisted() {
    return {
      version: 1,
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
    screen: 'desk',
    pathId: null,
    lessonId: null,
    stepIndex: 0,
    choices: {}, fills: {}, orders: {}, build: {}, explain: {}, guided: {}, pushback: {},
    review: { keys: [], total: 0, revealed: false, gradedCount: 0, gotCount: 0, missedCount: 0 },
    calChoice: null,
    generateOpen: false,
    generateDraft: { topic: '', level: 'practitioner', length: '5 lessons · 2–3 hours' },
    customErrors: [],
    customSig: '',
    pending: null,
    pendingTimer: null,
    settingsOpen: false,
    focusSelector: null,
    scrollTable: false,
    scrollToProbe: false,
    scrollFeedback: false,
    title: ''
  };

  function hydrate(saved) {
    if (!saved || typeof saved !== 'object') return;
    const base = freshPersisted();
    if (saved.settings && typeof saved.settings === 'object') {
      if (typeof saved.settings.contentLocale === 'string' && LANGUAGES[saved.settings.contentLocale]) base.settings.contentLocale = saved.settings.contentLocale;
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
      if (typeof saved.cal.probeOption === 'string' && calibration && calibration.probe.options.some(function (o) { return o.id === saved.cal.probeOption; })) cal.probeOption = saved.cal.probeOption;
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
  function voiceShort(key) { return (VOICES[key] ? key : 'mentor').charAt(0).toUpperCase() + (VOICES[key] ? key : 'mentor').slice(1); }
  function settingsLabelText() { return languageLabel(state.settings.contentLocale) + ' · ' + voiceShort(state.settings.voice); }
  function reduceMotion() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function getTrack(trackId) { return tracks.filter(function (t) { return t.id === trackId; })[0] || null; }
  function getBridgeLesson() { return calibration && calibration.bridgeLesson ? calibration.bridgeLesson : null; }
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
  function hasStarted(track) {
    return doneCount(track) > 0 || Object.keys(state.stepByLesson).some(function (k) { return k.indexOf(track.id + '::') === 0; });
  }
  function stepsFor(lesson) {
    const steps = [{ type: 'intro', id: 'why', label: 'Why', title: 'Why this matters' }];
    (lesson.blocks || []).forEach(function (b) { steps.push(b); });
    const done = lesson.done || {};
    steps.push({ type: 'done', id: 'done', label: 'Done', title: done.title || lesson.title || 'Done', body: done.body || '', takeaways: done.takeaways || [] });
    return steps;
  }
  function stepLabel(step) {
    if (step.type === 'intro') return 'Why';
    if (step.type === 'done') return 'Done';
    if (step.type === 'theory') return step.label || 'Mental model';
    const map = { scenario: 'Scenario', predict: 'Predict', diagnose: 'Diagnose', order: 'Order', fill: 'Fill in', build: 'Write', explain: 'Explain', guided: 'Try locally', pushback: 'At the table' };
    return step.label || map[step.kind] || 'Practice';
  }
  function labHeading(step) {
    if (step.title) return step.title;
    const map = { scenario: 'Make the call', predict: 'Predict the outcome', diagnose: 'Diagnose it', order: 'Put it in order', fill: 'Fill in the blanks', build: 'Write it', explain: 'Explain it in your own words', guided: 'Try it on your machine', pushback: 'At the table' };
    return map[step.kind] || 'Practice';
  }
  function stepTitle(step, lesson) {
    if (step.type === 'intro') return 'Why this matters';
    if (step.type === 'done') return step.title || (lesson.done && lesson.done.title) || 'Done';
    if (step.type === 'theory') return step.title;
    return labHeading(step);
  }
  function profileForCal() {
    if (!calibration) return { words: [], solid: [], gaps: [], checkFirst: [], bridge: null };
    return S.computeProfile(state.cal, calibration);
  }
  /* Live calibration view: computeProfile() words with display statuses, where an unchecked probe at target reads "to check". */
  function liveProfile() {
    const p = profileForCal();
    const words = p.words.map(function (w) { return Object.assign({}, w, { status: S.profileWordStatus(w, state.cal) }); });
    const solid = words.filter(function (w) { return w.status.cls === 'solid'; });
    const gaps = words.filter(function (w) { return w.status.cls === 'gap'; });
    const toCheck = words.filter(function (w) { return w.status.cls === 'shaky' || w.status.cls === 'pending'; });
    return { words: words, solid: solid, gaps: gaps, toCheck: toCheck, bridge: p.bridge, raw: p };
  }
  function bridgeInfo() {
    const lesson = getBridgeLesson();
    const track = getTrack('devops-for-developers');
    if (!lesson || !track || !calibration || !state.cal.done) return null;
    const profile = profileForCal();
    if (!profile.bridge) return null;
    return { lesson: lesson, track: track, word: profile.bridge, done: isLessonDone(track.id, lesson.id) };
  }
  function isAdjusted(track) { const b = bridgeInfo(); return !!b && track.id === b.track.id; }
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
  function allReviewEntries() {
    const out = [];
    Object.keys(state.reviewItems).forEach(function (key) {
      const item = state.reviewItems[key];
      const card = findCard(key);
      if (card && item && typeof item.dueAt === 'number') out.push({ key: key, item: item, card: card });
    });
    return out;
  }
  function dueEntries() {
    const now = Date.now();
    return allReviewEntries().filter(function (x) { return x.item.dueAt <= now; }).sort(function (a, b) { return a.item.dueAt - b.item.dueAt; });
  }
  function dueCount() { return dueEntries().length; }
  function relativeDue(dueAt) {
    const diff = dueAt - Date.now();
    if (diff <= 0) return 'due today';
    const days = Math.ceil(diff / S.DAY_MS);
    if (days <= 1) return 'tomorrow';
    return 'in ' + days + ' days';
  }
  function activeTrack() {
    let best = null;
    let bestStamp = -1;
    tracks.forEach(function (t) {
      let stamp = -1;
      Object.keys(state.lessonDone).forEach(function (k) {
        if (k.indexOf(t.id + '::') !== 0) return;
        const v = Number(state.lessonDone[k]) || 0;
        if (v > stamp) stamp = v;
      });
      if (stamp > bestStamp && stamp >= 0) { bestStamp = stamp; best = t; }
    });
    if (best) return best;
    const started = tracks.filter(function (t) { return hasStarted(t); })[0];
    if (started) return started;
    return curatedTracks[0] || tracks[0] || null;
  }
  function todayPlan() {
    const bridge = bridgeInfo();
    if (bridge && !bridge.done) {
      const key = lessonKey(bridge.track.id, bridge.lesson.id);
      const started = Number.isInteger(state.stepByLesson[key]) && state.stepByLesson[key] > 0;
      return {
        kind: 'bridge', track: bridge.track, lesson: bridge.lesson,
        eyebrow: 'Next up · Bridge card',
        title: bridge.lesson.title,
        meta: [bridge.track.title, 'Bridge card', fmtMinutes(bridge.lesson.minutes)],
        copy: plainMd(bridge.lesson.why.summary || bridge.lesson.objective),
        done: doneCount(bridge.track), total: bridge.track.lessons.length,
        primaryLabel: (started ? 'Continue' : 'Start') + ' the ' + bridge.lesson.minutes + '-min card',
        primaryAction: 'open-bridge', primaryAttrs: ''
      };
    }
    const track = activeTrack();
    if (!track) return null;
    const total = track.lessons.length;
    const done = doneCount(track);
    if (done >= total) {
      const hasDue = dueCount() > 0;
      return {
        kind: 'complete', track: track, lesson: track.lessons[0],
        eyebrow: 'Path complete',
        title: track.title,
        meta: [total + ' lesson' + (total === 1 ? '' : 's'), fmtMinutes(track.minutes)],
        copy: 'Every lesson on this path is done. Review keeps the ideas warm, or pick another path below.',
        done: done, total: total,
        primaryLabel: hasDue ? 'Open review' : 'Open path',
        primaryAction: hasDue ? 'go-review' : 'open-path',
        primaryAttrs: hasDue ? '' : ' data-track="' + esc(track.id) + '"'
      };
    }
    const next = firstIncompleteLesson(track);
    const started = hasStarted(track);
    const idx = track.lessons.indexOf(next);
    return {
      kind: 'lesson', track: track, lesson: next,
      eyebrow: started ? 'Next up' : 'Start here',
      title: next.title,
      meta: [track.title, 'Lesson ' + String(idx + 1).padStart(2, '0'), fmtMinutes(next.minutes)],
      copy: next.objective,
      done: done, total: total,
      primaryLabel: started ? 'Continue lesson' : 'Start lesson',
      primaryAction: 'continue-lesson',
      primaryAttrs: ' data-track="' + esc(track.id) + '" data-lesson="' + esc(next.id) + '"'
    };
  }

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
    if (ui.screen === 'desk') render({ keepScroll: true });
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
        if (ui.screen === 'desk') render({ keepScroll: true });
        return;
      }
      const before = ui.customSig;
      await loadCustomTracks();
      if (ui.customSig !== before || ui.customSig !== baseline || ui.customErrors.length) {
        const changed = ui.customSig !== baseline;
        if (!changed) return;
        stopGenerationPolling();
        if (ui.screen === 'desk') render({ keepScroll: true });
        showToast(ui.customErrors.length ? 'A custom path needs a fix — see Desk.' : 'New path added to your library.');
      }
    }, 2500);
  }

  /* ---------- chrome, title, header ---------- */
  function cut(text, max) { const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim(); return s.length <= max ? s : s.slice(0, Math.max(0, max - 1)).trimEnd() + '…'; }
  function updateChrome() {
    let title = 'Lume';
    if (ui.screen === 'path' && getTrack(ui.pathId)) title = 'Lume — ' + getTrack(ui.pathId).title;
    else if (ui.screen === 'lesson') { const lesson = getCurrentLesson(); if (lesson) title = 'Lume — ' + lesson.title; }
    else if (ui.screen === 'review') title = 'Lume — Review';
    else if (ui.screen === 'profile') title = 'Lume — Profile';
    else if (ui.screen === 'calibrate') title = 'Lume — Calibration';
    title = cut(title, 60);
    if (title !== ui.title) { ui.title = title; request('surface.setTitle', { title: title }); }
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
  function lumeHead(active) {
    const due = dueCount();
    const tabs = [['desk', 'Desk'], ['review', 'Review'], ['profile', 'Profile']];
    const nav = tabs.map(function (t) {
      return '<button class="lume-tab" type="button" data-action="go-' + t[0] + '"' + (active === t[0] ? ' aria-current="page"' : '') + '>' + t[1] + (t[0] === 'review' && due > 0 ? '<span class="count">' + due + '</span>' : '') + '</button>';
    }).join('');
    const popover = ui.settingsOpen
      ? '<div class="popover" id="lume-settings" role="dialog" aria-label="Lume preferences">' +
          '<div class="pop-title">Lume preferences</div>' +
          '<div class="pop-field"><label for="setLang">Content language</label><select id="setLang" class="ui-select" data-field="language">' +
            Object.keys(LANGUAGES).map(function (code) { return '<option value="' + code + '"' + (state.settings.contentLocale === code ? ' selected' : '') + '>' + LANGUAGES[code] + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="pop-field"><label for="setVoice">Tutor voice</label><select id="setVoice" class="ui-select" data-field="voice">' +
            Object.keys(VOICES).map(function (key) { return '<option value="' + key + '"' + (state.settings.voice === key ? ' selected' : '') + '>' + VOICES[key] + '</option>'; }).join('') +
          '</select></div>' +
          '<p class="pop-note">Content language applies to generated paths and the Lume chat; tutor voice travels with every attached context.</p>' +
        '</div>'
      : '';
    return '<header class="lume-head">' +
      '<div class="wordmark"><i class="lume-dot"></i> Lume</div>' +
      '<nav class="lume-tabs" aria-label="Lume sections">' + nav + '</nav>' +
      '<span class="spacer"></span>' +
      '<div class="settings-wrap">' +
        '<button class="settings-btn" type="button" data-action="toggle-settings" aria-expanded="' + (ui.settingsOpen ? 'true' : 'false') + '" aria-haspopup="dialog" aria-controls="lume-settings"><span id="settingsLabel">' + esc(settingsLabelText()) + '</span>' + icon('chevronDown', 12) + '</button>' +
        popover +
      '</div>' +
    '</header>';
  }

  /* ---------- navigation ---------- */
  function goDesk() { ui.screen = 'desk'; ui.settingsOpen = false; render(); }
  function goReview() {
    const due = dueEntries();
    ui.review = { keys: due.map(function (x) { return x.key; }), total: due.length, revealed: false, gradedCount: 0, gotCount: 0, missedCount: 0 };
    ui.screen = 'review';
    ui.settingsOpen = false;
    render();
  }
  function preferBridgeTrack() {
    if (getTrack('devops-for-developers')) ui.pathId = 'devops-for-developers';
  }
  function goCalibrate() {
    if (!calibration) return;
    preferBridgeTrack();
    ui.screen = 'calibrate';
    ui.settingsOpen = false;
    render();
  }
  function goProfile() {
    if (!state.cal.done) { goCalibrate(); return; }
    preferBridgeTrack();
    ui.screen = 'profile';
    ui.settingsOpen = false;
    render();
  }
  function openPath(trackId) {
    const track = getTrack(trackId);
    if (!track) return;
    ui.pathId = track.id;
    ui.screen = 'path';
    ui.settingsOpen = false;
    render();
  }
  function openLesson(trackId, lessonId, options) {
    const track = getTrack(trackId);
    const lesson = track ? track.lessons.filter(function (l) { return l.id === lessonId; })[0] : null;
    if (!track || !lesson) return;
    ui.pathId = track.id;
    ui.lessonId = lesson.id;
    ui.screen = 'lesson';
    ui.settingsOpen = false;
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
    ui.pathId = 'devops-for-developers';
    ui.lessonId = 'service-account';
    ui.screen = 'lesson';
    ui.settingsOpen = false;
    const key = lessonKey('devops-for-developers', 'service-account');
    let index = typeof stepIndex === 'number' ? stepIndex : (Number.isInteger(state.stepByLesson[key]) ? state.stepByLesson[key] : 0);
    const steps = stepsFor(bridge);
    ui.stepIndex = Math.min(Math.max(0, index), steps.length - 1);
    render();
  }
  function continueTrack(trackId) {
    const track = getTrack(trackId);
    if (!track) return;
    if (doneCount(track) >= track.lessons.length) { openLesson(track.id, track.lessons[0].id, { step: 0 }); return; }
    openLesson(track.id, firstIncompleteLesson(track).id);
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
  function startTableFromProfile() {
    const bridge = getBridgeLesson();
    const track = getTrack('devops-for-developers');
    if (!bridge || !track) return;
    const steps = stepsFor(bridge);
    const idx = steps.findIndex(function (s) { return s.type === 'lab' && s.kind === 'pushback'; });
    if (idx < 0) return;
    const step = steps[idx];
    const key = lessonKey('devops-for-developers', 'service-account') + '::' + step.id;
    const res = state.results[key];
    if (res && res.status === 'passed') {
      delete state.results[key];
      delete ui.pushback[key];
      persist();
    }
    openBridge(idx);
  }

  /* ---------- render shell ---------- */
  function renderScreen() {
    switch (ui.screen) {
      case 'path': return renderPath();
      case 'lesson': return renderLesson();
      case 'review': return renderReview();
      case 'profile': return renderProfile();
      case 'calibrate': return renderCalibrate();
      case 'desk': default: return renderDesk();
    }
  }
  function captureScroll() {
    const out = {};
    view.querySelectorAll('[data-scroll]').forEach(function (el) { out[el.dataset.scroll] = el.scrollTop; });
    return out;
  }
  function render(options) {
    options = options || {};
    const reset = !options.keepScroll;
    const saved = reset ? {} : captureScroll();
    view.innerHTML = renderScreen();
    renderModal();
    updateChrome();
    view.querySelectorAll('[data-scroll]').forEach(function (el) {
      const key = el.dataset.scroll;
      el.scrollTop = reset ? 0 : (saved[key] != null ? saved[key] : 0);
    });
    if (ui.scrollTable) {
      ui.scrollTable = false;
      const target = view.querySelector('#replyBox') || view.querySelector('.debrief');
      if (target) target.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
    if (ui.scrollToProbe) {
      ui.scrollToProbe = false;
      const probe = view.querySelector('#probeCard');
      if (probe) {
        probe.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
        ui.focusSelector = '#probeCard';
      }
    }
    if (ui.scrollFeedback) {
      ui.scrollFeedback = false;
      const fb = view.querySelector('#sitFeedback');
      if (fb) fb.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
    // On navigation, drop focus from the clicked control so keyboard shortcuts (Review Space / 1 / 2) act on the new screen.
    if (reset && !ui.focusSelector && document.activeElement && document.activeElement !== document.body && view.contains(document.activeElement)) {
      try { document.activeElement.blur(); } catch (e) { /* ignore */ }
    }
    bindReviewDrag();
    applyFocus();
  }
  function selectorFor(el) {
    if (!el || !el.dataset || !el.dataset.action) return '';
    const keys = ['track', 'lesson', 'step', 'lab', 'option', 'id', 'value', 'word', 'level', 'grade'];
    let sel = '[data-action="' + el.dataset.action + '"]';
    keys.forEach(function (k) { if (el.dataset[k] !== undefined) sel += '[data-' + k + '="' + String(el.dataset[k]).replace(/"/g, '\\"') + '"]'; });
    return sel;
  }
  function applyFocus() {
    const sel = ui.focusSelector;
    ui.focusSelector = null;
    if (!sel) return;
    let el = null;
    try { el = view.querySelector(sel); } catch (e) { el = null; }
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { /* ignore */ } }
    if (el.tagName === 'TEXTAREA' && el.dataset.field === 'build') {
      try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) { /* ignore */ }
    }
  }
  function trapFocus(event, rootSel) {
    const root = modalRoot.querySelector(rootSel);
    if (!root) return;
    const els = Array.prototype.slice.call(root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(function (el) { return !el.disabled && el.offsetParent !== null; });
    if (!els.length) return;
    const first = els[0];
    const last = els[els.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  /* ---------- Desk ---------- */
  function trackNotches(track) {
    const next = firstIncompleteLesson(track);
    const started = hasStarted(track);
    return track.lessons.map(function (l) {
      let cls = '';
      if (isLessonDone(track.id, l.id)) cls = 'done';
      else if (started && next && next.id === l.id) cls = 'current';
      return '<i class="' + cls + '"></i>';
    }).join('');
  }
  function pathRowHtml(track, idx) {
    const total = track.lessons.length;
    const done = doneCount(track);
    const started = hasStarted(track);
    const bridge = isAdjusted(track) ? bridgeInfo() : null;
    const statusMeta = started
      ? done + ' of ' + total + ' done' + (bridge ? (bridge.done ? ' · bridge done' : ' · bridge ready') : '')
      : (bridge ? (bridge.done ? 'Bridge card done' : 'Bridge card ready') : 'Not started');
    const flags = (track.source === 'generated' ? '<span class="path-tag">Generated</span>' : '')
      + (bridge ? '<span class="path-dot-amber" role="img" aria-label="Adjusted for you" title="Adjusted for you — ' + (bridge.done ? 'bridge card done' : 'bridge card before Lesson 5') + '"></span>' : '');
    return '<button class="path-row" type="button" data-action="open-path" data-track="' + esc(track.id) + '">' +
      '<span class="path-num">' + String(idx + 1).padStart(2, '0') + '</span>' +
      '<span class="path-main"><span class="path-title-line"><span class="path-title">' + esc(track.title) + '</span>' + flags + '</span>' +
      '<span class="path-sum">' + esc(track.summary) + '</span></span>' +
      '<span class="path-side"><span class="path-meta">' + total + ' lesson' + (total === 1 ? '' : 's') + ' · ' + fmtMinutes(track.minutes) + '</span>' +
      (started ? '<span class="notches" aria-hidden="true">' + trackNotches(track) + '</span>' : '') +
      '<span class="path-meta path-state-meta">' + esc(statusMeta) + '</span></span>' +
      '<span class="path-chev">' + icon('arrowRight', 13) + '</span>' +
      '</button>';
  }
  function deskSideHtml() {
    const due = dueCount();
    const entries = allReviewEntries();
    const upcoming = entries.filter(function (x) { return x.item.dueAt > Date.now(); }).sort(function (a, b) { return a.item.dueAt - b.item.dueAt; });
    const live = liveProfile();
    const bridge = bridgeInfo();
    let reviewCopy;
    if (due === 0) {
      reviewCopy = upcoming.length
        ? 'Cards scheduled on the 1 / 3 / 7 / 21-day ladder appear here when due. Next ' + relativeDue(upcoming[0].item.dueAt) + '.'
        : 'Nothing scheduled yet. Finish a lesson and its retrieval cards land here on the 1 / 3 / 7 / 21-day ladder.';
    } else {
      reviewCopy = 'Recall ' + due + ' card' + (due === 1 ? '' : 's') + ' from finished lessons — about a minute.';
    }
    let profileBlock;
    if (!state.cal.done) {
      profileBlock = '<section class="side-block">' +
        '<div class="eyebrow"><span class="dot amber"></span> Profile</div>' +
        '<h2>Calibrate your path</h2>' +
        '<p>Five words, one quick check. Lume uses it to skip what you know and point at the one gap worth closing.</p>' +
        '<button class="btn secondary sm" type="button" data-action="calibrate">' + icon('sparkles', 12) + ' Calibrate my path</button>' +
        '</section>';
    } else {
      const p = profileForCal();
      const head = bridge ? (bridge.done ? 'Bridge card done' : 'One gap to bridge') : (p.checkFirst.length ? 'One claim to check' : 'At target on these words');
      const parts = live.solid.length + ' solid · ' + live.gaps.length + ' gap' + (live.gaps.length === 1 ? '' : 's') + (live.toCheck.length ? ' · ' + live.toCheck.length + ' to check' : '');
      let next;
      if (bridge) next = ' Next: ' + esc(bridge.lesson.title) + ' · ' + bridge.lesson.minutes + ' min' + (bridge.done ? ' (done).' : '.');
      else if (p.checkFirst.length) next = ' Check: ' + esc(p.checkFirst[0].term) + '.';
      else next = ' Nothing to bridge right now.';
      profileBlock = '<section class="side-block">' +
        '<div class="eyebrow"><span class="dot amber"></span> Profile</div>' +
        '<h2>' + esc(head) + '</h2>' +
        '<p>' + esc(parts) + '.' + next + '</p>' +
        '<button class="link-quiet link-accent" type="button" data-action="go-profile">Open profile ' + icon('arrowRight', 12) + '</button>' +
        '</section>';
    }
    return '<aside class="desk-side" aria-label="Desk notes">' +
      '<section class="side-block">' +
        '<div class="eyebrow"><span class="dot blue"></span> Review</div>' +
        '<h2>' + (due === 0 ? 'Clear for today' : due + ' card' + (due === 1 ? '' : 's') + ' due today') + '</h2>' +
        '<p>' + esc(reviewCopy) + '</p>' +
        '<button class="btn secondary sm" type="button" data-action="go-review">Open review ' + icon('arrowRight', 12) + '</button>' +
      '</section>' +
      profileBlock +
      '<section class="side-block">' +
        '<div class="eyebrow"><span class="dot"></span> On request</div>' +
        '<h2>Generate a path</h2>' +
        '<p>Give the tutor a topic, your level and a couple of hours. It writes a new path into this repository in the same format.</p>' +
        '<button class="btn secondary sm" type="button" data-action="open-generate">' + icon('sparkles', 12) + ' Describe a path…</button>' +
        '<div class="side-note">Saved under <code>.lantern/lume/tracks/custom/</code></div>' +
      '</section>' +
      '<p class="local-note">' + icon('lock', 12) + '<span>Progress lives in this repository. Nothing leaves your machine. <button class="link-quiet" type="button" data-action="refresh-library">Refresh library</button></span></p>' +
      '</aside>';
  }
  function renderDesk() {
    const plan = todayPlan();
    const rows = tracks.map(pathRowHtml).join('');
    const bridge = bridgeInfo();
    const secMeta = curatedTracks.length + ' curated' + (customTracks.length ? ' · ' + customTracks.length + ' generated' : '') + (bridge ? ' · one adjusted for you' : '');
    const pending = ui.pending
      ? '<div class="pending-note">' + icon('sparkles', 13) + '<span><b>Waiting for the tutor.</b> A brief for <code>track-author</code> is in the Lume chat. Send it there; when the new path lands in <code>.lantern/lume/tracks/custom/</code>, Desk picks it up by itself.</span></div>'
      : '';
    const errors = ui.customErrors;
    const warn = errors.length
      ? '<div class="custom-warn" role="alert"><div class="warn-title">' + icon('alert', 13) + ' A custom path needs a fix</div>' +
          errors.map(function (e) { return '<div class="warn-line"><code>' + esc(e.path) + '</code> — ' + esc(e.message) + '</div>'; }).join('') +
          '<p class="warn-note">Fix the file under <code>.lantern/lume/tracks/custom/</code> and press Refresh library.</p></div>'
      : '';
    let today = '';
    if (plan) {
      today = '<section class="today" aria-labelledby="today-title">' +
        '<div class="today-top"><div>' +
          '<div class="eyebrow"><span class="dot amber"></span> ' + esc(plan.eyebrow) + '</div>' +
          '<h2 id="today-title">' + esc(plan.title) + '</h2>' +
          '<div class="today-meta">' + plan.meta.map(function (m) { return '<span>' + esc(m) + '</span>'; }).join('<span aria-hidden="true">·</span>') + '</div>' +
        '</div><div class="today-progress"><span class="notches" aria-hidden="true">' + trackNotches(plan.track) + '</span><span class="notch-label">' + plan.done + ' of ' + plan.total + ' done</span></div></div>' +
        '<p>' + esc(plan.copy) + '</p>' +
        '<div class="today-actions">' +
          '<button class="btn primary" type="button" data-action="' + plan.primaryAction + '"' + plan.primaryAttrs + '>' + icon('play', 12) + ' ' + esc(plan.primaryLabel) + '</button>' +
          '<button class="btn ghost" type="button" data-action="open-path" data-track="' + esc(plan.track.id) + '">Path overview</button>' +
        '</div></section>';
    }
    return lumeHead('desk') +
      '<div class="desk" data-scroll="screen"><div class="desk-inner">' +
      '<header class="desk-hero"><div class="eyebrow"><span class="dot amber"></span> Lume · Desk</div><h1>A practice takes an afternoon.</h1><p>Short paths mix just enough theory with work at the bench. Pick one up and leave with something you can use on Monday.</p></header>' +
      '<div class="desk-grid"><div class="desk-main">' + today + pending + warn +
      '<div class="section-head"><h2>Paths</h2><span class="sec-meta">' + esc(secMeta) + '</span></div>' +
      '<div class="path-rows">' + rows + '</div></div>' + deskSideHtml() + '</div>' +
      '</div></div>';
  }

  /* ---------- Path overview ---------- */
  function lessonStatus(track, lesson) {
    if (isLessonDone(track.id, lesson.id)) return 'done';
    const next = firstIncompleteLesson(track);
    return next && next.id === lesson.id ? 'current' : 'todo';
  }
  function bridgeRowHtml(bridge) {
    return '<li class="syl-row bridge' + (bridge.done ? ' done' : '') + '"><button class="syl-btn" type="button" data-action="open-bridge">' +
      '<span class="syl-n">→</span><span class="syl-main"><span class="syl-title">Bridge card · ' + esc(bridge.lesson.title) + '</span>' +
      '<span class="syl-sub">' + bridge.lesson.minutes + ' min · before Lesson 5 · ' + (bridge.done ? 'Done' : 'fits your profile') + '</span></span>' +
      '<span class="syl-state">' + (bridge.done ? icon('check', 13) : icon('arrowRight', 13)) + '</span></button></li>';
  }
  function renderPath() {
    const track = getTrack(ui.pathId);
    if (!track) { ui.screen = 'desk'; return renderDesk(); }
    const done = doneCount(track);
    const total = track.lessons.length;
    const allDone = done >= total;
    const next = firstIncompleteLesson(track);
    const bridge = bridgeInfo();
    const showBridge = !!bridge && track.id === bridge.track.id;
    const primaryLabel = allDone ? 'Review path' : (done > 0 ? 'Continue lesson' : 'Start lesson 1');
    const items = [];
    const insertAt = Math.min(4, total);
    track.lessons.forEach(function (lesson, idx) {
      if (showBridge && idx === insertAt) items.push(bridgeRowHtml(bridge));
      const st = lessonStatus(track, lesson);
      const sub = lesson.minutes + ' min' + (st === 'done' ? ' · Done' : st === 'current' ? ' · In progress' : '');
      const stateIcon = st === 'done' ? icon('check', 13) : (st === 'current' ? '<span class="dot blue"></span>' : '');
      items.push('<li class="syl-row ' + st + '"><button class="syl-btn" type="button" data-action="open-lesson" data-track="' + esc(track.id) + '" data-lesson="' + esc(lesson.id) + '">' +
        '<span class="syl-n">' + String(idx + 1).padStart(2, '0') + '</span>' +
        '<span class="syl-main"><span class="syl-title">' + esc(lesson.title) + '</span><span class="syl-sub">' + sub + '</span></span>' +
        '<span class="syl-state">' + stateIcon + '</span></button></li>');
    });
    if (showBridge && insertAt >= total) items.push(bridgeRowHtml(bridge));
    const adjust = showBridge
      ? '<div class="path-adjust">' + icon('sparkles', 13) + '<span><b>Adjusted for you.</b> The ' + bridge.lesson.minutes + '-minute ' + esc(bridge.lesson.title) + ' card sits before Lesson 5.' + (bridge.done ? ' Done.' : '') + '</span>' +
        '<span class="path-adjust-actions"><button class="link-quiet link-accent" type="button" data-action="open-bridge">' + (bridge.done ? 'Replay the bridge card' : 'Open bridge card') + ' ' + icon('arrowRight', 12) + '</button>' +
        '<button class="link-quiet" type="button" data-action="go-profile">View profile</button></span></div>'
      : '';
    const nextNote = allDone ? 'All lessons done. Review keeps the ideas warm.' : (hasStarted(track) ? 'Next up: ' : 'Start with ') + esc(next.title) + ' · ' + next.minutes + ' min.';
    return lumeHead('desk') +
      '<div class="path" data-scroll="screen"><div class="path-inner">' +
      '<button class="back-quiet" type="button" data-action="go-desk">' + icon('arrowLeft', 13) + ' Desk</button>' +
      '<div class="path-hero"><div class="path-hero-main">' +
        '<div class="eyebrow"><span class="dot amber"></span> ' + (track.source === 'generated' ? 'Generated path' : 'Curated path') + ' · ' + esc(DOMAIN_LABELS[track.domain] || 'Other') + '</div>' +
        '<h1>' + esc(track.title) + '</h1><p class="path-lede">' + esc(track.summary) + '</p>' +
        '<div class="path-meta"><span>' + icon('book', 12) + ' ' + total + ' lesson' + (total === 1 ? '' : 's') + '</span><span>' + icon('clock', 12) + ' ' + fmtMinutes(track.minutes) + '</span><span>' + icon('layers', 12) + ' ' + (track.level === 'starter' ? 'Starter' : 'Practitioner') + '</span></div>' +
      '</div><div class="path-hero-actions"><button class="btn primary lg" type="button" data-action="continue-track" data-track="' + esc(track.id) + '">' + icon('play', 12) + ' ' + primaryLabel + '</button></div></div>' +
      '<div class="path-progressline"><span class="notches" aria-hidden="true">' + trackNotches(track) + '</span><span class="notch-label">' + done + ' of ' + total + ' done</span></div>' +
      adjust +
      '<div class="path-grid"><div class="path-main">' +
        '<section class="prose-section"><div class="eyebrow"><span class="dot amber"></span> Why this path</div><div class="why-text">' + rich(track.why.summary) + '</div></section>' +
        '<section class="prose-section"><div class="eyebrow"><span class="dot"></span> When you don’t need it</div><ul>' + track.why.whenNot.map(function (x) { return '<li>' + icon('x', 12) + '<span>' + esc(x) + '</span></li>'; }).join('') + '</ul></section>' +
        '<section class="prose-section"><div class="eyebrow"><span class="dot blue"></span> Syllabus</div><div class="syllabus-list"><ol class="syllabus">' + items.join('') + '</ol></div></section>' +
      '</div><aside class="path-side">' +
        '<section class="side-block"><div class="eyebrow">What you’ll be able to do</div><ul class="tick-list">' + track.outcomes.map(function (x) { return '<li>' + icon('check', 12) + '<span>' + esc(x) + '</span></li>'; }).join('') + '</ul></section>' +
        '<section class="side-block"><div class="eyebrow">Your progress</div><div class="mini-dots" aria-hidden="true">' + trackNotches(track) + '</div><p class="side-note-copy">' + nextNote + '</p></section>' +
      '</aside></div>' +
      '</div></div>';
  }

  /* ---------- Sitting: lesson runner ---------- */
  function currentContext() {
    const track = getTrack(ui.pathId);
    const lesson = getCurrentLesson();
    if (!track || !lesson) return null;
    const steps = stepsFor(lesson);
    const i = Math.min(Math.max(0, ui.stepIndex || 0), steps.length - 1);
    return { track: track, lesson: lesson, steps: steps, i: i, step: steps[i], key: lessonKey(track.id, ui.lessonId), bridge: ui.lessonId === 'service-account' };
  }
  function keyForLab(labId) { return ui.pathId + '::' + ui.lessonId + '::' + labId; }
  function findLabStep(labId) {
    const ctx = currentContext();
    if (!ctx) return null;
    const step = ctx.lesson.blocks.filter(function (b) { return b.id === labId; })[0];
    if (!step) return null;
    return { track: ctx.track, lesson: ctx.lesson, step: step, key: keyForLab(step.id) };
  }
  function renderLesson() {
    const ctx = currentContext();
    if (!ctx) { ui.screen = 'desk'; return renderDesk(); }
    if (ctx.step.type === 'lab' && ctx.step.kind === 'pushback') return renderTableScene(ctx);
    return renderSitting(ctx);
  }
  function feedback(kind, title, bodyHtml, id) {
    const cls = kind === 'ok' ? 'ok' : kind === 'bad' ? 'bad' : 'info';
    const ico = kind === 'ok' ? icon('check', 13) : kind === 'bad' ? icon('x', 13) : icon('target', 13);
    return '<div class="feedback ' + cls + '" id="' + (id || 'sitFeedback') + '"><div class="fb-title">' + ico + ' ' + esc(title) + '</div>' + bodyHtml + '</div>';
  }
  function layersVisual(step) {
    const code = step && step.example && step.example.code ? step.example.code : '';
    const lines = code.split('\n').filter(function (l) { return l.trim(); });
    if (!lines.length) return '';
    let breakAt = -1;
    for (let i = 0; i < lines.length; i += 1) if (/^COPY\s+\./.test(lines[i].trim())) { breakAt = i; break; }
    if (breakAt < 0) breakAt = Math.max(0, lines.length - 3);
    const before = lines.map(function (r) { return '<div class="layer-row cached"><span class="lcode">' + esc(r) + '</span><span class="lstate">cached</span></div>'; }).join('');
    const after = lines.map(function (r, i) { return i >= breakAt ? '<div class="layer-row break"><span class="lcode">' + esc(r) + '</span><span class="lstate">rebuilt</span></div>' : '<div class="layer-row cached"><span class="lcode">' + esc(r) + '</span><span class="lstate">cached</span></div>'; }).join('');
    return '<div class="layers-grid"><div class="layers-card"><div class="layers-head">Before the edit</div>' + before + '</div><div class="layers-card"><div class="layers-head">After editing src/server.js</div>' + after + '</div></div>';
  }
  function serviceAccountVisual() {
    return '<div class="sa-vis"><div class="sa-vis-title">' + icon('users', 13) + ' Two kinds of identity, one question</div>' +
      '<div class="sa-vis-row"><span class="sa-vis-tag human">Human</span><span class="sa-vis-line">logs in with password + MFA</span><span class="sa-vis-side">a person</span></div>' +
      '<div class="sa-vis-row"><span class="sa-vis-tag workload">Workload</span><span class="sa-vis-line">runs as a service account</span><span class="sa-vis-side">a pod, a pipeline, a job</span></div>' +
      '<div class="sa-vis-foot">' + icon('alert', 13) + ' When a call fails with 401 or 403, ask: <b>which identity is calling, and who rotates it?</b></div></div>';
  }
  function normalizeAnswer(value) { return String(value == null ? '' : value).trim().toLowerCase(); }
  function blankCorrect(blank, value) { const norm = normalizeAnswer(value); return blank.answers.some(function (a) { return normalizeAnswer(a) === norm; }); }
  function getFillValues(key, res) {
    const values = {};
    if (res && res.values && typeof res.values === 'object') Object.keys(res.values).forEach(function (k) { values[k] = res.values[k]; });
    if (ui.fills[key]) Object.keys(ui.fills[key]).forEach(function (k) { values[k] = ui.fills[key][k]; });
    return values;
  }
  function getBuildText(step, key) {
    const res = state.results[key];
    if (ui.build[key] !== undefined) return ui.build[key];
    if (res && typeof res.text === 'string') return res.text;
    return step.starter || '';
  }
  function orderStateFor(step, key) {
    const res = state.results[key];
    if (!ui.orders[key]) {
      if (res && Array.isArray(res.answer) && res.answer.every(function (id) { return step.lines.some(function (l) { return l.id === id; }); })) ui.orders[key] = { answer: res.answer.slice() };
      else ui.orders[key] = { answer: [] };
    }
    return ui.orders[key];
  }
  function choicePlate(step, key) {
    const res = state.results[key];
    const chosen = ui.choices[key] || (res && res.choice) || null;
    const code = step.code ? codeCard(step.code.file, step.code.language, step.code.code) : '';
    const options = step.options.map(function (o) {
      let cls = 'option';
      if (res && res.choice === o.id) cls += res.status === 'passed' ? ' correct' : ' wrong';
      const mark = res && res.choice === o.id ? icon(res.status === 'passed' ? 'check' : 'x', 11) : (chosen === o.id ? '<span class="fill-dot"></span>' : '');
      return '<button type="button" class="' + cls + '" data-action="option" data-lab="' + esc(step.id) + '" data-option="' + esc(o.id) + '" role="radio" aria-checked="' + (chosen === o.id) + '"><span class="radio">' + mark + '</span><span>' + inlineMd(o.text) + '</span></button>';
    }).join('');
    let fb = '';
    if (res) {
      const opt = step.options.filter(function (o) { return o.id === res.choice; })[0];
      if (res.status === 'passed') fb = feedback('ok', 'Correct', rich(step.explanation || ''));
      else fb = feedback('bad', 'Not quite', (opt && opt.reason ? '<p>' + inlineMd(opt.reason) + '</p>' : '') + '<p>Pick another option and check again.</p>');
    }
    return code + '<div class="options" role="radiogroup" aria-label="Answer options">' + options + '</div>' + fb;
  }
  function fillPlate(step, key) {
    const res = state.results[key];
    const vals = getFillValues(key, res);
    const passed = !!(res && res.status === 'passed');
    const parts = step.template.split(/(\{\{[a-z0-9-]+\}\})/g).map(function (part) {
      const m = part.match(/^\{\{([a-z0-9-]+)\}\}$/);
      if (!m) return esc(part);
      const blank = step.blanks.filter(function (b) { return b.id === m[1]; })[0];
      if (!blank) return '';
      const val = vals[blank.id] || '';
      let cls = 'blank';
      if (res) cls += blankCorrect(blank, val) ? ' ok' : ' bad';
      const width = 'calc(' + Math.max(blank.size || 10, (blank.placeholder || '').length) + 'ch + 22px)';
      return '<input class="' + cls + '" type="text" data-field="fill" data-lab="' + esc(step.id) + '" data-blank="' + esc(blank.id) + '" value="' + esc(val) + '" placeholder="' + esc(blank.placeholder || '') + '" style="width:' + width + '" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="' + esc(blank.placeholder || blank.id) + '"' + (passed ? ' readonly' : '') + '>';
    }).join('');
    let fb = '';
    if (res) {
      if (passed) fb = feedback('ok', 'Correct', rich(step.explanation || ''));
      else {
        const wrong = step.blanks.filter(function (b) { return !blankCorrect(b, vals[b.id] || ''); }).length;
        fb = feedback('bad', 'Not quite', '<p>' + wrong + ' of ' + step.blanks.length + ' blanks still need another look. Edit the highlighted gaps and check again.</p>');
      }
    }
    return '<div class="code-card"><div class="code-head"><span class="code-file">' + icon('file', 12) + ' ' + esc(step.filename || 'file') + '</span><span class="code-lang">' + esc(step.language || 'text') + '</span></div><pre class="code-body fill-code"><code>' + parts + '</code></pre></div>' + fb;
  }
  function orderPlate(step, key) {
    const st = orderStateFor(step, key);
    const res = state.results[key];
    const passed = !!(res && res.status === 'passed');
    const byId = function (id) { return step.lines.filter(function (l) { return l.id === id; })[0]; };
    const pileIds = step.initial.filter(function (id) { return st.answer.indexOf(id) === -1; });
    const targetHtml = st.answer.length
      ? st.answer.map(function (id, idx) {
        const line = byId(id);
        const ok = !!(res && step.correct[idx] === id);
        const cls = 'line-chip in' + (res ? (ok ? ' ok' : ' bad') : '');
        return '<button type="button" class="' + cls + '" data-action="order-remove" data-lab="' + esc(step.id) + '" data-id="' + esc(id) + '"' + (passed ? ' disabled' : '') + ' title="' + (passed ? 'Correct line' : 'Remove line') + '"><span class="lnum">' + (idx + 1) + '</span><span class="ltext">' + esc(line ? line.text : id) + '</span><span class="lmark">' + (res ? icon(ok ? 'check' : 'x', 11) : icon('x', 11)) + '</span></button>';
      }).join('')
      : '<div class="order-empty">Click a line from the pile to add it here, in order.</div>';
    const pileHtml = pileIds.length
      ? pileIds.map(function (id) {
        const line = byId(id);
        return '<button type="button" class="line-chip" data-action="order-add" data-lab="' + esc(step.id) + '" data-id="' + esc(id) + '"' + (passed ? ' disabled' : '') + ' title="Add line"><span class="grip">' + icon('grip', 12) + '</span><span class="ltext">' + esc(line ? line.text : id) + '</span><span class="lmark">' + icon('plus', 11) + '</span></button>';
      }).join('')
      : '<div class="order-empty">All lines are in your file. Click one there to send it back.</div>';
    let fb = '';
    if (res) {
      if (passed) fb = feedback('ok', 'Correct order', rich(step.explanation || ''));
      else {
        const left = step.correct.length - st.answer.length;
        const wrongCount = st.answer.filter(function (id, idx) { return step.correct[idx] !== id; }).length;
        fb = feedback('bad', 'Not yet', '<p>' + (left > 0 ? left + ' line' + (left === 1 ? ' is' : 's are') + ' still in the pile. ' : '') + (wrongCount > 0 ? wrongCount + ' line' + (wrongCount === 1 ? ' is' : 's are') + ' out of place (marked with ×).' : 'The order is right — check that every line is in.') + '</p>');
      }
    }
    return '<div class="order-grid">' +
      '<div class="order-col"><div class="order-col-head"><span>Your order</span><span>' + st.answer.length + ' of ' + step.correct.length + '</span></div><div class="order-list">' + targetHtml + '</div></div>' +
      '<div class="order-col"><div class="order-col-head"><span>Line pile</span><span>' + pileIds.length + ' left</span></div><div class="order-list">' + pileHtml + '</div></div>' +
      '</div>' + ((st.answer.length > 0 && !passed) ? '<div class="order-actions"><button class="btn ghost sm" type="button" data-action="order-reset" data-lab="' + esc(step.id) + '">' + icon('refresh', 12) + ' Reset order</button></div>' : '') + fb;
  }
  function buildPlate(step, key) {
    const res = state.results[key];
    const text = getBuildText(step, key);
    const states = res && Array.isArray(res.checkStates) ? res.checkStates : null;
    const passedCount = states ? states.filter(Boolean).length : 0;
    const rows = step.checks.map(function (c, idx) {
      let cls = 'check-row';
      let ico = '';
      if (states) { cls += states[idx] ? ' pass' : ' fail'; ico = states[idx] ? icon('check', 11) : icon('x', 11); }
      return '<li class="' + cls + '"><span class="check-ico">' + ico + '</span><span class="check-text">' + esc(c.label) + '</span></li>';
    }).join('');
    let fb = '';
    if (res) {
      if (res.status === 'passed') fb = feedback('ok', 'Correct', rich(step.explanation || ''));
      else fb = feedback('bad', 'Not yet', '<p>' + passedCount + ' of ' + step.checks.length + ' checks pass. Read the highlighted requirements and edit your ' + esc(step.filename || 'file') + '.</p>');
    }
    return '<div class="build-grid">' +
      '<div class="editor-card"><div class="editor-head">' + icon('file', 12) + '<span class="mlabel">' + esc(step.filename || 'file') + '</span><span class="tag">editable</span></div><textarea class="editor-area" data-field="build" data-lab="' + esc(step.id) + '" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="' + esc(step.filename || 'file') + ' editor">' + esc(text) + '</textarea></div>' +
      '<div class="checks-card"><div class="checks-head"><span class="checks-title">' + icon('check', 12) + ' Requirements</span><span class="checks-count">' + (states ? passedCount + ' of ' + step.checks.length + ' passing' : step.checks.length + ' checks') + '</span></div><ul class="checks-list">' + rows + '</ul></div>' +
      '</div>' +
      (step.solution ? '<div class="build-links"><button class="link-quiet link-accent" type="button" data-action="build-solution" data-lab="' + esc(step.id) + '">' + icon('sparkles', 12) + ' Load the worked example</button><span class="inline-note">Static checks run locally; nothing is executed.</span></div>' : '') +
      fb;
  }
  function explainPlate(step, key) {
    const res = state.results[key];
    const answer = ui.explain[key] !== undefined ? ui.explain[key] : (res && res.answer) || '';
    const marked = res && res.status === 'passed' && res.marked ? feedback('ok', 'Marked as done', '<p>You can still attach it to the examiner; either way this idea comes back in Review.</p>') : '';
    return '<div class="pad"><textarea data-field="explain" data-lab="' + esc(step.id) + '" placeholder="' + esc(step.placeholder || 'In your own words…') + '" aria-label="Your explanation">' + esc(answer) + '</textarea></div>' +
      '<div class="rubric"><div class="rubric-title">' + esc(step.rubricTitle || 'A strong answer mentions') + '</div><ul>' + step.rubric.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="pad-actions"><button class="btn secondary sm" type="button" data-action="explain-examiner" data-lab="' + esc(step.id) + '">' + icon('sparkles', 12) + ' Check with the examiner</button><span class="inline-note">Advisory: the examiner replies in the Lume chat and cannot run code.</span></div>' + marked;
  }
  function guidedPlate(track, lesson, step, key) {
    const res = state.results[key];
    const prepared = !!state.prepared[key];
    const g = ui.guided[key] || (res && res.status === 'passed' ? step.checkLabels.map(function () { return true; }) : []);
    const files = '<div class="files-card"><div class="files-title">' + icon('folder', 12) + ' Prepared in your plugin workspace</div>' +
      step.files.map(function (f) { return '<div class="file-row">' + icon('file', 12) + '<span class="file-path">' + esc(f.path) + '</span><span class="file-note">' + esc(f.note || '') + '</span></div>'; }).join('') +
      '<div class="guided-files-actions"><button class="btn secondary sm" type="button" data-action="prepare-lab" data-lab="' + esc(step.id) + '">' + icon('download', 12) + ' ' + (prepared ? 'Rewrite lab files' : 'Prepare lab files') + '</button><span class="inline-note">' + (prepared ? 'Files written to .lantern/lume/labs/' + esc(track.id) + '/' + esc(lesson.id) + '/' : 'Writes real files into this repository’s Lume workspace.') + '</span></div></div>';
    const rows = step.steps.map(function (s, idx) {
      return '<div class="gstep"><span class="gstep-n">' + (idx + 1) + '</span><div><div class="gstep-text">' + esc(s.text) + '</div><div class="cmd-row"><span class="cmd-text">' + esc(s.cmd) + '</span><button class="copy-btn" type="button" data-action="copy-cmd" data-cmd="' + esc(s.cmd) + '" aria-label="Copy command" title="Copy command">' + icon('copy', 13) + '</button></div></div></div>';
    }).join('');
    const checks = step.checkLabels.map(function (label, idx) {
      return '<label class="check-label"><input type="checkbox" data-field="guided" data-lab="' + esc(step.id) + '" data-index="' + idx + '"' + (g[idx] ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
    }).join('');
    const fb = res && res.status === 'passed' ? feedback('ok', 'Optional lab complete', '<p>You ran it on your own machine. That is the part no simulator can give you.</p>') : '';
    return files + '<div class="guided-steps">' + rows + '</div><div class="expected-card"><div class="expected-label">' + icon('terminal', 12) + ' What you should see</div><pre class="expected-out">' + esc(step.expected) + '</pre><div class="self-checks">' + checks + '</div></div>' + fb;
  }
  function plateFor(kind, track, lesson, step, key) {
    if (kind === 'scenario' || kind === 'predict' || kind === 'diagnose') return choicePlate(step, key);
    if (kind === 'fill') return fillPlate(step, key);
    if (kind === 'order') return orderPlate(step, key);
    if (kind === 'build') return buildPlate(step, key);
    if (kind === 'explain') return explainPlate(step, key);
    if (kind === 'guided') return guidedPlate(track, lesson, step, key);
    return '';
  }
  function doneActionsHtml(track) {
    const isBridge = ui.lessonId === 'service-account';
    return isBridge
      ? '<button class="btn primary" type="button" data-action="go-profile">' + icon('arrowLeft', 13) + ' Back to profile</button><button class="btn secondary" type="button" data-action="go-review">' + icon('refresh', 13) + ' Open review</button>'
      : '<button class="btn primary" type="button" data-action="open-path" data-track="' + esc(track.id) + '">' + icon('arrowLeft', 13) + ' Back to path</button><button class="btn secondary" type="button" data-action="go-review">' + icon('refresh', 13) + ' Open review</button>';
  }
  function renderSheet(ctx) {
    const step = ctx.step;
    const lesson = ctx.lesson;
    const track = ctx.track;
    const i = ctx.i;
    const steps = ctx.steps;
    const eyebrow = '<div class="sheet-eyebrow"><span>Step ' + (i + 1) + ' of ' + steps.length + '</span><span class="sep">/</span><span>' + esc(stepLabel(step)) + '</span></div>';
    const title = '<h1 class="sheet-title">' + esc(stepTitle(step, lesson)) + '</h1>';
    if (step.type === 'intro') {
      return '<article class="sheet">' + eyebrow + title +
        '<div class="sheet-copy rich">' + rich(lesson.why.summary) + '</div>' +
        '<div class="objective">' + icon('target', 14) + '<span><b>By the end:</b> ' + esc(lesson.objective) + '</span></div>' +
        '<div class="why-grid">' +
          '<div class="why-col"><h3>You’ll use this when</h3><ul>' + lesson.why.useCases.map(function (x) { return '<li>' + icon('check', 12) + '<span>' + esc(x) + '</span></li>'; }).join('') + '</ul></div>' +
          '<div class="why-col"><h3>When it’s not worth it</h3><ul>' + lesson.why.whenNot.map(function (x) { return '<li>' + icon('x', 12) + '<span>' + esc(x) + '</span></li>'; }).join('') + '</ul></div>' +
        '</div></article>';
    }
    if (step.type === 'theory') {
      let plate = '';
      if (step.example) plate += codeCard(step.example.file, step.example.language, step.example.code);
      if (step.visual === 'layers') plate += layersVisual(step);
      else if (step.visual === 'sa') plate += serviceAccountVisual();
      if (step.example && step.example.explanation) plate += '<div class="example-note">' + icon('lightbulb', 13) + '<span>' + inlineMd(step.example.explanation) + '</span></div>';
      return '<article class="sheet">' + eyebrow + title + '<div class="sheet-copy rich">' + rich(step.body) + '</div>' + (plate ? '<div class="plate">' + plate + '</div>' : '') + '</article>';
    }
    if (step.type === 'done') {
      const cards = (lesson.reviewCards || []).length;
      return '<article class="sheet">' + eyebrow +
        '<div class="done-title-row"><span class="done-check">' + icon('check', 15) + '</span><h1 class="sheet-title">' + esc(stepTitle(step, lesson)) + '</h1></div>' +
        '<div class="sheet-copy rich">' + rich(step.body || (lesson.done && lesson.done.body) || '') + '</div>' +
        '<ul class="done-takeaways">' + (step.takeaways || []).map(function (t) { return '<li>' + icon('check', 13) + '<span>' + esc(t) + '</span></li>'; }).join('') + '</ul>' +
        (lesson.pitfalls || []).map(function (p) { return '<div class="trap"><b>' + esc(p.title) + '</b>' + esc(p.detail) + '</div>'; }).join('') +
        '<div class="sched-row">' + icon('calendar', 14) + '<div><b>Review scheduled · Tomorrow · ' + cards + ' card' + (cards === 1 ? '' : 's') + '</b><br>Retrieval on a 1 / 3 / 7 / 21-day ladder. Missed cards reset and come back tomorrow — no streaks, no points.</div></div>' +
        '<div class="done-actions">' + doneActionsHtml(track) + '</div></article>';
    }
    const key = keyForLab(step.id);
    return '<article class="sheet">' + eyebrow + title + '<div class="sheet-copy rich">' + rich(step.prompt) + '</div>' +
      '<div class="plate">' + plateFor(step.kind, track, lesson, step, key) + '</div></article>';
  }
  function primaryButtonHtml(ctx, step) {
    let action = 'next-step';
    let attrs = '';
    let label = 'Continue ' + icon('arrowRight', 13);
    if (step.type === 'lab' && step.kind !== 'guided') {
      const key = keyForLab(step.id);
      const res = state.results[key];
      if (!(res && res.status === 'passed')) {
        const retry = !!res;
        if (step.kind === 'scenario' || step.kind === 'predict' || step.kind === 'diagnose') {
          action = 'check-lab'; attrs = ' data-kind="' + esc(step.kind) + '" data-lab="' + esc(step.id) + '"'; label = retry ? 'Try again' : 'Check answer';
        } else if (step.kind === 'fill') {
          action = 'check-lab'; attrs = ' data-kind="fill" data-lab="' + esc(step.id) + '"'; label = retry ? 'Try again' : 'Check answers';
        } else if (step.kind === 'order') {
          action = 'check-lab'; attrs = ' data-kind="order" data-lab="' + esc(step.id) + '"'; label = retry ? 'Try again' : 'Check order';
        } else if (step.kind === 'build') {
          action = 'check-lab'; attrs = ' data-kind="build" data-lab="' + esc(step.id) + '"'; label = retry ? 'Check again' : 'Check my ' + esc(step.filename || 'work');
        } else if (step.kind === 'explain') {
          action = 'explain-mark'; attrs = ' data-lab="' + esc(step.id) + '"'; label = 'Mark as done';
        }
      }
    }
    return '<button class="btn primary" id="sitPrimary" type="button" data-action="' + action + '"' + attrs + '>' + label + '</button>';
  }
  function renderSitting(ctx) {
    const step = ctx.step;
    const idx = ctx.i;
    const steps = ctx.steps;
    const isDone = step.type === 'done';
    const isBridge = ui.lessonId === 'service-account';
    const lessIdx = isBridge ? -1 : ctx.track.lessons.findIndex(function (l) { return l.id === ctx.lesson.id; });
    const crumb = isBridge ? 'Bridge card' : 'Lesson ' + String(lessIdx + 1).padStart(2, '0');
    const backBtn = isBridge
      ? '<button class="back-quiet" type="button" data-action="go-profile">' + icon('arrowLeft', 13) + ' Profile</button>'
      : '<button class="back-quiet" type="button" data-action="open-path" data-track="' + esc(ctx.track.id) + '">' + icon('arrowLeft', 13) + ' ' + esc(ctx.track.title) + '</button>';
    const progress = steps.map(function (s, j) { return '<i class="' + (j < idx ? 'done' : j === idx ? 'current' : '') + '"></i>'; }).join('');
    const spine = steps.map(function (s, j) {
      const cur = j === idx;
      const done = j < idx;
      return '<li><button class="spine-btn ' + (cur ? 'current' : '') + ' ' + (done ? 'done' : '') + '" type="button" data-action="goto-step" data-step="' + j + '"' + (cur ? ' aria-current="step"' : '') + '><span class="spine-n">' + String(j + 1).padStart(2, '0') + '</span><span class="spine-label-text">' + esc(stepLabel(s)) + '</span><span class="spine-state">' + (cur ? '<span class="dot amber"></span>' : done ? icon('check', 11) : '') + '</span></button></li>';
    }).join('');
    const foot = isDone ? '' : '<footer class="sit-foot">' +
      '<button class="btn ghost" type="button" data-action="prev-step"' + (idx === 0 ? ' disabled' : '') + '>' + icon('arrowLeft', 13) + ' Back</button>' +
      '<div class="foot-right"><button class="foot-ask" type="button" data-action="ask-tutor">' + icon('sparkles', 13) + ' Ask the tutor</button>' + primaryButtonHtml(ctx, step) + '</div>' +
      '</footer>';
    return '<div class="sit">' +
      '<header class="sit-head">' +
        '<div class="wordmark"><i class="lume-dot"></i> Lume</div><span class="divider-v"></span>' + backBtn +
        '<span class="head-crumb">' + esc(crumb) + ' · ' + esc(ctx.lesson.title) + '</span><span class="spacer"></span>' +
        '<span class="head-meta">Step ' + (idx + 1) + ' of ' + steps.length + ' · ' + esc(stepLabel(step)) + '</span>' +
      '</header>' +
      '<div class="sit-progress" aria-hidden="true">' + progress + '</div>' +
      '<div class="sit-body">' +
        '<aside class="sit-spine" aria-label="Lesson steps"><div class="spine-label">In this lesson</div><ol class="spine-list">' + spine + '</ol><div class="spine-foot">' + esc(crumb) + ' · ' + ctx.lesson.minutes + ' min<br>' + esc(ctx.track.title) + '</div></aside>' +
        '<div class="sit-scroll" data-scroll="sheet">' + renderSheet(ctx) + '</div>' +
      '</div>' + foot +
      '</div>';
  }

  /* ---------- At the table (pushback, full stage) ---------- */
  function tableStateFor(key) {
    if (!ui.pushback[key]) {
      const res = state.results[key];
      if (res && Number.isInteger(res.turn) && Array.isArray(res.log)) ui.pushback[key] = { turn: res.turn, choice: null, log: res.log.slice() };
      else ui.pushback[key] = { turn: 0, choice: null, log: [] };
    }
    return ui.pushback[key];
  }
  function renderTableScene(ctx) {
    const step = ctx.step;
    const track = ctx.track;
    const lesson = ctx.lesson;
    const key = keyForLab(step.id);
    const pb = tableStateFor(key);
    const doneAll = pb.turn >= step.turns.length;
    const turnNum = Math.min(pb.turn + 1, step.turns.length);
    const isBridge = ui.lessonId === 'service-account';
    let convo = '';
    pb.log.forEach(function (entry) {
      const ico = entry.kind === 'strong' ? icon('check', 12) : entry.kind === 'ok' ? icon('target', 12) : icon('alert', 12);
      convo += '<div class="msg"><div class="msg-label">Vendor</div><div class="msg-bubble">' + inlineMd(entry.vendor) + '</div></div>' +
        '<div class="msg you"><div class="msg-label">You</div><div class="msg-bubble">' + inlineMd(entry.text) + '</div></div>' +
        '<div class="coach-note ' + esc(entry.kind) + '">' + ico + '<span>' + inlineMd(entry.note) + '</span></div>';
    });
    if (!doneAll) {
      const turn = step.turns[pb.turn];
      const opts = turn.options.map(function (o) {
        return '<button class="reply-option" type="button" role="radio" aria-checked="' + (pb.choice === o.id) + '" data-action="table-option" data-lab="' + esc(step.id) + '" data-option="' + esc(o.id) + '"><span class="radio">' + (pb.choice === o.id ? '<span class="fill-dot"></span>' : '') + '</span><span>' + inlineMd(o.text) + '</span></button>';
      }).join('');
      convo += '<div class="msg"><div class="msg-label">Vendor</div><div class="msg-bubble">' + inlineMd(turn.vendor) + '</div></div>' +
        '<div class="reply-box" id="replyBox">' +
          '<div class="reply-head"><b>Your reply</b><span>Turn ' + (pb.turn + 1) + ' of ' + step.turns.length + '</span></div>' +
          '<div class="reply-options" role="radiogroup" aria-label="Reply options">' + opts + '</div>' +
          '<div class="reply-foot"><span class="reply-hint">Choose the reply you would actually send · facts stay on the left.</span><button class="btn primary sm" type="button" data-action="table-send" data-lab="' + esc(step.id) + '"' + (pb.choice ? '' : ' disabled') + '>Send reply ' + icon('arrowRight', 12) + '</button></div>' +
        '</div>';
    } else {
      const d = step.debrief;
      const tables = calibration && Array.isArray(calibration.tables) ? calibration.tables : [];
      const more = tables.filter(function (t) { return !t.current; });
      convo += '<div class="debrief" id="debrief">' +
        '<div class="debrief-head"><span class="debrief-tag">' + icon('check', 12) + ' Debrief</span><h2>The call, after the facts</h2></div>' +
        '<div class="debrief-item">' + icon('check', 13) + '<div><b>What you did well</b>' + d.didWell.map(function (x) { return '<div>' + inlineMd(x) + '</div>'; }).join('') + '</div></div>' +
        '<div class="debrief-item">' + icon('message', 13) + '<div><b>Say it sooner</b><div>' + inlineMd(d.saySooner) + '</div></div></div>' +
        '<div class="debrief-item">' + icon('target', 13) + '<div><b>Ground truth</b><div>' + inlineMd(d.groundTruth) + '</div></div></div>' +
        '<div class="debrief-facts"><div class="mini-label">Facts to keep · added to Review tomorrow</div><div class="fact-chips">' + d.keepFacts.map(function (f) { return '<span class="fact-chip">' + icon('check', 11) + esc(f) + '</span>'; }).join('') + '</div></div>' +
        '<div class="debrief-actions"><button class="btn primary" type="button" data-action="next-step">Continue ' + icon('arrowRight', 12) + '</button><button class="btn secondary" type="button" data-action="table-live" data-lab="' + esc(step.id) + '">' + icon('sparkles', 13) + ' ' + esc((step.live && step.live.label) || 'Play it live with the sparring partner') + '</button><span class="reply-hint">Ungraded · sparring stays in character in the Lume chat.</span></div>' +
        '<div class="more-tables"><div class="mini-label">At the table · more scenarios in the library</div><div class="table-chips">' + more.map(function (t) { return '<span class="table-chip"><b>' + esc(t.title) + '</b> · ' + esc(t.role) + '</span>'; }).join('') + '</div></div>' +
        '</div>';
    }
    const turnDots = step.turns.map(function (_, idx) { return '<i class="' + (idx < pb.turn ? 'done' : (idx === pb.turn && !doneAll ? 'on' : '')) + '"></i>'; }).join('');
    const backBtn = isBridge
      ? '<button class="back-quiet" type="button" data-action="go-profile">' + icon('arrowLeft', 13) + ' Profile</button>'
      : '<button class="back-quiet" type="button" data-action="open-path" data-track="' + esc(track.id) + '">' + icon('arrowLeft', 13) + ' ' + esc(track.title) + '</button>';
    return '<header class="lume-head">' +
        '<div class="wordmark"><i class="lume-dot"></i> Lume</div><span class="divider-v"></span>' + backBtn +
        '<span class="head-crumb">' + (isBridge ? 'Bridge card' : 'Lesson') + ' · ' + esc(lesson.title) + ' · At the table</span><span class="spacer"></span>' +
        '<span class="head-meta table-head-turn">' + (doneAll ? 'Debrief' : 'Turn ' + turnNum + ' of ' + step.turns.length) + '<span class="turn-dots" aria-hidden="true">' + turnDots + '</span></span>' +
      '</header>' +
      '<div class="tbl" data-scroll="screen"><div class="tbl-inner">' +
        '<div class="tbl-intro"><div class="eyebrow"><span class="dot amber"></span> At the table · ' + esc(step.scenario.chip) + '</div><h1>' + esc(step.scenario.title) + '</h1><p class="tbl-role">' + esc(step.scenario.role) + '</p><div class="tbl-brief rich">' + rich(step.prompt) + '</div></div>' +
        '<div class="tbl-grid">' +
          '<aside class="evidence" aria-label="Evidence"><div class="evidence-head">On the record <span>Facts you can cite</span></div>' +
            step.evidence.map(function (e) { return '<div class="ev-item"><div class="ev-label">' + esc(e.label) + '</div><div class="ev-source">' + esc(e.source) + '</div><div class="ev-text">' + inlineMd(e.text) + '</div></div>'; }).join('') +
          '</aside>' +
          '<section class="convo" aria-label="Conversation">' + convo + '</section>' +
        '</div>' +
      '</div></div>';
  }

  /* ---------- Review deck ---------- */
  function reviewEntry() {
    const keys = ui.review.keys;
    while (keys.length) {
      const key = keys[0];
      const item = state.reviewItems[key];
      const card = findCard(key);
      if (item && card) return { key: key, item: item, card: card };
      keys.shift();
    }
    return null;
  }
  function renderReview() {
    const head = lumeHead('review');
    const entries = allReviewEntries();
    const now = Date.now();
    const upcoming = entries.filter(function (x) { return x.item.dueAt > now; }).sort(function (a, b) { return a.item.dueAt - b.item.dueAt; });
    const entry = reviewEntry();
    const total = ui.review.total;
    const remaining = ui.review.keys.length;
    const nextDue = upcoming.length ? 'Next review ' + relativeDue(upcoming[0].item.dueAt) + '.' : 'Nothing else scheduled yet.';
    if (!entry) {
      if (total === 0) {
        const note = upcoming.length
          ? upcoming.length + ' card' + (upcoming.length === 1 ? '' : 's') + ' scheduled · next ' + relativeDue(upcoming[0].item.dueAt) + '. Come back then — there is nothing to grind.'
          : 'Review cards appear here after you finish a lesson. Each lesson adds its own retrieval cards on a 1 / 3 / 7 / 21-day ladder.';
        return head +
          '<div class="review" data-scroll="screen"><div class="review-inner">' +
          '<header class="review-head"><div class="eyebrow"><span class="dot amber"></span> Review</div><h1>Keep it warm</h1><p>Retrieval, not re-reading. Answer from memory before you reveal; no streaks, no points — the schedule is the only score.</p><div class="review-meta"><span>Nothing due today</span><span>' + (upcoming.length ? upcoming.length + ' scheduled' : '1 / 3 / 7 / 21') + '</span></div></header>' +
          '<div class="review-done review-empty"><div class="done-icon">' + icon('check', 17) + '</div><h2>You’re clear for today</h2><p>' + esc(note) + '</p><div class="done-row"><button class="btn primary" type="button" data-action="go-desk">' + icon('arrowLeft', 13) + ' Back to desk</button><button class="link-quiet" type="button" data-action="go-profile">Open profile ' + icon('arrowRight', 12) + '</button></div></div>' +
          '<div class="review-keys"><span><span class="kbd">Space</span> show answer</span><span><span class="kbd">1</span> got it</span><span><span class="kbd">2</span> missed it</span></div>' +
          '</div></div>';
      }
      const allGot = ui.review.missedCount === 0 && ui.review.gotCount > 0;
      return head +
        '<div class="review" data-scroll="screen"><div class="review-inner">' +
        '<header class="review-head"><div class="eyebrow"><span class="dot amber"></span> Review</div><h1>Keep it warm</h1><p>Retrieval, not re-reading. Answer from memory before you reveal; no streaks, no points — the schedule is the only score.</p><div class="review-meta"><span>Deck cleared</span><span>' + ui.review.gotCount + ' got it · ' + ui.review.missedCount + ' missed</span></div></header>' +
        '<div class="review-done"><div class="done-icon">' + icon('check', 17) + '</div><h2>' + (allGot ? 'Deck cleared — all got it.' : 'Deck cleared for today.') + '</h2><p>' + (allGot ? 'Everything came back cleanly. ' : 'Missed cards reset to step one and come back tomorrow; the rest move along the ladder. ') + esc(nextDue) + ' No streaks, no points — the schedule is the only score.</p><div class="done-row"><button class="btn primary" type="button" data-action="go-desk">Back to desk</button><button class="link-quiet" type="button" data-action="go-profile">Open profile ' + icon('arrowRight', 12) + '</button></div></div>' +
        '<div class="review-keys" style="margin-top:22px"><span><span class="kbd">Space</span> show answer</span><span><span class="kbd">1</span> got it</span><span><span class="kbd">2</span> missed it</span></div>' +
        '</div></div>';
    }
    const revealed = ui.review.revealed;
    const card = entry.card;
    const ghostCount = remaining >= 2 ? 2 : 1;
    return head +
      '<div class="review" data-scroll="screen"><div class="review-inner">' +
      '<header class="review-head"><div class="eyebrow"><span class="dot amber"></span> Review</div><h1>Keep it warm</h1><p>Retrieval, not re-reading. Answer from memory, then check — no streaks, no points, the schedule is the only score.</p>' +
      '<div class="review-meta"><span>' + remaining + ' card' + (remaining === 1 ? '' : 's') + ' left today</span><span>Deck · ' + (ui.review.gradedCount + 1) + ' of ' + total + '</span></div></header>' +
      '<div class="deck" id="reviewDeck">' +
        (ghostCount >= 2 ? '<div class="deck-ghost g2" aria-hidden="true"></div>' : '') + (ghostCount >= 1 ? '<div class="deck-ghost" aria-hidden="true"></div>' : '') +
        '<article class="rv-card' + (revealed ? ' revealed' : '') + '" id="reviewCard" aria-label="Review card">' +
          '<div class="rv-swipe left">Missed it</div><div class="rv-swipe right">Got it</div>' +
          '<div class="rv-top"><span>Review · Card ' + (ui.review.gradedCount + 1) + ' of ' + total + '</span><span class="rv-count">' + ui.review.gradedCount + ' graded</span></div>' +
          '<h2 class="rv-q">' + inlineMd(card.front) + '</h2>' +
          (revealed ? '<div class="rv-a"><div class="eyebrow">Answer</div><p>' + inlineMd(card.back) + '</p></div>' : '') +
          '<div class="rv-actions">' +
            (revealed
              ? '<button class="btn secondary" type="button" data-action="review-grade" data-grade="missed"><span class="kbd">2</span> Missed it</button><span class="spacer"></span><button class="btn primary" type="button" data-action="review-grade" data-grade="got"><span class="kbd">1</span> Got it</button>'
              : '<span class="rv-hint"><span class="kbd">Space</span> to answer from memory</span><span class="spacer"></span><button class="btn primary" type="button" data-action="review-reveal">Show answer</button>') +
          '</div>' +
        '</article>' +
      '</div>' +
      '<div class="review-keys"><span><span class="kbd">Space</span> show answer</span><span><span class="kbd">1</span> got it</span><span><span class="kbd">2</span> missed it</span><span>drag the card after the answer</span></div>' +
      '</div></div>';
  }
  function revealReview() {
    if (ui.screen !== 'review' || ui.review.revealed) return;
    if (!reviewEntry()) return;
    ui.review.revealed = true;
    render({ keepScroll: true });
  }
  function gradeReviewCard(grade) {
    if (ui.screen !== 'review' || !ui.review.revealed) return;
    if (grade !== 'got' && grade !== 'missed') return;
    const entry = reviewEntry();
    if (!entry) return;
    state.reviewItems[entry.key] = S.gradeReview(state.reviewItems[entry.key], grade, Date.now());
    ui.review.keys = ui.review.keys.filter(function (k) { return k !== entry.key; });
    ui.review.gradedCount += 1;
    if (grade === 'got') ui.review.gotCount += 1; else ui.review.missedCount += 1;
    ui.review.revealed = false;
    persist();
    render({ keepScroll: true });
    showToast(grade === 'got' ? 'Nice — that card moves on to the next step.' : 'No problem — it will come back tomorrow.');
  }
  function bindReviewDrag() {
    if (ui.screen !== 'review' || !ui.review || !ui.review.revealed) return;
    const card = document.getElementById('reviewCard');
    if (!card) return;
    const leftHint = card.querySelector('.rv-swipe.left');
    const rightHint = card.querySelector('.rv-swipe.right');
    const reduced = reduceMotion();
    let startX = 0;
    let dx = 0;
    let dragging = false;
    let pointerId = null;
    const reset = function () {
      card.classList.remove('dragging');
      card.style.transform = '';
      if (leftHint) leftHint.style.opacity = 0;
      if (rightHint) rightHint.style.opacity = 0;
    };
    card.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || (e.target.closest && e.target.closest('button'))) return;
      dragging = true;
      pointerId = e.pointerId;
      startX = e.clientX;
      dx = 0;
      card.classList.add('dragging');
      try { card.setPointerCapture(pointerId); } catch (err) { /* ignore */ }
    });
    card.addEventListener('pointermove', function (e) {
      if (!dragging || e.pointerId !== pointerId) return;
      dx = e.clientX - startX;
      const rot = reduced ? 0 : Math.max(-4, Math.min(4, dx / 28));
      card.style.transform = 'translateX(' + dx + 'px) rotate(' + rot + 'deg)';
      const prog = Math.min(1, Math.abs(dx) / 96);
      if (leftHint) leftHint.style.opacity = dx < 0 ? prog : 0;
      if (rightHint) rightHint.style.opacity = dx > 0 ? prog : 0;
    });
    card.addEventListener('pointerup', function () {
      if (!dragging) return;
      dragging = false;
      try { card.releasePointerCapture(pointerId); } catch (err) { /* ignore */ }
      if (Math.abs(dx) >= 96) gradeReviewCard(dx > 0 ? 'got' : 'missed');
      else reset();
    });
    card.addEventListener('pointercancel', function () {
      if (!dragging) return;
      dragging = false;
      try { card.releasePointerCapture(pointerId); } catch (err) { /* ignore */ }
      reset();
    });
  }

  /* ---------- Calibration: single live page ---------- */
  function probeWordRecord() { return calibration ? calibration.words.filter(function (w) { return w.id === calibration.probe.wordId; })[0] || null : null; }
  function probeApplies() {
    const w = probeWordRecord();
    if (!w) return false;
    return (state.cal.words[w.id] || 0) >= w.target;
  }
  function probeOptionById(id) {
    if (!calibration || !id) return null;
    return calibration.probe.options.filter(function (o) { return o.id === id; })[0] || null;
  }
  function probeSelected() { return ui.calChoice || state.cal.probeOption || null; }
  function renderLiveCard() {
    const live = liveProfile();
    const cal = state.cal;
    const stack = (cal.stack || []).join(' · ');
    const words = live.words.map(function (w) {
      return '<div class="lw-row"><span class="lw-term">' + esc(w.term) + '</span><span class="lw-state ' + w.status.cls + '"><i></i>' + esc(w.status.label) + '</span></div>';
    }).join('');
    return '<div class="eyebrow"><span class="dot amber"></span> Your profile, so far</div>' +
      '<div class="live-id">' + esc(cal.role || 'Your role') + (stack ? ' · ' + esc(stack) : '') + '</div>' +
      '<div class="live-goal">' + (cal.goal ? '“' + esc(cal.goal) + '”' : 'Add one goal below.') + '</div>' +
      '<div class="live-stats"><div class="live-stat"><b>' + live.solid.length + '</b><span>Solid</span></div><div class="live-stat"><b>' + live.gaps.length + '</b><span>Gap' + (live.gaps.length === 1 ? '' : 's') + '</span></div><div class="live-stat"><b>' + live.toCheck.length + '</b><span>To check</span></div></div>' +
      '<div class="live-words">' + words + '</div>' +
      '<button class="btn primary live-save" type="button" data-action="cal-finish">Save &amp; open profile ' + icon('arrowRight', 13) + '</button>' +
      '<p class="live-note">Saved in <code>.lantern/plugin-data/lume.json</code> · a snapshot, not a grade.</p>';
  }
  function renderProbeHtml() {
    const cal = state.cal;
    const pw = probeWordRecord();
    if (!pw) return '<div class="probe-notice">The calibration probe content is missing.</div>';
    if (!probeApplies()) {
      return '<div class="probe-notice">You rated <b>' + esc(pw.term) + '</b> below <b>' + esc(levelName(pw.target)) + '</b>, so there is no claim to check this time. Raise it to <b>' + esc(levelName(pw.target)) + '</b> or higher if you want the quick check.</div>';
    }
    const selected = probeSelected();
    const checked = !!cal.probeChecked && (cal.probeChoice === 'correct' || cal.probeChoice === 'misconception');
    const opts = calibration.probe.options.map(function (o) {
      let cls = 'option';
      if (checked && selected === o.id) cls += o.id === calibration.probe.correct ? ' correct' : ' wrong';
      const mark = checked && selected === o.id ? icon(o.id === calibration.probe.correct ? 'check' : 'x', 11) : (selected === o.id ? '<span class="fill-dot"></span>' : '');
      return '<button type="button" class="' + cls + '" role="radio" aria-checked="' + (selected === o.id) + '" data-action="cal-probe-option" data-option="' + esc(o.id) + '"><span class="radio">' + mark + '</span><span>' + inlineMd(o.text) + '</span></button>';
    }).join('');
    let fb = '';
    if (checked) {
      const chosen = probeOptionById(selected);
      if (cal.probeChoice === 'correct') fb = feedback('ok', 'Correct', rich(calibration.probe.explanation), 'probeFeedback');
      else fb = feedback('bad', 'Not quite — this goes on the check-first list', '<p>' + inlineMd((chosen && chosen.reason) || 'That is not the closest description.') + '</p>' + rich(calibration.probe.explanation), 'probeFeedback');
    }
    const foot = checked
      ? '<span class="reply-hint">Answer checked. Pick another option to try again.</span><span class="probe-actions"><button class="btn ghost sm" type="button" data-action="cal-interviewer">' + icon('sparkles', 12) + ' Talk it through with the interviewer</button></span>'
      : '<span class="reply-hint">Optional — it only decides whether ' + esc(pw.term) + ' stays solid. <button class="link-quiet link-accent" type="button" data-action="cal-finish">Skip the check and save</button></span><span class="probe-actions"><button class="btn secondary sm" type="button" data-action="cal-interviewer">' + icon('sparkles', 12) + ' Talk it through</button><button class="btn secondary sm" type="button" data-action="cal-probe"' + (selected ? '' : ' disabled') + '>' + icon('sparkles', 12) + ' Check my answer</button></span>';
    return '<div class="probe" id="probeCard" tabindex="-1">' +
      '<div class="probe-q">' + rich(calibration.probe.question) + '</div>' +
      '<div class="options" role="radiogroup" aria-label="Probe options">' + opts + '</div>' + fb +
      '<div class="probe-foot">' + foot + '</div>' +
      '</div>';
  }
  function renderCalibrate() {
    const head = lumeHead('profile');
    if (!calibration) return head + '<div class="cal" data-scroll="screen"><div class="cal-inner"><p>The calibration content is missing.</p></div></div>';
    const cal = state.cal;
    const pw = probeWordRecord();
    const roleChips = ROLES.map(function (r) { return '<button class="chip-pick" type="button" data-action="cal-role" data-value="' + esc(r) + '" aria-pressed="' + (cal.role === r) + '">' + esc(r) + '</button>'; }).join('');
    const stackChips = STACKS.map(function (s) { return '<button class="chip-pick" type="button" data-action="cal-toggle-stack" data-value="' + esc(s) + '" aria-pressed="' + ((cal.stack || []).indexOf(s) !== -1) + '">' + esc(s) + '</button>'; }).join('');
    const domainChips = DOMAINS.map(function (d) { return '<button class="chip-pick" type="button" data-action="cal-toggle-domain" data-value="' + esc(d) + '" aria-pressed="' + ((cal.domains || []).indexOf(d) !== -1) + '">' + esc(d) + '</button>'; }).join('');
    const wordRows = calibration.words.map(function (w) {
      const lv = cal.words && Number.isInteger(cal.words[w.id]) ? cal.words[w.id] : 0;
      const seg = S.LEVELS.map(function (l) { return '<button type="button" role="radio" aria-checked="' + (lv === l.value) + '" data-action="cal-level" data-word="' + esc(w.id) + '" data-level="' + l.value + '" title="' + esc(l.hint) + '">' + esc(l.short) + '</button>'; }).join('');
      return '<div class="word-row"><div><div class="word-name">' + esc(w.term) + '</div><div class="word-ctx">' + esc(w.context) + ' · target ' + esc(levelName(w.target)) + '</div></div><div class="seg" role="radiogroup" aria-label="' + esc(w.term) + ' confidence">' + seg + '</div></div>';
    }).join('');
    const legend = S.LEVELS.map(function (l) { return '<b>' + esc(l.short) + '</b> — ' + esc(l.hint.toLowerCase()); }).join(' · ');
    return head +
      '<div class="cal" data-scroll="screen"><div class="cal-inner">' +
      '<div class="cal-top"><button class="back-quiet" type="button" data-action="cal-cancel">' + icon('arrowLeft', 13) + ' ' + (state.cal.done ? 'Profile' : 'Desk') + '</button></div>' +
      '<header class="cal-head"><div class="eyebrow"><span class="dot amber"></span> Profile · Check-in</div><h1>Calibrate your path</h1><p>A snapshot, not a grade. Lume uses it to skip what you know and point at the one gap worth closing. Change any answer whenever the work changes.</p></header>' +
      '<div class="cal-grid"><div class="cal-main">' +
        '<section class="cal-section"><div class="cal-q"><span class="cal-n">01</span><h2>What is true about your work this week?</h2></div><p class="cal-hint">Pick what you actually touch — not what you wish you knew.</p>' +
          '<div class="field-block"><div class="field-label">Your role</div><div class="chips">' + roleChips + '</div></div>' +
          '<div class="field-block"><div class="field-label">Your stack this week</div><div class="chips">' + stackChips + '</div></div>' +
          '<div class="field-block"><div class="field-label">What you meet at work</div><div class="chips">' + domainChips + '</div></div>' +
          '<div class="field-block"><label class="field-label" for="calGoal">One goal for this calibration</label><textarea class="field-input" id="calGoal" data-field="goal" rows="2" placeholder="e.g. Hold my own when infra vendors explain why it’s our defect">' + esc(cal.goal || '') + '</textarea></div>' +
        '</section>' +
        '<section class="cal-section"><div class="cal-q"><span class="cal-n">02</span><h2>Words you’ve heard at work</h2></div><p class="cal-hint">Be honest: “Never” is a useful answer. It only decides what Lume explains next.</p><div class="words-list">' + wordRows + '</div><div class="legend">' + legend + '</div></section>' +
        '<section class="cal-section" id="calProbeSection"><div class="cal-q"><span class="cal-n">03</span><h2>Check one claim</h2></div><p class="cal-hint">Optional. One question, no grade — it only decides whether ' + esc(pw ? pw.term : 'the word') + ' stays solid or goes on the check-first list.</p>' + renderProbeHtml() + '</section>' +
      '</div><aside class="cal-side" aria-label="Live profile"><div class="live-card" id="liveCard">' + renderLiveCard() + '</div></aside></div>' +
      '</div></div>';
  }

  /* ---------- Profile ---------- */
  function nextStepHtml(profile) {
    if (profile.bridge) {
      const w = profile.bridge;
      const bridge = bridgeInfo();
      const lesson = bridge ? bridge.lesson : getBridgeLesson();
      const done = bridge ? bridge.done : false;
      if (done) {
        return '<section class="next-step" aria-labelledby="next-step-title">' +
          '<div class="eyebrow"><span class="dot amber"></span> Your next step</div>' +
          '<h2 id="next-step-title">' + esc(lesson.title) + '</h2>' +
          '<div class="ns-meta">' + icon('clock', 12) + ' ' + lesson.minutes + ' min · bridge card done · target ' + esc(levelName(w.target)) + '</div>' +
          '<p>You finished this card. The kept fact is in your Review queue; replay the call whenever you want.</p>' +
          '<div class="ns-actions"><button class="btn primary lg" type="button" data-action="go-review">' + icon('refresh', 13) + ' Open review</button><button class="link-quiet" type="button" data-action="start-table">Replay the call ' + icon('arrowRight', 12) + '</button></div>' +
          '</section>';
      }
      const lead = w.level === 0
        ? 'You haven’t met the term yet. ' + (lesson ? lesson.minutes : 8) + ' minutes to'
        : 'You <b>' + esc(levelName(w.level).toLowerCase()) + '</b> the term. ' + (lesson ? lesson.minutes : 8) + ' minutes to';
      return '<section class="next-step" aria-labelledby="next-step-title">' +
        '<div class="eyebrow"><span class="dot amber"></span> Your next step</div>' +
        '<h2 id="next-step-title">' + esc(lesson ? lesson.title : 'Service accounts, conversation-ready') + '</h2>' +
        '<div class="ns-meta">' + icon('clock', 12) + ' ' + (lesson ? lesson.minutes : 8) + ' min · bridge card · target ' + esc(levelName(w.target)) + '</div>' +
        '<p>' + lead + ' <b>explain</b> it — and hold the call when a vendor calls it your defect.</p>' +
        '<div class="ns-actions"><button class="btn primary lg" type="button" data-action="start-bridge">' + icon('play', 12) + ' Start the ' + (lesson ? lesson.minutes : 8) + '-min card</button><button class="link-quiet" type="button" data-action="start-table">Skip to the call ' + icon('arrowRight', 12) + '</button></div>' +
        '</section>';
    }
    const gaps = profile.gaps;
    const flag = profile.checkFirst[0];
    let title;
    let copy;
    let actions;
    if (flag) {
      title = 'Check first: ' + flag.term;
      copy = 'Your quick check disagreed with your self-rating. Re-check it before you rely on it in a call.';
      actions = '<button class="btn primary lg" type="button" data-action="fix-probe">' + icon('target', 12) + ' Re-check this word</button><button class="link-quiet" type="button" data-action="go-desk">Browse the library ' + icon('arrowRight', 12) + '</button>';
    } else if (gaps.length) {
      title = 'Keep going from here';
      copy = 'Still below your target: ' + gaps.map(function (w) { return '<b>' + esc(w.term) + '</b> (' + esc(levelName(w.level)) + ' → ' + esc(levelName(w.target)) + ')'; }).join(', ') + '. Try a curated path or re-calibrate after your next project.';
      actions = '<button class="btn primary lg" type="button" data-action="go-desk">' + icon('book', 12) + ' Browse the library</button><button class="link-quiet" type="button" data-action="recalibrate">Re-calibrate ' + icon('arrowRight', 12) + '</button>';
    } else {
      title = 'You’re at target on these words';
      copy = 'Nothing to bridge right now. Open a curated path to go deeper, or re-calibrate after your next project.';
      actions = '<button class="btn primary lg" type="button" data-action="go-desk">' + icon('book', 12) + ' Browse the library</button><button class="link-quiet" type="button" data-action="recalibrate">Re-calibrate ' + icon('arrowRight', 12) + '</button>';
    }
    return '<section class="next-step" aria-labelledby="next-step-title">' +
      '<div class="eyebrow"><span class="dot amber"></span> Your next step</div>' +
      '<h2 id="next-step-title">' + esc(title) + '</h2>' +
      '<div class="ns-meta">' + icon('clock', 12) + ' ' + esc(state.cal.role || 'Your profile') + ' · updated today</div>' +
      '<p>' + copy + '</p>' +
      '<div class="ns-actions">' + actions + '</div>' +
      '</section>';
  }
  function renderProfile() {
    if (!state.cal.done) { ui.screen = 'calibrate'; return renderCalibrate(); }
    const cal = state.cal;
    const profile = profileForCal();
    const probe = calibration ? calibration.probe : null;
    const rows = [];
    profile.checkFirst.forEach(function (w) {
      let body;
      if (w.isProbe && probe) {
        const chosen = probeOptionById(cal.probeOption);
        const reason = chosen && chosen.reason ? '<p>You picked “' + esc(plainMd(chosen.text)) + '” — ' + esc(plainMd(chosen.reason)) + '</p>' : '';
        body = reason + '<p>' + inlineMd(probe.explanation) + '</p>';
      } else {
        body = '<p>The quick check disagreed with your self-rating. Re-check it before you rely on it in a call.</p>';
      }
      rows.push('<div class="also-row"><div class="also-head"><span class="also-term">' + esc(w.term) + '</span><span class="tag-warn">Shaky · misconception</span></div>' + body + '<button class="btn secondary sm also-action" type="button" data-action="fix-probe">Re-check this word</button></div>');
    });
    profile.gaps.forEach(function (w) {
      if (profile.bridge && w.id === profile.bridge.id) return;
      rows.push('<div class="also-row"><div class="also-head"><span class="also-term">' + esc(w.term) + '</span></div><p>' + esc(w.context) + ' · currently <b>' + esc(levelName(w.level)) + '</b> — target <b>' + esc(levelName(w.target)) + '</b>.</p></div>');
    });
    const stack = (cal.stack || []).join(' · ');
    const identity = [cal.role || 'Your profile', stack].filter(Boolean).join(' · ');
    const solidHtml = profile.solid.length
      ? '<p class="solid-line"><span class="solid-label">Solid · ' + profile.solid.length + '</span>' + profile.solid.map(function (w) { return esc(w.term) + ' · ' + esc(levelName(w.level)); }).join(' &nbsp; ') + '</p>'
      : '<p class="solid-line"><span class="solid-label">Solid</span>none yet — rate a word Explain or higher in your next calibration.</p>';
    return lumeHead('profile') +
      '<div class="profile" data-scroll="screen"><div class="prof-inner">' +
      '<div class="prof-top"><button class="back-quiet" type="button" data-action="go-desk">' + icon('arrowLeft', 13) + ' Desk</button><button class="link-quiet" type="button" data-action="recalibrate">' + icon('refresh', 12) + ' Re-calibrate</button></div>' +
      '<header class="prof-head"><div class="eyebrow"><span class="dot amber"></span> Profile · updated today</div><h1>Where you stand</h1>' +
      '<p class="prof-id"><b>' + esc(identity) + '</b>' + (cal.domains && cal.domains.length ? ' · ' + cal.domains.map(esc).join(' · ') : '') + '</p>' +
      (cal.goal ? '<p class="prof-goal"><b>Your goal</b><em>“' + esc(cal.goal) + '”</em></p>' : '') + '</header>' +
      nextStepHtml(profile) +
      (rows.length ? '<section class="prof-section" aria-labelledby="also-title"><h2 id="also-title">Also worth knowing</h2>' + rows.join('') + '</section>' : '') +
      '<section class="prof-section" aria-labelledby="solid-title"><h2 id="solid-title">Where you are solid</h2>' + solidHtml + '<p class="snapshot-note">A snapshot, not a grade. Re-calibrate whenever the work changes — the quick check costs seconds, a call costs a day.</p></section>' +
      '</div></div>';
  }

  /* ---------- generate modal ---------- */
  function renderModal() {
    if (!ui.generateOpen) { modalRoot.innerHTML = ''; return; }
    const d = ui.generateDraft;
    const lengths = ['4 lessons · about 1 hour', '5 lessons · 2–3 hours', '6 lessons · 2–3 hours'];
    modalRoot.innerHTML = '<div class="modal-scrim"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="gen-title">' +
      '<div class="modal-head"><h2 id="gen-title">Generate a path</h2><button class="icon-btn" type="button" data-action="close-generate" aria-label="Close">' + icon('x', 14) + '</button></div>' +
      '<p class="modal-lede">The tutor writes a new path into this repository in the same format as the curated ones. You send the brief in the Lume chat; Desk picks the file up when it lands.</p>' +
      '<div class="form-field"><label for="gen-topic">Topic</label><input id="gen-topic" type="text" data-field="gen-topic" value="' + esc(d.topic) + '" placeholder="e.g. Terraform for a small team" autocomplete="off"></div>' +
      '<div class="form-row">' +
        '<div class="form-field"><label for="gen-level">Your level</label><select id="gen-level" data-field="gen-level"><option value="starter"' + (d.level === 'starter' ? ' selected' : '') + '>Starting out</option><option value="practitioner"' + (d.level === 'practitioner' ? ' selected' : '') + '>I already build software</option></select></div>' +
        '<div class="form-field"><label for="gen-length">Length</label><select id="gen-length" data-field="gen-length">' + lengths.map(function (x) { return '<option value="' + esc(x) + '"' + (d.length === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></div>' +
      '</div>' +
      '<p class="modal-note">Content language: ' + esc(languageLabel(state.settings.contentLocale)) + ' · Voice: ' + esc(state.settings.voice) + ' · Saved under <code>.lantern/lume/tracks/custom/</code></p>' +
      '<div class="modal-foot"><span class="mf-note">Nothing is written until you send the brief in the chat.</span><div class="mf-actions"><button class="btn ghost" type="button" data-action="close-generate">Cancel</button><button class="btn primary" type="button" data-action="generate-submit">' + icon('sparkles', 13) + ' Attach brief to the tutor</button></div></div>' +
      '</div></div>';
  }
  function openGenerate() {
    ui.settingsOpen = false;
    ui.generateOpen = true;
    renderModal();
    const input = document.getElementById('gen-topic');
    if (input) { input.focus(); const v = input.value; try { input.setSelectionRange(v.length, v.length); } catch (e) { /* ignore */ } }
  }
  function closeGenerate() {
    ui.generateOpen = false;
    renderModal();
    ui.focusSelector = '[data-action="open-generate"]';
    applyFocus();
  }

  /* ---------- agent context helpers ---------- */
  function voicePref() { return state.settings.voice; }
  function localePref() { return state.settings.contentLocale; }
  function commonLines(track, lesson, step, index, extraLines) {
    const lines = ['Track: ' + track.title, 'Lesson: ' + lesson.title];
    if (step) {
      lines.push('Step ' + (index + 1) + ' of ' + stepsFor(lesson).length + ' · ' + stepLabel(step) + ' — ' + stepTitle(step, lesson));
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
    const attempt = attemptText(ctx.step, ctx.step.type === 'lab' ? keyForLab(ctx.step.id) : '');
    const lines = commonLines(ctx.track, ctx.lesson, ctx.step, ctx.i, [attempt ? 'Learner attempt so far: ' + attempt : 'The learner is on this step and wants a nudge.']);
    attachViaChat('tutor', 'Step ' + (ctx.i + 1) + ' · ' + stepLabel(ctx.step), lines.join('\n'));
  }
  function uiTrack() { return getTrack(ui.pathId) || tracks[0]; }
  function attachExaminer(lesson, step, key) {
    const answer = ui.explain[key] !== undefined ? ui.explain[key] : ((state.results[key] && state.results[key].answer) || '');
    const blockIndex = lesson.blocks.indexOf(step);
    const ctx = currentContext();
    const stepIndex = ctx && ctx.step === step ? ctx.i : Math.max(1, blockIndex + 1);
    const lines = commonLines(uiTrack(), lesson, step, stepIndex, [
      'Rubric:', step.rubric.map(function (r) { return '- ' + r; }).join('\n'),
      'Learner answer:', answer || '(empty — the learner would like to talk about the rubric first)'
    ]);
    attachViaChat('examiner', 'Explain · your answer', lines.join('\n'));
  }
  function attachProbeToInterviewer() {
    if (!calibration) return;
    const probe = calibration.probe;
    const chosen = probeOptionById(probeSelected());
    const lines = [
      'Calibration probe · ' + (probeWordRecord() ? probeWordRecord().term : 'concept'),
      'Question: ' + plainMd(probe.question),
      'Learner picked: ' + (chosen ? plainMd(chosen.text) : '(nothing yet)'),
      'Outcome in the quick check: ' + (state.cal.probeChecked ? (state.cal.probeChoice || 'not checked yet') : 'not checked yet'),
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
      'Counterparty: ' + step.scenario.role.replace(/^You:\s*/, ''),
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
    ui.scrollFeedback = true;
    persist();
    render({ keepScroll: true });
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
      render({ keepScroll: true });
      showToast('Prepared ' + step.files.length + ' file' + (step.files.length === 1 ? '' : 's') + ' under .lantern/lume/' + prefix);
    }
  }

  function submitGenerateBrief() {
    const d = ui.generateDraft;
    const topic = String(d.topic || '').trim();
    if (!topic) {
      showToast('Give the path a topic first.');
      const input = document.getElementById('gen-topic');
      if (input) input.focus();
      return;
    }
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
    ui.screen = 'desk';
    render({ keepScroll: true });
  }

  function performAction(action, el, event) {
    switch (action) {
      case 'go-desk': case 'go-library': goDesk(); break;
      case 'go-review': goReview(); break;
      case 'go-profile': goProfile(); break;
      case 'calibrate': case 'recalibrate': goCalibrate(); break;
      case 'cal-cancel': if (state.cal.done) goProfile(); else goDesk(); break;
      case 'toggle-settings':
        ui.settingsOpen = !ui.settingsOpen;
        ui.focusSelector = ui.settingsOpen ? '#setLang' : '.settings-btn';
        render({ keepScroll: true });
        break;
      case 'open-path': openPath(el.dataset.track); break;
      case 'continue-track': continueTrack(el.dataset.track); break;
      case 'continue-lesson': openLesson(el.dataset.track, el.dataset.lesson); break;
      case 'open-lesson': openLesson(el.dataset.track, el.dataset.lesson); break;
      case 'open-bridge': case 'start-bridge': openBridge(0); break;
      case 'start-table': startTableFromProfile(); break;
      case 'goto-step': goStep(Number(el.dataset.step)); break;
      case 'next-step': goStep((ui.stepIndex || 0) + 1); break;
      case 'prev-step': goStep((ui.stepIndex || 0) - 1); break;
      case 'ask-tutor': attachTutorForCurrentStep(); break;
      case 'option': {
        const key = keyForLab(el.dataset.lab);
        ui.choices[key] = el.dataset.option;
        delete state.results[key];
        persist();
        render({ keepScroll: true });
        break;
      }
      case 'check-lab': checkLab(el.dataset.kind, el.dataset.lab); break;
      case 'order-add': {
        const found = findLabStep(el.dataset.lab);
        if (!found) break;
        const st = orderStateFor(found.step, found.key);
        if (st.answer.indexOf(el.dataset.id) === -1) st.answer.push(el.dataset.id);
        delete state.results[found.key];
        ui.focusSelector = '[data-action="order-remove"][data-lab="' + found.step.id + '"][data-id="' + el.dataset.id + '"]';
        persist();
        render({ keepScroll: true });
        break;
      }
      case 'order-remove': {
        const found = findLabStep(el.dataset.lab);
        if (!found) break;
        const st = orderStateFor(found.step, found.key);
        st.answer = st.answer.filter(function (id) { return id !== el.dataset.id; });
        delete state.results[found.key];
        ui.focusSelector = '[data-action="order-add"][data-lab="' + found.step.id + '"][data-id="' + el.dataset.id + '"]';
        persist();
        render({ keepScroll: true });
        break;
      }
      case 'order-reset': {
        const found = findLabStep(el.dataset.lab);
        if (!found) break;
        ui.orders[found.key] = { answer: [] };
        delete state.results[found.key];
        persist();
        render({ keepScroll: true });
        break;
      }
      case 'build-solution': {
        const found = findLabStep(el.dataset.lab);
        if (!found || !found.step.solution) break;
        ui.build[found.key] = found.step.solution;
        delete state.results[found.key];
        ui.focusSelector = '.editor-area';
        persist();
        render({ keepScroll: true });
        showToast('Worked example loaded — press Check to see it pass.');
        break;
      }
      case 'explain-mark': {
        const key = keyForLab(el.dataset.lab);
        const prev = state.results[key] || {};
        state.results[key] = { status: 'passed', marked: true, answer: ui.explain[key] !== undefined ? ui.explain[key] : (prev.answer || '') };
        ui.focusSelector = '#sitPrimary';
        persist();
        render({ keepScroll: true });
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
      case 'cal-role':
        state.cal.role = el.dataset.value || '';
        persist();
        render({ keepScroll: true });
        break;
      case 'cal-toggle-stack':
        toggleIn(state.cal.stack, el.dataset.value);
        persist();
        render({ keepScroll: true });
        break;
      case 'cal-toggle-domain':
        toggleIn(state.cal.domains, el.dataset.value);
        persist();
        render({ keepScroll: true });
        break;
      case 'cal-level': {
        const wordId = el.dataset.word;
        state.cal.words[wordId] = Number(el.dataset.level);
        if (calibration && wordId === calibration.probe.wordId) {
          state.cal.probeChecked = false;
          state.cal.probeChoice = null;
          state.cal.probeOption = null;
          ui.calChoice = null;
        }
        persist();
        render({ keepScroll: true });
        break;
      }
      case 'cal-probe-option':
        ui.calChoice = el.dataset.option || null;
        state.cal.probeOption = ui.calChoice;
        state.cal.probeChecked = false;
        state.cal.probeChoice = null;
        persist();
        render({ keepScroll: true });
        break;
      case 'cal-probe': {
        if (!calibration) break;
        const selected = probeSelected();
        if (!selected) { showToast('Pick the closest answer first.'); break; }
        state.cal.probeChecked = true;
        state.cal.probeChoice = selected === calibration.probe.correct ? 'correct' : 'misconception';
        persist();
        ui.scrollToProbe = true;
        render({ keepScroll: true });
        break;
      }
      case 'cal-interviewer': attachProbeToInterviewer(); break;
      case 'cal-finish':
        state.cal.done = true;
        persist();
        preferBridgeTrack();
        ui.screen = 'profile';
        render();
        showToast('Profile saved — this is where you stand.');
        break;
      case 'fix-probe':
        if (!calibration) break;
        preferBridgeTrack();
        ui.screen = 'calibrate';
        ui.scrollToProbe = true;
        render();
        break;
      case 'table-option': {
        const key = keyForLab(el.dataset.lab);
        const pb = tableStateFor(key);
        pb.choice = el.dataset.option || null;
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
        state.results[key] = { status: pb.turn >= step.turns.length ? 'passed' : 'in-progress', turn: pb.turn, log: pb.log.slice() };
        persist();
        ui.scrollTable = true;
        render({ keepScroll: true });
        break;
      }
      case 'table-live': {
        const found = findLabStep(el.dataset.lab);
        if (found) startTableLive(found.step);
        break;
      }
      case 'review-reveal': revealReview(); break;
      case 'review-grade': gradeReviewCard(el.dataset.grade); break;
      case 'open-generate': openGenerate(); break;
      case 'close-generate': closeGenerate(); break;
      case 'generate-submit': submitGenerateBrief(); break;
      case 'refresh-library': refreshCustomTracks(true); break;
      default: break;
    }
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (event) {
    const target = event.target;
    if (!target || !target.closest) return;
    if (target.classList && target.classList.contains('modal-scrim')) { closeGenerate(); return; }
    const el = target.closest('[data-action]');
    if (ui.settingsOpen && !target.closest('.settings-wrap')) {
      ui.settingsOpen = false;
      render({ keepScroll: true });
      if (!el) return;
      if (KEEP_FOCUS[el.dataset.action]) ui.focusSelector = selectorFor(el);
      performAction(el.dataset.action, el, event);
      return;
    }
    if (!el) return;
    if (el.disabled) return;
    const action = el.dataset.action;
    if (KEEP_FOCUS[action]) ui.focusSelector = selectorFor(el);
    performAction(action, el, event);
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
      const lc = document.getElementById('liveCard');
      if (lc) lc.innerHTML = renderLiveCard();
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
      const label = document.getElementById('settingsLabel');
      if (label) label.textContent = settingsLabelText();
      showToast('Content language set to ' + languageLabel(state.settings.contentLocale) + ' — the tutor and generated paths will use it.');
    } else if (field === 'voice') {
      state.settings.voice = VOICES[el.value] ? el.value : 'mentor';
      persist();
      const label = document.getElementById('settingsLabel');
      if (label) label.textContent = settingsLabelText();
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
      ui.focusSelector = '[data-field="guided"][data-lab="' + el.dataset.lab + '"][data-index="' + el.dataset.index + '"]';
      render({ keepScroll: true });
    } else if (field === 'gen-level') {
      ui.generateDraft.level = el.value;
    } else if (field === 'gen-length') {
      ui.generateDraft.length = el.value;
    }
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      if (ui.generateOpen) { closeGenerate(); return; }
      if (ui.settingsOpen) {
        ui.settingsOpen = false;
        ui.focusSelector = '.settings-btn';
        render({ keepScroll: true });
        return;
      }
    }
    if (ui.generateOpen) {
      if (event.key === 'Tab') trapFocus(event, '.modal');
      return;
    }
    if (ui.screen !== 'review') return;
    const ae = document.activeElement;
    if (ae && ae.closest && ae.closest('input, textarea, select, [contenteditable]')) return;
    if (event.code === 'Space' || event.key === ' ') {
      if (ae && ae.closest && ae.closest('#view button, #view a')) return;
      event.preventDefault();
      if (!ui.review.revealed) revealReview();
      return;
    }
    if ((event.key === '1' || event.key === '2') && ui.review.revealed) {
      event.preventDefault();
      gradeReviewCard(event.key === '1' ? 'got' : 'missed');
    }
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
