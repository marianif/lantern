import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function words(text, accents) {
  return text.split(' ').map((w) => {
    const acc = accents.includes(w) ? ' acc' : '';
    return '<span class="w' + acc + '"><span class="wi">' + w + '</span></span>';
  }).join(' ');
}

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

const LOGO = '<svg viewBox="0 0 32 32" width="18" height="18" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#2f80e8"/><path d="M16 6.2L24.2 16 16 25.8 7.8 16z" fill="#fff"/><circle cx="16" cy="16" r="3.1" fill="#2f80e8"/></svg>';

const SIDEBAR = {
  flow: {
    kicker: 'Local plugin · v0.1.0', title: 'Flow canvas',
    copy: 'Arrange artifacts on an infinite canvas, from wireframe to design.',
    list: ['Stage · sandboxed UI, ui/index.html', 'Data · flow-canvas/project.json', 'Skill · skills/flow-canvas/SKILL.md', 'Grant · workspace read/write'],
    foot: 'Custom interface · sandboxed surface · no network · local, unreviewed', crumb: 'Flow canvas',
  },
  system: {
    kicker: 'First-party plugin', title: 'System map',
    copy: 'A human reading of the codebase, anchored to real files and checked against the Trail graph.',
    list: ['Reading · 6 areas · 5 links', 'Freshness · code map in sync', 'Selected · Journey API', 'Source · validated agent reading'],
    foot: 'Built-in · can be disabled, not uninstalled', crumb: 'System map › storyroom',
  },
  files: {
    kicker: 'First-party plugin', title: 'Files',
    copy: 'Read any tracked file in the repository, read-only.',
    list: ['Tree · apps, packages, docs', 'Editor · Monaco, read-only', 'LSP · diagnostics on', 'Actions · open flow, show in map'],
    foot: 'Built-in · can be disabled, not uninstalled', crumb: 'Files › moments.py',
  },
  git: {
    kicker: 'First-party plugin', title: 'Git · Changes',
    copy: 'Working-tree changes grouped into units of understanding, with real diff proof.',
    list: ['Changes · 9 files · 2 units', 'Commits · local commit tree', 'Decisions · docs/adr records', 'Read-only · no merge or revert'],
    foot: 'Built-in · can be disabled, not uninstalled', crumb: 'Git › Changes',
  },
  coverage: {
    kicker: 'First-party plugin', title: 'Coverage & syllabus',
    copy: 'Chapters, progress and guided code tours over the system areas.',
    list: ['Syllabus · 7 chapters · 20 steps', 'Tour · tinted span in Monaco', 'Progress · stored locally', 'Stale reading · prose hidden'],
    foot: 'Built-in · can be disabled, not uninstalled', crumb: 'Coverage & syllabus › Syllabus',
  },
  none: {
    kicker: 'Plugins & Marketplace', title: 'The stage is a plugin slot',
    copy: 'Everything you see in the workbench is a plugin. Built-ins can be disabled, never uninstalled.',
    list: ['Surfaces on · 0', 'Fallback · Plugins & Marketplace', 'Turn one back on from the shelf below', 'The Agent dock stays available'],
    foot: 'No surface is active', crumb: 'Plugins & Marketplace',
  },
};

function sidebarHTML() {
  return Object.entries(SIDEBAR).map(([id, s]) =>
    '<div class="side-state' + (id === 'system' ? ' on' : '') + '" data-side="' + id + '">' +
      '<p class="wb-side-kicker mono">' + s.kicker + '</p>' +
      '<h3 class="wb-side-title">' + s.title + '</h3>' +
      '<p class="wb-side-copy">' + s.copy + '</p>' +
      '<ul class="wb-side-list">' + s.list.map((li) => '<li>' + li + '</li>').join('') + '</ul>' +
      '<p class="wb-side-foot mono">' + s.foot + '</p>' +
    '</div>'
  ).join('');
}

