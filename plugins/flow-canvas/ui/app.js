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
  const ROOT_DIR = 'flow-canvas/';
  const PROJECT_PATH = 'flow-canvas/project.json';
  const REVISIONS_DIR = 'flow-canvas/revisions/';
  const ARTIFACTS_DIR = 'flow-canvas/artifacts/';
  const REVISION_FILES_DIR = 'flow-canvas/revision-files/';
  const REVISION_PATH_RE = /^flow-canvas\/revisions\/[^/]+\.json$/;
  const ARTIFACTS_REL_DIR = 'artifacts/';
  const KINDS = ['eyebrow', 'heading', 'body', 'button', 'image', 'card', 'caption'];
  const KIND_LABELS = { eyebrow: 'Eyebrow', heading: 'Heading', body: 'Body', button: 'Button', image: 'Image', card: 'Card', caption: 'Caption' };
  const WIDTH_MIN = 160;
  const WIDTH_MAX = 1600;
  const HEIGHT_MIN = 140;
  const HEIGHT_MAX = 1200;
  const HTML_WIDTH = 1440;
  const HTML_HEIGHT = 900;
  const WIRE_WIDTH = 260;
  const WIRE_HEIGHT = 300;
  const REV_MAX = 1000000000;
  const COORD_MIN = -10000;
  const COORD_MAX = 30000;
  const ZOOM_MIN = 0.1;
  const ZOOM_MAX = 1.8;
  const DRAG_THRESHOLD = 3;
  const AGENT_TEXT_LIMIT = 6000;
  const AGENT_MAX_ARTIFACTS = 8;
  const REVISION_FILES_MAX = 120;
  const REVISION_TEXT_LIMIT = 3000000;
  const FRAME_PRESETS = [
    { id: 'desktop', label: 'Desktop', width: 1440, height: 900 },
    { id: 'laptop', label: 'Laptop', width: 1280, height: 800 },
    { id: 'tablet', label: 'Tablet', width: 768, height: 1024 },
    { id: 'mobile', label: 'Mobile', width: 390, height: 844 },
  ];
  const DEVICE_SHELLS = ['iphone'];
  const DEVICE_LABELS = { iphone: 'iPhone' };
  // Keep in sync with --device-bezel / the device CSS for the canvas and preview overlay.
  const DEVICE_BEZEL = 12;
  function normalizeDevice(value) {
    return DEVICE_SHELLS.includes(value) ? value : null;
  }

  const root = document.getElementById('app');
  const el = {
    count: document.getElementById('count'),
    viewSeg: document.getElementById('view-seg'),
    modeSeg: document.getElementById('mode-seg'),
    saved: document.getElementById('saved-status'),
    savedWrap: document.getElementById('saved-wrap'),
    savedIcon: document.getElementById('saved-icon'),
    countNum: document.getElementById('count-num'),
    countWord: document.getElementById('count-word'),
    previewBtn: document.getElementById('preview-btn'),
    insPreview: document.getElementById('ins-preview'),
    previewLayer: document.getElementById('preview-layer'),
    previewTitle: document.getElementById('preview-title'),
    previewMeta: document.getElementById('preview-meta'),
    previewBody: document.getElementById('preview-body'),
    previewArt: document.getElementById('preview-art'),
    previewFrame: document.getElementById('preview-frame'),
    previewFit: document.getElementById('preview-fit'),
    previewActual: document.getElementById('preview-actual'),
    previewClose: document.getElementById('preview-close'),
    addArtifact: document.getElementById('add-artifact'),
    linkBtn: document.getElementById('link-btn'),
    reloadBtn: document.getElementById('reload-btn'),
    canvasView: document.getElementById('canvas-view'),
    world: document.getElementById('world'),
    wires: document.getElementById('wires'),
    frames: document.getElementById('frames'),
    emptyCanvas: document.getElementById('empty-canvas'),
    emptyAdd: document.getElementById('empty-add'),
    inspector: document.getElementById('inspector'),
    insEyebrow: document.getElementById('ins-eyebrow'),
    insTitle: document.getElementById('ins-title'),
    insMeta: document.getElementById('ins-meta'),
    insRenameWrap: document.getElementById('ins-rename-wrap'),
    insTitleInput: document.getElementById('ins-title-input'),
    insRenameBtn: document.getElementById('ins-rename-btn'),
    insPresetWrap: document.getElementById('ins-preset-wrap'),
    insPreset: document.getElementById('ins-preset'),
    insDeviceWrap: document.getElementById('ins-device-wrap'),
    insDevice: document.getElementById('ins-device'),
    insTextWrap: document.getElementById('ins-text-wrap'),
    insText: document.getElementById('ins-text'),
    insApply: document.getElementById('ins-apply'),
    insInteract: document.getElementById('ins-interact'),
    insSend: document.getElementById('ins-send'),
    insHint: document.getElementById('ins-hint'),
    insClose: document.getElementById('ins-close'),
    insActions: document.getElementById('ins-actions'),
    insAlignWrap: document.getElementById('ins-align-wrap'),
    insAlignRow: document.getElementById('ins-align-row'),
    insDistributeRow: document.getElementById('ins-distribute-row'),
    insEditActions: document.getElementById('ins-edit-actions'),
    insDuplicate: document.getElementById('ins-duplicate'),
    insFront: document.getElementById('ins-front'),
    insBack: document.getElementById('ins-back'),
    insDelete: document.getElementById('ins-delete'),
    insConfirm: document.getElementById('ins-confirm'),
    insConfirmText: document.getElementById('ins-confirm-text'),
    insConfirmCancel: document.getElementById('ins-confirm-cancel'),
    insConfirmDelete: document.getElementById('ins-confirm-delete'),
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
    assetBaseUrl: null,
    project: null,
    savedText: null,
    lastSeenText: null,
    lastInvalidText: null,
    selectedArtifacts: [],
    selectedElementId: null,
    view: 'canvas',
    tool: 'select',
    linkFrom: null,
    viewport: { x: 20, y: 20, zoom: 0.75 },
    revisions: [],
    revisionsLoading: false,
    dragging: null,
    resizing: null,
    panning: null,
    marquee: null,
    spaceDown: false,
    suppressClickUntil: 0,
    deleteConfirm: false,
    nudgeDirty: false,
    nudgeLabel: null,
    toastTimer: null,
    prefsTimer: null,
    revisionSeq: 0,
    renderNonce: 0,
    previewArtifactId: null,
    fullPreviewId: null,
    fullPreviewMode: 'fit',
    missingSources: new Set(),
    renameCommittedAt: 0,
  };

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const errText = (error) => (error && error.message ? error.message : String(error));
  const slug = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || 'revision';
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const num = (value, fallback, min, max) => { const parsed = Number(value); return isFinite(parsed) ? clamp(parsed, min, max) : fallback; };

  function hashKey(text) {
    const value = String(text || '');
    let hash = 0x811c9dc5;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(36);
  }
  function isTypingTarget(target) {
    let node = target;
    if (!node || node.nodeType !== 1) node = document.activeElement;
    if (!node || node.nodeType !== 1) return false;
    const tag = node.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(node.isContentEditable);
  }
  function typingNow(event) {
    return isTypingTarget(event && event.target) || isTypingTarget(document.activeElement);
  }
  function markClickSuppressed() {
    state.suppressClickUntil = Date.now() + 400;
  }
  function clickSuppressed() {
    return Date.now() < state.suppressClickUntil;
  }
  function clipLabel(text) {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    return value.length > 80 ? value.slice(0, 79) + '…' : value;
  }

  function showToast(message, isError) {
    el.toast.textContent = message;
    el.toast.className = 'toast' + (isError ? ' error' : '');
    el.toast.hidden = false;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { el.toast.hidden = true; }, isError ? 5200 : 2800);
  }
  function setSaved(text) {
    const value = text || '';
    el.saved.textContent = value;
    const failed = /fail/i.test(value);
    el.savedWrap.classList.toggle('failed', failed);
    el.savedWrap.setAttribute('data-tip', value || 'Saved');
    if (el.savedIcon) el.savedIcon.setAttribute('href', failed ? '#i-failed' : '#i-check');
  }

  /* ---------- project model (schema v2) ---------- */
  function emptyProject() {
    return { version: 2, title: 'Untitled flow', viewMode: 'design', artifacts: [], links: [] };
  }
  function presetById(id) {
    return FRAME_PRESETS.find((preset) => preset.id === id) || null;
  }
  function presetForFrame(width, height) {
    return FRAME_PRESETS.find((preset) => preset.width === width && preset.height === height) || null;
  }
  // Artifact source paths are relative to the flow-canvas/ folder and must stay
  // inside artifacts/: safe segments only, no traversal, ending in .html.
  function normalizeSource(rawSource, id) {
    const fallback = ARTIFACTS_REL_DIR + id + '/index.html';
    if (typeof rawSource !== 'string') return fallback;
    const source = rawSource.trim();
    if (!source || source.length > 200) return fallback;
    if (source.charAt(0) === '/' || source.indexOf('\\') !== -1) return fallback;
    if (/[\u0000-\u001f\u007f]/.test(source)) return fallback;
    const segments = source.split('/');
    if (segments.length < 2 || segments.length > 8) return fallback;
    if (segments[0] !== 'artifacts') return fallback;
    for (const segment of segments) {
      if (!segment || segment === '.' || segment === '..') return fallback;
      if (!/^[A-Za-z0-9._-]+$/.test(segment)) return fallback;
    }
    if (!segments[segments.length - 1].endsWith('.html')) return fallback;
    return source;
  }
  function isSafeArtifactRelPath(relPath) {
    if (typeof relPath !== 'string' || !relPath || relPath.length > 220) return false;
    if (relPath.indexOf('..') !== -1 || relPath.indexOf('\\') !== -1) return false;
    if (!relPath.startsWith(ARTIFACTS_REL_DIR)) return false;
    return /^artifacts\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(relPath);
  }

  function normalizeProject(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Project JSON must be an object.');
    if (raw.version !== 2) throw new Error('Project version must be 2.');
    if (!Array.isArray(raw.artifacts)) throw new Error('Project artifacts must be an array.');
    const ids = Object.create(null);
    const artifacts = raw.artifacts.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Artifact ' + index + ' is not an object.');
      const id = String(item.id || '').trim();
      if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id) || ids[id]) throw new Error('Artifact ids must be unique kebab-case slugs.');
      ids[id] = true;
      let type;
      if (item.type === undefined || item.type === null) {
        type = Array.isArray(item.elements) ? 'wireframe' : 'html';
      } else if (item.type === 'html' || item.type === 'wireframe') {
        type = item.type;
      } else {
        throw new Error('Artifact "' + id + '" has an invalid type.');
      }
      const title = String(item.title || id).slice(0, 80);
      const x = num(item.x, 40 + index * 40, COORD_MIN, COORD_MAX);
      const y = num(item.y, 100 + index * 20, COORD_MIN, COORD_MAX);
      if (type === 'html') {
        const revRaw = Number(item.rev);
        const rev = isFinite(revRaw) ? clamp(Math.trunc(revRaw), 0, REV_MAX) : 0;
        const device = normalizeDevice(item.device);
        return {
          id,
          title,
          type: 'html',
          x,
          y,
          width: num(item.width, HTML_WIDTH, WIDTH_MIN, WIDTH_MAX),
          height: num(item.height, HTML_HEIGHT, HEIGHT_MIN, HEIGHT_MAX),
          source: normalizeSource(item.source, id),
          rev,
          ...(device ? { device } : {}),
        };
      }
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
        title,
        type: 'wireframe',
        x,
        y,
        width: num(item.width, WIRE_WIDTH, WIDTH_MIN, WIDTH_MAX),
        height: num(item.height, WIRE_HEIGHT, HEIGHT_MIN, HEIGHT_MAX),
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
      version: 2,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 80) : 'Untitled flow',
      viewMode: raw.viewMode === 'wireframe' ? 'wireframe' : 'design',
      artifacts,
      links,
    };
  }

  /* ---------- persistence ---------- */
  let saveQueue = Promise.resolve();
  let pendingSaves = 0;
  function enqueue(task) {
    pendingSaves += 1;
    saveQueue = saveQueue.then(task).catch((error) => {
      showToast('Could not save: ' + errText(error), true);
      setSaved('Save failed');
    }).finally(() => {
      pendingSaves -= 1;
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

  // A revision snapshots project.json AND copies every text file under
  // flow-canvas/artifacts/ (HTML/CSS/JS) into flow-canvas/revision-files/<base>/.
  // The revision JSON (metadata) is always written last.
  async function createRevision(label, project) {
    const at = Date.now();
    state.revisionSeq += 1;
    const base = String(at).padStart(14, '0') + '-' + String(state.revisionSeq).padStart(3, '0') + '-' + slug(label);
    const fileName = REVISIONS_DIR + base + '.json';

    let listedPaths = [];
    try {
      const listed = await request('workspace.files', { subpath: 'flow-canvas/artifacts' });
      if (listed && listed.ok && listed.result && Array.isArray(listed.result.files)) {
        listedPaths = listed.result.files
          .map((file) => (file && typeof file.path === 'string' ? file.path : ''))
          .filter((path) => path.startsWith(ARTIFACTS_DIR))
          .slice(0, REVISION_FILES_MAX);
      }
    } catch (error) {
      listedPaths = [];
    }

    const files = {};
    let totalChars = 0;
    for (const path of listedPaths) {
      if (totalChars > REVISION_TEXT_LIMIT) break;
      let read;
      try {
        read = await request('workspace.readText', { path });
      } catch (error) {
        continue;
      }
      if (!read || !read.ok) continue;
      const text = read.result && typeof read.result.text === 'string' ? read.result.text : null;
      if (typeof text !== 'string') continue;
      totalChars += text.length;
      const relPath = path.slice(ROOT_DIR.length);
      const copyPath = REVISION_FILES_DIR + base + '/' + relPath;
      const write = await request('workspace.writeText', { path: copyPath, text });
      if (!write || !write.ok) throw new Error((write && write.error) || 'Could not copy artifact file into the revision.');
      files[relPath] = copyPath;
      if (totalChars > REVISION_TEXT_LIMIT) break;
    }

    const meta = { at, label, project, files };
    const payload = JSON.stringify(meta, null, 2) + '\n';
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

  // Checks which HTML artifact source files exist in the workspace. Errors that
  // mean "missing file" mark the artifact as missing; other errors (too large,
  // unreadable but present) keep the iframe.
  async function refreshMissingSources() {
    const project = state.project;
    const missing = new Set();
    if (!project) { state.missingSources = missing; return missing; }
    const targets = project.artifacts.filter((artifact) => artifact.type === 'html');
    await Promise.all(targets.map(async (artifact) => {
      if (!state.assetBaseUrl) { missing.add(artifact.id); return; }
      let response;
      try {
        response = await request('workspace.readText', { path: ROOT_DIR + artifact.source });
      } catch (error) {
        return;
      }
      if (response && response.ok) return;
      const error = String((response && response.error) || '');
      if (/not found/i.test(error)) missing.add(artifact.id);
    }));
    if (state.project !== project) return state.missingSources;
    state.missingSources = missing;
    return missing;
  }

  /* ---------- rendering ---------- */
  function artifactById(id) {
    return state.project ? state.project.artifacts.find((item) => item.id === id) || null : null;
  }
  function frameNode(id) {
    return el.frames.querySelector('.artboard[data-artifact-id="' + id + '"]');
  }
  function selectedInfo() {
    if (!state.project || state.selectedArtifacts.length !== 1) return null;
    const artifact = artifactById(state.selectedArtifacts[0]);
    if (!artifact) return null;
    const elementAllowed = artifact.type === 'wireframe' && state.project.viewMode === 'wireframe' && state.selectedElementId;
    const element = elementAllowed ? artifact.elements.find((item) => item.id === state.selectedElementId) || null : null;
    return { artifact, element };
  }
  function selectedArtifactsList() {
    if (!state.project) return [];
    const out = [];
    for (const id of state.selectedArtifacts) {
      const artifact = artifactById(id);
      if (artifact) out.push(artifact);
    }
    return out;
  }
  function pruneSelection() {
    if (!state.project) {
      state.selectedArtifacts = [];
      state.selectedElementId = null;
      state.previewArtifactId = null;
      return;
    }
    const existing = new Set(state.project.artifacts.map((item) => item.id));
    const next = [];
    for (const id of state.selectedArtifacts) {
      if (existing.has(id) && !next.includes(id)) next.push(id);
    }
    state.selectedArtifacts = next;
    if (next.length !== 1) {
      state.selectedElementId = null;
    } else if (state.selectedElementId) {
      const artifact = artifactById(next[0]);
      const allowed = Boolean(artifact && artifact.type === 'wireframe' && state.project.viewMode === 'wireframe');
      if (!allowed || !artifact.elements.some((item) => item.id === state.selectedElementId)) state.selectedElementId = null;
    }
    if (state.previewArtifactId) {
      const previewed = artifactById(state.previewArtifactId);
      const keep = Boolean(previewed && previewed.type === 'html' && state.project.viewMode === 'design' && next.length === 1 && next[0] === state.previewArtifactId);
      if (!keep) state.previewArtifactId = null;
    }
    state.deleteConfirm = false;
  }
  function widthPercent(text, min, max) {
    const length = String(text || '').length;
    return clamp(46 + length * 2.2, min, max);
  }

  function wireElementHtml(element) {
    const classes = ['el', 'wf-' + element.kind];
    let style = '';
    if (element.kind === 'eyebrow') classes.push('wf-kicker');
    else if (element.kind === 'heading') { classes.push('tall'); style = ' style="width:' + Math.round(widthPercent(element.text, 58, 94)) + '%"'; }
    else if (element.kind === 'body') { classes.push('wf-body'); style = ' style="width:' + Math.round(widthPercent(element.text, 40, 88)) + '%"'; }
    else if (element.kind === 'caption') { classes.push('wf-caption', 'wf-body'); style = ' style="width:' + Math.round(widthPercent(element.text, 40, 88)) + '%"'; }
    else if (element.kind === 'button') classes.push('wf-button');
    else if (element.kind === 'image') classes.push('wf-image');
    else classes.push('wf-card');
    const attrs = ' class="' + classes.join(' ') + '" data-element-id="' + esc(element.id) + '" data-kind="' + esc(element.kind) + '"' + style;
    if (element.kind === 'card') return '<div' + attrs + '><i></i><i></i></div>';
    return '<div' + attrs + '></div>';
  }
  function wirePage(artifact) {
    const elements = artifact.elements.map((element) => wireElementHtml(element)).join('');
    return '<div class="wire-page">' + elements + '<div class="wire-note">Wireframe draft</div></div>';
  }
  // HTML artifacts cannot be wireframed: show a grayscale stand-in, never the iframe.
  function wireHtmlPage() {
    return '<div class="wire-page wire-html">' +
      '<div class="wf-kicker"></div>' +
      '<div class="wf-heading tall" style="width:72%"></div>' +
      '<div class="wf-body" style="width:88%"></div>' +
      '<div class="wf-body" style="width:64%"></div>' +
      '<div class="wf-image"></div>' +
      '<div class="wf-card"><i></i><i></i></div>' +
      '<div class="wire-note">HTML design · view in Design</div>' +
      '</div>';
  }
  function ctaPage(artifact) {
    return '<div class="page cta-page">' +
      '<span class="cta-icon">◇</span>' +
      '<div class="cta-title">This artifact is still a wireframe</div>' +
      '<div class="cta-copy">No HTML design yet. Ask the Agent to build this screen as a real HTML artifact.</div>' +
      '<button type="button" class="cta-btn" data-design-artifact="' + esc(artifact.id) + '">Ask Agent to design →</button>' +
      '</div>';
  }
  function missingHtml(artifact) {
    return '<div class="html-missing">' +
      '<div class="missing-icon">◇</div>' +
      '<div class="missing-title">No HTML yet</div>' +
      '<code class="missing-path">' + esc(ROOT_DIR + artifact.source) + '</code>' +
      '<div class="missing-hint">Ask the Agent to build this screen inside <code>flow-canvas/</code>.</div>' +
      '</div>';
  }
  function labelFor(artifact) {
    const wire = state.project.viewMode === 'wireframe';
    if (artifact.type === 'html') return artifact.title + (wire ? ' · design (hidden in wireframe)' : ' · design');
    return artifact.title + ' · wireframe';
  }
  function isMissingHtml(artifact) {
    return artifact.type === 'html' && (state.missingSources.has(artifact.id) || !state.assetBaseUrl);
  }
  function htmlAssetUrl(artifact) {
    if (!state.assetBaseUrl) return '';
    return state.assetBaseUrl + ROOT_DIR + artifact.source + '?rev=' + artifact.rev + '&r=' + state.renderNonce;
  }
  // Frame key: as long as it matches, an artboard keeps its DOM node (and its
  // iframe, so selection/rename/save never reload the HTML).
  function frameKeyFor(artifact) {
    const viewMode = state.project.viewMode;
    const preview = artifact.type === 'html' && state.previewArtifactId === artifact.id ? 1 : 0;
    const missing = isMissingHtml(artifact) ? 1 : 0;
    const source = artifact.type === 'html' ? artifact.source : '';
    const rev = artifact.type === 'html' ? artifact.rev : '';
    const device = artifact.type === 'html' ? artifact.device || '' : '';
    return [artifact.type, viewMode, source, rev, device, missing, state.renderNonce, preview].join('|');
  }
  function artboardClasses(artifact) {
    const wireView = state.project.viewMode === 'wireframe';
    const classes = ['artboard', artifact.type === 'html' ? 'html-artifact' : 'wireframe-artifact'];
    if (wireView || artifact.type === 'wireframe') classes.push('wire');
    if (state.selectedArtifacts.includes(artifact.id)) classes.push('selected');
    if (state.linkFrom === artifact.id) classes.push('link-source');
    if (artifact.type === 'html' && state.previewArtifactId === artifact.id) classes.push('previewing');
    if (artifact.type === 'html' && artifact.device) classes.push('device-' + artifact.device);
    return classes;
  }
  function labelHtml(artifact) {
    return '<div class="card-label" data-drag-artifact="' + esc(artifact.id) + '"><span class="grip"></span>' + esc(labelFor(artifact)) + '</div>';
  }
  function frameInnerHtml(artifact) {
    const viewMode = state.project.viewMode;
    const label = labelHtml(artifact);
    if (artifact.type === 'html') {
      if (viewMode === 'wireframe') return label + wireHtmlPage();
      const previewing = state.previewArtifactId === artifact.id;
      const missing = isMissingHtml(artifact);
      const device = artifact.device || '';
      const inner = missing
        ? missingHtml(artifact)
        : '<iframe class="artifact-frame" sandbox="allow-scripts" referrerpolicy="no-referrer" title="' + esc(artifact.title) + '" src="' + esc(htmlAssetUrl(artifact)) + '"></iframe>';
      const shield = previewing ? '' : '<div class="frame-shield" data-drag-artifact="' + esc(artifact.id) + '"></div>';
      const shell = device ? '<div class="device-shell device-' + device + '" aria-hidden="true"></div>' : '';
      const island = device && !missing ? '<span class="device-island" aria-hidden="true"></span>' : '';
      return label + shell + '<div class="html-frame-wrap' + (device ? ' device-screen device-' + device : '') + '">' + inner + shield + island + '</div>';
    }
    if (viewMode === 'wireframe') return label + wirePage(artifact);
    return label + ctaPage(artifact);
  }
  function resizeHandlesHtml() {
    return ['nw', 'ne', 'sw', 'se'].map((dir) => '<span class="resize-handle" data-resize="' + dir + '"></span>').join('');
  }
  function renderFrames() {
    if (!state.project) { el.frames.innerHTML = ''; return; }
    const existing = new Map();
    Array.prototype.slice.call(el.frames.children).forEach((node) => {
      if (!node || !node.classList || !node.classList.contains('artboard') || !node.dataset.artifactId) {
        if (node && node.parentNode) node.remove();
        return;
      }
      existing.set(node.dataset.artifactId, node);
    });
    const keep = new Set();
    const ordered = [];
    state.project.artifacts.forEach((artifact) => {
      const key = frameKeyFor(artifact);
      let node = existing.get(artifact.id) || null;
      if (!node || node.dataset.frameKey !== key) {
        const fresh = document.createElement('article');
        fresh.innerHTML = frameInnerHtml(artifact);
        fresh.dataset.artifactId = artifact.id;
        fresh.dataset.frameKey = key;
        node = fresh;
      }
      node.className = artboardClasses(artifact).join(' ');
      const labelEl = node.querySelector('.card-label');
      if (labelEl) labelEl.innerHTML = '<span class="grip"></span>' + esc(labelFor(artifact));
      const frameEl = node.querySelector('.artifact-frame');
      if (frameEl) frameEl.title = artifact.title;
      node.style.left = artifact.x + 'px';
      node.style.top = artifact.y + 'px';
      node.style.width = artifact.width + 'px';
      node.style.height = artifact.height + 'px';
      keep.add(artifact.id);
      ordered.push(node);
    });
    existing.forEach((node, id) => { if (!keep.has(id)) node.remove(); });
    ordered.forEach((node, index) => {
      const current = el.frames.children[index] || null;
      if (current !== node) el.frames.insertBefore(node, current);
    });
    while (el.frames.children.length > ordered.length) el.frames.lastElementChild.remove();
  }
  // Keeps selection visuals (outline, element highlight, resize handles) in sync
  // without rebuilding frames; used by marquee selection and light updates.
  function syncSelectionDom() {
    if (!state.project) return;
    const singleId = state.selectedArtifacts.length === 1 ? state.selectedArtifacts[0] : null;
    el.frames.querySelectorAll('.resize-handle').forEach((node) => node.remove());
    el.frames.querySelectorAll('.artboard').forEach((node) => {
      node.classList.toggle('selected', state.selectedArtifacts.includes(node.dataset.artifactId));
    });
    if (singleId) {
      const node = frameNode(singleId);
      if (node) node.insertAdjacentHTML('beforeend', resizeHandlesHtml());
    }
    el.frames.querySelectorAll('.el').forEach((node) => {
      const card = node.closest('.artboard');
      const on = Boolean(singleId && card && card.dataset.artifactId === singleId && state.selectedElementId && node.dataset.elementId === state.selectedElementId);
      node.classList.toggle('selected', on);
    });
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
    const artifacts = selectedArtifactsList();
    if (!artifacts.length || state.view !== 'canvas' || !state.ready) { el.inspector.hidden = true; return; }
    el.inspector.hidden = false;
    const viewMode = state.project.viewMode;
    const modeLabel = viewMode === 'wireframe' ? 'Wireframe' : 'Design';
    const confirming = Boolean(state.deleteConfirm);
    const single = artifacts.length === 1;
    const info = single ? selectedInfo() : null;
    const artifact = info ? info.artifact : null;
    const element = info ? info.element : null;
    const count = artifacts.length;

    el.insConfirm.hidden = !confirming;
    el.insEditActions.hidden = confirming;
    el.insActions.hidden = confirming;
    el.insAlignWrap.hidden = confirming || single;
    el.insRenameWrap.hidden = confirming;
    el.insPresetWrap.hidden = true;
    el.insDeviceWrap.hidden = true;
    el.insTextWrap.hidden = true;
    el.insApply.hidden = true;
    el.insInteract.hidden = true;
    el.insInteract.classList.remove('active');
    el.insPreview.hidden = true;

    if (single && artifact) {
      el.insTitleInput.disabled = false;
      if (document.activeElement !== el.insTitleInput) el.insTitleInput.value = artifact.title;

      if (artifact.type === 'html') {
        const previewing = state.previewArtifactId === artifact.id;
        el.insEyebrow.textContent = 'HTML artifact';
        el.insTitle.textContent = artifact.title;
        const device = normalizeDevice(artifact.device);
        el.insMeta.innerHTML =
          '<div class="ins-meta-line"><code>' + esc(ROOT_DIR + artifact.source) + '</code></div>' +
          '<div class="ins-meta-line">' + artifact.width + ' × ' + artifact.height + ' · rev ' + artifact.rev + (device ? ' · ' + esc(DEVICE_LABELS[device]) + ' shell' : '') + '</div>';
        el.insPresetWrap.hidden = confirming;
        const preset = presetForFrame(artifact.width, artifact.height);
        if (document.activeElement !== el.insPreset) el.insPreset.value = preset ? preset.id : 'custom';
        el.insPreset.disabled = confirming;
        el.insDeviceWrap.hidden = confirming || viewMode !== 'design';
        if (document.activeElement !== el.insDevice) el.insDevice.value = device || 'none';
        el.insDevice.disabled = confirming;
        el.insInteract.hidden = confirming || viewMode !== 'design';
        el.insInteract.textContent = previewing ? 'Done' : 'Interact';
        el.insInteract.classList.toggle('active', previewing);
        el.insPreview.hidden = confirming || viewMode !== 'design' || isMissingHtml(artifact);
        el.insSend.textContent = 'Send artifact to Agent';
        el.insHint.textContent = previewing
          ? 'Interact mode · clicks and scroll go to the HTML. Press Esc or Done to move the artifact.'
          : viewMode === 'design'
            ? 'Drag to move · Interact to click inside the HTML · Arrows nudge · Delete removes.'
            : 'HTML artifacts render in Design view. Switch to Design to preview and interact.';
      } else if (element) {
        el.insEyebrow.textContent = 'Element · ' + artifact.title;
        el.insTitle.textContent = KIND_LABELS[element.kind] || element.kind;
        el.insMeta.innerHTML = '<div class="ins-meta-line">id ' + esc(element.id) + ' · ' + esc(element.kind) + ' · ' + esc(modeLabel) + ' view</div>';
        el.insTextWrap.hidden = confirming;
        if (document.activeElement !== el.insText) el.insText.value = element.text || '';
        el.insText.disabled = false;
        el.insApply.hidden = confirming;
        el.insSend.textContent = 'Send to Agent';
        el.insHint.textContent = 'Edit the text, then Apply (⌘/Ctrl+Enter). Send this element as context to the chat.';
      } else {
        const elementCount = artifact.elements.length;
        el.insEyebrow.textContent = 'Wireframe artifact';
        el.insTitle.textContent = artifact.title;
        el.insMeta.innerHTML =
          '<div class="ins-meta-line">' + esc(artifact.id) + ' · wireframe</div>' +
          '<div class="ins-meta-line">' + artifact.width + ' × ' + artifact.height + ' · ' + elementCount + (elementCount === 1 ? ' element' : ' elements') + ' · ' + esc(modeLabel) + ' view</div>';
        el.insSend.textContent = 'Send artifact to Agent';
        el.insHint.textContent = viewMode === 'wireframe'
          ? 'Select an element to edit its text · Drag to move · Arrows nudge · Delete removes.'
          : 'Wireframe only · Ask the Agent to build it as HTML, or switch to Wireframe to edit elements.';
      }
      el.insDelete.textContent = 'Delete artifact';
      el.insDuplicate.textContent = 'Duplicate';
      el.insConfirmText.textContent = 'Delete "' + artifact.title + '"? Links connected to it are removed. You can restore it from Revisions.';
    } else {
      el.insEyebrow.textContent = 'Selection';
      el.insTitle.textContent = count + ' artifacts selected';
      el.insRenameWrap.hidden = true;
      el.insMeta.innerHTML = artifacts.map((item, index) => '<div class="ins-meta-row"><span class="idx">' + (index + 1) + '</span><span>' + esc(item.title) + '</span></div>').join('');
      el.insSend.textContent = 'Send to Agent';
      el.insDelete.textContent = 'Delete ' + count + ' artifacts';
      el.insDuplicate.textContent = 'Duplicate';
      const canDistribute = count >= 3;
      el.insAlignRow.querySelectorAll('button').forEach((button) => { button.disabled = count < 2; });
      el.insDistributeRow.querySelectorAll('button').forEach((button) => { button.disabled = !canDistribute; });
      el.insHint.textContent = 'Drag to move the group · Shift/⌘-click to toggle · Space+drag pan · Delete removes.';
      el.insConfirmText.textContent = 'Delete ' + count + ' artifacts? Links connected to them are removed. You can restore from Revisions.';
    }
  }
  function renderViewState() {
    const ready = Boolean(state.ready && state.project);
    root.dataset.state = ready ? 'ready' : (state.info ? 'onboarding' : 'loading');
    root.dataset.view = state.view;
    if (state.project) root.dataset.viewmode = state.project.viewMode;
    el.loading.hidden = Boolean(state.info);
    const count = state.project ? state.project.artifacts.length : 0;
    el.countNum.textContent = String(count);
    el.countWord.textContent = count === 1 ? ' artifact' : ' artifacts';
    el.count.title = count + (count === 1 ? ' artifact' : ' artifacts');
    el.canvasView.hidden = !ready || state.view !== 'canvas';
    el.revisionsView.hidden = !ready || state.view !== 'revisions';
    el.onboarding.hidden = Boolean(ready) || !state.info;
    el.inspector.hidden = true;
    el.emptyCanvas.hidden = !(ready && state.view === 'canvas' && state.project.artifacts.length === 0);
    const disabled = !ready;
    el.addArtifact.disabled = disabled;
    el.linkBtn.disabled = disabled || state.view !== 'canvas';
    el.reloadBtn.disabled = disabled;
    el.viewSeg.querySelectorAll('button').forEach((button) => {
      const on = button.dataset.view === state.view;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.disabled = disabled;
    });
    el.modeSeg.querySelectorAll('button').forEach((button) => {
      const on = Boolean(state.project) && button.dataset.mode === state.project.viewMode;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.disabled = disabled;
    });
    el.linkBtn.classList.toggle('active', state.tool === 'link' && ready);
    const candidate = previewCandidate();
    el.previewBtn.disabled = disabled || !candidate;
    el.previewBtn.classList.toggle('active', Boolean(state.fullPreviewId));
    const previewTip = candidate ? 'Full preview · ' + candidate.title : 'No HTML artifact to preview';
    el.previewBtn.title = previewTip;
    el.previewBtn.setAttribute('data-tip', previewTip);
    el.previewBtn.setAttribute('aria-label', candidate ? 'Full preview of ' + candidate.title : 'Full preview');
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
        syncSelectionDom();
        renderWires();
        renderInspector();
      }
      applyViewport();
    }
  }

  /* ---------- selection ---------- */
  function selectionKey() {
    return state.selectedArtifacts.join('\u0001') + '\u0002' + (state.selectedElementId || '');
  }
  function flushNudge() {
    if (!state.nudgeDirty) return;
    const label = state.nudgeLabel || 'Moved selection';
    state.nudgeDirty = false;
    state.nudgeLabel = null;
    renderAll();
    void saveProject(label);
  }
  function commitTitleInput() {
    if (document.activeElement === el.insTitleInput) {
      el.insTitleInput.blur();
      if (document.activeElement === el.insTitleInput && typeof el.insTitleInput.blur === 'function') el.insTitleInput.blur();
    }
  }
  function releaseActiveFocus() {
    const active = document.activeElement;
    if (!active || active === document.body) return;
    if (typeof active.blur === 'function') active.blur();
  }
  function setSelection(ids, elementId, options) {
    const opts = options || {};
    if (!opts.silent) {
      if (state.nudgeDirty) flushNudge();
      if (state.ready) commitTitleInput();
    }
    const existing = new Set(state.project ? state.project.artifacts.map((item) => item.id) : []);
    const next = [];
    for (const raw of ids || []) {
      const id = String(raw || '');
      if (existing.has(id) && !next.includes(id)) next.push(id);
    }
    const before = selectionKey();
    const previewBefore = state.previewArtifactId;
    let nextElement = elementId || null;
    if (next.length !== 1) {
      nextElement = null;
    } else {
      const artifact = artifactById(next[0]);
      const elementAllowed = Boolean(artifact && artifact.type === 'wireframe' && state.project && state.project.viewMode === 'wireframe');
      if (!elementAllowed || !nextElement || !artifact.elements.some((item) => item.id === nextElement)) nextElement = null;
    }
    state.selectedArtifacts = next;
    state.selectedElementId = nextElement;
    if (state.previewArtifactId && (next.length !== 1 || next[0] !== state.previewArtifactId)) state.previewArtifactId = null;
    const changed = before !== selectionKey();
    const previewChanged = previewBefore !== state.previewArtifactId;
    if (changed || previewChanged) state.deleteConfirm = false;
    if (!state.ready || !state.project) return;
    if (opts.light) {
      if (previewChanged) renderFrames();
      syncSelectionDom();
      if (changed) renderViewState();
      if (changed || previewChanged) renderInspector();
      return;
    }
    renderFrames();
    syncSelectionDom();
    renderWires();
    renderViewState();
    renderInspector();
  }
  function applyNudgeLabel(artifacts) {
    if (artifacts.length === 1) return 'Moved ' + artifacts[0].title;
    return 'Moved ' + artifacts.length + ' artifacts';
  }
  function nudgeSelection(dx, dy) {
    const artifacts = selectedArtifactsList();
    if (!artifacts.length) return;
    if (!state.nudgeDirty) {
      state.nudgeDirty = true;
      state.nudgeLabel = applyNudgeLabel(artifacts);
    }
    artifacts.forEach((artifact) => {
      artifact.x = clamp(artifact.x + dx, COORD_MIN, COORD_MAX);
      artifact.y = clamp(artifact.y + dy, COORD_MIN, COORD_MAX);
      const node = frameNode(artifact.id);
      if (node) { node.style.left = artifact.x + 'px'; node.style.top = artifact.y + 'px'; }
    });
    renderWires();
  }

  /* ---------- fit, zoom, pan ---------- */
  function fitView() {
    if (!state.project) return;
    if (state.project.artifacts.length === 0) {
      state.viewport = { zoom: 0.85, x: 60, y: 80 };
      applyViewport();
      schedulePrefsSave();
      return;
    }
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
    const zoom = clamp(Math.min((rect.width - 70) / bw, (rect.height - 96) / bh), ZOOM_MIN, 1.0);
    state.viewport = { zoom, x: (rect.width - bw * zoom) / 2 - minX * zoom, y: (rect.height - bh * zoom) / 2 - minY * zoom };
    applyViewport();
    schedulePrefsSave();
  }
  function zoomBy(factor, centerX, centerY) {
    const rect = el.canvasView.getBoundingClientRect();
    const cx = centerX === undefined ? rect.width / 2 : centerX;
    const cy = centerY === undefined ? rect.height / 2 : centerY;
    const old = state.viewport.zoom;
    const next = clamp(old * factor, ZOOM_MIN, ZOOM_MAX);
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
        ? 'This folder is granted read-only. Flow canvas needs read & write to save its project, HTML artifacts and revisions — choose a folder to grant access, or change it in Plugin access.'
        : 'Flow canvas saves its project, HTML artifacts and revisions inside a folder you choose. The Agent can write only inside its flow-canvas/ folder.';
    const button = grantedReadOnly ? 'Choose another folder' : missing ? 'Choose folder again' : 'Choose workspace folder';
    return '<div class="onboard-card" data-onboard="' + (missing ? 'missing' : grantedReadOnly ? 'readonly' : 'choose') + '"><div class="ob-icon">◇</div><h2>Choose a workspace folder</h2><p>' + esc(copy) + '</p>' +
      '<button type="button" id="ob-choose">' + button + '</button>' +
      '<p class="ob-note">Project <code>flow-canvas/project.json</code> · artifacts <code>flow-canvas/artifacts/</code> · revisions <code>flow-canvas/revisions/</code></p></div>';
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
    state.assetBaseUrl = null;
    state.selectedArtifacts = [];
    state.selectedElementId = null;
    state.deleteConfirm = false;
    state.previewArtifactId = null;
    state.fullPreviewId = null;
    state.fullPreviewMode = 'fit';
    el.previewLayer.hidden = true;
    el.previewFrame.src = 'about:blank';
    state.missingSources = new Set();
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
    state.assetBaseUrl = typeof info.assetBaseUrl === 'string' && info.assetBaseUrl ? info.assetBaseUrl : null;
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
    let legacy = false;
    let originalText = null;
    if (read.ok) {
      const text = read.result && typeof read.result.text === 'string' ? read.result.text : '';
      let parsed;
      try { parsed = JSON.parse(text); } catch (error) { throw new Error('project.json is not valid JSON: ' + errText(error)); }
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.version === 1) {
        // Legacy v1 projects are cleaned on load: the old structured artifacts are dropped.
        legacy = true;
        project = emptyProject();
      } else {
        project = normalizeProject(parsed);
      }
      originalText = text;
      existed = true;
    } else if (/not found/i.test(String(read.error || ''))) {
      project = emptyProject();
    } else {
      throw new Error(read.error || 'Could not read project.json.');
    }
    state.project = project;
    state.ready = true;
    state.view = 'canvas';
    state.tool = 'select';
    state.linkFrom = null;
    state.selectedArtifacts = [];
    state.selectedElementId = null;
    state.deleteConfirm = false;
    state.previewArtifactId = null;
    state.lastInvalidText = null;
    state.savedText = originalText;
    state.lastSeenText = originalText;
    state.renderNonce += 1;
    const vp = prefs && prefs.viewport;
    let hasPrefs = false;
    if (vp && isFinite(Number(vp.x)) && isFinite(Number(vp.y)) && isFinite(Number(vp.zoom))) {
      state.viewport = { x: Number(vp.x), y: Number(vp.y), zoom: clamp(Number(vp.zoom), ZOOM_MIN, ZOOM_MAX) };
      hasPrefs = true;
    }
    if (!existed) {
      await refreshMissingSources();
      renderAll();
      if (!hasPrefs) fitView(); else applyViewport();
      const snapshot = clone(project);
      await enqueue(async () => {
        await writeProjectText(serializeProject(snapshot));
        await createRevision('Initial project', snapshot);
        setSaved('Revision saved');
      });
      setSaved('Loaded');
    } else if (legacy) {
      renderAll();
      if (!hasPrefs) fitView(); else applyViewport();
      const snapshot = clone(project);
      await enqueue(async () => {
        await writeProjectText(serializeProject(snapshot));
        await createRevision('Removed legacy artifacts', snapshot);
        setSaved('Revision saved');
      });
      showToast('Removed legacy artifacts');
    } else {
      await refreshMissingSources();
      renderAll();
      if (!hasPrefs) fitView(); else applyViewport();
      setSaved('Loaded');
    }
  }

  /* ---------- revisions ---------- */
  async function loadRevisions() {
    state.revisionsLoading = true;
    renderRevisions();
    const filesResponse = await request('workspace.files', { subpath: 'flow-canvas/revisions' });
    const revisions = [];
    if (filesResponse.ok) {
      const files = ((filesResponse.result && filesResponse.result.files) || [])
        .filter((file) => file && typeof file.path === 'string' && REVISION_PATH_RE.test(file.path))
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
    if (!snapshot || !snapshot.project || snapshot.project.version !== 2) {
      showToast("Legacy revisions can't be restored after the HTML artifact upgrade", true);
      return;
    }
    let project;
    try { project = normalizeProject(snapshot.project); } catch (error) { showToast('This revision cannot be restored: ' + errText(error), true); return; }
    const files = snapshot.files && typeof snapshot.files === 'object' && !Array.isArray(snapshot.files) ? snapshot.files : {};
    const entries = Object.keys(files).map((relPath) => [relPath, files[relPath]]);
    for (const [relPath, copyPath] of entries) {
      if (!isSafeArtifactRelPath(relPath) || typeof copyPath !== 'string' || !copyPath) {
        showToast('This revision has an invalid file list and cannot be restored.', true);
        return;
      }
    }
    // Read every copied text file first: if any read fails, abort before
    // writing anything or touching project.json.
    const pendingFiles = [];
    for (const [relPath, copyPath] of entries) {
      const copyRead = await request('workspace.readText', { path: copyPath });
      if (!copyRead.ok) {
        showToast('Could not restore ' + relPath + ': ' + (copyRead.error || 'file missing'), true);
        return;
      }
      const text = copyRead.result && typeof copyRead.result.text === 'string' ? copyRead.result.text : '';
      pendingFiles.push([relPath, text]);
    }
    for (const [relPath, text] of pendingFiles) {
      const write = await request('workspace.writeText', { path: ROOT_DIR + relPath, text });
      if (!write.ok) {
        showToast('Could not restore ' + relPath + ': ' + (write.error || 'write failed'), true);
        return;
      }
    }
    state.project = project;
    state.selectedArtifacts = [];
    state.selectedElementId = null;
    state.deleteConfirm = false;
    state.linkFrom = null;
    state.previewArtifactId = null;
    state.lastSeenText = null;
    state.savedText = null;
    state.view = 'canvas';
    state.renderNonce += 1;
    await refreshMissingSources();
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
    state.selectedElementId = null;
    if (mode !== 'design') state.previewArtifactId = null;
    renderAll();
    void saveProject('View: ' + (mode === 'wireframe' ? 'Wireframe' : 'Design'), { revision: false });
  }
  function togglePreview() {
    const info = selectedInfo();
    if (!info || !state.project || state.project.viewMode !== 'design' || info.artifact.type !== 'html') return;
    const id = info.artifact.id;
    state.previewArtifactId = state.previewArtifactId === id ? null : id;
    renderAll();
  }

  /* ---------- full preview overlay (HTML artifacts only) ---------- */
  function previewCandidate() {
    if (!state.project || !state.ready) return null;
    const previewable = (artifact) => Boolean(artifact && artifact.type === 'html' && !isMissingHtml(artifact));
    for (const id of state.selectedArtifacts) {
      const artifact = artifactById(id);
      if (previewable(artifact)) return artifact;
    }
    if (state.selectedArtifacts.length === 0) {
      return state.project.artifacts.find(previewable) || null;
    }
    return null;
  }
  function fullPreviewTarget() {
    if (!state.fullPreviewId || !state.project) return null;
    const artifact = artifactById(state.fullPreviewId);
    return artifact && artifact.type === 'html' ? artifact : null;
  }
  function deviceOuterSize(artifact) {
    const device = artifact.type === 'html' ? normalizeDevice(artifact.device) : null;
    const bezel = device ? DEVICE_BEZEL : 0;
    return { width: artifact.width + bezel * 2, height: artifact.height + bezel * 2, device };
  }
  function fitFullPreview() {
    const artifact = fullPreviewTarget();
    if (!artifact) return;
    if (state.fullPreviewMode !== 'fit') {
      el.previewArt.style.transform = 'none';
      return;
    }
    const rect = el.previewBody.getBoundingClientRect();
    const availW = Math.max(120, rect.width - 36);
    const availH = Math.max(120, rect.height - 36);
    const outer = deviceOuterSize(artifact);
    const scale = Math.max(0.05, Math.min(1, availW / outer.width, availH / outer.height));
    el.previewArt.style.transform = 'scale(' + scale.toFixed(4) + ')';
  }
  function applyFullPreviewMode(mode) {
    state.fullPreviewMode = mode === 'actual' ? 'actual' : 'fit';
    el.previewLayer.dataset.mode = state.fullPreviewMode;
    const fit = state.fullPreviewMode === 'fit';
    el.previewFit.classList.toggle('on', fit);
    el.previewActual.classList.toggle('on', !fit);
    el.previewFit.setAttribute('aria-pressed', fit ? 'true' : 'false');
    el.previewActual.setAttribute('aria-pressed', fit ? 'false' : 'true');
    fitFullPreview();
  }
  function openFullPreview(id) {
    if (!state.ready || !state.project) return;
    const artifact = artifactById(id);
    if (!artifact || artifact.type !== 'html' || isMissingHtml(artifact) || !state.assetBaseUrl) return;
    if (state.nudgeDirty) flushNudge();
    commitTitleInput();
    state.previewArtifactId = null;
    state.fullPreviewId = artifact.id;
    const outer = deviceOuterSize(artifact);
    el.previewTitle.textContent = artifact.title;
    el.previewMeta.textContent = 'HTML artifact' + (outer.device ? ' · ' + DEVICE_LABELS[outer.device] + ' shell' : '') + ' · ' + artifact.width + ' × ' + artifact.height + ' · ' + ROOT_DIR + artifact.source;
    el.previewArt.classList.toggle('device-iphone', outer.device === 'iphone');
    el.previewArt.style.width = outer.width + 'px';
    el.previewArt.style.height = outer.height + 'px';
    el.previewArt.style.transform = 'none';
    el.previewFrame.title = artifact.title;
    el.previewFrame.src = htmlAssetUrl(artifact);
    el.previewLayer.hidden = false;
    renderViewState();
    applyFullPreviewMode('fit');
    requestAnimationFrame(fitFullPreview);
    el.previewClose.focus();
  }
  function closeFullPreview() {
    if (!state.fullPreviewId && el.previewLayer.hidden) return;
    state.fullPreviewId = null;
    state.fullPreviewMode = 'fit';
    el.previewLayer.hidden = true;
    el.previewArt.classList.remove('device-iphone');
    el.previewFrame.src = 'about:blank';
    renderAll();
  }
  function addArtifact() {
    if (!state.ready || !state.project) return;
    let n = 1;
    while (artifactById('new-screen-' + n)) n += 1;
    const id = 'new-screen-' + n;
    const title = 'New screen ' + n;
    const maxX = state.project.artifacts.reduce((value, item) => Math.max(value, item.x + item.width), 0);
    const first = state.project.artifacts.length === 0;
    const x = first ? 80 : maxX + 44;
    const y = 120;
    const wireframe = state.project.viewMode === 'wireframe';
    let artifact;
    if (wireframe) {
      artifact = {
        id,
        title,
        type: 'wireframe',
        x,
        y,
        width: WIRE_WIDTH,
        height: WIRE_HEIGHT,
        elements: [
          { id: id + '-eyebrow', kind: 'eyebrow', text: 'New screen' },
          { id: id + '-heading', kind: 'heading', text: 'What this screen is for' },
          { id: id + '-body', kind: 'body', text: 'Describe the content and the next action.' },
          { id: id + '-button', kind: 'button', text: 'Continue' },
          { id: id + '-card', kind: 'card', text: 'A first card' },
        ],
      };
    } else {
      artifact = {
        id,
        title,
        type: 'html',
        x,
        y,
        width: HTML_WIDTH,
        height: HTML_HEIGHT,
        source: ARTIFACTS_REL_DIR + id + '/index.html',
        rev: 0,
      };
      state.missingSources.add(id);
    }
    state.project.artifacts.push(artifact);
    setSelection([artifact.id], null, { silent: true });
    renderAll();
    fitView();
    void saveProject('Added ' + artifact.title);
    if (wireframe) {
      showToast('Added ' + artifact.title);
    } else {
      showToast('Added ' + artifact.title + ' · ask the Agent to build its HTML');
      void refreshMissingSources().then(() => {
        if (!state.ready || !state.project) return;
        if (state.view === 'canvas') { renderFrames(); syncSelectionDom(); }
      });
    }
  }
  function sendWireframeToAgent(artifactId) {
    const artifact = artifactById(artifactId);
    if (!artifact || !state.project || artifact.type !== 'wireframe') return;
    const key = 'design:' + artifact.id;
    const label = clipLabel(artifact.title + ' · Wireframe');
    const elements = artifact.elements.length
      ? artifact.elements.map((item) => '  - ' + item.id + ' [' + item.kind + ']: ' + (item.text || '')).join('\n')
      : '  (no elements)';
    const links = state.project.links
      .filter((link) => link.from === artifact.id || link.to === artifact.id)
      .map((link) => link.from + ' → ' + link.to + ' (' + link.label + ')')
      .join('; ') || 'none';
    const text = [
      'Flow canvas project: ' + state.project.title,
      'Project file: project.json (in the granted Flow canvas folder)',
      'Canvas view: ' + (state.project.viewMode === 'wireframe' ? 'Wireframe' : 'Design'),
      'Wireframe artifact: "' + artifact.title + '" (id: ' + artifact.id + ', type: wireframe, frame ' + artifact.x + ',' + artifact.y + ' ' + artifact.width + '×' + artifact.height + ')',
      'Elements:',
      elements,
      'Links: ' + links,
      'Request: design this wireframe as a real HTML artifact. Write its HTML/CSS/JS files under artifacts/' + artifact.id + '/ (entry artifacts/' + artifact.id + '/index.html), then change the artifact to type "html" with source "artifacts/' + artifact.id + '/index.html" and rev 1, and save project.json.',
    ].join('\n');
    request('agent.attachContext', { key, label, text }).then((response) => {
      if (response.ok) showToast('Wireframe sent to the Agent');
      else showToast('Agent context failed: ' + (response.error || 'unknown'), true);
    });
  }
  function toggleLinkTool() {
    if (!state.ready) return;
    state.tool = state.tool === 'link' ? 'select' : 'link';
    state.linkFrom = null;
    setSelection([], null);
    renderAll();
    if (state.tool === 'link') showToast('Link tool · click a source artifact, then its target');
  }
  function exitLinkTool() {
    if (state.tool !== 'link') return;
    state.tool = 'select';
    state.linkFrom = null;
    renderAll();
  }
  function handleLinkClick(artifactId) {
    if (!state.linkFrom) {
      state.linkFrom = artifactId;
      renderFrames();
      syncSelectionDom();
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
    if (info.artifact.type !== 'wireframe' || state.project.viewMode !== 'wireframe') return;
    const next = el.insText.value.trim();
    if (info.element.text === next) { showToast('Nothing changed'); return; }
    info.element.text = next;
    renderAll();
    void saveProject('Edited ' + (KIND_LABELS[info.element.kind] || 'element').toLowerCase() + ' in ' + info.artifact.title);
    showToast('Text updated');
  }
  function applyRename(fromBlur) {
    const artifacts = selectedArtifactsList();
    if (artifacts.length !== 1) return;
    const artifact = artifacts[0];
    const next = String(el.insTitleInput.value || '').trim().slice(0, 80);
    if (!next) {
      el.insTitleInput.value = artifact.title;
      if (!fromBlur) showToast('Title cannot be empty', true);
      return;
    }
    if (next === artifact.title) {
      el.insTitleInput.value = artifact.title;
      // Clicking Rename blurs the input first, which already committed the new title.
      const justCommitted = Date.now() - state.renameCommittedAt < 400;
      if (!fromBlur && !justCommitted) showToast('Nothing changed');
      return;
    }
    state.renameCommittedAt = Date.now();
    artifact.title = next;
    renderAll();
    void saveProject('Renamed artifact to ' + next);
    showToast('Renamed artifact to ' + next);
  }
  function applyPreset(value) {
    const info = selectedInfo();
    if (!info || info.artifact.type !== 'html') return;
    const artifact = info.artifact;
    const preset = presetById(value);
    if (!preset) {
      renderInspector();
      return;
    }
    const hadDevice = Boolean(normalizeDevice(artifact.device));
    const removeDevice = preset.id !== 'mobile' && hadDevice;
    if (!removeDevice && artifact.width === preset.width && artifact.height === preset.height) return;
    artifact.width = preset.width;
    artifact.height = preset.height;
    if (removeDevice) delete artifact.device;
    renderAll();
    void saveProject('Resized ' + artifact.title);
    showToast('Frame set to ' + preset.label + ' · ' + preset.width + '×' + preset.height + (removeDevice ? ' · shell removed' : ''));
  }
  function applyDevice(value) {
    const info = selectedInfo();
    if (!info || info.artifact.type !== 'html' || state.project.viewMode !== 'design') return;
    const artifact = info.artifact;
    const device = normalizeDevice(value);
    if ((normalizeDevice(artifact.device) || null) === device) {
      renderInspector();
      return;
    }
    if (device) {
      artifact.device = device;
      const mobile = presetById('mobile');
      artifact.width = mobile.width;
      artifact.height = mobile.height;
      showToast(DEVICE_LABELS[device] + ' shell · ' + mobile.width + '×' + mobile.height + ' frame');
    } else {
      delete artifact.device;
      showToast('Device shell removed');
    }
    renderAll();
    void saveProject(device ? 'Device shell: ' + DEVICE_LABELS[device] + ' · ' + artifact.title : 'Removed device shell · ' + artifact.title);
  }
  function sendSelectionToAgent() {
    const selected = selectedArtifactsList();
    if (!selected.length) return;
    const modeLabel = state.project.viewMode === 'wireframe' ? 'Wireframe' : 'Design';
    let key;
    let label;
    let text;
    if (selected.length === 1) {
      const info = selectedInfo();
      if (!info) return;
      const artifact = info.artifact;
      const element = info.element;
      const links = state.project.links
        .filter((link) => link.from === artifact.id || link.to === artifact.id)
        .map((link) => link.from + ' → ' + link.to + ' (' + link.label + ')')
        .join('; ') || 'none';
      if (element) {
        key = artifact.id + ':' + element.id;
        label = clipLabel(artifact.title + ' · ' + modeLabel + ' › ' + (KIND_LABELS[element.kind] || element.kind));
        text = [
          'Flow canvas project: ' + state.project.title,
          'Project file: project.json (in the granted Flow canvas folder)',
          'Canvas view: ' + modeLabel,
          'Artifact: "' + artifact.title + '" (id: ' + artifact.id + ', type: wireframe, frame ' + artifact.x + ',' + artifact.y + ' ' + artifact.width + '×' + artifact.height + ')',
          'Selected element: "' + element.id + '" (' + element.kind + ')',
          'Current text: ' + (element.text ? '"' + element.text + '"' : '(empty)'),
        ].join('\n');
      } else if (artifact.type === 'html') {
        key = artifact.id + ':artifact';
        label = clipLabel(artifact.title + ' · Design');
        text = [
          'Flow canvas project: ' + state.project.title,
          'Project file: project.json (in the granted Flow canvas folder)',
          'Canvas view: ' + modeLabel,
          'Selected artifact: "' + artifact.title + '" (id: ' + artifact.id + ', type: html, source: ' + artifact.source + ', rev: ' + artifact.rev + ', frame ' + artifact.x + ',' + artifact.y + ' ' + artifact.width + '×' + artifact.height + ')',
          "Edit the artifact's HTML/CSS/JS files inside its source folder, bump rev, and save project.json.",
          'Links: ' + links,
        ].join('\n');
      } else {
        key = artifact.id + ':artifact';
        label = clipLabel(artifact.title + ' · Wireframe');
        const elements = artifact.elements.map((item) => '  - ' + item.id + ' [' + item.kind + ']: ' + (item.text || '')).join('\n');
        text = [
          'Flow canvas project: ' + state.project.title,
          'Project file: project.json (in the granted Flow canvas folder)',
          'Canvas view: ' + modeLabel,
          'Selected artifact: "' + artifact.title + '" (id: ' + artifact.id + ', type: wireframe, frame ' + artifact.x + ',' + artifact.y + ' ' + artifact.width + '×' + artifact.height + ')',
          'Elements:',
          elements,
          'Links: ' + links,
        ].join('\n');
      }
    } else {
      const ids = selected.map((item) => item.id);
      key = 'selection:' + ids.length + '-' + hashKey(ids.join('|'));
      label = clipLabel(selected.length + ' Flow canvas artifacts');
      const shown = selected.slice(0, AGENT_MAX_ARTIFACTS);
      const lines = [
        'Flow canvas project: ' + state.project.title,
        'Project file: project.json (in the granted Flow canvas folder)',
        'Canvas view: ' + modeLabel,
        'Selected artifacts: ' + selected.length,
      ];
      shown.forEach((artifact, index) => {
        const frame = 'frame ' + artifact.x + ',' + artifact.y + ' ' + artifact.width + '×' + artifact.height;
        if (artifact.type === 'html') {
          lines.push((index + 1) + '. "' + artifact.title + '" (id: ' + artifact.id + ', type: html, source: ' + artifact.source + ', rev: ' + artifact.rev + ', ' + frame + ')');
        } else {
          const n = artifact.elements.length;
          lines.push((index + 1) + '. "' + artifact.title + '" (id: ' + artifact.id + ', type: wireframe, ' + frame + ', ' + n + (n === 1 ? ' element' : ' elements') + ')');
        }
      });
      if (selected.length > shown.length) lines.push('… and ' + (selected.length - shown.length) + ' more (not listed).');
      text = lines.join('\n');
      if (text.length > AGENT_TEXT_LIMIT) text = text.slice(0, AGENT_TEXT_LIMIT - 1) + '…';
    }
    request('agent.attachContext', { key, label, text }).then((response) => {
      if (response.ok) showToast('Selection sent to the Agent composer');
      else showToast('Agent context failed: ' + (response.error || 'unknown'), true);
    });
  }

  /* ---------- delete, duplicate, align, reorder ---------- */
  function openDeleteConfirm() {
    if (!selectedArtifactsList().length) return;
    state.deleteConfirm = true;
    renderInspector();
  }
  function cancelDeleteConfirm() {
    if (!state.deleteConfirm) return;
    state.deleteConfirm = false;
    renderInspector();
  }
  function confirmDelete() {
    if (!state.deleteConfirm) return;
    const selected = selectedArtifactsList();
    if (!selected.length) { state.deleteConfirm = false; renderInspector(); return; }
    const ids = new Set(selected.map((item) => item.id));
    state.project.artifacts = state.project.artifacts.filter((item) => !ids.has(item.id));
    state.project.links = state.project.links.filter((link) => !ids.has(link.from) && !ids.has(link.to));
    state.selectedArtifacts = [];
    state.selectedElementId = null;
    if (state.previewArtifactId && ids.has(state.previewArtifactId)) state.previewArtifactId = null;
    state.deleteConfirm = false;
    renderAll();
    const message = selected.length === 1 ? 'Deleted ' + selected[0].title : 'Deleted ' + selected.length + ' artifacts';
    void saveProject(message);
    showToast(message);
  }
  function copyArtifactId(originalId, taken) {
    const base = String(originalId || 'artifact').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'artifact';
    for (let n = 1; n < 10000; n += 1) {
      const suffix = n === 1 ? '-copy' : '-copy-' + n;
      const head = base.slice(0, 48 - suffix.length).replace(/-+$/g, '') || 'artifact';
      const candidate = head + suffix;
      if (!taken.has(candidate)) return candidate;
    }
    return 'artifact-copy-' + Date.now().toString(36);
  }
  function duplicateSelection() {
    const originals = selectedArtifactsList();
    if (!originals.length) return;
    const taken = new Set(state.project.artifacts.map((item) => item.id));
    const idMap = new Map();
    const copies = [];
    originals.forEach((original) => {
      const id = copyArtifactId(original.id, taken);
      taken.add(id);
      idMap.set(original.id, id);
      const title = (original.title + ' copy').slice(0, 80);
      const x = clamp(original.x + 32, COORD_MIN, COORD_MAX);
      const y = clamp(original.y + 32, COORD_MIN, COORD_MAX);
      if (original.type === 'html') {
        // Duplicates share the same source file and revision.
        if (state.missingSources.has(original.id)) state.missingSources.add(id);
        copies.push({ id, title, type: 'html', x, y, width: original.width, height: original.height, source: original.source, rev: original.rev, ...(original.device ? { device: original.device } : {}) });
      } else {
        copies.push({ id, title, type: 'wireframe', x, y, width: original.width, height: original.height, elements: clone(original.elements) });
      }
    });
    const newLinks = [];
    state.project.links.forEach((link) => {
      if (!idMap.has(link.from) || !idMap.has(link.to)) return;
      const from = idMap.get(link.from);
      const to = idMap.get(link.to);
      if (state.project.links.some((item) => item.from === from && item.to === to)) return;
      if (newLinks.some((item) => item.from === from && item.to === to)) return;
      newLinks.push({ from, to, label: link.label });
    });
    state.project.artifacts.push(...copies);
    state.project.links.push(...newLinks);
    setSelection(copies.map((item) => item.id), null, { silent: true });
    renderAll();
    const message = copies.length === 1 ? 'Duplicated ' + copies[0].title : 'Duplicated ' + copies.length + ' artifacts';
    void saveProject(message);
    showToast(message);
  }
  function alignSelection(mode) {
    const artifacts = selectedArtifactsList();
    if (artifacts.length < 2) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    artifacts.forEach((item) => {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
      maxX = Math.max(maxX, item.x + item.width);
      maxY = Math.max(maxY, item.y + item.height);
    });
    artifacts.forEach((item) => {
      if (mode === 'left') item.x = Math.round(minX);
      else if (mode === 'right') item.x = Math.round(maxX - item.width);
      else if (mode === 'hcenter') item.x = Math.round(minX + (maxX - minX - item.width) / 2);
      else if (mode === 'top') item.y = Math.round(minY);
      else if (mode === 'bottom') item.y = Math.round(maxY - item.height);
      else if (mode === 'vmiddle') item.y = Math.round(minY + (maxY - minY - item.height) / 2);
      item.x = clamp(item.x, COORD_MIN, COORD_MAX);
      item.y = clamp(item.y, COORD_MIN, COORD_MAX);
    });
    const message = 'Aligned ' + artifacts.length + ' artifacts';
    renderAll();
    void saveProject(message);
    showToast(message);
  }
  function distributeSelection(axis) {
    const artifacts = selectedArtifactsList();
    if (artifacts.length < 3) return;
    const horizontal = axis !== 'v';
    const centerOf = (item) => (horizontal ? item.x + item.width / 2 : item.y + item.height / 2);
    const sorted = artifacts.slice().sort((a, b) => centerOf(a) - centerOf(b));
    const start = centerOf(sorted[0]);
    const end = centerOf(sorted[sorted.length - 1]);
    const step = (end - start) / (sorted.length - 1);
    for (let i = 1; i < sorted.length - 1; i += 1) {
      const item = sorted[i];
      const center = start + step * i;
      if (horizontal) item.x = clamp(Math.round(center - item.width / 2), COORD_MIN, COORD_MAX);
      else item.y = clamp(Math.round(center - item.height / 2), COORD_MIN, COORD_MAX);
    }
    const message = 'Distributed ' + artifacts.length + ' artifacts';
    renderAll();
    void saveProject(message);
    showToast(message);
  }
  function reorderSelection(direction) {
    const artifacts = selectedArtifactsList();
    if (!artifacts.length) return;
    const ids = new Set(artifacts.map((item) => item.id));
    const all = state.project.artifacts;
    const rest = all.filter((item) => !ids.has(item.id));
    const movers = all.filter((item) => ids.has(item.id));
    const next = direction === 'front' ? rest.concat(movers) : movers.concat(rest);
    let changed = false;
    for (let i = 0; i < next.length; i += 1) {
      if (next[i] !== all[i]) { changed = true; break; }
    }
    if (!changed) {
      showToast(direction === 'front' ? 'Already at the front' : 'Already at the back');
      return;
    }
    state.project.artifacts = next;
    const message = 'Reordered ' + artifacts.length + ' artifacts';
    renderAll();
    void saveProject(message);
    showToast(message);
  }

  function artifactSourceSignature(project) {
    if (!project) return '';
    return project.artifacts
      .filter((artifact) => artifact.type === 'html')
      .map((artifact) => artifact.id + '|' + artifact.source + '|' + artifact.rev)
      .join(',');
  }

  async function reloadFromDisk(manual) {
    if (!state.ready || !state.project || !state.granted || !state.write || state.fullPreviewId) return;
    const active = document.activeElement;
    const typing = active === el.insText || active === el.insTitleInput || isTypingTarget(active);
    if (!manual && (state.dragging || state.resizing || state.marquee || state.panning || state.deleteConfirm || state.nudgeDirty || pendingSaves > 0 || typing)) return;
    if (manual && pendingSaves > 0) await saveQueue.catch(() => undefined);
    const read = await request('workspace.readText', { path: PROJECT_PATH });
    if (!read.ok) { if (manual) showToast('Could not reload: ' + read.error, true); return; }
    const text = read.result && typeof read.result.text === 'string' ? read.result.text : '';
    if (text === state.lastSeenText) {
      if (manual) {
        await refreshMissingSources();
        state.renderNonce += 1;
        renderAll();
        showToast('Project reloaded');
      }
      return;
    }
    if (text === state.lastInvalidText) { if (manual) showToast('project.json is still invalid', true); return; }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      state.lastInvalidText = text;
      showToast('project.json is invalid: ' + errText(error), true);
      return;
    }
    let project;
    let legacy = false;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.version === 1) {
      // Legacy v1 project written externally: clean it to an empty v2 project.
      legacy = true;
      project = emptyProject();
    } else {
      try {
        project = normalizeProject(parsed);
      } catch (error) {
        state.lastInvalidText = text;
        showToast('project.json is invalid: ' + errText(error), true);
        return;
      }
    }
    if (state.nudgeDirty) { state.nudgeDirty = false; state.nudgeLabel = null; }
    const previousSignature = artifactSourceSignature(state.project);
    state.project = project;
    state.lastSeenText = text;
    state.savedText = text;
    state.lastInvalidText = null;
    pruneSelection();
    if (state.view === 'revisions') state.view = 'canvas';
    await refreshMissingSources();
    if (legacy || manual || artifactSourceSignature(project) !== previousSignature) state.renderNonce += 1;
    renderAll();
    const snapshot = clone(project);
    if (legacy) {
      await enqueue(async () => {
        await writeProjectText(serializeProject(snapshot));
        await createRevision('Removed legacy artifacts', snapshot);
        setSaved('Revision saved');
      });
      showToast('Removed legacy artifacts');
      return;
    }
    await enqueue(async () => {
      await createRevision(manual ? 'Reloaded project.json' : 'External update', snapshot);
      setSaved('Revision saved');
    });
    showToast(manual ? 'Reloaded project.json' : 'Project updated from project.json');
  }

  /* ---------- pointer interactions: move, resize, marquee, pan ---------- */
  function startArtifactDrag(event, artifact, additive) {
    event.preventDefault();
    const wasSelected = state.selectedArtifacts.includes(artifact.id);
    const drag = {
      startX: event.clientX,
      startY: event.clientY,
      anchorId: artifact.id,
      additive,
      moved: false,
      pendingAdd: !wasSelected && additive,
      pendingToggle: wasSelected && additive,
      pendingCollapse: wasSelected && !additive,
      group: new Map(),
    };
    if (!wasSelected && !additive) {
      setSelection([artifact.id], null);
    } else if (wasSelected && !additive && state.selectedElementId) {
      state.selectedElementId = null;
      syncSelectionDom();
      renderInspector();
    }
    const groupIds = drag.pendingAdd ? [artifact.id] : state.selectedArtifacts.slice();
    groupIds.forEach((id) => {
      const item = artifactById(id);
      if (item) drag.group.set(id, { x: item.x, y: item.y });
    });
    if (!drag.group.size) {
      drag.group.set(artifact.id, { x: artifact.x, y: artifact.y });
      drag.pendingAdd = false;
    }
    state.dragging = drag;
  }
  function startResize(event, artifact, dir) {
    event.preventDefault();
    event.stopPropagation();
    state.resizing = {
      id: artifact.id,
      dir,
      startX: event.clientX,
      startY: event.clientY,
      orig: { x: artifact.x, y: artifact.y, width: artifact.width, height: artifact.height },
      moved: false,
    };
  }
  function startPan(event) {
    event.preventDefault();
    state.panning = {
      startX: event.clientX,
      startY: event.clientY,
      x: state.viewport.x,
      y: state.viewport.y,
      moved: false,
    };
    el.canvasView.classList.add('panning');
  }
  function startMarquee(event) {
    event.preventDefault();
    const additive = Boolean(event.shiftKey || event.metaKey || event.ctrlKey);
    state.marquee = {
      startX: event.clientX,
      startY: event.clientY,
      rect: el.canvasView.getBoundingClientRect(),
      additive,
      base: additive ? state.selectedArtifacts.slice() : [],
      moved: false,
      node: null,
    };
  }
  function onFramesPointerDown(event) {
    if (!state.ready || !state.project) return;
    state.suppressClickUntil = 0;
    if (event.button !== 0) return;
    if (state.spaceDown) return; // let Space+drag bubble to the pan handler
    const card = event.target.closest('.artboard');
    if (!card) return;
    const artifact = artifactById(card.dataset.artifactId);
    if (!artifact) return;
    if (state.tool === 'link') return;
    releaseActiveFocus();
    const handle = event.target.closest('.resize-handle');
    if (handle) {
      if (state.selectedArtifacts.length !== 1 || state.selectedArtifacts[0] !== artifact.id) return;
      startResize(event, artifact, handle.dataset.resize || 'se');
      return;
    }
    if (event.target.closest('.cta-btn')) return;
    const wire = state.project.viewMode === 'wireframe';
    const elementNode = wire && artifact.type === 'wireframe' ? event.target.closest('[data-element-id]') : null;
    if (elementNode) {
      event.preventDefault();
      setSelection([artifact.id], elementNode.dataset.elementId);
      return;
    }
    const additive = Boolean(event.shiftKey || event.metaKey || event.ctrlKey);
    startArtifactDrag(event, artifact, additive);
  }
  function onPointerMove(event) {
    if (state.resizing) {
      const resize = state.resizing;
      const artifact = artifactById(resize.id);
      if (!artifact) return;
      if (!resize.moved) {
        if (Math.hypot(event.clientX - resize.startX, event.clientY - resize.startY) < 1) return;
        resize.moved = true;
      }
      const dx = (event.clientX - resize.startX) / state.viewport.zoom;
      const dy = (event.clientY - resize.startY) / state.viewport.zoom;
      let x = resize.orig.x;
      let y = resize.orig.y;
      let width = resize.orig.width;
      let height = resize.orig.height;
      if (resize.dir.indexOf('e') !== -1) width = clamp(resize.orig.width + dx, WIDTH_MIN, WIDTH_MAX);
      if (resize.dir.indexOf('s') !== -1) height = clamp(resize.orig.height + dy, HEIGHT_MIN, HEIGHT_MAX);
      if (resize.dir.indexOf('w') !== -1) {
        width = clamp(resize.orig.width - dx, WIDTH_MIN, WIDTH_MAX);
        x = resize.orig.x + (resize.orig.width - width);
      }
      if (resize.dir.indexOf('n') !== -1) {
        height = clamp(resize.orig.height - dy, HEIGHT_MIN, HEIGHT_MAX);
        y = resize.orig.y + (resize.orig.height - height);
      }
      artifact.x = clamp(Math.round(x), COORD_MIN, COORD_MAX);
      artifact.y = clamp(Math.round(y), COORD_MIN, COORD_MAX);
      artifact.width = Math.round(width);
      artifact.height = Math.round(height);
      const node = frameNode(artifact.id);
      if (node) {
        node.style.left = artifact.x + 'px';
        node.style.top = artifact.y + 'px';
        node.style.width = artifact.width + 'px';
        node.style.height = artifact.height + 'px';
      }
      renderWires();
      return;
    }
    if (state.dragging) {
      const drag = state.dragging;
      if (!drag.moved) {
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) return;
        drag.moved = true;
        drag.pendingToggle = false;
        drag.pendingCollapse = false;
        if (drag.pendingAdd) {
          drag.pendingAdd = false;
          setSelection([drag.anchorId], null);
        }
      }
      const dx = (event.clientX - drag.startX) / state.viewport.zoom;
      const dy = (event.clientY - drag.startY) / state.viewport.zoom;
      drag.group.forEach((origin, id) => {
        const artifact = artifactById(id);
        if (!artifact) return;
        artifact.x = clamp(Math.round(origin.x + dx), COORD_MIN, COORD_MAX);
        artifact.y = clamp(Math.round(origin.y + dy), COORD_MIN, COORD_MAX);
        const node = frameNode(id);
        if (node) { node.style.left = artifact.x + 'px'; node.style.top = artifact.y + 'px'; }
      });
      renderWires();
      return;
    }
    if (state.panning) {
      const pan = state.panning;
      if (!pan.moved && Math.hypot(event.clientX - pan.startX, event.clientY - pan.startY) >= 2) pan.moved = true;
      state.viewport.x = pan.x + (event.clientX - pan.startX);
      state.viewport.y = pan.y + (event.clientY - pan.startY);
      applyViewport();
      return;
    }
    if (state.marquee) {
      const marquee = state.marquee;
      const sx = event.clientX;
      const sy = event.clientY;
      if (!marquee.moved) {
        if (Math.hypot(sx - marquee.startX, sy - marquee.startY) < DRAG_THRESHOLD) return;
        marquee.moved = true;
        const node = document.createElement('div');
        node.className = 'marquee';
        el.canvasView.appendChild(node);
        marquee.node = node;
      }
      const left = Math.min(marquee.startX, sx) - marquee.rect.left;
      const top = Math.min(marquee.startY, sy) - marquee.rect.top;
      const width = Math.abs(sx - marquee.startX);
      const height = Math.abs(sy - marquee.startY);
      if (marquee.node) {
        marquee.node.style.left = left + 'px';
        marquee.node.style.top = top + 'px';
        marquee.node.style.width = width + 'px';
        marquee.node.style.height = height + 'px';
      }
      const zoom = state.viewport.zoom || 1;
      const wx1 = (Math.min(marquee.startX, sx) - marquee.rect.left - state.viewport.x) / zoom;
      const wy1 = (Math.min(marquee.startY, sy) - marquee.rect.top - state.viewport.y) / zoom;
      const wx2 = (Math.max(marquee.startX, sx) - marquee.rect.left - state.viewport.x) / zoom;
      const wy2 = (Math.max(marquee.startY, sy) - marquee.rect.top - state.viewport.y) / zoom;
      const ids = [];
      const seen = new Set();
      const push = (id) => {
        if (!seen.has(id) && artifactById(id)) { seen.add(id); ids.push(id); }
      };
      if (marquee.additive) marquee.base.forEach(push);
      state.project.artifacts.forEach((artifact) => {
        if (artifact.x < wx2 && artifact.x + artifact.width > wx1 && artifact.y < wy2 && artifact.y + artifact.height > wy1) push(artifact.id);
      });
      setSelection(ids, null, { light: true });
    }
  }
  function onPointerUp() {
    if (state.resizing) {
      const resize = state.resizing;
      state.resizing = null;
      if (resize.moved) {
        markClickSuppressed();
        renderAll();
        const artifact = artifactById(resize.id);
        if (artifact) void saveProject('Resized ' + artifact.title);
      }
      return;
    }
    if (state.dragging) {
      const drag = state.dragging;
      state.dragging = null;
      if (drag.moved) {
        markClickSuppressed();
        renderAll();
        let label;
        if (drag.group.size === 1) {
          const onlyId = drag.group.keys().next().value;
          const only = artifactById(onlyId);
          label = 'Moved ' + (only ? only.title : onlyId);
        } else {
          label = 'Moved ' + drag.group.size + ' artifacts';
        }
        void saveProject(label);
      } else if (drag.pendingToggle) {
        setSelection(state.selectedArtifacts.filter((id) => id !== drag.anchorId), null);
      } else if (drag.pendingAdd) {
        setSelection(state.selectedArtifacts.concat([drag.anchorId]), null);
      } else if (drag.pendingCollapse) {
        setSelection([drag.anchorId], null);
      }
      return;
    }
    if (state.panning) {
      const pan = state.panning;
      state.panning = null;
      el.canvasView.classList.remove('panning');
      if (pan.moved) markClickSuppressed();
      schedulePrefsSave();
      return;
    }
    if (state.marquee) {
      const marquee = state.marquee;
      state.marquee = null;
      if (marquee.node && marquee.node.parentNode) marquee.node.parentNode.removeChild(marquee.node);
      marquee.node = null;
      if (marquee.moved) {
        markClickSuppressed();
      } else if (!marquee.additive) {
        setSelection([], null);
      }
    }
  }
  function onCanvasPointerDown(event) {
    if (!state.ready || !state.project || state.view !== 'canvas') return;
    state.suppressClickUntil = 0;
    if (event.target.closest('.inspector, .zoom-pill, .toast, .empty-card, .resize-handle')) return;
    const isMiddle = event.button === 1;
    const isLeft = event.button === 0;
    if (!isLeft && !isMiddle) return;
    if (isMiddle || (isLeft && state.spaceDown)) {
      releaseActiveFocus();
      startPan(event);
      return;
    }
    if (event.target.closest('.artboard')) return;
    if (!isLeft) return;
    if (state.tool === 'link') {
      const additive = Boolean(event.shiftKey || event.metaKey || event.ctrlKey);
      if (!additive) setSelection([], null);
      if (state.linkFrom) {
        state.linkFrom = null;
        renderFrames();
        syncSelectionDom();
      }
      return;
    }
    releaseActiveFocus();
    startMarquee(event);
  }
  function onFramesClick(event) {
    if (!state.ready || !state.project) return;
    if (clickSuppressed()) return;
    const designButton = event.target.closest('[data-design-artifact]');
    if (designButton) {
      event.preventDefault();
      sendWireframeToAgent(designButton.dataset.designArtifact);
      return;
    }
    if (state.tool === 'link') {
      const card = event.target.closest('.artboard');
      if (card) handleLinkClick(card.dataset.artifactId);
    }
  }
  function onCanvasClick(event) {
    if (!state.ready || !state.project) return;
    if (clickSuppressed()) return;
    if (state.tool === 'link' && state.linkFrom) {
      if (event.target.closest('.artboard, .inspector, .zoom-pill, .toast, .empty-card')) return;
      state.linkFrom = null;
      renderFrames();
      syncSelectionDom();
    }
  }
  function onWindowKeyDown(event) {
    if (state.fullPreviewId) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeFullPreview();
      }
      return;
    }
    const typing = typingNow(event);
    if (event.code === 'Space' || event.key === ' ') {
      if (typing) return;
      if (!state.ready || state.view !== 'canvas') return;
      event.preventDefault();
      if (!state.spaceDown) {
        state.spaceDown = true;
        el.canvasView.classList.add('space-pan');
      }
      return;
    }
    if (typing) return;
    if (!state.ready || !state.project || state.view !== 'canvas') return;
    const mod = Boolean(event.metaKey || event.ctrlKey);
    const key = event.key;
    if (key === 'Escape') {
      if (state.deleteConfirm) { event.preventDefault(); cancelDeleteConfirm(); return; }
      if (state.tool === 'link') { event.preventDefault(); exitLinkTool(); return; }
      if (state.previewArtifactId) {
        event.preventDefault();
        state.previewArtifactId = null;
        renderAll();
        return;
      }
      if (state.selectedArtifacts.length) { event.preventDefault(); setSelection([], null); }
      return;
    }
    if (key === 'Delete' || key === 'Backspace') {
      if (state.deleteConfirm) {
        event.preventDefault();
        if (!event.repeat) confirmDelete();
        return;
      }
      if (event.repeat) return;
      if (state.selectedArtifacts.length) {
        event.preventDefault();
        openDeleteConfirm();
      }
      return;
    }
    if (mod && (key === 'd' || key === 'D')) {
      event.preventDefault();
      if (state.deleteConfirm) cancelDeleteConfirm();
      duplicateSelection();
      return;
    }
    if (mod && (key === 'a' || key === 'A')) {
      event.preventDefault();
      if (state.deleteConfirm) cancelDeleteConfirm();
      setSelection(state.project.artifacts.map((item) => item.id), null);
      return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
      if (mod || event.altKey) return;
      if (!state.selectedArtifacts.length) return;
      if (state.dragging || state.resizing || state.marquee || state.panning || state.deleteConfirm) return;
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;
      if (key === 'ArrowLeft') dx = -step;
      else if (key === 'ArrowRight') dx = step;
      else if (key === 'ArrowUp') dy = -step;
      else dy = step;
      nudgeSelection(dx, dy);
    }
  }
  function onWindowKeyUp(event) {
    if (event.code === 'Space' || event.key === ' ') {
      if (state.spaceDown) {
        state.spaceDown = false;
        el.canvasView.classList.remove('space-pan');
      }
      return;
    }
    if (typingNow(event)) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      flushNudge();
    }
  }
  function clearSpaceState() {
    if (state.spaceDown) {
      state.spaceDown = false;
      el.canvasView.classList.remove('space-pan');
    }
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
  el.emptyCanvas.addEventListener('click', (event) => {
    if (event.target.closest('#empty-add')) addArtifact();
  });
  el.frames.addEventListener('pointerdown', onFramesPointerDown);
  el.frames.addEventListener('click', onFramesClick);
  el.canvasView.addEventListener('pointerdown', onCanvasPointerDown);
  el.canvasView.addEventListener('click', onCanvasClick);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onWindowKeyDown);
  window.addEventListener('keyup', onWindowKeyUp);
  window.addEventListener('blur', () => {
    clearSpaceState();
    if (state.dragging || state.resizing || state.marquee || state.panning) onPointerUp();
    flushNudge();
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
  el.insInteract.addEventListener('click', togglePreview);
  el.insPreview.addEventListener('click', () => {
    const info = selectedInfo();
    if (info && info.artifact.type === 'html') openFullPreview(info.artifact.id);
  });
  el.previewBtn.addEventListener('click', () => {
    const candidate = previewCandidate();
    if (candidate) openFullPreview(candidate.id);
  });
  el.previewClose.addEventListener('click', closeFullPreview);
  el.previewFit.addEventListener('click', () => applyFullPreviewMode('fit'));
  el.previewActual.addEventListener('click', () => applyFullPreviewMode('actual'));
  el.previewBody.addEventListener('click', (event) => {
    if (event.target === el.previewBody) closeFullPreview();
  });
  window.addEventListener('resize', () => {
    if (state.fullPreviewId) fitFullPreview();
  });
  el.frames.addEventListener('dblclick', (event) => {
    if (!state.ready || !state.project || state.tool === 'link' || state.fullPreviewId) return;
    const hit = event.target.closest('.card-label, .frame-shield');
    if (!hit) return;
    const card = hit.closest('.artboard');
    if (!card) return;
    const artifact = artifactById(card.dataset.artifactId);
    if (!artifact || artifact.type !== 'html' || isMissingHtml(artifact)) return;
    event.preventDefault();
    openFullPreview(artifact.id);
  });
  el.insSend.addEventListener('click', sendSelectionToAgent);
  el.insClose.addEventListener('click', () => setSelection([], null));
  el.insDuplicate.addEventListener('click', duplicateSelection);
  el.insFront.addEventListener('click', () => reorderSelection('front'));
  el.insBack.addEventListener('click', () => reorderSelection('back'));
  el.insDelete.addEventListener('click', openDeleteConfirm);
  el.insConfirmCancel.addEventListener('click', cancelDeleteConfirm);
  el.insConfirmDelete.addEventListener('click', confirmDelete);
  el.insPreset.addEventListener('change', () => applyPreset(el.insPreset.value));
  el.insDevice.addEventListener('change', () => applyDevice(el.insDevice.value));
  el.insAlignRow.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-align]');
    if (button && !button.disabled) alignSelection(button.dataset.align);
  });
  el.insDistributeRow.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-distribute]');
    if (button && !button.disabled) distributeSelection(button.dataset.distribute);
  });
  el.insRenameBtn.addEventListener('click', () => applyRename(false));
  el.insTitleInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyRename(false);
      el.insTitleInput.blur();
    }
  });
  el.insTitleInput.addEventListener('blur', () => { applyRename(true); });
  el.insText.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); applyElementText(); }
  });

  setInterval(() => { if (state.ready && state.view === 'canvas') void reloadFromDisk(false); }, 3000);

  refreshWorkspace();
})();
