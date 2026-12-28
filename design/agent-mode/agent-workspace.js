/* Lantern design study — B′ Agent workspace: light thread rail, pin / order / delete, per-thread Context toggle */
(function () {
  const study = window.LanternStudy || {};
  const inject = study.injectIcons || function () {};
  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  const esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  };
  const NOW = Date.now();
  const MIN = 60000;
  const HOUR = 60 * MIN;

  const HOME = '/Users/marianif';
  const FOLDERS = [
    { path: '/Users/marianif/Developer/lantern', name: 'lantern', branch: 'main', workbench: true },
    { path: '/Users/marianif/Developer/storyroom', name: 'storyroom', branch: 'main' },
    { path: '/Users/marianif/Developer/portfolio', name: 'portfolio', branch: 'main' },
    { path: '/Users/marianif/Desktop', name: 'Desktop', branch: null }
  ];
  const F = { lantern: FOLDERS[0], storyroom: FOLDERS[1], portfolio: FOLDERS[2], desktop: FOLDERS[3] };
  let folders = FOLDERS.slice();

  function seedThreads() {
    return [
      { id: 't2', title: 'Thread rail — pinned & order', folder: F.lantern.path, branch: 'agent-mode/rail', state: 'working', stateLabel: 'Working', time: '2m', pinned: true, pinnedOrder: 0, updatedAt: NOW - 2 * MIN, customOrder: 5, contextOpen: false, contextTab: 'files', surfaces: ['files', 'map'], chips: [{ icon: 'file-code', label: 'Rail list' }], agentTime: '10:38',
        user: 'Make the thread rail lighter: threads only, pinned first, drag to reorder. Deleting should be forgiving.',
        reply: 'On it. I am replacing the plugin groups with a flat thread list, then wiring pin, manual order and undoable delete to the thread store.',
        tools: [['Read', 'app/src/App.tsx', 'rail export'], ['Searched', 'thread order · pinnedAt', '4 matches']],
        footnote: 'Running the rail tests now — changes stay in agent-mode/rail until you review them.' },
      { id: 't1', title: 'Workbench ⇄ Agent toggle', folder: F.lantern.path, branch: 'main', state: 'plan', stateLabel: 'Plan ready', time: 'now', pinned: false, pinnedOrder: 0, updatedAt: NOW, customOrder: 0, contextOpen: true, contextTab: 'flow', surfaces: ['flow', 'map', 'files'], chips: [{ icon: 'layout', label: 'Workbench shell' }, { icon: 'file-code', label: 'AgentPanel.tsx' }], rich: true, subExtra: '3 files to touch' },
      { id: 't4', title: 'Fix markdown table scroll', folder: F.lantern.path, branch: 'main', state: 'done', stateLabel: 'Done', time: '12m', pinned: false, pinnedOrder: 0, updatedAt: NOW - 12 * MIN, customOrder: 1, contextOpen: false, contextTab: 'files', surfaces: ['files', 'map'], chips: [{ icon: 'file-code', label: 'AgentMarkdown.tsx' }], agentTime: '10:31',
        user: 'Tables in the Agent panel overflow the bubble on narrow docks. Make them scroll horizontally without pushing the layout.',
        reply: 'Fixed in AgentMarkdown.tsx: tables now sit in a horizontal scroll container with the hairline border kept inside the bubble. Added a regression case for six columns.',
        footnote: '3 files changed · rendered markdown tests pass.' },
      { id: 't8', title: 'Portfolio copy pass', folder: F.portfolio.path, branch: 'main', state: 'done', stateLabel: 'Done', time: '18m', pinned: false, pinnedOrder: 0, updatedAt: NOW - 18 * MIN, customOrder: 3, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [{ icon: 'file-text', label: 'content/home.md' }], agentTime: '10:24',
        user: 'Tighten the hero and case-study copy so each section leads with the outcome, not the process.',
        reply: 'Rewrote the hero, three case-study intros and the about page. Every section now opens with the result; I kept your tone and left the code samples untouched.',
        footnote: '4 files changed · portfolio repo on main.' },
      { id: 't9', title: 'Export poster stills', folder: F.desktop.path, branch: null, state: 'done', stateLabel: 'Done', time: '45m', pinned: false, pinnedOrder: 0, updatedAt: NOW - 45 * MIN, customOrder: 2, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [{ icon: 'folder', label: 'Desktop/posters' }], agentTime: '10:05',
        user: 'Rename the exported poster stills in Desktop/posters so they sort by scene number.',
        reply: 'Renamed 12 stills to scene-01…scene-12 and checked that no name collides. No git repo here, so nothing was staged.',
        footnote: 'Plain folder thread · no git repository.' },
      { id: 't5', title: 'Context chips · plugin artifacts', folder: F.lantern.path, branch: 'agent-mode/chips', state: 'attention', stateLabel: 'Needs approval', time: '1h', pinned: false, pinnedOrder: 0, updatedAt: NOW - HOUR, customOrder: 4, contextOpen: false, contextTab: 'flow', surfaces: ['flow', 'files', 'map'], chips: [{ icon: 'flow', label: 'Agent mode — layout study' }], agentTime: '09:44', subExtra: '2 files to touch',
        user: 'Let a Flow canvas artifact open in the Context pane instead of the overlay.',
        reply: 'Plan ready — clicking an artifact or context chip opens it in the Context pane on the Flow canvas tab. The overlay stays only for full-screen inspection.',
        footnote: 'Waiting for approval before editing.' },
      { id: 't10', title: 'Notes folder triage', folder: F.desktop.path, branch: null, state: 'idle', stateLabel: 'Idle', time: '3h', pinned: false, pinnedOrder: 0, updatedAt: NOW - 3 * HOUR, customOrder: 5, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [], agentTime: '08:12',
        user: 'Group the loose markdown notes on Desktop into a single notes folder, then list the duplicates.',
        reply: 'Not started yet — say the word and I will propose a grouping first, then move files only after you approve.',
        footnote: 'Draft thread in a plain folder.' },
      { id: 't6', title: 'Film score sync check', folder: F.storyroom.path, branch: 'main', state: 'done', stateLabel: 'Done', time: 'Yesterday', pinned: false, pinnedOrder: 0, updatedAt: NOW - 26 * HOUR, customOrder: 6, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [{ icon: 'file-text', label: 'scripts/score.py' }], agentTime: '18:20',
        user: 'Check that the end-card resolve lands on the 24.0 s bar without clipping the last chord.',
        reply: 'Checked: the resolve peaks at 24.02 s and the tail decays before 26.4 s; the hero cut fades the riser over 0.55 s.',
        footnote: 'No files changed.' },
      { id: 't7', title: 'Narration prompt cleanup', folder: F.storyroom.path, branch: 'main', state: 'idle', stateLabel: 'Idle', time: 'Mon', pinned: false, pinnedOrder: 0, updatedAt: NOW - 72 * HOUR, customOrder: 7, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [], agentTime: '09:05',
        user: 'Tighten the narration prompt so it stops inventing chapter titles.',
        reply: 'Not started yet — say the word and I will propose a shorter prompt with a strict title schema.',
        footnote: 'Draft thread.' },
      { id: 't11', title: 'Old timeline spike', folder: F.storyroom.path, branch: 'main', state: 'done', stateLabel: 'Done', time: '5d', archived: true, updatedAt: NOW - 5 * 24 * HOUR, pinned: false, pinnedOrder: 0, customOrder: 8, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [], agentTime: 'Sep 12',
        user: 'Sketch a rough timeline view for the early storyroom cut so we can judge whether it is worth building.',
        reply: 'The spike is in the archive branch. It answered the question — we kept the simpler list instead.',
        footnote: 'Archived study · kept for reference.' }
    ];
  }

  let threads = seedThreads();
  let activeId = 't1';
  let renderedThreadId = null;
  let sortMode = 'recent';
  let query = '';
  let queryRaw = '';
  let editingId = null;
  let dragId = null;
  let dragBlocked = false;
  let menuThreadId = null;
  let openMenuType = null;
  let rowMenuAnchor = null;
  let undoState = null;
  let filter = { mode: 'all', folder: null };
  let agentFolderPath = F.lantern.path;

  const SORT_LABELS = { recent: 'Recent', custom: 'Custom', az: 'A–Z' };
  const SORT_OPTIONS = [['recent', 'Recent'], ['custom', 'Custom'], ['az', 'A–Z']];
  const TAB_DEF = { flow: { label: 'Flow canvas', icon: 'flow' }, map: { label: 'System map', icon: 'map' }, files: { label: 'Files', icon: 'file-code' } };
  const FOOT = { flow: ['Flow canvas · live plugin surface', 'HTML artifact · sandboxed plugin origin'], map: ['System map · read-only from the Trail code map', 'Flow canvas installed'], files: ['Files · app/src/App.tsx', 'Working tree · +184 −22'] };

  const railScroll = $('#rail-scroll');
  const railTotal = $('#rail-total');
  const railSearch = $('#rail-search');
  const searchToggle = $('#search-toggle');
  const searchInput = $('#thread-search-input');
  const searchClear = $('#search-clear');
  const newThreadBtn = $('#new-thread');
  const undoToast = $('#undo-toast');
  const undoText = $('#undo-text');
  const undoBtn = $('#undo-btn');
  const workspace = $('#context-workspace');
  const threadTitleEl = $('#thread-title');
  const threadSubEl = $('#thread-sub');
  const threadMount = $('#thread-mount');
  const threadScroll = $('#thread-scroll');
  const topCrumb = $('#top-thread-crumb');
  const composerChips = $('#composer-chips');
  const hintText = $('#composer-hint-text');
  const contextToggle = $('#context-toggle');
  const contextPane = $('#context-pane');
  const contextTabs = $('#context-tabs');
  const contextBody = $('#context-body');
  const contextClose = $('#context-close');
  const contextExpand = $('#context-expand');
  const contextFootLabel = $('.split-foot [data-foot-label]');
  const contextFootMeta = $('.split-foot [data-foot-meta]');
  const rowMenu = $('#row-menu');
  const sortMenu = $('#sort-menu');
  const filterMenu = $('#filter-menu');
  const folderMenu = $('#folder-menu');
  const folderFilterBtn = $('#folder-filter-btn');
  const folderFilterLabel = $('#folder-filter-label');
  const agentFolderBtn = $('#agent-folder-btn');
  const agentFolderName = $('#agent-folder-name');
  const agentFolderPathEl = $('#agent-folder-path');
  const threadMore = $('#thread-more');
  const composerInput = $('[data-composer]');
  const sendBtn = $('.composer-wrap .send-btn');

  function findThread(id) {
    for (let i = 0; i < threads.length; i++) if (threads[i].id === id) return threads[i];
    return null;
  }
  function activeThread() { return findThread(activeId); }
  function findFolder(path) {
    for (let i = 0; i < folders.length; i++) if (folders[i].path === path) return folders[i];
    return null;
  }
  function folderFor(t) {
    if (!t) return findFolder(agentFolderPath) || { path: agentFolderPath, name: 'Folder', branch: null };
    return findFolder(t.folder) || { path: t.folder || '', name: t.folder || 'Folder', branch: t.branch || null };
  }
  function activeCount() { return threads.filter(function (t) { return !t.archived; }).length; }
  function archivedCount() { return threads.filter(function (t) { return t.archived; }).length; }
  function folderCount(path) { return threads.filter(function (t) { return !t.archived && t.folder === path; }).length; }
  function inFilter(t) {
    if (filter.mode === 'archived') return !!t.archived;
    if (t.archived) return false;
    return filter.mode === 'folder' ? t.folder === filter.folder : true;
  }
  function viewThreads() { return threads.filter(inFilter); }
  function sortedPinned() {
    if (filter.mode === 'archived') return [];
    return viewThreads().filter(function (t) { return t.pinned; }).sort(function (a, b) { return a.pinnedOrder - b.pinnedOrder; });
  }
  function sortedUnpinned() {
    const arr = viewThreads().filter(function (t) { return !t.pinned; });
    if (filter.mode === 'archived') { arr.sort(function (a, b) { return b.updatedAt - a.updatedAt; }); return arr; }
    if (sortMode === 'recent') arr.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    else if (sortMode === 'custom') arr.sort(function (a, b) { return a.customOrder - b.customOrder; });
    else arr.sort(function (a, b) { return a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }); });
    return arr;
  }
  function orderedAll() { return sortedPinned().concat(sortedUnpinned()); }
  function matches(t) {
    if (!query) return true;
    const f = folderFor(t);
    const text = [t.title, f.name, f.path, t.branch || '', t.stateLabel, t.archived ? 'archived' : ''].join(' ').toLowerCase();
    return text.indexOf(query) !== -1;
  }
  function resetComposer() {
    if (composerInput) { composerInput.value = ''; composerInput.dispatchEvent(new Event('input', { bubbles: true })); }
  }

  function stateMarkup(t) {
    if (t.state === 'working') return `<span class="state working"><span class="spin sm"></span>${esc(t.stateLabel)}</span>`;
    if (t.state === 'attention') return `<span class="state attention"><span class="dot amber"></span>${esc(t.stateLabel)}</span>`;
    if (t.state === 'plan') return `<span class="state blue"><span class="dot blue"></span>${esc(t.stateLabel)}</span>`;
    if (t.state === 'done') return `<span class="state done"><span data-icon="check" class="xs"></span>${esc(t.stateLabel)}</span>`;
    return `<span class="state"><span class="dot"></span>${esc(t.stateLabel)}</span>`;
  }
  function scopeMarkup(t) {
    const f = folderFor(t);
    const branchPart = t.branch ? `<span class="scope-slash">/</span><span class="mono">${esc(t.branch)}</span>` : '';
    if (filter.mode === 'archived' || t.archived) {
      return `<span class="thread-scope"><span class="mono">${esc(f.name)}</span>${branchPart}</span>`;
    }
    return `<span class="thread-scope"><button type="button" class="thread-folder-link mono" data-filter-folder="${esc(t.folder)}" title="Filter threads by ${esc(f.name)}">${esc(f.name)}</button>${branchPart}</span>`;
  }

  function rowHtml(t) {
    const active = t.id === activeId;
    const editing = t.id === editingId;
    const archivedView = filter.mode === 'archived' || !!t.archived;
    const titleHtml = editing
      ? `<input class="rename-input" data-rename-input data-id="${t.id}" value="${esc(t.title)}" aria-label="Thread name">`
      : `<span class="thread-title" title="${esc(t.title)}">${esc(t.title)}</span>`;
    const canDrag = !query && !editing && filter.mode !== 'archived';
    const pinBtn = archivedView ? '' : `<button class="row-action pin-btn${t.pinned ? ' active' : ''}" type="button" data-action="pin" data-id="${t.id}" aria-label="${t.pinned ? 'Unpin thread' : 'Pin thread'}" title="${t.pinned ? 'Unpin' : 'Pin to top'}"><span data-icon="pin" class="sm"></span></button>`;
    return `<div class="thread-item${active ? ' active' : ''}${editing ? ' editing' : ''}${archivedView ? ' archived' : ''}" role="button" tabindex="0" data-id="${t.id}" data-pinned="${t.pinned ? '1' : '0'}"${active ? ' aria-current="true"' : ''} draggable="${canDrag ? 'true' : 'false'}">
      <span class="drag-handle" title="Drag to reorder" aria-hidden="true"><span data-icon="grip" class="sm"></span></span>
      <span class="thread-body">
        <span class="thread-top">${titleHtml}<span class="thread-time">${esc(t.time)}</span></span>
        <span class="thread-meta">${stateMarkup(t)}<span class="meta-sep">·</span>${scopeMarkup(t)}</span>
      </span>
      <span class="thread-actions">
        ${pinBtn}
        <button class="row-action" type="button" data-action="menu" data-id="${t.id}" aria-label="Thread actions" aria-haspopup="menu"><span data-icon="more" class="sm"></span></button>
      </span>
    </div>`;
  }

  function sectionHtml(kind, label, items, withSort) {
    const sortBtn = withSort ? `<button class="sort-btn" id="sort-btn" type="button" aria-haspopup="menu" aria-expanded="${openMenuType === 'sort' ? 'true' : 'false'}" title="Sort threads"><span data-icon="sort" class="xs"></span><span>${SORT_LABELS[sortMode]}</span><span data-icon="chevron-down" class="xs"></span></button>` : '';
    return `<section class="thread-section" data-section="${kind}">
      <div class="section-head"><span class="section-label">${label}</span><span class="section-count">${items.length}</span>${sortBtn}</div>
      <div class="thread-list" role="list">${items.map(rowHtml).join('')}</div>
    </section>`;
  }

  function railEmptyHtml() {
    const anyActive = threads.some(function (t) { return !t.archived; });
    if (query) {
      return `<div class="rail-empty"><span class="re-icon"><span data-icon="search" class="md"></span></span><b>No threads match</b><span>Nothing for “${esc(queryRaw)}”. Try a folder, a title or a state.</span><button class="btn sm" type="button" data-clear-search-inline>Clear search</button></div>`;
    }
    if (filter.mode === 'archived') {
      return `<div class="rail-empty"><span class="re-icon"><span data-icon="archive" class="md"></span></span><b>No archived threads</b><span>Threads you archive land here — restore them or delete them permanently.</span><button class="btn sm" type="button" data-clear-filter-inline>Back to all threads</button></div>`;
    }
    if (filter.mode === 'folder') {
      const f = folderFor({ folder: filter.folder });
      return `<div class="rail-empty"><span class="re-icon"><span data-icon="folder" class="md"></span></span><b>No threads in ${esc(f.name)}</b><span>Nothing here yet. Start a thread in this folder, or clear the filter.</span><button class="btn sm" type="button" data-clear-filter-inline>Show all folders</button></div>`;
    }
    if (!anyActive) {
      return `<div class="rail-empty"><span class="re-icon"><span data-icon="message" class="md"></span></span><b>No threads yet</b><span>Start a thread and it will show up here — saved locally.</span><button class="btn sm" type="button" data-new-thread-inline><span data-icon="plus" class="sm"></span>New thread</button></div>`;
    }
    return `<div class="rail-empty"><span class="re-icon"><span data-icon="message" class="md"></span></span><b>No threads here</b><span>Start a thread in this folder, or clear the filter.</span><button class="btn sm" type="button" data-clear-filter-inline>Show all folders</button></div>`;
  }

  function renderFilterButton() {
    const label = filter.mode === 'archived' ? 'Archived' : filter.mode === 'folder' ? (findFolder(filter.folder) || { name: 'Folder' }).name : 'All folders';
    folderFilterLabel.textContent = label;
    folderFilterBtn.classList.toggle('is-filtered', filter.mode !== 'all');
    folderFilterBtn.title = filter.mode === 'archived' ? 'Showing archived threads' : filter.mode === 'folder' ? 'Showing threads in ' + filter.folder : 'Filter threads by folder';
  }

  function renderRail() {
    const st = railScroll.scrollTop;
    const base = viewThreads();
    const filtered = base.filter(matches);
    const pinned = sortedPinned().filter(matches);
    const unpinned = sortedUnpinned().filter(matches);
    railTotal.textContent = query ? filtered.length + '/' + base.length : String(base.length);
    renderFilterButton();
    let html = '';
    if (!filtered.length) html = railEmptyHtml();
    else if (filter.mode === 'archived') html = sectionHtml('archived', 'Archived', filtered, false);
    else {
      if (pinned.length) html += sectionHtml('pinned', 'Pinned', pinned, false);
      if (unpinned.length) html += sectionHtml('recent', 'Recent', unpinned, true);
    }
    railScroll.innerHTML = html;
    inject(railScroll);
    railScroll.scrollTop = st;
    if (editingId) {
      const input = railScroll.querySelector('[data-rename-input]');
      if (input) { input.focus(); input.select(); }
    }
  }

  function renderHeader(t) {
    if (!t) {
      threadTitleEl.textContent = 'Threads'; threadTitleEl.removeAttribute('title');
      threadSubEl.innerHTML = '<span>No thread selected</span>';
      topCrumb.textContent = 'Threads';
      contextToggle.disabled = true; contextToggle.classList.remove('active'); contextToggle.setAttribute('aria-expanded', 'false');
      return;
    }
    threadTitleEl.textContent = t.title; threadTitleEl.title = t.title;
    topCrumb.textContent = t.title;
    const f = folderFor(t);
    let sub = `<span class="folder-scope"><span data-icon="folder" class="xs"></span>${esc(f.name)}</span>`;
    if (t.branch) sub += `<span class="sep">/</span><span class="branch">${esc(t.branch)}</span>`;
    sub += `<span class="sep">/</span>${stateMarkup(t)}`;
    if (t.archived) sub += `<span class="sep">·</span><span class="archived-tag"><span data-icon="archive" class="xs"></span>Archived</span>`;
    if (t.subExtra) sub += `<span class="sep">·</span><span>${esc(t.subExtra)}</span>`;
    threadSubEl.innerHTML = sub;
    inject(threadSubEl);
    contextToggle.disabled = false;
    contextToggle.classList.toggle('active', !!t.contextOpen);
    contextToggle.setAttribute('aria-expanded', t.contextOpen ? 'true' : 'false');
    contextToggle.setAttribute('aria-label', (t.contextOpen ? 'Close' : 'Open') + ' reference context');
    contextToggle.title = (t.contextOpen ? 'Hide' : 'Show') + ' reference context';
  }

  function t1Html(t) {
    const approved = !!t.approved;
    const planBadge = approved ? '<span class="badge green" data-approved-badge>Approved</span>' : '<span class="badge blue" data-approved-badge>Ready</span>';
    const planButtons = approved
      ? '<button class="btn sm primary" type="button" data-approve disabled><span data-icon="check" class="sm"></span>Approved</button>'
      : '<button class="btn sm ghost" type="button" data-focus-composer>Adjust</button><button class="btn sm primary" type="button" data-approve><span data-icon="check" class="sm"></span>Approve &amp; build</button>';
    return `<div class="day-divider"><span>Today</span></div>
      <div class="msg-user">
        <div class="bubble"><p>Add a mode toggle in the top bar: <code>Workbench</code> stays the IDE, <code>Agent</code> becomes a thread-first workspace. Threads keep running when I switch, and plugin artifacts stay attached.</p></div>
        <div class="msg-actions"><button class="msg-action" type="button" aria-label="Copy message"><span data-icon="copy" class="sm"></span></button></div>
      </div>
      <div class="msg-assistant">
        <div class="msg-who"><span class="avatar"><span data-icon="sparkles" class="xs"></span></span><span class="who-name">Lantern agent</span><span class="who-tag">OpenCode</span><span>10:42</span></div>
        <div class="body"><p>I read the shell and the Agent dock. The toggle is presentation only — <strong>threads become the shared unit</strong> under both modes.</p></div>
        <div class="tool-group">
          <button class="tool-summary" type="button" data-tool-toggle aria-expanded="false"><span data-icon="layers" class="sm"></span><span class="t-label">3 steps</span><span class="t-sum">· shell, history store, plugin host</span><span class="chev"><span data-icon="chevron-right" class="sm"></span></span></button>
          <div class="tool-body"><div class="tool-body-inner">
            <div class="tool-row"><span class="t-icon"><span data-icon="file-text" class="sm"></span></span><span class="t-name">Read</span><code>app/src/App.tsx</code><span class="t-meta">142 lines <span data-icon="check" class="sm"></span></span></div>
            <div class="tool-row"><span class="t-icon"><span data-icon="search" class="sm"></span></span><span class="t-name">Searched</span><code>agent threads · history store</code><span class="t-meta">6 matches <span data-icon="check" class="sm"></span></span></div>
            <div class="tool-row"><span class="t-icon"><span data-icon="layers" class="sm"></span></span><span class="t-name">Read</span><code>app/src/model/pluginUi.ts</code><span class="t-meta">context bridge <span data-icon="check" class="sm"></span></span></div>
          </div></div>
        </div>
        <div class="body"><p>Here is the plan. A small <strong>thread store</strong> owns ACP session, context and status; both layouts are views over it.</p></div>
        <div class="card plan-card${approved ? ' is-approved' : ''}">
          <div class="card-head">
            <span class="card-icon blue"><span data-icon="clipboard" class="md"></span></span>
            <div><div class="card-title">Plan · Workbench ⇄ Agent</div><div class="card-sub">4 steps · 3 files · ${approved ? 'approved · building in agent-mode/evidence' : 'read-only until approved'}</div></div>
            ${planBadge}
          </div>
          <div class="plan-steps">
            <div class="plan-step"><span class="plan-num">1</span><div><div class="plan-step-title">Extract a thread store from AgentPanel</div><div class="plan-step-desc">Lift conversation state, session and status above the view.</div></div></div>
            <div class="plan-step"><span class="plan-num">2</span><div><div class="plan-step-title">Add the Workbench ⇄ Agent layout mode</div><div class="plan-step-desc">Shell-level top-bar switch; both layouts share one store.</div></div></div>
            <div class="plan-step"><span class="plan-num">3</span><div><div class="plan-step-title">Build the light thread rail</div><div class="plan-step-desc">Threads only: pin, manual order, rename, search and undoable delete.</div></div></div>
            <div class="plan-step"><span class="plan-num">4</span><div><div class="plan-step-title">Make Context a per-thread toggle</div><div class="plan-step-desc">Flow canvas, System map and Files open on the right; the choice is remembered.</div></div></div>
          </div>
          <div class="plan-foot">
            <span class="plan-note"><span data-icon="info" class="sm"></span><span data-approved-note>${approved ? 'Approved · worktree agent-mode/evidence queued' : 'Read-only until approved'}</span></span>
            ${planButtons}
          </div>
        </div>
        <div class="body"><p>The Flow canvas board is attached to this thread. Flip <strong>Context</strong> in the header to keep it beside the conversation — or open it right here.</p></div>
        <div class="msg-attachments">
          <button class="ref-pill" type="button" data-open-context="flow"><span class="ref-ico"><span data-icon="flow" class="sm"></span></span><span class="ref-text"><span class="ref-name">Agent mode — layout study</span><span class="ref-meta">Flow canvas artifact · 3 candidates</span></span><span class="ref-action">Open in Context <span data-icon="arrow-up-right" class="xs"></span></span></button>
        </div>
        <div class="msg-foot"><span class="msg-time">10:43</span><button class="msg-action" type="button" aria-label="Copy reply"><span data-icon="copy" class="sm"></span></button></div>
      </div>`;
  }

  function toolsHtml(t) {
    if (!t.tools || !t.tools.length) return '';
    const rows = t.tools.map(function (tool) {
      const ico = tool[0] === 'Searched' ? 'search' : 'file-text';
      return `<div class="tool-row"><span class="t-icon"><span data-icon="${ico}" class="sm"></span></span><span class="t-name">${esc(tool[0])}</span><code>${esc(tool[1])}</code><span class="t-meta">${esc(tool[2])} <span data-icon="check" class="sm"></span></span></div>`;
    }).join('');
    const sum = t.tools.map(function (x) { return x[0].toLowerCase(); }).join(', ');
    return `<div class="tool-group"><button class="tool-summary" type="button" data-tool-toggle aria-expanded="false"><span data-icon="layers" class="sm"></span><span class="t-label">${t.tools.length} steps</span><span class="t-sum">· ${esc(sum)}</span><span class="chev"><span data-icon="chevron-right" class="sm"></span></span></button><div class="tool-body"><div class="tool-body-inner">${rows}</div></div></div>`;
  }

  function genericThreadHtml(t) {
    if (t.isNew) {
      const f = folderFor(t);
      const where = esc(f.name) + (t.branch ? ' · ' + esc(t.branch) : ' · plain folder');
      return `<div class="day-divider"><span>Today</span></div><div class="msg-assistant"><div class="msg-who"><span class="avatar"><span data-icon="sparkles" class="xs"></span></span><span class="who-name">Lantern agent</span><span class="who-tag">OpenCode</span><span>now</span></div><div class="body"><p>New thread in <strong>${where}</strong>. Ask a question, attach a file or describe what should change — edits wait for your approval.</p></div></div>`;
    }
    const footnote = t.footnote ? `<div class="thread-footnote"><span data-icon="info" class="sm"></span><span>${esc(t.footnote)}</span></div>` : '';
    const working = t.state === 'working' ? `<div class="thread-working"><span class="spin sm"></span>Working — this thread keeps running when you switch.</div>` : '';
    const day = (t.time === 'Yesterday' || t.time === 'Mon') ? 'Earlier' : 'Today';
    return `<div class="day-divider"><span>${day}</span></div>
      <div class="msg-user"><div class="bubble"><p>${esc(t.user)}</p></div></div>
      <div class="msg-assistant">
        <div class="msg-who"><span class="avatar"><span data-icon="sparkles" class="xs"></span></span><span class="who-name">Lantern agent</span><span class="who-tag">OpenCode</span><span>${esc(t.agentTime || '10:42')}</span></div>
        <div class="body"><p>${esc(t.reply)}</p></div>
        ${toolsHtml(t)}
        ${working}
        ${footnote}
        <div class="msg-foot"><span class="msg-time">${esc(t.agentTime || '10:43')}</span><button class="msg-action" type="button" aria-label="Copy reply"><span data-icon="copy" class="sm"></span></button></div>
      </div>`;
  }

  function renderThread() {
    const t = activeThread();
    renderHeader(t);
    const st = threadScroll.scrollTop;
    const key = t ? t.id : null;
    const changed = renderedThreadId !== key;
    if (!t) {
      const anyActive = threads.some(function (x) { return !x.archived; });
      const fname = folderFor(null).name;
      threadMount.innerHTML = anyActive
        ? `<div class="thread-empty-pane"><span class="te-ico"><span data-icon="message" class="lg"></span></span><h2>No thread selected</h2><p>Pick a thread in the rail or start a new one in <b>${esc(fname)}</b>.</p><button class="btn primary" type="button" data-new-thread-inline><span data-icon="plus" class="sm"></span>New thread</button></div>`
        : `<div class="thread-empty-pane"><span class="te-ico"><span data-icon="message" class="lg"></span></span><h2>No threads yet</h2><p>Start a thread in <b>${esc(fname)}</b> — it stays in the rail when you switch folders.</p><button class="btn primary" type="button" data-new-thread-inline><span data-icon="plus" class="sm"></span>New thread</button></div>`;
    } else {
      threadMount.innerHTML = t.rich ? t1Html(t) : genericThreadHtml(t);
    }
    inject(threadMount);
    threadMount.classList.remove('thread-enter');
    void threadMount.offsetWidth;
    threadMount.classList.add('thread-enter');
    if (changed) { threadScroll.scrollTop = 0; renderedThreadId = key; } else { threadScroll.scrollTop = st; }
  }

  function hintFor(t) {
    if (!t) return 'OpenCode ACP · read-only until a plan is approved';
    if (t.approved) return 'OpenCode ACP · working in agent-mode/evidence';
    if (t.state === 'working') return 'OpenCode ACP · working in its worktree';
    if (t.state === 'attention') return 'OpenCode ACP · waiting for your approval';
    return 'OpenCode ACP · read-only until a plan is approved';
  }

  function renderComposerChips() {
    const t = activeThread();
    const archived = !!(t && t.archived);
    let html = '';
    if (t && t.chips && t.chips.length) {
      html += t.chips.map(function (chip, i) {
        const remove = archived ? '' : `<button class="ctx-x" type="button" data-remove-chip="${i}" aria-label="Remove context"><span data-icon="x" class="xs"></span></button>`;
        return `<span class="ctx-chip"><span data-icon="${chip.icon || 'file-text'}" class="xs"></span><span class="ctx-label">${esc(chip.label)}</span>${remove}</span>`;
      }).join('');
    }
    if (!archived) html += `<button class="ctx-add" type="button" data-add-context title="Open reference context"><span data-icon="paperclip" class="xs"></span>Add context</button>`;
    composerChips.innerHTML = html;
    inject(composerChips);
    hintText.textContent = archived ? 'Archived thread · read-only · restore from ⋯ to continue' : hintFor(t);
    if (composerInput) {
      composerInput.disabled = archived || !t;
      if (composerInput.disabled) { composerInput.value = ''; composerInput.style.height = 'auto'; }
      composerInput.placeholder = archived ? 'This thread is archived — restore it to continue' : t ? (t.rich ? 'Reply to the plan, or add context…' : 'Reply in this thread…') : 'Pick a thread or start a new one…';
    }
    if (sendBtn) sendBtn.disabled = archived || !t || !composerInput || !composerInput.value.trim();
  }

  function renderFolderSelector() {
    const t = activeThread();
    if (t) agentFolderPath = t.folder;
    const f = findFolder(agentFolderPath) || { name: 'Folder', path: agentFolderPath || '' };
    agentFolderName.textContent = f.name;
    agentFolderPathEl.textContent = f.path;
    agentFolderBtn.title = 'Working folder for new threads: ' + f.path + ' (the workbench repo stays unchanged)';
    agentFolderBtn.classList.toggle('is-idle', !t);
    agentFolderBtn.setAttribute('aria-expanded', openMenuType === 'folder' ? 'true' : 'false');
  }

  function renderContext() {
    const t = activeThread();
    if (!t) {
      workspace.classList.add('is-closed');
      contextPane.setAttribute('aria-hidden', 'true');
      contextTabs.innerHTML = '';
      contextExpand.hidden = true;
      return;
    }
    if (!t.surfaces || !t.surfaces.length) t.surfaces = ['map', 'files'];
    if (t.surfaces.indexOf(t.contextTab) === -1) t.contextTab = t.surfaces[0];
    const open = !!t.contextOpen;
    workspace.classList.toggle('is-closed', !open);
    contextPane.setAttribute('aria-hidden', open ? 'false' : 'true');
    contextTabs.innerHTML = t.surfaces.map(function (key) {
      const def = TAB_DEF[key];
      if (!def) return '';
      const on = key === t.contextTab;
      return `<button class="split-tab${on ? ' active' : ''}" type="button" role="tab" aria-selected="${on ? 'true' : 'false'}" data-pane-tab="${key}"><span data-icon="${def.icon}" class="sm"></span>${def.label}</button>`;
    }).join('');
    inject(contextTabs);
    $$('.split-pane', contextBody).forEach(function (pane) {
      pane.classList.toggle('active', pane.getAttribute('data-pane') === t.contextTab);
    });
    const foot = FOOT[t.contextTab] || FOOT.files;
    if (contextFootLabel) contextFootLabel.textContent = foot[0];
    if (contextFootMeta) contextFootMeta.textContent = foot[1];
    contextExpand.hidden = t.contextTab !== 'flow';
  }

  function updateStatusbar() {
    const active = threads.filter(function (t) { return !t.archived; });
    const running = active.filter(function (t) { return t.state === 'working'; }).length;
    const needs = active.filter(function (t) { return t.state === 'attention'; }).length;
    const runWrap = $('#stat-running');
    const needsWrap = $('#stat-needs');
    const runText = $('#stat-running-text');
    const needsText = $('#stat-needs-text');
    const threadsText = $('#stat-threads');
    if (runWrap) { runWrap.hidden = running === 0; if (runText) runText.textContent = running + ' running'; }
    if (needsWrap) { needsWrap.hidden = needs === 0; if (needsText) needsText.textContent = needs + (needs === 1 ? ' needs you' : ' need you'); }
    if (threadsText) threadsText.textContent = active.length + (active.length === 1 ? ' thread' : ' threads');
  }

  function renderAll() {
    renderFolderSelector();
    renderRail();
    renderThread();
    renderContext();
    renderComposerChips();
    updateStatusbar();
  }

  /* ---------- thread selection + rename ---------- */
  function selectThread(id) {
    const t = findThread(id);
    if (!t) return;
    if (editingId) {
      const input = railScroll.querySelector('[data-rename-input]');
      if (input) commitRename(editingId, input.value, true);
      else editingId = null;
    }
    closeMenus();
    if (activeId === id) return;
    activeId = id;
    agentFolderPath = t.folder;
    resetComposer();
    renderAll();
  }

  function commitRename(id, value, quiet) {
    if (editingId !== id) return;
    const t = findThread(id);
    const v = String(value == null ? '' : value).trim();
    editingId = null;
    if (t && v) t.title = v;
    const row = railScroll.querySelector('.thread-item[data-id="' + id + '"]');
    if (row) {
      const input = row.querySelector('[data-rename-input]');
      if (input && t) {
        const span = document.createElement('span');
        span.className = 'thread-title';
        span.title = t.title;
        span.textContent = t.title;
        input.parentNode.replaceChild(span, input);
      }
      row.classList.remove('editing');
      row.setAttribute('draggable', (!query && filter.mode !== 'archived') ? 'true' : 'false');
    }
    if (t && t.id === activeId) {
      threadTitleEl.textContent = t.title; threadTitleEl.title = t.title;
      topCrumb.textContent = t.title;
    }
    if (quiet) return;
  }

  /* ---------- pin / reorder / sort ---------- */
  function togglePin(id) {
    const t = findThread(id);
    if (!t || t.archived) return;
    if (!t.pinned) {
      const maxOrder = threads.filter(function (x) { return !x.archived && x.pinned; }).reduce(function (m, x) { return Math.max(m, x.pinnedOrder); }, -1);
      t.pinned = true; t.pinnedOrder = maxOrder + 1;
    } else {
      t.pinned = false;
      if (sortMode === 'custom') {
        const minOrder = threads.filter(function (x) { return !x.archived && !x.pinned && x.id !== id; }).reduce(function (m, x) { return Math.min(m, x.customOrder); }, 0);
        t.customOrder = minOrder - 1;
      }
    }
    renderRail();
  }

  function compareUnpinned(a, b, mode) {
    if (mode === 'custom') return a.customOrder - b.customOrder;
    if (mode === 'az') return a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
    return b.updatedAt - a.updatedAt;
  }

  function reorderUnpinnedVisible(mutate) {
    if (filter.mode === 'archived') return false;
    const all = threads.filter(function (t) { return !t.archived && !t.pinned; }).sort(function (a, b) { return compareUnpinned(a, b, sortMode); });
    if (!all.length) return false;
    if (sortMode !== 'custom') all.forEach(function (t, i) { t.customOrder = i; });
    const visible = all.filter(inFilter).map(function (t) { return t.id; });
    const moved = mutate(visible.slice());
    if (!moved) return false;
    let vi = 0;
    const merged = all.map(function (t) { return inFilter(t) ? findThread(moved[vi++]) : t; });
    merged.forEach(function (t, i) { if (t) t.customOrder = i; });
    sortMode = 'custom';
    return true;
  }

  function moveThreadInSection(id, dir) {
    const t = findThread(id);
    if (!t || t.archived || filter.mode === 'archived') return;
    if (t.pinned) {
      const visible = sortedPinned();
      const i = visible.indexOf(t); const j = i + dir;
      if (i < 0 || j < 0 || j >= visible.length) return;
      const other = visible[j];
      const swap = t.pinnedOrder; t.pinnedOrder = other.pinnedOrder; other.pinnedOrder = swap;
    } else {
      reorderUnpinnedVisible(function (ids) {
        const idx = ids.indexOf(id); const to = idx + dir;
        if (idx < 0 || to < 0 || to >= ids.length) return null;
        ids.splice(idx, 1); ids.splice(to, 0, id);
        return ids;
      });
    }
  }

  function moveInArray(arr, fromId, targetId, before) {
    const from = arr.indexOf(fromId);
    if (from < 0) return;
    arr.splice(from, 1);
    let target = arr.indexOf(targetId);
    if (target < 0) target = arr.length - 1;
    if (!before) target += 1;
    arr.splice(target, 0, fromId);
  }

  function reorderThread(fromId, targetId, before) {
    if (!fromId || !targetId || fromId === targetId) return;
    const a = findThread(fromId); const b = findThread(targetId);
    if (!a || !b || a.pinned !== b.pinned || a.archived || b.archived || filter.mode === 'archived') return;
    if (a.pinned) {
      const visible = sortedPinned().map(function (x) { return x.id; });
      moveInArray(visible, fromId, targetId, before);
      const visibleSet = {};
      visible.forEach(function (id) { visibleSet[id] = true; });
      const allPinned = threads.filter(function (x) { return !x.archived && x.pinned; }).sort(function (p1, p2) { return p1.pinnedOrder - p2.pinnedOrder; });
      const slots = allPinned.filter(function (x) { return visibleSet[x.id]; }).map(function (x) { return x.pinnedOrder; });
      visible.forEach(function (id, i) { const t = findThread(id); if (t) t.pinnedOrder = slots[i]; });
    } else {
      reorderUnpinnedVisible(function (ids) { moveInArray(ids, fromId, targetId, before); return ids; });
    }
    renderRail();
  }

  /* ---------- menus ---------- */
  function closeMenus() {
    rowMenu.hidden = true; sortMenu.hidden = true; filterMenu.hidden = true; folderMenu.hidden = true;
    rowMenu.innerHTML = ''; sortMenu.innerHTML = ''; filterMenu.innerHTML = ''; folderMenu.innerHTML = '';
    if (menuThreadId) {
      const r = railScroll.querySelector('.thread-item[data-id="' + menuThreadId + '"]');
      if (r) r.classList.remove('menu-open');
    }
    const sb = railScroll.querySelector('.sort-btn');
    if (sb) sb.setAttribute('aria-expanded', 'false');
    if (folderFilterBtn) folderFilterBtn.setAttribute('aria-expanded', 'false');
    if (agentFolderBtn) agentFolderBtn.setAttribute('aria-expanded', 'false');
    menuThreadId = null; openMenuType = null; rowMenuAnchor = null;
  }

  function positionMenu(menu, rect, align) {
    menu.hidden = false;
    const mw = menu.offsetWidth; const mh = menu.offsetHeight;
    let left = align === 'right' ? rect.right - mw : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - mw - 8));
    let top = rect.bottom + 5;
    if (top + mh > window.innerHeight - 34) top = rect.top - mh - 5;
    top = Math.max(8, top);
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
  }

  function menuItem(action, label, icon, disabled, danger) {
    return `<button class="menu-item${danger ? ' danger' : ''}" type="button" role="menuitem" data-menu-action="${action}"${disabled ? ' disabled' : ''}><span data-icon="${icon}" class="sm"></span><span class="mi-label">${label}</span></button>`;
  }

  function rowMenuHtml(t) {
    if (!t) return '';
    if (filter.mode === 'archived' || t.archived) {
      return menuItem('unarchive', 'Restore to active', 'archive-restore', false, false) +
        menuItem('rename', 'Rename', 'pencil', false, false) +
        '<div class="menu-sep"></div>' +
        menuItem('delete', 'Delete permanently', 'trash', false, true);
    }
    const list = (t.pinned ? sortedPinned() : sortedUnpinned()).map(function (x) { return x.id; });
    const idx = list.indexOf(t.id);
    return menuItem('pin', t.pinned ? 'Unpin' : 'Pin to top', 'pin', false, false) +
      menuItem('rename', 'Rename', 'pencil', false, false) +
      menuItem('up', 'Move up', 'arrow-up', idx <= 0, false) +
      menuItem('down', 'Move down', 'arrow-down', idx < 0 || idx >= list.length - 1, false) +
      '<div class="menu-sep"></div>' +
      menuItem('archive', t.state === 'working' ? 'Stop &amp; archive…' : 'Archive', 'archive', false, false) +
      menuItem('delete', t.state === 'working' ? 'Stop &amp; delete…' : 'Delete thread', 'trash', false, true);
  }

  function openRowMenu(anchor, id) {
    const t = findThread(id);
    if (!t) return;
    const rect = anchor.getBoundingClientRect();
    closeMenus();
    menuThreadId = id; openMenuType = 'row'; rowMenuAnchor = rect;
    const row = railScroll.querySelector('.thread-item[data-id="' + id + '"]');
    if (row) row.classList.add('menu-open');
    rowMenu.innerHTML = rowMenuHtml(t);
    inject(rowMenu);
    positionMenu(rowMenu, rect, 'right');
  }

  function toggleRowMenu(anchor, id) {
    if (openMenuType === 'row' && menuThreadId === id) { closeMenus(); return; }
    openRowMenu(anchor, id);
  }

  function showStopConfirm(action) {
    const t = findThread(menuThreadId);
    if (!t) return;
    const verb = action === 'archive' ? 'archive' : 'delete';
    rowMenu.innerHTML = `<div class="menu-note">Stop the running turn and ${verb} this thread?</div><div class="menu-confirm-actions"><button class="menu-item" type="button" role="menuitem" data-menu-action="cancel">Cancel</button><button class="menu-item danger" type="button" role="menuitem" data-menu-action="${verb}-confirm">Stop &amp; ${verb}</button></div>`;
    inject(rowMenu);
    positionMenu(rowMenu, rowMenuAnchor || rowMenu.getBoundingClientRect(), 'right');
  }

  function openSortMenu(anchor) {
    const rect = anchor.getBoundingClientRect();
    closeMenus();
    openMenuType = 'sort';
    sortMenu.innerHTML = SORT_OPTIONS.map(function (opt) {
      const on = sortMode === opt[0];
      return `<button class="menu-item" type="button" role="menuitemradio" aria-checked="${on ? 'true' : 'false'}" data-sort="${opt[0]}"><span class="mi-label">${opt[1]}</span>${on ? '<span data-icon="check" class="sm mi-check"></span>' : ''}</button>`;
    }).join('') + '<div class="menu-sep"></div><div class="menu-note" style="padding:4px 8px 6px;font-size:10.5px;color:var(--text-4);">Pinned threads keep their own order.</div>';
    inject(sortMenu);
    positionMenu(sortMenu, rect, 'right');
    anchor.setAttribute('aria-expanded', 'true');
  }

  function filterRow(value, icon, name, path, count, checked) {
    return `<button class="menu-row" type="button" role="menuitemradio" aria-checked="${checked ? 'true' : 'false'}" data-filter-value="${esc(value)}">
      <span data-icon="${icon}" class="sm"></span>
      <span class="menu-row-main"><span class="menu-row-name">${esc(name)}</span>${path ? `<span class="menu-row-path">${esc(path)}</span>` : ''}</span>
      <span class="menu-row-count">${count}</span>
      ${checked ? '<span data-icon="check" class="sm mi-check"></span>' : ''}
    </button>`;
  }

  function openFilterMenu(anchor) {
    const rect = anchor.getBoundingClientRect();
    closeMenus();
    openMenuType = 'filter';
    let html = '<div class="menu-head"><div class="menu-head-title">Filter threads</div></div>';
    html += filterRow('all', 'layers', 'All folders', '', activeCount(), filter.mode === 'all');
    folders.forEach(function (f) {
      html += filterRow('folder:' + f.path, 'folder', f.name, f.path, folderCount(f.path), filter.mode === 'folder' && filter.folder === f.path);
    });
    html += '<div class="menu-sep"></div>';
    html += filterRow('archived', 'archive', 'Archived', 'Hidden from the active list', archivedCount(), filter.mode === 'archived');
    filterMenu.innerHTML = html;
    inject(filterMenu);
    positionMenu(filterMenu, rect, 'left');
    anchor.setAttribute('aria-expanded', 'true');
  }

  function setFilter(value, preferId) {
    if (value === 'archived') filter = { mode: 'archived', folder: null };
    else if (value.indexOf('folder:') === 0) filter = { mode: 'folder', folder: value.slice(7) };
    else filter = { mode: 'all', folder: null };
    railScroll.scrollTop = 0;
    const visible = viewThreads();
    const preferred = preferId ? findThread(preferId) : null;
    if (preferred && visible.indexOf(preferred) !== -1) {
      if (activeId !== preferred.id) { activeId = preferred.id; agentFolderPath = preferred.folder; resetComposer(); }
    } else if (!activeThread() || visible.indexOf(activeThread()) === -1) {
      const ordered = orderedAll();
      activeId = ordered.length ? ordered[0].id : null;
      const t = activeThread();
      if (t) agentFolderPath = t.folder;
      resetComposer();
    }
    renderAll();
  }

  function folderRowHtml(f, current) {
    const on = f.path === current;
    const count = folderCount(f.path);
    return `<button class="menu-row" type="button" role="menuitemradio" aria-checked="${on ? 'true' : 'false'}" data-folder-path="${esc(f.path)}">
      <span data-icon="folder" class="sm"></span>
      <span class="menu-row-main"><span class="menu-row-name">${esc(f.name)}${f.workbench ? ' <span class="menu-row-tag">workbench</span>' : ''}</span><span class="menu-row-path">${esc(f.path)}</span></span>
      ${count ? `<span class="menu-row-count">${count}</span>` : ''}
      ${on ? '<span data-icon="check" class="sm mi-check"></span>' : ''}
    </button>`;
  }

  function openFolderMenu(anchor) {
    const rect = anchor.getBoundingClientRect();
    closeMenus();
    openMenuType = 'folder';
    const current = activeThread() ? activeThread().folder : agentFolderPath;
    let html = '<div class="menu-head"><div class="menu-head-title">Working folder</div><div class="menu-head-sub">New threads run here. Build edits stay inside this folder; the workbench repo stays unchanged.</div></div>';
    folders.forEach(function (f) { html += folderRowHtml(f, current); });
    html += '<div class="menu-sep"></div><button class="menu-item" type="button" role="menuitem" data-folder-action="choose"><span data-icon="folder-plus" class="sm"></span><span class="mi-label">Choose folder…</span><span class="menu-item-note">picker</span></button>';
    folderMenu.innerHTML = html;
    inject(folderMenu);
    positionMenu(folderMenu, rect, 'left');
    anchor.setAttribute('aria-expanded', 'true');
  }

  function showFolderChooser() {
    const current = activeThread() ? activeThread().folder : agentFolderPath;
    folderMenu.innerHTML = `<div class="menu-head"><div class="menu-head-title">Choose folder</div><div class="menu-head-sub">In the app this opens the native folder picker. In this static study, type a path.</div></div>
      <form class="menu-path-form" data-folder-path-form>
        <input type="text" class="menu-path-input" name="path" value="${esc(current)}" placeholder="/Users/marianif/…" aria-label="Folder path" autocomplete="off" spellcheck="false" data-folder-path-input>
        <div class="menu-confirm-actions"><button type="button" class="menu-item" data-folder-action="cancel">Cancel</button><button type="submit" class="menu-item primary">Use folder</button></div>
      </form>`;
    inject(folderMenu);
    const input = folderMenu.querySelector('[data-folder-path-input]');
    if (input) { input.focus(); input.select(); }
    positionMenu(folderMenu, agentFolderBtn.getBoundingClientRect(), 'left');
  }

  function pickAgentFolder(folder) {
    const f = findFolder(folder.path);
    if (!f) return;
    const t = activeThread();
    agentFolderPath = f.path;
    if (t && !t.archived && !t.isNew && t.folder === f.path) return;
    if (t && t.isNew && !t.archived) {
      t.folder = f.path; t.branch = f.branch || null; t.updatedAt = Date.now();
      return;
    }
    const minCustom = threads.filter(function (x) { return !x.archived && !x.pinned; }).reduce(function (m, x) { return Math.min(m, x.customOrder || 0); }, 0);
    const draft = { id: 't' + Date.now(), title: 'Untitled thread', folder: f.path, branch: f.branch || null, state: 'idle', stateLabel: 'Draft', time: 'now', pinned: false, pinnedOrder: 0, archived: false, updatedAt: Date.now(), customOrder: minCustom - 1, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [], isNew: true };
    threads.push(draft);
    sortMode = 'recent';
    activeId = draft.id;
    editingId = draft.id;
    if (!inFilter(draft)) filter = { mode: 'all', folder: null };
    resetComposer();
  }

  function chooseAgentFolder(path) {
    const f = findFolder(path);
    if (!f) return;
    closeMenus();
    pickAgentFolder(f);
    if (!activeThread() || activeThread().folder !== f.path) return;
    renderAll();
  }

  rowMenu.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-menu-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-menu-action');
    const id = menuThreadId;
    if (action === 'cancel') { closeMenus(); return; }
    if (!id) return;
    const t = findThread(id);
    if (action === 'delete') {
      if (t && t.state === 'working') { showStopConfirm('delete'); return; }
      closeMenus(); deleteThread(id); return;
    }
    if (action === 'delete-confirm') { closeMenus(); deleteThread(id); return; }
    if (action === 'archive') {
      if (t && t.state === 'working') { showStopConfirm('archive'); return; }
      closeMenus(); archiveThread(id); return;
    }
    if (action === 'archive-confirm') { closeMenus(); archiveThread(id); return; }
    if (action === 'unarchive') { closeMenus(); unarchiveThread(id); return; }
    if (action === 'pin') { closeMenus(); togglePin(id); return; }
    if (action === 'rename') { closeMenus(); editingId = id; renderRail(); return; }
    if (action === 'up' || action === 'down') { closeMenus(); moveThreadInSection(id, action === 'up' ? -1 : 1); renderRail(); return; }
  });

  sortMenu.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-sort]');
    if (!btn) return;
    sortMode = btn.getAttribute('data-sort');
    closeMenus();
    renderRail();
  });

  filterMenu.addEventListener('click', function (e) {
    const row = e.target.closest('[data-filter-value]');
    if (!row) return;
    const value = row.getAttribute('data-filter-value');
    closeMenus();
    setFilter(value);
  });

  folderMenu.addEventListener('click', function (e) {
    const row = e.target.closest('[data-folder-path]');
    if (row) { const path = row.getAttribute('data-folder-path'); closeMenus(); chooseAgentFolder(path); return; }
    const action = e.target.closest('[data-folder-action]');
    if (!action) return;
    const kind = action.getAttribute('data-folder-action');
    if (kind === 'choose') { showFolderChooser(); return; }
    if (kind === 'cancel') { closeMenus(); agentFolderBtn.focus(); return; }
  });

  folderMenu.addEventListener('submit', function (e) {
    e.preventDefault();
    const input = folderMenu.querySelector('[data-folder-path-input]');
    if (!input) return;
    let raw = input.value.trim();
    if (raw === '~') raw = HOME;
    else if (raw.indexOf('~/') === 0) raw = HOME + '/' + raw.slice(2);
    raw = raw.replace(/\/+$/, '') || '/';
    if (raw.charAt(0) !== '/') { input.classList.add('invalid'); input.focus(); return; }
    let f = findFolder(raw);
    if (!f) {
      const parts = raw.split('/').filter(Boolean);
      f = { path: raw, name: parts.length ? parts[parts.length - 1] : 'Folder', branch: null };
      folders.push(f);
    }
    closeMenus();
    chooseAgentFolder(f.path);
  });

  folderFilterBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (openMenuType === 'filter') closeMenus(); else openFilterMenu(folderFilterBtn);
  });

  agentFolderBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (openMenuType === 'folder') closeMenus(); else openFolderMenu(agentFolderBtn);
  });

  /* ---------- undo toast + delete / archive ---------- */
  function clearUndoTimer() {
    if (undoState && undoState.timer) clearTimeout(undoState.timer);
  }
  function setUndoIcon(name) {
    const current = $('#undo-icon');
    if (!current) return;
    const fresh = document.createElement('span');
    fresh.className = 'sm';
    fresh.id = 'undo-icon';
    fresh.setAttribute('data-icon', name);
    current.parentNode.replaceChild(fresh, current);
    inject(fresh);
  }
  function showUndo(opts) {
    clearUndoTimer();
    undoState = Object.assign({ timer: null }, opts);
    const verb = opts.kind === 'delete' ? 'Deleted' : opts.kind === 'archive' ? 'Archived' : 'Restored';
    undoText.textContent = verb + ' “' + opts.thread.title + '”';
    setUndoIcon(opts.kind === 'delete' ? 'trash' : opts.kind === 'archive' ? 'archive' : 'archive-restore');
    undoToast.hidden = false;
    undoState.timer = setTimeout(function () { undoState = null; undoToast.hidden = true; }, 7000);
  }

  undoBtn.addEventListener('click', function () {
    if (!undoState) return;
    const state = undoState;
    clearUndoTimer();
    undoState = null;
    undoToast.hidden = true;
    if (state.kind === 'delete') {
      const idx = Math.max(0, Math.min(state.index, threads.length));
      threads.splice(idx, 0, state.thread);
      if (state.wasActive || !activeId) { activeId = state.thread.id; agentFolderPath = state.thread.folder; resetComposer(); }
      renderAll();
      return;
    }
    if (state.kind === 'archive') {
      state.thread.archived = false;
      if (state.wasActive) { activeId = state.thread.id; agentFolderPath = state.thread.folder; resetComposer(); }
      renderAll();
      return;
    }
    if (state.kind === 'unarchive') {
      state.thread.archived = true;
      filter = state.prevFilter || { mode: 'all', folder: null };
      if (activeId === state.thread.id) {
        const ordered = orderedAll();
        activeId = ordered.length ? ordered[0].id : null;
        const t = activeThread();
        if (t) agentFolderPath = t.folder;
        resetComposer();
      }
      renderAll();
    }
  });

  function deleteThread(id) {
    const idx = threads.findIndex(function (x) { return x.id === id; });
    if (idx < 0) return;
    if (editingId === id) editingId = null;
    const orderBefore = orderedAll().map(function (x) { return x.id; });
    const wasActive = activeId === id;
    const removed = threads.splice(idx, 1)[0];
    if (wasActive) {
      const remaining = orderBefore.filter(function (x) { return x !== id; });
      const pos = orderBefore.indexOf(id);
      const nextId = remaining.length ? remaining[Math.min(pos, remaining.length - 1)] : null;
      activeId = nextId;
      const t = activeThread();
      if (t) agentFolderPath = t.folder;
      resetComposer();
    }
    showUndo({ kind: 'delete', thread: removed, index: idx, wasActive: wasActive });
    renderAll();
  }

  function archiveThread(id) {
    const t = findThread(id);
    if (!t || t.archived) return;
    if (editingId === id) editingId = null;
    const orderBefore = orderedAll().map(function (x) { return x.id; });
    const wasActive = activeId === id;
    t.archived = true;
    if (wasActive) {
      const remaining = orderBefore.filter(function (x) { return x !== id; });
      const pos = orderBefore.indexOf(id);
      const nextId = remaining.length ? remaining[Math.min(pos, remaining.length - 1)] : null;
      activeId = nextId;
      const next = activeThread();
      if (next) agentFolderPath = next.folder;
      resetComposer();
    }
    showUndo({ kind: 'archive', thread: t, wasActive: wasActive });
    renderAll();
  }

  function unarchiveThread(id) {
    const t = findThread(id);
    if (!t || !t.archived) return;
    const prevFilter = { mode: filter.mode, folder: filter.folder };
    t.archived = false;
    filter = { mode: 'all', folder: null };
    activeId = t.id;
    agentFolderPath = t.folder;
    resetComposer();
    showUndo({ kind: 'unarchive', thread: t, prevFilter: prevFilter });
    renderAll();
  }

  /* ---------- new thread ---------- */
  function createThread() {
    if (query) clearSearch(true);
    closeMenus();
    clearUndoTimer(); undoState = null; undoToast.hidden = true;
    const f = findFolder(agentFolderPath) || folders[0];
    const minCustom = threads.filter(function (x) { return !x.archived && !x.pinned; }).reduce(function (m, x) { return Math.min(m, x.customOrder || 0); }, 0);
    const t = { id: 't' + Date.now(), title: 'Untitled thread', folder: f.path, branch: f.branch || null, state: 'idle', stateLabel: 'Draft', time: 'now', pinned: false, pinnedOrder: 0, archived: false, updatedAt: Date.now(), customOrder: minCustom - 1, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [], isNew: true };
    threads.push(t);
    sortMode = 'recent';
    activeId = t.id;
    editingId = t.id;
    if (!inFilter(t)) filter = { mode: 'all', folder: null };
    resetComposer();
    renderAll();
  }

  /* ---------- search ---------- */
  function openSearch() {
    railSearch.hidden = false;
    searchToggle.setAttribute('aria-expanded', 'true');
    searchInput.focus();
    searchInput.select();
  }
  function clearSearch(collapse) {
    query = ''; queryRaw = ''; searchInput.value = '';
    if (collapse) {
      railSearch.hidden = true;
      searchToggle.setAttribute('aria-expanded', 'false');
    }
    railScroll.scrollTop = 0;
    renderRail();
  }
  searchToggle.addEventListener('click', function () {
    if (railSearch.hidden) openSearch();
    else { clearSearch(true); searchToggle.focus(); }
  });
  searchInput.addEventListener('input', function () {
    queryRaw = searchInput.value.trim();
    query = queryRaw.toLowerCase();
    railScroll.scrollTop = 0;
    renderRail();
  });
  searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.stopPropagation(); clearSearch(true); searchToggle.focus(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const first = railScroll.querySelector('.thread-item');
      if (first) selectThread(first.getAttribute('data-id'));
    }
  });
  searchClear.addEventListener('click', function () { clearSearch(true); searchToggle.focus(); });
  newThreadBtn.addEventListener('click', createThread);

  /* ---------- rail delegation ---------- */
  railScroll.addEventListener('click', function (e) {
    if (e.target.closest('[data-new-thread-inline]')) { createThread(); return; }
    if (e.target.closest('[data-clear-search-inline]')) { clearSearch(true); searchToggle.focus(); return; }
    if (e.target.closest('[data-clear-filter-inline]')) { setFilter('all'); folderFilterBtn.focus(); return; }
    const folderLink = e.target.closest('[data-filter-folder]');
    if (folderLink) {
      e.preventDefault(); e.stopPropagation();
      const row = folderLink.closest('.thread-item');
      setFilter('folder:' + folderLink.getAttribute('data-filter-folder'), row ? row.getAttribute('data-id') : null);
      return;
    }
    const sortBtn = e.target.closest('.sort-btn');
    if (sortBtn) {
      if (openMenuType === 'sort') closeMenus(); else openSortMenu(sortBtn);
      return;
    }
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      const id = actionBtn.getAttribute('data-id');
      const action = actionBtn.getAttribute('data-action');
      if (action === 'pin') togglePin(id);
      else if (action === 'menu') toggleRowMenu(actionBtn, id);
      return;
    }
    if (e.target.closest('.drag-handle') || e.target.closest('.rename-input')) return;
    const row = e.target.closest('.thread-item');
    if (row) selectThread(row.getAttribute('data-id'));
  });

  railScroll.addEventListener('keydown', function (e) {
    const target = e.target;
    if (target && target.matches && target.matches('[data-rename-input]')) {
      if (e.key === 'Enter') { e.preventDefault(); target.blur(); }
      else if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        const id = target.getAttribute('data-id');
        editingId = null; renderRail();
        const row = railScroll.querySelector('.thread-item[data-id="' + id + '"]');
        if (row) row.focus();
      }
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && target && target.classList && target.classList.contains('thread-item')) {
      e.preventDefault();
      selectThread(target.getAttribute('data-id'));
    }
  });

  railScroll.addEventListener('focusout', function (e) {
    const t = e.target;
    if (t && t.matches && t.matches('[data-rename-input]')) commitRename(t.getAttribute('data-id'), t.value, true);
  });

  railScroll.addEventListener('pointerdown', function (e) {
    dragBlocked = !!(e.target.closest && e.target.closest('button, input, .sort-btn'));
  });

  railScroll.addEventListener('dragstart', function (e) {
    const row = e.target.closest && e.target.closest('.thread-item');
    if (!row || dragBlocked || query || editingId || filter.mode === 'archived') { e.preventDefault(); return; }
    dragId = row.getAttribute('data-id');
    try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); } catch (err) {}
    row.classList.add('dragging');
  });

  railScroll.addEventListener('dragover', function (e) {
    if (!dragId) return;
    const over = e.target.closest && e.target.closest('.thread-item');
    if (!over || over.getAttribute('data-id') === dragId) return;
    const a = findThread(dragId); const b = findThread(over.getAttribute('data-id'));
    if (!a || !b || a.pinned !== b.pinned) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'move'; } catch (err) {}
    $$('.thread-item.drag-over-top, .thread-item.drag-over-bottom', railScroll).forEach(function (el) {
      if (el !== over) el.classList.remove('drag-over-top', 'drag-over-bottom');
    });
    const rect = over.getBoundingClientRect();
    const before = e.clientY < rect.top + rect.height / 2;
    over.classList.toggle('drag-over-top', before);
    over.classList.toggle('drag-over-bottom', !before);
  });

  function cleanupDrag() {
    $$('.thread-item.dragging, .thread-item.drag-over-top, .thread-item.drag-over-bottom', railScroll).forEach(function (el) {
      el.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom');
    });
  }

  railScroll.addEventListener('drop', function (e) {
    if (!dragId) return;
    const over = e.target.closest && e.target.closest('.thread-item');
    if (!over) { dragId = null; cleanupDrag(); return; }
    const before = over.classList.contains('drag-over-top');
    if (!before && !over.classList.contains('drag-over-bottom')) { dragId = null; cleanupDrag(); return; }
    e.preventDefault();
    const from = dragId;
    const targetId = over.getAttribute('data-id');
    dragId = null;
    cleanupDrag();
    reorderThread(from, targetId, before);
  });

  railScroll.addEventListener('dragend', function () { dragId = null; cleanupDrag(); });

  /* ---------- thread content delegation ---------- */
  threadMount.addEventListener('click', function (e) {
    if (e.target.closest('[data-new-thread-inline]')) { createThread(); return; }
    const toggle = e.target.closest('[data-tool-toggle]');
    if (toggle) {
      const g = toggle.closest('.tool-group');
      if (g) { const open = g.classList.toggle('open'); toggle.setAttribute('aria-expanded', open ? 'true' : 'false'); }
      return;
    }
    const approve = e.target.closest('[data-approve]');
    if (approve && !approve.disabled) {
      const t = activeThread();
      if (!t) return;
      t.approved = true; t.state = 'working'; t.stateLabel = 'Working'; t.time = 'now';
      renderAll();
      return;
    }
    if (e.target.closest('[data-focus-composer]')) { if (composerInput) composerInput.focus(); return; }
    const opener = e.target.closest('[data-open-context]');
    if (opener) {
      const key = opener.getAttribute('data-open-context');
      const t = activeThread();
      if (t) {
        if (!t.contextOpen) {
          if (t.surfaces.indexOf(key) !== -1) t.contextTab = key;
          else if (t.surfaces.indexOf(t.contextTab) === -1) t.contextTab = t.surfaces[0] || 'map';
          t.contextOpen = true;
        } else if (t.surfaces.indexOf(key) !== -1) {
          t.contextTab = key;
        }
        renderHeader(t); renderContext();
      }
    }
  });

  /* ---------- composer chips ---------- */
  composerChips.addEventListener('click', function (e) {
    const rm = e.target.closest('[data-remove-chip]');
    if (rm) {
      const t = activeThread();
      if (!t) return;
      const idx = parseInt(rm.getAttribute('data-remove-chip'), 10);
      if (!isNaN(idx)) { t.chips.splice(idx, 1); renderComposerChips(); }
      return;
    }
    if (e.target.closest('[data-add-context]')) {
      const t = activeThread();
      if (!t) return;
      if (!t.contextOpen) {
        if (t.surfaces.indexOf(t.contextTab) === -1) t.contextTab = t.surfaces[0] || 'map';
        t.contextOpen = true;
        renderHeader(t); renderContext();
      }
      const firstTab = contextTabs.querySelector('.split-tab');
      if (firstTab) firstTab.focus();
    }
  });

  /* ---------- context pane ---------- */
  contextTabs.addEventListener('click', function (e) {
    const tab = e.target.closest('[data-pane-tab]');
    if (!tab) return;
    const t = activeThread();
    if (!t) return;
    t.contextTab = tab.getAttribute('data-pane-tab');
    renderContext();
  });
  contextClose.addEventListener('click', function () {
    const t = activeThread();
    if (!t) return;
    t.contextOpen = false;
    renderHeader(t); renderContext();
    contextToggle.focus();
  });
  contextToggle.addEventListener('click', function () {
    const t = activeThread();
    if (!t) return;
    if (!t.contextOpen) {
      if (t.surfaces.indexOf(t.contextTab) === -1) t.contextTab = t.surfaces[0] || 'map';
      t.contextOpen = true;
    } else {
      t.contextOpen = false;
    }
    renderHeader(t); renderContext();
  });
  threadMore.addEventListener('click', function () {
    if (!activeId) return;
    toggleRowMenu(threadMore, activeId);
  });

  /* ---------- global close / keyboard ---------- */
  document.addEventListener('pointerdown', function (e) {
    if (!openMenuType) return;
    const target = e.target;
    if (target.closest && (target.closest('.floating-menu') || target.closest('.sort-btn') || target.closest('#thread-more') || target.closest('[data-action="menu"]') || target.closest('#folder-filter-btn') || target.closest('#agent-folder-btn'))) return;
    closeMenus();
  }, true);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && openMenuType) { closeMenus(); return; }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag !== 'input' && tag !== 'textarea') { e.preventDefault(); openSearch(); }
    }
  });

  window.addEventListener('resize', function () { if (openMenuType) closeMenus(); });

  renderAll();
})();