function railHTML() {
  const items = [
    ['system', 'map', 'System map', false],
    ['files', 'files', 'Files', false],
    ['git', 'git', 'Git', false],
    ['coverage', 'coverage', 'Coverage & syllabus', false],
    ['flow', 'flow', 'Flow canvas', true],
  ];
  return '<nav class="wb-rail" id="f-rail" aria-label="Workbench surfaces">' +
    '<span class="rail-indicator" id="f-rail-ind"></span>' +
    items.map(([id, icon, name, absent]) =>
      '<div class="rail-item' + (absent ? ' absent' : '') + '" data-rail="' + id + '">' +
        '<button type="button" class="wb-rail-btn' + (id === 'system' ? ' active' : '') + '" data-rail-btn="' + id + '" title="' + name + '">' + ICONS[icon] + '</button>' +
      '</div>').join('') +
    '<span class="wb-rail-spacer"></span>' +
    '<div class="rail-item rail-item-market" data-rail="marketplace"><button type="button" class="wb-rail-btn rail-plugins" data-rail-btn="marketplace" title="Plugins &amp; Marketplace">' + ICONS.plugins + '</button></div>' +
  '</nav>';
}

function pill(id, icon, name, kind, state) {
  const cls = state === 'install' ? 'shelf-pill install' : 'shelf-pill ' + state;
  const ico = state === 'install' ? ICONS.plus : ICONS[icon];
  const kindText = state === 'off' ? kind + ' · off' : state === 'install' ? kind + ' · native blocks' : kind;
  return '<button type="button" class="' + cls + '" data-pill="' + id + '" data-state="' + state + '">' +
    '<span class="s-ico">' + ico + '</span>' + name +
    '<span class="s-kind">' + kindText + '</span></button>';
}

function shelfHTML() {
  const defs = [
    ['system', 'map', 'System map', 'built-in'],
    ['files', 'files', 'Files', 'built-in'],
    ['git', 'git', 'Git', 'built-in'],
    ['coverage', 'coverage', 'Coverage & syllabus', 'built-in'],
  ];
  let html = '<div class="wb-shelf">' +
    '<span class="wb-shelf-label mono">Plugins</span>' +
    '<div class="wb-shelf-list" id="f-shelf">';
  for (const [id, icon, name, kind] of defs) {
    html += '<span class="pill-slot" data-slot="' + id + '">' + pill(id, icon, name, kind, 'on') + pill(id, icon, name, kind, 'off') + '</span>';
  }
  html += '<span class="pill-slot absent" data-slot="flow" id="f-flow-slot">' + pill('flow', 'flow', 'Flow canvas', 'local', 'on') + pill('flow', 'flow', 'Flow canvas', 'local', 'off') + '</span>';
  html += '<span class="pill-slot" data-slot="spec">' + pill('spec', 'spec', 'Spec visualizer', 'bundled', 'install') + '</span>';
  html += '</div><span class="wb-shelf-hint mono">toggle here · open from the rail</span></div>';
  return html;
}

function stageSystem() {
  const card = (t, d, sel) => '<div class="mini-card' + (sel ? ' sel' : '') + '"><strong>' + t + '</strong><span>' + d + '</span></div>';
  return '<div class="stage-layer on" data-stage="system">' +
    '<div class="mini-wrap">' +
      '<div class="mini-head"><p class="mini-eyebrow">Territory · whole system</p><h4>Storyroom, at a glance</h4><p class="mini-sub">A local-first film desk: one project, six ritual answers, a style, then stories that become rendered film.</p></div>' +
      '<div class="mini-map">' +
        '<div class="mini-col"><span class="mini-col-label">Experience</span>' +
          card('Screens', 'The place where a story takes shape.') + card('Journey client', 'Typed calls into /api/v1.') + '</div>' +
        '<div class="mini-col"><span class="mini-col-label">Journey API</span>' +
          card('Journey API', 'The HTTP edge for a single studio story.', true) + card('Journey store', 'Disk is the truth: checked before save.') + '</div>' +
        '<div class="mini-col"><span class="mini-col-label">Engine &amp; data</span>' +
          card('Binder', 'Fills preset compositions with story values.') + card('Operators', 'The pixel operators behind every look.') + '</div>' +
      '</div>' +
      '<p class="mini-footnote">34 of 124 mapped files sit in areas · agent reading anchored to real files</p>' +
    '</div></div>';
}

