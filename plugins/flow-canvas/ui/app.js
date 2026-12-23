(function () {
  'use strict';

  /* ---------- host bridge ---------- */
  let nextId = 1;
  const pending = new Map();
  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data.source !== 'lantern-host') return;
    if (data.type === 'init') { document.body.dataset.pluginId = String(data.pluginId || ''); return; }
    if (data.type === 'response' && pending.has(data.id)) {
      const resolve = pending.get(data.id);
      pending.delete(data.id);
      resolve(data);
    }
  });
  function request(method, params) {
    return new Promise((resolve) => {
      const id = nextId++;
      pending.set(id, resolve);
      window.parent.postMessage({ source: 'lantern-plugin', type: 'request', id, method, params: params || {} }, '*');
    });
  }
  window.__flowCanvasRequest = request;
  window.parent.postMessage({ source: 'lantern-plugin', type: 'ready' }, '*');
  request('surface.setTitle', { title: 'Flow canvas' });

  /* ---------- constants and helpers ---------- */
  const PROJECT_PATH = 'flow-canvas/project.json';
  const REVISIONS_DIR = 'flow-canvas/revisions/';
  const KINDS = ['eyebrow', 'heading', 'body', 'button', 'image', 'card', 'caption'];
  const KIND_LABELS = { eyebrow: 'Eyebrow', heading: 'Heading', body: 'Body', button: 'Button', image: 'Image', card: 'Card', caption: 'Caption' };
  const root = document.getElementById('app');
  const el = {
    count: document.getElementById('count'),
    viewSeg: document.getElementById('view-seg'),
    modeSeg: document.getElementById('mode-seg'),
    saved: document.getElementById('saved-status'),
    addArtifact: document.getElementById('add-artifact'),
    linkBtn: document.getElementById('link-btn'),
    reloadBtn: document.getElementById('reload-btn'),
    canvasView: document.getElementById('canvas-view'),
    world: document.getElementById('world'),
    wires: document.getElementById('wires'),
    frames: document.getElementById('frames'),
    inspector: document.getElementById('inspector'),
    insEyebrow: document.getElementById('ins-eyebrow'),
    insTitle: document.getElementById('ins-title'),
    insMeta: document.getElementById('ins-meta'),
    insTextWrap: document.getElementById('ins-text-wrap'),
    insText: document.getElementById('ins-text'),
    insApply: document.getElementById('ins-apply'),
    insSend: document.getElementById('ins-send'),
    insHint: document.getElementById('ins-hint'),
    zoomLabel: document.getElementById('zoom-label'),
    zoomIn: document.getElementById('zoom-in'),
    zoomOut: document.getElementById('zoom-out'),
    zoomFit: document.getElementById('zoom-fit'),
    toast: document.getElementById('toast'),
    revisionsView: document.getElementById('revisions-view'),
    revList: document.getElementById('rev-list'),
    revRefresh: document.getElementById('rev-refresh'),
    onboarding: document.getElementById('onboarding'),
    loading: document.getElementById('loading'),
  };

  const state = {
    ready: false,
    granted: false,
    write: false,
    info: null,
    project: null,
    savedText: null,
    lastSeenText: null,
    lastInvalidText: null,
    selected: null,
    view: 'canvas',
    tool: 'select',
    linkFrom: null,
    viewport: { x: 20, y: 20, zoom: 0.75 },
    revisions: [],
    revisionsLoading: false,
    dragging: null,
    panning: null,
    toastTimer: null,
    prefsTimer: null,
    revisionSeq: 0,
  };

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const errText = (error) => (error && error.message ? error.message : String(error));
  const slug = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || 'revision';
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const num = (value, fallback, min, max) => { const parsed = Number(value); return isFinite(parsed) ? clamp(parsed, min, max) : fallback; };

  function showToast(message, isError) {
    el.toast.textContent = message;
    el.toast.className = 'toast' + (isError ? ' error' : '');
    el.toast.hidden = false;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { el.toast.hidden = true; }, isError ? 5200 : 2800);
  }
  function setSaved(text) { el.saved.textContent = text || ''; }

  /* ---------- project model ---------- */
  function seedProject() {
    return {
      version: 1,
      title: 'Summer app',
      viewMode: 'design',
      artifacts: [
        {
          id: 'home', title: 'Home', x: 40, y: 140, width: 230, height: 270, stage: 'designed',
          elements: [
            { id: 'home-eyebrow', kind: 'eyebrow', text: 'Late summer' },
            { id: 'home-heading', kind: 'heading', text: 'Go somewhere worth the train.' },
            { id: 'home-body', kind: 'body', text: 'Slow routes, long weekends, small hotels.' },
            { id: 'home-button', kind: 'button', text: 'Plan a trip' },
            { id: 'home-card', kind: 'card', text: 'Three days in the hills, by rail.' },
          ],
        },
        {
          id: 'planner', title: 'Planner', x: 330, y: 110, width: 280, height: 340, stage: 'designed',
          elements: [
            { id: 'planner-eyebrow', kind: 'eyebrow', text: 'Your week' },
            { id: 'planner-heading', kind: 'heading', text: 'Four days in Lisbon, lightly planned.' },
            { id: 'planner-body', kind: 'body', text: 'Jun 12 – Jun 16 · 2 travellers' },
            { id: 'planner-card-1', kind: 'card', text: 'Thu · Arrive & wander' },
            { id: 'planner-card-2', kind: 'card', text: 'Fri · Coast by train' },
            { id: 'planner-button', kind: 'button', text: 'Save trip' },
          ],
        },
        {
          id: 'trip', title: 'Trip detail', x: 680, y: 150, width: 210, height: 290, stage: 'designed',
          elements: [
            { id: 'trip-image', kind: 'image', text: '' },
            { id: 'trip-heading', kind: 'heading', text: 'Coast by train' },
            { id: 'trip-body', kind: 'body', text: 'Friday · 09:10 · 2h 20m' },
            { id: 'trip-button', kind: 'button', text: 'Add to plan' },
          ],
        },
      ],
      links: [
        { from: 'home', to: 'planner', label: 'on continue' },
        { from: 'planner', to: 'trip', label: 'on card' },
      ],
    };
  }

  function normalizeProject(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Project JSON must be an object.');
    if (Number(raw.version) !== 1) throw new Error('Project version must be 1.');
    if (!Array.isArray(raw.artifacts) || raw.artifacts.length === 0) throw new Error('Project needs at least one artifact.');
    const ids = Object.create(null);
    const artifacts = raw.artifacts.map((item, index) => {
      if (!item || typeof item !== 'object') throw new Error('Artifact ' + index + ' is not an object.');
      const id = String(item.id || '').trim();
      if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id) || ids[id]) throw new Error('Artifact ids must be unique kebab-case slugs.');
      ids[id] = true;
      const elementIds = Object.create(null);
      const elements = (Array.isArray(item.elements) ? item.elements : []).map((element) => {
        if (!element || typeof element !== 'object') throw new Error('Artifact "' + id + '" has an invalid element.');
        const elementId = String(element.id || '').trim();
        if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(elementId) || elementIds[elementId]) throw new Error('Element ids in "' + id + '" must be unique kebab-case slugs.');
        elementIds[elementId] = true;
        const kind = KINDS.includes(element.kind) ? element.kind : 'body';
        return { id: elementId, kind, text: typeof element.text === 'string' ? element.text.slice(0, 400) : '' };
      });
      return {
        id,
        title: String(item.title || id).slice(0, 80),
        x: num(item.x, 40 + index * 40, -2000, 6000),
        y: num(item.y, 100 + index * 20, -2000, 6000),
        width: num(item.width, 260, 180, 380),
        height: num(item.height, 300, 160, 520),
        stage: item.stage === 'wireframe' ? 'wireframe' : 'designed',
        elements,
      };
    });
    const links = [];
    if (Array.isArray(raw.links)) {
      for (const link of raw.links) {
        if (!link || typeof link !== 'object') continue;
        const from = String(link.from || '');
        const to = String(link.to || '');
        if (!ids[from] || !ids[to] || from === to) continue;
        if (links.some((item) => item.from === from && item.to === to)) continue;
        links.push({ from, to, label: typeof link.label === 'string' && link.label.trim() ? link.label.trim().slice(0, 60) : 'on click' });
      }
    }
    return {
      version: 1,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 80) : 'Untitled flow',
      viewMode: raw.viewMode === 'wireframe' ? 'wireframe' : 'design',
      artifacts,
      links,
    };
  }

  /* ---------- persistence ---------- */
  let saveQueue = Promise.resolve();
  function enqueue(task) {
    saveQueue = saveQueue.then(task).catch((error) => {
      showToast('Could not save: ' + errText(error), true);
      setSaved('Save failed');
    });
    return saveQueue;
  }
  function serializeProject(project) { return JSON.stringify(project, null, 2) + '\n'; }

  async function writeProjectText(text) {
    const response = await request('workspace.writeText', { path: PROJECT_PATH, text });
    if (!response.ok) throw new Error(response.error || 'Write failed.');
    state.savedText = text;
    state.lastSeenText = text;
    state.lastInvalidText = null;
  }
  async function createRevision(label, project) {
    const at = Date.now();
    state.revisionSeq += 1;
    const fileName = REVISIONS_DIR + String(at).padStart(14, '0') + '-' + String(state.revisionSeq).padStart(3, '0') + '-' + slug(label) + '.json';
    const payload = JSON.stringify({ at, label, project }, null, 2) + '\n';
    const response = await request('workspace.writeText', { path: fileName, text: payload });
    if (!response.ok) throw new Error(response.error || 'Could not write revision.');
  }
  function saveProject(label, options) {
    const opts = options || {};
    const snapshot = clone(state.project);
    return enqueue(async () => {
      await writeProjectText(serializeProject(snapshot));
      if (opts.revision !== false) await createRevision(label, snapshot);
      setSaved(opts.revision === false ? 'Saved' : 'Revision saved');
      if (state.view === 'revisions') void loadRevisions();
    });
  }
  function schedulePrefsSave() {
    if (state.prefsTimer) clearTimeout(state.prefsTimer);
    state.prefsTimer = setTimeout(() => {
      void request('storage.set', { key: 'prefs', value: { viewport: state.viewport } }).catch(() => undefined);
    }, 350);
  }

  /* ---------- rendering ---------- */
  function artifactById(id) {
    return state.project ? state.project.artifacts.find((item) => item.id === id) || null : null;
  }
  function selectedInfo() {
    if (!state.project || !state.selected) return null;
    const artifact = artifactById(state.selected.artifactId);
    if (!artifact) return null;
    const element = state.selected.elementId ? artifact.elements.find((item) => item.id === state.selected.elementId) || null : null;
    return { artifact, element };
  }
  function pruneSelection() {
    if (!selectedInfo()) state.selected = null;
  }
  function widthPercent(text, min, max) {
    const length = String(text || '').length;
    return clamp(46 + length * 2.2, min, max);
  }

  function wireElementHtml(artifact, element) {
    const selected = state.selected && state.selected.artifactId === artifact.id && state.selected.elementId === element.id ? ' selected' : '';
    const attrs = 'class="el wf-' + element.kind + selected + '" data-element-id="' + esc(element.id) + '" data-kind="' + esc(element.kind) + '"';
    if (element.kind === 'eyebrow') return '<div ' + attrs + ' class="el wf-kicker' + selected + '" data-element-id="' + esc(element.id) + '"></div>';
    if (element.kind === 'heading') return '<div class="el wf-heading tall' + selected + '" style="width:' + Math.round(widthPercent(element.text, 58, 94)) + '%" data-element-id="' + esc(element.id) + '"></div>';
    if (element.kind === 'body' || element.kind === 'caption') return '<div class="el wf-body' + selected + '" style="width:' + Math.round(widthPercent(element.text, 40, 88)) + '%" data-element-id="' + esc(element.id) + '"></div>';
    if (element.kind === 'button') return '<div class="el wf-button' + selected + '" data-element-id="' + esc(element.id) + '"></div>';
    if (element.kind === 'image') return '<div class="el wf-image' + selected + '" data-element-id="' + esc(element.id) + '"></div>';
    return '<div class="el wf-card' + selected + '" data-element-id="' + esc(element.id) + '"><i></i><i></i></div>';
  }
  function wirePage(artifact) {
    const elements = artifact.elements.map((element) => wireElementHtml(artifact, element)).join('');
    const note = artifact.stage === 'wireframe' ? 'Wireframe draft' : 'Archived wireframe · read-only reference';
    return '<div class="wire-page">' + elements + '<div class="wire-note">' + esc(note) + '</div></div>';
  }
  function designPage(artifact) {
    const elements = artifact.elements.map((element) => {
      const selected = state.selected && state.selected.artifactId === artifact.id && state.selected.elementId === element.id ? ' selected' : '';
      const attrs = 'class="el el-' + element.kind + selected + '" data-element-id="' + esc(element.id) + '" data-kind="' + esc(element.kind) + '"';
      if (element.kind === 'image') return '<div ' + attrs + '></div>';
      const fallback = element.kind === 'card' ? 'Card' : element.kind === 'button' ? 'Continue' : '';
      return '<div ' + attrs + '>' + esc(element.text || fallback) + '</div>';
    }).join('');
    return '<div class="page">' + elements + '</div>';
  }
  function ctaPage(artifact) {
    return '<div class="page cta-page">' +
      '<span class="cta-icon">◇</span>' +
      '<div class="cta-title">This artifact is still a wireframe</div>' +
      '<div class="cta-copy">No visual design yet. Turn the wireframe into a designed screen.</div>' +
      '<button type="button" class="cta-btn" data-design-artifact="' + esc(artifact.id) + '">Design from wireframe →</button>' +
      '</div>';
  }
  function labelFor(artifact) {
    if (state.project.viewMode === 'wireframe') {
      return artifact.title + (artifact.stage === 'wireframe' ? ' · wireframe draft' : ' · wireframe reference');
    }
    return artifact.title + (artifact.stage === 'wireframe' ? ' · wireframe only' : ' · design');
  }
  function renderFrames() {
    if (!state.project) { el.frames.innerHTML = ''; return; }
    const html = state.project.artifacts.map((artifact) => {
      const selected = state.selected && state.selected.artifactId === artifact.id;
      const wire = state.project.viewMode === 'wireframe';
      const wireLike = wire || (state.project.viewMode === 'design' && artifact.stage === 'wireframe');
      const classes = ['artboard'];
      if (selected) classes.push('selected');
      if (wireLike) classes.push('wire');
      if (state.linkFrom === artifact.id) classes.push('link-source');
      let content;
      if (wire) content = wirePage(artifact);
      else if (artifact.stage === 'wireframe') content = ctaPage(artifact);
      else content = designPage(artifact);
      return '<article class="' + classes.join(' ') + '" data-artifact-id="' + esc(artifact.id) + '" style="left:' + artifact.x + 'px;top:' + artifact.y + 'px;width:' + artifact.width + 'px;height:' + artifact.height + 'px;">' +
        '<div class="card-label" data-drag-artifact="' + esc(artifact.id) + '"><span class="grip"></span>' + esc(labelFor(artifact)) + '</div>' +
        content +
        '</article>';
    }).join('');
    el.frames.innerHTML = html;
  }
  function svgNode(tag, attrs, text) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach((key) => node.setAttribute(key, String(attrs[key])));
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function renderWires() {
    el.wires.innerHTML = '';
    if (!state.project) return;
    const defs = svgNode('defs', {});
    const marker = svgNode('marker', { id: 'fc-arrow', viewBox: '0 0 10 10', refX: '8', refY: '5', markerWidth: '6', markerHeight: '6', orient: 'auto-start-reverse' });
    marker.appendChild(svgNode('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: '#586b84' }));
    defs.appendChild(marker);
    el.wires.appendChild(defs);
    const byId = {};
    state.project.artifacts.forEach((item) => { byId[item.id] = item; });
    for (const link of state.project.links) {
      const from = byId[link.from];
      const to = byId[link.to];
      if (!from || !to) continue;
      const sx = from.x + from.width;
      const sy = from.y + from.height / 2;
      const ex = to.x;
      const ey = to.y + to.height / 2;
      const bend = Math.max(36, Math.abs(ex - sx) * 0.45);
      const path = svgNode('path', { d: 'M ' + sx + ' ' + sy + ' C ' + (sx + bend) + ' ' + sy + ', ' + (ex - bend) + ' ' + ey + ', ' + ex + ' ' + ey, 'marker-end': 'url(#fc-arrow)' });
      el.wires.appendChild(path);
      el.wires.appendChild(svgNode('text', { x: (sx + ex) / 2, y: (sy + ey) / 2 - 7, 'text-anchor': 'middle' }, link.label));
    }
  }
  function renderInspector() {
    const info = selectedInfo();
    if (!info || state.view !== 'canvas' || !state.ready) { el.inspector.hidden = true; return; }
    el.inspector.hidden = false;
    const modeLabel = state.project.viewMode === 'wireframe' ? 'Wireframe' : 'Design';
    if (info.element) {
      el.insEyebrow.textContent = 'Element · ' + info.artifact.title;
      el.insTitle.textContent = KIND_LABELS[info.element.kind] || info.element.kind;
      el.insMeta.textContent = 'id ' + info.element.id + ' · ' + modeLabel;
      el.insTextWrap.hidden = false;
      if (document.activeElement !== el.insText) el.insText.value = info.element.text || '';
      el.insText.disabled = false;
      el.insApply.hidden = false;
      el.insSend.textContent = 'Send to Agent';
      el.insHint.textContent = 'Edit the text, or send this element as context to the Flow canvas chat.';
    } else {
      el.insEyebrow.textContent = 'Artifact';
      el.insTitle.textContent = info.artifact.title;
      el.insMeta.textContent = info.artifact.id + ' · ' + (info.artifact.stage === 'designed' ? 'designed' : 'wireframe only') + ' · ' + modeLabel + ' view';
      el.insTextWrap.hidden = true;
      el.insApply.hidden = true;
      el.insSend.textContent = 'Send artifact to Agent';
      el.insHint.textContent = 'Drag the label to move it on the canvas. Send it to the Flow canvas chat as context.';
    }
  }
  function renderViewState() {
    const ready = state.ready && state.project;
    root.dataset.state = ready ? 'ready' : (state.info ? 'onboarding' : 'loading');
    root.dataset.view = state.view;
    if (state.project) root.dataset.viewmode = state.project.viewMode;
    el.loading.hidden = Boolean(state.info);
    el.count.textContent = state.project ? state.project.artifacts.length + (state.project.artifacts.length === 1 ? ' artifact' : ' artifacts') : '0 artifacts';
    el.canvasView.hidden = !ready || state.view !== 'canvas';
    el.revisionsView.hidden = !ready || state.view !== 'revisions';
    el.onboarding.hidden = Boolean(ready) || !state.info;
    el.inspector.hidden = true;
    const disabled = !ready;
    el.addArtifact.disabled = disabled;
    el.linkBtn.disabled = disabled || state.view !== 'canvas';
    el.reloadBtn.disabled = disabled;
    el.viewSeg.querySelectorAll('button').forEach((button) => {
      button.classList.toggle('on', button.dataset.view === state.view);
      button.disabled = disabled;
    });
    el.modeSeg.querySelectorAll('button').forEach((button) => {
      button.classList.toggle('on', Boolean(state.project) && button.dataset.mode === state.project.viewMode);
      button.disabled = disabled;
    });
    el.linkBtn.classList.toggle('active', state.tool === 'link' && ready);
  }
  function applyViewport() {
    el.world.style.transform = 'translate(' + state.viewport.x + 'px, ' + state.viewport.y + 'px) scale(' + state.viewport.zoom + ')';
    el.zoomLabel.textContent = Math.round(state.viewport.zoom * 100) + '%';
  }
  function renderAll() {
    renderViewState();
    if (state.ready && state.project) {
      el.frames.hidden = state.view !== 'canvas';
      el.wires.hidden = state.view !== 'canvas';
      if (state.view === 'canvas') {
        renderFrames();
        renderWires();
        renderInspector();
      }
      applyViewport();
    }
  }

  /* ---------- fit, zoom, pan ---------- */
  function fitView() {
    if (!state.project) return;
    const rect = el.canvasView.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    state.project.artifacts.forEach((artifact) => {
      minX = Math.min(minX, artifact.x);
      minY = Math.min(minY, artifact.y - 26);
      maxX = Math.max(maxX, artifact.x + artifact.width);
      maxY = Math.max(maxY, artifact.y + artifact.height);
    });
    if (!isFinite(minX)) return;
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    const zoom = clamp(Math.min((rect.width - 70) / bw, (rect.height - 96) / bh), 0.35, 1.05);
    state.viewport = { zoom, x: (rect.width - bw * zoom) / 2 - minX * zoom, y: (rect.height - bh * zoom) / 2 - minY * zoom };
    applyViewport();
    schedulePrefsSave();
  }
  function zoomBy(factor, centerX, centerY) {
    const rect = el.canvasView.getBoundingClientRect();
    const cx = centerX === undefined ? rect.width / 2 : centerX;
    const cy = centerY === undefined ? rect.height / 2 : centerY;
    const old = state.viewport.zoom;
    const next = clamp(old * factor, 0.3, 1.8);
    const ratio = next / old;
    state.viewport = { zoom: next, x: cx - (cx - state.viewport.x) * ratio, y: cy - (cy - state.viewport.y) * ratio };
    applyViewport();
    schedulePrefsSave();
  }

  /* ---------- onboarding and loading errors ---------- */
  function onboardingCard(info, error) {
    const grantedReadOnly = info && info.granted && !info.write;
    const missing = info && info.missing;
    if (error) {
      return '<div class="onboard-card" data-onboard="error"><div class="ob-icon">!</div><h2>Could not open the project</h2><p>' + esc(error) + '</p>' +
        '<button type="button" id="ob-retry">Reload project</button><button type="button" class="secondary" id="ob-choose">Choose folder</button>' +
        '<p class="ob-note">Flow canvas reads <code>flow-canvas/project.json</code> from the granted workspace folder.</p></div>';
    }
    const copy = missing
      ? 'The granted workspace folder is no longer available. Choose it again to continue.'
      : grantedReadOnly
        ? 'This folder is granted read-only. Flow canvas needs read & write to save its project and revisions — choose a folder to grant access, or change it in Plugin access.'
        : 'Flow canvas saves its project and revisions in a folder you choose. The agent can edit files only inside that folder.';
    const button = grantedReadOnly ? 'Choose another folder' : missing ? 'Choose folder again' : 'Choose workspace folder';
    return '<div class="onboard-card" data-onboard="' + (missing ? 'missing' : grantedReadOnly ? 'readonly' : 'choose') + '"><div class="ob-icon">◇</div><h2>Choose a workspace folder</h2><p>' + esc(copy) + '</p>' +
      '<button type="button" id="ob-choose">' + button + '</button>' +
      '<p class="ob-note">Project file: <code>flow-canvas/project.json</code> · revisions: <code>flow-canvas/revisions/</code></p></div>';
  }
  function renderOnboarding(info, error) {
    el.onboarding.innerHTML = onboardingCard(info, error);
    el.onboarding.hidden = false;
  }
  async function chooseWorkspace() {
    let response;
    try { response = await request('workspace.pick', { write: true }); } catch (error) { showToast('Could not choose a folder: ' + errText(error), true); return; }
    if (!response.ok) { showToast('Could not choose a folder: ' + response.error, true); return; }
    await refreshWorkspace();
  }

  /* ---------- workspace + project lifecycle ---------- */
  async function refreshWorkspace() {
    state.info = null;
    state.ready = false;
    state.project = null;
    state.selected = null;
    el.onboarding.hidden = true;
    el.loading.hidden = false;
    renderViewState();
    let infoResponse;
    try { infoResponse = await request('workspace.status', {}); } catch (error) { state.info = {}; renderOnboarding(null, errText(error)); return; }
    if (!infoResponse.ok) { state.info = {}; renderOnboarding(null, infoResponse.error || 'Workspace access failed.'); return; }
    const info = infoResponse.result || {};
    state.info = info;
    state.granted = Boolean(info.granted);
    state.write = Boolean(info.write);
    if (!info.granted || !info.write) {
      renderOnboarding(info, null);
      renderViewState();
      return;
    }
    try {
      await loadOrInitProject();
    } catch (error) {
      state.ready = false;
      el.onboarding.hidden = false;
      renderOnboarding(info, errText(error));
      renderViewState();
    }
  }
  async function loadOrInitProject() {
    const prefsResponse = await request('storage.get', { key: 'prefs' });
    let prefs = null;
    if (prefsResponse.ok && prefsResponse.result && prefsResponse.result.found && prefsResponse.result.value) prefs = prefsResponse.result.value;
    const read = await request('workspace.readText', { path: PROJECT_PATH });
    let project;
    let existed = false;
    if (read.ok) {
      const text = read.result && typeof read.result.text === 'string' ? read.result.text : '';
      let parsed;
      try { parsed = JSON.parse(text); } catch (error) { throw new Error('project.json is not valid JSON: ' + errText(error)); }
      project = normalizeProject(parsed);
      state.lastSeenText = text;
      state.savedText = text;
      existed = true;
    } else if (/not found/i.test(String(read.error || ''))) {
      project = seedProject();
    } else {
      throw new Error(read.error || 'Could not read project.json.');
    }
    state.project = project;
    state.ready = true;
    state.view = 'canvas';
    state.tool = 'select';
    state.linkFrom = null;
    state.selected = null;
    state.lastInvalidText = null;
    const vp = prefs && prefs.viewport;
    if (vp && isFinite(Number(vp.x)) && isFinite(Number(vp.y)) && isFinite(Number(vp.zoom))) {
      state.viewport = { x: Number(vp.x), y: Number(vp.y), zoom: clamp(Number(vp.zoom), 0.3, 1.8) };
    }
    renderAll();
    if (!existed) {
      await enqueue(async () => {
        await writeProjectText(serializeProject(project));
        await createRevision('Initial project', project);
        setSaved('Revision saved');
      });
      fitView();
    } else if (!prefs) {
      fitView();
    } else {
      applyViewport();
    }
    setSaved('Loaded');
  }

  /* ---------- revisions ---------- */
  async function loadRevisions() {
    state.revisionsLoading = true;
    renderRevisions();
    const filesResponse = await request('workspace.files', { subpath: 'flow-canvas/revisions' });
    const revisions = [];
    if (filesResponse.ok) {
      const files = (filesResponse.result.files || [])
        .filter((file) => typeof file.path === 'string' && file.path.startsWith(REVISIONS_DIR) && file.path.endsWith('.json'))
        .sort((a, b) => b.path.localeCompare(a.path))
        .slice(0, 16);
      for (const file of files) {
        const read = await request('workspace.readText', { path: file.path });
        if (!read.ok) continue;
        try {
          const snapshot = JSON.parse(read.result.text);
          revisions.push({
            path: file.path,
            label: typeof snapshot.label === 'string' && snapshot.label ? snapshot.label : 'Revision',
            at: typeof snapshot.at === 'number' ? snapshot.at : 0,
            artifacts: snapshot.project && Array.isArray(snapshot.project.artifacts) ? snapshot.project.artifacts.length : 0,
          });
        } catch (error) { /* ignore invalid snapshots */ }
      }
    }
    state.revisions = revisions;
    state.revisionsLoading = false;
    if (state.view === 'revisions') renderRevisions();
  }
  function renderRevisions() {
    if (state.revisionsLoading) { el.revList.innerHTML = '<div class="rev-empty">Loading revisions…</div>'; return; }
    if (!state.revisions.length) { el.revList.innerHTML = '<div class="rev-empty">No revisions yet. Edits in the canvas are recorded here automatically.</div>'; return; }
    el.revList.innerHTML = state.revisions.map((rev) => {
      const when = rev.at ? new Date(rev.at).toLocaleString() : '';
      return '<div class="rev-row" data-rev-path="' + esc(rev.path) + '"><div class="rev-info"><b>' + esc(rev.label) + '</b><span>' + esc(when) + ' · ' + rev.artifacts + (rev.artifacts === 1 ? ' artifact' : ' artifacts') + ' · ' + esc(rev.path.replace(REVISIONS_DIR, '')) + '</span></div><button type="button" data-restore="' + esc(rev.path) + '">Restore</button></div>';
    }).join('');
  }
  async function restoreRevision(path) {
    const read = await request('workspace.readText', { path });
    if (!read.ok) { showToast('Could not read revision: ' + read.error, true); return; }
    let snapshot;
    try { snapshot = JSON.parse(read.result.text); } catch (error) { showToast('This revision file is not valid JSON.', true); return; }
    let project;
    try { project = normalizeProject(snapshot.project); } catch (error) { showToast('This revision cannot be restored: ' + errText(error), true); return; }
    state.project = project;
    state.selected = null;
    state.linkFrom = null;
    state.lastSeenText = null;
    state.view = 'canvas';
    renderAll();
    fitView();
    await saveProject('Restored ' + (snapshot.label || 'revision'));
    showToast('Restored revision · saved as a new revision');
  }

  /* ---------- interactions ---------- */
  function setView(view) {
    if (!state.ready) return;
    state.view = view;
    renderAll();
    if (view === 'revisions') void loadRevisions();
  }
  function setViewMode(mode) {
    if (!state.ready || !state.project || state.project.viewMode === mode) return;
    state.project.viewMode = mode;
    renderAll();
    void saveProject('View: ' + (mode === 'wireframe' ? 'Wireframe' : 'Design'), { revision: false });
  }
  function select(artifactId, elementId) {
    state.selected = artifactId ? { artifactId, elementId: elementId || null } : null;
    renderFrames();
    renderWires();
    renderInspector();
  }
  function addArtifact() {
    if (!state.ready) return;
    let n = 1;
    while (artifactById('new-screen-' + n)) n += 1;
    const maxX = state.project.artifacts.reduce((value, item) => Math.max(value, item.x + item.width), 0);
    const wireframe = state.project.viewMode === 'wireframe';
    const artifact = {
      id: 'new-screen-' + n,
      title: 'New screen ' + n,
      x: maxX + 44,
      y: 120,
      width: 260,
      height: 300,
      stage: wireframe ? 'wireframe' : 'designed',
      elements: [
        { id: 'new-screen-' + n + '-eyebrow', kind: 'eyebrow', text: 'New screen' },
        { id: 'new-screen-' + n + '-heading', kind: 'heading', text: 'What this screen is for' },
        { id: 'new-screen-' + n + '-body', kind: 'body', text: 'Describe the content and the next action.' },
        { id: 'new-screen-' + n + '-button', kind: 'button', text: 'Continue' },
        { id: 'new-screen-' + n + '-card', kind: 'card', text: 'A first card' },
      ],
    };
    state.project.artifacts.push(artifact);
    state.selected = { artifactId: artifact.id, elementId: null };
    renderAll();
    fitView();
    void saveProject('Added ' + artifact.title);
  }
  function designFromWireframe(artifactId) {
    const artifact = artifactById(artifactId);
    if (!artifact || artifact.stage !== 'wireframe') return;
    artifact.stage = 'designed';
    renderAll();
    void saveProject('Designed ' + artifact.title);
    showToast('Designed ' + artifact.title);
  }
  function toggleLinkTool() {
    if (!state.ready) return;
    state.tool = state.tool === 'link' ? 'select' : 'link';
    state.linkFrom = null;
    state.selected = null;
    renderAll();
    if (state.tool === 'link') showToast('Link tool · click a source artifact, then its target');
  }
  function handleLinkClick(artifactId) {
    if (!state.linkFrom) {
      state.linkFrom = artifactId;
      renderFrames();
      showToast('Now click the target artifact');
      return;
    }
    const from = state.linkFrom;
    state.linkFrom = null;
    state.tool = 'select';
    if (from === artifactId) { renderAll(); return; }
    if (!state.project.links.some((link) => link.from === from && link.to === artifactId)) {
      state.project.links.push({ from, to: artifactId, label: 'on click' });
      void saveProject('Linked ' + (artifactById(from)?.title || from) + ' → ' + (artifactById(artifactId)?.title || artifactId));
    }
    renderAll();
  }
  function applyElementText() {
    const info = selectedInfo();
    if (!info || !info.element) return;
    const next = el.insText.value.trim();
    if (info.element.text === next) { showToast('Nothing changed'); return; }
    info.element.text = next;
    renderAll();
    void saveProject('Edited ' + (KIND_LABELS[info.element.kind] || 'element').toLowerCase() + ' in ' + info.artifact.title);
    showToast('Text updated');
  }
  function sendSelectionToAgent() {
    const info = selectedInfo();
    if (!info) return;
    const modeLabel = state.project.viewMode === 'wireframe' ? 'Wireframe' : 'Design';
    let label;
    let text;
    if (info.element) {
      label = info.artifact.title + ' · ' + modeLabel + ' › ' + (KIND_LABELS[info.element.kind] || info.element.kind);
      if (label.length > 80) label = label.slice(0, 79) + '…';
      text = [
        'Flow canvas project: ' + state.project.title,
        'Workspace project file: ' + PROJECT_PATH,
        'Canvas view: ' + modeLabel,
        'Artifact: "' + info.artifact.title + '" (id: ' + info.artifact.id + ', stage: ' + info.artifact.stage + ', frame ' + info.artifact.x + ',' + info.artifact.y + ' ' + info.artifact.width + '×' + info.artifact.height + ')',
        'Selected element: "' + info.element.id + '" (' + info.element.kind + ')',
        'Current text: ' + (info.element.text ? '"' + info.element.text + '"' : '(empty)'),
      ].join('\n');
    } else {
      label = info.artifact.title + ' · ' + (info.artifact.stage === 'designed' ? 'Designed' : 'Wireframe');
      const elements = info.artifact.elements.map((item) => '  - ' + item.id + ' [' + item.kind + ']: ' + (item.text || '')).join('\n');
      const links = state.project.links.filter((link) => link.from === info.artifact.id || link.to === info.artifact.id).map((link) => link.from + ' → ' + link.to + ' (' + link.label + ')').join('; ') || 'none';
      text = [
        'Flow canvas project: ' + state.project.title,
        'Workspace project file: ' + PROJECT_PATH,
        'Canvas view: ' + modeLabel,
        'Selected artifact: "' + info.artifact.title + '" (id: ' + info.artifact.id + ', stage: ' + info.artifact.stage + ', frame ' + info.artifact.x + ',' + info.artifact.y + ' ' + info.artifact.width + '×' + info.artifact.height + ')',
        'Elements:',
        elements,
        'Links: ' + links,
      ].join('\n');
    }
    request('agent.attachContext', { key: info.artifact.id + ':' + (info.element ? info.element.id : 'artifact'), label, text }).then((response) => {
      if (response.ok) showToast('Selection sent to the Agent composer');
      else showToast('Agent context failed: ' + (response.error || 'unknown'), true);
    });
  }

  async function reloadFromDisk(manual) {
    if (!state.ready || !state.project || !state.granted || !state.write) return;
    if (!manual && (state.dragging || (document.activeElement && document.activeElement === el.insText))) return;
    const read = await request('workspace.readText', { path: PROJECT_PATH });
    if (!read.ok) { if (manual) showToast('Could not reload: ' + read.error, true); return; }
    const text = read.result && typeof read.result.text === 'string' ? read.result.text : '';
    if (text === state.lastSeenText) { if (manual) showToast('Project is already up to date'); return; }
    if (text === state.lastInvalidText) { if (manual) showToast('project.json is still invalid', true); return; }
    let project;
    try {
      project = normalizeProject(JSON.parse(text));
    } catch (error) {
      state.lastInvalidText = text;
      showToast('project.json is invalid: ' + errText(error), true);
      return;
    }
    state.project = project;
    state.lastSeenText = text;
    state.savedText = text;
    state.lastInvalidText = null;
    pruneSelection();
    if (state.view === 'revisions') state.view = 'canvas';
    renderAll();
    await enqueue(async () => {
      await createRevision(manual ? 'Reloaded project.json' : 'External update', project);
      setSaved('Revision saved');
    });
    showToast(manual ? 'Reloaded project.json' : 'Project updated from project.json');
  }

  /* ---------- event wiring ---------- */
  el.viewSeg.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-view]');
    if (button) setView(button.dataset.view);
  });
  el.modeSeg.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-mode]');
    if (button) setViewMode(button.dataset.mode);
  });
  el.addArtifact.addEventListener('click', addArtifact);
  el.linkBtn.addEventListener('click', toggleLinkTool);
  el.reloadBtn.addEventListener('click', () => void reloadFromDisk(true));
  el.revRefresh.addEventListener('click', () => void loadRevisions());
  el.revList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-restore]');
    if (button) void restoreRevision(button.dataset.restore);
  });
  el.onboarding.addEventListener('click', (event) => {
    if (event.target.closest('#ob-choose')) void chooseWorkspace();
    if (event.target.closest('#ob-retry')) void refreshWorkspace();
  });
  el.frames.addEventListener('click', (event) => {
    const designButton = event.target.closest('[data-design-artifact]');
    if (designButton) { designFromWireframe(designButton.dataset.designArtifact); return; }
    if (state.dragging && state.dragging.moved) return;
    const card = event.target.closest('.artboard');
    if (!card) return;
    const artifactId = card.dataset.artifactId;
    if (state.tool === 'link') { handleLinkClick(artifactId); return; }
    const elementNode = event.target.closest('[data-element-id]');
    const ctaOnly = state.project.viewMode === 'design' && artifactById(artifactId)?.stage === 'wireframe';
    if (elementNode && !ctaOnly) {
      select(artifactId, elementNode.dataset.elementId);
    } else {
      select(artifactId, null);
    }
  });
  el.frames.addEventListener('pointerdown', (event) => {
    const label = event.target.closest('[data-drag-artifact]');
    if (!label || !state.ready) return;
    if (state.tool === 'link') return;
    const artifact = artifactById(label.dataset.dragArtifact);
    if (!artifact) return;
    event.preventDefault();
    state.dragging = { id: artifact.id, startX: event.clientX, startY: event.clientY, origX: artifact.x, origY: artifact.y, moved: false };
  });
  window.addEventListener('pointermove', (event) => {
    if (state.dragging) {
      const drag = state.dragging;
      const dx = (event.clientX - drag.startX) / state.viewport.zoom;
      const dy = (event.clientY - drag.startY) / state.viewport.zoom;
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
      const artifact = artifactById(drag.id);
      if (artifact) {
        artifact.x = Math.round(drag.origX + dx);
        artifact.y = Math.round(drag.origY + dy);
        const node = el.frames.querySelector('[data-artifact-id="' + drag.id + '"]');
        if (node) { node.style.left = artifact.x + 'px'; node.style.top = artifact.y + 'px'; }
        renderWires();
      }
      return;
    }
    if (state.panning) {
      const pan = state.panning;
      state.viewport.x = pan.x + (event.clientX - pan.startX);
      state.viewport.y = pan.y + (event.clientY - pan.startY);
      applyViewport();
    }
  });
  window.addEventListener('pointerup', () => {
    if (state.dragging) {
      const drag = state.dragging;
      state.dragging = null;
      if (drag.moved) {
        const artifact = artifactById(drag.id);
        renderAll();
        if (artifact) void saveProject('Moved ' + artifact.title);
      }
    }
    if (state.panning) {
      state.panning = null;
      el.canvasView.classList.remove('panning');
      schedulePrefsSave();
    }
  });
  el.canvasView.addEventListener('pointerdown', (event) => {
    if (!state.ready || event.button !== 0) return;
    if (event.target.closest('.artboard, .inspector, .zoom-pill, .toast')) return;
    state.panning = { startX: event.clientX, startY: event.clientY, x: state.viewport.x, y: state.viewport.y };
    el.canvasView.classList.add('panning');
  });
  el.canvasView.addEventListener('wheel', (event) => {
    if (!state.ready) return;
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      const rect = el.canvasView.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * 0.0024);
      zoomBy(factor, event.clientX - rect.left, event.clientY - rect.top);
    } else {
      state.viewport.x -= event.deltaX;
      state.viewport.y -= event.deltaY;
      applyViewport();
      schedulePrefsSave();
    }
  }, { passive: false });
  el.zoomIn.addEventListener('click', () => zoomBy(1.14));
  el.zoomOut.addEventListener('click', () => zoomBy(1 / 1.14));
  el.zoomFit.addEventListener('click', fitView);
  el.insApply.addEventListener('click', applyElementText);
  el.insSend.addEventListener('click', sendSelectionToAgent);
  document.getElementById('ins-close').addEventListener('click', () => select(null, null));
  el.insText.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); applyElementText(); }
  });

  setInterval(() => { if (state.ready && state.view === 'canvas') void reloadFromDisk(false); }, 3000);

  refreshWorkspace();
})();
