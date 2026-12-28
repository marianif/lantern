/* Lantern design study — shared icon set + light interactions (no dependencies) */
(function () {
  const ICONS = {
    layout: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 8.5h18"/><path d="M9 8.5V21"/>',
    sparkles: '<path d="M10.5 3l1.6 4.4L16.5 9l-4.4 1.6-1.6 4.4-1.6-4.4L4.5 9l4.4-1.6L10.5 3z"/><path d="M18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    sliders: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.2"/><circle cx="8.5" cy="17" r="2.2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
    'arrow-up-right': '<path d="M7 17L17 7M8 7h9v9"/>',
    'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
    'arrow-up': '<path d="M12 19V5M6 11l6-6 6 6"/>',
    'chevron-down': '<path d="M6 9l6 6 6-6"/>',
    'chevron-right': '<path d="M9 6l6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    home: '<path d="M3.5 10.5L12 3.5l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M9.5 20v-5h5v5"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    'git-branch': '<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
    'panel-left': '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
    'panel-right': '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M15 4v16"/>',
    more: '<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M5.5 16h-1A1.5 1.5 0 0 1 3 14.5v-10A1.5 1.5 0 0 1 4.5 3h10A1.5 1.5 0 0 1 16 4.5v1"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="M8.2 12.4l2.6 2.6 5-5.4"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    'file-text': '<path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5L13.5 3z"/><path d="M13.5 3v5.5H19"/><path d="M8.5 13h7M8.5 16.5h5"/>',
    'file-code': '<path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5L13.5 3z"/><path d="M13.5 3v5.5H19"/><path d="M10 12.5l-2 2 2 2M14 12.5l2 2-2 2"/>',
    map: '<path d="M9 4L3 6.2v13.6L9 17.6l6 2 6-2.2V3.8L15 6 9 4z"/><path d="M9 4v13.6M15 6v13.6"/>',
    flow: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/><path d="M10 6.5h4a3 3 0 0 1 3 3V14"/>',
    clipboard: '<rect x="8" y="2.5" width="8" height="4" rx="1.2"/><path d="M8 4.5H6.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-13a2 2 0 0 0-2-2H16"/><path d="M8.5 11h7M8.5 15h5"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
    expand: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M21 16v5h-5"/>',
    rotate: '<path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/>',
    paperclip: '<path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7"/>',
    play: '<path d="M8 5.5v13l11-6.5-11-6.5z"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.5" r=".9" fill="currentColor" stroke="none"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
    message: '<path d="M20 15.5a2 2 0 0 1-2 2H10l-5 3.5V5.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v10z"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
    terminal: '<path d="M5 7l5 5-5 5M12 17h7"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/>',
    pin: '<path d="M12 17v5"/><path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.7l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    grip: '<circle cx="9" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.3" fill="currentColor" stroke="none"/>',
    sort: '<path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3"/>',
    pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
    trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1.2"/><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
    'archive-restore': '<rect x="3" y="4" width="18" height="4" rx="1.2"/><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"/><path d="M12 17v-5M9.5 14.5L12 12l2.5 2.5"/>',
    'folder-plus': '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/><path d="M12 10.5v5M9.5 13h5"/>',
    'arrow-down': '<path d="M12 5v14M6 13l6 6 6-6"/>'
  };

  function svgFor(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || '') + '</svg>';
  }

  function injectIcons(root) {
    (root || document).querySelectorAll('[data-icon]').forEach(function (el) {
      const name = el.getAttribute('data-icon');
      if (!ICONS[name]) return;
      el.innerHTML = svgFor(name);
      el.classList.add('icon');
      el.removeAttribute('data-icon');
      el.setAttribute('aria-hidden', 'true');
    });
  }
  injectIcons(document);

  /* theme */
  const root = document.documentElement;
  const themeBtn = document.getElementById('theme-toggle');
  function applyTheme(theme) {
    root.dataset.theme = theme;
    if (themeBtn) themeBtn.setAttribute('aria-label', theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
  }
  try {
    const saved = localStorage.getItem('lantern-study-theme');
    if (saved === 'light' || saved === 'dark') applyTheme(saved);
  } catch (e) {}
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      const next = root.dataset.theme === 'light' ? 'dark' : 'light';
      applyTheme(next);
      try { localStorage.setItem('lantern-study-theme', next); } catch (e) {}
    });
  }

  /* composers */
  document.querySelectorAll('textarea[data-composer]').forEach(function (ta) {
    const box = ta.closest('.composer-box') || ta.closest('.home-composer');
    const btn = box ? box.querySelector('.send-btn') : null;
    function sync() {
      ta.style.height = 'auto';
      ta.style.height = Math.min(ta.scrollHeight, 160) + 'px';
      if (btn) btn.disabled = !ta.value.trim();
    }
    ta.addEventListener('input', sync);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && ta.value.trim() && btn && !btn.disabled) { e.preventDefault(); btn.click(); }
    });
    sync();
  });

  /* tool groups */
  document.querySelectorAll('[data-tool-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const group = btn.closest('.tool-group');
      if (!group) return;
      const open = group.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });

  /* context chip remove */
  document.querySelectorAll('.ctx-x').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      const chip = btn.closest('.ctx-chip');
      if (chip) chip.remove();
    });
  });

  const app = document.getElementById('app');

  /* evidence drawer */
  const evidence = document.getElementById('evidence');
  const evidenceClose = document.getElementById('evidence-close');
  const evidenceOpen = document.getElementById('evidence-toggle');
  function setDrawer(open) {
    if (!app) return;
    app.classList.toggle('drawer-closed', !open);
    if (evidence) evidence.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (evidenceOpen) evidenceOpen.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (evidenceClose) evidenceClose.addEventListener('click', function () { setDrawer(false); });
  if (evidenceOpen) evidenceOpen.addEventListener('click', function () { setDrawer(true); });

  /* approve buttons */
  document.querySelectorAll('[data-approve]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const scope = btn.closest('.plan-card') || btn.closest('.task-card') || document;
      scope.classList.add('is-approved');
      btn.disabled = true;
      btn.innerHTML = '<span data-icon="check"></span> Approved';
      injectIcons(btn);
      const badge = scope.querySelector('[data-approved-badge]');
      if (badge) { badge.textContent = 'Approved'; badge.classList.remove('amber', 'blue'); badge.classList.add('green'); }
      const note = scope.querySelector('[data-approved-note]');
      if (note) note.textContent = 'Approved · worktree agent-mode/evidence queued';
    });
  });

  /* overlay sheet */
  function setSheet(open) {
    if (!app) return;
    app.classList.toggle('sheet-open', open);
    document.querySelectorAll('.sheet').forEach(function (s) { s.setAttribute('aria-hidden', open ? 'false' : 'true'); });
  }
  document.querySelectorAll('[data-open-sheet]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault();
      setSheet(true);
    });
  });
  document.querySelectorAll('[data-close-sheet]').forEach(function (el) {
    el.addEventListener('click', function (e) { e.preventDefault(); setSheet(false); });
  });
  document.querySelectorAll('.sheet-backdrop').forEach(function (el) { el.addEventListener('click', function () { setSheet(false); }); });
  document.querySelectorAll('[data-open-sheet][role="button"]').forEach(function (el) {
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && app && app.classList.contains('sheet-open')) setSheet(false);
  });

  /* split pane tabs */
  document.querySelectorAll('.workbench-split').forEach(function (rootEl) {
    const tabs = Array.prototype.slice.call(rootEl.querySelectorAll('[data-pane-tab]'));
    const panes = Array.prototype.slice.call(rootEl.querySelectorAll('[data-pane]'));
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        const key = tab.getAttribute('data-pane-tab');
        tabs.forEach(function (t) { const on = t === tab; t.classList.toggle('active', on); t.setAttribute('aria-selected', on ? 'true' : 'false'); });
        panes.forEach(function (p) { p.classList.toggle('active', p.getAttribute('data-pane') === key); });
        const label = rootEl.querySelector('.split-foot [data-foot-label]');
        const meta = rootEl.querySelector('.split-foot [data-foot-meta]');
        const footMap = { flow: ['Flow canvas · live plugin surface', 'HTML artifact · sandboxed plugin origin'], map: ['System map · read-only from the Trail code map', 'Flow canvas installed'], files: ['Files · app/src/App.tsx', 'Working tree · +184 −22'] };
        const entry = footMap[key];
        if (entry) { if (label) label.textContent = entry[0]; if (meta) meta.textContent = entry[1]; }
      });
    });
  });

  window.LanternStudy = { injectIcons: injectIcons, setSheet: setSheet };
})();