function stageFiles() {
  const lines = [
    ['74', '<span class="mc-kw">def</span> <span class="mc-fn">build_style_preview</span>(moment_id, style_id, store):'],
    ['75', '    moment = store.<span class="mc-fn">get_moment</span>(moment_id)'],
    ['76', '    style = store.<span class="mc-fn">get_style</span>(style_id)'],
    ['77', '    <span class="mc-kw">if</span> moment <span class="mc-kw">is</span> <span class="mc-key">None</span> <span class="mc-kw">or</span> style <span class="mc-kw">is</span> <span class="mc-key">None</span>:'],
    ['78', '        <span class="mc-kw">raise</span> <span class="mc-fn">NotFound</span>(<span class="mc-str">"moment or style"</span>)'],
    ['79', '    <span class="mc-com"># fill preset slots with story values</span>'],
    ['80', '    <span class="mc-kw">return</span> binder.<span class="mc-fn">fill_preset</span>(style, moment)'],
  ];
  return '<div class="stage-layer" data-stage="files"><div class="mini-wrap">' +
    '<div class="mini-head"><p class="mini-eyebrow">Files · read-only</p><h4>apps/api/storyroom_api/journey/moments.py</h4></div>' +
    '<div class="mini-code">' + lines.map(([n, code]) => '<div class="mini-ln"><span>' + n + '</span><code>' + code + '</code></div>').join('') + '</div>' +
    '<p class="mini-footnote">Monaco · Python · read-only · diagnostics from local LSP</p>' +
  '</div></div>';
}

function stageGit() {
  return '<div class="stage-layer" data-stage="git"><div class="mini-wrap">' +
    '<div class="mini-head"><p class="mini-eyebrow">Git · Changes</p><h4>What of storyroom changed</h4><p class="mini-sub">9 changed files across 2 derived units · +51 −0 lines in the working tree.</p></div>' +
    '<div class="mini-change"><span class="mini-tag">Narrated · new boundary</span><strong>Style preview builder</strong><span>2 files · apps/api · 1 flow touched</span></div>' +
    '<div class="mini-diff"><div class="add">+ def build_style_preview(moment_id, style_id, store):</div><div class="add">+     style = store.get_style(style_id)</div><div class="add">+     return binder.fill_preset(style, moment)</div></div>' +
    '<p class="mini-footnote">Safe to skim · 7 files · no merge, no revert, no writes</p>' +
  '</div></div>';
}

function stageCoverage() {
  const rows = [
    ['01', 'Orientation — the whole system', 'ok', 'Read'],
    ['02', 'Screens', 'blue', 'In progress'],
    ['03', 'Journey client', '', 'Not started'],
    ['04', 'Journey API', 'wait', 'Needs another look'],
  ];
  return '<div class="stage-layer" data-stage="coverage"><div class="mini-wrap">' +
    '<div class="mini-head"><p class="mini-eyebrow">Coverage &amp; syllabus</p><h4>Syllabus</h4><p class="mini-sub">7 chapters · 20 steps · step counts are guidance, never a quota.</p></div>' +
    rows.map(([n, t, cls, lab]) => '<div class="mini-row"><span class="mini-num">' + n + '</span><strong>' + t + '</strong><span class="mini-pill ' + cls + '">' + lab + '</span></div>').join('') +
    '<p class="mini-footnote">Each chapter opens a guided tour in read-only Monaco</p>' +
  '</div></div>';
}

function flowCardDesigned(id) {
  if (id === 'story-desk') {
    return '<span class="fc-card fc-design"><span class="fc-eyebrow">Your studio</span><span class="fc-h">One project, six questions, a film.</span><span class="fc-p">Answers become a story plan. A look turns it into frames.</span><span class="fc-btn">Start a story</span><span class="fc-soft">Latest · The quiet coast, 2 scenes</span></span>';
  }
  return '<span class="fc-card fc-design"><span class="fc-eyebrow">Ritual · 1 of 6</span><span class="fc-h">Who is this story for?</span><span class="fc-p">Pick the feeling you want people to leave with.</span><span class="fc-soft">A small town, late summer, a slow departure.</span><span class="fc-btn">Next question</span></span>';
}

