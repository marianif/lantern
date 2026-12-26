(() => {
  const doc = document.documentElement;
  doc.classList.add('js');

  /* ---------- Mobile navigation ---------- */
  const navToggle = document.querySelector('.nav-toggle');
  const navLinks = document.getElementById('nav-links');
  if (navToggle && navLinks) {
    const setOpen = (open) => {
      navLinks.classList.toggle('open', open);
      navToggle.setAttribute('aria-expanded', String(open));
    };
    navToggle.addEventListener('click', () => setOpen(!navLinks.classList.contains('open')));
    navLinks.addEventListener('click', (event) => {
      if (event.target.closest('a')) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') setOpen(false);
    });
  }


  /* ---------- Hero launch film -> live workbench handoff ---------- */
  const heroStage = document.getElementById('hero-stage');
  const heroFilm = document.getElementById('hero-film');
  const heroLive = document.getElementById('hero-live');
  const heroSkip = document.getElementById('hero-skip');
  const heroSound = document.getElementById('hero-sound');
  const heroSoundLabel = document.getElementById('hero-sound-label');
  if (heroStage && heroFilm && heroLive && heroSkip && heroSound && heroSoundLabel) {
    const desktopQuery = window.matchMedia('(min-width: 1021px)');
    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const saveData = !!(connection && connection.saveData);
    const HANDOFF_AT = 23.96;
    let filmOn = false;
    let finished = false;
    let skipTimer = 0;

    const sizeStage = () => {
      if (!desktopQuery.matches) return;
      const width = heroStage.clientWidth || 1160;
      heroStage.style.setProperty('--wb-s', (width / 1200).toFixed(5));
    };

    const endFilm = (instant) => {
      if (finished) return;
      finished = true;
      filmOn = false;
      window.clearTimeout(skipTimer);
      if (instant) {
        heroFilm.pause();
        heroStage.classList.remove('film-on', 'film-fade');
        heroSkip.classList.remove('show');
      } else {
        heroStage.classList.add('film-fade');
        window.setTimeout(() => {
          heroFilm.pause();
          heroStage.classList.remove('film-on', 'film-fade');
          heroSkip.classList.remove('show');
        }, 540);
      }
      heroLive.removeAttribute('inert');
      heroLive.removeAttribute('aria-hidden');
      heroFilm.setAttribute('tabindex', '-1');
    };

    const startFilm = () => {
      sizeStage();
      finished = false;
      filmOn = true;
      heroStage.classList.add('film-on');
      heroStage.classList.remove('no-film');
      heroLive.setAttribute('inert', '');
      heroLive.setAttribute('aria-hidden', 'true');
      heroSkip.classList.remove('show');
      skipTimer = window.setTimeout(() => { if (filmOn) heroSkip.classList.add('show'); }, 2400);
      const play = heroFilm.play();
      if (play && typeof play.catch === 'function') play.catch(() => endFilm(true));
      const tick = () => {
        if (!filmOn) return;
        if (heroFilm.ended || heroFilm.currentTime >= HANDOFF_AT) { endFilm(false); return; }
        window.requestAnimationFrame(tick);
      };
      window.requestAnimationFrame(tick);
    };

    if (desktopQuery.matches && !reduceQuery.matches && !saveData) {
      startFilm();
    } else {
      heroStage.classList.add('no-film');
    }

    heroSkip.addEventListener('click', () => endFilm(false));
    heroSound.addEventListener('click', () => {
      const wasMuted = heroFilm.muted;
      heroFilm.muted = !wasMuted;
      heroSound.setAttribute('aria-pressed', String(wasMuted));
      heroSoundLabel.textContent = wasMuted ? 'Mute' : 'Play sound';
    });
    heroFilm.addEventListener('ended', () => endFilm(false));
    heroFilm.addEventListener('error', () => endFilm(true), true);
    desktopQuery.addEventListener('change', () => {
      if (!desktopQuery.matches) {
        if (filmOn || !finished) endFilm(true);
        heroStage.classList.remove('no-film');
      } else {
        sizeStage();
      }
    });
    reduceQuery.addEventListener('change', () => {
      if (reduceQuery.matches) { if (filmOn) endFilm(true); heroStage.classList.add('no-film'); }
    });
    window.addEventListener('resize', sizeStage, { passive: true });
    sizeStage();
  }

  /* ---------- Copy code blocks ---------- */
  document.querySelectorAll('.copy-btn').forEach((button) => {
    button.addEventListener('click', async () => {
      const target = document.querySelector(button.dataset.copy);
      if (!target) return;
      const text = target.textContent || '';
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        const range = document.createRange();
        range.selectNodeContents(target);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      button.textContent = ok ? 'Copied' : 'Press ⌘C';
      window.setTimeout(() => { button.textContent = 'Copy'; }, 1800);
    });
  });

  /* ---------- Plugin level tabs ---------- */
  const levelTabs = Array.from(document.querySelectorAll('.level-tabs [role="tab"]'));
  const levelPanels = Array.from(document.querySelectorAll('.level-panel'));
  if (levelTabs.length) {
    const selectLevel = (level, focusTab) => {
      levelTabs.forEach((tab) => {
        const on = tab.dataset.level === level;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        if (on && focusTab) tab.focus();
      });
      levelPanels.forEach((panel) => {
        panel.hidden = panel.dataset.panel !== level;
      });
    };
    levelTabs.forEach((tab, index) => {
      tab.addEventListener('click', () => selectLevel(tab.dataset.level));
      tab.addEventListener('keydown', (event) => {
        let next = null;
        if (event.key === 'ArrowRight') next = (index + 1) % levelTabs.length;
        else if (event.key === 'ArrowLeft') next = (index - 1 + levelTabs.length) % levelTabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = levelTabs.length - 1;
        if (next !== null) {
          event.preventDefault();
          selectLevel(levelTabs[next].dataset.level, true);
        }
      });
    });
  }

  /* =====================================================
     Interactive workbench preview
     ===================================================== */
  const wb = document.getElementById('workbench');
  if (!wb) return;

  const ORDER = ['system', 'files', 'git', 'coverage', 'flow', 'spec'];

  const ICONS = {
    map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/></svg>',
    files: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    git: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10c0 4-6 3-8 5"/></svg>',
    coverage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 0 2 1h13"/><path d="M8 8h7M8 12h5"/></svg>',
    flow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 19.5 12 12 20.5 4.5 12z"/><circle cx="12" cy="12" r="2.3"/></svg>',
    spec: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h6M9 16h6"/></svg>',
    plugins: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 13v7M13 16.5h7"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    agent: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="12" rx="2"/><path d="M8 9h8M8 13h5"/></svg>',
  };

  const PLUGINS = {
    system: { name: 'System map', kind: 'built-in', icon: 'map', builtin: true },
    files: { name: 'Files', kind: 'built-in', icon: 'files', builtin: true },
    git: { name: 'Git', kind: 'built-in', icon: 'git', builtin: true },
    coverage: { name: 'Coverage & syllabus', kind: 'built-in', icon: 'coverage', builtin: true },
    flow: { name: 'Flow canvas', kind: 'local', icon: 'flow', builtin: false },
    spec: { name: 'Spec visualizer', kind: 'bundled', icon: 'spec', builtin: false },
  };

  const state = {
    active: 'flow',
    theme: 'dark',
    flowMode: 'design',
    selectedArtifact: 'storyboard',
    plugins: {
      system: { installed: true, enabled: true },
      files: { installed: true, enabled: true },
      git: { installed: true, enabled: true },
      coverage: { installed: true, enabled: true },
      flow: { installed: true, enabled: true },
      spec: { installed: false, enabled: false },
    },
  };

  const ARTIFACTS = [
    { id: 'story-desk', title: 'Story desk', stage: 'Designed', label: 'Story desk · design', wire: false },
    { id: 'interview', title: 'Interview', stage: 'Designed', label: 'Interview · design', wire: false },
    { id: 'storyboard', title: 'Storyboard', stage: 'Wireframe', label: 'Storyboard · wireframe only', wire: true },
  ];

  const SIDEBAR = {
    flow: {
      kicker: 'Local plugin · v0.2.7',
      title: 'Flow canvas',
      copy: 'Arrange artifacts on an infinite canvas, from wireframe to design.',
      list: ['Stage · sandboxed UI, ui/index.html', 'Data · .lantern/flow-canvas/project.json', 'Prefs · .lantern/plugin-data/flow-canvas.json', 'Skill · skills/flow-canvas/SKILL.md'],
      foot: 'Custom interface · sandboxed surface · no network · local, unreviewed',
      crumb: 'Flow canvas',
    },
    system: {
      kicker: 'First-party plugin',
      title: 'System map',
      copy: 'A human reading of the codebase, anchored to real files and checked against the Trail graph.',
      list: ['Reading · 6 areas · 5 links', 'Freshness · code map in sync', 'Selected · Journey API', 'Source · validated agent reading'],
      foot: 'Built-in · can be disabled, not uninstalled',
      crumb: 'System map › storyroom',
    },
    files: {
      kicker: 'First-party plugin',
      title: 'Files',
      copy: 'Read any tracked file in the repository, read-only.',
      list: ['Tree · apps, packages, docs', 'Editor · Monaco, read-only', 'LSP · diagnostics on', 'Actions · open flow, show in map'],
      foot: 'Built-in · can be disabled, not uninstalled',
      crumb: 'Files › moments.py',
    },
    git: {
      kicker: 'First-party plugin',
      title: 'Git · Changes',
      copy: 'Working-tree changes grouped into units of understanding, with real diff proof.',
      list: ['Changes · 9 files · 2 units', 'Commits · local commit tree', 'Decisions · docs/adr records', 'Read-only · no merge or revert'],
      foot: 'Built-in · can be disabled, not uninstalled',
      crumb: 'Git › Changes',
    },
    coverage: {
      kicker: 'First-party plugin',
      title: 'Coverage & syllabus',
      copy: 'Chapters, progress and guided code tours over the system areas.',
      list: ['Syllabus · 7 chapters · 20 steps', 'Tour · tinted span in Monaco', 'Progress · stored locally', 'Stale reading · prose hidden'],
      foot: 'Built-in · can be disabled, not uninstalled',
      crumb: 'Coverage & syllabus › Syllabus',
    },
    spec: {
      kicker: 'Bundled plugin · catalogue',
      title: 'Spec visualizer',
      copy: 'Specs and ADRs rendered as native blocks, next to the code they govern.',
      list: ['Source · specs/ + docs/adr', 'Runtime · manifest blocks', 'Network · none', 'Reads · tracked files only'],
      foot: 'Installed from the bundled catalogue',
      crumb: 'Spec visualizer',
    },
    none: {
      kicker: 'Plugins & Marketplace',
      title: 'The stage is a plugin slot',
      copy: 'Everything you see in the workbench is a plugin. Built-ins can be disabled, never uninstalled.',
      list: ['Surfaces on · 0', 'Fallback · Plugins & Marketplace', 'Turn one back on from the shelf below', 'The Agent dock stays available'],
      foot: 'No surface is active',
      crumb: 'Plugins & Marketplace',
    },
  };

  const EMPTY_STATE_ICON = ICONS.agent;
  const DIAMOND_ICON = ICONS.flow;
  const MARKET_ICON = ICONS.plugins;

  function flowSkeletonCard() {
    return '<span class="fc-card fc-wire">' +
      '<span class="fc-wire-img">◇</span>' +
      '<span class="fc-wire-line"></span><span class="fc-wire-line w70"></span>' +
      '<span class="fc-wire-title">This artifact is still a wireframe</span>' +
      '<span class="fc-wire-sub">No visual design yet. Turn the wireframe into a designed screen.</span>' +
      '<span class="fc-cta">Design from wireframe →</span>' +
      '</span>';
  }

  function flowDesignedCard(id) {
    if (id === 'story-desk') {
      return '<span class="fc-card">' +
        '<span class="fc-eyebrow">Your studio</span>' +
        '<span class="fc-h">One project, six questions, a film.</span>' +
        '<span class="fc-p">Answers become a story plan. A look turns it into frames.</span>' +
        '<span class="fc-btn">Start a story</span>' +
        '<span class="fc-soft">Latest · The quiet coast, 2 scenes</span>' +
        '</span>';
    }
    return '<span class="fc-card">' +
      '<span class="fc-eyebrow">Ritual · 1 of 6</span>' +
      '<span class="fc-h">Who is this story for?</span>' +
      '<span class="fc-p">Pick the feeling you want people to leave with.</span>' +
      '<span class="fc-soft">A small town, late summer, a slow departure.</span>' +
      '<span class="fc-btn">Next question</span>' +
      '</span>';
  }

  function renderFlowStage() {
    const wireAll = state.flowMode === 'wireframe';
    const items = ARTIFACTS.map((art) => {
      const selected = state.selectedArtifact === art.id;
      const card = (wireAll || art.wire) ? flowSkeletonCard() : flowDesignedCard(art.id);
      const label = wireAll ? art.title + ' · wireframe' : art.label;
      return '<button type="button" class="fc-item" data-artifact="' + art.id + '" aria-pressed="' + selected + '" aria-label="Select ' + art.title + ' in the preview">' +
        '<span class="fc-label">' + label + '</span>' + card + '</button>';
    }).join('');
    return '<div class="fc-wrap">' +
      '<div class="fc-toolbar">' +
        '<span class="fc-title"><i></i> Flow canvas</span>' +
        '<span class="fc-count">3 artifacts</span>' +
        '<span class="fc-seg" role="group" aria-label="Preview fidelity">' +
          '<button type="button" data-fc-mode="design" class="' + (wireAll ? '' : 'on') + '" aria-pressed="' + (!wireAll) + '">Design</button>' +
          '<button type="button" data-fc-mode="wireframe" class="' + (wireAll ? 'on' : '') + '" aria-pressed="' + wireAll + '">Wireframe</button>' +
        '</span>' +
        '<span class="fc-saved">Saved</span>' +
      '</div>' +
      '<div class="fc-board">' + items + '</div>' +
    '</div>';
  }

  function renderStage(active) {
    if (!active) {
      return '<div class="mini-empty">' +
        '<span class="mini-empty-ico">' + MARKET_ICON + '</span>' +
        '<h4>Nothing switched on</h4>' +
        '<p>Every surface is a plugin. Turn one back on from the shelf below and it takes its place in the rail again.</p>' +
        '<button type="button" data-enable-system>Turn System map back on</button>' +
      '</div>';
    }
    if (active === 'flow') return renderFlowStage();
    if (active === 'system') {
      return '<div class="mini-wrap">' +
        '<div class="mini-head"><p class="mini-eyebrow">Territory · whole system</p><h4>Storyroom, at a glance</h4><p class="mini-sub">A local-first film desk: one project, six ritual answers, a style, then stories that become rendered film.</p></div>' +
        '<div class="mini-map">' +
          '<div class="mini-col"><span class="mini-col-label">Experience</span>' +
            '<div class="mini-card"><strong>Screens</strong><span>The place where a story takes shape.</span></div>' +
            '<div class="mini-card"><strong>Journey client</strong><span>Typed calls into /api/v1.</span></div></div>' +
          '<div class="mini-col"><span class="mini-col-label">Journey API</span>' +
            '<div class="mini-card sel"><strong>Journey API</strong><span>The HTTP edge for a single studio story.</span></div>' +
            '<div class="mini-card"><strong>Journey store</strong><span>Disk is the truth: checked before save.</span></div></div>' +
          '<div class="mini-col"><span class="mini-col-label">Engine &amp; data</span>' +
            '<div class="mini-card"><strong>Binder</strong><span>Fills preset compositions with story values.</span></div>' +
            '<div class="mini-card"><strong>Operators</strong><span>The pixel operators behind every look.</span></div></div>' +
        '</div>' +
        '<p class="mini-footnote">34 of 124 mapped files sit in areas · agent reading anchored to real files</p>' +
      '</div>';
    }
    if (active === 'files') {
      return '<div class="mini-wrap">' +
        '<div class="mini-head"><p class="mini-eyebrow">Files · read-only</p><h4>apps/api/storyroom_api/journey/moments.py</h4></div>' +
        '<div class="mini-code">' +
          '<div class="mini-ln"><span>74</span><code><span class="mc-kw">def</span> <span class="mc-fn">build_style_preview</span>(moment_id, style_id, store):</code></div>' +
          '<div class="mini-ln"><span>75</span><code>    moment = store.<span class="mc-fn">get_moment</span>(moment_id)</code></div>' +
          '<div class="mini-ln"><span>76</span><code>    style = store.<span class="mc-fn">get_style</span>(style_id)</code></div>' +
          '<div class="mini-ln"><span>77</span><code>    <span class="mc-kw">if</span> moment <span class="mc-kw">is</span> <span class="mc-key">None</span> <span class="mc-kw">or</span> style <span class="mc-kw">is</span> <span class="mc-key">None</span>:</code></div>' +
          '<div class="mini-ln"><span>78</span><code>        <span class="mc-kw">raise</span> <span class="mc-fn">NotFound</span>(<span class="mc-str">"moment or style"</span>)</code></div>' +
          '<div class="mini-ln"><span>79</span><code>    <span class="mc-com"># fill preset slots with story values</span></code></div>' +
          '<div class="mini-ln"><span>80</span><code>    <span class="mc-kw">return</span> binder.<span class="mc-fn">fill_preset</span>(style, moment)</code></div>' +
        '</div>' +
        '<p class="mini-footnote">Monaco · Python · read-only · diagnostics from local LSP</p>' +
      '</div>';
    }
    if (active === 'git') {
      return '<div class="mini-wrap">' +
        '<div class="mini-head"><p class="mini-eyebrow">Git · Changes</p><h4>What of storyroom changed</h4><p class="mini-sub">9 changed files across 2 derived units · +51 −0 lines in the working tree.</p></div>' +
        '<div class="mini-change"><span class="mini-tag">Narrated · new boundary</span><strong>Style preview builder</strong><span>2 files · apps/api · 1 flow touched</span></div>' +
        '<div class="mini-diff"><div class="add">+ def build_style_preview(moment_id, style_id, store):</div><div class="add">+     style = store.get_style(style_id)</div><div class="add">+     return binder.fill_preset(style, moment)</div></div>' +
        '<p class="mini-footnote">Safe to skim · 7 files · no merge, no revert, no writes</p>' +
      '</div>';
    }
    if (active === 'coverage') {
      return '<div class="mini-wrap">' +
        '<div class="mini-head"><p class="mini-eyebrow">Coverage &amp; syllabus</p><h4>Syllabus</h4><p class="mini-sub">7 chapters · 20 steps · step counts are guidance, never a quota.</p></div>' +
        '<div class="mini-row"><span class="mini-num">01</span><strong>Orientation — the whole system</strong><span class="mini-pill ok">Read</span></div>' +
        '<div class="mini-row"><span class="mini-num">02</span><strong>Screens</strong><span class="mini-pill blue">In progress</span></div>' +
        '<div class="mini-row"><span class="mini-num">03</span><strong>Journey client</strong><span class="mini-pill">Not started</span></div>' +
        '<div class="mini-row"><span class="mini-num">04</span><strong>Journey API</strong><span class="mini-pill wait">Needs another look</span></div>' +
        '<p class="mini-footnote">Each chapter opens a guided tour in read-only Monaco</p>' +
      '</div>';
    }
    if (active === 'spec') {
      return '<div class="mini-wrap">' +
        '<div class="mini-head"><p class="mini-eyebrow">Spec visualizer · native blocks</p><h4>Documents in force</h4><p class="mini-sub">Specs from specs/ and decisions from docs/adr, rendered without a line of plugin code.</p></div>' +
        '<div class="mini-row"><span class="mini-num">01</span><strong>0063 Public release</strong><span class="mini-pill ok">Verified</span></div>' +
        '<div class="mini-row"><span class="mini-num">02</span><strong>0062 Multi-provider ACP agents</strong><span class="mini-pill ok">Verified</span></div>' +
        '<div class="mini-row"><span class="mini-num">03</span><strong>0001 Standalone desktop IDE</strong><span class="mini-pill blue">Accepted</span></div>' +
        '<p class="mini-footnote">Installed from the bundled catalogue · no network access</p>' +
      '</div>';
    }
    return '';
  }

  function agentFor(active) {
    if (!active) {
      return {
        scope: 'Repository chat', repo: true, skill: null,
        title: 'Start with the system or the selected object',
        copy: 'OpenCode can read and answer about this repository through ACP. Plan is read-only; switch to Build for edits, shell and web inside this repository.',
        suggestions: ['Summarize what this repository does', 'What changed in the working tree?'],
        chips: [], input: 'Ask about this repository…  / for commands',
        mode: 'Plan ▾', modeClass: '', foot: 'OpenCode ACP · plan · read-only · subagents inherit read-only',
      };
    }
    if (active === 'flow') {
      const art = ARTIFACTS.find((item) => item.id === state.selectedArtifact) || ARTIFACTS[0];
      return {
        scope: 'Flow canvas chat', repo: false,
        skill: { mark: 'S', title: 'Flow canvas skill', sub: 'injected in this plugin chat · v0.2.7' },
        title: 'Work on Flow canvas with the Agent',
        copy: 'Scoped to Flow canvas. Selected artifacts arrive as context and the plugin skill guides the work. Plan is read-only. Build edits only inside the plugin workspace (.lantern/flow-canvas/) and can use web; shell stays off so repository files stay untouched.',
        suggestions: [],
        chips: ['◆ Flow canvas skill', '⌖ Context · ' + art.title + ' · ' + art.stage],
        input: 'Ask about Flow canvas…  / for commands',
        mode: 'Build ▾', modeClass: 'build',
        foot: 'OpenCode ACP · build · edits in the plugin workspace + web · shell off',
      };
    }
    if (active === 'spec') {
      return {
        scope: 'Spec visualizer chat', repo: false, skill: null,
        title: 'Work on Spec visualizer with the Agent',
        copy: 'This chat is scoped to Spec visualizer. Bundled plugin, native blocks, read-only.',
        suggestions: ['Summarize the latest specs', 'Which decisions are superseded?'],
        chips: [], input: 'Ask about Spec visualizer…  / for commands',
        mode: 'Plan ▾', modeClass: '', foot: 'OpenCode ACP · plan · read-only · subagents inherit read-only',
      };
    }
    const suggestions = {
      system: ['Summarize what this repository does', 'Attach Journey API and explain it'],
      files: ['Explain moments.py', 'Attach moments.py and explain it'],
      git: ['Explain what changed in the working tree', 'Attach build_style_preview and explain it'],
      coverage: ['What should I read next?', 'Attach Chapter 04 and explain it'],
    };
    return {
      scope: 'Repository chat', repo: true, skill: null,
      title: 'Start with the system or the selected object',
      copy: 'OpenCode can read and answer about this repository through ACP. Plan is read-only; switch to Build for edits, shell and web inside this repository.',
      suggestions: suggestions[active] || suggestions.system,
      chips: [], input: 'Ask about this repository…  / for commands',
      mode: 'Plan ▾', modeClass: '', foot: 'OpenCode ACP · plan · read-only · subagents inherit read-only',
    };
  }

  const railEl = document.getElementById('wb-rail');
  const shelfEl = document.getElementById('wb-shelf');
  const stageEl = document.getElementById('wb-stage');
  const crumbEl = document.getElementById('wb-crumb');

  function enabledPlugins() {
    return ORDER.filter((id) => state.plugins[id].installed && state.plugins[id].enabled);
  }

  function render() {
    wb.dataset.theme = state.theme;
    wb.dataset.active = state.active || 'none';
    const active = state.active;
    const side = SIDEBAR[active || 'none'];
    crumbEl.textContent = side.crumb;

    // top theme toggle
    wb.querySelectorAll('[data-wb-theme]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.wbTheme === state.theme));
      button.classList.toggle('on', button.dataset.wbTheme === state.theme);
    });

    // rail
    let rail = '';
    for (const id of enabledPlugins()) {
      const plugin = PLUGINS[id];
      const on = active === id;
      rail += '<button type="button" class="wb-rail-btn' + (on ? ' active' : '') + '" data-rail-plugin="' + id + '" title="' + plugin.name + '" aria-label="Open ' + plugin.name + '"' + (on ? ' aria-current="true"' : '') + '>' + ICONS[plugin.icon] + '</button>';
    }
    rail += '<span class="wb-rail-spacer"></span>';
    rail += '<button type="button" class="wb-rail-btn rail-plugins' + (!active ? ' active' : '') + '" data-rail-plugin="marketplace" title="Plugins & Marketplace" aria-label="Open Plugins and Marketplace preview"' + (!active ? ' aria-current="true"' : '') + '>' + MARKET_ICON + '</button>';
    railEl.innerHTML = rail;

    // shelf
    let shelf = '';
    for (const id of ORDER) {
      const plugin = PLUGINS[id];
      const st = state.plugins[id];
      if (!st.installed) {
        shelf += '<button type="button" class="shelf-pill install" data-shelf-plugin="' + id + '" aria-label="Install ' + plugin.name + ' in the preview">' +
          '<span class="s-ico">' + ICONS.plus + '</span>' + plugin.name +
          '<span class="s-kind">' + plugin.kind + ' · native blocks</span></button>';
        continue;
      }
      const cls = st.enabled ? 'on' : 'off';
      const kindLabel = plugin.kind + (st.enabled ? '' : ' · off');
      shelf += '<button type="button" class="shelf-pill ' + cls + '" data-shelf-plugin="' + id + '" aria-pressed="' + st.enabled + '" aria-label="' + (st.enabled ? 'Disable ' : 'Enable ') + plugin.name + ' in the preview">' +
        '<span class="s-ico">' + ICONS[plugin.icon] + '</span>' + plugin.name +
        '<span class="s-kind">' + kindLabel + '</span></button>';
    }
    shelfEl.innerHTML = shelf;

    // sidebar
    document.getElementById('wb-side-kicker').textContent = side.kicker;
    document.getElementById('wb-side-title').textContent = side.title;
    document.getElementById('wb-side-copy').textContent = side.copy;
    document.getElementById('wb-side-list').innerHTML = side.list.map((item) => '<li>' + item + '</li>').join('');
    document.getElementById('wb-side-foot').textContent = side.foot;

    // stage
    stageEl.innerHTML = renderStage(active);

    // agent
    const agent = agentFor(active);
    const scope = document.getElementById('wb-scope');
    scope.textContent = agent.scope;
    scope.className = 'wb-scope-chip' + (agent.repo ? ' repo' : '');
    const skillEl = document.getElementById('wb-skill');
    if (agent.skill) {
      skillEl.hidden = false;
      skillEl.innerHTML = '<span class="wb-skill-mark">' + agent.skill.mark + '</span><span><strong>' + agent.skill.title + '</strong> · <span class="mono">' + agent.skill.sub + '</span></span>';
    } else {
      skillEl.hidden = true;
      skillEl.innerHTML = '';
    }
    const bodyEl = document.getElementById('wb-agent-body');
    bodyEl.className = 'wb-agent-body' + (agent.skill ? ' compact' : '');
    bodyEl.innerHTML = (agent.skill ? '' : '<span class="wb-empty-ico">' + EMPTY_STATE_ICON + '</span>') +
      '<strong>' + agent.title + '</strong><p>' + agent.copy + '</p>' +
      (agent.suggestions.length ? '<div class="wb-suggest">' + agent.suggestions.map((item) => '<span>' + item + '</span>').join('') + '</div>' : '');
    document.getElementById('wb-chips').innerHTML = agent.chips.map((chip, index) => '<span class="wb-chip' + (index === 1 ? ' ctx' : '') + '">' + chip + '</span>').join('');
    document.getElementById('wb-input').textContent = agent.input;
    const modeEl = document.getElementById('wb-mode');
    modeEl.innerHTML = agent.mode;
    modeEl.className = 'wb-mode' + (agent.modeClass ? ' ' + agent.modeClass : '');
    document.getElementById('wb-tool-label').textContent = 'OpenCode Go / Default';
    document.getElementById('wb-agent-foot').textContent = agent.foot;
  }

  function focusAfter(selector) {
    if (!selector) return;
    const target = wb.querySelector(selector);
    if (target) target.focus({ preventScroll: true });
  }

  wb.addEventListener('click', (event) => {
    const themeBtn = event.target.closest('[data-wb-theme]');
    if (themeBtn) {
      state.theme = themeBtn.dataset.wbTheme;
      render();
      focusAfter('[data-wb-theme="' + state.theme + '"]');
      return;
    }
    const railBtn = event.target.closest('[data-rail-plugin]');
    if (railBtn) {
      const id = railBtn.dataset.railPlugin;
      state.active = id === 'marketplace' ? null : id;
      render();
      focusAfter('[data-rail-plugin="' + id + '"]');
      return;
    }
    const shelfBtn = event.target.closest('[data-shelf-plugin]');
    if (shelfBtn) {
      const id = shelfBtn.dataset.shelfPlugin;
      const st = state.plugins[id];
      if (!st.installed) {
        st.installed = true;
        st.enabled = true;
        state.active = id;
      } else if (st.enabled) {
        st.enabled = false;
        if (state.active === id) {
          const next = enabledPlugins()[0];
          state.active = next || null;
        }
      } else {
        st.enabled = true;
        if (!state.active) state.active = id;
      }
      render();
      focusAfter('[data-shelf-plugin="' + id + '"]');
      return;
    }
    const modeBtn = event.target.closest('[data-fc-mode]');
    if (modeBtn) {
      state.flowMode = modeBtn.dataset.fcMode;
      render();
      focusAfter('[data-fc-mode="' + state.flowMode + '"]');
      return;
    }
    const artBtn = event.target.closest('[data-artifact]');
    if (artBtn) {
      state.selectedArtifact = artBtn.dataset.artifact;
      render();
      focusAfter('[data-artifact="' + state.selectedArtifact + '"]');
      return;
    }
    const enableBtn = event.target.closest('[data-enable-system]');
    if (enableBtn) {
      state.plugins.system.installed = true;
      state.plugins.system.enabled = true;
      state.active = 'system';
      render();
      focusAfter('[data-rail-plugin="system"]');
    }
  });

  render();
})();
