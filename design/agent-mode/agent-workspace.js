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

  function seedThreads() {
    return [
      { id: 't2', title: 'Thread rail — pinned & order', repo: 'lantern', branch: 'agent-mode/rail', state: 'working', stateLabel: 'Working', time: '2m', pinned: true, pinnedOrder: 0, updatedAt: NOW - 2 * MIN, customOrder: 5, contextOpen: false, contextTab: 'files', surfaces: ['files', 'map'], chips: [{ icon: 'file-code', label: 'Rail list' }], agentTime: '10:38',
        user: 'Make the thread rail lighter: threads only, pinned first, drag to reorder. Deleting should be forgiving.',
        reply: 'On it. I am replacing the plugin groups with a flat thread list, then wiring pin, manual order and undoable delete to the thread store.',
        tools: [['Read', 'app/src/App.tsx', 'rail export'], ['Searched', 'thread order · pinnedAt', '4 matches']],
        footnote: 'Running the rail tests now — changes stay in agent-mode/rail until you review them.' },
      { id: 't3', title: 'Agent canvas · layout study', plugin: true, repo: 'Flow canvas', branch: 'workspace', state: 'idle', stateLabel: 'Idle', time: '30m', pinned: true, pinnedOrder: 1, updatedAt: NOW - 30 * MIN, customOrder: 6, contextOpen: false, contextTab: 'flow', surfaces: ['flow', 'map', 'files'], chips: [{ icon: 'flow', label: 'Agent canvas · layout study' }], agentTime: '10:12',
        user: 'Refresh the three layout cards in the study so they match the latest prototype.',
        reply: 'The three candidates are already in the attached artifact. Open Context to compare them side by side, or say the word and I will refresh the wireframes.',
        footnote: 'Plugin-scoped thread — keeps the Flow canvas skill and its workspace.' },
      { id: 't1', title: 'Workbench ⇄ Agent toggle', repo: 'lantern', branch: 'main', state: 'plan', stateLabel: 'Plan ready', time: 'now', pinned: false, pinnedOrder: 0, updatedAt: NOW, customOrder: 0, contextOpen: true, contextTab: 'flow', surfaces: ['flow', 'map', 'files'], chips: [{ icon: 'layout', label: 'Workbench shell' }, { icon: 'file-code', label: 'AgentPanel.tsx' }], rich: true, subExtra: '3 files to touch' },
      { id: 't4', title: 'Fix markdown table scroll', repo: 'lantern', branch: 'main', state: 'done', stateLabel: 'Done', time: '12m', pinned: false, pinnedOrder: 0, updatedAt: NOW - 12 * MIN, customOrder: 1, contextOpen: false, contextTab: 'files', surfaces: ['files', 'map'], chips: [{ icon: 'file-code', label: 'AgentMarkdown.tsx' }], agentTime: '10:31',
        user: 'Tables in the Agent panel overflow the bubble on narrow docks. Make them scroll horizontally without pushing the layout.',
        reply: 'Fixed in AgentMarkdown.tsx: tables now sit in a horizontal scroll container with the hairline border kept inside the bubble. Added a regression case for six columns.',
        footnote: '3 files changed · rendered markdown tests pass.' },
      { id: 't5', title: 'Context chips · plugin artifacts', repo: 'lantern', branch: 'agent-mode/chips', state: 'attention', stateLabel: 'Needs approval', time: '1h', pinned: false, pinnedOrder: 0, updatedAt: NOW - HOUR, customOrder: 2, contextOpen: false, contextTab: 'flow', surfaces: ['flow', 'files', 'map'], chips: [{ icon: 'flow', label: 'Agent mode — layout study' }], agentTime: '09:44', subExtra: '2 files to touch',
        user: 'Let a Flow canvas artifact open in the Context pane instead of the overlay.',
        reply: 'Plan ready — clicking an artifact or context chip opens it in the Context pane on the Flow canvas tab. The overlay stays only for full-screen inspection.',
        footnote: 'Waiting for approval before editing.' },
      { id: 't6', title: 'Film score sync check', repo: 'storyroom', branch: 'main', state: 'done', stateLabel: 'Done', time: 'Yesterday', pinned: false, pinnedOrder: 0, updatedAt: NOW - 26 * HOUR, customOrder: 3, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [{ icon: 'file-text', label: 'scripts/score.py' }], agentTime: '18:20',
        user: 'Check that the end-card resolve lands on the 24.0 s bar without clipping the last chord.',
        reply: 'Checked: the resolve peaks at 24.02 s and the tail decays before 26.4 s; the hero cut fades the riser over 0.55 s.',
        footnote: 'No files changed.' },
      { id: 't7', title: 'Narration prompt cleanup', repo: 'storyroom', branch: 'main', state: 'idle', stateLabel: 'Idle', time: 'Mon', pinned: false, pinnedOrder: 0, updatedAt: NOW - 72 * HOUR, customOrder: 4, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [], agentTime: '09:05',
        user: 'Tighten the narration prompt so it stops inventing chapter titles.',
        reply: 'Not started yet — say the word and I will propose a shorter prompt with a strict title schema.',
        footnote: 'Draft thread.' }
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
  const threadMore = $('#thread-more');
  const composerInput = $('[data-composer]');

  function findThread(id) {
    for (let i = 0; i < threads.length; i++) if (threads[i].id === id) return threads[i];
    return null;
  }
  function activeThread() { return findThread(activeId); }
  function sortedPinned() {
    return threads.filter(function (t) { return t.pinned; }).sort(function (a, b) { return a.pinnedOrder - b.pinnedOrder; });
  }
  function sortedUnpinned() {
    const arr = threads.filter(function (t) { return !t.pinned; });
    if (sortMode === 'recent') arr.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    else if (sortMode === 'custom') arr.sort(function (a, b) { return a.customOrder - b.customOrder; });
    else arr.sort(function (a, b) { return a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }); });
    return arr;
  }
  function orderedAll() { return sortedPinned().concat(sortedUnpinned()); }
  function matches(t) {
    if (!query) return true;
    const text = [t.title, t.repo, t.branch, t.stateLabel, t.plugin ? 'flow canvas plugin' : ''].join(' ').toLowerCase();
    return text.indexOf(query) !== -1;
  }

  function stateMarkup(t) {
    if (t.state === 'working') return `<span class="state working"><span class="spin sm"></span>${esc(t.stateLabel)}</span>`;
    if (t.state === 'attention') return `<span class="state attention"><span class="dot amber"></span>${esc(t.stateLabel)}</span>`;
    if (t.state === 'plan') return `<span class="state blue"><span class="dot blue"></span>${esc(t.stateLabel)}</span>`;
    if (t.state === 'done') return `<span class="state done"><span data-icon="check" class="xs"></span>${esc(t.stateLabel)}</span>`;
    return `<span class="state"><span class="dot"></span>${esc(t.stateLabel)}</span>`;
  }
  function scopeMarkup(t) {
    if (t.plugin) return `<span class="thread-scope plugin"><span data-icon="flow" class="xs"></span>Flow canvas</span>`;
    return `<span class="thread-scope"><span class="mono">${esc(t.repo)}</span><span class="scope-slash">/</span><span class="mono">${esc(t.branch)}</span></span>`;
  }

  function rowHtml(t) {
    const active = t.id === activeId;
    const editing = t.id === editingId;
    const titleHtml = editing
      ? `<input class="rename-input" data-rename-input data-id="${t.id}" value="${esc(t.title)}" aria-label="Thread name">`
      : `<span class="thread-title" title="${esc(t.title)}">${esc(t.title)}</span>`;
    const canDrag = !query && !editing;
    return `<div class="thread-item${active ? ' active' : ''}${editing ? ' editing' : ''}" role="button" tabindex="0" data-id="${t.id}" data-pinned="${t.pinned ? '1' : '0'}"${active ? ' aria-current="true"' : ''} draggable="${canDrag ? 'true' : 'false'}">
      <span class="drag-handle" title="Drag to reorder" aria-hidden="true"><span data-icon="grip" class="sm"></span></span>
      <span class="thread-body">
        <span class="thread-top">${titleHtml}<span class="thread-time">${esc(t.time)}</span></span>
        <span class="thread-meta">${stateMarkup(t)}<span class="meta-sep">·</span>${scopeMarkup(t)}</span>
      </span>
      <span class="thread-actions">
        <button class="row-action pin-btn${t.pinned ? ' active' : ''}" type="button" data-action="pin" data-id="${t.id}" aria-label="${t.pinned ? 'Unpin thread' : 'Pin thread'}" title="${t.pinned ? 'Unpin' : 'Pin to top'}"><span data-icon="pin" class="sm"></span></button>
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
    if (!threads.length) {
      return `<div class="rail-empty"><span class="re-icon"><span data-icon="message" class="md"></span></span><b>No threads yet</b><span>Start a thread and it will show up here — saved locally.</span><button class="btn sm" type="button" data-new-thread-inline><span data-icon="plus" class="sm"></span>New thread</button></div>`;
    }
    return `<div class="rail-empty"><span class="re-icon"><span data-icon="search" class="md"></span></span><b>No threads match</b><span>Nothing for “${esc(queryRaw)}”. Try a repo, a title or a state.</span><button class="btn sm" type="button" data-clear-search-inline>Clear search</button></div>`;
  }

  function renderRail() {
    const st = railScroll.scrollTop;
    const filtered = threads.filter(matches);
    const pinned = sortedPinned().filter(matches);
    const unpinned = sortedUnpinned().filter(matches);
    railTotal.textContent = query ? filtered.length + '/' + threads.length : String(threads.length);
    let html = '';
    if (!threads.length || !filtered.length) html = railEmptyHtml();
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
    const scope = t.plugin
      ? `<span class="plugin-scope"><span data-icon="flow" class="xs"></span>Flow canvas</span><span class="sep">/</span><span class="branch">workspace</span>`
      : `<span>${esc(t.repo)}</span><span class="sep">/</span><span class="branch">${esc(t.branch)}</span>`;
    let sub = scope + `<span class="sep">/</span>${stateMarkup(t)}`;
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
      const where = t.plugin ? 'Flow canvas' : esc(t.repo) + ' · ' + esc(t.branch);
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
      threadMount.innerHTML = `<div class="thread-empty-pane"><span class="te-ico"><span data-icon="message" class="lg"></span></span><h2>No threads yet</h2><p>Start a thread from the rail — it is saved locally and stays here when you switch modes.</p><button class="btn primary" type="button" data-new-thread-inline><span data-icon="plus" class="sm"></span>New thread</button></div>`;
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
    let html = '';
    if (t && t.chips && t.chips.length) {
      html += t.chips.map(function (chip, i) {
        return `<span class="ctx-chip"><span data-icon="${chip.icon || 'file-text'}" class="xs"></span><span class="ctx-label">${esc(chip.label)}</span><button class="ctx-x" type="button" data-remove-chip="${i}" aria-label="Remove context"><span data-icon="x" class="xs"></span></button></span>`;
      }).join('');
    }
    html += `<button class="ctx-add" type="button" data-add-context title="Open reference context"><span data-icon="paperclip" class="xs"></span>Add context</button>`;
    composerChips.innerHTML = html;
    inject(composerChips);
    hintText.textContent = hintFor(t);
    if (composerInput) composerInput.placeholder = t ? (t.rich ? 'Reply to the plan, or add context…' : 'Reply in this thread…') : 'Start a thread…';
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
    const running = threads.filter(function (t) { return t.state === 'working'; }).length;
    const needs = threads.filter(function (t) { return t.state === 'attention'; }).length;
    const runWrap = $('#stat-running');
    const needsWrap = $('#stat-needs');
    const runText = $('#stat-running-text');
    const needsText = $('#stat-needs-text');
    const threadsText = $('#stat-threads');
    if (runWrap) { runWrap.hidden = running === 0; if (runText) runText.textContent = running + ' running'; }
    if (needsWrap) { needsWrap.hidden = needs === 0; if (needsText) needsText.textContent = needs + (needs === 1 ? ' needs you' : ' need you'); }
    if (threadsText) threadsText.textContent = threads.length + (threads.length === 1 ? ' thread' : ' threads');
  }

  function renderAll() {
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
    if (composerInput) { composerInput.value = ''; composerInput.dispatchEvent(new Event('input', { bubbles: true })); }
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
      row.setAttribute('draggable', (!query) ? 'true' : 'false');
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
    if (!t) return;
    if (!t.pinned) {
      const maxOrder = threads.filter(function (x) { return x.pinned; }).reduce(function (m, x) { return Math.max(m, x.pinnedOrder); }, -1);
      t.pinned = true; t.pinnedOrder = maxOrder + 1;
    } else {
      t.pinned = false;
      if (sortMode === 'custom') {
        const minOrder = threads.filter(function (x) { return !x.pinned && x.id !== id; }).reduce(function (m, x) { return Math.min(m, x.customOrder); }, 0);
        t.customOrder = minOrder - 1;
      }
    }
    renderRail();
  }

  function moveThreadInSection(id, dir) {
    const t = findThread(id);
    if (!t) return;
    if (t.pinned) {
      const p = sortedPinned();
      const i = p.indexOf(t); const j = i + dir;
      if (i < 0 || j < 0 || j >= p.length) return;
      const tmp = p[i]; p[i] = p[j]; p[j] = tmp;
      p.forEach(function (x, k) { x.pinnedOrder = k; });
    } else {
      if (sortMode !== 'custom') sortedUnpinned().forEach(function (x, k) { x.customOrder = k; });
      const arr = sortedUnpinned();
      const idx = arr.indexOf(t); const to = idx + dir;
      if (idx < 0 || to < 0 || to >= arr.length) return;
      const tmp = arr[idx]; arr[idx] = arr[to]; arr[to] = tmp;
      arr.forEach(function (x, k) { x.customOrder = k; });
      sortMode = 'custom';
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
    if (!a || !b || a.pinned !== b.pinned) return;
    if (a.pinned) {
      const ids = sortedPinned().map(function (x) { return x.id; });
      moveInArray(ids, fromId, targetId, before);
      ids.forEach(function (id, i) { const t = findThread(id); if (t) t.pinnedOrder = i; });
    } else {
      if (sortMode !== 'custom') sortedUnpinned().forEach(function (x, k) { x.customOrder = k; });
      const ids = sortedUnpinned().map(function (x) { return x.id; });
      moveInArray(ids, fromId, targetId, before);
      ids.forEach(function (id, i) { const t = findThread(id); if (t) t.customOrder = i; });
      sortMode = 'custom';
    }
    renderRail();
  }

  /* ---------- menus ---------- */
  function closeMenus() {
    rowMenu.hidden = true; sortMenu.hidden = true;
    rowMenu.innerHTML = ''; sortMenu.innerHTML = '';
    if (menuThreadId) {
      const r = railScroll.querySelector('.thread-item[data-id="' + menuThreadId + '"]');
      if (r) r.classList.remove('menu-open');
    }
    const sb = railScroll.querySelector('.sort-btn');
    if (sb) sb.setAttribute('aria-expanded', 'false');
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
    const list = (t.pinned ? sortedPinned() : sortedUnpinned()).map(function (x) { return x.id; });
    const idx = list.indexOf(t.id);
    return menuItem('pin', t.pinned ? 'Unpin' : 'Pin to top', 'pin', false, false) +
      menuItem('rename', 'Rename', 'pencil', false, false) +
      menuItem('up', 'Move up', 'arrow-up', idx <= 0, false) +
      menuItem('down', 'Move down', 'arrow-down', idx < 0 || idx >= list.length - 1, false) +
      '<div class="menu-sep"></div>' +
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

  function showStopConfirm() {
    const t = findThread(menuThreadId);
    if (!t) return;
    rowMenu.innerHTML = '<div class="menu-note">Stop the running turn and delete this thread?</div><div class="menu-confirm-actions"><button class="menu-item" type="button" role="menuitem" data-menu-action="cancel">Cancel</button><button class="menu-item danger" type="button" role="menuitem" data-menu-action="delete-confirm">Stop &amp; delete</button></div>';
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

  rowMenu.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-menu-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-menu-action');
    const id = menuThreadId;
    if (action === 'cancel') { closeMenus(); return; }
    if (!id) return;
    const t = findThread(id);
    if (action === 'delete') {
      if (t && t.state === 'working') { showStopConfirm(); return; }
      closeMenus(); deleteThread(id); return;
    }
    if (action === 'delete-confirm') { closeMenus(); deleteThread(id); return; }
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

  /* ---------- undo toast + delete ---------- */
  function clearUndoTimer() {
    if (undoState && undoState.timer) clearTimeout(undoState.timer);
  }
  function hideUndo() {
    clearUndoTimer();
    undoState = null;
    undoToast.hidden = true;
  }
  function showUndo(thread, index, wasActive) {
    clearUndoTimer();
    undoState = { thread: thread, index: index, wasActive: wasActive, timer: null };
    undoText.textContent = 'Deleted “' + thread.title + '”';
    undoToast.hidden = false;
    undoState.timer = setTimeout(function () { undoState = null; undoToast.hidden = true; }, 7000);
  }

  undoBtn.addEventListener('click', function () {
    if (!undoState) return;
    const state = undoState;
    clearUndoTimer();
    undoState = null;
    undoToast.hidden = true;
    const idx = Math.max(0, Math.min(state.index, threads.length));
    threads.splice(idx, 0, state.thread);
    if (state.wasActive || !activeId) activeId = state.thread.id;
    if (composerInput) { composerInput.value = ''; composerInput.dispatchEvent(new Event('input', { bubbles: true })); }
    renderAll();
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
      if (composerInput) { composerInput.value = ''; composerInput.dispatchEvent(new Event('input', { bubbles: true })); }
    }
    showUndo(removed, idx, wasActive);
    renderAll();
  }

  /* ---------- new thread ---------- */
  function createThread() {
    if (query) clearSearch(true);
    closeMenus();
    clearUndoTimer(); undoState = null; undoToast.hidden = true;
    const minCustom = threads.filter(function (x) { return !x.pinned; }).reduce(function (m, x) { return Math.min(m, x.customOrder); }, 0);
    const t = { id: 't' + Date.now(), title: 'Untitled thread', repo: 'lantern', branch: 'main', state: 'idle', stateLabel: 'Draft', time: 'now', pinned: false, pinnedOrder: 0, updatedAt: Date.now(), customOrder: minCustom - 1, contextOpen: false, contextTab: 'map', surfaces: ['map', 'files'], chips: [], isNew: true };
    threads.push(t);
    sortMode = 'recent';
    activeId = t.id;
    editingId = t.id;
    if (composerInput) { composerInput.value = ''; composerInput.dispatchEvent(new Event('input', { bubbles: true })); }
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
    if (!row || dragBlocked || query || editingId) { e.preventDefault(); return; }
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
    if (target.closest && (target.closest('.floating-menu') || target.closest('.sort-btn') || target.closest('#thread-more') || target.closest('[data-action="menu"]'))) return;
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