function stageFlow() {
  const arts = [
    ['story-desk', 'Story desk', 'Story desk · design', 'Story desk · wireframe', true, false],
    ['interview', 'Interview', 'Interview · design', 'Interview · wireframe', true, false],
    ['storyboard', 'Storyboard', 'Storyboard · wireframe only', 'Storyboard · wireframe', false, true],
  ];
  const items = arts.map(([id, title, ld, lw, hasDesign, wireDefault]) =>
    '<button type="button" class="fc-item" data-a="' + id + '">' +
      '<span class="fc-label"><span class="lbl lbl-design">' + ld + '</span><span class="lbl lbl-wire">' + lw + '</span></span>' +
      '<span class="fc-cardwrap">' +
        (hasDesign ? flowCardDesigned(id) : '') +
        '<span class="fc-card fc-wire' + (wireDefault ? ' shown' : '') + '">' +
          '<span class="fc-wire-img">◇</span><span class="fc-wire-line"></span><span class="fc-wire-line w70"></span><span class="fc-wire-title">This artifact is still a wireframe</span><span class="fc-wire-sub">No visual design yet. Turn the wireframe into a designed screen.</span><span class="fc-cta">Design from wireframe →</span>' +
        '</span>' +
      '</span>' +
    '</button>').join('');
  return '<div class="stage-layer" data-stage="flow">' +
    '<div class="fc-wrap">' +
      '<div class="fc-toolbar" id="f-flow-toolbar">' +
        '<span class="fc-title"><i></i> Flow canvas</span>' +
        '<span class="fc-count">3 artifacts</span>' +
        '<span class="fc-seg" id="f-seg"><span class="seg-thumb" id="f-seg-thumb"></span><button type="button" data-fc="design" class="on">Design</button><button type="button" data-fc="wireframe">Wireframe</button></span>' +
        '<span class="fc-saved">Saved</span>' +
      '</div>' +
      '<div class="fc-board" id="f-board">' +
        items +
        '<span class="fc-ring" id="f-sel-ring"></span>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function stageNone() {
  return '<div class="stage-layer" data-stage="none">' +
    '<div class="mini-empty">' +
      '<span class="mini-empty-ico">' + ICONS.plugins + '</span>' +
      '<h4>Nothing switched on</h4>' +
      '<p>Every surface is a plugin. Turn one back on from the shelf below and it takes its place in the rail again.</p>' +
      '<button type="button" id="f-enable-btn">Turn System map back on</button>' +
    '</div>' +
  '</div>';
}

function agentHTML() {
  return '<aside class="wb-agent" aria-label="Agent dock">' +
    '<div class="wb-agent-head"><span class="wb-agent-dot" aria-hidden="true"></span><strong>Agent</strong><span class="wb-agent-prov mono">OpenCode ACP</span></div>' +
    '<div class="wb-agent-scope">' +
      '<span class="wb-scope-chip repo on" id="f-scope-repo">Repository chat</span>' +
      '<span class="wb-scope-chip" id="f-scope-flow">Flow canvas chat</span>' +
    '</div>' +
    '<div class="f-skill-wrap" id="f-skill-wrap">' +
      '<div class="wb-agent-skill" id="f-skill"><span class="wb-skill-mark">S</span><span><strong>Flow canvas skill</strong> · <span class="mono">injected in this plugin chat · v0.1.0</span></span></div>' +
    '</div>' +
    '<div class="f-agent-bodywrap">' +
      '<div class="wb-agent-body on" id="f-agent-repo">' +
        '<span class="wb-empty-ico">' + ICONS.agent + '</span>' +
        '<strong>Start with the system or the selected object</strong>' +
        '<p>OpenCode can read and answer about this repository through ACP. Shell, edit and web tools are disabled.</p>' +
        '<div class="wb-suggest">' +
          '<span>Summarize what this repository does</span>' +
          '<span class="f-sugg"><i class="sugg-system on">Attach Journey API and explain it</i><i class="sugg-none">What changed in the working tree?</i></span>' +
        '</div>' +
      '</div>' +
      '<div class="wb-agent-body compact" id="f-agent-flow">' +
        '<strong>Work on Flow canvas with the Agent</strong>' +
        '<p>Scoped to Flow canvas. Selected artifacts arrive as context and the plugin skill guides the work. Edits are allowed only inside the granted workspace; repository writes, shell and web stay disabled.</p>' +
      '</div>' +
    '</div>' +
    '<div class="wb-agent-composer">' +
      '<div class="wb-agent-chips" id="f-chips-wrap">' +
        '<span class="wb-chip" id="f-chip-skill">◆ Flow canvas skill</span>' +
        '<span class="wb-chip ctx f-ctx"><span class="ctx-a on">⌖ Context · Story desk · Designed</span><span class="ctx-b">⌖ Context · Storyboard · Wireframe</span></span>' +
      '</div>' +
      '<div class="wb-agent-input"><span class="f-in in-repo on">Ask about this repository…  / for commands</span><span class="f-in in-flow">Ask about Flow canvas…  / for commands</span></div>' +
      '<div class="wb-agent-tools">' +
        '<span class="wb-mode"><span class="f-mode m-plan on">Plan <span aria-hidden="true">▾</span></span><span class="f-mode m-build">Build <span aria-hidden="true">▾</span></span></span>' +
        '<span class="wb-tool-label mono">OpenCode Go / Default</span>' +
        '<span class="wb-send" aria-hidden="true">→</span>' +
      '</div>' +
    '</div>' +
    '<p class="wb-agent-foot mono f-foot"><span class="foot-repo on">OpenCode ACP · read-only · shell/edit/web tools disabled</span><span class="foot-flow">OpenCode ACP · build · edits only in granted workspace · shell/web tools disabled</span></p>' +
  '</aside>';
}

