(function () {
  let built = false;
  const start = () => { if (built) return; built = true; try { build(); } catch (e) { console.error('film build error', e); } };
  if (document.fonts && document.fonts.ready) { document.fonts.ready.then(start, start); } else { start(); }

  function build() {
    const film = document.getElementById('film');
    const q = (s) => document.querySelector(s);
    const qa = (s) => Array.from(document.querySelectorAll(s));
    const WB = { x: 380, y: 316.5 };
    const wbP = (lx, ly) => ({ x: WB.x + lx, y: WB.y + ly });

    /* ---------------- cameras ---------------- */
    const cam = (s, wx, wy, sx, sy) => ({ scale: s, x: sx - wx * s, y: sy - wy * s });
    const CAMS = {
      introA: cam(1.17, 960, 540, 960, 560),
      introB: cam(1.23, 960, 540, 960, 566),
      wide: cam(1.36, 960, 540, 960, 656.64),
      mid: cam(1.58, 960, 540, 960, 639.92),
      cov: cam(2.25, 940, 545, 960, 560),
      board: cam(2.15, 940, 533, 960, 556),
      agent: cam(2.3, 1183.5, 512, 960, 540),
      handoff: cam(1.6, 960, 540, 960, 540),
    };
    const scr = (c, p) => ({ x: c.x + p.x * c.scale, y: c.y + p.y * c.scale });

    /* ---------------- measure untransformed layout ---------------- */
    gsap.set('#f-world', { x: 0, y: 0, scale: 1 });
    const filmR = film.getBoundingClientRect();
    const rectOf = (el) => {
      const r = (typeof el === 'string' ? q(el) : el).getBoundingClientRect();
      return { x: r.left - filmR.left, y: r.top - filmR.top, w: r.width, h: r.height };
    };
    const centerOf = (el) => { const r = rectOf(el); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };

    // shelf pill slots: width = widest state
    let flowW = 0; const onW = {}, offW = {}, instW = {};
    qa('.pill-slot').forEach((slot) => {
      const id = slot.dataset.slot;
      const on = slot.querySelector('[data-state="on"]'), off = slot.querySelector('[data-state="off"]'), inst = slot.querySelector('[data-state="install"]');
      if (on) onW[id] = Math.ceil(on.offsetWidth);
      if (off) offW[id] = Math.ceil(off.offsetWidth);
      if (inst) instW[id] = Math.ceil(inst.offsetWidth);
      if (id === 'flow') { flowW = onW[id]; offW[id] = 0; } else if (id === 'spec') { slot.style.width = instW[id] + 'px'; } else { slot.style.width = onW[id] + 'px'; }
    });
    const pillY = centerOf(q('.pill-slot[data-slot="git"] [data-state="on"]')).y;
    const pillPos = {};
    ['system', 'files', 'git', 'coverage'].forEach((id) => {
      const c = centerOf(q('.pill-slot[data-slot="' + id + '"] [data-state="on"]')); pillPos[id] = c;
    });
    const specSlotR = rectOf(q('.pill-slot[data-slot="spec"]'));
    pillPos.flow = { x: specSlotR.x - 6 - flowW / 2, y: pillY };
    const enableBtn = centerOf('#f-enable-btn');
    const themeBtn = { light: centerOf('[data-film-theme="light"]'), dark: centerOf('[data-film-theme="dark"]') };
    const toggleR = rectOf('#f-theme-toggle');
    const darkR = rectOf('[data-film-theme="dark"]');
    const lightR = rectOf('[data-film-theme="light"]');
    const thumb = { design: null, dark: { x: darkR.x - toggleR.x, w: darkR.w }, light: { x: lightR.x - toggleR.x, w: lightR.w } };

    // flow stage geometry
    const boardR = rectOf('#f-board');
    const wrap0 = rectOf('.fc-item[data-a="story-desk"] .fc-cardwrap');
    const wrap2 = rectOf('.fc-item[data-a="storyboard"] .fc-cardwrap');
    const ring = { x: wrap0.x - boardR.x - 1, y: wrap0.y - boardR.y - 1, w: wrap0.w + 2, h: wrap0.h + 2, slide: wrap2.x - wrap0.x };
    const storyCard = centerOf('.fc-item[data-a="storyboard"] .fc-cardwrap');
    const segD = rectOf('#f-seg [data-fc="design"]');
    const segW = rectOf('#f-seg [data-fc="wireframe"]');
    const segR = rectOf('#f-seg');
    const segBtn = { design: { x: segD.x + segD.w / 2, y: segD.y + segD.h / 2 }, wire: { x: segW.x + segW.w / 2, y: segW.y + segW.h / 2 } };
    const segThumb = { design: { w: segD.w, x: segD.x - segR.x - 2 }, wire: { w: segW.w, x: segW.x - segR.x - 2 } };

    // agent geometry (natural layout even while clipped)
    const skillEl = q('#f-skill'), skillWrap = q('#f-skill-wrap');
    const chipsWrap = q('#f-chips-wrap'), chipSkill = q('#f-chip-skill'), chipCtx = q('.f-ctx');
    const skillH = Math.ceil(skillEl.offsetHeight) + 8;
    const chipsR = rectOf(chipsWrap);
    const chipBottom = Math.max(rectOf(chipSkill).y + rectOf(chipSkill).h, rectOf(chipCtx).y + rectOf(chipCtx).h);
    const chipsH = Math.ceil(chipBottom - chipsR.y) + 5;
    // reserve final flow-state heights so the dock below sits where it will in the AGENT shot
    skillWrap.style.height = skillH + 'px';
    chipsWrap.style.height = chipsH + 'px';
    const agentScopeR = rectOf('#f-scope-flow'), agentSkillR = rectOf('#f-skill'), agentCtxR = rectOf(chipCtx);
    skillWrap.style.height = ''; chipsWrap.style.height = '';
    const selRing = q('#f-sel-ring');
    const segThumbEl = q('#f-seg-thumb');

    /* ---------------- annotation layer (AGENT framing) ---------------- */
    const svgNS = 'http://www.w3.org/2000/svg';
    const annoSvg = q('#f-anno-svg');
    const annoTargets = [
      { key: 1, r: agentScopeR, pad: 7, label: q('.f-anno[data-a="1"]') },
      { key: 2, r: agentSkillR, pad: 7, label: q('.f-anno[data-a="2"]') },
      { key: 3, r: agentCtxR, pad: 7, label: q('.f-anno[data-a="3"]') },
    ];
    annoTargets.forEach((a) => {
      const p0 = scr(CAMS.agent, { x: a.r.x, y: a.r.y });
      const x = p0.x - a.pad, y = p0.y - a.pad, w = a.r.w * CAMS.agent.scale + a.pad * 2, h = a.r.h * CAMS.agent.scale + a.pad * 2;
      const cy = y + h / 2, labelEnd = x - 84;
      const g = document.createElementNS(svgNS, 'g');
      g.setAttribute('id', 'f-anno-g' + a.key);
      const box = document.createElementNS(svgNS, 'rect');
      box.setAttribute('x', x); box.setAttribute('y', y); box.setAttribute('width', w); box.setAttribute('height', h);
      box.setAttribute('rx', 8); box.setAttribute('fill', 'rgba(76,157,240,0.10)'); box.setAttribute('stroke', '#6faaf9'); box.setAttribute('stroke-width', '2');
      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', labelEnd + 16); line.setAttribute('y1', cy); line.setAttribute('x2', x - 10); line.setAttribute('y2', cy);
      line.setAttribute('stroke', 'rgba(111,170,249,0.75)'); line.setAttribute('stroke-width', '1.5');
      const dot = document.createElementNS(svgNS, 'circle');
      dot.setAttribute('cx', x - 8); dot.setAttribute('cy', cy); dot.setAttribute('r', '3.2'); dot.setAttribute('fill', '#6faaf9');
      g.appendChild(line); g.appendChild(box); g.appendChild(dot);
      annoSvg.appendChild(g);
      a.g = g; a.line = line; a.box = box; a.dot = dot;
      a.label.style.left = '0px'; a.label.style.top = (cy - 13) + 'px'; a.label.style.width = labelEnd + 'px';
      a.cy = cy;
    });

    /* ---------------- initial states ---------------- */
    gsap.set('#f-world', { x: CAMS.introA.x, y: CAMS.introA.y, scale: CAMS.introA.scale });
    const markStart = { x: (960 - CAMS.introA.x) / CAMS.introA.scale - 403, y: (516 - CAMS.introA.y) / CAMS.introA.scale - 337.5 };
    gsap.set('#f-intro-mark', { scale: 128 / 18, opacity: 1, x: markStart.x, y: markStart.y });
    gsap.set('.f-intro-ring', { opacity: 0, scale: 0.4, rotate: 45 });
    gsap.set('#f-logo-real', { opacity: 0 });
    gsap.set('#f-wb', { opacity: 0 });

    gsap.set('.wb-top', { clipPath: 'inset(0% 100% 0% 0%)' });
    gsap.set('.wb-side', { clipPath: 'inset(0% 100% 0% 0%)' });
    gsap.set('.wb-agent', { clipPath: 'inset(0% 0% 0% 100%)' });
    gsap.set('.wb-shelf', { clipPath: 'inset(100% 0% 0% 0%)' });

    const railOrder0 = ['system', 'files', 'git', 'coverage'];
    gsap.set('.rail-item .wb-rail-btn', { opacity: 0, scale: 0.5 });
    gsap.set('.rail-item[data-rail="flow"]', { height: 0, paddingBottom: 0 });
    gsap.set('.rail-item[data-rail="flow"] .wb-rail-btn', { opacity: 0, scale: 0.5 });
    // rail colors
    qa('.wb-rail-btn').forEach((b) => {
      const id = b.dataset.railBtn;
      gsap.set(b, { color: id === 'system' ? '#6faaf9' : '#77767f' });
    });
    const railR = rectOf('#f-rail');
    const indY = (present, id) => 9 + present.indexOf(id) * 36;
    const marketIndY = centerOf('.rail-item-market .wb-rail-btn').y - railR.y - 16;
    gsap.set('#f-rail-ind', { y: indY(railOrder0, 'system') });

    // sidebar layers
    qa('.side-state').forEach((el) => gsap.set(el, { opacity: el.dataset.side === 'system' ? 1 : 0, y: el.dataset.side === 'system' ? 0 : 8 }));
    // sidebar system intro children
    gsap.set('.side-state[data-side="system"] .wb-side-kicker, .side-state[data-side="system"] .wb-side-title, .side-state[data-side="system"] .wb-side-copy', { opacity: 0, y: 8 });
    gsap.set('.side-state[data-side="system"] li', { opacity: 0, x: -8 });
    gsap.set('.side-state[data-side="system"] .wb-side-foot', { opacity: 0 });

    // stage layers
    qa('.stage-layer').forEach((el) => gsap.set(el, { opacity: el.dataset.stage === 'system' ? 1 : 0 }));
    gsap.set('.stage-layer[data-stage="system"] .mini-eyebrow, .stage-layer[data-stage="system"] .mini-sub, .stage-layer[data-stage="system"] .mini-footnote', { opacity: 0, y: 6 });
    gsap.set('.stage-layer[data-stage="system"] h4', { opacity: 0, y: 10 });
    gsap.set('.stage-layer[data-stage="system"] .mini-col-label', { opacity: 0, y: 4 });
    gsap.set('.stage-layer[data-stage="system"] .mini-card', { opacity: 0, y: 12, scale: 0.985 });
    gsap.set('.stage-layer[data-stage="system"] .mini-card.sel', { borderColor: 'rgba(255,255,255,0.08)', backgroundColor: 'rgba(76,157,240,0)' });

    // files content
    gsap.set('.stage-layer[data-stage="files"] .mini-eyebrow, .stage-layer[data-stage="files"] h4, .stage-layer[data-stage="files"] .mini-footnote', { opacity: 0, y: 6 });
    gsap.set('.stage-layer[data-stage="files"] .mini-code', { opacity: 0, y: 8 });
    gsap.set('.stage-layer[data-stage="files"] .mini-ln', { opacity: 0, x: -10 });
    // git content
    gsap.set('.stage-layer[data-stage="git"] .mini-eyebrow, .stage-layer[data-stage="git"] h4, .stage-layer[data-stage="git"] .mini-sub, .stage-layer[data-stage="git"] .mini-footnote', { opacity: 0, y: 6 });
    gsap.set('.stage-layer[data-stage="git"] .mini-change', { opacity: 0, y: 14, scale: 0.985 });
    gsap.set('.stage-layer[data-stage="git"] .mini-diff', { opacity: 0, y: 10 });
    gsap.set('.stage-layer[data-stage="git"] .mini-diff .add', { opacity: 0, x: -12 });
    // coverage content
    gsap.set('.stage-layer[data-stage="coverage"] .mini-eyebrow, .stage-layer[data-stage="coverage"] h4, .stage-layer[data-stage="coverage"] .mini-sub, .stage-layer[data-stage="coverage"] .mini-footnote', { opacity: 0, y: 6 });
    gsap.set('.stage-layer[data-stage="coverage"] .mini-row', { opacity: 0, y: 14 });
    gsap.set('.stage-layer[data-stage="coverage"] .mini-pill', { opacity: 0, scale: 0.7 });
    // none content
    gsap.set('.stage-layer[data-stage="none"] .mini-empty-ico', { opacity: 0, scale: 0.6 });
    gsap.set('.stage-layer[data-stage="none"] h4', { opacity: 0, y: 10 });
    gsap.set('.stage-layer[data-stage="none"] p', { opacity: 0, y: 10 });
    gsap.set('#f-enable-btn', { opacity: 0, scale: 0.9 });

    // flow stage
    gsap.set('#f-flow-toolbar > *', { opacity: 0, y: -6 });
    qa('.fc-item').forEach((item, i) => {
      gsap.set(item, { opacity: 0, y: 26 });
      gsap.set(item.querySelectorAll('.lbl'), { opacity: 0 });
      const des = item.querySelector('.fc-design'), wir = item.querySelector('.fc-wire');
      if (i < 2) {
        gsap.set(des, { opacity: 1 });
        gsap.set(wir, { opacity: 0, scale: 1 });
        gsap.set(item.querySelector('.lbl-design'), { opacity: 1 });
      } else {
        gsap.set(wir, { opacity: 1 });
        gsap.set(item.querySelector('.lbl-wire'), { opacity: 1 });
      }
    });
    gsap.set('#f-sel-ring', { left: ring.x, top: ring.y, width: ring.w, height: ring.h, x: 0, opacity: 0 });
    gsap.set('#f-seg-thumb', { x: segThumb.design.x, width: segThumb.design.w });
    gsap.set('#f-seg [data-fc="design"]', { color: '#6faaf9' });
    gsap.set('#f-seg [data-fc="wireframe"]', { color: '#77767f' });

    // shelf pills
    qa('.pill-slot').forEach((slot) => {
      const id = slot.dataset.slot;
      Array.from(slot.children).forEach((p) => {
        const st = p.dataset.state;
        const show = id === 'flow' ? false : st !== 'off';
        gsap.set(p, { opacity: show ? 1 : 0, scale: show ? 1 : 0.94 });
      });
    });
    q('.pill-slot[data-slot="spec"] [data-state="install"]').style.opacity = '0';
    // theme toggle
    gsap.set('#f-theme-thumb', { x: thumb.dark.x, width: thumb.dark.w });
    gsap.set('[data-film-theme="dark"]', { color: '#eae9ed' });
    gsap.set('[data-film-theme="light"]', { color: '#77767f' });

    // agent layers
    gsap.set('#f-scope-repo', { opacity: 1, y: 0 });
    gsap.set('#f-scope-flow', { opacity: 0, y: 6 });
    gsap.set('#f-skill-wrap', { height: 0 });
    gsap.set('#f-skill', { opacity: 0 });
    gsap.set('#f-agent-repo', { opacity: 1, y: 0 });
    gsap.set('#f-agent-flow', { opacity: 0, y: 8 });
    gsap.set('.f-sugg i', { opacity: 0 });
    gsap.set('.sugg-system', { opacity: 1 });
    gsap.set('#f-chips-wrap', { height: 0 });
    gsap.set('.wb-agent-chips .wb-chip', { opacity: 0, y: 5 });
    gsap.set('.f-ctx .ctx-a', { opacity: 1, y: 0 });
    gsap.set('.f-ctx .ctx-b', { opacity: 0, y: 6 });
    gsap.set('.in-repo', { opacity: 1 });
    gsap.set('.in-flow', { opacity: 0 });
    gsap.set('.m-plan', { opacity: 1 });
    gsap.set('.m-build', { opacity: 0 });
    gsap.set('.foot-repo', { opacity: 1 });
    gsap.set('.foot-flow', { opacity: 0 });
    gsap.set('#f-skill-wrap', { height: 0 });
    // agent dock entrance
    gsap.set('.wb-agent-head, .wb-agent-scope, #f-agent-repo > *, .wb-agent-composer, .wb-agent-foot', { opacity: 0, y: 8 });

    // crumbs
    qa('.crumb').forEach((c) => gsap.set(c, { opacity: c.dataset.crumb === 'system' ? 1 : 0, y: c.dataset.crumb === 'system' ? 0 : 6 }));

    // titles, captions
    qa('.f-title .wi').forEach((el) => gsap.set(el, { opacity: 0, filter: 'blur(10px)' }));
    qa('.f-kicker').forEach((el) => gsap.set(el, { opacity: 0, x: -10 }));
    qa('.f-cap').forEach((el) => gsap.set(el, { opacity: 0, y: 8 }));

    // annotations
    annoTargets.forEach((a) => {
      gsap.set(a.g, { opacity: 1 });
      gsap.set(a.box, { opacity: 0 });
      gsap.set(a.dot, { opacity: 0 });
      gsap.set(a.label, { opacity: 0, x: 12 });
    });
    gsap.set('#f-scrim', { opacity: 0 });
    gsap.set('#f-folder', { opacity: 0 });
    gsap.set('#f-cursor', { opacity: 0, x: 0, y: 0, scale: 1, transformOrigin: '5px 4px' });

    /* ---------------- theme values ---------------- */
    const DARK = {
      '--wb-bg': '#101012', '--wb-panel': '#151517', '--wb-surface': '#1c1c1f', '--wb-surface-2': '#242428',
      '--wb-line': 'rgba(255,255,255,0.08)', '--wb-line-strong': 'rgba(255,255,255,0.15)',
      '--wb-text': '#eae9ed', '--wb-text-2': '#a9a8b1', '--wb-text-3': '#77767f',
      '--wb-blue': '#6faaf9', '--wb-blue-fill': '#2f80e8', '--wb-blue-soft': 'rgba(76,157,240,0.14)',
      '--wb-green': '#7fc99a', '--wb-amber': '#e0a36b', '--wb-rail': '#141416', '--wb-top': '#17171a', '--wb-dot': 'rgba(255,255,255,0.085)',
    };
    const LIGHT = {
      '--wb-bg': '#e9e9e6', '--wb-panel': '#ffffff', '--wb-surface': '#f3f3f1', '--wb-surface-2': '#e9e9e6',
      '--wb-line': 'rgba(18,20,28,0.1)', '--wb-line-strong': 'rgba(18,20,28,0.18)',
      '--wb-text': '#1d1e22', '--wb-text-2': '#565760', '--wb-text-3': '#7c7d86',
      '--wb-blue': '#2378d6', '--wb-blue-fill': '#2383e2', '--wb-blue-soft': 'rgba(35,131,226,0.1)',
      '--wb-green': '#2c8a57', '--wb-amber': '#b86e26', '--wb-rail': '#f5f5f3', '--wb-top': '#ffffff', '--wb-dot': 'rgba(18,20,28,0.12)',
    };

    const tl = gsap.timeline({ paused: true });
    const OUT = 'expo.out', SOFT = 'power3.out', INOUT = 'power3.inOut', QUAD = 'power2.inOut';

    /* ---------------- helpers ---------------- */
    function camTween(t, dur, from, to, ease) {
      tl.fromTo('#f-world', { x: from.x, y: from.y, scale: from.scale }, { x: to.x, y: to.y, scale: to.scale, duration: dur, ease: ease || INOUT, immediateRender: false }, t);
    }
    function wordsIn(t, n, t0, stagger, dur) {
      tl.fromTo('.f-title[data-t="' + n + '"] .wi', { opacity: 0, filter: 'blur(10px)' }, { opacity: 1, filter: 'blur(0px)', duration: dur || 0.2, ease: 'power2.out', stagger: stagger || 0.07, immediateRender: false }, t0);
    }
    function wordsOut(t, n, t0, stagger, dur) {
      tl.to('.f-title[data-t="' + n + '"] .wi', { opacity: 0, filter: 'blur(9px)', duration: dur || 0.17, ease: 'power2.in', stagger: stagger || 0.045, immediateRender: false }, t0);
    }
    function kickerIn(t, n, t0) {
      tl.fromTo('.f-title[data-t="' + n + '"] .f-kicker', { opacity: 0, x: -10 }, { opacity: 1, x: 0, duration: 0.26, ease: SOFT, immediateRender: false }, t0);
    }
    function kickerOut(t, n, t0) {
      tl.to('.f-title[data-t="' + n + '"] .f-kicker', { opacity: 0, duration: 0.16, ease: 'power2.in', immediateRender: false }, t0);
    }
    function capIn(t, n, t0) {
      tl.fromTo('.f-cap[data-cap="' + n + '"]', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.28, ease: SOFT, immediateRender: false }, t0);
    }
    function capOut(t, n, t0) {
      tl.to('.f-cap[data-cap="' + n + '"]', { opacity: 0, y: 5, duration: 0.18, ease: 'power2.in', immediateRender: false }, t0);
    }
    function swapSide(t, from, to) {
      tl.to('.side-state[data-side="' + from + '"]', { opacity: 0, y: -5, duration: 0.11, ease: 'power2.in', immediateRender: false }, t);
      tl.fromTo('.side-state[data-side="' + to + '"]', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.26, ease: SOFT, immediateRender: false }, t + 0.1);
    }
    function swapCrumb(t, from, to) {
      tl.to('.crumb[data-crumb="' + from + '"]', { opacity: 0, y: -5, duration: 0.1, ease: 'power2.in', immediateRender: false }, t);
      tl.fromTo('.crumb[data-crumb="' + to + '"]', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.22, ease: SOFT, immediateRender: false }, t + 0.09);
    }
    function swapLayer(t, fromSel, toSel, dy) {
      tl.to(fromSel, { opacity: 0, y: dy || -6, duration: 0.11, ease: 'power2.in', immediateRender: false }, t);
      tl.fromTo(toSel, { opacity: 0, y: (dy || -6) * -1 }, { opacity: 1, y: 0, duration: 0.24, ease: SOFT, immediateRender: false }, t + 0.1);
    }
    function railInd(t, y, dur) {
      tl.to('#f-rail-ind', { y: y, duration: dur || 0.28, ease: INOUT, immediateRender: false }, t);
    }
    function railColor(t, activeId) {
      qa('.wb-rail-btn').forEach((b) => {
        const id = b.dataset.railBtn;
        tl.to(b, { color: id === activeId ? '#6faaf9' : '#77767f', duration: 0.2, ease: 'power1.out', immediateRender: false }, t);
      });
    }
    function railItemOut(t, id) {
      const item = '.rail-item[data-rail="' + id + '"]';
      tl.to(item + ' .wb-rail-btn', { opacity: 0, scale: 0.6, x: -10, duration: 0.16, ease: 'power2.in', immediateRender: false }, t);
      tl.to(item, { height: 0, paddingBottom: 0, duration: 0.28, ease: INOUT, immediateRender: false }, t + 0.02);
    }
    function railItemIn(t, id, dur) {
      const item = '.rail-item[data-rail="' + id + '"]';
      tl.fromTo(item, { height: 0, paddingBottom: 0 }, { height: 36, paddingBottom: 4, duration: dur || 0.3, ease: 'back.out(1.3)', immediateRender: false }, t);
      tl.fromTo(item + ' .wb-rail-btn', { opacity: 0, scale: 0.55, x: -6 }, { opacity: 1, scale: 1, x: 0, duration: dur || 0.3, ease: 'back.out(1.6)', immediateRender: false }, t + 0.02);
    }
    function pillToggle(t, id, toOn) {
      const slot = '.pill-slot[data-slot="' + id + '"]';
      const on = slot + ' [data-state="on"]';
      const off = slot + ' [data-state="off"]';
      const a = toOn ? off : on, b = toOn ? on : off;
      tl.to(a, { opacity: 0, scale: 0.95, duration: 0.11, ease: 'power2.in', immediateRender: false }, t);
      tl.fromTo(b, { opacity: 0, scale: 0.93 }, { opacity: 1, scale: 1, duration: 0.2, ease: 'back.out(2)', immediateRender: false }, t + 0.05);
      tl.to(slot, { width: toOn ? onW[id] : offW[id], duration: 0.24, ease: INOUT, immediateRender: false }, t);
    }
    function pillIn(t, id, w) {
      const slot = '.pill-slot[data-slot="' + id + '"]';
      tl.fromTo(slot, { width: 0, opacity: 1 }, { width: w, duration: 0.28, ease: 'back.out(1.4)', immediateRender: false }, t);
      tl.fromTo(slot + ' [data-state="on"]', { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(1.8)', immediateRender: false }, t + 0.06);
    }
    // cursor
    const cur = { x: 0, y: 0 };
    function cursorTo(t, dur, w, ease) {
      const p = scr(CAMS[w.cam] || w.cam, w.pt);
      tl.fromTo('#f-cursor', { x: cur.x, y: cur.y }, { x: p.x, y: p.y, duration: dur, ease: ease || INOUT, immediateRender: false }, t);
      cur.x = p.x; cur.y = p.y;
    }
    function cursorSet(w, t) { const p = w.cam !== undefined ? scr(CAMS[w.cam] || w.cam, w.pt) : w; cur.x = p.x; cur.y = p.y; tl.set('#f-cursor', { x: p.x, y: p.y }, t === undefined ? 0 : t); }
    function cursorShow(t) { tl.fromTo('#f-cursor', { opacity: 0 }, { opacity: 1, duration: 0.16, ease: 'power1.out', immediateRender: false }, t); }
    function cursorHide(t, dur) { tl.to('#f-cursor', { opacity: 0, duration: dur || 0.18, ease: 'power1.in', immediateRender: false }, t); }
    function clickFX(t) {
      tl.to('#f-cursor', { scale: 0.82, duration: 0.055, ease: 'power2.in', immediateRender: false }, t);
      tl.to('#f-cursor', { scale: 1, duration: 0.17, ease: 'back.out(2.4)', immediateRender: false }, t + 0.055);
    }
    const pt = (camName, logical) => ({ cam: camName, pt: wbP(logical.x, logical.y) });
    const railPt = (camName, present, id) => pt(camName, { x: 24, y: 66 + present.indexOf(id) * 36 });

    function flipCard(t, itemSel, toWire) {
      const out = toWire ? '.fc-design' : '.fc-wire';
      const inn = toWire ? '.fc-wire' : '.fc-design';
      tl.to(itemSel + ' ' + out, { scaleY: 0.04, duration: 0.1, ease: 'power2.in', transformOrigin: '50% 50%', immediateRender: false }, t);
      tl.to(itemSel + ' ' + out, { opacity: 0, duration: 0.02, ease: 'none', immediateRender: false }, t + 0.09);
      tl.fromTo(itemSel + ' ' + inn, { opacity: 0, scaleY: 0.04 }, { opacity: 1, scaleY: 1, duration: 0.2, ease: 'back.out(1.5)', transformOrigin: '50% 50%', immediateRender: false }, t + 0.09);
    }
    // flow-agent helpers
    function agentToFlow(t) {
      swapLayer(t, '#f-scope-repo', '#f-scope-flow', -6);
      tl.fromTo('#f-skill-wrap', { height: 0 }, { height: skillH, duration: 0.34, ease: SOFT, immediateRender: false }, t + 0.04);
      tl.fromTo('#f-skill', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.26, ease: SOFT, immediateRender: false }, t + 0.14);
      swapLayer(t + 0.08, '#f-agent-repo', '#f-agent-flow', -6);
      tl.fromTo('#f-chips-wrap', { height: 0 }, { height: chipsH, duration: 0.3, ease: SOFT, immediateRender: false }, t + 0.18);
      tl.fromTo('.wb-agent-chips .wb-chip', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.24, ease: 'back.out(1.6)', stagger: 0.06, immediateRender: false }, t + 0.26);
      tl.to('.in-repo', { opacity: 0, duration: 0.14, immediateRender: false }, t + 0.06);
      tl.to('.in-flow', { opacity: 1, duration: 0.2, immediateRender: false }, t + 0.14);
      tl.to('.m-plan', { opacity: 0, duration: 0.12, immediateRender: false }, t + 0.06);
      tl.to('.m-build', { opacity: 1, duration: 0.2, immediateRender: false }, t + 0.14);
      tl.to('.foot-repo', { opacity: 0, duration: 0.14, immediateRender: false }, t + 0.06);
      tl.to('.foot-flow', { opacity: 1, duration: 0.2, immediateRender: false }, t + 0.14);
    }
    function agentToRepo(t) {
      swapLayer(t, '#f-scope-flow', '#f-scope-repo', 6);
      tl.to('#f-skill', { opacity: 0, y: -4, duration: 0.16, ease: 'power2.in', immediateRender: false }, t);
      tl.to('#f-skill-wrap', { height: 0, duration: 0.3, ease: INOUT, immediateRender: false }, t + 0.08);
      swapLayer(t + 0.04, '#f-agent-flow', '#f-agent-repo', 6);
      tl.to('.wb-agent-chips .wb-chip', { opacity: 0, y: -5, duration: 0.14, ease: 'power2.in', stagger: 0.03, immediateRender: false }, t);
      tl.to('#f-chips-wrap', { height: 0, duration: 0.26, ease: INOUT, immediateRender: false }, t + 0.06);
      tl.to('.in-flow', { opacity: 0, duration: 0.14, immediateRender: false }, t);
      tl.to('.in-repo', { opacity: 1, duration: 0.2, immediateRender: false }, t + 0.08);
      tl.to('.m-build', { opacity: 0, duration: 0.12, immediateRender: false }, t);
      tl.to('.m-plan', { opacity: 1, duration: 0.2, immediateRender: false }, t + 0.08);
      tl.to('.foot-flow', { opacity: 0, duration: 0.14, immediateRender: false }, t);
      tl.to('.foot-repo', { opacity: 1, duration: 0.2, immediateRender: false }, t + 0.08);
    }

    /* =====================================================
       ACT 1 — the bench assembles (0.0 – 4.0)
       ===================================================== */
    // mark: ring breathes out once, then flies into the window logo
    tl.fromTo('.f-intro-ring', { opacity: 0, scale: 0.35, rotate: 45 }, { opacity: 0.9, scale: 1.75, rotate: 45, duration: 0.5, ease: 'power2.out', immediateRender: false }, 0.05);
    tl.to('.f-intro-ring', { opacity: 0, scale: 2.6, rotate: 45, duration: 0.45, ease: 'power2.in', immediateRender: false }, 0.56);
    tl.to('#f-intro-mark', { scale: 1, x: 0, y: 0, duration: 0.62, ease: 'power4.inOut', immediateRender: false }, 0.42);
    tl.to('#f-intro-mark', { opacity: 0, duration: 0.08, ease: 'none', immediateRender: false }, 1.02);
    tl.to('#f-logo-real', { opacity: 1, duration: 0.12, ease: 'none', immediateRender: false }, 1.0);

    // window chrome
    tl.to('#f-wb', { opacity: 1, duration: 0.42, ease: 'power1.out', immediateRender: false }, 0.44);
    tl.fromTo('.wb-top', { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.5, ease: 'power3.inOut', immediateRender: false }, 0.5);
    tl.fromTo('.wb-side', { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.42, ease: 'power3.inOut', immediateRender: false }, 0.42 + 0.48);
    tl.fromTo('.wb-agent', { clipPath: 'inset(0% 0% 0% 100%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.44, ease: 'power3.inOut', immediateRender: false }, 1.02);
    tl.fromTo('.wb-shelf', { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.4, ease: 'power3.inOut', immediateRender: false }, 1.06);
    ['system', 'files', 'git', 'coverage'].forEach((id, i) => {
      tl.fromTo('.rail-item[data-rail="' + id + '"] .wb-rail-btn', { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.32, ease: 'back.out(2)', immediateRender: false }, 0.86 + i * 0.06);
    });
    tl.fromTo('.rail-item-market .wb-rail-btn', { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.32, ease: 'back.out(2)', immediateRender: false }, 1.14);
    // shelf pills
    const pillIds = ['system', 'files', 'git', 'coverage'];
    pillIds.forEach((id, i) => {
      tl.fromTo('.pill-slot[data-slot="' + id + '"] [data-state="on"]', { opacity: 0, scale: 0.86, y: 6 }, { opacity: 1, scale: 1, y: 0, duration: 0.34, ease: 'back.out(1.8)', immediateRender: false }, 1.14 + i * 0.05);
    });
    tl.fromTo('.pill-slot[data-slot="spec"] [data-state="install"]', { opacity: 0, scale: 0.86, y: 6 }, { opacity: 1, scale: 1, y: 0, duration: 0.34, ease: 'back.out(1.8)', immediateRender: false }, 1.34);
    tl.fromTo('.wb-shelf-label, .wb-shelf-hint', { opacity: 0 }, { opacity: 1, duration: 0.3, immediateRender: false }, 1.2);
    // sidebar (system) content
    tl.fromTo('.side-state[data-side="system"] .wb-side-kicker', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.3, ease: SOFT, immediateRender: false }, 1.22);
    tl.fromTo('.side-state[data-side="system"] .wb-side-title', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.34, ease: OUT, immediateRender: false }, 1.27);
    tl.fromTo('.side-state[data-side="system"] .wb-side-copy', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.3, ease: SOFT, immediateRender: false }, 1.32);
    tl.fromTo('.side-state[data-side="system"] li', { opacity: 0, x: -8 }, { opacity: 1, x: 0, duration: 0.26, ease: SOFT, stagger: 0.05, immediateRender: false }, 1.4);
    tl.fromTo('.side-state[data-side="system"] .wb-side-foot', { opacity: 0 }, { opacity: 1, duration: 0.3, immediateRender: false }, 1.62);
    // stage (system) content
    tl.fromTo('.stage-layer[data-stage="system"] .mini-eyebrow', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.28, ease: SOFT, immediateRender: false }, 1.28);
    tl.fromTo('.stage-layer[data-stage="system"] h4', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.36, ease: OUT, immediateRender: false }, 1.32);
    tl.fromTo('.stage-layer[data-stage="system"] .mini-sub', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.3, ease: SOFT, immediateRender: false }, 1.4);
    tl.fromTo('.stage-layer[data-stage="system"] .mini-col-label', { opacity: 0, y: 4 }, { opacity: 1, y: 0, duration: 0.24, ease: SOFT, stagger: 0.05, immediateRender: false }, 1.46);
    tl.fromTo('.stage-layer[data-stage="system"] .mini-card', { opacity: 0, y: 12, scale: 0.985 }, { opacity: 1, y: 0, scale: 1, duration: 0.38, ease: 'back.out(1.4)', stagger: 0.055, immediateRender: false }, 1.52);
    tl.to('.stage-layer[data-stage="system"] .mini-card.sel', { borderColor: 'rgba(76,157,240,0.55)', backgroundColor: 'rgba(76,157,240,0.14)', duration: 0.3, ease: 'power1.inOut', immediateRender: false }, 1.86);
    tl.fromTo('.stage-layer[data-stage="system"] .mini-footnote', { opacity: 0, y: 5 }, { opacity: 1, y: 0, duration: 0.28, ease: SOFT, immediateRender: false }, 1.86);
    // agent entrance (repo mode)
    tl.fromTo('.wb-agent-head', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.28, ease: SOFT, immediateRender: false }, 1.26);
    tl.fromTo('.wb-agent-scope', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.28, ease: SOFT, immediateRender: false }, 1.32);
    tl.fromTo('#f-agent-repo > *', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.32, ease: SOFT, stagger: 0.045, immediateRender: false }, 1.38);
    tl.fromTo('.wb-agent-composer', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.32, ease: SOFT, immediateRender: false }, 1.5);
    tl.fromTo('.wb-agent-foot', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.3, ease: SOFT, immediateRender: false }, 1.56);
    // gentle intro camera drift
    camTween(0, 4.0, CAMS.introA, CAMS.introB, 'sine.inOut');

    /* =====================================================
       ACT 2 — every surface is a plugin (4.0 – 11.2)
       ===================================================== */
    camTween(4.0, 0.46, CAMS.introB, CAMS.wide, 'power2.inOut');
    kickerIn(4.08, 1, 4.1);
    wordsIn(4.16, 1, 4.18, 0.07, 0.2);
    capIn(4.5, 1, 4.52);
    camTween(4.62, 0.4, CAMS.wide, CAMS.mid, INOUT);

    // Files click 5.24
    cursorSet(railPt('wide', railOrder0, 'files'), 4.96);
    cursorShow(4.98);
    cursorTo(5.02, 0.2, railPt('mid', railOrder0, 'files'), SOFT);
    clickFX(5.24);
    railInd(5.22, indY(railOrder0, 'files'), 0.22);
    railColor(5.24, 'files');
    swapLayer(5.26, '.stage-layer[data-stage="system"]', '.stage-layer[data-stage="files"]', -8);
    swapSide(5.28, 'system', 'files');
    swapCrumb(5.3, 'system', 'files');
    tl.fromTo('.stage-layer[data-stage="files"] .mini-eyebrow', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.26, ease: SOFT, immediateRender: false }, 5.34);
    tl.fromTo('.stage-layer[data-stage="files"] h4', { opacity: 0, y: 9 }, { opacity: 1, y: 0, duration: 0.32, ease: OUT, immediateRender: false }, 5.38);
    tl.fromTo('.stage-layer[data-stage="files"] .mini-code', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.3, ease: SOFT, immediateRender: false }, 5.42);
    tl.fromTo('.stage-layer[data-stage="files"] .mini-ln', { opacity: 0, x: -10 }, { opacity: 1, x: 0, duration: 0.26, ease: SOFT, stagger: 0.052, immediateRender: false }, 5.5);
    tl.fromTo('.stage-layer[data-stage="files"] .mini-footnote', { opacity: 0, y: 5 }, { opacity: 1, y: 0, duration: 0.26, ease: SOFT, immediateRender: false }, 5.9);

    // Git click 6.16
    cursorTo(5.98, 0.16, railPt('mid', railOrder0, 'git'), SOFT);
    clickFX(6.16);
    railInd(6.14, indY(railOrder0, 'git'), 0.22);
    railColor(6.16, 'git');
    swapLayer(6.18, '.stage-layer[data-stage="files"]', '.stage-layer[data-stage="git"]', -8);
    swapSide(6.2, 'files', 'git');
    swapCrumb(6.22, 'files', 'git');
    tl.fromTo('.stage-layer[data-stage="git"] .mini-eyebrow', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.26, ease: SOFT, immediateRender: false }, 6.26);
    tl.fromTo('.stage-layer[data-stage="git"] h4', { opacity: 0, y: 9 }, { opacity: 1, y: 0, duration: 0.32, ease: OUT, immediateRender: false }, 6.3);
    tl.fromTo('.stage-layer[data-stage="git"] .mini-sub', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.28, ease: SOFT, immediateRender: false }, 6.36);
    tl.fromTo('.stage-layer[data-stage="git"] .mini-change', { opacity: 0, y: 14, scale: 0.985 }, { opacity: 1, y: 0, scale: 1, duration: 0.36, ease: OUT, immediateRender: false }, 6.38);
    tl.fromTo('.stage-layer[data-stage="git"] .mini-diff', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.28, ease: SOFT, immediateRender: false }, 6.46);
    tl.fromTo('.stage-layer[data-stage="git"] .mini-diff .add', { opacity: 0, x: -12 }, { opacity: 1, x: 0, duration: 0.26, ease: SOFT, stagger: 0.07, immediateRender: false }, 6.52);
    tl.fromTo('.stage-layer[data-stage="git"] .mini-footnote', { opacity: 0, y: 5 }, { opacity: 1, y: 0, duration: 0.26, ease: SOFT, immediateRender: false }, 6.78);

    // Coverage click 7.06
    cursorTo(6.88, 0.16, railPt('mid', railOrder0, 'coverage'), SOFT);
    clickFX(7.06);
    railInd(7.04, indY(railOrder0, 'coverage'), 0.22);
    railColor(7.06, 'coverage');
    swapLayer(7.08, '.stage-layer[data-stage="git"]', '.stage-layer[data-stage="coverage"]', -8);
    swapSide(7.1, 'git', 'coverage');
    swapCrumb(7.12, 'git', 'coverage');
    tl.fromTo('.stage-layer[data-stage="coverage"] .mini-eyebrow', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.26, ease: SOFT, immediateRender: false }, 7.16);
    tl.fromTo('.stage-layer[data-stage="coverage"] h4', { opacity: 0, y: 9 }, { opacity: 1, y: 0, duration: 0.32, ease: OUT, immediateRender: false }, 7.2);
    tl.fromTo('.stage-layer[data-stage="coverage"] .mini-sub', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.28, ease: SOFT, immediateRender: false }, 7.26);
    const covRows = qa('.stage-layer[data-stage="coverage"] .mini-row');
    tl.fromTo(covRows[0], { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.34, ease: OUT, immediateRender: false }, 7.3);

    // push in for the syllabus reveal
    kickerOut(7.5, 1);
    wordsOut(7.54, 1, 7.56, 0.042);
    capOut(7.4, 1);
    tl.to('#f-cursor', { opacity: 0, duration: 0.14, immediateRender: false }, 7.62);
    camTween(7.82, 0.38, CAMS.mid, CAMS.cov, INOUT);
    tl.to(covRows.slice(1), { opacity: 1, y: 0, duration: 0.42, ease: OUT, stagger: 0.075, immediateRender: false }, 8.04);
    qa('.stage-layer[data-stage="coverage"] .mini-row').forEach((row, i) => {
      const pill = row.querySelector('.mini-pill');
      tl.fromTo(pill, { opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1, duration: 0.24, ease: 'back.out(2.2)', immediateRender: false }, 8.12 + i * 0.075);
    });
    tl.fromTo('.stage-layer[data-stage="coverage"] .mini-footnote', { opacity: 0, y: 5 }, { opacity: 1, y: 0, duration: 0.28, ease: SOFT, immediateRender: false }, 8.44);

    camTween(9.2, 0.42, CAMS.cov, CAMS.wide, INOUT);
    cursorSet(railPt('wide', railOrder0, 'system'), 9.32);
    cursorShow(9.34);
    cursorTo(9.5, 0.22, railPt('wide', railOrder0, 'system'), SOFT);
    clickFX(9.82);
    railInd(9.8, indY(railOrder0, 'system'), 0.24);
    railColor(9.82, 'system');
    swapLayer(9.84, '.stage-layer[data-stage="coverage"]', '.stage-layer[data-stage="system"]', -8);
    swapSide(9.86, 'coverage', 'system');
    swapCrumb(9.88, 'coverage', 'system');
    tl.fromTo('.stage-layer[data-stage="system"] .mini-card', { opacity: 0, y: 12, scale: 0.985 }, { opacity: 1, y: 0, scale: 1, duration: 0.36, ease: 'back.out(1.4)', stagger: 0.045, immediateRender: false }, 9.94);
    tl.to('#f-cursor', { opacity: 0, duration: 0.16, immediateRender: false }, 10.32);

    /* =====================================================
       ACT 3 — every plugin gets the agent (11.2 – 18.62)
       ===================================================== */
    kickerIn(11.14, 2, 11.16);
    wordsIn(11.2, 2, 11.24, 0.07, 0.2);
    capIn(11.56, 2, 11.58);

    // flow-canvas/ folder arrives and installs into the shelf
    cursorHide(9.3, 0.01);
    const flowPillW = scr(CAMS.wide, pillPos.flow);
    gsap.set('#f-folder', { x: flowPillW.x - 150 + 560, y: flowPillW.y - 80 + 420, rotate: -7, scale: 0.92, opacity: 0 });
    tl.to('#f-folder', { opacity: 1, duration: 0.14, ease: 'power1.out', immediateRender: false }, 11.84);
    tl.to('#f-folder', { x: flowPillW.x - 150, y: flowPillW.y - 80, rotate: 0, scale: 1, duration: 0.62, ease: 'power3.out', immediateRender: false }, 11.84);
    tl.to('#f-folder', { scale: 0.62, opacity: 0, duration: 0.24, ease: 'power2.in', immediateRender: false }, 12.5);
    // pill + rail
    pillIn(12.52, 'flow', flowW);
    railItemIn(12.62, 'flow', 0.32);
    railInd(12.76, indY(['system', 'files', 'git', 'coverage', 'flow'], 'flow'), 0.24);
    railColor(12.8, 'flow');
    // stage: system -> flow
    tl.to('.stage-layer[data-stage="system"]', { opacity: 0, duration: 0.14, ease: 'power2.in', immediateRender: false }, 12.82);
    tl.fromTo('.stage-layer[data-stage="flow"]', { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power1.out', immediateRender: false }, 12.86);
    swapSide(12.86, 'system', 'flow');
    swapCrumb(12.84, 'system', 'flow');
    // toolbar
    tl.to('#f-flow-toolbar > *', { opacity: 1, y: 0, duration: 0.26, ease: SOFT, stagger: 0.035, immediateRender: false }, 12.98);
    // agent dock
    agentToFlow(12.8);
    // flow cards
    qa('.fc-item').forEach((item, i) => {
      tl.to(item, { opacity: 1, y: 0, duration: 0.52, ease: 'back.out(1.35)', immediateRender: false }, 13.04 + i * 0.07);
    });
    tl.to('#f-sel-ring', { opacity: 1, duration: 0.22, ease: SOFT, immediateRender: false }, 13.44);

    // title out, camera to board
    kickerOut(13.46, 2);
    wordsOut(13.5, 2, 13.5, 0.04);
    capOut(13.46, 2);
    camTween(13.78, 0.4, CAMS.wide, CAMS.board, INOUT);

    // cursor to Storyboard card, select
    cursorSet(scr(CAMS.board, wbP(505, 655)), 14.24);
    cursorShow(14.26);
    cursorTo(14.3, 0.22, { cam: 'board', pt: storyCard }, SOFT);
    clickFX(14.56);
    tl.to('#f-sel-ring', { x: ring.slide, duration: 0.32, ease: INOUT, immediateRender: false }, 14.58);

    // Wireframe toggle 15.08
    cursorTo(14.94, 0.12, { cam: 'board', pt: segBtn.wire }, SOFT);
    clickFX(15.08);
    tl.to('#f-seg-thumb', { x: segThumb.wire.x, width: segThumb.wire.w, duration: 0.2, ease: SOFT, immediateRender: false }, 15.09);
    tl.to('#f-seg [data-fc="design"]', { color: '#77767f', duration: 0.16, immediateRender: false }, 15.09);
    tl.to('#f-seg [data-fc="wireframe"]', { color: '#6faaf9', duration: 0.16, immediateRender: false }, 15.09);
    [0, 1].forEach((i) => {
      const item = '.fc-item:nth-of-type(' + (i + 1) + ')';
      const dt = i * 0.04;
      flipCard(15.1 + dt, item, true);
      tl.to(item + ' .lbl-design', { opacity: 0, duration: 0.1, immediateRender: false }, 15.1 + dt);
      tl.to(item + ' .lbl-wire', { opacity: 1, duration: 0.16, immediateRender: false }, 15.14 + dt);
    });
    tl.to('.fc-item:nth-of-type(3) .lbl-design', { opacity: 0, duration: 0.1, immediateRender: false }, 15.12);
    tl.to('.fc-item:nth-of-type(3) .lbl-wire', { opacity: 1, duration: 0.16, immediateRender: false }, 15.16);

    // Design toggle 15.54
    cursorTo(15.4, 0.11, { cam: 'board', pt: segBtn.design }, SOFT);
    clickFX(15.54);
    tl.to('#f-seg-thumb', { x: segThumb.design.x, width: segThumb.design.w, duration: 0.2, ease: SOFT, immediateRender: false }, 15.55);
    tl.to('#f-seg [data-fc="design"]', { color: '#6faaf9', duration: 0.16, immediateRender: false }, 15.55);
    tl.to('#f-seg [data-fc="wireframe"]', { color: '#77767f', duration: 0.16, immediateRender: false }, 15.55);
    [0, 1].forEach((i) => {
      const item = '.fc-item:nth-of-type(' + (i + 1) + ')';
      const dt = (1 - i) * 0.04;
      flipCard(15.56 + dt, item, false);
      tl.to(item + ' .lbl-wire', { opacity: 0, duration: 0.1, immediateRender: false }, 15.56 + dt);
      tl.to(item + ' .lbl-design', { opacity: 1, duration: 0.16, immediateRender: false }, 15.6 + dt);
    });
    tl.to('.fc-item:nth-of-type(3) .lbl-wire', { opacity: 0, duration: 0.1, immediateRender: false }, 15.58);
    tl.to('.fc-item:nth-of-type(3) .lbl-design', { opacity: 1, duration: 0.16, immediateRender: false }, 15.62);

    // cursor leaves, camera moves to the Agent dock
    cursorHide(15.8, 0.2);
    camTween(15.88, 0.4, CAMS.board, CAMS.agent, INOUT);
    tl.fromTo('#f-scrim', { opacity: 0 }, { opacity: 1, duration: 0.34, ease: 'power1.inOut', immediateRender: false }, 15.96);

    // annotations
    function annoIn(a, t) {
      tl.to(a.box, { opacity: 1, duration: 0.2, ease: 'power1.out', immediateRender: false }, t + 0.04);
      tl.fromTo(a.line, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.26, ease: 'power2.out', immediateRender: false }, t);
      tl.to(a.dot, { opacity: 1, duration: 0.14, immediateRender: false }, t + 0.2);
      tl.fromTo(a.label, { opacity: 0, x: 12 }, { opacity: 1, x: 0, duration: 0.26, ease: SOFT, immediateRender: false }, t + 0.06);
    }
    const A1 = annoTargets[0], A2 = annoTargets[1], A3 = annoTargets[2];
    // simpler line reveal: scaleX from label side
    [A1, A2, A3].forEach((a) => { const L = a.line; const len = Math.abs(+L.getAttribute('x2') - +L.getAttribute('x1')); L.setAttribute('stroke-dasharray', len); L.setAttribute('stroke-dashoffset', len); gsap.set(L, { attr: { 'stroke-dashoffset': len } }); });
    function annoLine(a, t) { tl.to(a.line, { attr: { 'stroke-dashoffset': 0 }, duration: 0.28, ease: SOFT, immediateRender: false }, t); }
    function annoIn2(a, t) {
      tl.to(a.box, { opacity: 1, duration: 0.2, ease: 'power1.out', immediateRender: false }, t + 0.05);
      annoLine(a, t);
      tl.to(a.dot, { opacity: 1, duration: 0.14, immediateRender: false }, t + 0.22);
      tl.fromTo(a.label, { opacity: 0, x: 12 }, { opacity: 1, x: 0, duration: 0.26, ease: SOFT, immediateRender: false }, t + 0.06);
    }
    annoIn2(A1, 16.34);
    annoIn2(A2, 16.8);
    // context chip flips to Storyboard · Wireframe
    tl.to('.f-ctx .ctx-a', { opacity: 0, y: -7, duration: 0.13, ease: 'power2.in', immediateRender: false }, 17.2);
    tl.fromTo('.f-ctx .ctx-b', { opacity: 0, y: 7 }, { opacity: 1, y: 0, duration: 0.22, ease: 'back.out(1.8)', immediateRender: false }, 17.27);
    tl.to('.f-ctx', { backgroundColor: 'rgba(76,157,240,0.36)', borderColor: 'rgba(76,157,240,0.8)', duration: 0.16, ease: 'power1.out', immediateRender: false }, 17.24);
    tl.to('.f-ctx', { backgroundColor: 'rgba(76,157,240,0.14)', borderColor: 'rgba(76,157,240,0.24)', duration: 0.36, ease: 'power1.inOut', immediateRender: false }, 17.44);
    annoIn2(A3, 17.3);
    // annotations out
    [A1, A2, A3].forEach((a, i) => {
      tl.to([a.g, a.label], { opacity: 0, duration: 0.2, ease: 'power2.in', immediateRender: false }, 18.02 + i * 0.02);
    });
    tl.to('#f-scrim', { opacity: 0, duration: 0.28, ease: 'power1.inOut', immediateRender: false }, 18.06);
    camTween(18.12, 0.5, CAMS.agent, CAMS.wide, INOUT);

    /* =====================================================
       ACT 4 — make your workbench yours (18.62 – 24.0)
       ===================================================== */
    kickerIn(18.66, 3, 18.68);
    wordsIn(18.7, 3, 18.74, 0.065, 0.2);
    capIn(19.02, 3, 19.04);

    const railAll = ['system', 'files', 'git', 'coverage', 'flow'];
    const cw = CAMS.wide;
    cursorSet(scr(cw, { x: pillPos.system.x - 40, y: pillPos.system.y + 54 }), 18.9);
    cursorShow(18.92);
    cursorTo(19.0, 0.14, { cam: 'wide', pt: pillPos.git }, SOFT);
    clickFX(19.14);
    pillToggle(19.15, 'git', false);
    railItemOut(19.16, 'git');
    railInd(19.2, indY(['system', 'files', 'coverage', 'flow'], 'flow'), 0.26);

    cursorTo(19.36, 0.1, { cam: 'wide', pt: pillPos.coverage }, SOFT);
    clickFX(19.48);
    pillToggle(19.49, 'coverage', false);
    railItemOut(19.5, 'coverage');
    railInd(19.54, indY(['system', 'files', 'flow'], 'flow'), 0.26);

    cursorTo(19.66, 0.2, { cam: 'wide', pt: themeBtn.light }, SOFT);
    clickFX(19.88);
    tl.to('#f-wb', Object.assign({ duration: 0.32, ease: 'power2.inOut', immediateRender: false }, LIGHT), 19.89);
    tl.to('#f-theme-thumb', { x: thumb.light.x, width: thumb.light.w, duration: 0.22, ease: SOFT, immediateRender: false }, 19.89);
    tl.to('[data-film-theme="dark"]', { color: '#7c7d86', duration: 0.2, immediateRender: false }, 19.89);
    tl.to('[data-film-theme="light"]', { color: '#1d1e22', duration: 0.2, immediateRender: false }, 19.89);
    tl.to('.wb-rail-btn', { color: '#2378d6', duration: 0.3, immediateRender: false }, 19.89);
    tl.to('#f-rail-ind', { backgroundColor: '#f3f3f1', borderColor: 'rgba(18,20,28,0.18)', duration: 0.3, immediateRender: false }, 19.89);

    cursorTo(20.08, 0.12, { cam: 'wide', pt: themeBtn.dark }, SOFT);
    clickFX(20.28);
    tl.to('#f-wb', Object.assign({ duration: 0.32, ease: 'power2.inOut', immediateRender: false }, DARK), 20.29);
    tl.to('#f-theme-thumb', { x: thumb.dark.x, width: thumb.dark.w, duration: 0.22, ease: SOFT, immediateRender: false }, 20.29);
    tl.to('[data-film-theme="dark"]', { color: '#eae9ed', duration: 0.2, immediateRender: false }, 20.29);
    tl.to('[data-film-theme="light"]', { color: '#77767f', duration: 0.2, immediateRender: false }, 20.29);
    tl.to('.wb-rail-btn', { color: '#6faaf9', duration: 0.3, immediateRender: false }, 20.29);
    tl.to('#f-rail-ind', { backgroundColor: '#1c1c1f', borderColor: 'rgba(255,255,255,0.15)', duration: 0.3, immediateRender: false }, 20.29);
    tl.to('.wb-rail-btn', { color: '#77767f', duration: 0.01, immediateRender: false }, 20.6);

    // Flow off 20.64
    cursorTo(20.44, 0.12, { cam: 'wide', pt: pillPos.flow }, SOFT);
    clickFX(20.64);
    pillToggle(20.65, 'flow', false);
    tl.to('.pill-slot[data-slot="flow"] [data-state="off"]', { opacity: 0, duration: 0.16, ease: 'power2.in', immediateRender: false }, 20.78);
    railItemOut(20.66, 'flow');
    railInd(20.7, indY(['system', 'files'], 'system'), 0.28);
    // active -> system
    tl.to('.stage-layer[data-stage="flow"]', { opacity: 0, y: 6, duration: 0.13, ease: 'power2.in', immediateRender: false }, 20.66);
    tl.fromTo('.stage-layer[data-stage="system"]', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.3, ease: SOFT, immediateRender: false }, 20.68);
    tl.fromTo('.stage-layer[data-stage="system"] .mini-card', { opacity: 0, y: 10, scale: 0.985 }, { opacity: 1, y: 0, scale: 1, duration: 0.3, ease: 'back.out(1.4)', stagger: 0.035, immediateRender: false }, 20.76);
    railColor(20.68, 'system');
    swapSide(20.7, 'flow', 'system');
    swapCrumb(20.68, 'flow', 'system');
    agentToRepo(20.68);

    kickerOut(20.82, 3);
    wordsOut(20.84, 3, 20.86, 0.035);
    capOut(20.78, 3);

    // System off 20.98 -> Files
    cursorTo(20.86, 0.07, { cam: 'wide', pt: pillPos.system }, SOFT);
    clickFX(20.98);
    pillToggle(20.99, 'system', false);
    railItemOut(21.0, 'system');
    railInd(21.02, indY(['files'], 'files'), 0.22);
    railColor(21.0, 'files');
    // indicator jumps to same y (slot 0), no visual move needed
    tl.to('.stage-layer[data-stage="system"]', { opacity: 0, duration: 0.12, ease: 'power2.in', immediateRender: false }, 21.0);
    tl.fromTo('.stage-layer[data-stage="files"]', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.26, ease: SOFT, immediateRender: false }, 21.02);
    swapSide(21.02, 'system', 'files');
    swapCrumb(21.0, 'system', 'files');

    // Files off 21.32 -> nothing
    cursorTo(21.22, 0.08, { cam: 'wide', pt: pillPos.files }, SOFT);
    clickFX(21.32);
    pillToggle(21.33, 'files', false);
    railItemOut(21.34, 'files');
    railInd(21.38, marketIndY + 0, 0.24);
    railColor(21.4, 'marketplace');
    tl.to('.stage-layer[data-stage="files"]', { opacity: 0, duration: 0.12, ease: 'power2.in', immediateRender: false }, 21.34);
    tl.fromTo('.stage-layer[data-stage="none"]', { opacity: 0 }, { opacity: 1, duration: 0.18, ease: 'power1.out', immediateRender: false }, 21.36);
    tl.fromTo('.stage-layer[data-stage="none"] .mini-empty-ico', { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.34, ease: 'back.out(1.8)', immediateRender: false }, 21.4);
    tl.fromTo('.stage-layer[data-stage="none"] h4', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3, ease: OUT, immediateRender: false }, 21.46);
    tl.fromTo('.stage-layer[data-stage="none"] p', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3, ease: SOFT, immediateRender: false }, 21.52);
    tl.fromTo('#f-enable-btn', { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(1.8)', immediateRender: false }, 21.58);
    swapSide(21.36, 'files', 'none');
    swapCrumb(21.36, 'files', 'none');
    tl.to('.sugg-system', { opacity: 0, duration: 0.16, immediateRender: false }, 21.42);
    tl.to('.sugg-none', { opacity: 1, duration: 0.2, immediateRender: false }, 21.48);

    // hold fallback, then "Turn System map back on" 22.30
    cursorTo(21.94, 0.28, { cam: 'wide', pt: enableBtn }, SOFT);
    clickFX(22.3);
    tl.to('#f-enable-btn', { scale: 0.94, duration: 0.08, immediateRender: false }, 22.3);
    tl.to('#f-enable-btn', { scale: 1, duration: 0.16, ease: 'back.out(2)', immediateRender: false }, 22.38);
    pillToggle(22.34, 'system', true);
    railItemIn(22.34, 'system', 0.28);
    railInd(22.34, indY(['system'], 'system'), 0.24);
    railColor(22.36, 'system');
    tl.to('.stage-layer[data-stage="none"]', { opacity: 0, duration: 0.12, ease: 'power2.in', immediateRender: false }, 22.34);
    tl.fromTo('.stage-layer[data-stage="system"]', { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power1.out', immediateRender: false }, 22.36);
    tl.fromTo('.stage-layer[data-stage="system"] .mini-card', { opacity: 0, y: 10, scale: 0.985 }, { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'back.out(1.4)', stagger: 0.03, immediateRender: false }, 22.44);
    swapSide(22.38, 'none', 'system');
    swapCrumb(22.38, 'none', 'system');
    tl.to('.sugg-none', { opacity: 0, duration: 0.14, immediateRender: false }, 22.38);
    tl.to('.sugg-system', { opacity: 1, duration: 0.2, immediateRender: false }, 22.44);

    // fast re-enable: Files 22.68, Git 22.80, Coverage 22.92, Flow 23.04
    cursorTo(22.5, 0.1, { cam: 'wide', pt: pillPos.files }, SOFT);
    clickFX(22.68);
    pillToggle(22.69, 'files', true);
    railItemIn(22.71, 'files', 0.24);
    cursorTo(22.74, 0.045, { cam: 'wide', pt: pillPos.git }, 'power2.inOut');
    clickFX(22.8);
    pillToggle(22.81, 'git', true);
    railItemIn(22.83, 'git', 0.24);
    cursorTo(22.86, 0.045, { cam: 'wide', pt: pillPos.coverage }, 'power2.inOut');
    clickFX(22.92);
    pillToggle(22.93, 'coverage', true);
    railItemIn(22.95, 'coverage', 0.24);
    cursorTo(22.98, 0.045, { cam: 'wide', pt: pillPos.flow }, 'power2.inOut');
    clickFX(23.04);
    pillToggle(23.05, 'flow', true);
    railItemIn(23.07, 'flow', 0.24);

    // click Flow in the rail 23.24 -> flow is active again
    cursorTo(23.12, 0.105, railPt('wide', railAll, 'flow'), SOFT);
    clickFX(23.24);
    railInd(23.24, indY(railAll, 'flow'), 0.22);
    railColor(23.26, 'flow');
    tl.to('.stage-layer[data-stage="system"]', { opacity: 0, duration: 0.12, ease: 'power2.in', immediateRender: false }, 23.26);
    tl.fromTo('.stage-layer[data-stage="flow"]', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.24, ease: SOFT, immediateRender: false }, 23.28);
    swapSide(23.28, 'system', 'flow');
    swapCrumb(23.28, 'system', 'flow');
    agentToFlow(23.26);
    cursorHide(23.44, 0.16);

    // closing push to the handoff framing; the blue tint melts away so the last frame matches the page ground exactly
    tl.to('#f-bg', { opacity: 0, duration: 0.4, ease: 'power1.inOut', immediateRender: false }, 23.46);
    camTween(23.38, 0.5, CAMS.wide, CAMS.handoff, INOUT);

    window.__timelines['film'] = tl;
    console.log('film timeline built', tl.duration());
  }
})();
