/* Lume — design study runtime (static, in-memory demo). */
(function () {
  const DATA = window.LUME_DATA;
  if (!DATA) return;
  const VARIANT = document.body.dataset.variant || 'a';
  const CAL = document.body.dataset.calibration === 'true';
  const CAL_DATA = CAL ? (window.LUME_CAL || null) : null;
  const VARIANT_LABEL = CAL ? 'Calibration' : ({ a: 'Aula', b: 'Manuale', c: 'Officina' }[VARIANT] || 'Study');

  // ---------- tiny utilities ----------
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const stripHtml = (s) => String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const pad = (n) => String(n).padStart(2, '0');

  const ICONS = {
    panelLeft: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    panelRight: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    gitBranch: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="7" r="2.2"/><path d="M6 8.2v7.6M18 9.2V11a4 4 0 0 1-4 4H8.2"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    chevronRight: '<path d="M9 6l6 6-6 6"/>',
    chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
    chevronsLeft: '<path d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/>',
    chevronsRight: '<path d="M13 7l5 5-5 5M6 7l5 5-5 5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    layout: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M3.5 9h17M9 9v11"/>',
    sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    map: '<path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4zM9 4v14M15 6v14"/>',
    files: '<path d="M7 3.5h6l4 4V19A1.5 1.5 0 0 1 15.5 20.5h-8.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13 3.5V8h4"/>',
    changes: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="7" r="2.2"/><path d="M6 8.2v7.6M18 9.2V11a4 4 0 0 1-4 4H8.2"/>',
    coverage: '<path d="M4 19V9M10 19V5M16 19v-7M20 19H4"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>',
    puzzle: '<path d="M9.5 4a2 2 0 0 1 4 0v1.5H17a1.5 1.5 0 0 1 1.5 1.5v3.5H17a2 2 0 0 0 0 4h1.5V18a1.5 1.5 0 0 1-1.5 1.5h-4V18a2 2 0 0 0-4 0v1.5H6.5A1.5 1.5 0 0 1 5 18v-3.5h1.5a2 2 0 0 0 0-4H5V7a1.5 1.5 0 0 1 1.5-1.5h3z"/>',
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    play: '<path d="M8 5.5v13l11-6.5z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    layers: '<path d="M12 3.5l8.5 4.5L12 12.5 3.5 8z"/><path d="M4.5 12.5L12 16.5l7.5-4M4.5 16.5L12 20.5l7.5-4"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.4 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.4-3.5-8.5s1-6 3.5-8.5z"/>',
    file: '<path d="M7 3.5h6l4 4V19A1.5 1.5 0 0 1 15.5 20.5h-8.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13 3.5V8h4"/>',
    terminal: '<path d="M4.5 7l4.5 4.5L4.5 16M12 17h7"/>',
    copy: '<rect x="9" y="9" width="10.5" height="10.5" rx="2"/><path d="M6 15H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 4h8a1.5 1.5 0 0 1 1.5 1.5V6"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/>',
    shield: '<path d="M12 3.5l7 3v5c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9v-5z"/>',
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
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 13.4a5.5 5.5 0 0 1 3 6.1"/>',
    grip: '<circle cx="9" cy="7" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="7" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="17" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="17" r="1.2" fill="currentColor" stroke="none"/>'
  };
  function icon(name, cls) {
    return `<svg class="icon${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }
  const brandSvg = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2L19.2 12 12 20.8 4.8 12z" fill="currentColor"/><circle cx="12" cy="12" r="2.3" fill="var(--blue-fill)"/></svg>`;

  function hl(code, lang) {
    const rules = {
      dockerfile: [/(#[^\n]*)|("(?:[^"\\]|\\.)*"|'[^']*')|(\b(?:FROM|AS|WORKDIR|COPY|ADD|RUN|CMD|ENTRYPOINT|EXPOSE|USER|ENV|ARG|VOLUME|LABEL|HEALTHCHECK|SHELL)\b)|(--[a-z][a-z-]*(?:=\S+)?)/g, 'flag'],
      rust: [/(\/\/[^\n]*)|("(?:[^"\\]|\\.)*")|(\b(?:fn|let|mut|struct|enum|impl|trait|pub|use|mod|match|if|else|for|while|loop|return|self|Self|String|Option|Result|Some|None|Ok|Err|Copy|clone|println)\b)|(\b\d+\b)/g, 'num'],
      yaml: [/(#[^\n]*)|("(?:[^"\\]|\\.)*"|'[^']*')|(^[ \t]*[A-Za-z0-9_.-]+(?=:))|(\b(?:true|false|null)\b)/gm, 'num']
    };
    const rule = rules[lang];
    if (!rule) return esc(code);
    const re = rule[0];
    let out = '', last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(code))) {
      out += esc(code.slice(last, m.index));
      let cls = '';
      if (m[1]) cls = 'tok-com';
      else if (m[2]) cls = 'tok-str';
      else if (m[3]) cls = 'tok-kw';
      else if (m[4]) cls = rule[1] === 'flag' ? 'tok-flag' : 'tok-num';
      out += `<span class="${cls}">${esc(m[0])}</span>`;
      last = m.index + m[0].length;
    }
    out += esc(code.slice(last));
    return out;
  }

  // ---------- theme ----------
  function initTheme() {
    try {
      const t = localStorage.getItem('lantern-study-theme');
      if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    } catch (e) { /* file:// can block storage */ }
  }
  function toggleTheme() {
    const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('lantern-study-theme', next); } catch (e) { /* ignore */ }
  }

  // ---------- state ----------
  function freshState() {
    return {
      screen: CAL ? 'profile' : 'lesson',
      pathId: 'devops-for-developers',
      lessonByPath: { 'devops-for-developers': 'dockerfile', 'rust-for-typescript-developers': 'ownership' },
      stepByLesson: { 'devops-for-developers::dockerfile': 2, 'rust-for-typescript-developers::ownership': 0, 'devops-for-developers::service-account': 0 },
      stepIndex: 2,
      bFocus: 0,
      sidebarOpen: CAL ? false : true,
      dockOpen: CAL ? false : true,
      briefCollapsed: false,
      language: 'en',
      results: {},
      choices: {},
      fills: {},
      orders: {},
      build: {},
      explain: {},
      guided: {},
      pushback: {},
      calStep: 0,
      calProbeDone: false,
      calProbeText: CAL && window.LUME_CAL ? window.LUME_CAL.probe.sampleAnswer : '',
      calDone: CAL,
      cal: CAL && window.LUME_CAL ? JSON.parse(JSON.stringify(window.LUME_CAL.profile)) : null,
      generateOpen: false,
      generateDraft: { topic: '', level: 'practitioner', length: '2–3 hours' },
      reviewRevealed: {},
      reviewDone: {},
      dock: {
        skill: 'tutor',
        attachment: null,
        messages: [{
          role: 'assistant', tag: 'tutor',
          html: '<p>I\u2019m the Lume tutor. Work through a step and attach it when you want a nudge \u2014 I\u2019ll give one hint at a time, not the finished answer.</p><p>Switch tone in Settings: <strong>Mentor</strong> is the default.</p>'
        }]
      },
      dockDraft: ''
    };
  }
  let state = freshState();

  // ---------- derived helpers ----------
  const pathById = (id) => DATA.paths.find((p) => p.id === id) || DATA.paths[0];
  function activePath() { return pathById(state.pathId); }
  function activeLessonId() { const p = activePath(); return state.lessonByPath[p.id] || p.activeLessonId; }
  function bridgeRunner() { return CAL && CAL_DATA ? CAL_DATA.bridgeLesson : null; }
  function isBridge() { return CAL && activeLessonId() === 'service-account'; }
  function runnerFor(p, lid) { if (p.runners[lid]) return p.runners[lid]; if (CAL && lid === 'service-account') return bridgeRunner(); return null; }
  function activeRunner() { return runnerFor(activePath(), activeLessonId()); }
  function activeLesson() { const p = activePath(); if (isBridge()) return { id: 'service-account', n: 'B', title: 'Service accounts, conversation-ready', minutes: 8, status: 'current' }; return p.lessons.find((l) => l.id === activeLessonId()) || p.lessons[0]; }
  function lessonPos() { const p = activePath(); if (isBridge()) return 0; return Math.max(1, p.lessons.findIndex((l) => l.id === activeLessonId()) + 1); }
  function ctxKey(labId) { return `${state.pathId}::${activeLessonId()}::${labId}`; }
  function stepByKey(key) { const r = activeRunner(); return r ? r.steps : []; }
  function reviewCards() { const base = DATA.review.cards.slice(); if (CAL && CAL_DATA && CAL_DATA.reviewCard) base.push(CAL_DATA.reviewCard); return base; }
  function dueCount() { return reviewCards().filter((c) => !state.reviewDone[c.id]).length; }
  function languageLabel(v) { return { en: 'English', it: 'Italiano', de: 'Deutsch' }[v] || 'English'; }

  // ---------- app shell ----------
  const appEl = document.getElementById('app');
  const pillEl = document.getElementById('study-pill');
  const toastEl = document.getElementById('toast');
  const modalEl = document.getElementById('modal-root');
  let elTop, elWorkspace, elSide, elStage, elDock, elFoot;

  function mountShell() {
    appEl.innerHTML = `<header id="topbar" class="topbar"></header>
      <div class="workspace" id="workspace">
        <aside class="side-card" id="side-card" aria-label="Plugins"></aside>
        <main class="stage" id="stage" tabindex="-1"></main>
        <aside class="right-dock" id="dock" aria-label="Agent"></aside>
      </div>
      <footer class="footbar" id="footbar"></footer>`;
    elTop = document.getElementById('topbar');
    elWorkspace = document.getElementById('workspace');
    elSide = document.getElementById('side-card');
    elStage = document.getElementById('stage');
    elDock = document.getElementById('dock');
    elFoot = document.getElementById('footbar');
  }

  function renderTopbar() {
    elTop.innerHTML = `<a class="brand" href="index.html" title="Lantern — design study"><span class="brand-mark">${brandSvg}</span><span class="brand-name">Lantern</span></a>
      <button class="icon-btn" type="button" data-action="toggle-sidebar" aria-label="Toggle sidebar" title="Toggle sidebar">${icon('panelLeft')}</button>
      <button class="repo-pill" type="button" aria-label="Repository storyroom on branch main">
        ${icon('folder')}<span class="repo-name">storyroom</span><span class="repo-branch">${icon('gitBranch')} main</span>${icon('chevronDown', 'chev')}
      </button>
      <div class="top-context"><span class="crumb">Plugins</span><span class="crumb-sep">›</span><span class="crumb current">Lume</span></div>
      <div class="top-actions">
        <div class="mode-toggle" role="group" aria-label="Workspace mode">
          <span class="mode-opt active">${icon('layout')}Workbench</span>
          <span class="mode-opt">${icon('sparkles')}Agent</span>
        </div>
        <button class="icon-btn" type="button" data-action="toggle-dock" aria-label="Toggle Agent dock" title="Toggle Agent dock">${icon('panelRight')}</button>
        <button class="icon-btn" type="button" data-action="theme" aria-label="Switch theme" title="Switch theme"><span class="icon-dark">${icon('sun')}</span><span class="icon-light">${icon('moon')}</span></button>
        <button class="icon-btn" type="button" aria-label="Settings" title="Settings">${icon('sliders')}</button>
      </div>`;
  }

  function renderFoot() {
    elFoot.innerHTML = `<div class="foot-left"><button class="foot-tab" type="button">${icon('terminal')} Terminal</button><button class="foot-tab" type="button">Problems</button></div>
      <div class="foot-right"><span class="foot-meta">${icon('map')} code map</span><span class="foot-meta"><span class="dot green"></span>Agent</span><span class="foot-meta">Read-only</span></div>`;
  }

  function renderSidebar() {
    const path = activePath();
    const curLesson = activeLessonId();
    const bridgeActive = CAL && state.screen === 'lesson' && isBridge();
    const bridgeItem = CAL ? `<button class="sp-item${bridgeActive ? ' sel' : ''}" type="button" data-action="open-lesson" data-path="${path.id}" data-lesson="service-account"${bridgeActive ? ' aria-current="page"' : ''}><span class="sp-n">B</span><span class="sp-label">Service accounts · bridge</span><span class="sp-count">8</span></button>` : '';
    const lessonsHtml = path.lessons.map((l, idx) => {
      const isActive = !bridgeActive && (state.screen === 'lesson' || state.screen === 'path') && l.id === curLesson;
      const row = `<button class="sp-item${isActive ? ' sel' : ''}" type="button" data-action="open-lesson" data-path="${path.id}" data-lesson="${l.id}"${isActive ? ' aria-current="page"' : ''}>
        <span class="sp-n">${l.n}</span><span class="sp-label">${esc(l.title)}</span><span class="sp-count">${l.minutes}</span>
      </button>`;
      return (path.id === 'devops-for-developers' && idx === 4 ? bridgeItem + row : row);
    }).join('');
    elSide.innerHTML = `<nav class="rail" aria-label="Plugins">
        <div class="rail-top">
          <button class="rail-btn" type="button" title="System map" aria-label="System map">${icon('map')}</button>
          <button class="rail-btn" type="button" title="Files" aria-label="Files">${icon('files')}</button>
          <button class="rail-btn" type="button" title="Git" aria-label="Git">${icon('changes')}</button>
          <button class="rail-btn" type="button" title="Coverage & syllabus" aria-label="Coverage and syllabus">${icon('coverage')}</button>
          <button class="rail-btn active" type="button" title="Lume" aria-label="Lume" aria-current="page">${icon('book')}</button>
        </div>
        <div class="rail-bottom">
          <button class="rail-btn" type="button" title="Plugins & Marketplace" aria-label="Plugins and Marketplace">${icon('puzzle')}</button>
        </div>
      </nav>
      <aside class="side-panel" aria-label="Lume outline">
        <div class="sp-head">
          <div class="sp-title-row"><span class="sp-icon">${icon('book')}</span><span class="sp-title">Lume</span></div>
          <div class="sp-sub">Short paths. Theory, then hands on.</div>
        </div>
        <div class="sp-scroll">
          <div class="sp-section">
            <div class="sp-heading">${esc(path.title)}</div>
            ${lessonsHtml}
          </div>
          <div class="sp-section">
            <div class="sp-heading">Lume</div>
            <button class="sp-item${state.screen === 'library' ? ' sel' : ''}" type="button" data-action="nav" data-screen="library"${state.screen === 'library' ? ' aria-current="page"' : ''}><span class="sp-label">Library</span><span class="sp-count">${DATA.paths.length}</span></button>
            <button class="sp-item${state.screen === 'review' ? ' sel' : ''}" type="button" data-action="nav" data-screen="review"${state.screen === 'review' ? ' aria-current="page"' : ''}><span class="sp-label">Review</span><span class="sp-count">${dueCount()}</span></button>
            ${CAL ? `<button class="sp-item${state.screen === 'profile' ? ' sel' : ''}" type="button" data-action="nav" data-screen="profile"${state.screen === 'profile' ? ' aria-current="page"' : ''}><span class="sp-label">Profile</span></button>` : `<a class="sp-item" href="A-calibration.html" title="Open the Calibration &amp; At the table study"><span class="sp-label">Profile</span><span class="sp-count">&#8599;</span></a>`}
          </div>
        </div>
        <div class="sp-foot">Custom interface · sandboxed surface · no network</div>
      </aside>`;
  }

  // ---------- shared snippets ----------
  function stepKindLabel(step) {
    if (step.type === 'intro') return { chip: 'Why', icon: 'target' };
    if (step.type === 'theory') return { chip: 'Mental model', icon: 'book' };
    if (step.type === 'done') return { chip: 'Done', icon: 'check' };
    return {
      predict: { chip: 'Predict', icon: 'eye' },
      fill: { chip: 'Fill in', icon: 'edit' },
      order: { chip: 'Order', icon: 'list' },
      build: { chip: 'Write', icon: 'code' },
      explain: { chip: 'Explain', icon: 'message' },
      guided: { chip: 'Try locally', icon: 'terminal' },
      pushback: { chip: 'At the table', icon: 'users' }
    }[step.kind] || { chip: 'Practice', icon: 'play' };
  }

  function codeCard(file, lang, code) {
    return `<div class="code-card"><div class="code-head"><span class="code-dots"><i></i><i></i><i></i></span><span class="code-file">${icon('file')} ${esc(file)}</span><span class="code-lang">${esc(lang || 'text')}</span></div><pre class="code-body"><code>${hl(code, lang)}</code></pre></div>`;
  }

  function layersVisual() {
    const rows = [
      ['FROM node:22-alpine', 'cached', 'cached'],
      ['WORKDIR /app', 'cached', 'cached'],
      ['COPY package.json package-lock.json ./', 'cached', 'cached'],
      ['RUN npm ci', 'cached', 'cached']
    ];
    const after = [['COPY . .', 'rebuilt'], ['RUN npm run build', 'rebuilt'], ['CMD ["node", "dist/server.js"]', 'metadata']];
    return `<div class="layers-vis"><div class="layers-title">${icon('layers')} What the cache sees, top to bottom</div>
      ${rows.map(([code, cls, note]) => `<div class="layer ${cls}"><span class="lico">${icon('check')}</span><span class="lcode">${esc(code)}</span><span class="lix">${note}</span></div>`).join('')}
      <div class="layer-marker">${icon('alert')} editing src/server.js breaks the cache here</div>
      ${after.map(([code, note]) => `<div class="layer ${note === 'rebuilt' ? 'break' : ''}"><span class="lico">${note === 'rebuilt' ? icon('review') : ''}</span><span class="lcode">${esc(code)}</span><span class="lix">${note}</span></div>`).join('')}
    </div>`;
  }

  function serviceAccountVisual() {
    return `<div class="sa-vis"><div class="sa-vis-title">${icon('users')} Two kinds of identity, one question</div>
      <div class="sa-vis-row"><span class="sa-vis-tag human">Human</span><span class="sa-vis-line">logs in with password + MFA</span><span class="sa-vis-side">a person</span></div>
      <div class="sa-vis-row"><span class="sa-vis-tag workload">Workload</span><span class="sa-vis-line">runs as a service account</span><span class="sa-vis-side">a pod, a pipeline, a job</span></div>
      <div class="sa-vis-foot">${icon('alert')} When a call fails with 401 or 403, ask: <b>which identity is calling, and who rotates it?</b></div>
    </div>`;
  }

  function feedbackHtml(kind, title, textHtml, actionHtml) {
    const cls = kind === 'ok' ? 'ok' : kind === 'bad' ? 'bad' : 'info';
    const ico = kind === 'ok' ? icon('check') : kind === 'bad' ? icon('x') : icon('target');
    return `<div class="feedback ${cls}"><span class="fb-icon">${ico}</span><div class="fb-body"><div class="fb-title">${title}</div><div class="fb-text">${textHtml}</div>${actionHtml ? `<div class="fb-action">${actionHtml}</div>` : ''}</div></div>`;
  }

  function introInner(runner) {
    return `<div class="intro-grid">
      <div class="panel"><div class="bench-title">${icon('target')} You\u2019ll use this when</div><ul class="tick-list">${runner.why.useCases.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul></div>
      <div class="panel"><div class="bench-title">${icon('shield')} When it\u2019s not worth it</div><ul class="whennot-list">${runner.why.whenNot.map((t) => `<li>${icon('x')}<span>${esc(t)}</span></li>`).join('')}</ul></div>
    </div>`;
  }

  function theoryInner(step) {
    return `<div class="bench-kicker">${icon('code')} ${esc(step.example.title)}</div>
      ${codeCard(step.example.file, step.example.language, step.example.code)}
      ${step.visual === 'layers' ? layersVisual() : step.visual === 'sa' ? serviceAccountVisual() : ''}
      <div class="example-note">${icon('lightbulb')}<span>${esc(step.example.explanation)}</span></div>`;
  }

  // ---------- lab pieces ----------
  function isBlankCorrect(blank, value) {
    const norm = String(value || '').trim().toLowerCase();
    return blank.answers.some((a) => a.toLowerCase() === norm);
  }

  function predictInner(step, key, showFeedback) {
    const choice = state.choices[key];
    const res = state.results[key];
    const options = step.options.map((o) => {
      let cls = 'option';
      const isResChoice = res && res.choice === o.id;
      if (isResChoice) cls += res.status === 'passed' ? ' correct' : ' wrong';
      else if (choice === o.id) cls += ' sel';
      const mark = isResChoice ? icon(res.status === 'passed' ? 'check' : 'x') : '';
      return `<button type="button" class="${cls}" data-action="option" data-lab="${step.id}" data-option="${o.id}" role="radio" aria-checked="${choice === o.id}"><span class="radio">${mark}</span><span>${o.label}</span></button>`;
    }).join('');
    let fb = '';
    if (showFeedback !== false && res) {
      const chosen = step.options.find((o) => o.id === res.choice);
      if (res.status === 'passed') fb = feedbackHtml('ok', 'Correct', step.explanationHtml);
      else fb = feedbackHtml('bad', 'Not quite', `<p>${chosen ? chosen.reason : ''}</p><p>Pick another option and check again.</p>`);
    }
    return codeCard(step.code.file, step.code.language, step.code.code) + `<div class="options" role="radiogroup" aria-label="Answer options">${options}</div>` + fb;
  }

  function fillFeedback(step, res, vals) {
    if (!res) return '';
    if (res.status === 'passed') return feedbackHtml('ok', 'Correct', step.explanationHtml);
    const blanks = step.blanks.map((b) => isBlankCorrect(b, (vals || {})[b.id] || ''));
    const wrong = blanks.filter((x) => !x).length;
    return feedbackHtml('bad', 'Not quite', `<p>${wrong} of ${blanks.length} blanks still need another look. The highlighted gaps are the ones to revisit.</p>`);
  }

  function fillInner(step, key, showFeedback) {
    const vals = state.fills[key] || {};
    const res = state.results[key];
    const parts = step.template.split(/(\{\{[a-z]+\}\})/g);
    const body = parts.map((part) => {
      const m = part.match(/^\{\{([a-z]+)\}\}$/);
      if (!m) return esc(part);
      const b = step.blanks.find((x) => x.id === m[1]);
      if (!b) return '';
      let cls = 'blank';
      if (res) cls += isBlankCorrect(b, vals[b.id] || '') ? ' ok' : ' bad';
      return `<input class="${cls}" data-field="fill" data-lab="${step.id}" data-blank="${b.id}" value="${esc(vals[b.id] || '')}" placeholder="${esc(b.placeholder || '')}" style="width:calc(${b.size}ch + 18px)" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${esc(b.placeholder || b.id)}">`;
    }).join('');
    return `<div class="code-card fill-editor"><div class="code-head"><span class="code-dots"><i></i><i></i><i></i></span><span class="code-file">${icon('file')} ${esc(step.filename)}</span><span class="code-lang">${esc(step.language || 'Dockerfile')}</span></div><pre class="code-body"><code>${body}</code></pre></div>` + (showFeedback === false ? '' : fillFeedback(step, res, vals));
  }

  function orderFeedback(step, res) {
    const st = state.orders[ctxKey(step.id)] || { answer: [] };
    if (!res) return '';
    if (res.status === 'passed') return feedbackHtml('ok', 'Correct order', step.explanationHtml);
    const left = step.correct.length - st.answer.length;
    return feedbackHtml('bad', 'Not yet', `<p>${left > 0 ? `${left} line${left === 1 ? ' is' : 's are'} still in the pile. ` : ''}The lines marked with an \u00d7 are out of place. Move them and check again.</p>`);
  }

  function orderInner(step, key, showFeedback) {
    if (!state.orders[key]) state.orders[key] = { answer: [] };
    const st = state.orders[key];
    const res = state.results[key];
    const byId = (id) => step.lines.find((l) => l.id === id);
    const pileIds = step.initial.filter((id) => !st.answer.includes(id));
    const targetHtml = st.answer.length
      ? st.answer.map((id, idx) => {
        const ok = res && step.correct[idx] === id;
        const cls = 'line-chip in' + (res ? (ok ? ' ok' : ' bad') : '');
        return `<button type="button" class="${cls}" data-action="order-remove" data-lab="${step.id}" data-id="${id}" title="Remove line"><span class="lnum">${idx + 1}</span><span class="ltext">${esc(byId(id).text)}</span><span class="lmark">${res ? icon(ok ? 'check' : 'x') : icon('x')}</span></button>`;
      }).join('')
      : `<div class="order-empty">Click a line from the pile to add it here, in order.</div>`;
    const pileHtml = pileIds.length
      ? pileIds.map((id) => `<button type="button" class="line-chip" data-action="order-add" data-lab="${step.id}" data-id="${id}" title="Add line"><span class="grip">${icon('grip')}</span><span class="ltext">${esc(byId(id).text)}</span><span class="lmark">${icon('plus')}</span></button>`).join('')
      : `<div class="order-empty">All lines are in your Dockerfile. Click one there to send it back.</div>`;
    const reset = (st.answer.length || res) ? `<div class="bench-actions"><button class="btn ghost small" type="button" data-action="order-reset" data-lab="${step.id}">${icon('review')} Reset order</button></div>` : '';
    return `<div class="order-board">
      <div class="order-col"><div class="order-col-head"><span>Your Dockerfile</span><span>${st.answer.length} of ${step.correct.length}</span></div><div class="order-target${st.answer.length ? ' has-items' : ''}">${targetHtml}</div></div>
      <div class="order-col"><div class="order-col-head"><span>Line pile</span><span>${pileIds.length} left</span></div><div class="order-pile">${pileHtml}</div></div>
    </div>${reset}` + (showFeedback === false ? '' : orderFeedback(step, res));
  }

  function getBuildText(lab) {
    const key = ctxKey(lab.id);
    if (state.build[key] === undefined) state.build[key] = lab.starter;
    return state.build[key];
  }

  function checksListHtml(lab, key, bare) {
    const res = state.results[key];
    const states = res && res.checkStates;
    const passed = states ? states.filter(Boolean).length : 0;
    const head = bare ? '' : `<div class="checks-head"><span class="checks-title">${icon('check')} Requirements</span><span class="checks-count">${res ? `${passed} of ${lab.checks.length} passing` : `${lab.checks.length} checks`}</span></div>`;
    return `<div class="checks-card${bare ? ' bare' : ''}">${head}<ul class="checks-list">${lab.checks.map((c, i) => {
      let cls = 'check-row';
      let ico = '';
      if (states) { cls += states[i] ? ' pass' : ' fail'; ico = states[i] ? icon('check') : icon('x'); }
      return `<li class="${cls}"><span class="check-ico">${ico}</span><span class="check-text">${esc(c.label)}</span></li>`;
    }).join('')}</ul></div>`;
  }

  function buildFeedback(lab, key) {
    const res = state.results[key];
    if (!res) return '';
    if (res.status === 'passed') return feedbackHtml('ok', 'Correct', lab.explanationHtml);
    const states = res.checkStates || [];
    const passed = states.filter(Boolean).length;
    return feedbackHtml('bad', 'Not yet', `<p>${passed} of ${lab.checks.length} checks pass. Read the highlighted requirements and edit your Dockerfile.</p>`, `<button class="link-btn accent" type="button" data-action="build-solution" data-lab="${lab.id}">${icon('sparkles')} Load the worked example</button>`);
  }

  function buildEditor(lab) {
    return `<div class="editor"><div class="editor-head">${icon('file')} ${esc(lab.filename)}<span class="code-lang">editable</span></div><textarea data-field="build" data-lab="${lab.id}" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="${esc(lab.filename)} editor">${esc(getBuildText(lab))}</textarea></div>`;
  }

  function buildInner(step, key) {
    return buildEditor(step) + checksListHtml(step, key) + buildFeedback(step, key);
  }

  function guidedFilesSteps(step) {
    return `<div class="files-card"><div class="bench-title">${icon('folder')} Prepared in your plugin workspace</div>${step.files.map((f) => `<div class="file-row">${icon('file')}<span class="file-path">${esc(f.path)}</span><span class="file-note">${esc(f.note)}</span></div>`).join('')}</div>
      <div class="guided-steps">${step.steps.map((s, i) => `<div class="gstep"><span class="gstep-n">${i + 1}</span><div class="gstep-body"><div class="gstep-text">${esc(s.text)}</div><div class="cmd-row"><span class="cmd-text">${esc(s.cmd)}</span><button class="copy-btn" type="button" data-action="copy-cmd" data-cmd="${esc(s.cmd)}" aria-label="Copy command" title="Copy command">${icon('copy')}</button></div></div></div>`).join('')}</div>`;
  }

  function guidedExpected(step, key) {
    const g = state.guided[key] || [];
    const res = state.results[key];
    return `<div class="expected-card"><div class="expected-label">${icon('terminal')} What you should see</div><pre class="expected-out">${esc(step.expected)}</pre><div class="self-checks">${step.checkLabels.map((l, i) => `<label class="check-label"><input type="checkbox" data-field="guided" data-lab="${step.id}" data-index="${i}" ${g[i] ? 'checked' : ''}> <span>${esc(l)}</span></label>`).join('')}</div></div><p class="guided-note">${step.explanationHtml}</p>${res && res.status === 'passed' ? feedbackHtml('ok', 'Optional lab complete', '<p>You ran it on your own machine. That is the part no simulator can give you.</p>') : ''}`;
  }

  function guidedInner(step, key) {
    return guidedFilesSteps(step) + guidedExpected(step, key);
  }

  function explainPadRubric(step, key) {
    return `<div class="pad"><textarea data-field="explain" data-lab="${step.id}" placeholder="${esc(step.placeholder)}" aria-label="Your explanation">${esc(state.explain[key] || '')}</textarea></div>
      <div class="rubric"><div class="rubric-title">${esc(step.rubricTitle)}</div><ul>${step.rubric.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>`;
  }

  function explainMarkedNote(step, key) {
    const res = state.results[key];
    if (!res || res.status !== 'passed') return '';
    return feedbackHtml('ok', 'Marked as done', '<p>You can still ask the examiner to look at it; either way this idea comes back in your review in 1 day.</p>');
  }

  function explainInner(step, key) {
    return explainPadRubric(step, key) + `<div class="bench-actions"><button class="btn secondary" type="button" data-action="explain-examiner" data-lab="${step.id}">${icon('sparkles')} Check with the examiner</button><span class="quiet-note">Advisory: the examiner replies in the chat and does not run code.</span></div>` + explainMarkedNote(step, key);
  }

  function doneInner(runner) {
    const last = runner.steps[runner.steps.length - 1];
    const bridge = runner.id === 'service-account';
    const sched = bridge
      ? `<b>Tomorrow \u00b7 3 cards</b><span>The fact you just kept joins two cards from earlier lessons.</span>`
      : `<b>Tomorrow \u00b7 2 cards</b><span>One retrieval question from this lesson and one from the previous one.</span>`;
    const actions = bridge
      ? `<button class="btn primary" type="button" data-action="nav-profile">${icon('arrowLeft')} Back to profile</button><button class="btn secondary" type="button" data-action="nav" data-screen="review">${icon('review')} Open review</button>`
      : `<button class="btn primary" type="button" data-action="nav" data-screen="path">${icon('arrowLeft')} Back to path</button><button class="btn secondary" type="button" data-action="nav" data-screen="review">${icon('review')} Open review</button>`;
    return `<div class="done-wrap">
      <div class="panel"><div class="bench-title">${icon('check')} What you can do now</div><div class="done-para rich">${last.bodyHtml}</div><ul class="tick-list done-check-list" style="margin-top:10px">${last.takeaways.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul></div>
      ${runner.pitfalls ? `<div class="pitfall">${icon('alert')}<div><b>${esc(runner.pitfalls.title)}</b><span>${esc(runner.pitfalls.detail)}</span></div></div>` : ''}
      <div class="panel"><div class="bench-title">${icon('calendar')} Review scheduled</div><div class="review-sched"><span class="sched-badge">${icon('calendar')}</span><div class="sched-text">${sched}</div></div></div>
      <div class="done-actions">${actions}</div>
    </div>`;
  }

  function leadInHtml(runner, i) {
    const step = runner.steps[i];
    return step.type === 'intro' ? `<p>${runner.why.summary}</p>` : step.type === 'theory' || step.type === 'done' ? step.bodyHtml : step.promptHtml;
  }

  function guideAsk() {
    return `<button class="guide-ask" type="button" data-action="ask-tutor">${icon('sparkles')} Ask the tutor</button>`;
  }

  function primaryBtnHtml(step, small) {
    const size = small ? ' small' : '';
    if (step.type === 'intro' || step.type === 'theory') return `<button class="btn primary${size}" type="button" data-action="next-step">Continue ${icon('arrowRight')}</button>`;
    if (step.type === 'done') return '';
    const res = state.results[ctxKey(step.id)];
    if (res && res.status === 'passed') return `<button class="btn primary${size}" type="button" data-action="next-step">Continue ${icon('arrowRight')}</button>`;
    const retry = res ? true : false;
    if (step.kind === 'pushback') return `<button class="btn primary${size}" type="button" data-action="table-send" data-lab="${step.id}">Send reply</button>`;
    switch (step.kind) {
      case 'predict': return `<button class="btn primary${size}" type="button" data-action="check-predict" data-lab="${step.id}">${retry ? 'Try again' : 'Check answer'}</button>`;
      case 'fill': return `<button class="btn primary${size}" type="button" data-action="check-fill" data-lab="${step.id}">${retry ? 'Try again' : 'Check answers'}</button>`;
      case 'order': return `<button class="btn primary${size}" type="button" data-action="check-order" data-lab="${step.id}">${retry ? 'Try again' : 'Check order'}</button>`;
      case 'build': return `<button class="btn primary${size}" type="button" data-action="check-build" data-lab="${step.id}">${retry ? 'Check again' : 'Check my Dockerfile'}</button>`;
      case 'explain': return `<button class="btn primary${size}" type="button" data-action="explain-mark" data-lab="${step.id}">Mark as done</button>`;
      case 'guided': return `<button class="btn primary${size}" type="button" data-action="next-step">Continue ${icon('arrowRight')}</button>`;
      default: return `<button class="btn primary${size}" type="button" data-action="next-step">Continue ${icon('arrowRight')}</button>`;
    }
  }

  function segmentsHtml(runner, i) {
    return `<div class="segments" aria-hidden="true">${runner.steps.map((s, j) => `<span class="${j < i ? 'done' : j === i ? 'current' : ''}"></span>`).join('')}</div>`;
  }

  // ---------- Variant A: Aula ----------
  function renderLibraryA() {
    const cards = DATA.paths.map((p) => {
      const started = p.doneCount > 0;
      const pct = Math.round((p.doneCount / p.lessons.length) * 100);
      const primary = started
        ? `<button class="btn primary" type="button" data-action="open-lesson" data-path="${p.id}">${icon('play')} Continue lesson</button>`
        : `<button class="btn primary" type="button" data-action="open-path" data-path="${p.id}">Open path</button>`;
      const progressLabel = started ? `<b>${p.progressLabel}</b> \u00b7 ${p.lessons[1].minutes} min` : `${p.lessons.length} lessons \u00b7 not started`;
      return `<article class="lib-card">
        <div class="lib-card-top"><span class="eyebrow">${icon('book')} ${p.domain} \u00b7 Curated</span><span class="path-state${started ? ' active' : ''}">${started ? '<span class="dot blue"></span> In progress' : 'Not started'}</span></div>
        <h2>${p.title}</h2><p>${p.summary}</p>
        <div class="lib-meta"><span>${p.lessons.length} lessons</span><span class="sep">\u00b7</span><span>${p.minutesLabel}</span><span class="sep">\u00b7</span><span>${p.level}</span></div>
        <div class="lib-progress"><div class="progress-track"><span style="width:${pct}%"></span></div><span class="progress-label">${progressLabel}</span></div>
        <div class="lib-card-foot">${primary}<button class="btn secondary" type="button" data-action="open-path" data-path="${p.id}">Path overview</button></div>
      </article>`;
    }).join('');
    return `<div class="stage-scroll scroll"><div class="lib">
      <header class="lib-head"><div>
        <div class="eyebrow"><span class="dot blue"></span> Lume \u00b7 Library</div>
        <h1 class="lib-title">Learn something new</h1>
        <p class="lib-lede">Two to three hour paths that earn their time: the why first, then real practice at the workbench. Pick one up and leave with a skill you can use on Monday.</p>
      </div>${languageSelectHtml('lang-select')}</header>
      ${!CAL ? `<a class="cal-entry-link" href="A-calibration.html" title="Open the Calibration &amp; At the table study in A"><span class="cal-entry-icon">${icon('target')}</span><div><b>New \u00b7 Calibration &amp; At the table</b><span class="cal-entry-sub">Declare your developer profile, check your gaps and rehearse the tough vendor call \u2014 in the same A layout.</span></div>${icon('arrowRight')}</a>` : ''}
      <div class="lib-grid">${cards}
        <article class="lib-card lib-generate">
          <div class="lib-card-top"><span class="eyebrow">${icon('sparkles')} On request</span></div>
          <h2>Generate a path</h2>
          <p>Give the tutor a topic, your level and a couple of hours. It writes a new path into this repository in the same format as the curated ones \u2014 then you can edit or replace it.</p>
          <ul class="gen-points"><li>Any topic: Terraform, SQL indexing, threat modelling\u2026</li><li>5\u20137 lessons, 2\u20133 hours</li><li>Saved under <code>.lantern/lume/tracks/custom/</code></li></ul>
          <div class="lib-card-foot"><button class="btn secondary" type="button" data-action="open-generate">${icon('sparkles')} Describe a path\u2026</button></div>
        </article>
      </div>
      <p class="lib-note">${icon('lock')} Progress lives in this repository. Nothing leaves your machine.</p>
    </div></div>`;
  }

  function languageSelectHtml(cls) {
    return `<label class="${cls}"><span class="lang-label">Content language</span><select data-field="language" aria-label="Content language">${[['en', 'English'], ['it', 'Italiano'], ['de', 'Deutsch']].map(([v, l]) => `<option value="${v}"${state.language === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
  }

  function renderPathA() {
    const p = activePath();
    const cur = activeLessonId();
    const primaryLg = p.doneCount > 0
      ? `<button class="btn primary lg" type="button" data-action="open-lesson" data-path="${p.id}">${icon('play')} Continue lesson</button>`
      : `<button class="btn primary lg" type="button" data-action="open-lesson" data-path="${p.id}">${icon('play')} Start lesson 1</button>`;
    const rows = p.lessons.map((l) => {
      const st = l.id === cur ? 'current' : l.status;
      const inner = `<span class="syl-n">${l.n}</span><span class="syl-main"><span class="syl-title">${esc(l.title)}</span><span class="syl-sub">${l.minutes} min${st === 'done' ? ' \u00b7 Done' : st === 'current' ? ' \u00b7 In progress' : ''}</span></span><span class="syl-state">${st === 'done' ? icon('check') : st === 'current' ? icon('play') : ''}</span>`;
      return `<li class="syl-row ${st}">${st === 'current' ? `<button class="syl-btn" type="button" data-action="open-lesson" data-path="${p.id}" data-lesson="${l.id}">${inner}</button>` : `<div class="syl-btn">${inner}</div>`}</li>`;
    }).join('');
    const dots = p.lessons.map((l) => { const st = l.id === cur ? 'current' : l.status; return `<span class="${st === 'done' ? 'done' : st === 'current' ? 'current' : ''}"></span>`; }).join('');
    return `<div class="stage-scroll scroll"><div class="path-page">
      <button class="back-link" type="button" data-action="nav" data-screen="library">${icon('arrowLeft')} Library</button>
      <div class="path-hero"><div>
        <div class="eyebrow"><span class="dot blue"></span> ${p.eyebrow}</div>
        <h1>${p.title}</h1><p class="path-lede">${p.summary}</p>
        <div class="path-meta"><span>${icon('book')} ${p.lessons.length} lessons</span><span>${icon('clock')} ${p.minutesLabel}</span><span>${icon('layers')} ${p.level}</span><span>${icon('globe')} ${p.localeLabel}</span></div>
      </div>${primaryLg}</div>
      ${CAL && p.id === 'devops-for-developers' ? `<div class="path-adjust-banner">${icon('sparkles')}<span><b>Adjusted for you.</b> The 8-minute Service account card sits before Lesson 5.</span><button class="link-btn accent" type="button" data-action="nav-profile">View profile</button></div>` : ''}
      <div class="path-grid">
        <div class="path-main">
          <section class="panel"><div class="panel-title">${icon('target')} Why this path</div><p class="why-text">${p.why.summary}</p></section>
          <section class="panel"><div class="panel-title">${icon('shield')} When you don\u2019t need it</div><ul class="whennot-list">${p.why.whenNot.map((t) => `<li>${icon('x')}<span>${esc(t)}</span></li>`).join('')}</ul></section>
          <section class="panel"><div class="syllabus-head"><div class="panel-title" style="margin-bottom:0">${icon('list')} Syllabus</div><span class="panel-note">${p.doneCount} of ${p.lessons.length} done</span></div><ol class="syllabus">${rows}</ol></section>
        </div>
        <aside class="path-side">
          <section class="panel"><div class="panel-title">${icon('check')} What you\u2019ll be able to do</div><ul class="tick-list outcomes">${p.outcomes.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul></section>
          <section class="panel"><div class="panel-title">${icon('layers')} Your progress</div><div class="mini-dots">${dots}</div><p class="quiet-note">${p.doneCount > 0 ? 'Lesson 2 of 6 is in progress. Review is due tomorrow.' : 'Start with lesson 1. Review cards appear after each lesson.'}</p></section>
        </aside>
      </div>
    </div></div>`;
  }

  function renderLessonA() {
    const runner = activeRunner();
    if (!runner) return renderPathA();
    const i = Math.min(Math.max(0, state.stepIndex), runner.steps.length - 1);
    const step = runner.steps[i];
    if (step.type === 'lab' && step.kind === 'pushback') return renderTableScene(step, runner, i);
    const meta = stepKindLabel(step);
    const body = leadInHtml(runner, i);
    const note = step.type === 'intro' ? `<div class="objective-note">${icon('target')}<span><b>By the end:</b> ${esc(runner.objective)}</span></div>` : '';
    const ask = step.type === 'done' ? '' : guideAsk();
    const foot = step.type === 'done'
      ? `<footer class="guide-foot"><button class="btn ghost" type="button" data-action="prev-step">${icon('arrowLeft')} Back</button><span></span></footer>`
      : `<footer class="guide-foot"><button class="btn ghost" type="button" data-action="prev-step"${i === 0 ? ' disabled' : ''}>${icon('arrowLeft')} Back</button><div class="guide-foot-main">${primaryBtnHtml(step, false)}</div></footer>`;
    return `<div class="la-shell">
      <section class="la-guide" aria-label="Guidance">
        <div class="la-guide-scroll">
          <div class="guide-progress">
            <div class="guide-crumb"><button type="button" data-action="${isBridge() ? 'nav-profile' : 'nav'}" data-screen="path">${icon('arrowLeft')} ${esc(isBridge() ? 'Profile' : activePath().title)}</button><span class="lesson-pos">${isBridge() ? `Bridge card \u00b7 ${runner.minutes} min` : `Lesson ${lessonPos()} of ${activePath().lessons.length}`}</span></div>
            ${segmentsHtml(runner, i)}
          </div>
          <div class="step-eyebrow"><span class="step-kind-chip">${icon(meta.icon)} ${meta.chip}</span><span class="step-count">Step ${i + 1} of ${runner.steps.length}</span></div>
          <h2 class="guide-title">${step.title}</h2>
          <div class="guide-body rich">${body}</div>
          ${note}${ask}
        </div>
        ${foot}
      </section>
      <section class="la-bench" aria-label="Workbench"><div class="la-bench-inner">${benchBody(step, runner, i, 'a')}</div></section>
    </div>`;
  }

  function benchBody(step, runner, i, ctx) {
    if (step.type === 'intro') return introInner(runner);
    if (step.type === 'theory') return theoryInner(step);
    if (step.type === 'done') return doneInner(runner);
    const key = ctxKey(step.id);
    switch (step.kind) {
      case 'predict': return predictInner(step, key, true);
      case 'fill': return fillInner(step, key, true);
      case 'order': return orderInner(step, key, true);
      case 'build': return buildInner(step, key);
      case 'guided': return guidedInner(step, key);
      case 'explain': return explainInner(step, key);
      default: return '';
    }
  }

  // ---------- Variant B: Manuale ----------
  function renderLibraryB() {
    const rows = DATA.paths.map((p, idx) => {
      const started = p.doneCount > 0;
      const pct = Math.round((p.doneCount / p.lessons.length) * 100);
      return `<button class="b-path-row" type="button" data-action="open-path" data-path="${p.id}">
        <span class="b-path-num">${pad(idx + 1)}</span>
        <span class="b-path-main"><span class="eyebrow">${p.eyebrow}</span><h2>${p.title}</h2><p>${p.summary}</p>
          <span class="lib-meta"><span>${p.lessons.length} lessons</span><span class="sep">\u00b7</span><span>${p.minutesLabel}</span><span class="sep">\u00b7</span><span>${p.level}</span></span></span>
        <span class="b-path-side"><span class="b-progress-text">${started ? `<b>${p.progressLabel}</b> \u00b7 in progress` : 'Not started'}</span><span class="progress-track"><span style="width:${pct}%"></span></span><span class="b-go">View path ${icon('arrowRight')}</span></span>
      </button>`;
    }).join('');
    return `<div class="stage-scroll scroll"><div class="b-lib">
      <div class="b-library-top"><div>
        <div class="eyebrow"><span class="dot blue"></span> Lume \u00b7 Library</div>
        <h1 class="b-h1">Learn something new</h1>
        <p class="b-lede">Short, serious paths that mix the why with hands-on practice \u2014 two to three hours each, written the way a good manual reads: clear first, then the workbench.</p>
      </div>${languageSelectHtml('lang-select')}</div>
      <div class="b-path-list">${rows}</div>
      <div class="b-generate"><span class="b-gen-icon">${icon('sparkles')}</span><div>
        <h2>Generate a path</h2>
        <p>Have a topic that is not in the library? Give the tutor a goal, a level and a couple of hours. It writes a new path into this repository in the same format as the curated ones.</p>
        <button class="btn secondary" type="button" data-action="open-generate">${icon('sparkles')} Describe a path\u2026</button>
      </div></div>
      <p class="lib-note">${icon('lock')} Progress lives in this repository. Nothing leaves your machine.</p>
    </div></div>`;
  }

  function renderPathB() {
    const p = activePath();
    const cur = activeLessonId();
    const rows = p.lessons.map((l) => {
      const st = l.id === cur ? 'current' : l.status;
      return `<button class="b-toc-row ${st}" type="button" data-action="open-lesson" data-path="${p.id}" data-lesson="${l.id}">
        <span class="b-toc-n">${l.n}</span><span class="b-toc-title">${esc(l.title)}</span><span class="b-toc-min">${l.minutes} min</span>
        <span class="b-toc-state">${st === 'done' ? icon('check') : st === 'current' ? icon('play') : ''}</span>
      </button>`;
    }).join('');
    const started = p.doneCount > 0;
    return `<div class="stage-scroll scroll"><article class="b-article b-path">
      <button class="back-link" type="button" data-action="nav" data-screen="library">${icon('arrowLeft')} Library</button>
      <div class="eyebrow b-path-eyebrow"><span class="dot blue"></span> ${p.eyebrow}</div>
      <h1 class="b-h1">${p.title}</h1>
      <p class="b-lede">${p.summary}</p>
      <div class="b-meta"><span>${icon('book')} ${p.lessons.length} lessons</span><span class="sep">\u00b7</span><span>${icon('clock')} ${p.minutesLabel}</span><span class="sep">\u00b7</span><span>${icon('layers')} ${p.level}</span><span class="sep">\u00b7</span><span>${icon('globe')} ${p.localeLabel}</span></div>
      <hr class="b-rule">
      <div class="b-two">
        <div><div class="b-kicker">Why it matters</div><p class="b-para">${p.why.summary}</p><div class="mini-label" style="margin-top:14px">You\u2019ll use this when</div><ul class="tick-list">${p.why.useCases.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul></div>
        <div><div class="b-kicker">When you don\u2019t need it</div><ul class="whennot-list">${p.why.whenNot.map((t) => `<li>${icon('x')}<span>${esc(t)}</span></li>`).join('')}</ul></div>
      </div>
      <hr class="b-rule">
      <div class="b-toc-head"><div class="b-kicker" style="margin-bottom:0">Contents</div><span class="panel-note">${p.doneCount} of ${p.lessons.length} done</span></div>
      <div class="b-toc">${rows}</div>
      ${started ? `<div class="done-actions" style="margin-top:16px"><button class="btn primary" type="button" data-action="open-lesson" data-path="${p.id}">${icon('play')} Continue reading \u00b7 ${esc(p.lessons[1].title)}</button></div>` : ''}
      <div class="b-outcomes"><div class="b-kicker">By the end you can</div><ul class="tick-list">${p.outcomes.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul></div>
    </article></div>`;
  }

  function bStepDone(step, i) {
    if (i < 2) return true;
    if (step.type === 'lab') { const res = state.results[ctxKey(step.id)]; return !!(res && res.status === 'passed'); }
    if (step.type === 'done') { const r = activeRunner(); return r ? r.steps.filter((s) => s.type === 'lab' && s.required !== false).every((s) => { const res = state.results[ctxKey(s.id)]; return !!(res && res.status === 'passed'); }) : false; }
    return false;
  }

  function bCompletedCount(runner) {
    return runner.steps.reduce((n, s, i) => n + (bStepDone(s, i) ? 1 : 0), 0);
  }

  function bPlate(step, i) {
    const key = ctxKey(step.id);
    const res = state.results[key];
    const meta = stepKindLabel(step);
    const opt = step.required === false ? `<span class="b-plate-opt">Optional \u00b7 about 5 minutes</span>` : `<span class="b-plate-opt">Practice</span>`;
    let body = '', actions = '';
    if (step.kind === 'predict') {
      body = predictInner(step, key, true);
      actions = (res && res.status === 'passed') ? `<span class="done-tag">${icon('check')} Done</span>` : `<button class="btn primary" type="button" data-action="check-predict" data-lab="${step.id}">${res ? 'Try again' : 'Check answer'}</button>`;
    } else if (step.kind === 'fill') {
      body = fillInner(step, key, true);
      actions = (res && res.status === 'passed') ? `<span class="done-tag">${icon('check')} Done</span>` : `<button class="btn primary" type="button" data-action="check-fill" data-lab="${step.id}">${res ? 'Try again' : 'Check answers'}</button>`;
    } else if (step.kind === 'order') {
      body = orderInner(step, key, true);
      actions = (res && res.status === 'passed') ? `<span class="done-tag">${icon('check')} Done</span>` : `<button class="btn primary" type="button" data-action="check-order" data-lab="${step.id}">${res ? 'Try again' : 'Check order'}</button>`;
    } else if (step.kind === 'build') {
      body = buildInner(step, key);
      actions = (res && res.status === 'passed') ? `<span class="done-tag">${icon('check')} Done</span>` : `<button class="btn primary" type="button" data-action="check-build" data-lab="${step.id}">${res ? 'Check again' : 'Check my Dockerfile'}</button>`;
    } else if (step.kind === 'guided') {
      body = guidedInner(step, key);
      actions = (res && res.status === 'passed') ? `<span class="done-tag">${icon('check')} Done</span>` : `<span class="quiet-note">Optional: read it now, or try it when you have Docker nearby.</span>`;
    } else if (step.kind === 'explain') {
      body = explainPadRubric(step, key) + explainMarkedNote(step, key);
      actions = `${(res && res.status === 'passed') ? `<span class="done-tag">${icon('check')} Done</span>` : `<button class="btn primary" type="button" data-action="explain-mark" data-lab="${step.id}">Mark as done</button>`}<button class="btn secondary" type="button" data-action="explain-examiner" data-lab="${step.id}">${icon('sparkles')} Check with the examiner</button><span class="quiet-note">Advisory review in the chat; it does not run code.</span>`;
    }
    const ask = `<button class="link-btn accent" type="button" data-action="ask-tutor" data-lab="${step.id}">${icon('sparkles')} Ask the tutor</button>`;
    return `<section class="b-step" data-bstep="${i}" id="b-step-${i}">
      <div class="b-plate">
        <div class="b-plate-head"><span class="b-plate-kind">${icon(meta.icon)} ${meta.chip}</span>${opt}</div>
        <h3 class="b-plate-title">${step.title}</h3>
        <div class="b-plate-prompt rich">${step.promptHtml}</div>
        <div class="b-plate-body">${body}</div>
        <div class="b-plate-actions">${actions}${ask}</div>
      </div>
    </section>`;
  }

  function renderLessonB() {
    const runner = activeRunner();
    if (!runner) return renderPathB();
    const p = activePath();
    const steps = runner.steps;
    const done = bCompletedCount(runner);
    const dots = steps.map((s, i) => `<button class="b-dot${bStepDone(s, i) ? ' done' : ''}" type="button" data-action="b-jump" data-target="${i}" title="Step ${i + 1} \u00b7 ${esc(stepKindLabel(s).chip)}: ${esc(s.title)}" aria-label="Go to step ${i + 1}: ${esc(s.title)}">${i + 1}</button>`).join('');
    let sections = '';
    steps.forEach((step, i) => {
      if (step.type === 'intro') {
        sections += `<section class="b-step" data-bstep="${i}" id="b-step-${i}">
          <div class="b-kicker"><span class="dot blue"></span> Why this matters</div>
          <h2 class="b-h2">What reading a Dockerfile changes</h2>
          <p class="b-para">${runner.why.summary}</p>
          <div class="b-two">
            <div><div class="mini-label">You\u2019ll use this when</div><ul class="tick-list">${runner.why.useCases.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul></div>
            <div><div class="mini-label">When it\u2019s not worth it</div><ul class="whennot-list">${runner.why.whenNot.map((t) => `<li>${icon('x')}<span>${esc(t)}</span></li>`).join('')}</ul></div>
          </div>
        </section>`;
      } else if (step.type === 'theory') {
        sections += `<section class="b-step" data-bstep="${i}" id="b-step-${i}">
          <div class="b-kicker"><span class="dot blue"></span> ${stepKindLabel(step).chip}</div>
          <h2 class="b-h2">${step.title}</h2>
          <div class="b-para rich">${step.bodyHtml}</div>
          <div class="b-kicker" style="margin-top:20px">${icon('code')} ${esc(step.example.title)}</div>
          ${codeCard(step.example.file, step.example.language, step.example.code)}
          ${step.visual === 'layers' ? layersVisual() : ''}
          <div class="example-note">${icon('lightbulb')}<span>${esc(step.example.explanation)}</span></div>
        </section>`;
      } else if (step.type === 'lab') {
        sections += bPlate(step, i);
      } else {
        sections += `<section class="b-step b-done" data-bstep="${i}" id="b-step-${i}"><div class="b-kicker"><span class="dot green"></span> ${stepKindLabel(step).chip}</div><h2 class="b-h2">${step.title}</h2>${doneInner(runner)}</section>`;
      }
    });
    return `<div class="b-topbar"><button class="back-link" type="button" data-action="nav" data-screen="path">${icon('arrowLeft')} ${esc(p.title)}</button><div class="b-progress-inline"><span>Lesson ${lessonPos()} \u00b7 ${done} of ${steps.length} steps done</span><span class="b-progress-track"><i style="width:${Math.round((done / steps.length) * 100)}%"></i></span></div></div>
      <div class="stage-scroll scroll b-scroll" id="b-scroll"><article class="b-article">
        <header class="b-hero">
          <div class="eyebrow"><span class="dot blue"></span> Lesson ${lessonPos()} \u00b7 ${esc(p.title)}</div>
          <h1 class="b-h1">${runner.title}</h1>
          <p class="b-lede">${esc(runner.objective)}</p>
          <div class="b-meta"><span>${icon('clock')} ${runner.minutes} minutes</span><span class="sep">\u00b7</span><span>${steps.length} steps</span><span class="sep">\u00b7</span><span>Read straight through, practice inline</span></div>
          <div class="b-dots">${dots}</div>
        </header>
        ${sections}
      </article></div>`;
  }

  // ---------- Variant C: Officina ----------
  function renderLibraryC() {
    const rows = DATA.paths.map((p) => {
      const started = p.doneCount > 0;
      const pct = Math.round((p.doneCount / p.lessons.length) * 100);
      const buttons = started
        ? `<button class="btn primary small" type="button" data-action="open-lesson" data-path="${p.id}">${icon('play')} Continue</button><button class="btn secondary small" type="button" data-action="open-path" data-path="${p.id}">Syllabus</button>`
        : `<button class="btn primary small" type="button" data-action="open-path" data-path="${p.id}">Open path</button>`;
      return `<article class="c-job-row">
        <div class="c-job-main">
          <div class="c-job-top"><span class="eyebrow">${icon('book')} ${p.domain} \u00b7 Curated</span><span class="path-state${started ? ' active' : ''}">${started ? '<span class="dot blue"></span> In progress' : 'Not started'}</span></div>
          <h2>${p.title}</h2><p>${p.summary}</p>
          <div class="lib-meta"><span>${p.lessons.length} lessons</span><span class="sep">\u00b7</span><span>${p.minutesLabel}</span><span class="sep">\u00b7</span><span>${p.level}</span></div>
        </div>
        <div class="c-job-side"><div class="lib-progress"><div class="progress-track"><span style="width:${pct}%"></span></div><span class="progress-label">${started ? p.progressLabel : 'Not started'}</span></div><div class="lib-card-foot" style="padding-top:0;justify-content:flex-end">${buttons}</div></div>
      </article>`;
    }).join('');
    return `<div class="stage-scroll scroll"><div class="c-lib">
      <header class="c-head"><div>
        <div class="eyebrow"><span class="dot blue"></span> Lume \u00b7 Library</div>
        <h1 class="lib-title">Learn something new</h1>
        <p class="lib-lede">Pick a job. Two to three hours each: the why, then hands-on steps at the workbench.</p>
      </div>${languageSelectHtml('lang-select')}</header>
      <div class="c-jobs">${rows}</div>
      <div class="c-gen-row"><span class="c-gen-icon">${icon('sparkles')}</span><div class="c-gen-text"><b>Generate a path for me</b><span>Give the tutor a topic, a level and a couple of hours. It writes a new path in this repository in the same format.</span></div><button class="btn secondary small" type="button" data-action="open-generate">${icon('sparkles')} Describe a path\u2026</button></div>
      <p class="lib-note">${icon('lock')} Progress lives in this repository. Nothing leaves your machine.</p>
    </div></div>`;
  }

  function renderPathC() {
    const p = activePath();
    const cur = activeLessonId();
    const curLesson = p.lessons.find((l) => l.id === cur) || p.lessons[0];
    const runner = p.runners[cur];
    const resumeLabel = runner ? 'Resume' : 'Start';
    const stepCount = runner ? runner.steps.length : 0;
    const rows = p.lessons.map((l) => {
      const st = l.id === cur ? 'current' : l.status;
      const hasRunner = !!p.runners[l.id];
      const inner = `<span class="c-q-ico">${st === 'done' ? icon('check') : st === 'current' ? icon('play') : ''}</span><span class="c-q-n">${l.n}</span><span class="c-q-title">${esc(l.title)}</span><span class="c-q-min">${l.minutes} min</span>`;
      return hasRunner ? `<button class="c-queue-row ${st}" type="button" data-action="open-lesson" data-path="${p.id}" data-lesson="${l.id}">${inner}</button>` : `<div class="c-queue-row ${st}">${inner}</div>`;
    }).join('');
    return `<div class="stage-scroll scroll"><div class="c-path">
      <div class="c-path-top"><button class="back-link" type="button" data-action="nav" data-screen="library">${icon('arrowLeft')} Library</button><span class="c-meta">${p.lessons.length} lessons \u00b7 ${p.minutesLabel} \u00b7 ${p.level}</span></div>
      <div class="eyebrow"><span class="dot blue"></span> ${p.eyebrow}</div>
      <h1>${p.title}</h1><p class="path-lede">${p.summary}</p>
      <section class="c-job" aria-label="Current job">
        <div class="c-job-body">
          <div class="c-job-label">Current job</div>
          <div class="c-job-title"><span class="c-job-n">${curLesson.n}</span>${esc(curLesson.title)}</div>
          <p>${runner ? esc(runner.objective) : ''}</p>
          <div class="progress-track"><span style="width:${p.doneCount > 0 ? '33%' : '0%'}"></span></div>
          <div class="progress-label">${runner ? `Step 3 of ${stepCount} \u00b7 next: Predict` : 'Ready when you are'}</div>
        </div>
        <button class="btn primary lg" type="button" data-action="open-lesson" data-path="${p.id}">${icon('play')} ${resumeLabel} job</button>
      </section>
      <div class="c-path-grid">
        <section class="panel"><div class="panel-head"><h2>${icon('list')} Plan</h2><span class="panel-note">${p.doneCount} of ${p.lessons.length} done</span></div><div>${rows}</div></section>
        <aside class="c-path-side">
          <section class="panel"><div class="panel-title">${icon('target')} Brief</div><p class="why-text">${p.why.summary}</p></section>
          <section class="panel"><div class="panel-title">${icon('shield')} Not needed when</div><ul class="whennot-list">${p.why.whenNot.map((t) => `<li>${icon('x')}<span>${esc(t)}</span></li>`).join('')}</ul></section>
          <section class="panel"><div class="panel-title">${icon('check')} Done means</div><ul class="tick-list">${p.outcomes.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul></section>
        </aside>
      </div>
    </div></div>`;
  }

  function lcBarLeft(step) {
    if (step.type === 'intro') return `<span class="lc-file-tab">${icon('target')} Brief</span><span class="lc-bar-note">Why this matters</span>`;
    if (step.type === 'theory') return `<span class="lc-file-tab">${icon('file')} ${esc(step.example.file)}</span><span class="lc-bar-note">Worked example</span>`;
    if (step.type === 'done') return `<span class="lc-file-tab">${icon('check')} Summary</span>`;
    switch (step.kind) {
      case 'predict': return `<span class="lc-file-tab">${icon('file')} ${esc(step.code.file)}</span><span class="lc-bar-note">Predict the rebuild</span>`;
      case 'fill': return `<span class="lc-file-tab">${icon('file')} ${esc(step.filename)}</span><span class="lc-bar-note">Fill the blanks</span>`;
      case 'order': return `<span class="lc-file-tab">${icon('grip')} Line board</span><span class="lc-bar-note">Build the Dockerfile</span>`;
      case 'build': return `<span class="lc-file-tab">${icon('file')} ${esc(step.filename)}</span><span class="lc-bar-note">Editable</span>`;
      case 'guided': return `<span class="lc-file-tab">${icon('folder')} Lab files</span><span class="lc-bar-note">Optional</span>`;
      case 'explain': return `<span class="lc-file-tab">${icon('edit')} Scratchpad</span><span class="lc-bar-note">In your own words</span>`;
      default: return '';
    }
  }

  function lcBarRight(step) {
    if (step.type === 'intro') return `${icon('target')} Why this matters`;
    if (step.type === 'theory') return `${icon('layers')} Reference`;
    if (step.type === 'done') return `${icon('check')} Lesson complete`;
    switch (step.kind) {
      case 'predict': return `${icon('eye')} Read the Dockerfile`;
      case 'fill': return `${icon('shield')} Static checks only`;
      case 'order': return `${icon('grip')} Click to move lines`;
      case 'build': return `${icon('shield')} Static checks \u00b7 nothing is executed`;
      case 'guided': return `${icon('terminal')} Runs on your machine`;
      case 'explain': return `${icon('sparkles')} Advisory`;
      default: return '';
    }
  }

  function renderCanvasC(step, runner) {
    if (step.type === 'intro') return introInner(runner);
    if (step.type === 'theory') return theoryInner(step);
    if (step.type === 'done') return doneInner(runner);
    const key = ctxKey(step.id);
    switch (step.kind) {
      case 'predict': return predictInner(step, key, false);
      case 'fill': return `<div class="bench-kicker">${icon('edit')} ${esc(step.title)}</div>` + fillInner(step, key, false);
      case 'order': return orderInner(step, key, false);
      case 'build': return buildEditor(step);
      case 'guided': return guidedFilesSteps(step);
      case 'explain': return explainPadRubric(step, key);
      default: return '';
    }
  }

  function renderDrawerC(step, key) {
    if (step.type !== 'lab') return '';
    const res = state.results[key];
    if (step.kind === 'predict' || step.kind === 'fill' || step.kind === 'order') {
      let fb = '';
      if (step.kind === 'predict') fb = res ? predictInnerFeedbackOnly(step, res) : '';
      else if (step.kind === 'fill') fb = fillFeedback(step, res, state.fills[key] || {});
      else fb = orderFeedback(step, res);
      const count = res ? (res.status === 'passed' ? 'Passed' : 'Needs another look') : 'Not checked yet';
      return `<section class="lc-drawer" aria-label="Check result"><div class="lc-drawer-head"><span class="lc-drawer-title">${icon('terminal')} Check result</span><span class="lc-drawer-count">${count}</span></div><div class="lc-drawer-body">${fb || `<p class="drawer-placeholder">Press Check when you are ready. The check runs locally on your answer; nothing is executed or sent anywhere.</p>`}</div></section>`;
    }
    if (step.kind === 'build') {
      const states = res && res.checkStates;
      const passed = states ? states.filter(Boolean).length : 0;
      const count = res ? `${passed} of ${step.checks.length} passing` : `${step.checks.length} checks`;
      return `<section class="lc-drawer" aria-label="Requirements"><div class="lc-drawer-head"><span class="lc-drawer-title">${icon('check')} Requirements</span><span class="lc-drawer-count">${count}</span></div><div class="lc-drawer-body">${checksListHtml(step, key, true)}${buildFeedback(step, key)}</div></section>`;
    }
    if (step.kind === 'explain') {
      return `<section class="lc-drawer" aria-label="Examiner"><div class="lc-drawer-head"><span class="lc-drawer-title">${icon('sparkles')} Examiner</span><span class="lc-drawer-count">Advisory</span></div><div class="lc-drawer-body"><div class="drawer-row"><button class="btn secondary small" type="button" data-action="explain-examiner" data-lab="${step.id}">${icon('sparkles')} Check with the examiner</button><span class="drawer-placeholder">The examiner reads your answer and the rubric, then replies in the Lume chat. It does not run code.</span></div></div></section>`;
    }
    if (step.kind === 'guided') {
      return `<section class="lc-drawer" aria-label="Expected output"><div class="lc-drawer-head"><span class="lc-drawer-title">${icon('terminal')} What you should see</span><span class="lc-drawer-count">Optional</span></div><div class="lc-drawer-body">${guidedExpected(step, key)}</div></section>`;
    }
    return '';
  }

  function predictInnerFeedbackOnly(step, res) {
    const chosen = step.options.find((o) => o.id === res.choice);
    if (res.status === 'passed') return feedbackHtml('ok', 'Correct', step.explanationHtml);
    return feedbackHtml('bad', 'Not quite', `<p>${chosen ? chosen.reason : ''}</p><p>Pick another option and check again.</p>`);
  }

  function renderLessonC() {
    const runner = activeRunner();
    if (!runner) return renderPathC();
    const i = Math.min(Math.max(0, state.stepIndex), runner.steps.length - 1);
    const step = runner.steps[i];
    const key = ctxKey(step.id);
    const meta = stepKindLabel(step);
    const body = leadInHtml(runner, i);
    const note = step.type === 'intro' ? `<div class="objective-note">${icon('target')}<span><b>By the end:</b> ${esc(runner.objective)}</span></div>` : '';
    const ask = step.type === 'done' ? '' : guideAsk();
    const primary = step.type === 'done' ? '' : primaryBtnHtml(step, true);
    const drawer = renderDrawerC(step, key);
    return `<div class="lc-shell${state.briefCollapsed ? ' brief-collapsed' : ''}${drawer ? '' : ' no-drawer'}">
      <aside class="lc-brief" aria-label="Brief">
        <div class="lc-brief-main">
          <div class="lc-brief-top">
            <div class="lc-brief-toprow"><button class="back-link" type="button" data-action="nav" data-screen="path">${icon('arrowLeft')} ${esc(activePath().title)}</button><button class="icon-btn plain sm" type="button" data-action="toggle-brief" aria-label="Collapse brief" title="Collapse brief">${icon('chevronsLeft')}</button></div>
            ${segmentsHtml(runner, i)}
          </div>
          <div class="lc-brief-scroll">
            <div class="step-eyebrow"><span class="step-kind-chip">${icon(meta.icon)} ${meta.chip}</span><span class="step-count">Step ${i + 1} of ${runner.steps.length}</span></div>
            <h2 class="guide-title">${step.title}</h2>
            <div class="guide-body rich">${body}</div>
            ${note}${ask}
          </div>
          <div class="lc-brief-foot"><button class="btn ghost small" type="button" data-action="prev-step"${i === 0 ? ' disabled' : ''}>${icon('arrowLeft')} Back</button>${primary}</div>
        </div>
        <div class="lc-spine"><button class="lc-spine-btn" type="button" data-action="toggle-brief" aria-label="Expand brief" title="Expand brief">${icon('chevronsRight')}</button><span class="lc-spine-label">Step ${i + 1} \u00b7 ${meta.chip}</span></div>
      </aside>
      <section class="lc-workbench" aria-label="Workbench">
        <header class="lc-bar"><div class="lc-bar-left">${lcBarLeft(step)}</div><div class="lc-bar-right">${lcBarRight(step)}</div></header>
        <div class="lc-canvas${step.type === 'lab' && step.kind === 'build' ? ' fill' : ''}"><div class="lc-canvas-inner">${renderCanvasC(step, runner)}</div></div>
        ${drawer}
      </section>
    </div>`;
  }

  // ---------- review (shared) ----------
  function renderReview() {
    const cards = reviewCards();
    const due = cards.filter((c) => !state.reviewDone[c.id]);
    const intro = `<header class="review-head"><div class="eyebrow"><span class="dot blue"></span> Lume \u00b7 Review</div><h1>Keep it warm</h1><p class="review-lede">Retrieval, not re-reading. Two cards a day beat an hour of notes \u2014 answer from memory before you reveal.</p><div class="review-count">${icon('review')} ${due.length === 0 ? 'Nothing due today' : `${due.length} card${due.length === 1 ? '' : 's'} due today`}</div></header>`;
    if (!due.length) {
      return `<div class="stage-scroll scroll"><div class="review-page">${intro}<div class="review-cards"><div class="panel review-empty"><div class="bench-title">${icon('check')} You\u2019re clear for today</div><p class="quiet-note" style="font-size:12px;line-height:1.6">The next cards are scheduled for tomorrow. Come back then \u2014 there is nothing to grind.</p><div class="done-actions" style="margin-top:12px"><button class="btn primary" type="button" data-action="nav" data-screen="library">${icon('arrowLeft')} Back to library</button></div></div></div></div></div>`;
    }
    const list = due.map((c, idx) => {
      const revealed = !!state.reviewRevealed[c.id];
      const missed = state.reviewDone[c.id] === 'missed';
      return `<article class="review-card"><div class="review-card-top">${icon('review')} Card ${idx + 1} \u00b7 from lesson 1</div><h2 class="review-q">${esc(c.front)}</h2>${revealed ? `<div class="review-a">${esc(c.back)}</div><div class="review-actions"><button class="btn primary small" type="button" data-action="review-grade" data-card="${c.id}" data-grade="got">${icon('check')} Got it</button><button class="btn secondary small" type="button" data-action="review-grade" data-card="${c.id}" data-grade="missed">Missed it</button><span class="quiet-note">Missed cards come back tomorrow.</span></div>` : `<div class="review-actions"><button class="btn secondary small" type="button" data-action="review-reveal" data-card="${c.id}">${icon('eye')} Show answer</button></div>`}</article>`;
    }).join('');
    return `<div class="stage-scroll scroll"><div class="review-page">${intro}<div class="review-cards">${list}</div><p class="quiet-note" style="margin-top:14px">No streaks, no points. The schedule is the only score.</p></div></div>`;
  }

  // ---------- stage dispatch ----------
  function renderStage(opts) {
    const keep = opts && opts.keepScroll && VARIANT === 'b';
    const keepPane = opts && opts.keepPaneScroll;
    const keepScroller = keep || (keepPane && CAL);
    const prevScroller = keepScroller ? document.querySelector('#stage .stage-scroll') : null;
    const prevTop = prevScroller ? prevScroller.scrollTop : 0;
    const prevBench = keepPane ? elStage.querySelector('.la-bench') : null;
    const prevBenchTop = prevBench ? prevBench.scrollTop : 0;
    let html = '';
    if (state.screen === 'library') html = VARIANT === 'b' ? renderLibraryB() : VARIANT === 'c' ? renderLibraryC() : (CAL ? renderLibraryCal() : renderLibraryA());
    else if (state.screen === 'path') html = VARIANT === 'b' ? renderPathB() : VARIANT === 'c' ? renderPathC() : renderPathA();
    else if (state.screen === 'profile') html = renderProfileA();
    else if (state.screen === 'calibrate') html = renderCalibrateA();
    else if (state.screen === 'review') html = renderReview();
    else html = VARIANT === 'b' ? renderLessonB() : VARIANT === 'c' ? renderLessonC() : renderLessonA();
    elStage.innerHTML = html;
    if (keepScroller) {
      const next = elStage.querySelector('.stage-scroll');
      if (next) next.scrollTop = prevTop;
    }
    if (keepPane) {
      const nb = elStage.querySelector('.la-bench');
      if (nb) nb.scrollTop = prevBenchTop;
    }
  }

  // ---------- Calibration & At the table (variant A extension) ----------
  function calCounts() {
    const profileWords = (state.cal && state.cal.words) || {};
    const list = CAL_DATA.words.filter((w) => w.id !== CAL_DATA.probe.wordId);
    const solid = list.filter((w) => (profileWords[w.id] ?? 0) >= w.target).length;
    return { solid, gaps: list.length - solid, flag: 1 };
  }

  function renderLibraryCal() {
    const cal = state.cal || CAL_DATA.profile;
    const counts = calCounts();
    const cards = DATA.paths.map((p) => {
      const started = p.doneCount > 0;
      const pct = Math.round((p.doneCount / p.lessons.length) * 100);
      const isCalPath = p.id === 'devops-for-developers';
      const primary = started
        ? `<button class="btn primary" type="button" data-action="open-lesson" data-path="${p.id}">${icon('play')} Continue lesson</button>`
        : `<button class="btn primary" type="button" data-action="open-path" data-path="${p.id}">Open path</button>`;
      const stateTag = isCalPath && state.calDone ? '<span class="dot blue"></span> Adjusted for you' : (started ? '<span class="dot blue"></span> In progress' : 'Not started');
      const progressLabel = isCalPath && state.calDone ? `<b>${p.progressLabel}</b> \u00b7 adjusted` : (started ? `<b>${p.progressLabel}</b> \u00b7 ${p.lessons[1].minutes} min` : `${p.lessons.length} lessons \u00b7 not started`);
      return `<article class="lib-card">
        <div class="lib-card-top"><span class="eyebrow">${icon('book')} ${p.domain} \u00b7 Curated</span><span class="path-state${started || isCalPath ? ' active' : ''}">${stateTag}</span></div>
        <h2>${p.title}</h2><p>${p.summary}</p>
        <div class="lib-meta"><span>${p.lessons.length} lessons</span><span class="sep">\u00b7</span><span>${p.minutesLabel}</span><span class="sep">\u00b7</span><span>${p.level}</span></div>
        <div class="lib-progress"><div class="progress-track"><span style="width:${pct}%"></span></div><span class="progress-label">${progressLabel}</span></div>
        <div class="lib-card-foot">${primary}<button class="btn secondary" type="button" data-action="open-path" data-path="${p.id}">Path overview</button></div>
      </article>`;
    }).join('');
    const calCard = state.calDone
      ? `<section class="cal-entry-card" aria-label="Calibration"><div class="cal-entry-main"><div class="eyebrow"><span class="dot blue"></span> Calibration \u00b7 6 min \u00b7 no score, no labels</div><h2>Calibrate your path</h2><p>Tell Lume what you work with and where you get stuck. It skips what you already know and fills what is missing.</p><div class="cal-insight"><span class="insight-chip"><span class="dot green"></span> ${counts.solid} solid</span><span class="insight-chip"><span class="dot amber"></span> ${counts.gaps} conversation gap${counts.gaps === 1 ? '' : 's'}</span><span class="insight-chip"><span class="dot amber"></span> ${counts.flag} to check first</span></div></div><div class="cal-entry-actions"><button class="btn primary" type="button" data-action="nav" data-screen="profile">${icon('target')} Open profile</button><button class="btn secondary" type="button" data-action="nav-calibrate">${icon('review')} Re-calibrate</button></div></section>`
      : `<section class="cal-entry-card" aria-label="Calibration"><div class="cal-entry-main"><div class="eyebrow"><span class="dot blue"></span> Calibration \u00b7 6 min \u00b7 no score, no labels</div><h2>Calibrate your path</h2><p>Tell Lume what you work with and where you get stuck. It skips what you already know and fills what is missing.</p></div><div class="cal-entry-actions"><button class="btn primary" type="button" data-action="nav-calibrate">${icon('sparkles')} Calibrate my path</button></div></section>`;
    return `<div class="stage-scroll scroll"><div class="lib">
      <header class="lib-head"><div><div class="eyebrow"><span class="dot blue"></span> Lume \u00b7 Library</div><h1 class="lib-title">Learn something new</h1><p class="lib-lede">Two to three hour paths that earn their time: the why first, then real practice at the workbench. Pick one up and leave with a skill you can use on Monday.</p></div>${languageSelectHtml('lang-select')}</header>
      ${calCard}
      <div class="lib-grid">${cards}
        <article class="lib-card lib-generate">
          <div class="lib-card-top"><span class="eyebrow">${icon('sparkles')} On request</span></div>
          <h2>Generate a path</h2>
          <p>Give the tutor a topic, your level and a couple of hours. It writes a new path into this repository in the same format as the curated ones \u2014 then you can edit or replace it.</p>
          <ul class="gen-points"><li>Any topic: Terraform, SQL indexing, threat modelling\u2026</li><li>5\u20137 lessons, 2\u20133 hours</li><li>Saved under <code>.lantern/lume/tracks/custom/</code></li></ul>
          <div class="lib-card-foot"><button class="btn secondary" type="button" data-action="open-generate">${icon('sparkles')} Describe a path\u2026</button></div>
        </article>
      </div>
      <p class="lib-note">${icon('lock')} Progress lives in this repository. Nothing leaves your machine.</p>
    </div></div>`;
  }

  function renderCalibrateA() {
    const step = Math.min(Math.max(0, state.calStep || 0), 2);
    const cal = state.cal || CAL_DATA.profile;
    const meta = [
      { title: 'Start from what you already do', lede: 'Pick what is true this week \u2014 not what you wish you knew. Lume uses this to decide what to skip and what to explain.' },
      { title: 'Words you\u2019ve heard', lede: 'Be honest: \u201cNever\u201d is a useful answer. It only decides what Lume explains next.' },
      { title: 'One claim to check', lede: 'You marked <b>IAM role</b> as <b>Explain</b>. Before you take a term into a call, the interviewer checks it with you.' }
    ][step];
    let body = '';
    if (step === 0) {
      body = `<div class="wiz-group"><div class="wiz-label">Your role</div><div class="wiz-chips">${CAL_DATA.roles.map((r) => `<button class="wiz-pick${cal.role === r ? ' sel' : ''}" type="button" data-action="cal-role" data-value="${esc(r)}">${esc(r)}</button>`).join('')}</div></div>
        <div class="wiz-group"><div class="wiz-label">Your stack this week</div><div class="wiz-chips">${CAL_DATA.stacks.map((x) => `<button class="wiz-pick${(cal.stack || []).includes(x) ? ' sel' : ''}" type="button" data-action="cal-toggle-stack" data-value="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>
        <div class="wiz-group"><div class="wiz-label">What you meet at work</div><div class="wiz-chips">${CAL_DATA.domains.map((d) => `<button class="wiz-pick${(cal.domains || []).includes(d) ? ' sel' : ''}" type="button" data-action="cal-toggle-domain" data-value="${esc(d)}">${esc(d)}</button>`).join('')}</div></div>
        <div class="wiz-group wiz-goal"><label class="wiz-label" for="cal-goal">One goal for this calibration</label><textarea id="cal-goal" data-field="goal" rows="2" placeholder="e.g. Hold my own when infra vendors explain why it&rsquo;s our defect">${esc(cal.goal || '')}</textarea></div>`;
    } else if (step === 1) {
      body = `<div class="wiz-words">${CAL_DATA.words.map((w) => {
        const lv = (cal.words && cal.words[w.id]) ?? 0;
        return `<div class="wiz-word"><div class="wiz-word-main"><div class="wiz-word-name">${esc(w.term)}</div><div class="wiz-word-ctx">${esc(w.context)} \u00b7 goal: ${esc(CAL_DATA.levels[w.target].short)}</div></div><div class="wiz-levels" role="group" aria-label="${esc(w.term)} confidence">${CAL_DATA.levels.map((l) => `<button class="wiz-level${lv === l.value ? ' active' : ''}" type="button" data-action="cal-word-level" data-word="${w.id}" data-level="${l.value}" title="${esc(l.hint)}">${l.value === 0 ? 'Never' : esc(l.short)}</button>`).join('')}</div></div>`;
      }).join('')}</div>
      <p class="wiz-note">Recognize = you know it when you hear it. Explain = you can put it in your own words. Use = you can do the task. Decide = you choose and debug it.</p>`;
    } else {
      body = `<div class="pad wiz-pad"><textarea data-field="cal-probe" placeholder="In your own words\u2026" aria-label="Explain IAM role in your own words">${esc(state.calProbeText || '')}</textarea></div>
        ${state.calProbeDone ? `<div class="feedback warn"><span class="fb-icon">${icon('alert')}</span><div class="fb-body"><div class="fb-title">${esc(CAL_DATA.probe.resultTitle)}</div><div class="fb-text">${CAL_DATA.probe.resultHtml}</div></div></div>` : `<p class="wiz-note">The interviewer reads your answer and replies in the Lume chat. It does not grade you.</p>`}`;
    }
    const primary = step === 2
      ? (state.calProbeDone ? `<button class="btn primary" type="button" data-action="cal-finish">See your map ${icon('arrowRight')}</button>` : `<button class="btn primary" type="button" data-action="cal-probe">${icon('sparkles')} Check with the interviewer</button>`)
      : `<button class="btn primary" type="button" data-action="cal-next">Continue ${icon('arrowRight')}</button>`;
    const skip = step === 2 && !state.calProbeDone ? `<button class="link-btn wiz-skip" type="button" data-action="cal-finish">Skip the check and see the map</button>` : '';
    const back = step > 0 ? `<button class="btn ghost" type="button" data-action="cal-back">${icon('arrowLeft')} Back</button>` : '';
    return `<div class="stage-scroll scroll"><div class="wiz-page">
      <div class="wiz-top"><button class="back-link" type="button" data-action="nav-profile">${icon('arrowLeft')} Profile</button><span class="wiz-count">Step ${step + 1} of 3</span></div>
      <div class="wiz-segs" aria-hidden="true">${[0, 1, 2].map((j) => `<span class="${j < step ? 'done' : j === step ? 'current' : ''}"></span>`).join('')}</div>
      <header class="wiz-head"><div class="eyebrow"><span class="dot blue"></span> Calibration</div><h1>${meta.title}</h1><p>${meta.lede}</p></header>
      <div class="wiz-body">${body}</div>
      <footer class="wiz-foot"><div>${skip}</div><div class="wiz-foot-right">${back}${primary}</div></footer>
    </div></div>`;
  }

  function renderProfileA() {
    const cal = state.cal || CAL_DATA.profile;
    const counts = calCounts();
    const lvl = (id) => (cal.words && cal.words[id]) ?? 0;
    const levelName = (n) => CAL_DATA.levels[n].short;
    return `<div class="stage-scroll scroll"><div class="prof-page">
      <div class="prof-top"><button class="back-link" type="button" data-action="nav" data-screen="library">${icon('arrowLeft')} Library</button><button class="link-btn" type="button" data-action="nav-calibrate">${icon('review')} Re-calibrate</button></div>
      <header class="prof-head">
        <div class="eyebrow"><span class="dot blue"></span> Profile \u00b7 updated today</div>
        <h1>Where you stand</h1>
        <p class="prof-id"><b>${esc(cal.role)}</b> \u00b7 ${(cal.stack || []).map(esc).join(' \u00b7 ')}</p>
        <p class="prof-goal"><span class="pg-label">Your goal</span>\u201c${esc(cal.goal || '')}\u201d</p>
      </header>

      <section class="next-step" aria-labelledby="next-step-title">
        <div class="ns-label">Your next step</div>
        <h2 id="next-step-title">Service accounts, conversation-ready</h2>
        <div class="ns-meta">${icon('clock')} ${esc(CAL_DATA.adjusted.meta)}</div>
        <p>You <b>recognize</b> the term. Eight minutes to <b>explain</b> it \u2014 and hold the call when a vendor calls it your defect.</p>
        <div class="ns-actions">
          <button class="btn primary lg" type="button" data-action="start-bridge">${icon('play')} Start the 8-min card</button>
          <button class="link-btn" type="button" data-action="start-table">Skip to the call ${icon('arrowRight')}</button>
        </div>
      </section>

      <section class="prof-also" aria-labelledby="also-title">
        <h2 id="also-title">Also worth knowing</h2>
        <div class="also-row">
          <div class="also-main"><span class="also-term">IAM role</span><span class="tag-shaky">Shaky \u00b7 misconception</span><p>You said you could explain it; the probe showed you described a human login. It is a set of permissions a person, a service or a workload assumes.</p></div>
          <button class="btn secondary small" type="button" data-action="study-stub" data-label="The 4-min IAM role fix">${icon('target')} Fix in 4 min</button>
        </div>
        <p class="solid-line"><span class="solid-label">Solid \u00b7 ${counts.solid}</span> Ingress \u00b7 ${esc(levelName(lvl('ingress')))} &nbsp;&nbsp; CI runner \u00b7 ${esc(levelName(lvl('ci-runner')))} &nbsp;&nbsp; Image layer \u00b7 ${esc(levelName(lvl('image-layer')))}</p>
        <p class="quiet-note">A snapshot, not a grade. Re-calibrate whenever the work changes \u2014 the probe costs seconds, a call costs a day.</p>
      </section>
    </div></div>`;
  }

  function renderTableScene(step, runner, i) {
    const key = ctxKey(step.id);
    const pb = tableState(step.id);
    const done = pb.turn >= step.turns.length;
    const turnNum = Math.min(pb.turn + 1, step.turns.length);
    let transcript = '';
    pb.log.forEach((entry) => {
      const ico = entry.kind === 'strong' ? 'check' : entry.kind === 'ok' ? 'target' : 'alert';
      transcript += `<div class="mturn"><div class="mspeaker"><span class="mav">V</span><b>Vendor</b><span class="mspeaker-role">\u00b7 platform engineer</span></div><div class="mbubble">${esc(entry.vendor)}</div></div>
        <div class="mturn you"><div class="mspeaker"><b>You</b></div><div class="mbubble">${esc(entry.text)}</div></div>
        <div class="coach-note ${entry.kind}">${icon(ico)}<span>${esc(entry.note)}</span></div>`;
    });
    let main = '';
    if (!done) {
      const turn = step.turns[pb.turn];
      main = `<div class="tbl-transcript">${transcript}<div class="mturn"><div class="mspeaker"><span class="mav">V</span><b>Vendor</b><span class="mspeaker-role">\u00b7 platform engineer</span></div><div class="mbubble">${esc(turn.vendor)}</div></div></div>
        <div class="reply-block"><div class="reply-head">Your reply <span>\u00b7 choose the one you would actually send</span></div><div class="options" role="radiogroup" aria-label="Reply options">${turn.options.map((o) => `<button type="button" class="option${pb.choice === o.id ? ' sel' : ''}" data-action="table-choose" data-lab="${step.id}" data-option="${o.id}" role="radio" aria-checked="${pb.choice === o.id}"><span class="radio"></span><span>${esc(o.text)}</span></button>`).join('')}</div><div class="reply-send"><span class="quiet-note">Turn ${turnNum} of ${step.turns.length} \u00b7 sample data, nothing is sent.</span><button class="btn primary" type="button" data-action="table-send" data-lab="${step.id}">Send reply ${icon('arrowRight')}</button></div></div>`;
    } else {
      const d = step.debrief;
      const more = CAL_DATA.tables.filter((t) => !t.current).map((t) => `<span class="table-chip">${esc(t.title)} \u00b7 ${esc(t.role)}</span>`).join('');
      main = `<div class="tbl-transcript">${transcript}</div>
        <div class="debrief"><div class="debrief-head"><span class="step-kind-chip">${icon('check')} Debrief</span><h2 class="debrief-title">The call, after the facts</h2></div>
          <div class="debrief-grid">
            <div class="debrief-item">${icon('check')}<div><b>What you did well</b>${d.didWell.map((x) => `<div>${esc(x)}</div>`).join('')}</div></div>
            <div class="debrief-item">${icon('message')}<div><b>Say it sooner</b>${esc(d.saySooner)}</div></div>
            <div class="debrief-item">${icon('target')}<div><b>Ground truth</b>${esc(d.groundTruth)}</div></div>
          </div>
          <div><div class="mini-label">Facts to keep \u00b7 added to Review tomorrow</div><div class="fact-chips">${d.keepFacts.map((f) => `<span class="fact-chip">${icon('check')}${esc(f)}</span>`).join('')}</div></div>
          <div class="debrief-actions"><button class="btn primary" type="button" data-action="next-step">Continue ${icon('arrowRight')}</button><button class="btn secondary" type="button" data-action="table-live">${icon('sparkles')} ${esc(step.live.label)}</button><span class="quiet-note">Ungraded \u00b7 sample replies in the chat.</span></div>
          <div class="more-tables"><div class="mini-label">At the table \u00b7 more scenarios in the library</div><div class="table-chips">${more}</div></div>
        </div>`;
    }
    return `<div class="stage-scroll scroll tbl-page"><div class="tbl-wrap">
      <header class="tbl-head"><div class="tbl-head-left"><button class="back-link" type="button" data-action="nav-profile">${icon('arrowLeft')} Profile</button><span class="tbl-meta">Bridge card \u00b7 Step ${i + 1} of ${runner.steps.length}</span></div><span class="tbl-turn">${done ? 'Debrief' : `Turn ${turnNum} of ${step.turns.length}`}</span></header>
      <div class="tbl-titleblock"><div class="eyebrow"><span class="dot blue"></span> At the table \u00b7 ${esc(step.scenario.chip)}</div><h1 class="tbl-title">${esc(step.scenario.title)}</h1><p class="tbl-role">${esc(step.scenario.role)}</p></div>
      <div class="tbl-grid">
        <section class="tbl-main" aria-label="The call">${main}</section>
        <aside class="ev-panel" aria-label="Evidence"><div class="ev-top"><h2>Evidence</h2><span>Facts you can cite</span></div>
          ${step.evidence.map((e) => `<div class="ev-item"><div class="ev-head"><span class="ev-label">${esc(e.label)}</span><span class="ev-source">${esc(e.source)}</span></div><div class="ev-text">${esc(e.text)}</div></div>`).join('')}
        </aside>
      </div>
    </div></div>`;
  }

  function toggleIn(arr, value) {
    if (!arr) return;
    const i = arr.indexOf(value);
    if (i >= 0) arr.splice(i, 1); else arr.push(value);
  }

  function tableState(labId) {
    const key = ctxKey(labId);
    if (!state.pushback[key]) state.pushback[key] = { turn: 0, choice: null, evidenceOpen: false, log: [] };
    return state.pushback[key];
  }

  function openBridge(stepIdx) {
    if (!CAL) return;
    state.pathId = 'devops-for-developers';
    state.lessonByPath[state.pathId] = 'service-account';
    state.screen = 'lesson';
    const k = `${state.pathId}::service-account`;
    const max = bridgeRunner().steps.length - 1;
    const v = stepIdx === undefined || stepIdx === null ? (state.stepByLesson[k] ?? 0) : stepIdx;
    state.stepByLesson[k] = Math.min(Math.max(0, v), max);
    state.stepIndex = state.stepByLesson[k];
    state.bFocus = 0;
    renderAll();
  }

  function navigateTo(screen) {
    if (CAL && screen === 'profile') { state.screen = 'profile'; renderAll(); return; }
    if (CAL && screen === 'calibrate') { state.screen = 'calibrate'; state.calStep = 0; state.calProbeDone = false; state.calProbeText = CAL_DATA.probe.sampleAnswer; renderAll(); return; }
    if (CAL && screen === 'table') { openBridge(2); return; }
    setScreen(screen);
  }

  function runCalProbe() {
    const text = (state.calProbeText || '').trim();
    if (!text) { showToast('Write a sentence first, or skip the check.'); return; }
    state.calProbeDone = true;
    const context = ['Calibration probe \u00b7 IAM role', 'Claim to check: Explain', 'Preferred voice: Mentor (warm, encouraging)', 'Learner answer:', text].join('\n');
    attachContext('interviewer', 'IAM role \u00b7 your explanation', context, CAL_DATA.probe.replyHtml);
    afterStageChange();
  }

  function sendTableReply(labId) {
    const runner = activeRunner();
    const step = runner && runner.steps.find((s) => s.id === labId);
    if (!step) return;
    const pb = tableState(labId);
    if (pb.turn >= step.turns.length) return;
    if (!pb.choice) { showToast('Choose a reply first \u2014 or open Evidence.'); return; }
    const turn = step.turns[pb.turn];
    const option = turn.options.find((o) => o.id === pb.choice);
    if (!option) return;
    pb.log.push({ vendor: turn.vendor, option: option.id, text: option.text, kind: option.kind, note: option.note });
    pb.turn += 1;
    pb.choice = null;
    if (pb.turn >= step.turns.length) state.results[ctxKey(labId)] = { status: 'passed', table: true };
    afterStageChange();
    const scroller = document.querySelector('.tbl-page');
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  function startTableLive() {
    const runner = activeRunner();
    const step = runner && runner.steps.find((s) => s.kind === 'pushback');
    if (!step) return;
    const context = ['At the table \u00b7 vendor call', 'Role-play: play the vendor platform engineer. Stay in character. Use only the facts below; never invent policies or numbers. Apply gentle pressure, one objection at a time.', 'Evidence:', step.evidence.map((e) => '- ' + e.label + ': ' + e.text).join('\n'), 'Ground truth (do not reveal until the learner says debrief): ' + step.debrief.groundTruth, 'Preferred voice: Mentor (warm, encouraging)'].join('\n');
    attachContext('sparring', 'Table scenario \u00b7 Vendor call', context, step.live.openingHtml);
    showToast('Live role-play in the chat \u00b7 ungraded');
  }

  // ---------- dock ----------
  const SKILL_META = {
    tutor: { placeholder: 'Ask about this step\u2026', hint: 'Hints first. The tutor sees only what you attach.' },
    examiner: { placeholder: 'Ask about the rubric\u2026', hint: 'Advisory review. It reads; it does not run code.' },
    'track-author': { placeholder: 'Describe the path you want\u2026', hint: 'Writes only inside this repository\u2019s Lume workspace.' },
    interviewer: { placeholder: 'Answer the interviewer\u2026', hint: 'Calibration probe. It checks one claim with you; it does not label you.' },
    sparring: { placeholder: 'Reply at the table\u2026', hint: 'Ungraded role-play. Use the facts from Evidence; say \u201cdebrief\u201d to stop.' }
  };

  function renderDock() {
    if (!elDock) return;
    elDock.hidden = !state.dockOpen;
    const d = state.dock;
    const meta = SKILL_META[d.skill] || SKILL_META.tutor;
    const msgs = d.messages.map((m) => {
      if (m.role === 'user') return `<div class="dock-msg user"><div class="dock-bubble">${esc(m.text)}</div></div>`;
      return `<div class="dock-msg"><div class="dock-who"><span class="dock-av">${icon('sparkles')}</span><b>Lume</b><span class="dock-tag">${esc(m.tag || d.skill)}</span><span class="dock-tag sample">sample</span></div><div class="dock-text">${m.html}</div></div>`;
    }).join('');
    const chip = d.attachment ? `<div class="composer-chips"><span class="ctx-chip">${icon('target')}<span>Context \u00b7 ${esc(d.attachment.label)}</span><button type="button" data-action="clear-context" aria-label="Remove attached context" title="Remove attached context">${icon('x')}</button></span></div>` : '';
    elDock.innerHTML = `<div class="dock-head"><span class="dock-title"><span class="dot green"></span>Agent</span><button class="dock-close" type="button" data-action="toggle-dock" aria-label="Close Agent dock" title="Close Agent dock">${icon('x')}</button></div>
      <div class="dock-scope"><span class="scope-chip">${icon('book')} Lume chat</span><span class="skill-pill">${icon('sparkles')} <b>lume skill</b> \u00b7 ${esc(d.skill)}</span><span class="ver">v0.1.0</span></div>
      <div class="dock-body" id="dock-body">${msgs}</div>
      <div class="composer"><div class="composer-box">${chip}<textarea id="dock-input" rows="2" data-field="dock" placeholder="${meta.placeholder}" aria-label="Message the tutor">${esc(state.dockDraft)}</textarea><div class="composer-foot"><span class="composer-hint">${meta.hint}</span><button class="send-btn" type="button" data-action="dock-send" aria-label="Send message" title="Send message">${icon('arrowUp')}</button></div></div></div>`;
    const body = document.getElementById('dock-body');
    if (body) body.scrollTop = body.scrollHeight;
  }

  function focusDock() {
    if (!state.dockOpen) return;
    const ta = document.getElementById('dock-input');
    if (ta) { ta.focus({ preventScroll: true }); const len = ta.value.length; try { ta.setSelectionRange(len, len); } catch (e) { /* noop */ } }
  }

  function attachContext(skill, label, text, replyHtml) {
    state.dock.skill = skill;
    state.dock.attachment = { label: String(label).slice(0, 80), text: String(text).slice(0, 6000) };
    if (replyHtml) state.dock.messages.push({ role: 'assistant', tag: skill + ' \u00b7 sample reply', html: replyHtml });
    state.dockOpen = true;
    renderDock();
    const body = document.getElementById('dock-body');
    if (body) body.scrollTop = body.scrollHeight;
    focusDock();
  }

  function sendDockMessage() {
    const text = state.dockDraft.trim();
    if (!text) return;
    const skill = state.dock.skill;
    state.dock.messages.push({ role: 'user', text });
    state.dockDraft = '';
    const replies = {
      tutor: '<p>Good question. Start with what you expected and what you saw \u2014 then I\u2019ll give you one hint toward the next step.</p>',
      examiner: '<p>I\u2019ll check your answer against the rubric, criterion by criterion. In this study I can only show a sample reply; attach your full explanation before asking.</p>',
      'track-author': '<p>Got it. In the plugin I write the path as <code>tracks/custom/&lt;slug&gt;.json</code> in the Lume format; in this study nothing is saved.</p>',
      interviewer: '<p>One thing to keep: a service account is an identity for a workload, and an IAM role is a set of permissions it assumes. Say that back in your own words and you have it.</p>',
      sparring: '<p><b>Vendor:</b> \u201cFine. Then tell me which client ID you see in your log, and what you want my team to check.\u201d</p><p class="quiet-note">Sample reply \u00b7 stay in the role-play or say \u201cdebrief\u201d.</p>'
    };
    state.dock.messages.push({ role: 'assistant', tag: skill, html: replies[skill] || replies.tutor });
    renderDock();
    focusDock();
  }

  // ---------- modal, toast, pill ----------
  function renderModal() {
    if (!modalEl) return;
    if (!state.generateOpen) { modalEl.innerHTML = ''; return; }
    const d = state.generateDraft;
    modalEl.innerHTML = `<div class="modal-scrim" data-action="modal-scrim"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="gen-title"><div class="modal-head"><h2 id="gen-title">Generate a path</h2><button class="icon-btn plain sm" type="button" data-action="close-generate" aria-label="Close">${icon('x')}</button></div><div class="modal-body"><p>The tutor writes a new path into this repository in the same format as the curated ones. You will send the brief in the Lume chat.</p>
      <div class="field"><label for="gen-topic">Topic</label><input id="gen-topic" type="text" data-field="gen-topic" value="${esc(d.topic)}" placeholder="e.g. Terraform for a small team" autocomplete="off"></div>
      <div class="field-row"><div class="field"><label for="gen-level">Your level</label><select id="gen-level" data-field="gen-level"><option value="starter"${d.level === 'starter' ? ' selected' : ''}>Starting out</option><option value="practitioner"${d.level === 'practitioner' ? ' selected' : ''}>I already build software</option></select></div><div class="field"><label for="gen-length">Length</label><select id="gen-length" data-field="gen-length"><option value="2\u20133 hours" selected>2\u20133 hours</option><option value="about 1 hour">About 1 hour</option></select></div></div>
      <p class="quiet-note">Content language: ${languageLabel(state.language)} \u00b7 Voice: Mentor \u00b7 Saved under <code>.lantern/lume/tracks/custom/</code></p></div>
      <div class="modal-foot"><span class="modal-note">Nothing is written until you send the brief.</span><button class="btn ghost" type="button" data-action="close-generate">Cancel</button><button class="btn primary" type="button" data-action="generate-submit">${icon('sparkles')} Attach brief to the tutor</button></div></div></div>`;
    const input = document.getElementById('gen-topic');
    if (input) input.focus();
  }

  function renderStudyPill() {
    if (!pillEl) return;
    const screens = CAL
      ? [['library', 'Library'], ['calibrate', 'Calibrate'], ['profile', 'Profile'], ['table', 'At the table']]
      : [['library', 'Library'], ['path', 'Path'], ['lesson', 'Lesson'], ['review', 'Review']];
    const inLesson = state.screen === 'lesson';
    const runner = activeRunner();
    const total = runner ? runner.steps.length : 9;
    const pos = VARIANT === 'b' ? state.bFocus : Math.min(state.stepIndex, total - 1);
    const activeScreen = CAL && inLesson && isBridge() ? 'table' : state.screen;
    pillEl.innerHTML = `<div class="study-pill" role="region" aria-label="Design study controls">
      <a class="sp-link" href="index.html">${icon('arrowLeft')} Study</a><span class="sp-sep"></span>
      <span class="sp-variant">${VARIANT.toUpperCase()} \u00b7 ${VARIANT_LABEL}</span><span class="sp-sep"></span>
      ${screens.map(([id, label]) => `<button class="sp-btn${activeScreen === id ? ' active' : ''}" type="button" data-action="nav" data-screen="${id}">${label}</button>`).join('')}
      ${inLesson ? `<span class="sp-sep"></span><button class="sp-icon" type="button" data-action="pill-prev" aria-label="Previous step" title="Previous step"${pos <= 0 ? ' disabled' : ''}>${icon('chevronLeft')}</button><span class="sp-pos">Step ${pos + 1} of ${total}</span><button class="sp-icon" type="button" data-action="pill-next" aria-label="Next step" title="Next step"${pos >= total - 1 ? ' disabled' : ''}>${icon('chevronRight')}</button>` : ''}
      <span class="sp-sep"></span><button class="sp-text" type="button" data-action="reset-study" title="Reset the in-memory demo">Reset</button>
    </div>`;
  }

  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  // ---------- actions ----------
  function applyShell() {
    elWorkspace.classList.toggle('side-closed', !state.sidebarOpen);
  }

  function renderAll() {
    applyShell();
    renderTopbar();
    renderSidebar();
    renderStage();
    renderDock();
    renderFoot();
    renderStudyPill();
    renderModal();
  }

  function afterStageChange() {
    renderStage({ keepScroll: VARIANT === 'b', keepPaneScroll: true });
    renderSidebar();
    renderStudyPill();
  }

  function setScreen(screen) {
    if (screen === 'lesson') {
      const runner = activeRunner();
      state.screen = 'lesson';
      state.stepIndex = runner ? Math.min(state.stepByLesson[`${state.pathId}::${activeLessonId()}`] ?? runner.steps.length - 1, runner.steps.length - 1) : 0;
      state.bFocus = 0;
    } else {
      state.screen = screen;
    }
    renderAll();
  }

  function openPath(pathId) {
    state.pathId = pathId;
    state.screen = 'path';
    renderAll();
  }

  function openLessonClick(pathId, lessonId) {
    const p = pathById(pathId);
    const lid = lessonId || p.activeLessonId;
    if (!runnerFor(p, lid)) { showToast('Only the current lesson is wired in this study.'); return; }
    state.pathId = p.id;
    state.lessonByPath[p.id] = lid;
    state.screen = 'lesson';
    const k = `${p.id}::${lid}`;
    if (state.stepByLesson[k] === undefined) state.stepByLesson[k] = 0;
    state.stepIndex = state.stepByLesson[k];
    state.bFocus = 0;
    renderAll();
  }

  function goStep(i) {
    const runner = activeRunner();
    if (!runner) return;
    const next = Math.min(Math.max(0, i), runner.steps.length - 1);
    state.stepIndex = next;
    state.stepByLesson[`${state.pathId}::${activeLessonId()}`] = next;
    if (state.screen !== 'lesson') state.screen = 'lesson';
    renderAll();
  }

  function scrollToBStep(i, smooth) {
    const scroller = document.querySelector('#b-scroll');
    const target = document.querySelector(`#stage [data-bstep="${i}"]`);
    if (!scroller || !target) return;
    const top = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8;
    scroller.scrollTo({ top: Math.max(0, top), behavior: smooth === false ? 'auto' : 'smooth' });
  }

  function moveBFocus(delta) {
    const runner = activeRunner();
    if (!runner) return;
    const next = Math.min(Math.max(0, state.bFocus + delta), runner.steps.length - 1);
    state.bFocus = next;
    renderStudyPill();
    scrollToBStep(next);
  }

  function judgeLab(kind, labId) {
    const runner = activeRunner();
    if (!runner) return;
    const step = runner.steps.find((s) => s.id === labId);
    if (!step) return;
    const key = ctxKey(labId);
    if (kind === 'predict') {
      const choice = state.choices[key];
      if (!choice) { showToast('Pick an option first.'); return; }
      state.results[key] = { status: choice === step.correct ? 'passed' : 'failed', choice };
    } else if (kind === 'fill') {
      const vals = state.fills[key] || {};
      const blanks = step.blanks.map((b) => isBlankCorrect(b, vals[b.id] || ''));
      const passed = blanks.every(Boolean);
      state.results[key] = { status: passed ? 'passed' : 'failed', blanks };
      if (!passed && blanks.every((x) => !x)) showToast('Fill a blank first.');
    } else if (kind === 'order') {
      const st = state.orders[key] || { answer: [] };
      const passed = st.answer.length === step.correct.length && st.answer.every((id, idx) => id === step.correct[idx]);
      state.results[key] = { status: passed ? 'passed' : 'failed' };
    } else if (kind === 'build') {
      const text = getBuildText(step);
      const checkStates = step.checks.map((c) => { try { return !!c.test(text); } catch (e) { return false; } });
      const passed = checkStates.every(Boolean);
      state.results[key] = { status: passed ? 'passed' : 'failed', checkStates };
    }
    afterStageChange();
  }

  function enterAttempt(labId) {
    const runner = activeRunner();
    const step = runner && runner.steps.find((s) => s.id === labId);
    if (!step) return;
    const key = ctxKey(labId);
    if (step.kind === 'predict') {
      const ch = state.choices[key];
      return ch ? `Selected: ${stripHtml((step.options.find((o) => o.id === ch) || {}).label || '')}` : 'No option selected yet.';
    }
    if (step.kind === 'fill') {
      const vals = state.fills[key] || {};
      return step.blanks.map((b) => `${b.placeholder || b.id}: ${vals[b.id] || '(empty)'}`).join('; ');
    }
    if (step.kind === 'order') {
      const st = state.orders[key] || { answer: [] };
      return st.answer.length ? st.answer.join(' \u2192 ') : 'Order is empty.';
    }
    if (step.kind === 'build') return `Draft:\n${getBuildText(step).slice(0, 900)}`;
    if (step.kind === 'explain') return state.explain[key] || '(nothing written yet)';
    if (step.kind === 'guided') return (state.guided[key] || []).map((x, i) => `${step.checkLabels[i]}: ${x ? 'yes' : 'not yet'}`).join('; ');
    return '';
  }

  function askTutorForStep(labId) {
    const runner = activeRunner();
    if (!runner) return;
    let i = state.stepIndex;
    if (state.screen !== 'lesson') return;
    if (labId) i = runner.steps.findIndex((s) => s.id === labId);
    if (VARIANT === 'b' && !labId) i = state.bFocus;
    if (i < 0) i = 0;
    const step = runner.steps[i];
    const meta = stepKindLabel(step);
    const label = `Step ${i + 1} \u00b7 ${meta.chip}`;
    const lines = [
      `Track: ${activePath().title}`,
      `Lesson: ${runner.title}`,
      `Step ${i + 1} of ${runner.steps.length} \u00b7 ${meta.chip} \u2014 ${step.title}`,
      step.type === 'lab' ? `Task: ${stripHtml(step.promptHtml)}` : '',
      `Preferred voice: Mentor (warm, encouraging)`,
      step.type === 'lab' ? `Learner attempt so far: ${enterAttempt(step.id)}` : 'Learner context: reading this step and wants a nudge.'
    ].filter(Boolean);
    attachContext('tutor', label, lines.join('\n'));
  }

  function askExaminer(labId) {
    const runner = activeRunner();
    const step = runner && runner.steps.find((s) => s.id === labId);
    if (!step) return;
    const key = ctxKey(labId);
    const lines = [
      `Track: ${activePath().title}`,
      `Lesson: ${runner.title}`,
      `Step: Explain \u2014 ${step.title}`,
      `Task: ${stripHtml(step.promptHtml)}`,
      `Rubric:\n- ${step.rubric.join('\n- ')}`,
      `Preferred voice: Mentor (warm, encouraging)`,
      `Learner answer:\n${state.explain[key] || '(empty \u2014 the learner would like to talk about the rubric first)'}`
    ];
    attachContext('examiner', 'Explain \u00b7 your answer', lines.join('\n'), step.examinerReplyHtml);
    showToast('Answer attached \u00b7 sample reply from the examiner');
  }

  function submitGenerate() {
    const d = state.generateDraft;
    if (!d.topic || !d.topic.trim()) { showToast('Give the path a topic first.'); const inp = document.getElementById('gen-topic'); if (inp) inp.focus(); return; }
    state.generateOpen = false;
    const lessonRange = '5\u20137 lessons, 15\u201325 minutes each';
    const brief = [
      `Create a new Lume path from this brief.`,
      `Topic: ${d.topic.trim()}`,
      `Learner level: ${d.level}`,
      `Length: ${d.length} (${lessonRange})`,
      `Content language: ${languageLabel(state.language)}`,
      `Voice: Mentor (warm, encouraging)`,
      `Write it to .lantern/lume/tracks/custom/<slug>.json using schemaVersion 1: each lesson needs why.useCases, why.whenNot, pitfalls, ordered theory | lab blocks, and reviewCards. Use only supported lab kinds (scenario, predict, order, fill, diagnose, build, explain, guided). Do not edit curated tracks.`
    ].join('\n');
    attachContext('track-author', `Path brief \u00b7 ${d.topic.trim()}`, brief);
    renderModal();
    showToast('Brief attached to the composer \u2014 send it to the tutor to start.');
  }

  function handleAction(action, el) {
    if (!action) return;
    switch (action) {
      case 'theme': toggleTheme(); break;
      case 'toggle-sidebar': state.sidebarOpen = !state.sidebarOpen; applyShell(); break;
      case 'toggle-dock': state.dockOpen = !state.dockOpen; renderDock(); break;
      case 'nav': {
        const screen = el.dataset.screen;
        if (CAL) { navigateTo(screen); break; }
        if (screen === 'path' && (state.screen === 'lesson' || state.screen === 'path')) { state.screen = 'path'; renderAll(); }
        else setScreen(screen);
        break;
      }
      case 'nav-profile': state.screen = 'profile'; renderAll(); break;
      case 'nav-calibrate': navigateTo('calibrate'); break;
      case 'start-bridge': case 'start-adjusted': openBridge(0); break;
      case 'start-table': openBridge(2); break;
      case 'cal-next': if ((state.calStep || 0) < 2) { state.calStep = (state.calStep || 0) + 1; renderAll(); } break;
      case 'cal-back': if ((state.calStep || 0) > 0) { state.calStep -= 1; renderAll(); } else { state.screen = 'profile'; renderAll(); } break;
      case 'cal-role': if (state.cal) { state.cal.role = el.dataset.value; afterStageChange(); } break;
      case 'cal-toggle-stack': if (state.cal) { toggleIn(state.cal.stack, el.dataset.value); afterStageChange(); } break;
      case 'cal-toggle-domain': if (state.cal) { toggleIn(state.cal.domains, el.dataset.value); afterStageChange(); } break;
      case 'cal-word-level': if (state.cal) { state.cal.words[el.dataset.word] = Number(el.dataset.level); afterStageChange(); } break;
      case 'cal-probe': runCalProbe(); break;
      case 'cal-finish': state.calDone = true; state.calStep = 0; state.screen = 'profile'; renderAll(); showToast('Profile ready \u00b7 ' + calCounts().gaps + ' gap' + (calCounts().gaps === 1 ? '' : 's') + ' \u00b7 1 to check first'); break;
      case 'table-choose': { const pb = tableState(el.dataset.lab); pb.choice = el.dataset.option; afterStageChange(); break; }
      case 'table-send': sendTableReply(el.dataset.lab); break;
      case 'toggle-evidence': { const pb = tableState(el.dataset.lab); pb.evidenceOpen = !pb.evidenceOpen; afterStageChange(); break; }
      case 'table-live': startTableLive(); break;
      case 'study-stub': showToast((el.dataset.label || 'This part') + ' is not wired in this design study.'); break;
      case 'open-path': openPath(el.dataset.path); break;
      case 'open-lesson': openLessonClick(el.dataset.path, el.dataset.lesson || activeLessonId()); break;
      case 'prev-step': goStep(state.stepIndex - 1); break;
      case 'next-step': goStep(state.stepIndex + 1); break;
      case 'pill-prev': if (VARIANT === 'b') moveBFocus(-1); else goStep(state.stepIndex - 1); break;
      case 'pill-next': if (VARIANT === 'b') moveBFocus(1); else goStep(state.stepIndex + 1); break;
      case 'reset-study': state = freshState(); renderAll(); showToast('Study reset'); break;
      case 'option': {
        const labId = el.dataset.lab;
        const key = ctxKey(labId);
        state.choices[key] = el.dataset.option;
        delete state.results[key];
        afterStageChange();
        break;
      }
      case 'check-predict': judgeLab('predict', el.dataset.lab); break;
      case 'check-fill': judgeLab('fill', el.dataset.lab); break;
      case 'check-order': judgeLab('order', el.dataset.lab); break;
      case 'check-build': judgeLab('build', el.dataset.lab); break;
      case 'order-add': {
        const key = ctxKey(el.dataset.lab);
        if (!state.orders[key]) state.orders[key] = { answer: [] };
        if (!state.orders[key].answer.includes(el.dataset.id)) state.orders[key].answer.push(el.dataset.id);
        delete state.results[key];
        afterStageChange();
        break;
      }
      case 'order-remove': {
        const key = ctxKey(el.dataset.lab);
        if (!state.orders[key]) state.orders[key] = { answer: [] };
        state.orders[key].answer = state.orders[key].answer.filter((id) => id !== el.dataset.id);
        delete state.results[key];
        afterStageChange();
        break;
      }
      case 'order-reset': {
        const key = ctxKey(el.dataset.lab);
        state.orders[key] = { answer: [] };
        delete state.results[key];
        afterStageChange();
        break;
      }
      case 'build-solution': {
        const runner = activeRunner();
        const step = runner && runner.steps.find((s) => s.id === el.dataset.lab);
        if (!step) break;
        const key = ctxKey(step.id);
        state.build[key] = step.solution;
        delete state.results[key];
        afterStageChange();
        showToast('Worked example loaded \u2014 press Check to see it pass.');
        break;
      }
      case 'explain-mark': {
        const key = ctxKey(el.dataset.lab);
        state.results[key] = { status: 'passed', marked: true };
        afterStageChange();
        break;
      }
      case 'explain-examiner': askExaminer(el.dataset.lab); break;
      case 'ask-tutor': askTutorForStep(el.dataset.lab || null); break;
      case 'copy-cmd': {
        const cmd = el.dataset.cmd || '';
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(cmd).then(() => showToast('Copied to clipboard'), () => showToast('Copy failed \u2014 select the command manually'));
        else showToast('Copy not available here');
        break;
      }
      case 'open-generate': state.generateOpen = true; renderModal(); break;
      case 'close-generate': state.generateOpen = false; renderModal(); break;
      case 'generate-submit': submitGenerate(); break;
      case 'modal-scrim': if (el.target === el) { state.generateOpen = false; renderModal(); } break;
      case 'clear-context': state.dock.attachment = null; renderDock(); break;
      case 'dock-send': sendDockMessage(); break;
      case 'b-jump': {
        const i = Number(el.dataset.target);
        if (!Number.isNaN(i)) { state.bFocus = i; renderStudyPill(); scrollToBStep(i); }
        break;
      }
      case 'review-reveal': state.reviewRevealed[el.dataset.card] = true; renderStage({ keepScroll: VARIANT === 'b' }); break;
      case 'review-grade': {
        state.reviewDone[el.dataset.card] = el.dataset.grade;
        renderStage();
        renderSidebar();
        showToast(el.dataset.grade === 'got' ? 'Nice \u2014 that card moves on to the next review.' : 'No problem \u2014 it will come back tomorrow.');
        break;
      }
      case 'toggle-brief': state.briefCollapsed = !state.briefCollapsed; renderStage({ keepScroll: VARIANT === 'b' }); break;
      default: break;
    }
  }

  function bindEvents() {
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      handleAction(el.dataset.action, el);
    });
    document.addEventListener('input', (e) => {
      const el = e.target.closest('[data-field]');
      if (!el) return;
      const f = el.dataset.field;
      if (f === 'fill') {
        const key = ctxKey(el.dataset.lab);
        state.fills[key] = state.fills[key] || {};
        state.fills[key][el.dataset.blank] = el.value;
      } else if (f === 'build') {
        state.build[ctxKey(el.dataset.lab)] = el.value;
      } else if (f === 'explain') {
        state.explain[ctxKey(el.dataset.lab)] = el.value;
      } else if (f === 'dock') {
        state.dockDraft = el.value;
      } else if (f === 'gen-topic') {
        state.generateDraft.topic = el.value;
      } else if (f === 'goal') {
        if (state.cal) state.cal.goal = el.value;
      } else if (f === 'cal-probe') {
        state.calProbeText = el.value;
      }
    });
    document.addEventListener('change', (e) => {
      const el = e.target.closest('[data-field]');
      if (!el) return;
      const f = el.dataset.field;
      if (f === 'guided') {
        const key = ctxKey(el.dataset.lab);
        const idx = Number(el.dataset.index);
        const runner = activeRunner();
        const step = runner && runner.steps.find((s) => s.id === el.dataset.lab);
        if (!step) return;
        const g = (state.guided[key] || step.checkLabels.map(() => false)).slice();
        g[idx] = el.checked;
        state.guided[key] = g;
        if (g.every(Boolean)) state.results[key] = { status: 'passed', self: true };
        else delete state.results[key];
        afterStageChange();
      } else if (f === 'language') {
        state.language = el.value;
        renderAll();
        showToast(`Content language set to ${languageLabel(state.language)} \u2014 generated paths will be written in it.`);
      } else if (f === 'gen-level') {
        state.generateDraft.level = el.value;
      } else if (f === 'gen-length') {
        state.generateDraft.length = el.value;
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.generateOpen) { state.generateOpen = false; renderModal(); }
    });
  }

  // small API for QA and preview capture
  window.LUME_STUDY = {
    get state() { return state; },
    goStep,
    setScreen,
    openPath,
    openLesson: openLessonClick,
    openBridge,
    navigateTo,
    renderAll
  };

  initTheme();
  mountShell();
  bindEvents();
  renderAll();
})();