function workbenchHTML() {
  const crumbs = Object.entries(SIDEBAR).map(([id, s]) => '<span class="crumb' + (id === 'system' ? ' on' : '') + '" data-crumb="' + id + '">' + s.crumb + '</span>').join('');
  return '<div id="f-wb" class="workbench" data-theme="dark">' +
    '<div class="wb-top">' +
      '<div class="wb-title">' +
        '<span class="wb-logo" id="f-logo-real">' + LOGO + '</span>' +
        '<span class="wb-name">Lantern</span>' +
        '<span class="wb-repo mono">storyroom</span>' +
        '<span class="wb-crumb mono" id="f-crumb">' + crumbs + '</span>' +
      '</div>' +
      '<div class="wb-top-right">' +
        '<span class="wb-badge mono">Interactive preview</span>' +
        '<div class="wb-theme-toggle" id="f-theme-toggle">' +
          '<span class="theme-thumb" id="f-theme-thumb"></span>' +
          '<button type="button" data-film-theme="dark">Dark</button>' +
          '<button type="button" data-film-theme="light">Light</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="wb-body">' +
      railHTML() +
      '<aside class="wb-side" id="f-side">' + sidebarHTML() + '</aside>' +
      '<div class="wb-stage" id="f-stage">' + stageSystem() + stageFiles() + stageGit() + stageCoverage() + stageFlow() + stageNone() + '</div>' +
      agentHTML() +
    '</div>' +
    shelfHTML() +
  '</div>';
}

const TITLES = {
  1: { k: '01', kt: 'Surfaces', line: words('Every surface is a plugin.', ['plugin.']) },
  2: { k: '02', kt: 'Agent', line: words('Every plugin gets the agent.', ['agent.']) },
  3: { k: '03', kt: 'Yours', line: words('Make your workbench yours.', ['yours.']) },
};

function titlesHTML() {
  return Object.entries(TITLES).map(([n, t]) =>
    '<div class="f-title" data-t="' + n + '">' +
      '<p class="f-kicker mono"><span class="f-kicker-n">' + t.k + '</span> ' + t.kt + '</p>' +
      '<h2 class="f-line">' + t.line + '</h2>' +
    '</div>').join('');
}

function buildFilm() {
  const composer = read('src/composer.css');
  const filmCss = read('src/film.css');
  const bodyTpl = read('src/body.html');
  const filmJs = read('src/film.js');
  const body = bodyTpl
    .replace('<!--TITLES-->', titlesHTML())
    .replace('<!--WB-->', workbenchHTML());
  const html = ['<template>', '<style>', composer, filmCss, '</style>', body, '<script>', filmJs, '</script>', '</template>', ''].join(String.fromCharCode(10));
  fs.writeFileSync(path.join(root, 'compositions/film.html'), html);
  console.log('film.html', html.length, 'bytes');
}
buildFilm();
