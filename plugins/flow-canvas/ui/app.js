(function () {
  'use strict';

  /* ---------- host bridge ---------- */
  // Only the embedding host window may talk to this surface. When opened top
  // level the host is this window itself; nested artifact/component iframes are
  // never trusted. Request ids carry a random per-session prefix.
  const hostWindow = window.parent && window.parent !== window ? window.parent : window;
  const REQUEST_TIMEOUT_MS = 15000;
  const idPrefix = Math.floor(Math.random() * 0x3ffffff) * 0x4000000 + Math.floor(Math.random() * 0x3ffffff);
  let nextId = 1;
  const pending = new Map();
  window.addEventListener('message', (event) => {
    if (event.source !== hostWindow) return;
    const data = event.data;
    if (!data || data.source !== 'lantern-host') return;
    if (data.type === 'init') { document.body.dataset.pluginId = String(data.pluginId || ''); return; }
    if (data.type === 'event' && data.name === 'panel.select' && typeof data.id === 'string') {
      if (STUDIO_VIEWS.includes(data.id)) setView(data.id);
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
      const id = idPrefix + nextId++;
      const timer = setTimeout(() => {
        if (!pending.has(id)) return;
        pending.delete(id);
        resolve({ ok: false, error: 'Host did not respond' });
      }, REQUEST_TIMEOUT_MS);
      pending.set(id, (data) => {
        clearTimeout(timer);
        resolve(data);
      });
      try {
        window.parent.postMessage({ source: 'lantern-plugin', type: 'request', id, method, params: params || {} }, '*');
      } catch (error) {
        pending.delete(id);
        clearTimeout(timer);
        resolve({ ok: false, error: 'Host did not respond' });
      }
    });
  }
  window.parent.postMessage({ source: 'lantern-plugin', type: 'ready' }, '*');
  request('surface.setTitle', { title: 'Flow canvas' });

  /* ---------- constants and helpers ---------- */
  const ROOT_DIR = '';
  const PROJECT_PATH = 'project.json';
  const REVISIONS_DIR = 'revisions/';
  const DESIGN_SYSTEM_DIR = 'design-system/';
  const DESIGN_SYSTEM_TOKENS_PATH = DESIGN_SYSTEM_DIR + 'tokens.json';
  const DESIGN_SYSTEM_CSS_PATH = DESIGN_SYSTEM_DIR + 'tokens.css';
  const COMPONENTS_DIR = 'components/';
  const COMPONENTS_INDEX_PATH = COMPONENTS_DIR + 'index.json';
  const REVISION_FILES_DIR = 'revision-files/';
  const REVISION_PATH_RE = /^revisions\/[^/]+\.json$/;
  const ARTIFACTS_REL_DIR = 'artifacts/';
  const STUDIO_VIEWS = ['canvas', 'system', 'components', 'revisions'];
  const REVISION_SNAPSHOT_ROOTS = ['artifacts', 'design-system', 'components'];
  const PREVIEWS_DIR = 'previews/';
  const REVIEW_BATCH_MAX = 8;
  const CAPTURE_DEBOUNCE_MS = 450;
  const COMPONENT_CAPTURE_WIDTH = 360;
  const COMPONENT_CAPTURE_HEIGHT = 240;
  const KINDS = ['eyebrow', 'heading', 'body', 'button', 'image', 'card', 'caption', 'panel', 'row', 'kv', 'link'];
  const KIND_LABELS = { eyebrow: 'Eyebrow', heading: 'Heading', body: 'Body', button: 'Button', image: 'Image', card: 'Card', caption: 'Caption', panel: 'Panel', row: 'Row', kv: 'Key-value row', link: 'Link' };
  const WIRE_CONTAINER_KINDS = ['panel', 'row'];
  const WIRE_ALIGN_KINDS = ['eyebrow', 'heading', 'body', 'caption', 'button', 'link', 'kv'];
  const WIRE_LABEL_MAX = 80;
  const WIRE_DEPTH_MAX = 4;
  const WIRE_CHILDREN_MAX = 12;
  const WIRE_ELEMENTS_MAX = 120;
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
  const REVISION_FILES_MAX = 240;
  const REVISION_TEXT_LIMIT = 4000000;
  const REVISION_PATH_LIMIT = 240;
  const ELEMENT_TEXT_MAX = 400;
  const VIEWPORT_COORD_LIMIT = 20000;
  const BINARY_FILE_EXT_RE = /\.(png|jpe?g|gif|webp|avif|bmp|ico|icns|woff2?|ttf|otf|eot|mp[3-4]|m4a|wav|ogg|webm|mov|pdf|zip|gz|tgz|wasm|bin)$/i;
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
    systemView: document.getElementById('system-view'),
    componentsView: document.getElementById('components-view'),
    world: document.getElementById('world'),
    wires: document.getElementById('wires'),
    frames: document.getElementById('frames'),
    emptyCanvas: document.getElementById('empty-canvas'),
    emptyBlank: document.getElementById('empty-card-blank'),
    emptyWireframes: document.getElementById('empty-card-wireframes'),
    emptyAdd: document.getElementById('empty-add'),
    emptySwitchWireframe: document.getElementById('empty-switch-wireframe'),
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
    insDesign: document.getElementById('ins-design'),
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
    lastSeenText: null,
    lastInvalidText: null,
    invalidProject: null,
    reloading: false,
    restoring: false,
    editEpoch: 0,
    addingArtifact: false,
    frameNonce: new Map(),
    styleNonce: 0,
    tokensCssHash: null,
    styleChecking: false,
    selectedArtifacts: [],
    selectedElementId: null,
    view: 'canvas',
    tool: 'select',
    linkFrom: null,
    viewport: { x: 20, y: 20, zoom: 0.75 },
    revisions: [],
    revisionsLoading: false,
    revisionsLoaded: false,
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
    revisionsSeq: 0,
    revisionsError: null,
    previewArtifactId: null,
    fullPreviewId: null,
    fullPreviewMode: 'fit',
    missingSources: new Set(),
    renameCommittedAt: 0,
    surfaceSkill: null,
    surfacePanelSig: null,
    ds: { loaded: false, checking: false, missing: false, error: null, data: null, cssExists: false, cssEmpty: false, signature: null },
    comps: { loaded: false, checking: false, missing: false, error: null, items: [], raw: null, filesSig: '', signature: null, focused: {}, nonce: 0, truncated: false, warning: null },
    captures: { baseline: new Map(), components: new Map(), tokensHash: null, queue: [], running: false, timer: null, pendingReview: new Map(), reviewTimer: null },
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
  // Elements that consume Space natively (buttons, links, form controls, etc.).
  function isActivatableTarget(target) {
    const selector = 'button, a[href], select, input, textarea, summary, [role="button"], [contenteditable]:not([contenteditable="false"])';
    const candidates = [target, document.activeElement];
    return candidates.some((node) => Boolean(node && node.nodeType === 1 && typeof node.closest === 'function' && node.closest(selector)));
  }
  // Token values are rendered into inline style attributes. Return a safe CSS
  // value or an empty string when the value could break out of the declaration.
  function cssValue(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) return '';
    if (/[;{}<>\\]/.test(text)) return '';
    if (/\/\*|\*\//.test(text)) return '';
    if (/url\s*\(/i.test(text) || /expression\s*\(/i.test(text) || /@import/i.test(text) || /!important/i.test(text)) return '';
    return text;
  }
  function bumpEditEpoch() {
    state.editEpoch += 1;
  }

  function showToast(message, isError) {
    el.toast.textContent = message;
    el.toast.className = 'toast' + (isError ? ' error' : '');
    el.toast.hidden = false;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { el.toast.hidden = true; }, isError ? 5200 : 2800);
  }
  function setSaved(text, tip) {
    const value = text || '';
    el.saved.textContent = value;
    const failed = /fail|invalid|conflict/i.test(value);
    el.savedWrap.classList.toggle('failed', failed);
    el.savedWrap.classList.toggle('conflict', /conflict/i.test(value));
    el.savedWrap.setAttribute('data-tip', tip || value || 'Saved');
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
  // Artifact source paths are relative to the plugin workspace and must stay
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
  function isSafeSnapshotRelPath(relPath) {
    if (typeof relPath !== 'string' || !relPath || relPath.length > 260) return false;
    if (relPath.indexOf('..') !== -1 || relPath.indexOf('\\') !== -1) return false;
    return /^(artifacts|design-system|components)\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(relPath);
  }

  function normalizeWireElement(raw, where, ids, depth, counter) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(where + ' is not an object.');
    const id = String(raw.id || '').trim();
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || ids[id]) throw new Error(where + ' ids must be unique kebab-case slugs.');
    if (counter.n >= WIRE_ELEMENTS_MAX) throw new Error(where + ' exceeds the ' + WIRE_ELEMENTS_MAX + '-element limit.');
    ids[id] = true;
    counter.n += 1;
    const kind = KINDS.includes(raw.kind) ? raw.kind : 'body';
    const element = { id, kind, text: typeof raw.text === 'string' ? raw.text.slice(0, ELEMENT_TEXT_MAX) : '' };
    if (WIRE_ALIGN_KINDS.includes(kind) && (raw.align === 'left' || raw.align === 'right' || raw.align === 'center')) element.align = raw.align;
    if ((kind === 'panel' || kind === 'card') && raw.tone === 'accent') element.tone = 'accent';
    if (kind === 'kv' && typeof raw.label === 'string' && raw.label.trim()) element.label = raw.label.trim().slice(0, WIRE_LABEL_MAX);
    if (WIRE_CONTAINER_KINDS.includes(kind)) {
      element.children = [];
      const rawChildren = Array.isArray(raw.children) ? raw.children : [];
      if (depth + 1 < WIRE_DEPTH_MAX) {
        for (let i = 0; i < rawChildren.length && i < WIRE_CHILDREN_MAX; i += 1) {
          element.children.push(normalizeWireElement(rawChildren[i], where + '.children[' + i + ']', ids, depth + 1, counter));
        }
      }
    }
    return element;
  }
  function normalizeProject(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Project JSON must be an object.');
    if (raw.version !== 2) throw new Error('Project version must be 2.');
    if (!Array.isArray(raw.artifacts)) throw new Error('Project artifacts must be an array.');
    const ids = Object.create(null);
    const artifacts = raw.artifacts.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Artifact ' + index + ' is not an object.');
      const id = String(item.id || '').trim();
      const where = 'Artifact ' + index + ' (id "' + (id || '?') + '")';
      if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id) || ids[id]) throw new Error(where + ': ids must be unique kebab-case slugs.');
      ids[id] = true;
      let type;
      if (item.type === undefined || item.type === null) {
        type = Array.isArray(item.elements) ? 'wireframe' : 'html';
      } else if (item.type === 'html' || item.type === 'wireframe') {
        type = item.type;
      } else {
        throw new Error(where + ': invalid type "' + String(item.type) + '".');
      }
      const rawTitle = typeof item.title === 'string' ? item.title.trim() : '';
      const title = (rawTitle || id).slice(0, 80);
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
      const elementCounter = { n: 0 };
      const elements = (Array.isArray(item.elements) ? item.elements : []).map((element, elementIndex) =>
        normalizeWireElement(element, where + ': element ' + elementIndex, elementIds, 0, elementCounter)
      );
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
  let snapshotFileCache = new Map();
  function conflictError() {
    const error = new Error('project.json changed on disk.');
    error.code = 'conflict';
    return error;
  }
  function enqueue(task) {
    pendingSaves += 1;
    saveQueue = saveQueue.then(async () => {
      const result = await task();
      return result !== false;
    }).catch((error) => {
      if (error && error.code === 'conflict') {
        setSaved('Conflict — Reload', 'project.json changed on disk. Reload to get the latest version.');
        showToast('project.json changed on disk. The last change was not saved — Reload to get the latest version.', true);
      } else {
        showToast('Could not save: ' + errText(error), true);
        setSaved('Save failed', errText(error));
      }
      return false;
    }).finally(() => {
      pendingSaves -= 1;
    });
    return saveQueue;
  }
  function serializeProject(project) { return JSON.stringify(project, null, 2) + '\n'; }

  // Reads project.json from disk. Returns { ok: true, text: string|null } where
  // null means the file does not exist, or { ok: false, error }.
  async function readDiskProjectText() {
    const read = await request('workspace.readText', { path: PROJECT_PATH });
    if (read && read.ok) {
      const text = read.result && typeof read.result.text === 'string' ? read.result.text : '';
      return { ok: true, text };
    }
    const error = String((read && read.error) || 'Could not read project.json.');
    if (/not found/i.test(error)) return { ok: true, text: null };
    return { ok: false, error };
  }

  async function writeProjectText(text) {
    // Conflict guard: never overwrite project.json when the file on disk differs
    // from the version this surface last saw or wrote.
    const disk = await readDiskProjectText();
    if (!disk.ok) throw new Error(disk.error || 'Could not verify project.json before saving.');
    const baseline = state.lastSeenText == null ? null : state.lastSeenText;
    if (disk.text !== baseline) throw conflictError();
    const response = await request('workspace.writeText', { path: PROJECT_PATH, text });
    if (!response || !response.ok) throw new Error((response && response.error) || 'Write failed.');
    state.lastSeenText = text;
    state.lastInvalidText = null;
    state.invalidProject = null;
  }
  function isSafeRevisionBase(base) {
    return typeof base === 'string' && base.length > 0 && base.length <= 80 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(base) && base.indexOf('..') === -1;
  }
  // Snapshot copies live at revision-files/<base>/<relPath>. Deduplicated copies
  // may point at an older revision base, but must keep the exact same relPath.
  function isSafeRevisionCopyPath(copyPath, relPath) {
    if (typeof copyPath !== 'string' || !copyPath || copyPath.length > REVISION_PATH_LIMIT) return false;
    if (!isSafeSnapshotRelPath(relPath)) return false;
    if (!copyPath.startsWith(REVISION_FILES_DIR)) return false;
    const rest = copyPath.slice(REVISION_FILES_DIR.length);
    const slash = rest.indexOf('/');
    if (slash <= 0) return false;
    const base = rest.slice(0, slash);
    if (!isSafeRevisionBase(base)) return false;
    return rest.slice(slash + 1) === relPath;
  }

  function revisionBaseFor(at, seq, label) {
    const stamp = at.toString(36).padStart(9, '0');
    const name = slug(label).slice(0, 24).replace(/-+$/g, '') || 'revision';
    return stamp + '-' + String(seq).padStart(3, '0') + '-' + name;
  }

  // A revision snapshots project.json AND copies text files under
  // artifacts/, design-system/ and components/ into revision-files/<base>/.
  // Referenced artifact sources, tokens.json, tokens.css and components/index.json
  // are captured first; remaining files are taken round-robin per root up to
  // REVISION_FILES_MAX readable files. The revision JSON is written last.
  async function createRevision(label, project) {
    const at = Date.now();
    state.revisionSeq += 1;
    const base = revisionBaseFor(at, state.revisionSeq, label);
    const fileName = REVISIONS_DIR + base + '.json';
    let partial = false;

    const listedByRoot = new Map();
    const listedPathsAll = new Set();
    for (const root of REVISION_SNAPSHOT_ROOTS) {
      const paths = [];
      try {
        const listed = await request('workspace.files', { subpath: root });
        if (listed && listed.ok && listed.result && Array.isArray(listed.result.files)) {
          if (listed.result.truncated) partial = true;
          for (const file of listed.result.files) {
            if (!file || typeof file.path !== 'string') continue;
            if (!isSafeSnapshotRelPath(file.path)) continue;
            paths.push(file.path);
            listedPathsAll.add(file.path);
          }
        }
      } catch (error) {
        // Missing design-system/ or components/ folders are normal before the Agent creates them.
      }
      listedByRoot.set(root, paths);
    }

    const priority = [];
    const queued = new Set();
    const addPriority = (path) => {
      if (!path || queued.has(path) || !isSafeSnapshotRelPath(path)) return;
      queued.add(path);
      priority.push(path);
    };
    if (project && Array.isArray(project.artifacts)) {
      project.artifacts.forEach((artifact) => {
        if (!artifact || artifact.type !== 'html' || typeof artifact.source !== 'string') return;
        if (listedPathsAll.has(artifact.source) || partial) addPriority(artifact.source);
      });
    }
    [DESIGN_SYSTEM_TOKENS_PATH, DESIGN_SYSTEM_CSS_PATH, COMPONENTS_INDEX_PATH].forEach((path) => {
      if (listedPathsAll.has(path) || partial) addPriority(path);
    });

    const accepted = [];
    let totalChars = 0;
    let budgetDone = false;

    async function considerSnapshotPath(path) {
      if (budgetDone) return false;
      if (accepted.length >= REVISION_FILES_MAX) { partial = true; budgetDone = true; return false; }
      if (!isSafeSnapshotRelPath(path)) return true;
      if (BINARY_FILE_EXT_RE.test(path)) return true;
      const copyPath = REVISION_FILES_DIR + base + '/' + path;
      if (copyPath.length > REVISION_PATH_LIMIT) { partial = true; return true; }
      let read = null;
      try { read = await request('workspace.readText', { path }); } catch (error) { read = null; }
      if (!read || !read.ok) {
        // Missing optional files (for example tokens.css) are not a partial snapshot;
        // anything that was listed but cannot be read as text is.
        if (listedPathsAll.has(path)) partial = true;
        return true;
      }
      const text = read.result && typeof read.result.text === 'string' ? read.result.text : null;
      if (typeof text !== 'string') { if (listedPathsAll.has(path)) partial = true; return true; }
      if (totalChars + text.length > REVISION_TEXT_LIMIT) { partial = true; budgetDone = true; return false; }
      totalChars += text.length;
      accepted.push({ relPath: path, text });
      return true;
    }

    for (const path of priority) {
      const keepGoing = await considerSnapshotPath(path);
      if (!keepGoing) break;
    }

    if (!budgetDone) {
      const queues = REVISION_SNAPSHOT_ROOTS.map((root) => (listedByRoot.get(root) || []).filter((path) => !queued.has(path)));
      while (!budgetDone) {
        let progressed = false;
        for (const queue of queues) {
          if (!queue.length) continue;
          const path = queue.shift();
          progressed = true;
          const keepGoing = await considerSnapshotPath(path);
          if (!keepGoing) break;
        }
        if (!progressed) break;
      }
    }

    const files = {};
    for (const item of accepted) {
      const hash = hashKey(item.text) + ':' + item.text.length;
      const cached = snapshotFileCache.get(item.relPath);
      if (cached && cached.hash === hash) {
        files[item.relPath] = cached.copyPath;
        continue;
      }
      const copyPath = REVISION_FILES_DIR + base + '/' + item.relPath;
      const write = await request('workspace.writeText', { path: copyPath, text: item.text });
      if (!write || !write.ok) throw new Error((write && write.error) || 'Could not copy artifact file into the revision.');
      files[item.relPath] = copyPath;
      snapshotFileCache.set(item.relPath, { hash, copyPath });
    }

    const meta = { at, label, project, files };
    if (partial) meta.partial = true;
    const payload = JSON.stringify(meta, null, 2) + '\n';
    const response = await request('workspace.writeText', { path: fileName, text: payload });
    if (!response || !response.ok) throw new Error((response && response.error) || 'Could not write revision.');
    return { partial };
  }

  function saveProject(label, options) {
    const opts = options || {};
    bumpEditEpoch();
    const snapshot = clone(state.project);
    return enqueue(async () => {
      await writeProjectText(serializeProject(snapshot));
      let partial = false;
      if (opts.revision !== false) {
        const created = await createRevision(label, snapshot);
        partial = Boolean(created && created.partial);
      }
      setSaved(opts.revision === false ? 'Saved' : (partial ? 'Revision saved (partial)' : 'Revision saved'));
      if (state.view === 'revisions') void loadRevisions();
      return true;
    });
  }
  function schedulePrefsSave() {
    if (state.prefsTimer) clearTimeout(state.prefsTimer);
    state.prefsTimer = setTimeout(() => {
      void request('storage.set', { key: 'prefs', value: { viewport: state.viewport } }).catch(() => undefined);
    }, 350);
  }

  // Checks which HTML artifact source files exist in the workspace. Uses one
  // listing of artifacts/ and falls back to per-file reads only when the listing
  // fails (other than "folder not found") or is truncated for unlisted files.
  async function refreshMissingSources() {
    const project = state.project;
    const missing = new Set();
    if (!project) { state.missingSources = missing; return missing; }
    const targets = project.artifacts.filter((artifact) => artifact.type === 'html');
    if (!targets.length) {
      state.missingSources = missing;
      return missing;
    }
    if (!state.assetBaseUrl) {
      targets.forEach((artifact) => missing.add(artifact.id));
      state.missingSources = missing;
      return missing;
    }
    let listedPaths = null;
    let listingTruncated = false;
    try {
      const listed = await request('workspace.files', { subpath: 'artifacts' });
      if (listed && listed.ok && listed.result && Array.isArray(listed.result.files)) {
        listedPaths = new Set();
        listed.result.files.forEach((file) => { if (file && typeof file.path === 'string') listedPaths.add(file.path); });
        listingTruncated = Boolean(listed.result.truncated);
      } else if (/not found/i.test(String((listed && listed.error) || ''))) {
        listedPaths = new Set();
      }
    } catch (error) {
      listedPaths = null;
    }
    const probeByRead = async (artifact) => {
      let response;
      try {
        response = await request('workspace.readText', { path: ROOT_DIR + artifact.source });
      } catch (error) {
        return;
      }
      if (response && response.ok) return;
      const error = String((response && response.error) || '');
      if (/not found/i.test(error)) missing.add(artifact.id);
    };
    if (listedPaths) {
      const unprobed = [];
      targets.forEach((artifact) => {
        const path = ROOT_DIR + artifact.source;
        if (listedPaths.has(path)) return;
        if (listingTruncated) unprobed.push(artifact);
        else missing.add(artifact.id);
      });
      if (unprobed.length) await Promise.all(unprobed.map(probeByRead));
    } else {
      await Promise.all(targets.map(probeByRead));
    }
    if (state.project !== project) return state.missingSources;
    state.missingSources = missing;
    return missing;
  }

  /* ---------- rendering ---------- */
  function artifactById(id) {
    return state.project ? state.project.artifacts.find((item) => item.id === id) || null : null;
  }
  // Design view shows HTML designs only; wireframes live in Wireframe view.
  function visibleInView(artifact, viewMode) {
    if (!artifact) return false;
    const mode = viewMode || (state.project && state.project.viewMode) || 'design';
    return mode === 'wireframe' || artifact.type === 'html';
  }
  function visibleArtifacts(project) {
    const source = project || state.project;
    if (!source) return [];
    return source.artifacts.filter((artifact) => visibleInView(artifact, source.viewMode));
  }
  function walkWireElements(elements, visit, depth) {
    (elements || []).forEach((element) => {
      visit(element, depth || 0);
      if (element.children && element.children.length) walkWireElements(element.children, visit, (depth || 0) + 1);
    });
  }
  function findWireElement(elements, id) {
    let found = null;
    walkWireElements(elements, (element) => { if (!found && element.id === id) found = element; });
    return found;
  }
  function countWireElements(elements) {
    let count = 0;
    walkWireElements(elements, () => { count += 1; });
    return count;
  }
  function wireElementsSignature(elements) {
    return (elements || []).map((item) => [
      item.id, item.kind, item.text || '', item.label || '', item.align || '', item.tone || '',
      item.children && item.children.length ? '(' + wireElementsSignature(item.children) + ')' : '',
    ].join('\u0001')).join('\u0002');
  }
  function wireElementLines(elements, depth) {
    const pad = '  '.repeat((depth || 0) + 1);
    return (elements || []).map((item) => {
      const label = item.kind === 'kv' && item.label ? ' {' + item.label + '}' : '';
      const line = pad + '- ' + item.id + ' [' + item.kind + ']' + label + ': ' + (item.text || '');
      const child = item.children && item.children.length ? '\n' + wireElementLines(item.children, (depth || 0) + 1) : '';
      return line + child;
    }).join('\n');
  }
  function sharedSourceIds(artifact, project) {
    if (!artifact || artifact.type !== 'html') return [];
    return (project || state.project).artifacts
      .filter((item) => item.type === 'html' && item.id !== artifact.id && item.source === artifact.source)
      .map((item) => item.id);
  }
  function linksLineFor(artifactId) {
    const links = state.project.links
      .filter((link) => link.from === artifactId || link.to === artifactId)
      .map((link) => link.from + ' → ' + link.to + ' (' + link.label + ')')
      .join('; ') || 'none';
    return 'Links: ' + links;
  }
  function frameNode(id) {
    return el.frames.querySelector('.artboard[data-artifact-id="' + id + '"]');
  }
  function selectedInfo() {
    if (!state.project || state.selectedArtifacts.length !== 1) return null;
    const artifact = artifactById(state.selectedArtifacts[0]);
    if (!artifact) return null;
    const elementAllowed = artifact.type === 'wireframe' && state.project.viewMode === 'wireframe' && state.selectedElementId;
    const element = elementAllowed ? findWireElement(artifact.elements, state.selectedElementId) : null;
    return { artifact, element };
  }
  function selectedArtifactsList() {
    if (!state.project) return [];
    const out = [];
    for (const id of state.selectedArtifacts) {
      const artifact = artifactById(id);
      if (artifact && visibleInView(artifact)) out.push(artifact);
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
    const existing = new Set(visibleArtifacts().map((item) => item.id));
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
      if (!allowed || !findWireElement(artifact.elements, state.selectedElementId)) state.selectedElementId = null;
    }
    if (state.previewArtifactId) {
      const previewed = artifactById(state.previewArtifactId);
      const keep = Boolean(previewed && previewed.type === 'html' && state.project.viewMode === 'design' && next.length === 1 && next[0] === state.previewArtifactId && !isMissingHtml(previewed));
      if (!keep) state.previewArtifactId = null;
    }
    state.deleteConfirm = false;
  }
  function wireElementAttrs(element) {
    const classes = ['el', 'wf-' + element.kind];
    if (element.tone === 'accent') classes.push('wf-accent');
    let attrs = ' class="' + classes.join(' ') + '" data-element-id="' + esc(element.id) + '" data-kind="' + esc(element.kind) + '"';
    if (element.align === 'right' || element.align === 'center') attrs += ' data-align="' + element.align + '"';
    return attrs;
  }
  function wireTextSpan(element) {
    return element.text ? esc(element.text) : '<span class="wf-placeholder" aria-hidden="true"></span>';
  }
  function wireElementHtml(element) {
    const attrs = wireElementAttrs(element);
    if (element.kind === 'image') return '<div' + attrs + ' aria-hidden="true"></div>';
    if (element.kind === 'panel') {
      const label = element.text ? '<div class="wf-panel-label">' + esc(element.text) + '</div>' : '';
      const children = element.children && element.children.length
        ? element.children.map(wireElementHtml).join('')
        : '<i></i><i></i>';
      return '<div' + attrs + '>' + label + children + '</div>';
    }
    if (element.kind === 'row') {
      return '<div' + attrs + '>' + (element.children || []).map(wireElementHtml).join('') + '</div>';
    }
    if (element.kind === 'card') {
      const label = element.text ? '<span class="wf-card-label">' + esc(element.text) + '</span>' : '';
      return '<div' + attrs + '>' + label + '<i></i><i></i></div>';
    }
    if (element.kind === 'kv') {
      const label = element.label ? '<span class="wf-kv-key">' + esc(element.label) + '</span>' : '<span class="wf-kv-key"></span>';
      return '<div' + attrs + '>' + label + '<span class="wf-kv-value">' + wireTextSpan(element) + '</span></div>';
    }
    if (element.kind === 'button') {
      const content = element.text ? esc(element.text) : '<span class="wf-placeholder wf-placeholder-light" aria-hidden="true"></span>';
      return '<div' + attrs + '>' + content + '</div>';
    }
    return '<div' + attrs + '>' + wireTextSpan(element) + '</div>';
  }
  function wirePage(artifact) {
    const elements = artifact.elements.map((element) => wireElementHtml(element)).join('');
    return '<div class="wire-page">' + elements + '<div class="wire-note">Wireframe draft</div></div>';
  }
  // HTML artifacts cannot be wireframed: show a dark stand-in, never the iframe.
  function wireHtmlPage() {
    return '<div class="wire-page wire-html">' +
      '<div class="wf-skel-row"><i class="wf-skel wf-skel-eyebrow"></i><i class="wf-skel wf-skel-meta"></i></div>' +
      '<i class="wf-skel wf-skel-title"></i>' +
      '<div class="wf-row">' +
        '<div class="wf-panel wf-blank"><i></i><i></i><i></i></div>' +
        '<div class="wf-panel wf-blank"><i></i><i></i><i></i></div>' +
      '</div>' +
      '<div class="wf-panel wf-blank"><i></i><i></i></div>' +
      '<div class="wire-note">HTML design · view in Design</div>' +
      '</div>';
  }
  function missingHtml(artifact) {
    return '<div class="html-missing">' +
      '<div class="missing-icon">◇</div>' +
      '<div class="missing-title">No HTML yet</div>' +
      '<code class="missing-path">' + esc(ROOT_DIR + artifact.source) + '</code>' +
      '<div class="missing-hint">Ask the Agent to build this screen inside the project workspace at <code>.lantern/flow-canvas/</code>.</div>' +
      '<button type="button" class="cta-btn" data-design-artifact="' + esc(artifact.id) + '">Ask Agent to build this HTML →</button>' +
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
    const nonce = state.frameNonce.get(artifact.id) || 0;
    return state.assetBaseUrl + ROOT_DIR + artifact.source + '?rev=' + artifact.rev + '&r=' + nonce + '&s=' + state.styleNonce;
  }
  function bumpFrameNonce(id) {
    state.frameNonce.set(id, (state.frameNonce.get(id) || 0) + 1);
  }
  function reloadAllFrames(project) {
    if (!project) return;
    project.artifacts.forEach((artifact) => { if (artifact.type === 'html') bumpFrameNonce(artifact.id); });
  }
  function htmlSignatureMap(project) {
    const map = new Map();
    if (!project) return map;
    project.artifacts.forEach((artifact) => {
      if (artifact.type === 'html') map.set(artifact.id, artifact.source + '|' + artifact.rev);
    });
    return map;
  }
  function bumpChangedFrames(previousMap, project) {
    if (!project) return;
    project.artifacts.forEach((artifact) => {
      if (artifact.type !== 'html') return;
      const next = artifact.source + '|' + artifact.rev;
      if (!previousMap || previousMap.get(artifact.id) !== next) bumpFrameNonce(artifact.id);
    });
  }
  function wireframeSignature(artifact) {
    const elements = Array.isArray(artifact.elements) ? artifact.elements : [];
    return countWireElements(elements) + ':' + hashKey(wireElementsSignature(elements));
  }
  // Frame key: as long as it matches, an artboard keeps its DOM node (and its
  // iframe, so selection/rename/save never reload the HTML). HTML frames reload
  // only when their own artifact signature, reload token or tokens.css changes.
  function frameKeyFor(artifact) {
    const viewMode = state.project.viewMode;
    if (artifact.type === 'html') {
      const preview = state.previewArtifactId === artifact.id ? 1 : 0;
      const missing = isMissingHtml(artifact) ? 1 : 0;
      const device = artifact.device || '';
      const nonce = state.frameNonce.get(artifact.id) || 0;
      return ['html', viewMode, artifact.source, artifact.rev, device, missing, nonce, state.styleNonce, preview].join('|');
    }
    return ['wireframe', viewMode, wireframeSignature(artifact)].join('|');
  }
  function artboardClasses(artifact) {
    const wireView = state.project.viewMode === 'wireframe';
    const classes = ['artboard', artifact.type === 'html' ? 'html-artifact' : 'wireframe-artifact'];
    if (wireView || artifact.type === 'wireframe') classes.push('wire');
    if (state.selectedArtifacts.includes(artifact.id)) classes.push('selected');
    if (state.linkFrom === artifact.id) classes.push('link-source');
    if (artifact.type === 'html' && state.previewArtifactId === artifact.id) classes.push('previewing');
    if (artifact.type === 'html' && artifact.device && !wireView) classes.push('device-' + artifact.device);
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
    return label + wirePage(artifact);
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
    visibleArtifacts().forEach((artifact) => {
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
    visibleArtifacts().forEach((item) => { byId[item.id] = item; });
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
    el.insDesign.hidden = true;

    if (single && artifact) {
      el.insTitleInput.disabled = false;
      if (document.activeElement !== el.insTitleInput) el.insTitleInput.value = artifact.title;

      if (artifact.type === 'html') {
        const previewing = state.previewArtifactId === artifact.id;
        el.insEyebrow.textContent = 'HTML artifact';
        el.insTitle.textContent = artifact.title;
        const device = normalizeDevice(artifact.device);
        const sharedWith = sharedSourceIds(artifact);
        el.insMeta.innerHTML =
          '<div class="ins-meta-line"><code>' + esc(ROOT_DIR + artifact.source) + '</code></div>' +
          '<div class="ins-meta-line">' + artifact.width + ' × ' + artifact.height + ' · rev ' + artifact.rev + (device ? ' · ' + esc(DEVICE_LABELS[device]) + ' shell' : '') + '</div>' +
          (sharedWith.length ? '<div class="ins-meta-line ins-shared">Source shared with: ' + esc(sharedWith.join(', ')) + '</div>' : '');
        el.insPresetWrap.hidden = confirming;
        const preset = presetForFrame(artifact.width, artifact.height);
        if (document.activeElement !== el.insPreset) el.insPreset.value = preset ? preset.id : 'custom';
        el.insPreset.disabled = confirming;
        el.insDeviceWrap.hidden = confirming || viewMode !== 'design';
        if (document.activeElement !== el.insDevice) el.insDevice.value = device || 'none';
        el.insDevice.disabled = confirming;
        const missingSource = isMissingHtml(artifact);
        el.insInteract.hidden = confirming || viewMode !== 'design' || missingSource;
        el.insInteract.textContent = previewing ? 'Done' : 'Interact';
        el.insInteract.classList.toggle('active', previewing && !missingSource);
        el.insPreview.hidden = confirming || viewMode !== 'design' || missingSource;
        el.insSend.textContent = missingSource ? 'Ask Agent to build HTML' : 'Send artifact to Agent';
        el.insHint.textContent = missingSource
          ? 'HTML source is missing. Use the placeholder button or ask the Agent to create it at this path.'
          : previewing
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
        const elementCount = countWireElements(artifact.elements);
        el.insEyebrow.textContent = 'Wireframe artifact';
        el.insTitle.textContent = artifact.title;
        el.insMeta.innerHTML =
          '<div class="ins-meta-line">' + esc(artifact.id) + ' · wireframe</div>' +
          '<div class="ins-meta-line">' + artifact.width + ' × ' + artifact.height + ' · ' + elementCount + (elementCount === 1 ? ' element' : ' elements') + ' · ' + esc(modeLabel) + ' view</div>';
        el.insDesign.hidden = confirming;
        el.insSend.textContent = 'Send artifact to Agent';
        el.insHint.textContent = 'Ask the Agent to design this wireframe as HTML · Select an element to edit its text · Drag to move · Delete removes.';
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
    let count = state.project ? state.project.artifacts.length : 0;
    let countWord = count === 1 ? ' artifact' : ' artifacts';
    if (state.view === 'system') {
      count = designSystemTokenCount(state.ds.loaded && !state.ds.missing && !state.ds.error ? state.ds.data : null);
      countWord = count === 1 ? ' token' : ' tokens';
    } else if (state.view === 'components') {
      count = state.comps.loaded && !state.comps.missing && !state.comps.error ? state.comps.items.length : 0;
      countWord = count === 1 ? ' component' : ' components';
    } else if (state.view === 'revisions') {
      count = state.revisions.length;
      countWord = count === 1 ? ' revision' : ' revisions';
    }
    el.countNum.textContent = String(count);
    el.countWord.textContent = countWord;
    el.count.title = count + countWord;
    el.canvasView.hidden = !ready || state.view !== 'canvas';
    el.systemView.hidden = !ready || state.view !== 'system';
    el.componentsView.hidden = !ready || state.view !== 'components';
    el.revisionsView.hidden = !ready || state.view !== 'revisions';
    el.modeSeg.hidden = !ready || state.view !== 'canvas';
    el.onboarding.hidden = Boolean(ready) || !state.info;
    el.inspector.hidden = true;
    const visible = visibleArtifacts();
    const canvasEmpty = ready && state.view === 'canvas' && visible.length === 0;
    const onlyWireframes = Boolean(canvasEmpty && state.project && state.project.artifacts.length > 0);
    el.emptyCanvas.hidden = !canvasEmpty;
    el.emptyBlank.hidden = !(canvasEmpty && !onlyWireframes);
    el.emptyWireframes.hidden = !(canvasEmpty && onlyWireframes);
    const disabled = !ready;
    const inCanvas = ready && state.view === 'canvas';
    el.addArtifact.hidden = !inCanvas;
    el.previewBtn.hidden = !inCanvas;
    el.linkBtn.hidden = !inCanvas;
    el.addArtifact.disabled = disabled;
    el.linkBtn.disabled = disabled || state.view !== 'canvas';
    el.reloadBtn.disabled = disabled;
    const reloadLabels = { canvas: 'Reload project.json', system: 'Reload design-system files', components: 'Reload components', revisions: 'Reload revisions' };
    const reloadLabel = reloadLabels[state.view] || reloadLabels.canvas;
    el.reloadBtn.setAttribute('aria-label', reloadLabel);
    el.reloadBtn.setAttribute('data-tip', reloadLabel);
    el.reloadBtn.title = reloadLabel;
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
    syncSurfacePanel();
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
      } else if (state.view === 'system') {
        renderDesignSystem();
      } else if (state.view === 'components') {
        renderComponents();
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
    if (document.activeElement === el.insTitleInput && typeof el.insTitleInput.blur === 'function') el.insTitleInput.blur();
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
    const existing = new Set(state.project ? visibleArtifacts().map((item) => item.id) : []);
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
      if (!elementAllowed || !nextElement || !findWireElement(artifact.elements, nextElement)) nextElement = null;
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
      bumpEditEpoch();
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
    const visible = visibleArtifacts();
    if (visible.length === 0) {
      state.viewport = { zoom: 0.85, x: 60, y: 80 };
      applyViewport();
      schedulePrefsSave();
      return;
    }
    const rect = el.canvasView.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    visible.forEach((artifact) => {
      minX = Math.min(minX, artifact.x);
      minY = Math.min(minY, artifact.y - 26);
      maxX = Math.max(maxX, artifact.x + artifact.width);
      maxY = Math.max(maxY, artifact.y + artifact.height);
    });
    if (!isFinite(minX)) return;
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    // Reserve the floating inspector column so fitted artboards stay clickable.
    const inspectorInset = !el.inspector.hidden && state.view === 'canvas' ? 250 : 0;
    const availW = Math.max(160, rect.width - 70 - inspectorInset);
    const zoom = clamp(Math.min(availW / bw, (rect.height - 96) / bh), ZOOM_MIN, 1.0);
    state.viewport = { zoom, x: (availW - bw * zoom) / 2 - minX * zoom, y: (rect.height - bh * zoom) / 2 - minY * zoom };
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
    if (error) {
      return '<div class="onboard-card" data-onboard="error"><div class="ob-icon">!</div><h2>Could not open the project</h2><p>' + esc(error) + '</p>' +
        '<button type="button" id="ob-retry">Reload project</button>' +
        '<p class="ob-note">Flow canvas reads <code>project.json</code> from <code>.lantern/flow-canvas/</code> in the open repository.</p></div>';
    }
    return '<div class="onboard-card" data-onboard="repository"><div class="ob-icon">◇</div><h2>Repository workspace</h2><p>Flow canvas saves its project, HTML artifacts and revisions inside the open repository at <code>.lantern/flow-canvas/</code>. The Agent can write only inside that folder. Open a repository to continue.</p>' +
      '<button type="button" id="ob-retry">Reload project</button>' +
      '<p class="ob-note">Project <code>.lantern/flow-canvas/project.json</code> · artifacts <code>.lantern/flow-canvas/artifacts/</code> · revisions <code>.lantern/flow-canvas/revisions/</code></p></div>';
  }
  function renderOnboarding(info, error) {
    el.onboarding.innerHTML = onboardingCard(info, error);
    el.onboarding.hidden = false;
  }

  function frameNote(artifact) {
    const base = 'frame ' + artifact.x + ',' + artifact.y + ' ' + artifact.width + '×' + artifact.height;
    if (artifact.device === 'iphone') {
      return base + ' · Mobile · iPhone shell (safe area: top 47 px center clear of the 92×26 island, bottom 34 px clear, 46 px rounded corners, no fake status bar; touch targets ≥44 px, text ≥12 px)';
    }
    if (artifact.width <= 480) return base + ' · mobile-width frame (design for touch: targets ≥44 px, compact scale, no desktop density)';
    return base;
  }
  /* ---------- preview capture + automatic visual review ---------- */
  // Every changed HTML artifact (and component variant, and the artifacts when tokens.css changes)
  // is rendered by the host to previews/<id>.png. Once captured, the canvas asks the Agent for a
  // mandatory visual review with the screenshot paths and the layout report.
  function resetCaptureState() {
    if (state.captures && state.captures.timer) clearTimeout(state.captures.timer);
    if (state.captures && state.captures.reviewTimer) clearTimeout(state.captures.reviewTimer);
    state.captures = { baseline: new Map(), components: new Map(), tokensHash: null, queue: [], running: false, timer: null, pendingReview: new Map(), reviewTimer: null };
  }
  function captureSigForArtifact(artifact) {
    return String(Number(artifact.rev) || 0) + '|' + String(artifact.source || '');
  }
  function htmlArtifactsOf(project) {
    const artifacts = project && Array.isArray(project.artifacts) ? project.artifacts : [];
    return artifacts.filter((artifact) => artifact && artifact.type === 'html' && typeof artifact.source === 'string' && artifact.source);
  }
  function primeCapturesForProject(project) {
    if (!state.captures) return;
    const baseline = new Map();
    htmlArtifactsOf(project).forEach((artifact) => {
      baseline.set('artifact:' + artifact.id, state.missingSources.has(artifact.id) ? 'missing' : captureSigForArtifact(artifact));
    });
    state.captures.baseline = baseline;
  }
  function detectArtifactCaptures(project) {
    if (!state.captures) return;
    const baseline = state.captures.baseline;
    const seen = new Set();
    htmlArtifactsOf(project).forEach((artifact) => {
      const key = 'artifact:' + artifact.id;
      seen.add(key);
      if (state.missingSources.has(artifact.id)) { baseline.set(key, 'missing'); return; }
      const sig = captureSigForArtifact(artifact);
      const prev = baseline.get(key);
      if (prev === sig) return;
      baseline.set(key, sig);
      const reason = prev === undefined ? 'new artifact' : prev === 'missing' ? 'HTML file written' : 'artifact changed';
      queueArtifactCapture(artifact, reason);
    });
    for (const key of Array.from(baseline.keys())) {
      if (key.indexOf('artifact:') === 0 && !seen.has(key)) baseline.delete(key);
    }
  }
  function queueArtifactCapture(artifact, reason) {
    if (!artifact || artifact.type !== 'html' || !artifact.source) return;
    queueCapture({
      key: 'artifact:' + artifact.id,
      kind: 'artifact',
      id: artifact.id,
      title: artifact.title || artifact.id,
      source: artifact.source,
      width: artifact.width,
      height: artifact.height,
      device: artifact.device === 'iphone' ? 'iphone' : null,
      output: PREVIEWS_DIR + artifact.id + '.png',
      reason: reason || 'artifact changed',
    });
  }
  function queueComponentVariantCapture(component, variant, reason) {
    if (!component || !variant || variant.missing) return;
    const source = String(variant.file || '');
    if (!source || !/\.html$/i.test(source)) return;
    queueCapture({
      key: 'component:' + component.id + ':' + variant.id,
      kind: 'component',
      id: (component.id + '-' + variant.id).slice(0, 64),
      title: (String(component.name || component.id) + ' · ' + String(variant.label || variant.id)).slice(0, 80),
      source,
      width: COMPONENT_CAPTURE_WIDTH,
      height: COMPONENT_CAPTURE_HEIGHT,
      device: null,
      output: PREVIEWS_DIR + 'components-' + component.id + '-' + variant.id + '.png',
      reason: reason || 'component variant changed',
    });
  }
  function recaptureAllArtifacts(reason) {
    if (!state.ready || !state.project) return;
    htmlArtifactsOf(state.project).forEach((artifact) => {
      if (state.missingSources.has(artifact.id)) return;
      queueArtifactCapture(artifact, reason);
    });
  }
  function queueCapture(spec) {
    if (!state.ready || !state.write || !state.captures) return;
    const queue = state.captures.queue;
    const index = queue.findIndex((entry) => entry.key === spec.key);
    if (index >= 0) queue.splice(index, 1);
    queue.push(spec);
    scheduleCaptureDrain(index >= 0 ? 120 : CAPTURE_DEBOUNCE_MS);
  }
  function scheduleCaptureDrain(delay) {
    if (!state.captures) return;
    if (state.captures.timer) clearTimeout(state.captures.timer);
    state.captures.timer = setTimeout(() => {
      if (state.captures) state.captures.timer = null;
      void drainCaptureQueue();
    }, delay);
  }
  async function drainCaptureQueue() {
    if (!state.captures || state.captures.running) return;
    state.captures.running = true;
    try {
      while (state.captures && state.captures.queue.length) {
        const spec = state.captures.queue.shift();
        let response = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          response = await request('workspace.captureHtml', { source: spec.source, width: spec.width, height: spec.height, output: spec.output });
          if (response && response.ok) break;
          await new Promise((resolve) => setTimeout(resolve, 700));
        }
        if (!response || !response.ok) {
          showToast('Preview capture failed for ' + (spec.title || spec.id) + ': ' + ((response && response.error) || 'unknown error'), true);
          continue;
        }
        const result = response.result || {};
        const image = typeof result.path === 'string' && result.path ? result.path : spec.output;
        state.captures.pendingReview.set(image, {
          id: spec.id,
          title: String(spec.title || spec.id).slice(0, 80),
          kind: spec.kind === 'component' ? 'component' : 'artifact',
          source: spec.source,
          image,
          width: spec.width,
          height: spec.height,
          device: spec.device === 'iphone' ? 'iphone' : null,
          reason: spec.reason || null,
          report: result.report && typeof result.report === 'object' && !Array.isArray(result.report) ? result.report : null,
        });
        scheduleReviewFlush();
      }
    } finally {
      if (state.captures) state.captures.running = false;
      if (state.captures && state.captures.queue.length) scheduleCaptureDrain(120);
    }
  }
  function scheduleReviewFlush() {
    if (!state.captures) return;
    if (state.captures.reviewTimer) clearTimeout(state.captures.reviewTimer);
    state.captures.reviewTimer = setTimeout(() => {
      if (state.captures) state.captures.reviewTimer = null;
      void flushVisualReview();
    }, 750);
  }
  async function flushVisualReview() {
    if (!state.captures || !state.captures.pendingReview.size) return;
    const items = Array.from(state.captures.pendingReview.values());
    state.captures.pendingReview.clear();
    let announced = false;
    for (let index = 0; index < items.length; index += REVIEW_BATCH_MAX) {
      const batch = items.slice(index, index + REVIEW_BATCH_MAX);
      const response = await request('agent.requestVisualReview', { items: batch });
      if (!response || !response.ok) {
        showToast('Visual review request failed: ' + ((response && response.error) || 'unknown error'), true);
      } else if (!announced) {
        announced = true;
        showToast(items.length === 1 ? 'Visual review requested from the Agent' : 'Visual review of ' + items.length + ' screens requested from the Agent');
      }
    }
  }
  function noteTokensCssForCapture(exists, text) {
    if (!state.captures) return;
    const value = String(text || '');
    const hash = exists ? hashKey(value) + ':' + value.length : 'none';
    const prev = state.captures.tokensHash;
    state.captures.tokensHash = hash;
    if (prev === null || prev === undefined || prev === hash) return;
    if (state.restoring) return;
    recaptureAllArtifacts('design tokens changed');
  }
  function componentFileSigMap(filesSig) {
    const map = new Map();
    String(filesSig || '').split('|').forEach((entry) => {
      if (!entry) return;
      const first = entry.indexOf(':');
      if (first <= 0) return;
      map.set(entry.slice(0, first), entry.slice(first + 1));
    });
    return map;
  }
  function componentVariantSigMap(items, filesSig) {
    const files = componentFileSigMap(filesSig);
    const map = new Map();
    (items || []).forEach((component) => {
      (component.variants || []).forEach((variant) => {
        if (variant.missing) return;
        const source = ROOT_DIR + String(variant.file || '');
        if (!files.has(source)) return;
        map.set(component.id + ':' + variant.id, { sig: files.get(source), component, variant });
      });
    });
    return map;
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
    state.lastSeenText = null;
    state.lastInvalidText = null;
    state.invalidProject = null;
    state.reloading = false;
    state.restoring = false;
    state.frameNonce = new Map();
    state.styleNonce = 0;
    state.tokensCssHash = null;
    snapshotFileCache = new Map();
    setPreviewModal(false);
    previewOpener = null;
    el.previewLayer.hidden = true;
    el.previewFrame.src = 'about:blank';
    state.missingSources = new Set();
    state.revisions = [];
    state.revisionsSeq = 0;
    state.revisionsError = null;
    state.revisionsLoading = false;
    state.revisionsLoaded = false;
    state.ds = { loaded: false, checking: false, missing: false, error: null, data: null, cssExists: false, cssEmpty: false, signature: null };
    state.comps = { loaded: false, checking: false, missing: false, error: null, items: [], raw: null, filesSig: '', signature: null, focused: {}, nonce: 0, truncated: false, warning: null };
    resetCaptureState();
    el.onboarding.hidden = true;
    el.loading.hidden = false;
    renderViewState();
    let infoResponse;
    try { infoResponse = await request('workspace.status', {}); } catch (error) {
      state.info = {};
      renderOnboarding(null, errText(error));
      renderViewState();
      return;
    }
    if (!infoResponse.ok) {
      state.info = {};
      renderOnboarding(null, infoResponse.error || 'Workspace access failed.');
      renderViewState();
      return;
    }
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
    state.invalidProject = null;
    state.lastSeenText = originalText;
    state.frameNonce = new Map();
    state.styleNonce = 0;
    state.tokensCssHash = null;
    snapshotFileCache = new Map();
    reloadAllFrames(project);
    const vp = prefs && prefs.viewport;
    let hasPrefs = false;
    if (vp && isFinite(Number(vp.x)) && isFinite(Number(vp.y)) && isFinite(Number(vp.zoom))) {
      state.viewport = {
        x: clamp(Number(vp.x), -VIEWPORT_COORD_LIMIT, VIEWPORT_COORD_LIMIT),
        y: clamp(Number(vp.y), -VIEWPORT_COORD_LIMIT, VIEWPORT_COORD_LIMIT),
        zoom: clamp(Number(vp.zoom), ZOOM_MIN, ZOOM_MAX),
      };
      hasPrefs = true;
    }
    if (!existed) {
      await refreshMissingSources();
      primeCapturesForProject(project);
      void pollStyleTokens(false);
      renderAll();
      if (!hasPrefs) fitView(); else applyViewport();
      const snapshot = clone(project);
      const ok = await enqueue(async () => {
        await writeProjectText(serializeProject(snapshot));
        await createRevision('Initial project', snapshot);
        setSaved('Revision saved');
        return true;
      });
      if (ok) setSaved('Loaded');
    } else if (legacy) {
      void pollStyleTokens(false);
      renderAll();
      if (!hasPrefs) fitView(); else applyViewport();
      const snapshot = clone(project);
      const ok = await enqueue(async () => {
        await writeProjectText(serializeProject(snapshot));
        await createRevision('Removed legacy artifacts', snapshot);
        setSaved('Revision saved');
        return true;
      });
      if (ok) showToast('Removed legacy artifacts');
    } else {
      await refreshMissingSources();
      primeCapturesForProject(project);
      void pollStyleTokens(false);
      renderAll();
      if (!hasPrefs) fitView(); else applyViewport();
      setSaved('Loaded');
    }
  }

  /* ---------- revisions ---------- */
  async function loadRevisions() {
    if (state.restoring) return false;
    const seq = (state.revisionsSeq || 0) + 1;
    state.revisionsSeq = seq;
    state.revisionsLoading = true;
    if (state.view === 'revisions') renderRevisions();
    const filesResponse = await request('workspace.files', { subpath: 'revisions' });
    if (state.revisionsSeq !== seq) return false;
    if (!filesResponse || !filesResponse.ok || !filesResponse.result || !Array.isArray(filesResponse.result.files)) {
      const error = String((filesResponse && filesResponse.error) || 'Could not list revisions.');
      state.revisionsLoading = false;
      if (/not found/i.test(error)) {
        state.revisions = [];
        state.revisionsError = null;
        state.revisionsLoaded = true;
      } else {
        // Keep the previous list on a listing failure and surface an inline error.
        state.revisionsError = error;
      }
      renderViewState();
      if (state.view === 'revisions') renderRevisions();
      return false;
    }
    const files = filesResponse.result.files
      .filter((file) => file && typeof file.path === 'string' && REVISION_PATH_RE.test(file.path))
      .sort((a, b) => b.path.localeCompare(a.path))
      .slice(0, 16);
    const revisions = [];
    for (const file of files) {
      const read = await request('workspace.readText', { path: file.path });
      if (state.revisionsSeq !== seq) return false;
      if (!read.ok) continue;
      try {
        const snapshot = JSON.parse(read.result.text);
        revisions.push({
          path: file.path,
          label: typeof snapshot.label === 'string' && snapshot.label ? snapshot.label : 'Revision',
          at: typeof snapshot.at === 'number' ? snapshot.at : 0,
          artifacts: snapshot.project && Array.isArray(snapshot.project.artifacts) ? snapshot.project.artifacts.length : 0,
          partial: Boolean(snapshot.partial),
        });
      } catch (error) { /* ignore invalid snapshots */ }
    }
    if (state.revisionsSeq !== seq) return false;
    state.revisions = revisions;
    state.revisionsError = null;
    state.revisionsLoading = false;
    state.revisionsLoaded = true;
    renderViewState();
    if (state.view === 'revisions') renderRevisions();
    return true;
  }
  function renderRevisions() {
    if (state.revisionsLoading && !state.revisions.length && !state.revisionsError) {
      el.revList.innerHTML = '<div class="rev-empty">Loading revisions…</div>';
      return;
    }
    const errorHtml = state.revisionsError ? '<div class="rev-error" role="alert">Could not load revisions: ' + esc(state.revisionsError) + '</div>' : '';
    if (!state.revisions.length) {
      el.revList.innerHTML = state.revisionsError ? errorHtml : '<div class="rev-empty">No revisions yet. Edits in the canvas are recorded here automatically.</div>';
      return;
    }
    el.revList.innerHTML = errorHtml + state.revisions.map((rev) => {
      const when = rev.at ? new Date(rev.at).toLocaleString() : '';
      const disabled = state.restoring ? ' disabled' : '';
      return '<div class="rev-row" data-rev-path="' + esc(rev.path) + '"><div class="rev-info"><b>' + esc(rev.label) + (rev.partial ? ' (partial)' : '') + '</b><span>' + esc(when) + ' · ' + rev.artifacts + (rev.artifacts === 1 ? ' artifact' : ' artifacts') + ' · ' + esc(rev.path.replace(REVISIONS_DIR, '')) + '</span></div><button type="button" data-restore="' + esc(rev.path) + '"' + disabled + '>' + (state.restoring ? 'Restoring…' : 'Restore') + '</button></div>';
    }).join('');
  }
  async function restoreRevision(path) {
    if (state.restoring) return;
    if (!state.ready || !state.project) return;
    if (pendingSaves > 0) await saveQueue.catch(() => undefined);
    if (state.restoring) return;
    state.restoring = true;
    renderRevisions();
    try {
      const base = path.slice(REVISIONS_DIR.length, -'.json'.length);
      if (!isSafeRevisionBase(base)) {
        showToast('This revision has an invalid file list and cannot be restored.', true);
        return;
      }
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
        if (!isSafeSnapshotRelPath(relPath) || !isSafeRevisionCopyPath(copyPath, relPath)) {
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
      const replaced = [];
      for (const [relPath, text] of pendingFiles) {
        const write = await request('workspace.writeText', { path: ROOT_DIR + relPath, text });
        if (!write.ok) {
          const already = replaced.length ? ' Already replaced: ' + replaced.join(', ') + '.' : '';
          showToast('Could not restore ' + relPath + ': ' + (write.error || 'write failed') + '.' + already, true);
          return;
        }
        replaced.push(relPath);
      }
      const label = 'Restored ' + (snapshot.label || 'revision');
      const restored = clone(project);
      // Write the restored project through the save queue; only after the write
      // and its revision succeed do we switch to the canvas.
      const ok = await enqueue(async () => {
        await writeProjectText(serializeProject(restored));
        await createRevision(label, restored);
        setSaved('Revision saved');
        return true;
      });
      if (!ok) return;
      snapshotFileCache = new Map();
      state.project = project;
      state.selectedArtifacts = [];
      state.selectedElementId = null;
      state.deleteConfirm = false;
      state.tool = 'select';
      state.linkFrom = null;
      state.previewArtifactId = null;
      state.lastInvalidText = null;
      state.invalidProject = null;
      bumpEditEpoch();
      state.frameNonce = new Map();
      if (state.captures) state.captures.tokensHash = null;
      primeCapturesForProject(project);
      reloadAllFrames(project);
      state.styleNonce += 1;
      state.tokensCssHash = null;
      state.view = 'canvas';
      syncSurfaceSkill();
      await refreshMissingSources();
      void pollStyleTokens(false);
      await Promise.all([loadDesignSystem({ record: false }), loadComponents({ record: false, force: true })]);
      renderAll();
      fitView();
      showToast('Restored revision · saved as a new revision');
    } finally {
      state.restoring = false;
      if (state.view === 'revisions') renderRevisions();
    }
  }

  /* ---------- studio: Design system + Components views ---------- */
  function skillForView(view) {
    if (view === 'system') return 'design-system';
    if (view === 'components') return 'components';
    return 'flow-canvas';
  }
  function syncSurfaceSkill(force) {
    const name = skillForView(state.view);
    if (!force && state.surfaceSkill === name) return;
    state.surfaceSkill = name;
    // The host injects this surface skill at session start, on view change and after /compact.
    request('agent.useSkill', { name }).catch(() => undefined);
  }
  // The native surface sidebar lists the studio views; the host renders this panel and
  // sends surface events (panel.select) back when the user picks one.
  function surfacePanelModel() {
    const ready = Boolean(state.ready && state.project);
    const artifacts = state.project ? state.project.artifacts.length : 0;
    const tokens = state.ds.loaded && !state.ds.missing && !state.ds.error ? designSystemTokenCount(state.ds.data) : null;
    const components = state.comps.loaded && !state.comps.missing && !state.comps.error ? state.comps.items.length : null;
    const items = [
      { id: 'canvas', label: 'Canvas', count: artifacts, active: state.view === 'canvas', disabled: !ready },
      { id: 'system', label: 'Design system', active: state.view === 'system', disabled: !ready },
      { id: 'components', label: 'Components', active: state.view === 'components', disabled: !ready },
      { id: 'revisions', label: 'Revisions', active: state.view === 'revisions', disabled: !ready },
    ];
    if (tokens !== null) items[1].count = tokens;
    if (components !== null) items[2].count = components;
    if (state.revisionsLoaded) items[3].count = state.revisions.length;
    return { sections: [{ heading: 'Surface', items }] };
  }
  function syncSurfacePanel(force) {
    const model = surfacePanelModel();
    const sig = JSON.stringify(model);
    if (!force && state.surfacePanelSig === sig) return;
    state.surfacePanelSig = sig;
    request('surface.setPanel', model).catch(() => undefined);
  }
  function reloadActiveView() {
    if (!state.ready) return;
    if (state.view === 'canvas') { void reloadFromDisk(true); return; }
    if (state.view === 'system') { void loadDesignSystem({ reason: 'reload' }); return; }
    if (state.view === 'components') { void loadComponents({ reason: 'reload', force: true }); return; }
    if (state.view === 'revisions') void loadRevisions();
  }
  function pollActiveView() {
    if (!state.ready || state.fullPreviewId || state.restoring || state.reloading || document.hidden) return;
    if (state.view === 'canvas') { void pollStyleTokens(false); void reloadFromDisk(false); return; }
    if (state.view === 'system') { void loadDesignSystem({ reason: 'poll' }); return; }
    if (state.view === 'components') { void loadComponents({ reason: 'poll' }); }
  }
  // Watches design-system/tokens.css while the canvas is active so token edits
  // propagate to mounted HTML frames even when project.json does not change.
  // With force=true it always bumps the style nonce and re-baselines (manual reload).
  async function pollStyleTokens(force) {
    if (state.styleChecking) return;
    state.styleChecking = true;
    try {
      const css = await request('workspace.readText', { path: DESIGN_SYSTEM_CSS_PATH });
      const exists = Boolean(css && css.ok);
      const text = exists && css.result && typeof css.result.text === 'string' ? css.result.text : '';
      const hash = exists ? hashKey(text) + ':' + text.length : 'none';
      noteTokensCssForCapture(exists, text);
      const prev = state.tokensCssHash;
      state.tokensCssHash = hash;
      if (prev === null && !force) return;
      if (hash === prev && !force) return;
      state.styleNonce += 1;
      if (state.ready && state.project && state.view === 'canvas') { renderFrames(); syncSelectionDom(); renderWires(); }
    } finally {
      state.styleChecking = false;
    }
  }
  function attachAgentContext(label, key, text, okMessage) {
    const clipped = text.length > AGENT_TEXT_LIMIT ? text.slice(0, AGENT_TEXT_LIMIT - 1) + '…' : text;
    request('agent.attachContext', { key, label: clipLabel(label), text: clipped }).then((response) => {
      if (response && response.ok) showToast(okMessage || 'Context sent to the Agent composer');
      else showToast('Agent context failed: ' + ((response && response.error) || 'unknown'), true);
    }).catch((error) => showToast('Agent context failed: ' + errText(error), true));
  }
  async function ensureDesignSystemLoaded() {
    if (state.ds.loaded) return;
    for (let attempt = 0; attempt < 20 && state.ds.checking; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (state.ds.loaded) return;
    try { await loadDesignSystem({ record: false }); } catch (error) { /* context falls back to a direct file check */ }
  }
  function withDesignSystem(build) {
    ensureDesignSystemLoaded().then(build).catch(() => build());
  }
  function recordStudioRevision(label) {
    if (!state.project) return Promise.resolve(false);
    const snapshot = clone(state.project);
    return enqueue(async () => {
      const created = await createRevision(label, snapshot);
      setSaved(created && created.partial ? 'Revision saved (partial)' : 'Revision saved');
      if (state.view === 'revisions') void loadRevisions();
      return true;
    });
  }

  // ---- Design system ----
  function normalizeDesignSystem(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('design-system/tokens.json must be a JSON object.');
    // Numbers are valid token values too (for example spacing 16 or size 24); coerce finite numbers to strings.
    const text = (value, max) => {
      if (typeof value === 'number' && isFinite(value)) return String(value).slice(0, max);
      return typeof value === 'string' ? value.trim().slice(0, max) : '';
    };
    const arr = (value) => (Array.isArray(value) ? value : []);
    const collect = (list, fn) => {
      const items = [];
      let skipped = 0;
      for (const item of list) {
        const out = fn(item);
        if (out) items.push(out);
        else skipped += 1;
      }
      return { items, skipped };
    };
    const name = text(raw.name, 60) || 'Design system';
    const description = text(raw.description, 280);
    const colors = collect(arr(raw.colors), (item) => {
      if (!item || typeof item !== 'object') return null;
      const itemName = text(item.name, 48);
      const value = text(item.value, 80);
      if (!itemName || !value) return null;
      return { name: itemName, role: text(item.role, 72), value };
    });
    const typography = raw.typography && typeof raw.typography === 'object' && !Array.isArray(raw.typography) ? raw.typography : {};
    const families = collect(arr(typography.families), (item) => {
      if (!item || typeof item !== 'object') return null;
      const itemName = text(item.name, 40);
      const stack = text(item.stack, 180);
      return itemName && stack ? { name: itemName, stack } : null;
    });
    const scale = collect(arr(typography.scale), (item) => {
      if (!item || typeof item !== 'object') return null;
      const itemName = text(item.name, 40);
      const size = text(item.size, 60);
      if (!itemName || !size) return null;
      return {
        name: itemName,
        size,
        weight: typeof item.weight === 'number' ? String(item.weight) : text(item.weight, 20),
        lineHeight: typeof item.lineHeight === 'number' ? String(item.lineHeight) : text(item.lineHeight, 20),
        tracking: typeof item.tracking === 'number' ? String(item.tracking) : text(item.tracking, 20),
        family: text(item.family, 40),
      };
    });
    const pairs = (value) => collect(arr(value), (item) => {
      if (!item || typeof item !== 'object') return null;
      const itemName = text(item.name, 48);
      const itemValue = text(item.value, 160);
      return itemName && itemValue ? { name: itemName, value: itemValue } : null;
    });
    const spacing = pairs(raw.spacing);
    const radii = pairs(raw.radii);
    const shadows = pairs(raw.shadows);
    const motion = pairs(raw.motion);
    const skippedEntries = colors.skipped + families.skipped + scale.skipped + spacing.skipped + radii.skipped + shadows.skipped + motion.skipped;
    return {
      name,
      description,
      colors: colors.items,
      families: families.items,
      scale: scale.items,
      spacing: spacing.items,
      radii: radii.items,
      shadows: shadows.items,
      motion: motion.items,
      skippedEntries,
    };
  }
  function designSystemTokenCount(data) {
    if (!data) return 0;
    return data.colors.length + data.families.length + data.scale.length + data.spacing.length + data.radii.length + data.shadows.length + data.motion.length;
  }
  async function readDesignSystemFiles() {
    const tokens = await request('workspace.readText', { path: DESIGN_SYSTEM_TOKENS_PATH });
    if (!tokens || !tokens.ok) {
      const error = String((tokens && tokens.error) || 'Could not read design-system/tokens.json.');
      if (/not found/i.test(error)) return { missing: true };
      return { error };
    }
    const tokensText = tokens.result && typeof tokens.result.text === 'string' ? tokens.result.text : '';
    const css = await request('workspace.readText', { path: DESIGN_SYSTEM_CSS_PATH });
    const cssText = css && css.ok && css.result && typeof css.result.text === 'string' ? css.result.text : '';
    const cssExists = Boolean(css && css.ok);
    const cssEmpty = cssExists && !cssText.trim();
    let parsed;
    try {
      parsed = JSON.parse(tokensText);
    } catch (error) {
      return { error: 'design-system/tokens.json is not valid JSON: ' + errText(error), raw: tokensText, cssRaw: cssText, cssExists, cssEmpty };
    }
    try {
      return { missing: false, data: normalizeDesignSystem(parsed), raw: tokensText, cssRaw: cssText, cssExists, cssEmpty };
    } catch (error) {
      return { error: errText(error), raw: tokensText, cssRaw: cssText, cssExists, cssEmpty };
    }
  }
  async function loadDesignSystem(options) {
    const opts = options || {};
    if (state.ds.checking) return false;
    state.ds.checking = true;
    if (state.view === 'system' && !state.ds.loaded) renderDesignSystem();
    try {
      const result = await readDesignSystemFiles();
      noteTokensCssForCapture(Boolean(result.cssExists), result.cssRaw || '');
      const signature = result.missing ? 'missing' : [result.raw || '', result.cssRaw || '', result.error || '', result.cssExists ? 'css' : ''].join('\u0000');
      const firstLoad = !state.ds.loaded;
      const changed = !firstLoad && signature !== state.ds.signature;
      const prevValid = !firstLoad && !state.ds.missing && !state.ds.error;
      state.ds = {
        loaded: true,
        checking: false,
        missing: Boolean(result.missing),
        error: result.error || null,
        data: result.data || null,
        cssExists: Boolean(result.cssExists),
        cssEmpty: Boolean(result.cssEmpty),
        signature,
      };
      const valid = !result.missing && !result.error;
      // Re-render only when data changed, forced, or on first load; error states never record revisions.
      if (state.view === 'system') {
        renderViewState();
        if (changed || opts.force || firstLoad) renderDesignSystem();
      }
      if (changed && prevValid && opts.record !== false && valid) void recordStudioRevision('Updated design system');
      return changed;
    } finally {
      if (state.ds) state.ds.checking = false;
    }
  }
  function dsHeadHtml(data, lede) {
    const name = data ? data.name : 'Design system';
    const copy = lede || (data && data.description ? data.description : 'Tokens the Agent uses for artifacts and components. Edit them by asking the Agent, or send the current system as context.');
    return '<div class="studio-head"><div class="studio-head-copy"><div class="studio-eyebrow">Design system</div><h2 class="studio-title">' + esc(name) + '</h2><p class="studio-lede">' + esc(copy) + '</p></div>' +
      '<div class="studio-actions"><button type="button" class="studio-btn" data-action="ds-send">Send to Agent</button></div></div>';
  }
  // Empty, ignored-entry and error states each get their own copy.
  function dsEmptyHintHtml(hasError, skipped) {
    const count = skipped || 0;
    let title;
    let copy;
    if (count > 0) {
      title = count + (count === 1 ? ' entry was ignored' : ' entries were ignored');
      copy = 'Each token needs a name and a value (or stack/size for typography). Fix <code>design-system/tokens.json</code>' + (hasError ? ' and check the error above' : '') + ', then Reload.';
    } else if (hasError) {
      title = 'No valid tokens to show';
      copy = 'Fix <code>design-system/tokens.json</code> and keep <code>design-system/tokens.css</code> in sync, then Reload or ask the Agent to repair the file.';
    } else {
      title = 'No tokens defined yet';
      copy = 'Ask the Agent: it first asks whether you want a short interview, then fills <code>design-system/tokens.json</code> and mirrors the values in <code>design-system/tokens.css</code>.';
    }
    return '<div class="studio-empty"><div class="empty-icon">◈</div><b>' + title + '</b><p>' + copy + '</p>' +
      '<button type="button" class="studio-btn primary" data-action="ds-ask">Ask Agent to set up the design system →</button></div>';
  }
  function dsSectionHtml(title, count, body) {
    return '<section class="ds-section"><div class="ds-section-head"><span class="ds-section-title">' + esc(title) + '</span><span class="ds-section-count">' + count + '</span></div>' + body + '</section>';
  }
  function styleAttr(declarations) {
    const parts = declarations.filter(Boolean);
    return parts.length ? ' style="' + esc(parts.join(';')) + '"' : '';
  }
  function dsColorHtml(color) {
    const background = cssValue(color.value);
    return '<div class="ds-color"><span class="ds-color-swatch"' + styleAttr([background ? 'background:' + background : '']) + '></span><div class="ds-color-info"><b>' + esc(color.name) + '</b>' + (color.role ? '<span>' + esc(color.role) + '</span>' : '') + '<code>' + esc(color.value) + '</code></div></div>';
  }
  function dsFamilyHtml(family) {
    const stack = cssValue(family.stack);
    return '<div class="ds-family"><div class="ds-family-sample"' + styleAttr([stack ? 'font-family:' + stack : '']) + '>Aa Bb Cc 123</div><b>' + esc(family.name) + '</b><code>' + esc(family.stack) + '</code></div>';
  }
  function dsTypeHtml(item, families) {
    const family = item.family ? families.find((entry) => entry.name === item.family) : null;
    const size = cssValue(item.size);
    const lineHeight = cssValue(item.lineHeight || '1.15');
    const weight = cssValue(item.weight);
    const tracking = cssValue(item.tracking);
    const stack = family ? cssValue(family.stack) : '';
    const style = styleAttr([
      size ? 'font-size:' + size : '',
      lineHeight ? 'line-height:' + lineHeight : '',
      weight ? 'font-weight:' + weight : '',
      tracking ? 'letter-spacing:' + tracking : '',
      stack ? 'font-family:' + stack : '',
    ]);
    const meta = [item.size, item.weight ? 'w' + item.weight : '', item.family ? 'family ' + item.family : ''].filter(Boolean).join(' · ');
    return '<div class="ds-type-row"><div class="ds-type-sample"' + style + '>Design that moves</div><div class="ds-type-meta"><b>' + esc(item.name) + '</b><code>' + esc(meta) + '</code></div></div>';
  }
  function dsBarsHtml(pairs) {
    const px = pairs.map((item) => {
      const match = /^\s*([0-9.]+)\s*(px|rem|em)?\s*$/.exec(item.value);
      if (!match) return null;
      const amount = Number(match[1]);
      if (!isFinite(amount) || amount <= 0) return null;
      return match[2] === 'rem' || match[2] === 'em' ? amount * 16 : amount;
    });
    const max = Math.max(1, ...px.filter((value) => value !== null));
    return '<div class="ds-bars">' + pairs.map((item, index) => {
      const pct = px[index] === null ? 12 : Math.max(6, Math.min(100, Math.round((px[index] / max) * 100)));
      return '<div class="ds-bar-row"><span class="ds-bar-label">' + esc(item.name) + '</span><span class="ds-bar-track"><span class="ds-bar-fill" style="width:' + pct + '%"></span></span><code class="ds-bar-value">' + esc(item.value) + '</code></div>';
    }).join('') + '</div>';
  }
  function dsTilesHtml(pairs, kind) {
    return '<div class="ds-tiles">' + pairs.map((item) => {
      let demo = '';
      const safe = cssValue(item.value);
      if (kind === 'radius') demo = '<div class="ds-tile-demo"><span class="ds-radius"' + styleAttr([safe ? 'border-radius:' + safe : '']) + '></span></div>';
      else if (kind === 'shadow') demo = '<div class="ds-tile-demo"><span class="ds-shadow"' + styleAttr([safe ? 'box-shadow:' + safe : '']) + '></span></div>';
      else demo = '<div class="ds-tile-demo">' + esc(item.value) + '</div>';
      return '<div class="ds-tile demo-' + kind + '">' + demo + '<b>' + esc(item.name) + '</b><code>' + esc(item.value) + '</code></div>';
    }).join('') + '</div>';
  }
  function renderDesignSystem() {
    const host = el.systemView;
    if (!host) return;
    const ds = state.ds;
    if (!ds.loaded) {
      host.innerHTML = '<div class="studio-scroll"><div class="studio-loading"><span class="spinner small"></span>Reading design system…</div></div>';
      return;
    }
    if (ds.missing) {
      host.innerHTML = '<div class="studio-scroll"><div class="studio-head"><div class="studio-head-copy"><div class="studio-eyebrow">Design system</div><h2 class="studio-title">Design system</h2><p class="studio-lede">Create a shared vocabulary of colors, type, spacing, radii, shadows and motion for this project. Artifacts and components can link <code>tokens.css</code> so changes propagate.</p></div></div>' +
        '<div class="studio-empty"><div class="empty-icon">◈</div><b>No design system yet</b><p>The Agent first asks whether you want a short interview — a few clickable questions about product, color, type and motion — then writes <code>design-system/tokens.json</code> and <code>design-system/tokens.css</code>.</p>' +
        '<button type="button" class="studio-btn primary" data-action="ds-ask">Ask Agent to set up the design system →</button></div></div>';
      return;
    }
    if (ds.error) {
      host.innerHTML = '<div class="studio-scroll">' + dsHeadHtml(null) + '<div class="studio-error" role="alert"><span>!</span><div>' + esc(ds.error) + '</div></div>' + dsEmptyHintHtml(true, 0) + '</div>';
      return;
    }
    const data = ds.data;
    const tokenCount = designSystemTokenCount(data);
    const skipped = Number(data.skippedEntries) || 0;
    const parts = [dsHeadHtml(data)];
    const cssChip = ds.cssExists
      ? (ds.cssEmpty ? '<code>design-system/tokens.css</code> exists (empty)' : '<code>design-system/tokens.css</code>')
      : 'tokens.css not created yet';
    parts.push('<div class="studio-meta">' +
      '<span class="studio-chip"><code>design-system/tokens.json</code></span>' +
      '<span class="studio-chip">' + cssChip + '</span>' +
      '<span class="studio-chip">' + tokenCount + (tokenCount === 1 ? ' token' : ' tokens') + '</span>' +
      (skipped ? '<span class="studio-chip warn">' + skipped + (skipped === 1 ? ' entry ignored' : ' entries ignored') + '</span>' : '') + '</div>');
    if (!tokenCount) {
      parts.push(dsEmptyHintHtml(false, skipped));
    } else {
      if (data.colors.length) parts.push(dsSectionHtml('Colors', data.colors.length, '<div class="ds-colors">' + data.colors.map(dsColorHtml).join('') + '</div>'));
      if (data.families.length) parts.push(dsSectionHtml('Type families', data.families.length, '<div class="ds-families">' + data.families.map(dsFamilyHtml).join('') + '</div>'));
      if (data.scale.length) parts.push(dsSectionHtml('Type scale', data.scale.length, '<div class="ds-scale">' + data.scale.map((item) => dsTypeHtml(item, data.families)).join('') + '</div>'));
      if (data.spacing.length) parts.push(dsSectionHtml('Spacing', data.spacing.length, dsBarsHtml(data.spacing)));
      if (data.radii.length) parts.push(dsSectionHtml('Radii', data.radii.length, dsTilesHtml(data.radii, 'radius')));
      if (data.shadows.length) parts.push(dsSectionHtml('Shadows', data.shadows.length, dsTilesHtml(data.shadows, 'shadow')));
      if (data.motion.length) parts.push(dsSectionHtml('Motion', data.motion.length, dsTilesHtml(data.motion, 'motion')));
    }
    host.innerHTML = '<div class="studio-scroll">' + parts.join('') + '</div>';
  }
  function designSystemContextText(mode) {
    const ds = state.ds;
    const data = ds.loaded && !ds.missing && !ds.error ? ds.data : null;
    const tokenCount = designSystemTokenCount(data);
    const lines = [];
    // The request goes first so truncation can never drop it.
    if (mode === 'create') lines.push('Request: no design system exists yet (missing or no tokens). Do not write design-system/tokens.json or design-system/tokens.css yet. First ask the user, in the user language, whether they want a short guided interview to create the design system together: offer clickable options plus a free-text Other (for example Yes, interview me / No, propose a direction / I already have a brief) and wait for the answer. If they accept, run the structured 3-round interview from the design-system skill (product and tone; color and type; shape, depth and motion), one form per round with 3–4 questions, every question offering 3–5 clickable choices plus Other, waiting between rounds. Then summarize the direction and ask for confirmation with clickable Yes, create / Change something / Cancel plus Other. Only after confirmation write design-system/tokens.json first, then design-system/tokens.css with matching :root variables. If they decline, propose one direction from their brief and write it. Never write files before the user answers.');
    else lines.push('Request: refine or extend the current design system from the user next message. Keep token names stable unless asked to change them; update both tokens.json and tokens.css together.');
    lines.push('Flow canvas project: ' + (state.project ? state.project.title : 'Untitled flow'));
    lines.push('Design system folder: design-system/ (inside this repository at .lantern/flow-canvas/)');
    lines.push('Files: design-system/tokens.json (machine-readable tokens) and design-system/tokens.css (:root custom properties). Read those files for exact values.');
    const cssState = ds.cssExists ? (ds.cssEmpty ? 'design-system/tokens.css exists (empty)' : 'design-system/tokens.css exists') : 'design-system/tokens.css not created yet';
    if (data && tokenCount > 0) {
      lines.push('Current system: ' + data.name + ' · ' + tokenCount + (tokenCount === 1 ? ' token' : ' tokens'));
      lines.push('Token counts: colors ' + data.colors.length + ', type families ' + data.families.length + ', type scale ' + data.scale.length + ', spacing ' + data.spacing.length + ', radii ' + data.radii.length + ', shadows ' + data.shadows.length + ', motion ' + data.motion.length + '.');
      const roleCount = data.colors.filter((item) => item.role).length;
      lines.push('Roles: ' + roleCount + ' of ' + data.colors.length + ' colors declare a role' + (roleCount ? ' (' + data.colors.filter((item) => item.role).slice(0, 16).map((item) => item.name + ' — ' + item.role).join('; ') + (roleCount > 16 ? '; …' : '') + ')' : '') + '.');
      if (data.skippedEntries) lines.push('Ignored entries: ' + data.skippedEntries + ' (each needs a name and a value).');
    } else {
      lines.push('Current system: none yet (tokens.json has no tokens).');
    }
    lines.push('CSS: ' + cssState + '.');
    lines.push('Naming: short kebab-case or plain names; tokens.css mirrors them as --color-<name>, --font-<name>, --text-<name>, --space-<name>, --radius-<name>, --shadow-<name>, --motion-<name>.');
    return lines.join('\n');
  }

  // ---- Components ----
  // Variant files must live at components/<component-id>/<variant>.html (skill rule).
  function normalizeComponentFile(value, componentId) {
    if (typeof value !== 'string') return null;
    const file = value.trim();
    if (!file || file.length > 220 || file.startsWith('/') || file.indexOf('\\') !== -1 || file.indexOf('..') !== -1) return null;
    const match = /^components\/([a-z0-9][a-z0-9-]{0,47})\/([A-Za-z0-9._-]+\.html)$/.exec(file);
    if (!match) return null;
    if (componentId && match[1] !== componentId) return null;
    return file;
  }
  function normalizeComponentsIndex(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('components/index.json must be a JSON object.');
    const list = Array.isArray(raw.components) ? raw.components : [];
    const ids = new Set();
    const items = [];
    list.forEach((entry) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
      const id = typeof entry.id === 'string' ? entry.id.trim() : '';
      if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id) || ids.has(id)) return;
      const seen = new Set();
      const variants = [];
      for (const variant of Array.isArray(entry.variants) ? entry.variants : []) {
        if (!variant || typeof variant !== 'object' || Array.isArray(variant)) continue;
        const variantId = typeof variant.id === 'string' ? variant.id.trim() : '';
        if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(variantId) || seen.has(variantId)) continue;
        const file = normalizeComponentFile(variant.file, id);
        if (!file) continue;
        seen.add(variantId);
        variants.push({
          id: variantId,
          label: (typeof variant.label === 'string' && variant.label.trim() ? variant.label.trim() : variantId).slice(0, 60),
          file,
          missing: false,
        });
      }
      if (!variants.length) return;
      ids.add(id);
      const chosenValid = variants.some((variant) => variant.id === entry.chosen);
      const chosen = chosenValid ? entry.chosen : variants[0].id;
      items.push({
        id,
        name: (typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : id).slice(0, 80),
        description: typeof entry.description === 'string' ? entry.description.trim().slice(0, 240) : '',
        chosen,
        chosenFallback: !chosenValid,
        variants,
      });
    });
    return items;
  }
  async function readComponentsData() {
    const read = await request('workspace.readText', { path: COMPONENTS_INDEX_PATH });
    if (!read || !read.ok) {
      const error = String((read && read.error) || 'Could not read components/index.json.');
      if (/not found/i.test(error)) return { missing: true };
      return { error };
    }
    const raw = read.result && typeof read.result.text === 'string' ? read.result.text : '';
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      return { error: 'components/index.json is not valid JSON: ' + errText(error), raw };
    }
    let items;
    try {
      items = normalizeComponentsIndex(parsed);
    } catch (error) {
      return { error: errText(error), raw };
    }
    const listed = await request('workspace.files', { subpath: 'components' });
    if (!listed || !listed.ok || !listed.result || !Array.isArray(listed.result.files)) {
      return { error: 'Could not list component files: ' + ((listed && listed.error) || 'unknown error'), raw };
    }
    const truncated = Boolean(listed.result.truncated);
    const present = new Set();
    const sigParts = [];
    for (const entry of listed.result.files) {
      if (!entry || typeof entry.path !== 'string') continue;
      present.add(entry.path);
      // index.json text is already part of the signature; including its own size/mtime would invalidate it on our own writes.
      if (entry.path === COMPONENTS_INDEX_PATH) continue;
      const mtime = entry.mtime !== undefined && entry.mtime !== null && isFinite(Number(entry.mtime)) ? ':' + Number(entry.mtime) : '';
      sigParts.push(entry.path + ':' + (Number(entry.size) || 0) + mtime);
    }
    const itemsWithFiles = items.map((component) => ({
      ...component,
      variants: component.variants.map((variant) => ({ ...variant, missing: !truncated && !present.has(ROOT_DIR + variant.file) })),
    }));
    return {
      missing: false,
      items: itemsWithFiles,
      raw,
      filesSig: sigParts.join('|'),
      truncated,
      warning: truncated ? 'The components listing was truncated; some variant files could not be checked.' : null,
      signature: raw + '\u0000' + sigParts.join('|'),
    };
  }
  async function loadComponents(options) {
    const opts = options || {};
    if (state.comps.checking) return false;
    state.comps.checking = true;
    if (state.view === 'components' && !state.comps.loaded) renderComponents();
    try {
      const result = await readComponentsData();
      const signature = result.missing ? 'missing' : result.error ? 'error:' + result.error + ':' + (result.raw || '') : result.signature;
      const firstLoad = !state.comps.loaded;
      const changed = !firstLoad && signature !== state.comps.signature;
      const prevValid = !firstLoad && !state.comps.missing && !state.comps.error;
      const next = {
        loaded: true,
        checking: false,
        missing: Boolean(result.missing),
        error: result.error || null,
        items: result.items || [],
        raw: result.raw || null,
        filesSig: result.filesSig || '',
        signature,
        focused: { ...(state.comps.focused || {}) },
        nonce: changed || firstLoad || opts.force ? (state.comps.nonce || 0) + 1 : (state.comps.nonce || 0),
        truncated: Boolean(result.truncated),
        warning: result.warning || null,
      };
      for (const key of Object.keys(next.focused)) {
        const component = next.items.find((item) => item.id === key);
        if (!component || !component.variants.some((variant) => variant.id === next.focused[key])) delete next.focused[key];
      }
      state.comps = next;
      const valid = !result.missing && !result.error;
      if (valid && state.captures) {
        const nextVariants = componentVariantSigMap(next.items, next.filesSig);
        if (!firstLoad && changed && prevValid && !state.restoring) {
          const prevMap = state.captures.components || new Map();
          nextVariants.forEach((entry, key) => {
            const before = prevMap.get(key);
            if (!before) queueComponentVariantCapture(entry.component, entry.variant, 'component variant added');
            else if (before.sig !== entry.sig) queueComponentVariantCapture(entry.component, entry.variant, 'component variant changed');
          });
        }
        state.captures.components = nextVariants;
      }
      // Poll rebuilds only when data changed, forced, or on first load, so iframes are not reloaded every tick.
      if (state.view === 'components') {
        renderViewState();
        if (changed || opts.force || firstLoad) renderComponents();
      }
      if (changed && prevValid && opts.record !== false && valid) void recordStudioRevision('Updated components');
      return changed;
    } finally {
      if (state.comps) state.comps.checking = false;
    }
  }
  function componentContextText(component, mode) {
    const ds = state.ds.loaded && !state.ds.missing && !state.ds.error ? state.ds.data : null;
    const tokenCount = designSystemTokenCount(ds);
    const lines = [];
    // The request goes first so truncation can never drop it.
    if (component) {
      if (mode === 'variants') lines.push('Request: propose 3–5 distinct new variants of this component. Add them as new variant files under components/' + component.id + '/ and append entries to this component variants in components/index.json. Keep every existing variant and keep chosen unchanged; each new variant is a complete HTML document.');
      else lines.push('Request: refine this component from the user next message. Keep chosen and existing variants unless asked; update components/index.json when adding or renaming variants.');
    } else if (tokenCount > 0) {
      lines.push('Request: create the first components for this project (for example button, input, card, navigation and badge) in components/index.json with initial variant sets and standalone HTML files under components/<component>/<variant>.html. Link the design system tokens when available.');
    } else {
      lines.push('Request: the components lab is empty and no usable design system tokens exist yet. Do not create components or invent values yet. First ask the user, in the user language, whether they want the short guided interview in the Design system view to create the design system together, offering clickable options plus a free-text Other; wait for the answer. Only create components if they decline and ask you to proceed, or once the design system exists.');
    }
    lines.push('Flow canvas project: ' + (state.project ? state.project.title : 'Untitled flow'));
    lines.push('Components folder: components/ (inside this repository at .lantern/flow-canvas/)');
    lines.push('Index: components/index.json; each variant is a standalone HTML file under components/<component>/<variant>.html.');
    if (tokenCount > 0) {
      lines.push('Design system available: ' + tokenCount + (tokenCount === 1 ? ' token' : ' tokens') + ' in design-system/tokens.json and design-system/tokens.css (link ../../design-system/tokens.css from component HTML when useful).');
    } else if (state.ds.cssExists) {
      lines.push('Design system: design-system/tokens.css exists' + (state.ds.cssEmpty ? ' (empty)' : '') + ' but tokens.json has no tokens yet' + (component ? '; do not invent values beyond the existing variants — ask the user first.' : '.'));
    } else {
      lines.push('Design system: no design-system files exist yet.');
    }
    if (component) {
      const chosen = component.variants.find((variant) => variant.id === component.chosen) || component.variants[0];
      lines.push('Component: ' + component.id + ' · ' + component.name + (component.description ? ' — ' + component.description : ''));
      lines.push('Chosen variant: ' + component.chosen + ' (' + chosen.label + ')' + (component.chosenFallback ? ' — fallback: chosen was missing in index.json, save the real choice with Use this variant' : ''));
      lines.push('Variant count: ' + component.variants.length);
      lines.push('Variants: ' + component.variants.map((variant) => variant.id + ' (' + variant.file.replace('components/' + component.id + '/', '') + (variant.id === component.chosen ? ', chosen' : '') + (variant.missing ? ', missing file' : '') + ')').join('; '));
    }
    return lines.join('\n');
  }
  function componentFocusedVariant(component) {
    const focusedChoice = state.comps.focused[component.id];
    const focusedId = focusedChoice && component.variants.some((variant) => variant.id === focusedChoice) ? focusedChoice : component.chosen;
    return component.variants.find((variant) => variant.id === focusedId) || component.variants[0];
  }
  function componentChosenVariant(component) {
    return component.variants.find((variant) => variant.id === component.chosen) || component.variants[0];
  }
  function componentPreviewKey(component, focused) {
    return [component.id, focused.id, state.comps.nonce, focused.missing ? 'missing' : 'file', ROOT_DIR + focused.file].join('|');
  }
  function componentPreviewHtml(component, focused) {
    const base = state.assetBaseUrl ? state.assetBaseUrl + ROOT_DIR + focused.file : '';
    if (focused.missing || !base) {
      return '<div class="comp-missing">Missing variant file<code>' + esc(ROOT_DIR + focused.file) + '</code><span>Ask the Agent to write it, or Reload.</span></div>';
    }
    return '<iframe sandbox="allow-scripts" referrerpolicy="no-referrer" loading="lazy" title="' + esc(component.name + ' · ' + focused.label) + '" src="' + esc(base + '?r=' + state.comps.nonce + '&v=' + focused.id) + '"></iframe>';
  }
  function componentVariantsHtml(component, focused) {
    return component.variants.map((variant) => {
      const on = variant.id === focused.id;
      return '<button type="button" class="comp-variant' + (on ? ' on' : '') + (variant.missing ? ' missing' : '') + '" data-action="comp-focus" data-component="' + esc(component.id) + '" data-variant="' + esc(variant.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        (variant.id === component.chosen ? '<span class="tick" aria-hidden="true">✓</span>' : '') + esc(variant.label) + '</button>';
    }).join('');
  }
  function componentWarningHtml(component, focused) {
    if (!component.chosenFallback) return '';
    return '<div class="comp-warn" role="alert">chosen variant in index.json is missing; falling back to ' + esc(focused.label) + '. Use this variant to save it as chosen.</div>';
  }
  function componentCardHtml(component) {
    const focused = componentFocusedVariant(component);
    const chosen = componentChosenVariant(component);
    // A fallback chosen variant stays selectable so the user can persist the correction.
    const useDisabled = focused.id === component.chosen && !component.chosenFallback ? ' disabled' : '';
    return '<article class="comp-card" data-component-id="' + esc(component.id) + '">' +
      '<div class="comp-head"><div class="comp-head-copy"><b>' + esc(component.name) + '</b>' + (component.description ? '<p>' + esc(component.description) + '</p>' : '') + '</div><span class="comp-chosen" title="Canonical variant">Chosen · ' + esc(chosen.label) + '</span></div>' +
      componentWarningHtml(component, focused) +
      '<div class="comp-preview" data-preview-key="' + esc(componentPreviewKey(component, focused)) + '">' + componentPreviewHtml(component, focused) + '<span class="comp-preview-tag">' + esc(focused.label) + '</span></div>' +
      '<div class="comp-variants" role="group" aria-label="Variants of ' + esc(component.name) + '">' + componentVariantsHtml(component, focused) + '</div>' +
      '<div class="comp-actions"><span class="comp-note">' + component.variants.length + (component.variants.length === 1 ? ' variant' : ' variants') + '</span>' +
      '<button type="button" class="studio-btn" data-action="comp-ask" data-component="' + esc(component.id) + '">Ask for variants</button>' +
      '<button type="button" class="studio-btn primary" data-action="comp-choose" data-component="' + esc(component.id) + '" data-variant="' + esc(focused.id) + '"' + useDisabled + '>Use this variant</button>' +
      '</div></article>';
  }
  // Light patch for one component card: updates classes, variant buttons, warning,
  // chosen chip and the "Use this variant" button without touching iframes whose
  // preview did not change.
  function patchComponentCard(componentId) {
    const host = el.componentsView;
    if (!host) return;
    const component = state.comps.items.find((item) => item.id === componentId);
    const card = component && host.querySelector('.comp-card[data-component-id="' + componentId + '"]');
    if (!component || !card) { renderComponents(); return; }
    const focused = componentFocusedVariant(component);
    const chosen = componentChosenVariant(component);
    const chosenChip = card.querySelector('.comp-chosen');
    if (chosenChip) chosenChip.textContent = 'Chosen · ' + chosen.label;
    const existingWarn = card.querySelector('.comp-warn');
    const warnHtml = componentWarningHtml(component, focused);
    if (warnHtml) {
      if (existingWarn) existingWarn.outerHTML = warnHtml;
      else {
        const head = card.querySelector('.comp-head');
        if (head) head.insertAdjacentHTML('afterend', warnHtml);
      }
    } else if (existingWarn) {
      existingWarn.remove();
    }
    const variantsEl = card.querySelector('.comp-variants');
    if (variantsEl) {
      const buttons = Array.prototype.slice.call(variantsEl.querySelectorAll('.comp-variant'));
      const sameSet = buttons.length === component.variants.length && component.variants.every((variant, index) => buttons[index].dataset.variant === variant.id);
      if (sameSet) {
        // Patch classes in place so keyboard focus on the clicked variant button survives.
        buttons.forEach((button, index) => {
          const variant = component.variants[index];
          const on = variant.id === focused.id;
          button.classList.toggle('on', on);
          button.classList.toggle('missing', Boolean(variant.missing));
          button.setAttribute('aria-pressed', on ? 'true' : 'false');
          const tick = button.querySelector('.tick');
          const shouldTick = variant.id === component.chosen;
          if (shouldTick && !tick) button.insertAdjacentHTML('afterbegin', '<span class="tick" aria-hidden="true">✓</span>');
          else if (!shouldTick && tick) tick.remove();
        });
      } else {
        variantsEl.innerHTML = componentVariantsHtml(component, focused);
      }
    }
    const previewEl = card.querySelector('.comp-preview');
    if (previewEl) {
      const key = componentPreviewKey(component, focused);
      if (previewEl.dataset.previewKey !== key) {
        previewEl.dataset.previewKey = key;
        previewEl.innerHTML = componentPreviewHtml(component, focused) + '<span class="comp-preview-tag">' + esc(focused.label) + '</span>';
      } else {
        const tag = previewEl.querySelector('.comp-preview-tag');
        if (tag) tag.textContent = focused.label;
      }
    }
    const chooseBtn = card.querySelector('[data-action="comp-choose"]');
    if (chooseBtn) {
      chooseBtn.dataset.variant = focused.id;
      chooseBtn.disabled = focused.id === component.chosen && !component.chosenFallback;
    }
  }
  function compsHeadHtml(actions) {
    return '<div class="studio-head"><div class="studio-head-copy"><div class="studio-eyebrow">Components</div><h2 class="studio-title">Component lab</h2><p class="studio-lede">Compare variants the Agent creates, then choose the canonical one. Canvas artifacts and future components reuse chosen variants and the design system tokens.</p></div><div class="studio-actions">' + actions + '</div></div>';
  }
  function compsEmptyHintHtml(hasError) {
    return '<div class="studio-empty"><div class="empty-icon">◇</div><b>' + (hasError ? 'No valid components yet' : 'No components yet') + '</b><p>The Agent can create <code>components/index.json</code> and standalone HTML variant files under <code>components/&lt;component&gt;/&lt;variant&gt;.html</code>. Choose the canonical variant here. With no design system yet, it first offers the short Design system interview.</p>' +
      '<button type="button" class="studio-btn primary" data-action="comps-ask">Ask Agent to create components →</button></div>';
  }
  function renderComponents() {
    const host = el.componentsView;
    if (!host) return;
    const comps = state.comps;
    if (!comps.loaded) {
      host.innerHTML = '<div class="studio-scroll"><div class="studio-loading"><span class="spinner small"></span>Reading components…</div></div>';
      return;
    }
    if (comps.missing) {
      host.innerHTML = '<div class="studio-scroll">' + compsHeadHtml('') + compsEmptyHintHtml(false) + '</div>';
      return;
    }
    if (comps.error) {
      host.innerHTML = '<div class="studio-scroll">' + compsHeadHtml('') + '<div class="studio-error" role="alert"><span>!</span><div>' + esc(comps.error) + '</div></div>' + compsEmptyHintHtml(true) + '</div>';
      return;
    }
    const items = comps.items;
    if (!items.length) {
      host.innerHTML = '<div class="studio-scroll">' + compsHeadHtml('') + compsEmptyHintHtml(false) + '</div>';
      return;
    }
    host.innerHTML = '<div class="studio-scroll">' + compsHeadHtml('<button type="button" class="studio-btn" data-action="comps-new">Ask for a new component</button>') +
      '<div class="studio-meta"><span class="studio-chip">' + items.length + (items.length === 1 ? ' component' : ' components') + '</span><span class="studio-chip"><code>components/index.json</code></span>' +
      (comps.warning ? '<span class="studio-chip warn">' + esc(comps.warning) + '</span>' : '') + '</div>' +
      '<div class="comp-grid">' + items.map(componentCardHtml).join('') + '</div></div>';
  }
  function chooseComponentVariant(componentId, variantId) {
    const component = state.comps.items.find((item) => item.id === componentId);
    if (!component) return;
    const variant = component.variants.find((item) => item.id === variantId);
    if (!variant) return;
    if (component.chosen === variantId && !component.chosenFallback) {
      showToast('Already the chosen variant');
      return;
    }
    return enqueue(async () => {
      const read = await request('workspace.readText', { path: COMPONENTS_INDEX_PATH });
      if (!read || !read.ok) throw new Error((read && read.error) || 'Could not read components/index.json.');
      const rawText = read.result && typeof read.result.text === 'string' ? read.result.text : '';
      let raw;
      try { raw = JSON.parse(rawText); } catch (error) { throw new Error('components/index.json is not valid JSON.'); }
      const list = raw && typeof raw === 'object' && Array.isArray(raw.components) ? raw.components : [];
      const entry = list.find((item) => item && typeof item === 'object' && item.id === componentId);
      if (!entry) throw new Error('Component not found in components/index.json.');
      entry.chosen = variantId;
      const text = JSON.stringify(raw, null, 2) + '\n';
      const write = await request('workspace.writeText', { path: COMPONENTS_INDEX_PATH, text });
      if (!write || !write.ok) throw new Error((write && write.error) || 'Could not write components/index.json.');
      state.comps.items = state.comps.items.map((item) => (item.id === componentId ? { ...item, chosen: variantId, chosenFallback: false } : item));
      state.comps.focused[componentId] = variantId;
      state.comps.raw = text;
      // Keep the poll signature in sync with the freshly written index.json so the
      // next poll does not record a spurious "Updated components" revision.
      state.comps.signature = text + '\u0000' + (state.comps.filesSig || '');
      patchComponentCard(componentId);
      renderViewState();
      const created = await createRevision('Chosen variant: ' + component.name + ' · ' + variant.label, clone(state.project));
      setSaved(created && created.partial ? 'Revision saved (partial)' : 'Revision saved');
      showToast('Chosen variant · ' + component.name + ' · ' + variant.label);
      return true;
    });
  }
  function onStudioClick(event) {
    const trigger = event.target.closest('[data-action]');
    if (!trigger || trigger.disabled) return;
    const action = trigger.dataset.action;
    if (action === 'ds-ask') withDesignSystem(() => attachAgentContext('Design system', 'design-system', designSystemContextText('create')));
    else if (action === 'ds-send') withDesignSystem(() => attachAgentContext('Design system', 'design-system', designSystemContextText('refine')));
    else if (action === 'comps-ask' || action === 'comps-new') withDesignSystem(() => attachAgentContext('Components', 'components', componentContextText(null, 'create')));
    else if (action === 'comp-focus') {
      const componentId = trigger.dataset.component || '';
      const variantId = trigger.dataset.variant || '';
      const component = state.comps.items.find((item) => item.id === componentId);
      if (!component || !component.variants.some((variant) => variant.id === variantId)) return;
      state.comps.focused[componentId] = variantId;
      patchComponentCard(componentId);
    } else if (action === 'comp-ask') {
      const component = state.comps.items.find((item) => item.id === trigger.dataset.component);
      if (component) withDesignSystem(() => attachAgentContext(clipLabel('Component · ' + component.name), 'component-' + component.id, componentContextText(component, 'variants')));
    } else if (action === 'comp-choose') {
      void chooseComponentVariant(trigger.dataset.component || '', trigger.dataset.variant || '');
    }
  }

  /* ---------- interactions ---------- */
  function setView(view) {
    if (!state.ready) return;
    if (state.fullPreviewId) closeFullPreview();
    const next = STUDIO_VIEWS.includes(view) ? view : 'canvas';
    if (state.view !== next) {
      state.view = next;
      state.deleteConfirm = false;
      if (next !== 'canvas') { state.tool = 'select'; state.linkFrom = null; state.previewArtifactId = null; }
      request('agent.clearContext', {}).catch(() => undefined);
      syncSurfaceSkill();
    }
    renderAll();
    if (next === 'revisions') void loadRevisions();
    if (next === 'system') void loadDesignSystem();
    if (next === 'components') void loadComponents();
  }
  function setViewMode(mode) {
    if (!state.ready || !state.project || state.project.viewMode === mode) return;
    state.project.viewMode = mode;
    state.selectedElementId = null;
    if (mode !== 'design') state.previewArtifactId = null;
    const visible = new Set(visibleArtifacts().map((item) => item.id));
    state.selectedArtifacts = state.selectedArtifacts.filter((id) => visible.has(id));
    if (!state.selectedArtifacts.length) state.deleteConfirm = false;
    if (state.linkFrom && !visible.has(state.linkFrom)) state.linkFrom = null;
    renderAll();
    void saveProject('View: ' + (mode === 'wireframe' ? 'Wireframe' : 'Design'), { revision: false });
  }
  function togglePreview() {
    const info = selectedInfo();
    if (!info || !state.project || state.project.viewMode !== 'design' || info.artifact.type !== 'html') return;
    if (isMissingHtml(info.artifact)) return;
    const id = info.artifact.id;
    state.previewArtifactId = state.previewArtifactId === id ? null : id;
    renderAll();
  }

  /* ---------- full preview overlay (HTML artifacts only) ---------- */
  let previewOpener = null;
  const PREVIEW_FOCUSABLE = 'button:not([disabled]), a[href], area[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  // Makes the preview genuinely modal: every other child of #app (toolbar, stage,
  // toast) is inert while it is open, and focus is trapped inside the dialog.
  function setPreviewModal(open) {
    Array.prototype.slice.call(root.children).forEach((node) => {
      if (node === el.previewLayer) return;
      if (open) {
        if (!node.hasAttribute('inert')) {
          node.setAttribute('inert', '');
          node.dataset.previewInert = '1';
        }
      } else if (node.dataset.previewInert) {
        node.removeAttribute('inert');
        delete node.dataset.previewInert;
      }
    });
  }
  function previewFocusables() {
    return Array.prototype.slice.call(el.previewLayer.querySelectorAll(PREVIEW_FOCUSABLE)).filter((node) => !node.hidden && node.getClientRects().length > 0 && node.tabIndex >= 0);
  }
  function trapPreviewTab(event) {
    const items = previewFocusables();
    if (!items.length) { event.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (!el.previewLayer.contains(active)) { event.preventDefault(); first.focus(); return; }
    if (event.shiftKey) {
      if (active === first) { event.preventDefault(); last.focus(); }
    } else if (active === last) {
      event.preventDefault();
      first.focus();
    }
  }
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
    const active = document.activeElement;
    previewOpener = active && active !== document.body && typeof active.focus === 'function' ? active : el.previewBtn;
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
    setPreviewModal(true);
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
    setPreviewModal(false);
    el.previewArt.classList.remove('device-iphone');
    el.previewFrame.src = 'about:blank';
    const opener = previewOpener;
    previewOpener = null;
    renderAll();
    const canFocusOpener = Boolean(opener && typeof opener.focus === 'function' && document.contains(opener) && !opener.disabled && opener.getClientRects().length > 0);
    if (canFocusOpener) opener.focus();
    else if (!el.previewBtn.hidden && !el.previewBtn.disabled) el.previewBtn.focus();
  }
  // A deleted screen's folder may still exist on disk; skip ids whose artifacts/<id>/ folder is taken.
  async function artifactIdInUse(id) {
    if (artifactById(id)) return true;
    let listed = null;
    try { listed = await request('workspace.files', { subpath: ARTIFACTS_REL_DIR + id }); } catch (error) { listed = null; }
    if (listed && listed.ok) return true;
    const error = String((listed && listed.error) || '');
    if (/not found/i.test(error)) return false;
    // Listing failed for another reason: probe the default entry file instead.
    try {
      const probe = await request('workspace.readText', { path: ARTIFACTS_REL_DIR + id + '/index.html' });
      if (probe && probe.ok) return true;
      return !/not found/i.test(String((probe && probe.error) || ''));
    } catch (probeError) {
      return false;
    }
  }
  async function addArtifact() {
    if (!state.ready || !state.project) return;
    if (state.addingArtifact) return;
    state.addingArtifact = true;
    try {
      let n = 1;
      while (await artifactIdInUse('new-screen-' + n)) n += 1;
      if (!state.ready || !state.project) return;
      const id = 'new-screen-' + n;
      const title = 'New screen ' + n;
      const maxX = state.project.artifacts.reduce((value, item) => Math.max(value, item.x + item.width), 0);
      const first = state.project.artifacts.length === 0;
      const x = clamp(first ? 80 : maxX + 44, COORD_MIN, COORD_MAX);
      const y = clamp(120, COORD_MIN, COORD_MAX);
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
      state.tool = 'select';
      state.linkFrom = null;
      state.project.artifacts.push(artifact);
      primeCapturesForProject(state.project);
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
          renderViewState();
          if (state.view === 'canvas') { renderFrames(); syncSelectionDom(); renderWires(); renderInspector(); }
        });
      }
    } finally {
      state.addingArtifact = false;
    }
  }
  // Shared by the wireframe inspector action, the missing-HTML placeholder and the inspector send button.
  function sendDesignRequestToAgent(artifactId) {
    const artifact = artifactById(artifactId);
    if (!artifact || !state.project) return;
    const key = artifact.id + ':artifact';
    if (artifact.type === 'html') {
      const label = clipLabel(artifact.title + ' · HTML missing');
      const nextRev = Math.max(1, (Number(artifact.rev) || 0) + 1);
      const text = [
        'Request: create a complete HTML document for this artifact at ' + artifact.source + ' (doctype, head and body, designed for its ' + artifact.width + '×' + artifact.height + ' frame' + (artifact.device === 'iphone' ? ' — iPhone shell, mobile safe areas apply' : artifact.width <= 480 ? ' — mobile-width, design for touch' : '') + '). Write its HTML/CSS/JS files under artifacts/' + artifact.id + '/ (entry ' + artifact.source + '), bump rev to ' + nextRev + ' (currently ' + artifact.rev + '), and save project.json. Keep the artifact id, title, frame and position unless the user asks to change them.',
        'Flow canvas project: ' + state.project.title,
        'Project file: project.json (inside this repository at .lantern/flow-canvas/)',
        'Canvas view: ' + (state.project.viewMode === 'wireframe' ? 'Wireframe' : 'Design'),
        'Selected artifact: "' + artifact.title + '" (id: ' + artifact.id + ', type: html, source: ' + artifact.source + ', rev: ' + artifact.rev + ', ' + frameNote(artifact) + ')',
        'Status: the HTML source file is missing at ' + artifact.source + '.',
        linksLineFor(artifact.id),
      ].join('\n');
      attachAgentContext(label, key, text, 'Agent asked to build ' + artifact.title);
      return;
    }
    const label = clipLabel(artifact.title + ' · Wireframe');
    const elements = countWireElements(artifact.elements)
      ? wireElementLines(artifact.elements, 0)
      : '  (no elements)';
    const newX = clamp(artifact.x + artifact.width + 64, COORD_MIN, COORD_MAX);
    const text = [
      'Request: keep this wireframe artifact as it is and design a NEW HTML artifact from it. Create a new artifact id with its own source folder artifacts/<new-id>/index.html, register it in project.json as type "html" with rev 1, place it near the wireframe (for example x ' + newX + ', y ' + artifact.y + ') and optionally add a link from the wireframe to the new artifact. Write a complete HTML document and any CSS/JS under artifacts/<new-id>/, then save project.json. Do not convert or remove the wireframe.',
      'Flow canvas project: ' + state.project.title,
      'Project file: project.json (inside this repository at .lantern/flow-canvas/)',
      'Canvas view: ' + (state.project.viewMode === 'wireframe' ? 'Wireframe' : 'Design'),
      'Wireframe artifact: "' + artifact.title + '" (id: ' + artifact.id + ', type: wireframe, frame ' + artifact.x + ',' + artifact.y + ' ' + artifact.width + '×' + artifact.height + ')',
      'Elements:',
      elements,
      linksLineFor(artifact.id),
    ].join('\n');
    attachAgentContext(label, key, text, 'Wireframe sent to the Agent');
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
    const raw = String(el.insText.value || '');
    const next = raw.trim().slice(0, ELEMENT_TEXT_MAX);
    if (raw.length > ELEMENT_TEXT_MAX) el.insText.value = next;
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
      const links = linksLineFor(artifact.id);
      if (element) {
        key = artifact.id + ':' + element.id;
        label = clipLabel(artifact.title + ' · ' + modeLabel + ' › ' + (KIND_LABELS[element.kind] || element.kind));
        text = [
          'Flow canvas project: ' + state.project.title,
          'Project file: project.json (inside this repository at .lantern/flow-canvas/)',
          'Canvas view: ' + modeLabel,
          'Artifact: "' + artifact.title + '" (id: ' + artifact.id + ', type: wireframe, frame ' + artifact.x + ',' + artifact.y + ' ' + artifact.width + '×' + artifact.height + ')',
          'Selected element: "' + element.id + '" (' + element.kind + ')',
          'Current text: ' + (element.text ? '"' + element.text + '"' : '(empty)'),
          links,
        ].join('\n');
      } else if (artifact.type === 'html') {
        key = artifact.id + ':artifact';
        if (isMissingHtml(artifact)) {
          // Missing source: ask for creation of the HTML document instead of editing files.
          sendDesignRequestToAgent(artifact.id);
          return;
        }
        const shared = sharedSourceIds(artifact);
        label = clipLabel(artifact.title + ' · Design');
        const lines = [
          'Flow canvas project: ' + state.project.title,
          'Project file: project.json (inside this repository at .lantern/flow-canvas/)',
          'Canvas view: ' + modeLabel,
          'Selected artifact: "' + artifact.title + '" (id: ' + artifact.id + ', type: html, source: ' + artifact.source + ', rev: ' + artifact.rev + ', ' + frameNote(artifact) + ')',
        ];
        if (shared.length) {
          lines.push('Source shared with: ' + shared.join(', '));
          lines.push("Request: this artifact's source files are shared with " + shared.join(', ') + ". Do not edit the shared files in place for a one-artifact change; create a new artifact id with its own folder artifacts/<new-id>/index.html, register it in project.json with rev 1 and a link if useful, or ask the user which artifacts should change. If the user explicitly asks to update the shared source, bump rev for every artifact that uses it.");
        } else {
          lines.push("Request: edit the artifact's HTML/CSS/JS files inside its source folder, bump rev, and save project.json.");
        }
        lines.push(links);
        text = lines.join('\n');
      } else {
        key = artifact.id + ':artifact';
        label = clipLabel(artifact.title + ' · Wireframe');
        const elements = wireElementLines(artifact.elements, 0);
        text = [
          'Flow canvas project: ' + state.project.title,
          'Project file: project.json (inside this repository at .lantern/flow-canvas/)',
          'Canvas view: ' + modeLabel,
          'Selected artifact: "' + artifact.title + '" (id: ' + artifact.id + ', type: wireframe, frame ' + artifact.x + ',' + artifact.y + ' ' + artifact.width + '×' + artifact.height + ')',
          'Elements:',
          elements,
          links,
        ].join('\n');
      }
    } else {
      const ids = selected.map((item) => item.id);
      key = 'selection:' + ids.length + '-' + hashKey(ids.join('|'));
      label = clipLabel(selected.length + ' Flow canvas artifacts');
      const shown = selected.slice(0, AGENT_MAX_ARTIFACTS);
      const lines = [
        'Flow canvas project: ' + state.project.title,
        'Project file: project.json (inside this repository at .lantern/flow-canvas/)',
        'Canvas view: ' + modeLabel,
        'Selected artifacts: ' + selected.length,
      ];
      const sharedNotes = [];
      shown.forEach((artifact, index) => {
        const frame = frameNote(artifact);
        if (artifact.type === 'html') {
          const shared = sharedSourceIds(artifact);
          if (shared.length) sharedNotes.push(artifact.id + ' → ' + shared.join(', '));
          lines.push((index + 1) + '. "' + artifact.title + '" (id: ' + artifact.id + ', type: html, source: ' + artifact.source + (shared.length ? ', shared with: ' + shared.join(', ') : '') + ', rev: ' + artifact.rev + ', ' + frame + ')');
        } else {
          const n = countWireElements(artifact.elements);
          lines.push((index + 1) + '. "' + artifact.title + '" (id: ' + artifact.id + ', type: wireframe, ' + frame + ', ' + n + (n === 1 ? ' element' : ' elements') + ')');
        }
      });
      if (sharedNotes.length) lines.push('Source shared with: ' + sharedNotes.join('; ') + '. For edits or duplicates, create a new artifact id and folder instead of editing shared files in place.');
      if (selected.length > shown.length) lines.push('… and ' + (selected.length - shown.length) + ' more (not listed).');
      text = lines.join('\n');
      if (text.length > AGENT_TEXT_LIMIT) text = text.slice(0, AGENT_TEXT_LIMIT - 1) + '…';
    }
    attachAgentContext(label, key, text, 'Selection sent to the Agent composer');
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
    state.tool = 'select';
    state.linkFrom = null;
    state.project.artifacts.push(...copies);
    primeCapturesForProject(state.project);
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

  function markInvalidProject(text, message) {
    state.lastInvalidText = text;
    state.invalidProject = message;
    setSaved('Invalid project', message);
    showToast(message, true);
  }

  async function reloadFromDisk(manual) {
    if (!state.ready || !state.project || !state.granted || !state.write || state.fullPreviewId) return;
    if (state.reloading) return;
    const busyNow = () => {
      const active = document.activeElement;
      const typing = active === el.insText || active === el.insTitleInput || isTypingTarget(active);
      return Boolean(state.dragging || state.resizing || state.marquee || state.panning || state.deleteConfirm || state.nudgeDirty || typing);
    };
    if (!manual && (busyNow() || pendingSaves > 0 || state.restoring)) return;
    if (manual && (state.dragging || state.resizing || state.marquee || state.panning || state.restoring)) return;
    state.reloading = true;
    try {
      // Manual reload waits for every pending save immediately before reading.
      if (manual) {
        if (state.nudgeDirty) flushNudge();
        if (pendingSaves > 0) await saveQueue.catch(() => undefined);
      }
      const epoch = state.editEpoch;
      const read = await request('workspace.readText', { path: PROJECT_PATH });
      if (!read || !read.ok) { if (manual) showToast('Could not reload: ' + ((read && read.error) || 'read failed'), true); return; }
      const text = read.result && typeof read.result.text === 'string' ? read.result.text : '';
      // A local edit or save happened while reading: discard this disk apply; the next poll retries.
      if (state.editEpoch !== epoch || pendingSaves > 0 || state.restoring) return;
      if (busyNow()) { if (manual) showToast('Finish editing before reloading project.json', true); return; }
      if (text === state.lastSeenText) {
        state.lastInvalidText = null;
        if (state.invalidProject) { state.invalidProject = null; setSaved('Loaded'); }
        if (manual) {
          await refreshMissingSources();
          await pollStyleTokens(true);
          renderAll();
          showToast('Project reloaded');
        }
        return;
      }
      if (text === state.lastInvalidText) {
        if (manual) {
          setSaved('Invalid project', state.invalidProject || 'project.json is invalid.');
          showToast('project.json is still invalid', true);
        }
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        markInvalidProject(text, 'project.json is invalid: ' + errText(error));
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
          markInvalidProject(text, 'project.json is invalid: ' + errText(error));
          return;
        }
      }
      if (state.editEpoch !== epoch || pendingSaves > 0) return;
      if (state.nudgeDirty) { state.nudgeDirty = false; state.nudgeLabel = null; }
      const previousMap = htmlSignatureMap(state.project);
      const snapshot = clone(project);
      state.project = project;
      state.lastSeenText = text;
      state.lastInvalidText = null;
      state.invalidProject = null;
      pruneSelection();
      if (state.view === 'revisions') { state.view = 'canvas'; syncSurfaceSkill(); }
      if (legacy || manual) reloadAllFrames(project); else bumpChangedFrames(previousMap, project);
      await pollStyleTokens(false);
      await refreshMissingSources();
      if (state.restoring) primeCapturesForProject(project);
      else if (!legacy) detectArtifactCaptures(project);
      renderAll();
      if (legacy) {
        const ok = await enqueue(async () => {
          await writeProjectText(serializeProject(snapshot));
          await createRevision('Removed legacy artifacts', snapshot);
          setSaved('Revision saved');
          return true;
        });
        if (ok) showToast('Removed legacy artifacts');
        return;
      }
      const ok = await enqueue(async () => {
        const created = await createRevision(manual ? 'Reloaded project.json' : 'External update', snapshot);
        setSaved(created && created.partial ? 'Revision saved (partial)' : 'Revision saved');
        return true;
      });
      if (ok) showToast(manual ? 'Reloaded project.json' : 'Project updated from project.json');
    } finally {
      state.reloading = false;
    }
  }

  /* ---------- pointer interactions: move, resize, marquee, pan ---------- */
  function capturePointer(pointerId, node) {
    if (pointerId == null || !node || typeof node.setPointerCapture !== 'function') return;
    try { node.setPointerCapture(pointerId); } catch (error) { /* pointer capture is best effort */ }
  }
  function releasePointerCaptureFor(pointerId, node) {
    if (pointerId == null || !node || typeof node.releasePointerCapture !== 'function') return;
    try {
      if (typeof node.hasPointerCapture !== 'function' || node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
    } catch (error) { /* ignore */ }
  }
  function activeInteraction() {
    return state.resizing || state.dragging || state.panning || state.marquee || null;
  }
  function cancelPointerInteractions() {
    if (activeInteraction()) onPointerUp(null);
  }
  function startArtifactDrag(event, artifact, additive, captureNode) {
    event.preventDefault();
    const wasSelected = state.selectedArtifacts.includes(artifact.id);
    const drag = {
      pointerId: event.pointerId,
      captureNode: captureNode || el.frames,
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
  function startResize(event, artifact, dir, captureNode) {
    event.preventDefault();
    event.stopPropagation();
    state.resizing = {
      pointerId: event.pointerId,
      captureNode: captureNode || el.frames,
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
      pointerId: event.pointerId,
      captureNode: el.canvasView,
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
      pointerId: event.pointerId,
      captureNode: el.canvasView,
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
    // Capture on the pressed node (not #frames) so synthesized click/dblclick events
    // keep their original target and double-click to preview still works.
    const captureTarget = event.target && event.target.nodeType === 1 ? event.target : el.frames;
    const handle = event.target.closest('.resize-handle');
    if (handle) {
      if (state.selectedArtifacts.length !== 1 || state.selectedArtifacts[0] !== artifact.id) return;
      startResize(event, artifact, handle.dataset.resize || 'se', captureTarget);
      capturePointer(event.pointerId, captureTarget);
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
    startArtifactDrag(event, artifact, additive, captureTarget);
    capturePointer(event.pointerId, captureTarget);
  }
  function onPointerMove(event) {
    const active = activeInteraction();
    if (!active) return;
    if (active.pointerId !== undefined && active.pointerId !== null && event.pointerId !== undefined && event.pointerId !== active.pointerId) return;
    // Buttons all released (for example pointer released outside the iframe): finish instead of sticking.
    if (typeof event.buttons === 'number' && event.buttons === 0) {
      onPointerUp(event);
      return;
    }
    if (state.resizing) {
      const resize = state.resizing;
      const artifact = artifactById(resize.id);
      if (!artifact) return;
      if (!resize.moved) {
        if (Math.hypot(event.clientX - resize.startX, event.clientY - resize.startY) < 1) return;
        resize.moved = true;
        bumpEditEpoch();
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
        bumpEditEpoch();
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
        if (Math.hypot(sx - marquee.startX, sy - marquee.startY) < DRAG_THRESHOLD) {
          // A click without movement in a fresh selection should still clear the selection on release.
          return;
        }
        marquee.moved = true;
        bumpEditEpoch();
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
      visibleArtifacts().forEach((artifact) => {
        if (artifact.x < wx2 && artifact.x + artifact.width > wx1 && artifact.y < wy2 && artifact.y + artifact.height > wy1) push(artifact.id);
      });
      setSelection(ids, null, { light: true });
    }
  }
  function onPointerUp(event) {
    const active = activeInteraction();
    if (!active) return;
    if (event && active.pointerId !== undefined && active.pointerId !== null && event.pointerId !== undefined && event.pointerId !== active.pointerId) return;
    const pointerId = active.pointerId;
    const captureNode = active.captureNode;
    if (state.resizing) {
      const resize = state.resizing;
      state.resizing = null;
      releasePointerCaptureFor(pointerId, captureNode);
      if (resize.moved) {
        markClickSuppressed();
        const artifact = artifactById(resize.id);
        let removedShell = false;
        // The iPhone shell only fits the Mobile 390×844 frame; a manual resize to any other size drops it.
        if (artifact && artifact.type === 'html' && artifact.device) {
          const mobile = presetById('mobile');
          if (artifact.width !== mobile.width || artifact.height !== mobile.height) {
            delete artifact.device;
            removedShell = true;
          }
        }
        renderAll();
        if (artifact) {
          void saveProject('Resized ' + artifact.title);
          if (removedShell) showToast('Frame resized · ' + DEVICE_LABELS.iphone + ' shell removed (needs Mobile 390×844)');
        }
      }
      return;
    }
    if (state.dragging) {
      const drag = state.dragging;
      state.dragging = null;
      releasePointerCaptureFor(pointerId, captureNode);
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
      releasePointerCaptureFor(pointerId, captureNode);
      el.canvasView.classList.remove('panning');
      if (pan.moved) markClickSuppressed();
      schedulePrefsSave();
      return;
    }
    if (state.marquee) {
      const marquee = state.marquee;
      state.marquee = null;
      releasePointerCaptureFor(pointerId, captureNode);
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
      capturePointer(event.pointerId, el.canvasView);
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
    capturePointer(event.pointerId, el.canvasView);
  }
  function onFramesClick(event) {
    if (!state.ready || !state.project) return;
    if (clickSuppressed()) return;
    // In the Link tool a click only picks link endpoints, even on a wireframe CTA.
    if (state.tool === 'link') {
      const card = event.target.closest('.artboard');
      if (card) handleLinkClick(card.dataset.artifactId);
      return;
    }
    const designButton = event.target.closest('[data-design-artifact]');
    if (designButton) {
      event.preventDefault();
      event.stopPropagation();
      sendDesignRequestToAgent(designButton.dataset.designArtifact);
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
        return;
      }
      if (event.key === 'Tab') {
        trapPreviewTab(event);
        return;
      }
      // The dialog is modal: nothing behind it may react to keys.
      event.stopPropagation();
      return;
    }
    const typing = typingNow(event);
    if (event.code === 'Space' || event.key === ' ') {
      if (typing) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // Space belongs to focused buttons, links and form controls.
      if (isActivatableTarget(event.target) || isActivatableTarget(document.activeElement)) return;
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
      setSelection(visibleArtifacts().map((item) => item.id), null);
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
  el.modeSeg.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-mode]');
    if (button) setViewMode(button.dataset.mode);
  });
  el.addArtifact.addEventListener('click', addArtifact);
  el.linkBtn.addEventListener('click', toggleLinkTool);
  el.reloadBtn.addEventListener('click', reloadActiveView);
  el.systemView.addEventListener('click', onStudioClick);
  el.componentsView.addEventListener('click', onStudioClick);
  el.revRefresh.addEventListener('click', () => void loadRevisions());
  el.revList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-restore]');
    if (button) void restoreRevision(button.dataset.restore);
  });
  el.onboarding.addEventListener('click', (event) => {
    if (event.target.closest('#ob-retry')) void refreshWorkspace();
  });
  el.emptyCanvas.addEventListener('click', (event) => {
    if (event.target.closest('#empty-add')) addArtifact();
    else if (event.target.closest('#empty-switch-wireframe')) setViewMode('wireframe');
  });
  el.frames.addEventListener('pointerdown', onFramesPointerDown);
  el.frames.addEventListener('click', onFramesClick);
  el.canvasView.addEventListener('pointerdown', onCanvasPointerDown);
  el.canvasView.addEventListener('click', onCanvasClick);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('lostpointercapture', (event) => {
    const active = activeInteraction();
    if (active && active.captureNode === event.target && active.pointerId === event.pointerId) onPointerUp(event);
  });
  window.addEventListener('keydown', onWindowKeyDown);
  window.addEventListener('keyup', onWindowKeyUp);
  window.addEventListener('blur', () => {
    clearSpaceState();
    cancelPointerInteractions();
    flushNudge();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    clearSpaceState();
    cancelPointerInteractions();
    flushNudge();
  });
  el.canvasView.addEventListener('wheel', (event) => {
    if (!state.ready) return;
    // Inspector, toast, preview, zoom pill and empty card keep native scrolling.
    if (event.target && typeof event.target.closest === 'function' && event.target.closest('.inspector, .toast, #preview-layer, .zoom-pill, .empty-card')) return;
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
  el.insDesign.addEventListener('click', () => {
    const info = selectedInfo();
    if (info && info.artifact && info.artifact.type === 'wireframe' && state.project && state.project.viewMode === 'wireframe') sendDesignRequestToAgent(info.artifact.id);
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

  setInterval(pollActiveView, 3000);

  syncSurfaceSkill(true);
  refreshWorkspace();
})();
