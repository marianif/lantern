import type { Plugin, Connect } from 'vite';
import { promises as fs, existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';

const IGNORED_DIRS = new Set([
  '.git', '.trail', '.venv', 'venv', 'node_modules', 'dist', 'build', 'out', '__pycache__',
  '.pytest_cache', '.mypy_cache', '.next', '.turbo', 'coverage', '.intraview', 'handoffs',
]);
const BINARY_EXT = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'icns', 'pdf', 'zip', 'gz', 'tgz', 'tar', 'bz2',
  'mp4', 'mov', 'webm', 'avi', 'mkv', 'mp3', 'wav', 'ogg', 'flac', 'woff', 'woff2', 'ttf', 'otf',
  'eot', 'sqlite', 'db', 'pyc', 'pyo', 'so', 'dylib', 'dll', 'exe', 'wasm', 'class', 'jar', 'bin',
  'lockb', 'heic', 'tiff', 'bmp', 'psd', 'ai',
]);
const LANGUAGE_MAP: Record<string, string> = {
  py: 'python', pyi: 'python', ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', json: 'json', jsonl: 'json',
  md: 'markdown', mdx: 'markdown', css: 'css', scss: 'scss', less: 'css', html: 'html', htm: 'html',
  xml: 'html', svg: 'html', yml: 'yaml', yaml: 'yaml', toml: 'toml', ini: 'ini', cfg: 'ini',
  sh: 'shell', bash: 'shell', zsh: 'shell', sql: 'sql', rs: 'rust', go: 'go', txt: 'plaintext',
};

function languageForPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  const name = lower.split('/').pop() ?? lower;
  if (name === 'dockerfile' || name === 'makefile') return 'plaintext';
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : '';
  return LANGUAGE_MAP[ext] ?? 'plaintext';
}

function expandHome(input: string): string {
  if (input === '~') return os.homedir();
  if (input.startsWith('~/')) return path.join(os.homedir(), input.slice(2));
  return input;
}

const DEFAULT_TRAIL_PACKAGE = '@trailhq/trail-code@0.32.0';

function trailToolsDir(): string {
  const explicit = process.env.LANTERN_TRAIL_TOOLS_DIR?.trim();
  return explicit || path.join(process.cwd(), '.lantern-dev-tools');
}

function managedTrailBin(): string {
  return path.join(trailToolsDir(), 'node_modules', '.bin', 'trail');
}

function trailPackage(): string {
  return process.env.LANTERN_TRAIL_PACKAGE?.trim() || DEFAULT_TRAIL_PACKAGE;
}

function resolveTrail(): string | null {
  if (process.env.LANTERN_TRAIL_BIN && existsSync(process.env.LANTERN_TRAIL_BIN)) {
    return process.env.LANTERN_TRAIL_BIN;
  }
  const managed = managedTrailBin();
  if (existsSync(managed) && statSync(managed).isFile()) return managed;
  const candidates: string[] = [];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (dir) candidates.push(path.join(dir, 'trail'));
  }
  candidates.push(
    path.join(os.homedir(), '.local', 'bin', 'trail'),
    path.join(os.homedir(), '.bun', 'bin', 'trail'),
    '/opt/homebrew/bin/trail',
    '/usr/local/bin/trail',
  );
  const nvmRoot = path.join(os.homedir(), '.nvm', 'versions', 'node');
  try {
    for (const version of readdirSync(nvmRoot).sort().reverse()) {
      candidates.push(path.join(nvmRoot, version, 'bin', 'trail'));
    }
  } catch {
    // No nvm install on this machine.
  }
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? null;
}

function execCommand(command: string, args: string[], options: { cwd?: string; timeout?: number; env?: NodeJS.ProcessEnv } = {}): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { cwd: options.cwd, timeout: options.timeout ?? 30_000, maxBuffer: 64 * 1024 * 1024, env: options.env ?? process.env }, (error, stdout, stderr) => {
      if (error) {
        const message = String(stderr || '').trim() || error.message;
        reject(new Error(message));
      } else {
        resolve({ stdout: String(stdout), stderr: String(stderr) });
      }
    });
  });
}

function trailEnv(trail: string): NodeJS.ProcessEnv {
  const parts = [path.dirname(trail), path.dirname(managedTrailBin()), ...(process.env.PATH ?? '').split(path.delimiter), ...toolSearchDirs()];
  const unique = [...new Set(parts.filter(Boolean))];
  return {
    ...process.env,
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    PATH: unique.join(path.delimiter),
  };
}

function resolveNpmDev(): string | null {
  const explicit = process.env.LANTERN_NPM_BIN;
  if (explicit && existsSync(explicit) && statSync(explicit).isFile()) return explicit;
  for (const dir of toolSearchDirs()) {
    const candidate = path.join(dir, 'npm');
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    } catch {
      // keep searching
    }
  }
  return null;
}

async function codeMapReadyDev(root: string): Promise<boolean> {
  try {
    const raw = await fs.readFile(path.join(root, '.trail', 'cache', '.graph', 'wiring.json'));
    const graph = JSON.parse(raw.toString('utf8'));
    return Array.isArray(graph?.nodes) && graph.nodes.length > 0;
  } catch {
    return false;
  }
}

async function prepareTrailLayoutDev(root: string): Promise<void> {
  const trailDir = path.join(root, '.trail');
  await fs.mkdir(path.join(trailDir, 'cache'), { recursive: true });
  const gitignore = path.join(trailDir, '.gitignore');
  if (!existsSync(gitignore)) await fs.writeFile(gitignore, 'cache/\n', 'utf8');
}

async function trailBuildDev(trail: string, root: string): Promise<void> {
  await prepareTrailLayoutDev(root);
  try {
    await execCommand(trail, ['build'], { cwd: root, env: trailEnv(trail), timeout: 180_000 });
  } catch (error) {
    throw new Error('trail build failed: ' + (error instanceof Error ? error.message : String(error)));
  }
  if (!(await codeMapReadyDev(root))) {
    throw new Error('trail build finished without writing a readable .trail/cache/.graph/wiring.json.');
  }
}

async function installTrailDev(): Promise<void> {
  const npm = resolveNpmDev();
  if (!npm) {
    throw new Error('Trail is not installed and npm was not found, so Lantern cannot install it automatically. Install Node.js/npm and try again.');
  }
  const tools = trailToolsDir();
  await fs.mkdir(tools, { recursive: true });
  const env = { ...trailEnv(npm), PATH: path.dirname(npm) + path.delimiter + trailEnv(npm).PATH };
  try {
    await execCommand(npm, ['install', '--prefix', tools, '--no-audit', '--no-fund', '--loglevel=error', trailPackage()], { env, timeout: 240_000 });
  } catch (error) {
    throw new Error('Trail installation failed (' + trailPackage() + '): ' + (error instanceof Error ? error.message : String(error)));
  }
  if (!existsSync(managedTrailBin())) throw new Error('npm finished but the Trail executable was not created.');
}

let devTrailEnsureTail: Promise<unknown> = Promise.resolve();
function ensureTrailReadyDev(root: string): Promise<string> {
  const run = devTrailEnsureTail.then(async () => {
    let trail = resolveTrail();
    if (!trail) {
      await installTrailDev();
      trail = resolveTrail();
      if (!trail) throw new Error('Trail was installed but its executable could not be found.');
    }
    if (!(await codeMapReadyDev(root))) await trailBuildDev(trail, root);
    return trail;
  });
  devTrailEnsureTail = run.catch(() => undefined);
  return run;
}

async function walkRepoFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  const visit = async (dir: string, rel: string): Promise<void> => {
    if (files.length >= 5000) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        await visit(path.join(dir, entry.name), rel ? rel + '/' + entry.name : entry.name);
      } else if (entry.isFile()) {
        const ext = entry.name.includes('.') ? entry.name.split('.').pop()!.toLowerCase() : '';
        if (BINARY_EXT.has(ext)) continue;
        files.push(rel ? rel + '/' + entry.name : entry.name);
      }
    }
  };
  await visit(root, '');
  return files;
}

interface DevSnapshot {
  repoPath: string;
  repoName: string;
  branch: string | null;
  repoFiles: string[];
  workingTreeChanges: number;
  codeMap: {
    status: 'in_sync' | 'behind' | 'unavailable';
    nodes: number;
    edges: number;
    inSync: boolean;
    graphStamp: string | null;
    message: string | null;
    trailAvailable: boolean;
  };
  graph: unknown | null;
  fetchedAt: number;
}

function unavailable(repoPath: string, repoName: string, branch: string | null, repoFiles: string[], workingTreeChanges: number, message: string, trailAvailable: boolean): DevSnapshot {
  return {
    repoPath,
    repoName,
    branch,
    repoFiles,
    workingTreeChanges,
    codeMap: { status: 'unavailable', nodes: 0, edges: 0, inSync: false, graphStamp: null, message, trailAvailable },
    graph: null,
    fetchedAt: Date.now(),
  };
}

const devGraphCache = new Map<string, { sig: string; graphStamp: string; graph: unknown }>();

function compactGraphDev(graph: { nodes?: unknown[]; edges?: unknown[]; meta?: Record<string, unknown> }): { meta: Record<string, unknown>; nodes: unknown[]; edges: unknown[] } {
  const nodes = (Array.isArray(graph.nodes) ? graph.nodes : []).map((item) => {
    const node = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of ['id', 'name', 'kind', 'path', 'span', 'signature', 'body_hash']) {
      if (node[key] !== undefined && node[key] !== null) out[key] = node[key];
    }
    return out;
  });
  const edges = (Array.isArray(graph.edges) ? graph.edges : []).map((item) => {
    const edge = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of ['source', 'target', 'relation']) {
      if (edge[key] !== undefined && edge[key] !== null) out[key] = edge[key];
    }
    return out;
  });
  const meta: Record<string, unknown> = {};
  const sourceMeta = graph.meta && typeof graph.meta === 'object' ? graph.meta : {};
  for (const key of ['version', 'nodeCount', 'edgeCount', 'languages']) {
    if (sourceMeta[key] !== undefined && sourceMeta[key] !== null) meta[key] = sourceMeta[key];
  }
  return { meta, nodes, edges };
}

async function openRepoDev(rawPath: string): Promise<DevSnapshot> {
  const input = expandHome(String(rawPath ?? '').trim());
  if (!input) throw new Error('A repository path is required.');
  const root = await fs.realpath(path.resolve(input));
  const stat = await fs.stat(root);
  if (!stat.isDirectory()) throw new Error('Not a folder: ' + root);
  const repoName = path.basename(root);

  let branch: string | null = null;
  try {
    const result = await execCommand('git', ['-C', root, 'rev-parse', '--abbrev-ref', 'HEAD']);
    const name = result.stdout.trim();
    branch = name && name !== 'HEAD' ? name : null;
  } catch {
    branch = null;
  }
  let workingTreeChanges = 0;
  try {
    const result = await execCommand('git', ['-C', root, 'status', '--porcelain']);
    workingTreeChanges = result.stdout.split('\n').filter((line) => line.trim().length > 0).length;
  } catch {
    workingTreeChanges = 0;
  }

  const repoFiles = await walkRepoFiles(root);
  let trail: string;
  try {
    trail = await ensureTrailReadyDev(root);
  } catch (error) {
    return unavailable(root, repoName, branch, repoFiles, workingTreeChanges,
      error instanceof Error ? error.message : String(error), Boolean(resolveTrail()));
  }

  let statusJson: { codeMap?: { inSync?: boolean; nodes?: number } } | null = null;
  try {
    const result = await execCommand(trail, ['status', '--json'], { cwd: root, env: trailEnv(trail) });
    statusJson = JSON.parse(result.stdout);
  } catch {
    return unavailable(root, repoName, branch, repoFiles, workingTreeChanges,
      'trail status did not return a readable code-map state.', true);
  }

  const wiringPath = path.join(root, '.trail', 'cache', '.graph', 'wiring.json');
  let cached = devGraphCache.get(root) ?? null;
  try {
    const stat = await fs.stat(wiringPath);
    const sig = stat.mtimeMs + ':' + stat.size;
    if (!cached || cached.sig !== sig) cached = null;
  } catch {
    cached = null;
  }
  let graph: { nodes?: unknown[]; edges?: unknown[] };
  let graphStamp: string;
  if (cached) {
    graph = cached.graph as { nodes: unknown[]; edges: unknown[] };
    graphStamp = cached.graphStamp;
  } else {
    let raw: Buffer;
    try {
      raw = await fs.readFile(wiringPath);
    } catch {
      return unavailable(root, repoName, branch, repoFiles, workingTreeChanges,
        'No readable Trail code map at .trail/cache/.graph/wiring.json. Run trail build or choose another repository.', true);
    }
    try {
      graph = JSON.parse(raw.toString('utf8'));
    } catch {
      return unavailable(root, repoName, branch, repoFiles, workingTreeChanges,
        'The Trail code map at .trail/cache/.graph/wiring.json could not be parsed.', true);
    }
    if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges) || graph.nodes.length === 0) {
      return unavailable(root, repoName, branch, repoFiles, workingTreeChanges,
        'The Trail code map contains no readable nodes. Run trail build and try again.', true);
    }
    graphStamp = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
    const compact = compactGraphDev(graph);
    try {
      const stat = await fs.stat(wiringPath);
      if (devGraphCache.size >= 8) devGraphCache.clear();
      devGraphCache.set(root, { sig: stat.mtimeMs + ':' + stat.size, graphStamp, graph: compact });
    } catch {
      // Caching is best-effort.
    }
    graph = compact;
  }
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges) || graph.nodes.length === 0) {
    return unavailable(root, repoName, branch, repoFiles, workingTreeChanges,
      'The Trail code map contains no readable nodes. Run trail build and try again.', true);
  }
  const inSync = statusJson?.codeMap?.inSync === true;
  return {
    repoPath: root,
    repoName,
    branch,
    repoFiles,
    workingTreeChanges,
    codeMap: {
      status: inSync ? 'in_sync' : 'behind',
      nodes: graph.nodes.length,
      edges: graph.edges.length,
      inSync,
      graphStamp,
      message: null,
      trailAvailable: true,
    },
    graph,
    fetchedAt: Date.now(),
  };
}

async function refreshCodeMapDev(rawPath: string): Promise<DevSnapshot> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawPath ?? '').trim())));
  const trail = await ensureTrailReadyDev(root);
  await trailBuildDev(trail, root);
  return openRepoDev(root);
}

async function readRepoFileDev(repoPath: string, relPath: string) {
  const root = await fs.realpath(path.resolve(expandHome(String(repoPath ?? ''))));
  const rel = String(relPath ?? '').replace(/^\/+/, '');
  if (!rel || rel.split('/').some((part) => part === '..')) throw new Error('Invalid file path.');
  const target = path.resolve(root, rel);
  if (!target.startsWith(root + path.sep)) throw new Error('File is outside the repository.');
  const real = await fs.realpath(target);
  if (!real.startsWith(root + path.sep)) throw new Error('File is outside the repository.');
  const stat = await fs.stat(real);
  if (!stat.isFile()) throw new Error('Not a file: ' + rel);
  if (stat.size > 1_000_000) throw new Error('File is larger than 1 MB; this read-only stage does not open large files.');
  const buffer = await fs.readFile(real);
  if (buffer.includes(0)) throw new Error('Binary files cannot be read in the text stage.');
  const text = buffer.toString('utf8');
  const lines = text.length === 0 ? 0 : text.split(/\r\n|\r|\n/).length - (text.endsWith('\n') ? 1 : 0);
  return { path: rel, text, lineCount: lines, bytes: stat.size, language: languageForPath(rel) };
}

async function readLocalPluginManifestDev(folderPath: string): Promise<string> {
  const raw = String(folderPath ?? '').trim();
  if (!raw) throw new Error('A plugin folder path is required.');
  const root = await fs.realpath(path.resolve(expandHome(raw)));
  const stat = await fs.stat(root);
  if (!stat.isDirectory()) throw new Error('Not a folder: ' + raw);
  const manifest = path.join(root, 'plugin.json');
  const meta = await fs.stat(manifest).catch(() => null);
  if (!meta || !meta.isFile()) throw new Error('No plugin.json found in that folder.');
  if (meta.size > 64 * 1024) throw new Error('plugin.json is larger than 64 KB.');
  return fs.readFile(manifest, 'utf8');
}

const DEV_PLUGIN_UI_PREFIX = '/__lantern-plugin-ui/';
const DEV_PLUGIN_UI_TARGETS = new Map<string, { dir: string; entry: string }>();
const DEV_UI_MAX_BYTES = 2 * 1024 * 1024;

function validateDevUiEntry(input: unknown): string | null {
  const ui = String(input ?? '').trim();
  if (!ui) return 'The ui field needs a relative path to an HTML file (for example ui/index.html).';
  if (ui.length > 120) return 'The ui path is longer than 120 characters.';
  if (ui.includes('\\') || ui.includes('\0') || ui.startsWith('/')) return 'The ui path must be a relative path inside the plugin folder.';
  const parts = ui.split('/');
  if (parts.length > 4) return 'The ui path can be at most 4 folders deep.';
  for (const part of parts) {
    if (!part || part === '.' || part === '..') return 'The ui path cannot contain empty, . or .. segments.';
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$/.test(part)) return 'Each ui path segment must start with a letter, digit or underscore and use only letters, digits, dots, underscores and hyphens.';
  }
  if (!parts[parts.length - 1].toLowerCase().endsWith('.html')) return 'The ui field must point to an .html file.';
  return null;
}

function prepareLocalPluginUiDev(body: Record<string, unknown>): { url: string } {
  const pluginDirRaw = String(body.pluginDir ?? '').trim();
  if (!pluginDirRaw) throw new Error('A plugin folder path is required.');
  const ui = String(body.ui ?? '').trim();
  const invalid = validateDevUiEntry(ui);
  if (invalid) throw new Error(invalid);
  let pluginRoot: string;
  try {
    pluginRoot = realpathSync(path.resolve(expandHome(pluginDirRaw)));
  } catch {
    throw new Error('Folder not found: ' + pluginDirRaw);
  }
  const entryPath = path.resolve(pluginRoot, ui);
  if (!entryPath.startsWith(pluginRoot + path.sep)) throw new Error('The interface file must stay inside the plugin folder.');
  let entryReal: string;
  try {
    entryReal = realpathSync(entryPath);
  } catch {
    throw new Error('The interface file ' + ui + ' was not found in the plugin folder.');
  }
  if (!entryReal.startsWith(pluginRoot + path.sep)) throw new Error('The interface file must stay inside the plugin folder.');
  const stat = statSync(entryReal);
  if (!stat.isFile()) throw new Error('The interface file ' + ui + ' is not a file.');
  if (stat.size > DEV_UI_MAX_BYTES) throw new Error('The interface HTML file is larger than 2 MB.');
  const dir = path.dirname(entryReal);
  const entry = path.basename(entryReal);
  const token = crypto.createHash('sha256').update(pluginRoot + '\0' + ui).digest('hex').slice(0, 32);
  DEV_PLUGIN_UI_TARGETS.set(token, { dir, entry });
  return { url: DEV_PLUGIN_UI_PREFIX + token + '/' + encodeURIComponent(entry) };
}

function uiContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html': case '.htm': return 'text/html; charset=utf-8';
    case '.js': case '.mjs': case '.cjs': return 'text/javascript; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.json': case '.map': return 'application/json; charset=utf-8';
    case '.svg': return 'image/svg+xml';
    case '.png': return 'image/png';
    case '.jpg': case '.jpeg': return 'image/jpeg';
    case '.gif': return 'image/gif';
    case '.webp': return 'image/webp';
    case '.ico': return 'image/x-icon';
    case '.woff': return 'font/woff';
    case '.woff2': return 'font/woff2';
    case '.ttf': return 'font/ttf';
    case '.otf': return 'font/otf';
    case '.wasm': return 'application/wasm';
    case '.txt': return 'text/plain; charset=utf-8';
    default: return 'application/octet-stream';
  }
}

const servePluginUiDev: Connect.NextHandleFunction = (req, res, next) => {
  if (!req.url || !req.url.startsWith(DEV_PLUGIN_UI_PREFIX)) return next();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Method not allowed.');
    return;
  }
  const rawSegments = req.url.slice(DEV_PLUGIN_UI_PREFIX.length).split('?')[0].split('/');
  let token = '';
  try { token = decodeURIComponent(rawSegments.shift() ?? ''); } catch { token = ''; }
  const target = DEV_PLUGIN_UI_TARGETS.get(token);
  if (!target) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Plugin interface not registered.');
    return;
  }
  const parts: string[] = [];
  for (const segment of rawSegments) {
    if (!segment) continue;
    let decoded = '';
    try { decoded = decodeURIComponent(segment); } catch {
      res.statusCode = 400;
      res.end('Invalid plugin interface path.');
      return;
    }
    if (!decoded || decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\') || decoded.includes('\0')) {
      res.statusCode = 400;
      res.end('Invalid plugin interface path.');
      return;
    }
    parts.push(decoded);
  }
  const rel = parts.length ? parts.join('/') : target.entry;
  const candidate = path.resolve(target.dir, rel);
  let real = '';
  try { real = realpathSync(candidate); } catch {
    res.statusCode = 404;
    res.end('Plugin interface file not found.');
    return;
  }
  if (!real.startsWith(target.dir + path.sep)) {
    res.statusCode = 403;
    res.end('Plugin interface file is outside its folder.');
    return;
  }
  const stat = statSync(real);
  if (!stat.isFile()) {
    res.statusCode = 404;
    res.end('Plugin interface file not found.');
    return;
  }
  if (stat.size > DEV_UI_MAX_BYTES) {
    res.statusCode = 413;
    res.end('Plugin interface file is larger than 2 MB.');
    return;
  }
  fs.readFile(real).then((bytes) => {
    const contentType = uiContentType(real);
    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    };
    if (contentType.startsWith('text/html')) {
      const scope = 'http://' + (req.headers.host || '127.0.0.1:5216') + DEV_PLUGIN_UI_PREFIX + token + '/';
      headers['Content-Security-Policy'] =
        "default-src 'none'; script-src " + scope + "; style-src " + scope + " 'unsafe-inline'; img-src " + scope +
        " data: blob:; font-src " + scope + " data:; connect-src 'none'; frame-src http://" + (req.headers.host || '127.0.0.1:5216') + "/__lantern-plugin-assets/; object-src 'none'; base-uri 'none'; form-action 'none'";
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else res.end(bytes);
  }).catch(() => {
    res.statusCode = 404;
    res.end('Plugin interface file not readable.');
  });
};

const DEV_PLUGIN_MAX_FILE_BYTES = 1_000_000;
const DEV_PLUGIN_MAX_SCRIPT_BYTES = 256 * 1024;

function normalizeDevRelPath(input: string): string | null {
  const trimmed = String(input ?? '').trim().replace(/\\/g, '/');
  if (!trimmed || trimmed.startsWith('/')) return null;
  const parts: string[] = [];
  for (const part of trimmed.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') return null;
    parts.push(part);
  }
  return parts.length ? parts.join('/') : null;
}

function isSafeDevEntry(entry: string): boolean {
  return /^[A-Za-z0-9_][A-Za-z0-9._-]{0,78}\.(js|mjs|cjs)$/.test(entry);
}

async function runLocalPluginSurfaceDev(body: Record<string, unknown>): Promise<{ ok: boolean; document?: unknown; error?: string }> {
  const pluginDirRaw = String(body.pluginDir ?? '').trim();
  const entry = String(body.entry ?? '').trim();
  if (!isSafeDevEntry(entry)) return { ok: false, error: 'The plugin entry must be a single file name ending in .js.' };
  let pluginRoot: string;
  try {
    pluginRoot = await fs.realpath(path.resolve(expandHome(pluginDirRaw)));
  } catch {
    return { ok: false, error: 'Plugin folder not found: ' + pluginDirRaw };
  }
  let repoRoot: string;
  try {
    repoRoot = await fs.realpath(path.resolve(expandHome(String(body.repoPath ?? '').trim())));
  } catch {
    return { ok: false, error: 'The repository folder for this plugin is no longer available.' };
  }
  const entryPath = path.join(pluginRoot, entry);
  const entryStat = await fs.stat(entryPath).catch(() => null);
  if (!entryStat || !entryStat.isFile()) return { ok: false, error: 'The plugin entry ' + entry + ' was not found in its folder.' };
  if (entryStat.size > DEV_PLUGIN_MAX_SCRIPT_BYTES) return { ok: false, error: 'The plugin entry is larger than 256 KB.' };
  const code = await fs.readFile(entryPath, 'utf8').catch(() => null);
  if (code === null) return { ok: false, error: 'The plugin entry is not readable UTF-8 text.' };
  const files: string[] = [];
  const allowed = new Set<string>();
  const rawFiles = Array.isArray(body.repoFiles) ? body.repoFiles : [];
  for (const raw of rawFiles.slice(0, 20_000)) {
    const rel = normalizeDevRelPath(String(raw ?? ''));
    if (rel && !allowed.has(rel)) {
      allowed.add(rel);
      files.push(rel);
    }
  }
  const repoName = String(body.repoName ?? '').trim() || path.basename(repoRoot);
  const readTracked = (rawPath: unknown): string => {
    const rel = normalizeDevRelPath(String(rawPath ?? ''));
    if (!rel) throw new Error('Only tracked repository files can be read.');
    if (!allowed.has(rel)) throw new Error('Not a tracked repository file: ' + rel);
    let real: string;
    try {
      real = realpathSync(path.join(repoRoot, rel));
    } catch {
      throw new Error('File not found: ' + rel);
    }
    if (!real.startsWith(repoRoot + path.sep)) throw new Error('File is outside the repository.');
    const stat = statSync(real);
    if (!stat.isFile()) throw new Error('Not a file: ' + rel);
    if (stat.size > DEV_PLUGIN_MAX_FILE_BYTES) throw new Error('File is larger than 1 MB: ' + rel);
    const buffer = readFileSync(real);
    if (buffer.includes(0)) throw new Error('Binary file cannot be read: ' + rel);
    return buffer.toString('utf8');
  };
  const contextJson = JSON.stringify({ repoName, files });
  const script = '(function () {\nvar module = { exports: {} };\nvar exports = module.exports;\n' + code + '\n;var handler = module.exports && module.exports.surface;\nif (typeof handler !== "function") { return JSON.stringify({ ok: false, error: "The plugin entry must export module.exports = { surface(context) { ... } }." }); }\nvar context = JSON.parse(' + JSON.stringify(contextJson) + ');\nvar result;\ntry { result = handler(context); } catch (error) { return JSON.stringify({ ok: false, error: error && error.message ? String(error.message) : String(error) }); }\nvar json;\ntry { json = JSON.stringify(result); } catch (error) { return JSON.stringify({ ok: false, error: "The plugin returned a value that cannot be serialized to JSON." }); }\nif (typeof json !== "string") { return JSON.stringify({ ok: false, error: "The plugin surface returned no document." }); }\nreturn JSON.stringify({ ok: true, document: JSON.parse(json) });\n})()';
  const timeoutMs = Math.min(10_000, Math.max(50, Number(body.timeoutMs) || 2_500));
  try {
    const result = vm.runInNewContext(script, { lang: { tern: { readFile: readTracked } } }, { timeout: timeoutMs });
    if (typeof result !== 'string') return { ok: false, error: 'The plugin host returned an unreadable result.' };
    return JSON.parse(result) as { ok: boolean; document?: unknown; error?: string };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: /timed out/i.test(message) ? 'The plugin took too long and was stopped.' : message };
  }
}

const DEV_STORAGE_MAX_BYTES = 1024 * 1024;
const DEV_STORAGE_VALUE_MAX_BYTES = 256 * 1024;
const DEV_STORAGE_MAX_KEYS = 200;
const DEV_WORKSPACE_MAX_FILES = 5000;
const DEV_WORKSPACE_MAX_DEPTH = 8;
const DEV_WORKSPACE_READ_MAX_BYTES = 1024 * 1024;
const DEV_WORKSPACE_WRITE_MAX_BYTES = 1024 * 1024;
const DEV_PLUGIN_ASSET_PREFIX = '/__lantern-plugin-assets/';
const DEV_ASSET_MAX_TOKENS = 64;
type DevAssetRoot = { root: string; web: boolean; hosts: string[] | null };
const DEV_WORKSPACE_ASSETS = new Map<string, DevAssetRoot>();
/** Scope key (plugin id + repo root + web + network declaration) -> asset token. */
const DEV_PLUGIN_ASSET_TOKENS = new Map<string, string>();
/** Insertion order of registered tokens (oldest first) for deterministic FIFO eviction. */
const DEV_ASSET_TOKEN_ORDER: string[] = [];
const DEV_ASSET_MAX_BYTES = 4 * 1024 * 1024;

function validateDevPluginId(id: string): string {
  if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(id)) throw new Error('Invalid plugin id.');
  return id;
}

function validateDevStorageKey(key: string): string {
  if (!key || key.length > 128 || /[\u0000-\u001f\u007f]/.test(key)) {
    throw new Error('Storage keys must be 1–128 characters without control characters.');
  }
  return key;
}

async function devEnsureChildDir(parent: string, name: string, label: string): Promise<string> {
  const target = path.join(parent, name);
  if (existsSync(target)) {
    const meta = lstatSync(target);
    if (meta.isSymbolicLink()) throw new Error(label + ' cannot be a symbolic link.');
    if (!meta.isDirectory()) throw new Error(label + ' is not a folder.');
    const real = realpathSync(target);
    if (real !== parent && !real.startsWith(parent + path.sep)) throw new Error(label + ' is outside the repository.');
    return real;
  }
  await fs.mkdir(target);
  const real = realpathSync(target);
  if (real !== parent && !real.startsWith(parent + path.sep)) throw new Error(label + ' is outside the repository.');
  return real;
}

function devCanonicalRepo(repoPath: string): string {
  const raw = String(repoPath ?? '').trim();
  if (!raw) throw new Error('No repository is open.');
  let real: string;
  try { real = realpathSync(path.resolve(expandHome(raw))); } catch { throw new Error('The open repository is no longer available.'); }
  if (!statSync(real).isDirectory()) throw new Error('The open repository is not a folder.');
  return real;
}

async function devEnsureLanternGitignore(lantern: string): Promise<void> {
  const target = path.join(lantern, '.gitignore');
  try {
    const handle = await fs.open(target, 'wx');
    try {
      await handle.writeFile('*\n', 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
}

async function devLanternDir(repoPath: string): Promise<string> {
  const repo = devCanonicalRepo(repoPath);
  const lantern = await devEnsureChildDir(repo, '.lantern', 'The .lantern folder');
  await devEnsureLanternGitignore(lantern);
  return lantern;
}

async function devWorkspaceRoot(pluginId: string, repoPath: string): Promise<string> {
  const lantern = await devLanternDir(repoPath);
  return devEnsureChildDir(lantern, validateDevPluginId(pluginId), 'The plugin workspace folder');
}

async function devStoragePath(pluginId: string, repoPath: string): Promise<string> {
  const lantern = await devLanternDir(repoPath);
  const dataDir = await devEnsureChildDir(lantern, 'plugin-data', 'The plugin data folder');
  const filePath = path.join(dataDir, validateDevPluginId(pluginId) + '.json');
  if (existsSync(filePath) && lstatSync(filePath).isSymbolicLink()) throw new Error('Plugin storage cannot be a symbolic link.');
  return filePath;
}

async function devRejectSymlinkTarget(filePath: string, label: string): Promise<void> {
  try {
    const meta = await fs.lstat(filePath);
    if (meta.isSymbolicLink()) throw new Error(label + ' cannot be a symbolic link.');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

async function writeDevAtomic(filePath: string, content: string | Uint8Array, label = 'Path'): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  await devRejectSymlinkTarget(filePath, label);
  let tmp = '';
  let handle: Awaited<ReturnType<typeof fs.open>> | null = null;
  const baseName = path.basename(filePath);
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const candidate = path.join(dir, '.' + baseName + '.tmp-' + process.pid + '-' + crypto.randomBytes(8).toString('hex'));
    try {
      handle = await fs.open(candidate, 'wx');
      tmp = candidate;
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  if (!handle) throw new Error('Could not create a temporary file for ' + label + '.');
  try {
    await handle.writeFile(content, typeof content === 'string' ? 'utf8' : undefined);
    await handle.sync();
    await handle.close();
    handle = null;
    const tmpMeta = await fs.lstat(tmp);
    if (tmpMeta.isSymbolicLink() || !tmpMeta.isFile()) throw new Error('Could not verify the temporary file for ' + label + '.');
    await devRejectSymlinkTarget(filePath, label);
    await fs.rename(tmp, filePath);
    tmp = '';
  } catch (error) {
    if (handle) { try { await handle.close(); } catch { /* ignore */ } }
    if (tmp) { try { await fs.unlink(tmp); } catch { /* ignore */ } }
    throw error;
  }
}

let devStorageQueue: Promise<void> = Promise.resolve();

function withDevStorageLock<T>(task: () => Promise<T>): Promise<T> {
  const run = devStorageQueue.then(task, task);
  devStorageQueue = run.then(() => undefined, () => undefined);
  return run;
}

async function readDevStorageMap(pluginId: string, repoPath: string): Promise<Record<string, unknown>> {
  const filePath = await devStoragePath(pluginId, repoPath);
  let text: string;
  try {
    text = await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
  if (Buffer.byteLength(text, 'utf8') > DEV_STORAGE_MAX_BYTES + 16 * 1024) throw new Error('Plugin storage is larger than 1 MB.');
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not object');
    return parsed as Record<string, unknown>;
  } catch {
    throw new Error('Plugin storage is unreadable.');
  }
}

async function writeDevStorageMap(pluginId: string, repoPath: string, map: Record<string, unknown>): Promise<void> {
  const keys = Object.keys(map);
  if (keys.length > DEV_STORAGE_MAX_KEYS) throw new Error('Plugin storage can keep at most ' + DEV_STORAGE_MAX_KEYS + ' keys.');
  const payload = JSON.stringify(map);
  if (Buffer.byteLength(payload, 'utf8') > DEV_STORAGE_MAX_BYTES) throw new Error('Plugin storage would exceed 1 MB.');
  await writeDevAtomic(await devStoragePath(pluginId, repoPath), payload + '\n');
}

async function devPluginStorageGet(pluginId: string, repoPath: string, key: string): Promise<unknown> {
  const map = await readDevStorageMap(pluginId, repoPath);
  const k = validateDevStorageKey(String(key ?? ''));
  return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null;
}

async function devPluginStorageSet(pluginId: string, repoPath: string, key: string, value: unknown): Promise<null> {
  const k = validateDevStorageKey(String(key ?? ''));
  const encoded = JSON.stringify(value === undefined ? null : value);
  if (Buffer.byteLength(encoded, 'utf8') > DEV_STORAGE_VALUE_MAX_BYTES) throw new Error('A stored value is larger than 256 KB.');
  await withDevStorageLock(async () => {
    const map = await readDevStorageMap(pluginId, repoPath);
    map[k] = JSON.parse(encoded);
    await writeDevStorageMap(pluginId, repoPath, map);
  });
  return null;
}

async function devPluginStorageDelete(pluginId: string, repoPath: string, key: string): Promise<null> {
  const k = validateDevStorageKey(String(key ?? ''));
  await withDevStorageLock(async () => {
    const map = await readDevStorageMap(pluginId, repoPath);
    if (Object.prototype.hasOwnProperty.call(map, k)) {
      delete map[k];
      await writeDevStorageMap(pluginId, repoPath, map);
    }
  });
  return null;
}

async function devPluginStorageList(pluginId: string, repoPath: string): Promise<string[]> {
  return Object.keys(await readDevStorageMap(pluginId, repoPath)).sort();
}

async function devPluginStorageClear(pluginId: string, repoPath: string): Promise<null> {
  await withDevStorageLock(async () => {
    const filePath = await devStoragePath(pluginId, repoPath);
    try { await fs.unlink(filePath); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  });
  return null;
}

async function devWorkspaceInfo(pluginId: string, repoPath: string) {
  const root = await devWorkspaceRoot(pluginId, repoPath);
  return { granted: true, missing: false, read: true, write: true, path: root, name: validateDevPluginId(pluginId) };
}

function devNormalizeRel(raw: string, allowEmpty: boolean): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    if (allowEmpty) return '';
    throw new Error('A relative path is required.');
  }
  if (trimmed.length > 240 || trimmed.startsWith('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    throw new Error('Invalid relative path.');
  }
  const parts = trimmed.split('/');
  if (parts.length > 12) throw new Error('Path is too deep.');
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || /[\u0000-\u001f\u007f]/.test(part)) throw new Error('Invalid relative path.');
  }
  return parts.join('/');
}

async function devWorkspaceFiles(pluginId: string, repoPath: string, rawSubpath: string) {
  const root = await devWorkspaceRoot(pluginId, repoPath);
  const rel = devNormalizeRel(rawSubpath, true);
  const startCandidate = rel ? path.join(root, rel) : root;
  let start: string;
  try { start = realpathSync(startCandidate); } catch { throw new Error('Folder not found: ' + (rel || '.')); }
  if (start !== root && !start.startsWith(root + path.sep)) throw new Error('Folder is outside the workspace folder.');
  if (!statSync(start).isDirectory()) throw new Error('Not a folder.');
  const files: Array<{ path: string; size: number; mtime: number }> = [];
  let truncated = false;
  const walk = async (dir: string, currentRel: string, depth: number): Promise<void> => {
    if (files.length >= DEV_WORKSPACE_MAX_FILES) { truncated = true; return; }
    if (depth > DEV_WORKSPACE_MAX_DEPTH) { truncated = true; return; }
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.length >= DEV_WORKSPACE_MAX_FILES) { truncated = true; return; }
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      if (entry.isSymbolicLink()) continue;
      const childRel = currentRel ? currentRel + '/' + entry.name : entry.name;
      const childPath = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(childPath, childRel, depth + 1);
      else if (entry.isFile()) {
        try {
          const st = statSync(childPath);
          files.push({ path: childRel, size: st.size, mtime: Math.max(0, Math.floor(Number.isFinite(st.mtimeMs) ? st.mtimeMs : 0)) });
        } catch { /* skip */ }
      }
    }
  };
  await walk(start, rel, 0);
  return { files, truncated };
}

async function devWorkspaceReadText(pluginId: string, repoPath: string, rawPath: string): Promise<string> {
  const root = await devWorkspaceRoot(pluginId, repoPath);
  const rel = devNormalizeRel(rawPath, false);
  let real: string;
  try { real = realpathSync(path.join(root, rel)); } catch { throw new Error('File not found: ' + rel); }
  if (!real.startsWith(root + path.sep)) throw new Error('File is outside the workspace folder.');
  const stat = statSync(real);
  if (!stat.isFile()) throw new Error('Not a file.');
  if (stat.size > DEV_WORKSPACE_READ_MAX_BYTES) throw new Error('File is larger than 1 MB.');
  const bytes = await fs.readFile(real);
  if (bytes.includes(0)) throw new Error('Binary files cannot be read as text.');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('File is not valid UTF-8 text.');
  }
}

async function devWorkspaceWriteText(pluginId: string, repoPath: string, rawPath: string, text: string): Promise<null> {
  const root = await devWorkspaceRoot(pluginId, repoPath);
  if (Buffer.byteLength(text, 'utf8') > DEV_WORKSPACE_WRITE_MAX_BYTES) throw new Error('Text is larger than 1 MB.');
  const rel = devNormalizeRel(rawPath, false);
  const parts = rel.split('/');
  let current = root;
  for (const part of parts.slice(0, -1)) {
    current = await devEnsureChildDir(current, part, 'The workspace folder');
  }
  const target = path.join(current, parts[parts.length - 1]);
  if (existsSync(target)) {
    const meta = lstatSync(target);
    if (meta.isSymbolicLink()) throw new Error('Path leaves the workspace folder.');
    if (!meta.isFile()) throw new Error('Not a file.');
  }
  await writeDevAtomic(target, text, 'Path');
  return null;
}

function devNormalizeNetwork(web: boolean, network: unknown): string[] | null {
  if (!web) return null;
  if (!Array.isArray(network)) return ['*'];
  const hosts: string[] = [];
  for (const item of network) {
    if (typeof item !== 'string') continue;
    const host = item.trim().toLowerCase();
    if (host === '*') return ['*'];
    if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host)) continue;
    if (!hosts.includes(host)) hosts.push(host);
  }
  return hosts.length ? hosts : null;
}

function devNetworkScopeKey(web: boolean, hosts: string[] | null): string {
  if (!web) return 'static';
  if (hosts && hosts.some((host) => host === '*')) return '*';
  return hosts ? hosts.join(',') : '';
}

async function devWorkspaceAssetBase(pluginId: string, repoPath: string, web = false, network?: unknown): Promise<string | null> {
  const root = await devWorkspaceRoot(pluginId, repoPath);
  const hosts = devNormalizeNetwork(web, network);
  const networkKey = devNetworkScopeKey(web, hosts);
  const token = crypto.createHash('sha256').update('asset\0' + pluginId + '\0' + root + (web ? '\0web' + networkKey : '\0static')).digest('hex').slice(0, 32);
  const scope = pluginId + '\0' + root + '\0' + (web ? 'web' : 'static') + '\0' + networkKey;
  if (DEV_PLUGIN_ASSET_TOKENS.get(scope) !== token) {
    DEV_PLUGIN_ASSET_TOKENS.set(scope, token);
    if (!DEV_ASSET_TOKEN_ORDER.includes(token)) DEV_ASSET_TOKEN_ORDER.push(token);
  }
  while (DEV_WORKSPACE_ASSETS.size >= DEV_ASSET_MAX_TOKENS && !DEV_WORKSPACE_ASSETS.has(token)) {
    let oldest = DEV_ASSET_TOKEN_ORDER.shift();
    if (oldest === undefined) {
      const fallback = DEV_WORKSPACE_ASSETS.keys().next().value as string | undefined;
      if (fallback === undefined) break;
      oldest = fallback;
    }
    DEV_WORKSPACE_ASSETS.delete(oldest);
    for (const [scopeKey, value] of Array.from(DEV_PLUGIN_ASSET_TOKENS.entries())) {
      if (value === oldest) DEV_PLUGIN_ASSET_TOKENS.delete(scopeKey);
    }
  }
  DEV_WORKSPACE_ASSETS.set(token, { root, web, hosts });
  return DEV_PLUGIN_ASSET_PREFIX + token + '/';
}

const DEV_PREVIEW_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

async function devWorkspaceCaptureHtml(pluginId: string, repoPath: string, rawSource: string, widthRaw: unknown, heightRaw: unknown, rawOutput: string): Promise<unknown> {
  const width = Number(widthRaw);
  const height = Number(heightRaw);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 160 || width > 1600 || height < 140 || height > 1200) {
    throw new Error('Capture frames must be 160–1600 × 140–1200 px.');
  }
  const source = devNormalizeRel(rawSource, false);
  if (!source.toLowerCase().endsWith('.html')) throw new Error('Capture source must be an .html file.');
  const output = devNormalizeRel(rawOutput, false);
  const parts = output.split('/');
  if (parts[0] !== 'previews' || parts.length < 2 || !output.toLowerCase().endsWith('.png')) throw new Error('Capture output must be a .png inside previews/.');
  const root = await devWorkspaceRoot(pluginId, repoPath);
  let real: string;
  try { real = realpathSync(path.join(root, source)); } catch { throw new Error('File not found: ' + source); }
  if (!real.startsWith(root + path.sep)) throw new Error('File is outside the workspace folder.');
  if (!statSync(real).isFile()) throw new Error('Not a file.');
  let current = root;
  for (const part of parts.slice(0, -1)) current = await devEnsureChildDir(current, part, 'The previews folder');
  const target = path.join(current, parts[parts.length - 1]);
  await writeDevAtomic(target, DEV_PREVIEW_PNG, 'preview image');
  return {
    path: output,
    width,
    height,
    bytes: DEV_PREVIEW_PNG.length,
    report: {
      viewport: width + '×' + height,
      document: width + '×' + height,
      horizontalScroll: false,
      overflowElements: [],
      smallTapTargets: [],
      smallTapTargetCount: 0,
      tinyTextCount: 0,
      tinyText: [],
      imageCount: 0,
      brokenImages: [],
      bodyEmpty: false,
      simulated: true,
    },
  };
}

async function devWorkspaceAgentRoot(pluginId: string, repoPath: string, rawFolder: string | null): Promise<string> {
  const root = await devWorkspaceRoot(pluginId, repoPath);
  if (!rawFolder || !rawFolder.trim()) return root;
  const rel = devNormalizeRel(rawFolder, false);
  const parts = rel.split('/');
  if (parts.length > 4) throw new Error('Agent folder is too deep.');
  let current = root;
  for (const part of parts) {
    current = await devEnsureChildDir(current, part, 'The agent folder');
  }
  return current;
}

async function devPluginDataClear(pluginId: string, repoPath: string): Promise<null> {
  await devPluginStorageClear(pluginId, repoPath);
  return null;
}

const servePluginAssetsDev: Connect.NextHandleFunction = (req, res, next) => {
  if (!req.url || !req.url.startsWith(DEV_PLUGIN_ASSET_PREFIX)) return next();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Method not allowed.');
    return;
  }
  const rawSegments = req.url.slice(DEV_PLUGIN_ASSET_PREFIX.length).split('?')[0].split('/');
  let token = '';
  try { token = decodeURIComponent(rawSegments.shift() ?? ''); } catch { token = ''; }
  const entry = DEV_WORKSPACE_ASSETS.get(token);
  if (!entry) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Workspace asset not found.');
    return;
  }
  const root = entry.root;
  const parts: string[] = [];
  for (const segment of rawSegments) {
    if (!segment) continue;
    let decoded = '';
    try { decoded = decodeURIComponent(segment); } catch {
      res.statusCode = 400;
      res.end('Invalid workspace asset path.');
      return;
    }
    if (!decoded || decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\') || decoded.includes('\0')) {
      res.statusCode = 400;
      res.end('Invalid workspace asset path.');
      return;
    }
    parts.push(decoded);
  }
  if (!parts.length) {
    res.statusCode = 404;
    res.end('Workspace asset not found.');
    return;
  }
  const candidate = path.resolve(root, parts.join('/'));
  let real = '';
  try { real = realpathSync(candidate); } catch {
    res.statusCode = 404;
    res.end('Workspace asset not found.');
    return;
  }
  if (!real.startsWith(root + path.sep)) {
    res.statusCode = 403;
    res.end('Workspace asset is outside the granted folder.');
    return;
  }
  const stat = statSync(real);
  if (!stat.isFile()) {
    res.statusCode = 404;
    res.end('Workspace asset not found.');
    return;
  }
  if (stat.size > DEV_ASSET_MAX_BYTES) {
    res.statusCode = 413;
    res.end('Workspace asset is larger than 4 MB.');
    return;
  }
  fs.readFile(real).then((bytes) => {
    const contentType = uiContentType(real);
    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    };
    if (contentType.startsWith('text/html')) {
      const scope = 'http://' + (req.headers.host || '127.0.0.1:5216') + DEV_PLUGIN_ASSET_PREFIX + token + '/';
      let declared = "'none'";
      if (entry.hosts && entry.hosts.length) {
        declared = entry.hosts.some((host) => host === '*')
          ? 'https:'
          : entry.hosts.map((host) => 'https://' + host).join(' ');
      }
      const external = declared === "'none'" ? '' : ' ' + declared;
      headers['Content-Security-Policy'] = entry.web
        ? "sandbox allow-scripts allow-forms allow-popups; default-src 'none'; script-src " + scope + " 'unsafe-inline' 'unsafe-eval'" + external + "; style-src " + scope +
          " 'unsafe-inline'" + external + "; img-src " + scope + " data: blob:" + external + "; font-src " + scope + " data:" + external + "; media-src " + scope +
          " data: blob:" + external + "; connect-src " + scope + external + "; frame-src " + declared + "; object-src 'none'; base-uri 'none'; form-action " + declared
        : "sandbox; default-src 'none'; style-src " + scope + " 'unsafe-inline'; img-src " + scope + " data: blob:; font-src " + scope +
          " data:; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else res.end(bytes);
  }).catch(() => {
    res.statusCode = 404;
    res.end('Workspace asset not readable.');
  });
};


// ---------- GitHub Actions capability (host-owned gh allowlist, dev mirror) ----------
const GITHUB_READ_TIMEOUT_MS = 15000;
const GITHUB_WRITE_TIMEOUT_MS = 30000;
const GITHUB_MAX_STDOUT = 1024 * 1024;
const GITHUB_MAX_STDERR = 64 * 1024;
const GITHUB_MAX_LOG_BYTES = 64 * 1024;
const GITHUB_MAX_LOG_LINES = 200;
const GITHUB_MAX_WORKFLOWS = 64;
const GITHUB_MAX_WORKFLOW_SOURCE = 32 * 1024;

interface GhDevOut {
  ok: boolean;
  stdout: string;
  stderr: string;
}

interface GhRepoInfo {
  owner: string;
  name: string;
  fullName: string;
  defaultBranch: string;
  url: string;
}

function githubCoded(code: string, message: string): string {
  return code + ': ' + String(message).replace(/[\r\n]+/g, ' ').trim();
}

function githubErrorCode(error: string): string {
  const index = String(error).indexOf(':');
  return index > 0 ? String(error).slice(0, index).trim() : 'gh_failed';
}

function resolveGhDev(): string | null {
  const override = process.env.LANTERN_GH_BIN?.trim();
  if (override) {
    try {
      return statSync(override).isFile() ? override : null;
    } catch {
      return null;
    }
  }
  const candidates: string[] = [
    path.join(os.homedir(), '.local', 'bin', 'gh'),
    '/opt/homebrew/bin/gh',
    '/usr/local/bin/gh',
  ];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (dir) candidates.push(path.join(dir, 'gh'));
  }
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

function runGhDev(args: string[], cwd: string | null, timeoutMs: number): Promise<GhDevOut> {
  return new Promise((resolve, reject) => {
    const bin = resolveGhDev();
    if (!bin) {
      reject(new Error(githubCoded('gh_missing', 'GitHub CLI (gh) is not installed. Install it and sign in once, then try again.')));
      return;
    }
    execFile(
      bin,
      args,
      {
        cwd: cwd ?? undefined,
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'utf8',
        env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1', GIT_TERMINAL_PROMPT: '0' },
      },
      (error, stdout, stderr) => {
        const outText = String(stdout ?? '').slice(0, GITHUB_MAX_STDOUT);
        const errText = String(stderr ?? '').slice(0, GITHUB_MAX_STDERR);
        if (!error) {
          resolve({ ok: true, stdout: outText, stderr: errText });
          return;
        }
        const err = error as NodeJS.ErrnoException & { killed?: boolean; signal?: string };
        if (err.killed || err.signal === 'SIGTERM' || /ETIMEDOUT/.test(String(err.code))) {
          reject(new Error(githubCoded('timeout', 'gh did not answer in time.')));
          return;
        }
        if (err.code === 'ENOENT') {
          reject(new Error(githubCoded('gh_missing', 'GitHub CLI (gh) is not installed. Install it and sign in once, then try again.')));
          return;
        }
        resolve({ ok: false, stdout: outText, stderr: errText });
      },
    );
  });
}

function sanitizeGithubDetail(raw: string): string {
  const first = String(raw ?? '').split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 0) ?? '';
  let text = first.replace(/\s+/g, ' ').replace(/gho_|ghp_|github_pat_/g, '***');
  if (text.length > 300) text = text.slice(0, 300) + '…';
  return text || 'GitHub CLI failed.';
}

function classifyGithubRepoFailure(out: GhDevOut): string {
  const all = (out.stderr + '\n' + out.stdout).toLowerCase();
  const detail = sanitizeGithubDetail(out.stderr || out.stdout);
  if (all.includes('rate limit')) return githubCoded('rate_limited', detail);
  if (all.includes('not logged in') || all.includes('authentication') || all.includes('gh auth login') || all.includes('not authenticated') || all.includes('bad credentials')) {
    return githubCoded('gh_unauthenticated', detail);
  }
  if (all.includes('none of the git remotes') || all.includes('no git remotes') || all.includes('not a git repository') || all.includes('no remote') || all.includes('could not resolve to a repository')) {
    return githubCoded('no_github_remote', 'This repository has no GitHub remote.');
  }
  return githubCoded('gh_failed', detail);
}

function classifyGithubFailure(out: GhDevOut, context: string): string {
  const combined = (out.stderr + '\n' + out.stdout).toLowerCase();
  const detail = sanitizeGithubDetail(out.stderr || out.stdout);
  if (combined.includes('rate limit')) return githubCoded('rate_limited', detail);
  if (combined.includes('not logged in') || combined.includes('authentication') || combined.includes('gh auth login') || combined.includes('bad credentials')) {
    return githubCoded('gh_unauthenticated', detail);
  }
  if (combined.includes('still in progress') || combined.includes('not yet completed')) {
    return githubCoded('run_not_completed', 'This run is still in progress.');
  }
  if (combined.includes('does not have a workflow_dispatch') || combined.includes('no workflow_dispatch')) {
    return githubCoded('dispatch_disabled', 'This workflow does not declare workflow_dispatch.');
  }
  if (context === 'dispatch' && (combined.includes('could not find any workflow') || combined.includes('no workflows found'))) {
    return githubCoded('not_a_workflow', 'That workflow was not found on GitHub.');
  }
  return githubCoded('gh_failed', detail);
}

function validateGithubRunId(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!/^\d{1,20}$/.test(text)) throw new Error(githubCoded('invalid_id', 'Run ids are numeric.'));
  return text;
}

function validateGithubJobId(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!/^\d{1,20}$/.test(text)) throw new Error(githubCoded('invalid_id', 'Job ids are numeric.'));
  return text;
}

function validateGithubRef(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text || text.length > 100 || text.startsWith('-') || text.includes('..') || !/^[A-Za-z0-9._/-]+$/.test(text)) {
    throw new Error(githubCoded('invalid_ref', 'Enter a branch or tag name without spaces.'));
  }
  return text;
}

function validateGithubWorkflowFile(raw: unknown): string {
  let text = String(raw ?? '').trim();
  if (text.startsWith('.github/workflows/')) text = text.slice('.github/workflows/'.length);
  if (!text || text.length > 120 || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.(yml|yaml)$/.test(text)) {
    throw new Error(githubCoded('not_a_workflow', "Pick a workflow from this repository's .github/workflows folder."));
  }
  return text;
}

function validateGithubWorkflowFilter(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text || text.length > 120 || text.startsWith('-') || text.includes('..') || !/^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/.test(text)) {
    throw new Error(githubCoded('invalid_input', 'The workflow filter is not valid.'));
  }
  return text;
}

function validateGithubInputs(raw: unknown): Array<[string, string]> {
  if (raw === undefined || raw === null) return [];
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error(githubCoded('invalid_input', 'inputs must be an object of workflow_dispatch values.'));
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 10) throw new Error(githubCoded('invalid_input', 'At most 10 workflow inputs.'));
  const out: Array<[string, string]> = [];
  for (const [key, value] of entries.sort(([a], [b]) => a.localeCompare(b))) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(key)) throw new Error(githubCoded('invalid_input', 'Invalid input name: ' + key + '.'));
    if (typeof value !== 'string') throw new Error(githubCoded('invalid_input', "Input '" + key + "' must be a string."));
    if (value.length > 1024 || value.includes('\0')) throw new Error(githubCoded('invalid_input', "Input '" + key + "' is too long or contains a NUL character."));
    if (value.length > 0) out.push([key, value]);
  }
  return out;
}

function workflowDeclaresDispatchDev(source: string): boolean {
  let inOnBlock = false;
  for (const line of source.split(/\r?\n/)) {
    const withoutComment = line.includes(' #') ? line.slice(0, line.indexOf(' #')) : line;
    if (!withoutComment.trim()) continue;
    const indent = withoutComment.length - withoutComment.trimStart().length;
    const trimmed = withoutComment.trim();
    if (indent === 0) {
      inOnBlock = false;
      if (trimmed.startsWith('on:')) {
        const value = trimmed.slice(3).trim();
        if (value) {
          if (value.includes('workflow_dispatch')) return true;
          continue;
        }
        inOnBlock = true;
      }
      continue;
    }
    if (!inOnBlock) continue;
    const item = trimmed.replace(/^-\s*/, '').trim();
    if (item === 'workflow_dispatch' || item.startsWith('workflow_dispatch:') || item.startsWith('workflow_dispatch ')) return true;
  }
  return false;
}

async function githubRepoRootDev(repoPath: string): Promise<string> {
  const trimmed = String(repoPath ?? '').trim();
  if (!trimmed) throw new Error(githubCoded('gh_failed', 'Open a repository first.'));
  try {
    const root = await fs.realpath(trimmed);
    const meta = await fs.stat(root);
    if (!meta.isDirectory()) throw new Error('not dir');
    return root;
  } catch {
    throw new Error(githubCoded('gh_failed', 'The open repository folder is not available.'));
  }
}

async function githubReadWorkflowSourceDev(root: string, relPath: string): Promise<{ source: string; truncated: boolean } | null> {
  const trimmed = String(relPath ?? '').trim();
  if (!trimmed.startsWith('.github/workflows/') || trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('\0')) return null;
  try {
    const canonical = await fs.realpath(path.join(root, trimmed));
    const workflowsDir = await fs.realpath(path.join(root, '.github', 'workflows'));
    if (!canonical.startsWith(workflowsDir + path.sep)) return null;
    const meta = await fs.stat(canonical);
    if (!meta.isFile()) return null;
    const truncated = meta.size > GITHUB_MAX_WORKFLOW_SOURCE;
    const handle = await fs.open(canonical, 'r');
    try {
      const buffer = Buffer.alloc(Math.min(meta.size, GITHUB_MAX_WORKFLOW_SOURCE));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      return { source: buffer.subarray(0, bytesRead).toString('utf8'), truncated };
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

async function githubResolveRepoDev(root: string): Promise<GhRepoInfo> {
  const out = await runGhDev(['repo', 'view', '--json', 'nameWithOwner,defaultBranchRef,url'], root, GITHUB_READ_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubRepoFailure(out));
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(out.stdout) as Record<string, unknown>;
  } catch {
    throw new Error(githubCoded('gh_failed', 'gh returned an unexpected repository response.'));
  }
  const fullName = typeof parsed.nameWithOwner === 'string' ? parsed.nameWithOwner.trim() : '';
  const slash = fullName.indexOf('/');
  const owner = slash > 0 ? fullName.slice(0, slash) : '';
  const name = slash > 0 ? fullName.slice(slash + 1) : '';
  const validPart = (part: string) => part.length > 0 && part.length <= 100 && !part.includes('..') && /^[A-Za-z0-9._-]+$/.test(part);
  if (!validPart(owner) || !validPart(name)) throw new Error(githubCoded('gh_failed', 'gh did not name the repository owner and name.'));
  const defaultRef = parsed.defaultBranchRef && typeof parsed.defaultBranchRef === 'object' ? (parsed.defaultBranchRef as Record<string, unknown>).name : '';
  const defaultBranch = typeof defaultRef === 'string' && defaultRef.trim() ? defaultRef.trim() : 'main';
  const url = typeof parsed.url === 'string' ? parsed.url : '';
  return { owner, name, fullName: owner + '/' + name, defaultBranch, url };
}

function githubRunFieldsDev(run: Record<string, unknown>): Record<string, unknown> {
  const str = (key: string) => (typeof run[key] === 'string' ? (run[key] as string) : '');
  const optional = (key: string) => {
    const value = run[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  };
  const time = (key: string) => {
    const value = optional(key);
    return value && !value.startsWith('0001-01-01') ? value : null;
  };
  return {
    id: String(run.databaseId ?? ''),
    runNumber: Number(run.number ?? 0),
    workflowName: str('workflowName'),
    title: str('displayTitle'),
    event: str('event'),
    branch: str('headBranch'),
    sha: str('headSha'),
    status: str('status'),
    conclusion: optional('conclusion'),
    createdAt: str('createdAt'),
    startedAt: time('startedAt'),
    updatedAt: time('updatedAt'),
    url: str('url'),
    attempt: Number(run.attempt ?? 0),
  };
}

function githubJobsDev(run: Record<string, unknown>): unknown[] {
  const jobs = Array.isArray(run.jobs) ? (run.jobs as Array<Record<string, unknown>>) : [];
  return jobs.map((job) => ({
    id: String(job.databaseId ?? ''),
    name: String(job.name ?? ''),
    status: String(job.status ?? ''),
    conclusion: typeof job.conclusion === 'string' && job.conclusion ? job.conclusion : null,
    startedAt: typeof job.startedAt === 'string' && job.startedAt && !job.startedAt.startsWith('0001-01-01') ? job.startedAt : null,
    completedAt: typeof job.completedAt === 'string' && job.completedAt && !job.completedAt.startsWith('0001-01-01') ? job.completedAt : null,
    steps: (Array.isArray(job.steps) ? (job.steps as Array<Record<string, unknown>>) : []).map((step) => ({
      number: Number(step.number ?? 0),
      name: String(step.name ?? ''),
      status: String(step.status ?? ''),
      conclusion: typeof step.conclusion === 'string' && step.conclusion ? step.conclusion : null,
      startedAt: typeof step.startedAt === 'string' && step.startedAt && !step.startedAt.startsWith('0001-01-01') ? step.startedAt : null,
      completedAt: typeof step.completedAt === 'string' && step.completedAt && !step.completedAt.startsWith('0001-01-01') ? step.completedAt : null,
    })),
  }));
}

function githubTailLinesDev(text: string, maxLines: number, maxBytes: number): { text: string; lines: number; truncated: boolean } {
  const all = String(text ?? '').split('\n');
  if (all.length && all[all.length - 1] === '') all.pop();
  let truncated = false;
  let start = 0;
  if (all.length > maxLines) {
    truncated = true;
    start = all.length - maxLines;
  }
  let joined = all.slice(start).join('\n');
  if (Buffer.byteLength(joined, 'utf8') > maxBytes) {
    truncated = true;
    let cut = joined.length - maxBytes;
    if (cut < 0) cut = 0;
    const firstNewline = joined.indexOf('\n', Math.max(0, cut));
    joined = firstNewline >= 0 ? joined.slice(firstNewline + 1) : joined.slice(cut);
  }
  return { text: joined, lines: joined ? joined.split('\n').length : 0, truncated };
}

function githubParseAuthHostsDev(text: string): { host: string; account: string } | null {
  try {
    const parsed = JSON.parse(text) as { hosts?: Record<string, Array<Record<string, unknown>>> };
    if (!parsed || typeof parsed !== 'object' || !parsed.hosts || typeof parsed.hosts !== 'object') return null;
    let fallback: { host: string; account: string } | null = null;
    for (const [hostKey, accounts] of Object.entries(parsed.hosts)) {
      if (!Array.isArray(accounts)) continue;
      for (const account of accounts) {
        if (!account || account.state !== 'success') continue;
        const login = typeof account.login === 'string' ? account.login.trim() : '';
        if (!login) continue;
        const host = typeof account.host === 'string' && account.host ? account.host : hostKey;
        if (account.active === true) return { host, account: login };
        if (!fallback) fallback = { host, account: login };
      }
    }
    return fallback;
  } catch {
    return null;
  }
}

function githubParseAuthTextDev(text: string): { host: string; account: string } | null {
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    const marker = trimmed.indexOf('Logged in to ');
    if (marker < 0) continue;
    const after = trimmed.slice(marker + 'Logged in to '.length);
    const host = after.split(/\s+/)[0] ?? '';
    const accountAt = after.indexOf('account ');
    if (!host || accountAt < 0) continue;
    const login = (after.slice(accountAt + 'account '.length).split(/\s+/)[0] ?? '').replace(/[()]/g, '');
    if (login) return { host, account: login };
  }
  return null;
}

async function githubStatusDev(repoPath: string): Promise<unknown> {
  const unavailable = { available: false, authenticated: false, account: null, host: null, repo: null, error: 'gh_missing' };
  if (!resolveGhDev()) return unavailable;
  let auth: GhDevOut;
  try {
    auth = await runGhDev(['auth', 'status', '--json', 'hosts'], null, GITHUB_READ_TIMEOUT_MS);
  } catch (error) {
    const code = githubErrorCode(error instanceof Error ? error.message : String(error));
    return { available: true, authenticated: false, account: null, host: null, repo: null, error: code === 'timeout' ? 'timeout' : 'gh_failed' };
  }
  const found = githubParseAuthHostsDev(auth.stdout) || githubParseAuthTextDev(auth.stdout) || githubParseAuthTextDev(auth.stderr);
  if (!found) {
    const combined = (auth.stderr + '\n' + auth.stdout).toLowerCase();
    return { available: true, authenticated: false, account: null, host: null, repo: null, error: combined.includes('rate limit') ? 'rate_limited' : 'gh_unauthenticated' };
  }
  try {
    const root = await githubRepoRootDev(repoPath);
    const repo = await githubResolveRepoDev(root);
    return {
      available: true,
      authenticated: true,
      account: found.account,
      host: found.host,
      repo: { owner: repo.owner, name: repo.name, defaultBranch: repo.defaultBranch, url: repo.url },
      error: null,
    };
  } catch (error) {
    const code = githubErrorCode(error instanceof Error ? error.message : String(error));
    if (code === 'gh_unauthenticated') {
      return { available: true, authenticated: false, account: null, host: found.host, repo: null, error: 'gh_unauthenticated' };
    }
    return {
      available: true,
      authenticated: true,
      account: found.account,
      host: found.host,
      repo: null,
      error: code,
    };
  }
}

async function githubWorkflowsDev(repoPath: string): Promise<unknown> {
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const out = await runGhDev(['workflow', 'list', '-R', repo.fullName, '--limit', String(GITHUB_MAX_WORKFLOWS), '--json', 'id,name,path,state'], root, GITHUB_READ_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'workflows'));
  let listed: Array<Record<string, unknown>>;
  try {
    const parsed = JSON.parse(out.stdout);
    listed = Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : [];
  } catch {
    throw new Error(githubCoded('gh_failed', 'gh returned an unexpected workflow list.'));
  }
  const workflows: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();
  for (const item of listed.slice(0, GITHUB_MAX_WORKFLOWS)) {
    const workflowPath = typeof item.path === 'string' ? item.path : '';
    if (!workflowPath) continue;
    const file = workflowPath.split('/').pop() ?? '';
    const source = await githubReadWorkflowSourceDev(root, workflowPath);
    seen.add(workflowPath);
    workflows.push({
      id: item.id === undefined || item.id === null ? null : String(item.id),
      name: typeof item.name === 'string' ? item.name : '',
      path: workflowPath,
      file,
      state: typeof item.state === 'string' ? item.state : '',
      source: source ? source.source : null,
      sourceTruncated: source ? source.truncated : false,
    });
  }
  try {
    const names = (await fs.readdir(path.join(root, '.github', 'workflows'))).sort();
    for (const name of names) {
      if (workflows.length >= GITHUB_MAX_WORKFLOWS) break;
      if (!/\.(yml|yaml)$/i.test(name)) continue;
      const rel = '.github/workflows/' + name;
      if (seen.has(rel)) continue;
      const source = await githubReadWorkflowSourceDev(root, rel);
      if (!source) continue;
      let display = name.replace(/\.(yml|yaml)$/i, '');
      for (const line of source.source.split(/\r?\n/)) {
        const withoutComment = line.includes(' #') ? line.slice(0, line.indexOf(' #')) : line;
        if (/^\s/.test(withoutComment)) continue;
        const match = withoutComment.trim().match(/^name:\s*(.+)$/);
        if (match) {
          const value = match[1].trim().replace(/^["']|["']$/g, '').trim();
          if (value && !value.startsWith('#')) {
            display = value;
            break;
          }
        }
      }
      workflows.push({ id: null, name: display, path: rel, file: name, state: 'local', source: source.source, sourceTruncated: source.truncated });
    }
  } catch {
    /* no local workflow folder */
  }
  return { workflows };
}

async function githubRunsDev(repoPath: string, workflow: string | null, limit: number | null): Promise<unknown> {
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const filter = workflow && workflow.trim() ? validateGithubWorkflowFilter(workflow) : null;
  const count = limit === null ? 30 : limit;
  if (!Number.isInteger(count) || count < 1 || count > 50) throw new Error(githubCoded('invalid_input', 'limit must be between 1 and 50.'));
  const args = ['run', 'list', '-R', repo.fullName, '--limit', String(count), '--json', 'databaseId,number,workflowName,displayTitle,event,headBranch,headSha,status,conclusion,createdAt,startedAt,updatedAt,url,attempt'];
  if (filter) args.push('--workflow', filter);
  const out = await runGhDev(args, root, GITHUB_READ_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'runs'));
  let parsed: unknown;
  try {
    parsed = JSON.parse(out.stdout);
  } catch {
    throw new Error(githubCoded('gh_failed', 'gh returned an unexpected run list.'));
  }
  const runs = Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>).map(githubRunFieldsDev) : [];
  return { runs };
}

async function githubRunDev(repoPath: string, rawId: string): Promise<unknown> {
  const id = validateGithubRunId(rawId);
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const out = await runGhDev(['run', 'view', id, '-R', repo.fullName, '--json', 'databaseId,number,workflowName,displayTitle,event,headBranch,headSha,status,conclusion,createdAt,startedAt,updatedAt,url,attempt,jobs'], root, GITHUB_READ_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'run'));
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(out.stdout) as Record<string, unknown>;
  } catch {
    throw new Error(githubCoded('gh_failed', 'gh returned an unexpected run.'));
  }
  return { run: { ...githubRunFieldsDev(parsed), jobs: githubJobsDev(parsed) } };
}

async function githubLogDev(repoPath: string, rawId: string, jobId: string | null, failedOnly: boolean, maxLines: number | null): Promise<unknown> {
  const id = validateGithubRunId(rawId);
  const job = jobId && jobId.trim() ? validateGithubJobId(jobId) : null;
  const lines = maxLines === null ? GITHUB_MAX_LOG_LINES : maxLines;
  if (!Number.isInteger(lines) || lines < 1 || lines > 1000) throw new Error(githubCoded('invalid_input', 'maxLines must be between 1 and 1000.'));
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const args = ['run', 'view', id];
  if (job) args.push('--job', job);
  args.push(failedOnly ? '--log-failed' : '--log', '-R', repo.fullName);
  const out = await runGhDev(args, root, GITHUB_READ_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'log'));
  return githubTailLinesDev(out.stdout, lines, GITHUB_MAX_LOG_BYTES);
}

async function githubDispatchDev(repoPath: string, workflowRaw: string, refRaw: string, inputsRaw: unknown): Promise<unknown> {
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const file = validateGithubWorkflowFile(workflowRaw);
  const gitRef = validateGithubRef(refRaw);
  const inputs = validateGithubInputs(inputsRaw);
  const rel = '.github/workflows/' + file;
  const source = await githubReadWorkflowSourceDev(root, rel);
  if (!source) throw new Error(githubCoded('not_a_workflow', 'No workflow file ' + file + ' in this repository.'));
  if (!workflowDeclaresDispatchDev(source.source)) throw new Error(githubCoded('dispatch_disabled', file + ' does not declare workflow_dispatch.'));
  const args = ['workflow', 'run', file, '--ref', gitRef];
  for (const [key, value] of inputs) args.push('-f', key + '=' + value);
  args.push('-R', repo.fullName);
  const out = await runGhDev(args, root, GITHUB_WRITE_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'dispatch'));
  return { dispatched: true };
}

async function githubRerunDev(repoPath: string, rawId: string, failedOnly: boolean): Promise<unknown> {
  const id = validateGithubRunId(rawId);
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const args = ['run', 'rerun', id];
  if (failedOnly) args.push('--failed');
  args.push('-R', repo.fullName);
  const out = await runGhDev(args, root, GITHUB_WRITE_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'rerun'));
  return { rerun: true };
}

async function githubCancelDev(repoPath: string, rawId: string): Promise<unknown> {
  const id = validateGithubRunId(rawId);
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const out = await runGhDev(['run', 'cancel', id, '-R', repo.fullName], root, GITHUB_WRITE_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'cancel'));
  return { cancelled: true };
}

async function githubOpenRunDev(repoPath: string, rawId: string): Promise<unknown> {
  validateGithubRunId(rawId);
  await githubRepoRootDev(repoPath);
  throw new Error(githubCoded('unsupported', 'Opening the browser is available in the Lantern desktop app.'));
}
function validateGithubNumber(raw: unknown): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 99_999_999) throw new Error(githubCoded('invalid_input', 'Number must be a positive integer.'));
  return value;
}

function validateGithubState(raw: unknown): string {
  const state = raw == null || String(raw).trim() === '' ? 'open' : String(raw).trim().toLowerCase();
  if (!['open', 'closed', 'merged', 'all'].includes(state)) throw new Error(githubCoded('invalid_input', 'state must be open, closed, merged or all.'));
  return state;
}

function validateGithubLimit(raw: unknown): number {
  const count = raw == null ? 30 : Number(raw);
  if (!Number.isInteger(count) || count < 1 || count > 50) throw new Error(githubCoded('invalid_input', 'limit must be between 1 and 50.'));
  return count;
}

function githubChecksDev(raw: unknown): Array<{ name: string; status: string; conclusion: string | null }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ name: string; status: string; conclusion: string | null }> = [];
  for (const item of raw as Array<Record<string, unknown>>) {
    if (!item || typeof item !== 'object') continue;
    const kind = String(item.__typename ?? '');
    const name = kind === 'StatusContext' ? String(item.context ?? '') : String(item.name ?? '');
    if (!name) continue;
    let status = 'in_progress';
    let conclusion: string | null = null;
    if (kind === 'StatusContext') {
      const state = String(item.state ?? '').toLowerCase();
      if (state === 'success') { status = 'completed'; conclusion = 'success'; }
      else if (state === 'pending' || state === 'expected') { status = 'in_progress'; }
      else { status = 'completed'; conclusion = 'failure'; }
    } else {
      const rawStatus = String(item.status ?? '').toLowerCase();
      status = rawStatus === 'completed' ? 'completed' : ['queued', 'pending', 'waiting'].includes(rawStatus) ? 'queued' : 'in_progress';
      const rawConclusion = String(item.conclusion ?? '').toLowerCase();
      conclusion = rawConclusion || null;
    }
    out.push({ name, status, conclusion });
  }
  return out;
}

function githubPullDev(value: Record<string, unknown>, detail: boolean): Record<string, unknown> {
  const head = String(value.headRefName ?? '');
  const author = (value.author ?? {}) as Record<string, unknown>;
  const review = String(value.reviewDecision ?? '').toLowerCase();
  const labels = Array.isArray(value.labels) ? value.labels.map((label) => typeof label === 'string' ? label : String((label as Record<string, unknown>)?.name ?? '')).filter(Boolean) : [];
  const pull: Record<string, unknown> = {
    number: Number(value.number ?? 0),
    title: String(value.title ?? ''),
    state: String(value.state ?? '').toLowerCase(),
    isDraft: value.isDraft === true,
    author: String(author.login ?? ''),
    authorIsBot: author.is_bot === true,
    headRefName: head,
    baseRefName: String(value.baseRefName ?? ''),
    mergeable: String(value.mergeable ?? '').toLowerCase(),
    reviewDecision: review || null,
    updatedAt: String(value.updatedAt ?? ''),
    url: String(value.url ?? ''),
    labels,
    autoQueue: head.startsWith('auto/'),
    checks: githubChecksDev(value.statusCheckRollup),
  };
  if (detail) {
    const body = String(value.body ?? '');
    pull.body = body.length > 4000 ? body.slice(0, 3999) + '…' : body;
    pull.additions = Number(value.additions ?? 0);
    pull.deletions = Number(value.deletions ?? 0);
    pull.changedFiles = Number(value.changedFiles ?? 0);
    pull.commentsCount = Array.isArray(value.comments) ? value.comments.length : Number(value.comments ?? 0);
    pull.commitsCount = Array.isArray(value.commits) ? value.commits.length : Number(value.commits ?? 0);
  }
  return pull;
}

function githubIssueDev(value: Record<string, unknown>, detail: boolean): Record<string, unknown> {
  const author = (value.author ?? {}) as Record<string, unknown>;
  const labels = Array.isArray(value.labels) ? value.labels.map((label) => typeof label === 'string' ? label : String((label as Record<string, unknown>)?.name ?? '')).filter(Boolean) : [];
  const issue: Record<string, unknown> = {
    number: Number(value.number ?? 0),
    title: String(value.title ?? ''),
    state: String(value.state ?? '').toLowerCase(),
    author: String(author.login ?? ''),
    labels,
    commentsCount: Array.isArray(value.comments) ? value.comments.length : Number(value.comments ?? 0),
    updatedAt: String(value.updatedAt ?? ''),
    url: String(value.url ?? ''),
  };
  if (detail) {
    const body = String(value.body ?? '');
    issue.body = body.length > 4000 ? body.slice(0, 3999) + '…' : body;
  }
  return issue;
}

async function githubPullsDev(repoPath: string, stateRaw: string | null, limitRaw: number | null): Promise<unknown> {
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const state = validateGithubState(stateRaw);
  const count = validateGithubLimit(limitRaw);
  const fields = 'number,title,state,isDraft,author,headRefName,baseRefName,mergeable,reviewDecision,updatedAt,url,labels,statusCheckRollup';
  const out = await runGhDev(['pr', 'list', '-R', repo.fullName, '--state', state, '--limit', String(count), '--json', fields], root, GITHUB_READ_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'pull requests'));
  let parsed: unknown;
  try { parsed = JSON.parse(out.stdout); } catch { throw new Error(githubCoded('gh_failed', 'gh returned an unexpected pull request list.')); }
  const pulls = Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>).map((item) => githubPullDev(item, false)) : [];
  return { pulls };
}

async function githubPullDevCall(repoPath: string, rawNumber: unknown): Promise<unknown> {
  const number = validateGithubNumber(rawNumber);
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const fields = 'number,title,state,isDraft,author,headRefName,baseRefName,mergeable,reviewDecision,updatedAt,url,labels,statusCheckRollup,body,additions,deletions,changedFiles,comments,commits';
  const out = await runGhDev(['pr', 'view', String(number), '-R', repo.fullName, '--json', fields], root, GITHUB_READ_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'pull request'));
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(out.stdout) as Record<string, unknown>; } catch { throw new Error(githubCoded('gh_failed', 'gh returned an unexpected pull request.')); }
  return { pull: githubPullDev(parsed, true) };
}

async function githubIssuesDev(repoPath: string, stateRaw: string | null, limitRaw: number | null): Promise<unknown> {
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  let state = validateGithubState(stateRaw);
  if (state === 'merged') state = 'closed';
  const count = validateGithubLimit(limitRaw);
  const fields = 'number,title,state,author,labels,updatedAt,url,comments';
  const out = await runGhDev(['issue', 'list', '-R', repo.fullName, '--state', state, '--limit', String(count), '--json', fields], root, GITHUB_READ_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'issues'));
  let parsed: unknown;
  try { parsed = JSON.parse(out.stdout); } catch { throw new Error(githubCoded('gh_failed', 'gh returned an unexpected issue list.')); }
  const issues = Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>).map((item) => githubIssueDev(item, false)) : [];
  return { issues };
}

async function githubIssueDevCall(repoPath: string, rawNumber: unknown): Promise<unknown> {
  const number = validateGithubNumber(rawNumber);
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const fields = 'number,title,state,author,labels,updatedAt,url,comments,body';
  const out = await runGhDev(['issue', 'view', String(number), '-R', repo.fullName, '--json', fields], root, GITHUB_READ_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'issue'));
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(out.stdout) as Record<string, unknown>; } catch { throw new Error(githubCoded('gh_failed', 'gh returned an unexpected issue.')); }
  return { issue: githubIssueDev(parsed, true) };
}

async function githubBranchesDev(repoPath: string, limitRaw: number | null): Promise<unknown> {
  const root = await githubRepoRootDev(repoPath);
  const repo = await githubResolveRepoDev(root);
  const count = validateGithubLimit(limitRaw);
  const out = await runGhDev(['api', 'repos/' + repo.fullName + '/branches?per_page=' + String(count)], root, GITHUB_READ_TIMEOUT_MS);
  if (!out.ok) throw new Error(classifyGithubFailure(out, 'branches'));
  let parsed: unknown;
  try { parsed = JSON.parse(out.stdout); } catch { throw new Error(githubCoded('gh_failed', 'gh returned an unexpected branch list.')); }
  const branches = (Array.isArray(parsed) ? parsed as Array<Record<string, unknown>> : []).map((item) => {
    const name = String(item.name ?? '');
    const commit = (item.commit ?? {}) as Record<string, unknown>;
    const inner = (commit.commit ?? {}) as Record<string, unknown>;
    const message = String(inner.message ?? '').split(/\r?\n/)[0] ?? '';
    const committer = (inner.committer ?? inner.author ?? {}) as Record<string, unknown>;
    return {
      name,
      isDefault: !!name && name === repo.defaultBranch,
      protected: item.protected === true,
      autoQueue: name.startsWith('auto/'),
      sha: String(commit.sha ?? ''),
      commit: message.trim(),
      updatedAt: typeof committer.date === 'string' ? committer.date : null,
    };
  }).sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''));
  });
  return { branches };
}

async function githubOpenPathDev(repoPath: string, targetRaw: string): Promise<unknown> {
  const target = String(targetRaw ?? '').trim();
  const match = target.match(/^(pull|issues)\/(\d{1,20})$/);
  const tree = target.match(/^tree\/([A-Za-z0-9._/-]{1,100})$/);
  if (!match && !(tree && !tree[1].startsWith('-') && !tree[1].includes('..'))) throw new Error(githubCoded('invalid_input', 'Unknown GitHub path.'));
  await githubRepoRootDev(repoPath);
  throw new Error(githubCoded('unsupported', 'Opening the browser is available in the Lantern desktop app.'));
}

async function pluginCommandDev(command: string, body: Record<string, unknown>): Promise<unknown> {
  const pluginId = String(body.pluginId ?? '');
  switch (command) {
    case 'plugin_storage_get':
      return devPluginStorageGet(pluginId, String(body.repoPath ?? ''), String(body.key ?? ''));
    case 'plugin_storage_set':
      return devPluginStorageSet(pluginId,  String(body.repoPath ?? ''), String(body.key ?? ''), body.value);
    case 'plugin_storage_delete':
      return devPluginStorageDelete(pluginId,  String(body.repoPath ?? ''), String(body.key ?? ''));
    case 'plugin_storage_list':
      return devPluginStorageList(pluginId,  String(body.repoPath ?? ''));
    case 'plugin_storage_clear':
      return devPluginStorageClear(pluginId,  String(body.repoPath ?? ''));
    case 'plugin_workspace_info':
      return devWorkspaceInfo(pluginId,  String(body.repoPath ?? ''));
    case 'plugin_workspace_files':
      return devWorkspaceFiles(pluginId,  String(body.repoPath ?? ''), String(body.subpath ?? ''));
    case 'plugin_workspace_read_text':
      return devWorkspaceReadText(pluginId,  String(body.repoPath ?? ''), String(body.path ?? ''));
    case 'plugin_workspace_write_text':
      return devWorkspaceWriteText(pluginId,  String(body.repoPath ?? ''), String(body.path ?? ''), String(body.text ?? ''));
    case 'plugin_capture_html':
      return devWorkspaceCaptureHtml(pluginId, String(body.repoPath ?? ''), String(body.source ?? ''), body.width, body.height, String(body.output ?? ''));
    case 'plugin_workspace_asset_base':
      return devWorkspaceAssetBase(pluginId,  String(body.repoPath ?? ''), body.web === true, body.network);
    case 'plugin_workspace_agent_root':
      return devWorkspaceAgentRoot(pluginId,  String(body.repoPath ?? ''), body.folder == null ? null : String(body.folder));
    case 'plugin_data_clear':
      return devPluginDataClear(pluginId,  String(body.repoPath ?? ''));
    case 'plugin_github_status':
      return githubStatusDev(String(body.repoPath ?? ''));
    case 'plugin_github_workflows':
      return githubWorkflowsDev(String(body.repoPath ?? ''));
    case 'plugin_github_runs':
      return githubRunsDev(String(body.repoPath ?? ''), body.workflow == null ? null : String(body.workflow), body.limit == null ? null : Number(body.limit));
    case 'plugin_github_run':
      return githubRunDev(String(body.repoPath ?? ''), String(body.id ?? ''));
    case 'plugin_github_log':
      return githubLogDev(String(body.repoPath ?? ''), String(body.id ?? ''), body.jobId == null ? null : String(body.jobId), body.failedOnly === true, body.maxLines == null ? null : Number(body.maxLines));
    case 'plugin_github_dispatch':
      return githubDispatchDev(String(body.repoPath ?? ''), String(body.workflow ?? ''), String(body.refName ?? ''), body.inputs ?? null);
    case 'plugin_github_rerun':
      return githubRerunDev(String(body.repoPath ?? ''), String(body.id ?? ''), body.failedOnly === true);
    case 'plugin_github_cancel':
      return githubCancelDev(String(body.repoPath ?? ''), String(body.id ?? ''));
    case 'plugin_github_open_run':
      return githubOpenRunDev(String(body.repoPath ?? ''), String(body.id ?? ''));
    case 'plugin_github_pulls':
      return githubPullsDev(String(body.repoPath ?? ''), body.state == null ? null : String(body.state), body.limit == null ? null : Number(body.limit));
    case 'plugin_github_pull':
      return githubPullDevCall(String(body.repoPath ?? ''), body.number);
    case 'plugin_github_issues':
      return githubIssuesDev(String(body.repoPath ?? ''), body.state == null ? null : String(body.state), body.limit == null ? null : Number(body.limit));
    case 'plugin_github_issue':
      return githubIssueDevCall(String(body.repoPath ?? ''), body.number);
    case 'plugin_github_branches':
      return githubBranchesDev(String(body.repoPath ?? ''), body.limit == null ? null : Number(body.limit));
    case 'plugin_github_open_path':
      return githubOpenPathDev(String(body.repoPath ?? ''), String(body.target ?? ''));
    default:
      throw new Error('Unknown plugin dev command: ' + command);
  }
}

function validateDevSkillPath(input: unknown): string {
  const value = String(input ?? '').trim();
  if (!value) throw new Error('Each skills entry needs a relative path to a .md file.');
  if (value.length > 120) throw new Error('A skill path is longer than 120 characters.');
  if (value.includes('\\') || value.includes('\0') || value.startsWith('/')) throw new Error('Skill paths must be relative paths inside the plugin folder.');
  const parts = value.split('/');
  if (parts.length > 4) throw new Error('A skill path can be at most 4 folders deep.');
  for (const part of parts) {
    if (!part || part === '.' || part === '..') throw new Error('Skill paths cannot contain empty, . or .. segments.');
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$/.test(part)) throw new Error('Each skill path segment must start with a letter, digit or underscore and use only letters, digits, dots, underscores and hyphens.');
  }
  if (!parts[parts.length - 1].toLowerCase().endsWith('.md')) throw new Error('Skill files must end in .md.');
  return value;
}

async function readLocalPluginSkillsDev(body: Record<string, unknown>): Promise<Array<{ path: string; text: string }>> {
  const pluginDirRaw = String(body.pluginDir ?? '').trim();
  if (!pluginDirRaw) throw new Error('A plugin folder path is required.');
  let root: string;
  try { root = realpathSync(path.resolve(expandHome(pluginDirRaw))); } catch { throw new Error('Folder not found: ' + pluginDirRaw); }
  if (!statSync(root).isDirectory()) throw new Error('Not a folder: ' + pluginDirRaw);
  const skills = Array.isArray(body.skills) ? body.skills : [];
  if (!skills.length) throw new Error('The plugin does not declare any skill files.');
  if (skills.length > 8) throw new Error('A plugin can declare at most 8 skill files.');
  const out: Array<{ path: string; text: string }> = [];
  let total = 0;
  for (const raw of skills) {
    const rel = validateDevSkillPath(raw);
    let real: string;
    try { real = realpathSync(path.join(root, rel)); } catch { throw new Error('The skill file ' + rel + ' was not found in the plugin folder.'); }
    if (!real.startsWith(root + path.sep)) throw new Error('The skill file must stay inside the plugin folder.');
    const meta = statSync(real);
    if (!meta.isFile()) throw new Error('The skill file ' + rel + ' is not a file.');
    if (meta.size > 8 * 1024) throw new Error('The skill file ' + rel + ' is larger than 8 KB.');
    const bytes = await fs.readFile(real);
    if (bytes.includes(0)) throw new Error('The skill file ' + rel + ' is not plain text.');
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw new Error('The skill file ' + rel + ' is not valid UTF-8 text.'); }
    total += Buffer.byteLength(text, 'utf8');
    if (total > 40 * 1024) throw new Error('Plugin skills are larger than 40 KB in total.');
    out.push({ path: rel, text });
  }
  return out;
}

const STATE_FILE = '.lantern-dev-state.json';

async function getStateDev(): Promise<unknown | null> {
  try {
    return JSON.parse(await fs.readFile(path.join(process.cwd(), STATE_FILE), 'utf8'));
  } catch {
    return null;
  }
}

async function setStateDev(state: unknown): Promise<void> {
  await fs.writeFile(path.join(process.cwd(), STATE_FILE), JSON.stringify(state, null, 2) + '\n', 'utf8');
}

function detectAgentsDev(): string[] {
  const found: string[] = [];
  const pathDirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  const extra = [path.join(os.homedir(), '.local', 'bin'), path.join(os.homedir(), '.bun', 'bin'), '/opt/homebrew/bin', '/usr/local/bin'];
  const dirs = [...pathDirs, ...extra];
  for (const name of ['opencode', 'codex', 'claude']) {
    if (dirs.some((dir) => existsSync(path.join(dir, name)))) found.push(name);
  }
  return found;
}

/* ---------- LSP (dev preview only; mirrors src-tauri/src/lsp.rs) ---------- */

interface DevLspSession {
  key: string;
  server: string;
  root: string;
  child: ReturnType<typeof spawn>;
  pending: Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>;
  nextId: number;
  diagnostics: Map<string, unknown[]>;
  documents: Map<string, number>;
  buffer: Buffer;
  stderrTail: string;
}

const devLspSessions = new Map<string, DevLspSession>();

function normalizeLspLanguage(language: string): 'python' | 'typescript' | null {
  const lower = language.toLowerCase();
  if (lower === 'python' || lower === 'py') return 'python';
  if (['typescript', 'ts', 'tsx', 'javascript', 'js', 'jsx'].includes(lower)) return 'typescript';
  return null;
}

function toolSearchDirs(): string[] {
  const dirs: string[] = [];
  dirs.push(path.join(process.cwd(), '.tools', 'node_modules', '.bin'));
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) if (dir) dirs.push(dir);
  dirs.push(
    path.join(os.homedir(), '.local', 'bin'),
    path.join(os.homedir(), '.bun', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  );
  const nvmRoot = path.join(os.homedir(), '.nvm', 'versions', 'node');
  try {
    for (const version of readdirSync(nvmRoot).sort().reverse()) {
      dirs.push(path.join(nvmRoot, version, 'bin'));
    }
  } catch {
    // No nvm install.
  }
  return dirs;
}

function resolveLspServer(language: 'python' | 'typescript'): { display: string; bin: string } | null {
  const envKey = language === 'python' ? 'LANTERN_PYRIGHT_LANGESERVER' : 'LANTERN_TYPESCRIPT_LANGSERVER';
  const candidates = language === 'python' ? ['pyright-langserver', 'basedpyright-langserver'] : ['typescript-language-server'];
  const display = language === 'python' ? 'pyright' : 'typescript-language-server';
  const explicit = process.env[envKey];
  if (explicit && existsSync(explicit) && statSync(explicit).isFile()) return { display, bin: explicit };
  for (const name of candidates) {
    for (const dir of toolSearchDirs()) {
      const candidate = path.join(dir, name);
      if (existsSync(candidate) && statSync(candidate).isFile()) return { display, bin: candidate };
    }
  }
  return null;
}

function lspWrite(session: DevLspSession, message: unknown): void {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  const stdin = session.child.stdin;
  if (!stdin || stdin.destroyed) return;
  stdin.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii'), body]));
}

function lspRequest(session: DevLspSession, method: string, params: unknown, timeoutMs = 12_000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const id = session.nextId++;
    const timer = setTimeout(() => {
      session.pending.delete(id);
      reject(new Error(`LSP request ${method} timed out`));
    }, timeoutMs);
    session.pending.set(id, { resolve, reject, timer });
    lspWrite(session, { jsonrpc: '2.0', id, method, params });
  });
}

function lspNotify(session: DevLspSession, method: string, params: unknown): void {
  lspWrite(session, { jsonrpc: '2.0', method, params });
}

function lspHandleMessage(session: DevLspSession, message: Record<string, unknown>): void {
  const method = typeof message.method === 'string' ? message.method : null;
  if (method) {
    if (method === 'textDocument/publishDiagnostics') {
      const params = (message.params ?? {}) as { uri?: string; diagnostics?: unknown[] };
      if (params.uri) session.diagnostics.set(params.uri, Array.isArray(params.diagnostics) ? params.diagnostics : []);
    } else if (message.id !== undefined) {
      lspWrite(session, { jsonrpc: '2.0', id: message.id, result: null });
    }
    return;
  }
  if (typeof message.id === 'number') {
    const pending = session.pending.get(message.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    session.pending.delete(message.id);
    const error = message.error as { message?: string } | undefined;
    if (error) pending.reject(new Error(error.message ?? 'LSP error'));
    else pending.resolve(message.result);
  }
}

function lspConsumeBuffer(session: DevLspSession): void {
  for (;;) {
    const headerEnd = session.buffer.indexOf('\r\n\r\n');
    if (headerEnd === -1) return;
    const header = session.buffer.subarray(0, headerEnd).toString('ascii');
    const match = /content-length:\s*(\d+)/i.exec(header);
    if (!match) {
      session.buffer = session.buffer.subarray(headerEnd + 4);
      continue;
    }
    const length = Number(match[1]);
    const total = headerEnd + 4 + length;
    if (session.buffer.length < total) return;
    const body = session.buffer.subarray(headerEnd + 4, total).toString('utf8');
    session.buffer = session.buffer.subarray(total);
    try {
      lspHandleMessage(session, JSON.parse(body) as Record<string, unknown>);
    } catch {
      // Ignore malformed messages from the language server.
    }
  }
}

async function ensureLspSessionDev(rawRepo: string, rawLanguage: string): Promise<DevLspSession> {
  const language = normalizeLspLanguage(rawLanguage);
  if (!language) throw new Error(`No language server configured for ${rawLanguage}.`);
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const key = `${root}|${language}`;
  const existing = devLspSessions.get(key);
  if (existing && existing.child.exitCode === null) return existing;
  if (existing) devLspSessions.delete(key);
  const server = resolveLspServer(language);
  if (!server) {
    const hint = language === 'python'
      ? 'Install pyright in app/.tools or set LANTERN_PYRIGHT_LANGESERVER.'
      : 'Install typescript-language-server in app/.tools or set LANTERN_TYPESCRIPT_LANGSERVER.';
    throw new Error(`Language server unavailable for ${language}. ${hint}`);
  }
  // Stop sessions for other roots so only one repo is served at a time.
  for (const [sessionKey, session] of [...devLspSessions.entries()]) {
    if (!sessionKey.startsWith(`${root}|`)) {
      session.child.kill();
      devLspSessions.delete(sessionKey);
    }
  }
  const dirs = [path.dirname(server.bin), ...toolSearchDirs()];
  const child = spawn(server.bin, ['--stdio'], {
    cwd: root,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', PATH: dirs.join(path.delimiter) },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const session: DevLspSession = {
    key,
    server: server.display,
    root,
    child,
    pending: new Map(),
    nextId: 1,
    diagnostics: new Map(),
    documents: new Map(),
    buffer: Buffer.alloc(0),
    stderrTail: '',
  };
  child.stdout?.on('data', (chunk: Buffer) => {
    session.buffer = Buffer.concat([session.buffer, chunk]);
    lspConsumeBuffer(session);
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    session.stderrTail = (session.stderrTail + chunk.toString('utf8')).slice(-2400);
  });
  child.on('exit', () => {
    for (const pending of session.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(server.display + ' exited'));
    }
    session.pending.clear();
    if (devLspSessions.get(key) === session) devLspSessions.delete(key);
  });
  const rootUri = pathToFileURL(root).toString();
  try {
    await lspRequest(session, 'initialize', {
      processId: null,
      rootUri,
      workspaceFolders: [{ uri: rootUri, name: path.basename(root) }],
      capabilities: {
        textDocument: {
          hover: { contentFormat: ['markdown', 'plaintext'] },
          definition: { linkSupport: true },
          publishDiagnostics: { relatedInformation: false },
        },
        workspace: { configuration: true },
      },
    }, 25_000);
    lspNotify(session, 'initialized', {});
  } catch (error) {
    child.kill();
    throw new Error(`${server.display} initialize failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  devLspSessions.set(key, session);
  return session;
}

function safeRelComponents(relPath: string): string {
  const clean = String(relPath ?? '').replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length === 0 || parts.some((part) => part === '..')) throw new Error('Invalid file path.');
  return parts.join('/');
}

async function lspLocationDev(repoPath: string, relPath: string): Promise<{ root: string; rel: string; abs: string; uri: string }> {
  const root = await fs.realpath(path.resolve(expandHome(String(repoPath ?? '').trim())));
  const rel = safeRelComponents(relPath);
  const abs = path.resolve(root, rel);
  if (!abs.startsWith(root + path.sep) && abs !== root) throw new Error('File is outside the repository.');
  return { root, rel, abs, uri: pathToFileURL(abs).toString() };
}

async function lspOpenFileDev(repoPath: string, language: string, relPath: string, text: string) {
  const { root, rel, uri } = await lspLocationDev(repoPath, relPath);
  const session = await ensureLspSessionDev(root, language);
  const lower = rel.toLowerCase();
  const languageId = normalizeLspLanguage(language) === 'python'
    ? 'python'
    : lower.endsWith('.tsx') ? 'typescriptreact' : lower.endsWith('.jsx') ? 'javascriptreact' : lower.endsWith('.js') ? 'javascript' : 'typescript';
  const nextVersion = (session.documents.get(uri) ?? 0) + 1;
  const firstOpen = nextVersion === 1;
  session.documents.set(uri, nextVersion);
  if (firstOpen) {
    lspNotify(session, 'textDocument/didOpen', { textDocument: { uri, languageId, version: nextVersion, text } });
  } else {
    lspNotify(session, 'textDocument/didChange', { textDocument: { uri, version: nextVersion }, contentChanges: [{ text }] });
  }
  return { server: session.server, root, fileUri: uri };
}

async function lspDiagnosticsDev(repoPath: string, language: string, relPath: string) {
  const { root, uri } = await lspLocationDev(repoPath, relPath);
  const languageNorm = normalizeLspLanguage(language);
  if (!languageNorm) return { ready: false, diagnostics: [] };
  const session = devLspSessions.get(`${root}|${languageNorm}`);
  if (!session) return { ready: false, diagnostics: [] };
  const entry = session.diagnostics.get(uri);
  return entry ? { ready: true, diagnostics: entry } : { ready: false, diagnostics: [] };
}

function hoverTextDev(contents: unknown): string | null {
  if (typeof contents === 'string') return contents.trim() || null;
  if (Array.isArray(contents)) {
    const parts = contents.map(hoverTextDev).filter((part): part is string => Boolean(part));
    return parts.length ? parts.join('\n\n') : null;
  }
  if (contents && typeof contents === 'object' && 'value' in contents) {
    const value = (contents as { value?: unknown }).value;
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }
  return null;
}

async function lspHoverDev(repoPath: string, language: string, relPath: string, line: number, character: number) {
  const { root, uri } = await lspLocationDev(repoPath, relPath);
  const languageNorm = normalizeLspLanguage(language);
  if (!languageNorm) throw new Error(`No language server configured for ${language}.`);
  const session = devLspSessions.get(`${root}|${languageNorm}`);
  if (!session) throw new Error('Language server is not running for this file. Open the file first.');
  const result = await lspRequest(session, 'textDocument/hover', {
    textDocument: { uri },
    position: { line, character },
  });
  const contents = result && typeof result === 'object' ? hoverTextDev((result as { contents?: unknown }).contents) : null;
  return { contents };
}

interface DevLocation { path: string; line: number; column: number }

function pushLocationDev(locations: DevLocation[], value: unknown, root: string): void {
  if (!value || typeof value !== 'object') return;
  const entry = value as Record<string, unknown>;
  let uri = typeof entry.uri === 'string' ? entry.uri : typeof entry.targetUri === 'string' ? entry.targetUri : null;
  const range = (entry.range ?? entry.targetSelectionRange ?? entry.targetRange ?? null) as { start?: { line?: number; character?: number } } | null;
  if (!uri) return;
  if (uri.startsWith('file://')) {
    try {
      const abs = fileURLToPath(uri);
      const rel = abs.startsWith(root + path.sep) ? path.relative(root, abs).split(path.sep).join('/') : abs;
      const location = { path: rel, line: (range?.start?.line ?? 0) + 1, column: (range?.start?.character ?? 0) + 1 };
      if (!locations.some((item) => item.path === location.path && item.line === location.line && item.column === location.column)) {
        locations.push(location);
      }
    } catch {
      // Ignore invalid file URIs.
    }
  }
}

async function lspDefinitionDev(repoPath: string, language: string, relPath: string, line: number, character: number): Promise<DevLocation[]> {
  const { root, uri } = await lspLocationDev(repoPath, relPath);
  const languageNorm = normalizeLspLanguage(language);
  if (!languageNorm) throw new Error(`No language server configured for ${language}.`);
  const session = devLspSessions.get(`${root}|${languageNorm}`);
  if (!session) throw new Error('Language server is not running for this file. Open the file first.');
  const result = await lspRequest(session, 'textDocument/definition', {
    textDocument: { uri },
    position: { line, character },
  });
  const locations: DevLocation[] = [];
  if (Array.isArray(result)) for (const item of result) pushLocationDev(locations, item, root);
  else if (result) pushLocationDev(locations, result, root);
  return locations.slice(0, 12);
}

function lspShutdownDev(): null {
  for (const session of devLspSessions.values()) session.child.kill();
  devLspSessions.clear();
  return null;
}

/* ---------- ACP interactive agent (dev preview only; mirrors src-tauri/src/acp.rs) ---------- */

interface DevAgentConfigOption {
  id: string;
  name?: string;
  description?: string;
  category?: string;
  type?: string;
  currentValue?: string;
  options?: Array<{ value: string; name?: string; description?: string }>;
}

type DevProviderId = 'opencode' | 'codex' | 'claude';

interface DevProviderSpec {
  id: DevProviderId;
  name: string;
  binary: string;
  envVar: string;
  args: string[];
  packageName?: string;
  packageVersion?: string;
}

const DEV_PROVIDER_SPECS: Record<DevProviderId, DevProviderSpec> = {
  opencode: { id: 'opencode', name: 'OpenCode', binary: 'opencode', envVar: 'LANTERN_OPENCODE_BIN', args: ['acp'] },
  codex: {
    id: 'codex', name: 'Codex', binary: 'codex-acp', envVar: 'LANTERN_CODEX_ACP_BIN', args: [],
    packageName: '@agentclientprotocol/codex-acp', packageVersion: '2.18.0',
  },
  claude: {
    id: 'claude', name: 'Claude', binary: 'claude-agent-acp', envVar: 'LANTERN_CLAUDE_AGENT_ACP_BIN', args: [],
    packageName: '@agentclientprotocol/claude-agent-acp', packageVersion: '0.119.2',
  },
};

const DEV_PROVIDER_ORDER: DevProviderId[] = ['opencode', 'codex', 'claude'];

function devProviderId(raw: unknown): DevProviderId {
  const value = String(raw ?? '').trim().toLowerCase();
  if (!value || value === 'opencode') return 'opencode';
  if (value === 'codex') return 'codex';
  if (value === 'claude') return 'claude';
  throw new Error('Unknown agent provider: ' + value);
}

function devProviderLabel(provider: DevProviderId): string {
  return DEV_PROVIDER_SPECS[provider].name + ' ACP';
}

interface DevSubagentInfo {
  parent: string;
  depth: number;
  title: string | null;
  description: string | null;
  state: string;
  stopReason: string | null;
  cancelable: boolean;
}

interface DevPendingElicitation {
  jsonrpcId: unknown;
  sessionId: string;
  subagentId: string | null;
  schema: Record<string, unknown>;
}

interface DevPendingPermission {
  jsonrpcId: unknown;
  sessionId: string;
  subagentId: string | null;
  promptKind: 'read' | 'plan_edit';
  folders: string[];
  targets: string[];
  options: Array<Record<string, unknown>>;
}

interface DevOpencodeChild {
  id: string;
  parentId: string;
  depth: number;
  title: string | null;
}

interface DevAcpRuntime {
  provider: DevProviderId;
  repoPath: string;
  child: ReturnType<typeof spawn>;
  nextId: number;
  pending: Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>;
  prompts: Map<number, string>;
  suppressSession: string | null;
  events: Array<Record<string, unknown>>;
  stderrTail: string;
  alive: boolean;
  buffer: string;
  sessionGrants: Map<string, string[]>;
  sessionReadGrants: Map<string, string[]>;
  sessionModes: Map<string, string>;
  sessionOptions: Map<string, DevAgentConfigOption[]>;
  subagents: Map<string, DevSubagentInfo>;
  elicitations: Map<string, DevPendingElicitation>;
  nextElicitation: number;
  permissions: Map<string, DevPendingPermission>;
  nextPermission: number;
}

interface DevAcpOneShot {
  provider: DevProviderId;
  child: ReturnType<typeof spawn>;
  pending: Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>;
  nextId: number;
  activeSession: string | null;
  text: string;
  toolCalls: number;
  denied: number;
  events: Array<Record<string, unknown>>;
  stderrTail: string;
  buffer: string;
}

const devAcpRuntime = new Map<string, DevAcpRuntime>();

function devManagedToolsDir(): string {
  return process.env.LANTERN_TOOLS_DIR || path.join(process.cwd(), '.lantern-dev-tools');
}

function devManagedBinDir(): string {
  return path.join(devManagedToolsDir(), 'node_modules', '.bin');
}

function findProviderBinDev(provider: DevProviderId): string | null {
  const spec = DEV_PROVIDER_SPECS[provider];
  const explicit = process.env[spec.envVar];
  if (explicit) return existsSync(explicit) && statSync(explicit).isFile() ? explicit : null;
  const dirs = [...toolSearchDirs(), devManagedBinDir()];
  for (const dir of dirs) {
    const candidate = path.join(dir, spec.binary);
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** The provider's own CLI on the machine (opencode / codex / claude), separate from Codex/Claude ACP adapters. */
function findProviderCliDev(provider: DevProviderId): string | null {
  if (provider === 'opencode') return findProviderBinDev(provider);
  for (const dir of toolSearchDirs()) {
    const candidate = path.join(dir, provider);
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

let devInstallTail: Promise<unknown> = Promise.resolve();

function devInstallAdapter(provider: DevProviderId): Promise<string> {
  const spec = DEV_PROVIDER_SPECS[provider];
  if (!spec.packageName || !spec.packageVersion) return Promise.reject(new Error(spec.name + ' has no managed adapter.'));
  const run = devInstallTail.then(async () => {
    const existing = findProviderBinDev(provider);
    if (existing) return existing;
    const toolsDir = devManagedToolsDir();
    await fs.mkdir(toolsDir, { recursive: true });
    const npm = toolSearchDirs().map((dir) => path.join(dir, 'npm')).find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
    if (!npm) throw new Error('npm was not found on PATH; cannot install the ' + spec.name + ' ACP adapter.');
    const installSpec = spec.packageName + '@' + spec.packageVersion;
    const pathEnv = [path.dirname(npm), ...toolSearchDirs()].join(path.delimiter);
    try {
      await execCommand(npm, ['install', '--prefix', toolsDir, '--no-audit', '--no-fund', '--loglevel=error', installSpec], {
        cwd: toolsDir,
        timeout: 180_000,
        env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', npm_config_update_notifier: 'false', PATH: pathEnv },
      });
    } catch (error) {
      const detail = (error instanceof Error ? error.message : String(error)).trim().slice(-500);
      throw new Error('Could not install the ' + spec.name + ' ACP adapter (' + installSpec + '): ' + detail);
    }
    const installed = findProviderBinDev(provider);
    if (!installed) throw new Error('npm finished but ' + spec.binary + ' was not created in ' + path.join(toolsDir, 'node_modules', '.bin') + '.');
    return installed;
  });
  devInstallTail = run.catch(() => undefined);
  return run;
}

async function resolveProviderBinDev(provider: DevProviderId, allowInstall: boolean): Promise<string> {
  const spec = DEV_PROVIDER_SPECS[provider];
  const explicit = process.env[spec.envVar];
  if (explicit && !(existsSync(explicit) && statSync(explicit).isFile())) {
    throw new Error(spec.envVar + ' does not point to an executable file.');
  }
  const found = findProviderBinDev(provider);
  if (found) return found;
  if (spec.packageName) {
    if (!allowInstall) throw new Error(spec.name + ' ACP adapter is not installed yet. Select ' + spec.name + ' to install it automatically.');
    return devInstallAdapter(provider);
  }
  throw new Error('OpenCode CLI not found on PATH. Install OpenCode or set LANTERN_OPENCODE_BIN.');
}

const ACP_READ_ONLY_PERMISSIONS = JSON.stringify({
  permissions: [
    { action: 'edit', resource: '*', effect: 'deny' },
    { action: 'shell', resource: '*', effect: 'deny' },
    { action: 'webfetch', resource: '*', effect: 'deny' },
    { action: 'websearch', resource: '*', effect: 'deny' },
    { action: 'subagent', resource: '*', effect: 'deny' },
  ],
});

const ACP_INTERACTIVE_PERMISSIONS = JSON.stringify({
  permissions: [
    { action: 'edit', resource: '*', effect: 'ask' },
    { action: 'external_directory', resource: '*', effect: 'ask' },
    { action: 'shell', resource: '*', effect: 'ask' },
    { action: 'webfetch', resource: '*', effect: 'ask' },
    { action: 'websearch', resource: '*', effect: 'ask' },
    { action: 'subagent', resource: '*', effect: 'ask' },
  ],
});

function acpEnv(bin: string, configContent: string = ACP_READ_ONLY_PERMISSIONS, provider: DevProviderId = 'opencode'): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    PATH: [path.dirname(bin), devManagedBinDir(), ...toolSearchDirs()].join(path.delimiter),
  };
  if (provider === 'opencode') env.OPENCODE_CONFIG_CONTENT = configContent;
  else delete env.OPENCODE_CONFIG_CONTENT;
  return env;
}

function spawnProviderDev(provider: DevProviderId, bin: string, cwd: string, configContent: string = ACP_READ_ONLY_PERMISSIONS): ReturnType<typeof spawn> {
  return spawn(bin, DEV_PROVIDER_SPECS[provider].args, { cwd, env: acpEnv(bin, configContent, provider), stdio: ['pipe', 'pipe', 'pipe'] });
}

function acpWrite(child: ReturnType<typeof spawn>, message: unknown): void {
  if (!child.stdin || child.stdin.destroyed) return;
  child.stdin.write(JSON.stringify(message) + '\n');
}

function acpInitializeParams(): Record<string, unknown> {
  return {
    protocolVersion: 1,
    clientCapabilities: { fs: { readTextFile: true, writeTextFile: false }, terminal: false },
    clientInfo: { name: 'lantern', version: '0.1.0' },
  };
}

function acpInteractiveInitializeParams(): Record<string, unknown> {
  const params = acpInitializeParams();
  const capabilities = { ...(params.clientCapabilities as Record<string, unknown>) };
  capabilities.elicitation = { form: {} };
  capabilities.subagents = {};
  return { ...params, clientCapabilities: capabilities };
}

function acpConfigOptions(value: unknown): DevAgentConfigOption[] {
  const raw = value && typeof value === 'object' ? (value as { configOptions?: unknown }).configOptions : null;
  return Array.isArray(raw) ? (raw as DevAgentConfigOption[]) : [];
}

function acpConfigValue(options: DevAgentConfigOption[], id: string): string | null {
  const found = options.find((option) => option.id === id);
  return found && typeof found.currentValue === 'string' ? found.currentValue : null;
}

function acpModeSupportsPlan(options: DevAgentConfigOption[]): boolean {
  const mode = options.find((option) => option.id === 'mode');
  return Boolean(mode && Array.isArray(mode.options) && mode.options.some((item) => item.value === 'plan'));
}

const MAX_ELICITATION_MESSAGE_CHARS = 4000;
const MAX_ELICITATION_SCHEMA_BYTES = 64 * 1024;
const MAX_ELICITATION_FIELDS = 40;
const MAX_ELICITATION_OPTIONS = 40;
const MAX_ELICITATION_CONTENT_BYTES = 32 * 1024;
const MAX_SUBAGENT_DEPTH = 8;

function resolvePermissionTargetDev(candidate: string): string | null {
  let probe = path.resolve(candidate);
  const suffix: string[] = [];
  while (true) {
    try {
      let real = realpathSync(probe);
      for (const part of [...suffix].reverse()) real = path.join(real, part);
      return real;
    } catch {
      try {
        if (lstatSync(probe)) return null;
      } catch {
        // Missing entry: climb to the parent and remember this path component.
      }
      const parent = path.dirname(probe);
      if (parent === probe) return null;
      suffix.push(path.basename(probe));
      probe = parent;
    }
  }
}

function pathWithinRootDev(candidate: string, root: string): boolean {
  if (candidate === root) return false;
  const relative = path.relative(root, candidate);
  return Boolean(relative) && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function pathInGitMetadataDev(resolved: string, repoPath: string): boolean {
  if (!repoPath) return false;
  const relative = path.relative(repoPath, resolved);
  if (!relative || relative.startsWith('..')) return false;
  return relative.split(path.sep).includes('.git');
}

function permissionEditAllowed(tool: Record<string, unknown>, grants: string[], repoPath: string): boolean {
  if (!grants.length) return false;
  const rawPaths: string[] = [];
  if (Array.isArray(tool.locations)) {
    for (const location of tool.locations) {
      if (location && typeof location === 'object' && typeof (location as Record<string, unknown>).path === 'string') {
        const value = String((location as Record<string, unknown>).path);
        if (value.trim()) rawPaths.push(value);
      }
    }
  }
  if (!rawPaths.length && tool.rawInput && typeof tool.rawInput === 'object') {
    const rawInput = tool.rawInput as Record<string, unknown>;
    for (const key of ['filePath', 'filepath', 'path', 'file']) {
      if (typeof rawInput[key] === 'string' && String(rawInput[key]).trim()) {
        rawPaths.push(String(rawInput[key]));
      }
    }
  }
  if (!rawPaths.length) return false;
  const targets = rawPaths.map((value) => (path.isAbsolute(value) ? value : path.resolve(repoPath || process.cwd(), value)));
  return targets.every((target) => {
    const resolved = resolvePermissionTargetDev(target);
    if (!resolved) return false;
    if (pathInGitMetadataDev(resolved, repoPath)) return false;
    return grants.some((root) => pathWithinRootDev(resolved, root));
  });
}

function toolTitleLowerDev(tool: Record<string, unknown>): string {
  return typeof tool.title === 'string' ? tool.title.trim().toLowerCase() : '';
}

function toolRawInputDev(tool: Record<string, unknown>): Record<string, unknown> | null {
  const raw = tool.rawInput ?? tool.raw_input;
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
}

function toolIsWebRequestDev(tool: Record<string, unknown>, kind: string): boolean {
  const lowered = kind.trim().toLowerCase();
  if (['fetch', 'web', 'webfetch', 'web_search', 'websearch', 'browse'].includes(lowered)) return true;
  const title = toolTitleLowerDev(tool);
  if (['web search', 'websearch', 'web_search', 'web-search', 'web fetch', 'webfetch', 'fetch url', 'search the web', 'internet search'].some((needle) => title.includes(needle))) return true;
  const raw = toolRawInputDev(tool);
  if (raw) {
    if (typeof raw.url === 'string') {
      const url = raw.url.trim().toLowerCase();
      if (url.startsWith('http://') || url.startsWith('https://')) return true;
    }
    if (lowered === 'search' && raw.query !== undefined) {
      const fileLike = ['pattern', 'path', 'glob', 'include', 'filePath', 'file'].some((key) => raw[key] !== undefined);
      if (!fileLike) return true;
    }
  }
  return false;
}

function toolIsSubagentSpawnDev(tool: Record<string, unknown>, kind: string): boolean {
  const lowered = kind.trim().toLowerCase();
  if (['subagent', 'task', 'agent', 'delegate'].includes(lowered)) return true;
  const title = toolTitleLowerDev(tool);
  const titleLike = title === 'task' || title.startsWith('task:') || title.includes('subagent') || title.includes('sub-agent') || title.includes('spawn_agent') || title.includes('spawn agent') || title.includes('agent task') || title.includes('delegate');
  const raw = toolRawInputDev(tool);
  if (raw && ['subagent_type', 'subagentType', 'agent_type', 'agentType'].some((key) => raw[key] !== undefined)) return true;
  const promptLike = Boolean(raw && (raw.prompt !== undefined || raw.description !== undefined));
  if (titleLike && promptLike) return true;
  return lowered === 'other'
    && (title === 'task' || title.startsWith('task:') || title.includes('subagent') || title.includes('sub-agent') || title.includes('agent task') || title.includes('spawn_agent') || title.includes('spawn agent') || title.includes('delegate'));
}

function acpPermissionDecision(
  params: Record<string, unknown>,
  grants: string[] = [],
  repoPath: string = '',
  buildMode: boolean = false,
  allowSubagents: boolean = false,
): { outcome: Record<string, unknown>; allowed: boolean; reason: string } {
  const tool = (params.toolCall && typeof params.toolCall === 'object' ? params.toolCall : {}) as Record<string, unknown>;
  const kind = typeof tool.kind === 'string' ? tool.kind : 'other';
  const loweredKind = kind.trim().toLowerCase();
  const readOnlyKind = ['read', 'search', 'think'].includes(loweredKind);
  const webRequest = toolIsWebRequestDev(tool, kind);
  const shellRequest = ['execute', 'shell', 'terminal'].includes(loweredKind);
  const subagentRequest = toolIsSubagentSpawnDev(tool, kind);
  const hasScope = grants.length > 0;
  const repoWide = buildMode && Boolean(repoPath) && grants.includes(repoPath);
  const grantedEdit = buildMode && loweredKind === 'edit' && permissionEditAllowed(tool, grants, repoPath);
  let allowed = false;
  let reason = '';
  if (webRequest) {
    if (buildMode && hasScope) {
      allowed = true;
      reason = `allowed web request in Build mode: ${kind}`;
    } else {
      reason = `read-only phase: web request rejected: ${kind}`;
    }
  } else if (readOnlyKind) {
    allowed = true;
    reason = `allowed read-only tool kind: ${kind}`;
  } else if (loweredKind === 'edit') {
    if (grantedEdit) {
      allowed = true;
      reason = repoWide ? `allowed edit inside the repository: ${kind}` : `allowed edit inside the granted plugin workspace: ${kind}`;
    } else {
      reason = buildMode ? `edit outside the authorized write scope: ${kind}` : `read-only phase: ${kind} request rejected`;
    }
  } else if (shellRequest) {
    if (buildMode && repoWide) {
      allowed = true;
      reason = `allowed shell command in repository Build mode: ${kind}`;
    } else {
      reason = buildMode ? `plugin-scoped Build keeps shell disabled: ${kind}` : `read-only phase: ${kind} request rejected`;
    }
  } else if (subagentRequest) {
    if (allowSubagents) {
      allowed = true;
      reason = `allowed subagent delegation with inherited permissions: ${kind}`;
    } else {
      reason = `read-only helper session: ${kind} request rejected`;
    }
  } else {
    reason = buildMode ? `permission request rejected: ${kind}` : `read-only phase: ${kind} request rejected`;
  }
  const options = Array.isArray(params.options) ? (params.options as Array<Record<string, unknown>>) : [];
  const pick = allowed
    ? options.find((opt) => opt.kind === 'allow_once') ?? options.find((opt) => opt.kind === 'allow_always')
    : options.find((opt) => opt.optionId === 'reject') ?? options.find((opt) => opt.kind === 'reject_once') ?? options.find((opt) => opt.kind === 'reject_always');
  const optionId = pick && typeof pick.optionId === 'string' ? pick.optionId : null;
  return {
    outcome: optionId ? { outcome: 'selected', optionId } : { outcome: 'cancelled' },
    allowed,
    reason,
  };
}

type DevPermissionDecision =
  | { action: 'allow'; reason: string }
  | { action: 'ask'; promptKind: 'read' | 'plan_edit'; reason: string; folders: string[]; targets: string[] }
  | { action: 'deny'; reason: string };

function permissionOptionsDev(params: Record<string, unknown>): Array<Record<string, unknown>> {
  return Array.isArray(params.options)
    ? (params.options as unknown[]).filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    : [];
}

function permissionOptionIdDev(options: Array<Record<string, unknown>>, kinds: string[]): string | null {
  const hit = options.find((option) => typeof option.kind === 'string' && kinds.includes(option.kind));
  return hit && typeof hit.optionId === 'string' ? hit.optionId : null;
}

function permissionAllowOnceIdDev(options: Array<Record<string, unknown>>): string | null {
  return permissionOptionIdDev(options, ['allow_once']) ?? permissionOptionIdDev(options, ['allow_always']);
}

function permissionAllowAlwaysIdDev(options: Array<Record<string, unknown>>): string | null {
  return permissionOptionIdDev(options, ['allow_always']) ?? permissionOptionIdDev(options, ['allow_once']);
}

function permissionRejectIdDev(options: Array<Record<string, unknown>>): string | null {
  const byId = options.find((option) => option.optionId === 'reject');
  if (byId && typeof byId.optionId === 'string') return byId.optionId;
  return permissionOptionIdDev(options, ['reject_once', 'reject_always']);
}

function permissionOutcomeDev(optionId: string | null): Record<string, unknown> {
  return optionId ? { outcome: { outcome: 'selected', optionId } } : { outcome: { outcome: 'cancelled' } };
}

function toolLooksLikeFileReadDev(tool: Record<string, unknown>, kind: string): boolean {
  const lowered = kind.trim().toLowerCase();
  if (['read', 'search', 'think'].includes(lowered)) return true;
  const title = toolTitleLowerDev(tool);
  return title === 'read' || title.startsWith('read ')
    || title === 'glob' || title.startsWith('glob ')
    || title === 'grep' || title.startsWith('grep ')
    || title === 'list' || title.startsWith('list ')
    || title.startsWith('list files') || title.startsWith('find files');
}

function permissionReadTargetsDev(tool: Record<string, unknown>, repoPath: string): string[] {
  const rawPaths: string[] = [];
  if (Array.isArray(tool.locations)) {
    for (const location of tool.locations) {
      if (location && typeof location === 'object' && typeof (location as Record<string, unknown>).path === 'string') {
        const value = String((location as Record<string, unknown>).path);
        if (value.trim()) rawPaths.push(value);
      }
    }
  }
  if (!rawPaths.length) {
    const rawInput = toolRawInputDev(tool);
    if (rawInput) {
      for (const key of ['filePath', 'filepath', 'path', 'file', 'directory', 'dir', 'cwd', 'root']) {
        if (typeof rawInput[key] === 'string' && String(rawInput[key]).trim()) rawPaths.push(String(rawInput[key]));
      }
    }
  }
  return rawPaths.map((value) => (path.isAbsolute(value) ? value : path.resolve(repoPath || process.cwd(), value)));
}

function readTargetFolderDev(resolved: string): string {
  try {
    if (statSync(resolved).isDirectory()) return resolved;
    return path.dirname(resolved);
  } catch {
    // Missing target: fall through to the glob-prefix/parent heuristic.
  }
  const globIndex = resolved.search(/[*?[{]/);
  if (globIndex !== -1) {
    const prefix = resolved.slice(0, globIndex).replace(/\/+$/, '');
    const candidate = prefix || '/';
    try {
      if (statSync(candidate).isDirectory()) return candidate;
    } catch {
      // fall through to parent
    }
    return path.dirname(candidate);
  }
  return path.dirname(resolved);
}

function interactivePermissionDecisionDev(
  params: Record<string, unknown>,
  writeRoots: string[],
  readRoots: string[],
  repoPath: string,
  buildMode: boolean,
  allowSubagents: boolean,
): DevPermissionDecision {
  const tool = (params.toolCall && typeof params.toolCall === 'object' ? params.toolCall : {}) as Record<string, unknown>;
  const kind = typeof tool.kind === 'string' ? tool.kind : 'other';
  const loweredKind = kind.trim().toLowerCase();
  const webRequest = toolIsWebRequestDev(tool, kind);
  const shellRequest = ['execute', 'shell', 'terminal'].includes(loweredKind);
  const subagentRequest = toolIsSubagentSpawnDev(tool, kind);
  const readRequest = !webRequest && toolLooksLikeFileReadDev(tool, kind);
  const hasScope = writeRoots.length > 0;
  const repoWide = Boolean(repoPath) && (writeRoots.includes(repoPath) || readRoots.includes(repoPath));
  if (webRequest) {
    if (buildMode && hasScope) return { action: 'allow', reason: `allowed web request in Build mode: ${kind}` };
    return { action: 'deny', reason: `Plan mode is read-only: web access needs Build (${kind}).` };
  }
  if (readRequest) {
    const roots = [...writeRoots, ...readRoots.filter((root) => !writeRoots.includes(root))];
    const targets = permissionReadTargetsDev(tool, repoPath);
    if (!targets.length) {
      if (repoWide) return { action: 'allow', reason: `allowed read-only tool kind: ${kind}` };
      if (repoPath) {
        let folder = repoPath;
        try { folder = realpathSync(repoPath); } catch { /* keep repoPath */ }
        return { action: 'ask', promptKind: 'read', reason: "read access outside this chat's allowed folder", folders: [folder], targets: [folder] };
      }
      return { action: 'allow', reason: `allowed read-only tool kind: ${kind}` };
    }
    const outsideFolders: string[] = [];
    const outsideTargets: string[] = [];
    for (const target of targets) {
      const resolved = resolvePermissionTargetDev(target) ?? target;
      const covered = roots.some((root) => resolved === root || resolved.startsWith(root.endsWith(path.sep) ? root : root + path.sep));
      if (covered) continue;
      const folderRaw = readTargetFolderDev(resolved);
      const folder = resolvePermissionTargetDev(folderRaw) ?? folderRaw;
      if (!outsideFolders.includes(folder)) outsideFolders.push(folder);
      if (!outsideTargets.includes(resolved)) outsideTargets.push(resolved);
    }
    if (!outsideFolders.length) return { action: 'allow', reason: `allowed read-only tool kind: ${kind}` };
    return { action: 'ask', promptKind: 'read', reason: "read access outside this chat's allowed folder", folders: outsideFolders, targets: outsideTargets };
  }
  if (loweredKind === 'edit') {
    const insideScope = permissionEditAllowed(tool, writeRoots, repoPath);
    if (buildMode && insideScope) {
      const repoWideEdit = writeRoots.includes(repoPath);
      return { action: 'allow', reason: repoWideEdit ? `allowed edit inside the repository: ${kind}` : `allowed edit inside the granted plugin workspace: ${kind}` };
    }
    if (!buildMode && insideScope) {
      const rawPaths: string[] = [];
      if (Array.isArray(tool.locations)) {
        for (const location of tool.locations) {
          if (location && typeof location === 'object' && typeof (location as Record<string, unknown>).path === 'string' && String((location as Record<string, unknown>).path).trim()) rawPaths.push(String((location as Record<string, unknown>).path));
        }
      }
      if (!rawPaths.length) {
        const rawInput = toolRawInputDev(tool);
        if (rawInput) for (const key of ['filePath', 'filepath', 'path', 'file']) if (typeof rawInput[key] === 'string' && String(rawInput[key]).trim()) rawPaths.push(String(rawInput[key]));
      }
      const targets = rawPaths.map((raw) => {
        const abs = path.isAbsolute(raw) ? raw : path.resolve(repoPath || process.cwd(), raw);
        return resolvePermissionTargetDev(abs) ?? abs;
      });
      return { action: 'ask', promptKind: 'plan_edit', reason: 'Plan mode is read-only; allowing this edit switches this chat to Build', folders: [], targets };
    }
    if (!hasScope) return { action: 'deny', reason: `No writable folder is registered for this chat: ${kind}` };
    return { action: 'deny', reason: `Edit outside the authorized write scope: ${kind}` };
  }
  if (shellRequest) {
    if (buildMode && repoPath && writeRoots.includes(repoPath)) return { action: 'allow', reason: `allowed shell command in repository Build mode: ${kind}` };
    if (buildMode) return { action: 'deny', reason: `Shell stays disabled in plugin chats: ${kind}` };
    return { action: 'deny', reason: `Plan mode is read-only: shell needs Build (${kind}).` };
  }
  if (subagentRequest) {
    if (allowSubagents) return { action: 'allow', reason: `allowed subagent delegation with inherited permissions: ${kind}` };
    return { action: 'deny', reason: `read-only helper session: ${kind} request rejected` };
  }
  if (buildMode) return { action: 'deny', reason: `permission request rejected: ${kind}` };
  return { action: 'deny', reason: `Plan mode is read-only: ${kind} requests are disabled.` };
}

function emitPermissionRequestDev(
  runtime: DevAcpRuntime,
  params: Record<string, unknown>,
  requestId: string,
  root: string,
  subagentId: string | null,
  promptKind: 'read' | 'plan_edit',
  reason: string,
  folders: string[],
  targets: string[],
) {
  const tool = (params.toolCall && typeof params.toolCall === 'object' ? params.toolCall : {}) as Record<string, unknown>;
  const payload: Record<string, unknown> = {
    repoPath: runtime.repoPath,
    sessionId: root,
    type: 'permission_request',
    requestId,
    toolCallId: typeof tool.toolCallId === 'string' ? tool.toolCallId : null,
    title: typeof tool.title === 'string' ? tool.title : 'Tool permission',
    kind: typeof tool.kind === 'string' ? tool.kind : 'other',
    promptKind,
    reason,
    folders,
    targets,
  };
  if (subagentId) payload.subagentId = subagentId;
  runtime.events.push(payload);
}

function emitPermissionResolvedDev(
  runtime: DevAcpRuntime,
  requestId: string,
  pending: DevPendingPermission,
  decision: string,
  allowed: boolean,
  reason: string,
) {
  const payload: Record<string, unknown> = {
    repoPath: runtime.repoPath,
    sessionId: pending.sessionId,
    type: 'permission_resolved',
    requestId,
    decision,
    allowed,
    reason,
    promptKind: pending.promptKind,
    folders: pending.folders,
    targets: pending.targets,
  };
  if (pending.subagentId) payload.subagentId = pending.subagentId;
  runtime.events.push(payload);
}

function cancelPendingPermissionsDev(runtime: DevAcpRuntime, sessionRoot: string | null, reason: string, respond: boolean = true) {
  const removed: Array<[string, DevPendingPermission]> = [];
  for (const [requestId, pending] of [...runtime.permissions]) {
    if (sessionRoot !== null && pending.sessionId !== sessionRoot) continue;
    runtime.permissions.delete(requestId);
    removed.push([requestId, pending]);
  }
  for (const [requestId, pending] of removed) {
    if (respond) acpWrite(runtime.child, { jsonrpc: '2.0', id: pending.jsonrpcId, result: permissionOutcomeDev(permissionRejectIdDev(pending.options)) });
    emitPermissionResolvedDev(runtime, requestId, pending, 'cancelled', false, reason);
  }
}

function subagentStateForDev(raw: unknown, stopReason: unknown = null): string {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const reason = typeof stopReason === 'string' ? stopReason.trim().toLowerCase() : '';
  if (['requires_action', 'requiresaction', 'waiting'].includes(value)) return 'requires_action';
  if (['running', 'in_progress', 'inprogress', 'started'].includes(value)) return 'running';
  if (['failed', 'error'].includes(value)) return 'failed';
  if (['cancelled', 'canceled'].includes(value)) return 'cancelled';
  if (['done', 'completed', 'complete', 'succeeded', 'end_turn'].includes(value)) return 'done';
  if (value === 'idle') {
    if (reason === 'cancelled' || reason === 'canceled') return 'cancelled';
    if (reason === 'error' || reason === 'failed') return 'failed';
    return 'done';
  }
  return 'idle';
}

function rootSessionForDev(runtime: DevAcpRuntime, sessionId: string): string {
  let current = sessionId;
  for (let index = 0; index < 64; index += 1) {
    const info = runtime.subagents.get(current);
    if (!info || !info.parent || info.parent === current) break;
    current = info.parent;
  }
  return current;
}

function opencodeChildMetaDev(value: unknown): DevOpencodeChild | null {
  if (!value || typeof value !== 'object') return null;
  const metaWrap = (value as Record<string, unknown>)._meta;
  if (!metaWrap || typeof metaWrap !== 'object') return null;
  const meta = (metaWrap as Record<string, unknown>)['opencode/child-session'];
  if (!meta || typeof meta !== 'object') return null;
  const record = meta as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  const parentId = typeof record.parentID === 'string' ? record.parentID.trim() : '';
  if (!id || !parentId) return null;
  const rawDepth = typeof record.depth === 'number' && Number.isFinite(record.depth) ? Math.round(record.depth) : 1;
  const depth = Math.max(1, Math.min(MAX_SUBAGENT_DEPTH, rawDepth));
  const title = typeof record.title === 'string' && record.title.trim() ? record.title.trim() : null;
  return { id, parentId, depth, title };
}

function emitSubagentSnapshotDev(runtime: DevAcpRuntime, rootSession: string, childId: string, info: DevSubagentInfo) {
  runtime.events.push({
    repoPath: runtime.repoPath,
    sessionId: rootSession,
    type: 'subagent_update',
    subagentId: childId,
    parentSubagentId: info.parent === rootSession ? null : info.parent,
    depth: info.depth,
    title: info.title,
    description: info.description,
    state: info.state,
    stopReason: info.stopReason,
    cancelable: info.cancelable,
  });
}

function registerOpencodeChildDev(runtime: DevAcpRuntime, outerSessionId: string, child: DevOpencodeChild, allowEmit: boolean): { root: string; info: DevSubagentInfo } {
  let changed = false;
  let info = runtime.subagents.get(child.id);
  const targetState = allowEmit ? 'running' : 'idle';
  if (info) {
    if (child.title && info.title !== child.title) {
      info.title = child.title;
      changed = true;
    }
    if (info.state !== targetState) {
      info = { ...info, state: targetState, stopReason: null };
      runtime.subagents.set(child.id, info);
      changed = true;
    }
  } else {
    const parentInfo = runtime.subagents.get(child.parentId);
    const depth = Math.max(1, Math.min(MAX_SUBAGENT_DEPTH, parentInfo ? parentInfo.depth + 1 : child.depth));
    info = { parent: child.parentId, depth, title: child.title, description: null, state: targetState, stopReason: null, cancelable: false };
    runtime.subagents.set(child.id, info);
    changed = true;
  }
  const outerIsChild = runtime.subagents.has(outerSessionId);
  const root = outerIsChild ? rootSessionForDev(runtime, outerSessionId) : outerSessionId;
  if (changed && allowEmit) emitSubagentSnapshotDev(runtime, root, child.id, info);
  return { root, info };
}

function handleStandardSubagentUpdateDev(runtime: DevAcpRuntime, outerSessionId: string, update: Record<string, unknown>) {
  const childId = typeof update.sessionId === 'string' ? update.sessionId.trim() : '';
  if (!childId || childId === outerSessionId) return;
  let rawState: unknown = null;
  let stopReason: string | null = null;
  if (update.state && typeof update.state === 'object') {
    const state = update.state as Record<string, unknown>;
    rawState = state.state ?? null;
    stopReason = typeof state.stopReason === 'string' ? state.stopReason : null;
  } else if (typeof update.state === 'string') {
    rawState = update.state;
  }
  const title = typeof update.title === 'string' && update.title.trim() ? update.title.trim() : null;
  const description = typeof update.description === 'string' && update.description.trim() ? update.description.trim() : null;
  const capabilities = update.capabilities && typeof update.capabilities === 'object' ? (update.capabilities as Record<string, unknown>) : null;
  const cancelable = capabilities ? Boolean(capabilities.cancel && typeof capabilities.cancel === 'object') : null;
  const root = rootSessionForDev(runtime, outerSessionId);
  const parentInfo = runtime.subagents.get(outerSessionId);
  const existing = runtime.subagents.get(childId);
  let info: DevSubagentInfo;
  if (existing) {
    info = {
      ...existing,
      title: title ?? existing.title,
      description: description ?? existing.description,
      state: rawState !== null ? subagentStateForDev(rawState, stopReason) : existing.state,
      stopReason: rawState !== null ? stopReason : existing.stopReason,
      cancelable: cancelable !== null ? cancelable : existing.cancelable,
    };
  } else {
    info = {
      parent: outerSessionId,
      depth: parentInfo ? Math.min(MAX_SUBAGENT_DEPTH, parentInfo.depth + 1) : 1,
      title,
      description,
      state: rawState !== null ? subagentStateForDev(rawState, stopReason) : 'running',
      stopReason,
      cancelable: cancelable === true,
    };
  }
  runtime.subagents.set(childId, info);
  if (runtime.suppressSession !== root) emitSubagentSnapshotDev(runtime, root, childId, info);
}

function resolveUpdateContextDev(runtime: DevAcpRuntime, outerSessionId: string, update: Record<string, unknown>): { root: string; subagentId: string | null } {
  const outerIsChild = runtime.subagents.has(outerSessionId);
  const baseRoot = outerIsChild ? rootSessionForDev(runtime, outerSessionId) : outerSessionId;
  const child = opencodeChildMetaDev(update);
  if (child) {
    const allowEmit = runtime.suppressSession !== baseRoot;
    const { root } = registerOpencodeChildDev(runtime, baseRoot, child, allowEmit);
    return { root, subagentId: child.id };
  }
  if (outerIsChild) return { root: baseRoot, subagentId: outerSessionId };
  return { root: outerSessionId, subagentId: null };
}

function contentBlocksTextDev(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((block) => (block && typeof block === 'object' && typeof (block as Record<string, unknown>).text === 'string' ? String((block as Record<string, unknown>).text) : '')).join('');
  }
  if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).text === 'string') return String((value as Record<string, unknown>).text);
  return '';
}

function handleSubagentMessageDev(runtime: DevAcpRuntime, rootSession: string, subagentId: string, outerSessionId: string, update: Record<string, unknown>) {
  const kind = typeof update.sessionUpdate === 'string' ? update.sessionUpdate : '';
  const messageId = typeof update.messageId === 'string' ? update.messageId : '';
  if (!messageId) return;
  const text = contentBlocksTextDev(update.content);
  if (!text) return;
  const append = kind === 'session_message_chunk';
  const direction = kind === 'session_message' && update.senderSessionId === outerSessionId ? 'out' : 'in';
  runtime.events.push({
    repoPath: runtime.repoPath,
    sessionId: rootSession,
    type: 'subagent_message',
    subagentId,
    messageId,
    direction,
    text,
    append,
  });
}

const MAX_TOOL_COMMAND_CHARS_DEV = 200;

function commandTextFromValueDev(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    const parts = value.filter((item): item is string => typeof item === 'string');
    return parts.length ? parts.join(' ') : null;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of ['command', 'cmd', 'script', 'shell']) {
      const text = commandTextFromValueDev(record[key]);
      if (text) return text;
    }
  }
  return null;
}

function toolCommandSummaryDev(update: Record<string, unknown>, kind: string | undefined): string | null {
  const raw = update.rawInput ?? update.raw_input;
  if (raw === undefined || raw === null) return null;
  const lowered = (kind ?? '').trim().toLowerCase();
  const commandLike = ['execute', 'shell', 'terminal', 'bash'].includes(lowered);
  let command: string | null = null;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    command = commandTextFromValueDev(raw);
  } else if (typeof raw === 'string' && commandLike) {
    command = raw;
  } else if (Array.isArray(raw) && commandLike) {
    command = commandTextFromValueDev(raw);
  }
  if (!command) return null;
  const normalized = command.split(/\s+/).filter(Boolean).join(' ');
  if (!normalized) return null;
  const chars = Array.from(normalized);
  return chars.length <= MAX_TOOL_COMMAND_CHARS_DEV ? normalized : chars.slice(0, MAX_TOOL_COMMAND_CHARS_DEV - 1).join('') + '…';
}

function outputTextFromValueDev(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.map(outputTextFromValueDev).filter(Boolean).join('\n');
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return ['output', 'stdout', 'stderr', 'text', 'content']
      .flatMap((key) => {
        const text = outputTextFromValueDev(record[key]);
        return text ? [text] : [];
      })
      .join('\n');
  }
  return '';
}

function countTextLinesDev(text: string): number {
  if (!text) return 0;
  const lines = text.split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.length;
}

function toolOutputLineCountDev(update: Record<string, unknown>): number | null {
  const raw = update.rawOutput ?? update.raw_output;
  if (raw !== undefined && raw !== null) return countTextLinesDev(outputTextFromValueDev(raw));
  const content = update.content;
  const parts: string[] = [];
  if (Array.isArray(content)) {
    for (const block of content) {
      if (!block || typeof block !== 'object') continue;
      const entry = block as Record<string, unknown>;
      if (entry.type === 'content' && entry.content !== undefined) {
        const text = contentBlocksTextDev(entry.content);
        if (text) parts.push(text);
      } else if (entry.type === 'text' && typeof entry.text === 'string' && entry.text) {
        parts.push(entry.text);
      }
    }
  } else if (content && typeof content === 'object') {
    const text = (content as Record<string, unknown>).text;
    if (typeof text === 'string' && text) parts.push(text);
  }
  return parts.length ? countTextLinesDev(parts.join('\n')) : null;
}

function acpNormalizeUpdate(sessionId: string, repoPath: string, update: Record<string, unknown>, subagentId: string | null = null): Record<string, unknown> | null {
  const kind = typeof update.sessionUpdate === 'string' ? update.sessionUpdate : '';
  const subagentField = subagentId ? { subagentId } : {};
  if (kind === 'agent_message_chunk') {
    const content = (update.content && typeof update.content === 'object' ? update.content : {}) as Record<string, unknown>;
    const text = typeof content.text === 'string' ? content.text : '';
    if (!text) return null;
    return { repoPath, sessionId, type: 'message_chunk', messageId: typeof update.messageId === 'string' ? update.messageId : null, text, ...subagentField };
  }
  if (kind === 'agent_thought_chunk') {
    const content = (update.content && typeof update.content === 'object' ? update.content : {}) as Record<string, unknown>;
    const text = typeof content.text === 'string' ? content.text : '';
    if (!text) return null;
    return { repoPath, sessionId, type: 'thought_chunk', messageId: typeof update.messageId === 'string' ? update.messageId : null, text, ...subagentField };
  }
  if (kind === 'tool_call' || kind === 'tool_call_update') {
    const toolCallId = typeof update.toolCallId === 'string' ? update.toolCallId : '';
    if (!toolCallId) return null;
    const locations = Array.isArray(update.locations) ? update.locations : [];
    const first = locations[0] && typeof locations[0] === 'object' ? (locations[0] as Record<string, unknown>) : null;
    const payload: Record<string, unknown> = {
      repoPath,
      sessionId,
      type: kind === 'tool_call' ? 'tool_call' : 'tool_call_update',
      toolCallId,
      status: typeof update.status === 'string' ? update.status : kind === 'tool_call' ? 'pending' : 'in_progress',
      ...subagentField,
    };
    const toolKind = typeof update.kind === 'string' ? update.kind : undefined;
    if (typeof update.title === 'string') payload.title = update.title;
    if (toolKind) payload.kind = toolKind;
    if (first && typeof first.path === 'string') payload.path = first.path;
    const command = toolCommandSummaryDev(update, toolKind);
    if (command) payload.command = command;
    const outputLines = toolOutputLineCountDev(update);
    if (outputLines !== null) payload.outputLines = outputLines;
    return payload;
  }
  if (kind === 'available_commands_update') {
    if (subagentId) return null;
    const rawCommands = Array.isArray(update.availableCommands) ? update.availableCommands : [];
    const commands = rawCommands
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        const record = item as Record<string, unknown>;
        const name = typeof record.name === 'string' ? record.name.trim() : '';
        const description = typeof record.description === 'string' ? record.description.trim() : '';
        const input = record.input && typeof record.input === 'object' ? (record.input as Record<string, unknown>) : null;
        return { name, description, inputHint: input && typeof input.hint === 'string' ? input.hint : null };
      })
      .filter((item) => item.name.length > 0);
    return { repoPath, sessionId, type: 'commands_update', commands };
  }
  if (kind === 'compaction_update') {
    if (subagentId) return null;
    const status = typeof update.status === 'string' ? update.status : 'completed';
    if (status === 'completed' || status === 'complete' || status === 'succeeded' || status === 'finished') {
      return { repoPath, sessionId, type: 'compacted' };
    }
  }
  return null;
}

function elicitationOptionValuesDev(schema: unknown): unknown[] | null {
  if (!schema || typeof schema !== 'object') return null;
  const record = schema as Record<string, unknown>;
  const union = Array.isArray(record.oneOf) ? record.oneOf : Array.isArray(record.anyOf) ? record.anyOf : null;
  if (union) {
    return union.map((member) => {
      if (!member || typeof member !== 'object') return undefined;
      const entry = member as Record<string, unknown>;
      if (entry.const !== undefined) return entry.const;
      if (Array.isArray(entry.enum) && entry.enum.length === 1) return entry.enum[0];
      return undefined;
    });
  }
  return Array.isArray(record.enum) ? record.enum : null;
}

function elicitationValueMatchesDev(value: unknown, schema: unknown): boolean {
  if (!schema || typeof schema !== 'object') return true;
  const record = schema as Record<string, unknown>;
  const options = elicitationOptionValuesDev(schema);
  if (options && !options.some((option) => option === value)) return false;
  const type = typeof record.type === 'string' ? record.type : '';
  if (type === 'string') return typeof value === 'string';
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'integer') return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'array') {
    if (!Array.isArray(value)) return false;
    return value.every((item) => elicitationValueMatchesDev(item, record.items));
  }
  return true;
}

function validateElicitationSchemaDev(schema: unknown): string | null {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return 'requestedSchema must be an object.';
  const record = schema as Record<string, unknown>;
  if (record.type !== 'object') return 'requestedSchema must be a flat object schema.';
  if (!record.properties || typeof record.properties !== 'object' || Array.isArray(record.properties)) return 'requestedSchema needs a properties object.';
  const properties = record.properties as Record<string, unknown>;
  if (Object.keys(properties).length > MAX_ELICITATION_FIELDS) return 'The question has too many fields.';
  for (const [key, field] of Object.entries(properties)) {
    if (!field || typeof field !== 'object') return `Invalid schema for field ${key}.`;
    const options = elicitationOptionValuesDev(field);
    if (options && options.length > MAX_ELICITATION_OPTIONS) return `Too many options for field ${key}.`;
    const items = (field as Record<string, unknown>).items;
    const itemOptions = items ? elicitationOptionValuesDev(items) : null;
    if (itemOptions && itemOptions.length > MAX_ELICITATION_OPTIONS) return `Too many options for field ${key}.`;
  }
  if (Buffer.byteLength(JSON.stringify(schema), 'utf8') > MAX_ELICITATION_SCHEMA_BYTES) return 'The question schema is too large.';
  return null;
}

function validateElicitationContentDev(schema: Record<string, unknown>, content: unknown): string | null {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return 'Elicitation content must be an object.';
  if (Buffer.byteLength(JSON.stringify(content), 'utf8') > MAX_ELICITATION_CONTENT_BYTES) return 'Elicitation answer is too large.';
  const object = content as Record<string, unknown>;
  const properties = schema.properties && typeof schema.properties === 'object' ? (schema.properties as Record<string, unknown>) : {};
  if (Array.isArray(schema.required)) {
    for (const key of schema.required) {
      if (typeof key === 'string' && (object[key] === undefined || object[key] === null)) return `Missing required answer: ${key}`;
    }
  }
  for (const [key, value] of Object.entries(object)) {
    if (!(key in properties)) return `Unknown answer field: ${key}`;
    if (value === null) return `Answer field ${key} cannot be null.`;
    if (!elicitationValueMatchesDev(value, properties[key])) return `Answer field ${key} has an invalid value.`;
  }
  return null;
}

function emitElicitationResolvedDev(
  runtime: DevAcpRuntime,
  requestId: string,
  sessionId: string,
  subagentId: string | null,
  action: string,
  content: unknown = undefined,
  reason: string | null = null,
) {
  const payload: Record<string, unknown> = { repoPath: runtime.repoPath, sessionId, type: 'elicitation_resolved', requestId, action };
  if (subagentId) payload.subagentId = subagentId;
  if (content !== undefined && content !== null) payload.content = content;
  if (reason) payload.reason = reason;
  runtime.events.push(payload);
}

function cancelPendingElicitationsDev(runtime: DevAcpRuntime, sessionRoot: string | null, reason: string, respond: boolean = true) {
  const removed: Array<[string, DevPendingElicitation]> = [];
  for (const [requestId, pending] of [...runtime.elicitations]) {
    if (sessionRoot !== null && pending.sessionId !== sessionRoot) continue;
    runtime.elicitations.delete(requestId);
    removed.push([requestId, pending]);
  }
  for (const [requestId, pending] of removed) {
    if (respond) acpWrite(runtime.child, { jsonrpc: '2.0', id: pending.jsonrpcId, result: { action: 'cancel' } });
    emitElicitationResolvedDev(runtime, requestId, pending.sessionId, pending.subagentId, 'cancel', undefined, reason);
  }
}

function respondElicitationErrorDev(runtime: DevAcpRuntime, id: unknown, code: number, message: string) {
  acpWrite(runtime.child, { jsonrpc: '2.0', id, error: { code, message } });
}

function permissionContextDev(runtime: DevAcpRuntime, params: Record<string, unknown>): { root: string; subagentId: string | null } {
  const rawSession = typeof params.sessionId === 'string' ? params.sessionId : '';
  const tool = params.toolCall && typeof params.toolCall === 'object' ? (params.toolCall as Record<string, unknown>) : null;
  let child = tool ? opencodeChildMetaDev(tool) : null;
  if (child) {
    const { root } = registerOpencodeChildDev(runtime, rawSession, child, true);
    return { root, subagentId: child.id };
  }
  child = opencodeChildMetaDev(params);
  if (child) {
    const { root } = registerOpencodeChildDev(runtime, rawSession, child, true);
    return { root, subagentId: child.id };
  }
  if (runtime.subagents.has(rawSession)) return { root: rootSessionForDev(runtime, rawSession), subagentId: rawSession };
  const toolCallId = tool && typeof tool.toolCallId === 'string' ? tool.toolCallId : '';
  if (toolCallId) {
    for (const key of runtime.subagents.keys()) {
      if (toolCallId.startsWith(key + ':')) return { root: rawSession, subagentId: key };
    }
  }
  return { root: rawSession, subagentId: null };
}

function handleElicitationCreateDev(runtime: DevAcpRuntime, id: unknown, params: Record<string, unknown>) {
  if (params.mode !== 'form') {
    respondElicitationErrorDev(runtime, id, -32602, 'Only form elicitation is supported by Lantern.');
    return;
  }
  const rawSession = typeof params.sessionId === 'string' ? params.sessionId.trim() : '';
  if (!rawSession) {
    respondElicitationErrorDev(runtime, id, -32602, 'A session-scoped form elicitation is required.');
    return;
  }
  const rawMessage = typeof params.message === 'string' ? params.message.trim() : '';
  if (!rawMessage) {
    respondElicitationErrorDev(runtime, id, -32602, 'An elicitation message is required.');
    return;
  }
  const schema = params.requestedSchema;
  const schemaError = validateElicitationSchemaDev(schema);
  if (schemaError) {
    respondElicitationErrorDev(runtime, id, -32602, schemaError);
    return;
  }
  const message = rawMessage.slice(0, MAX_ELICITATION_MESSAGE_CHARS);
  const toolCallId = typeof params.toolCallId === 'string' ? params.toolCallId : null;
  let root = rawSession;
  let subagentId: string | null = null;
  const child = opencodeChildMetaDev(params);
  if (child) {
    const registered = registerOpencodeChildDev(runtime, rawSession, child, true);
    root = registered.root;
    subagentId = child.id;
  } else if (runtime.subagents.has(rawSession)) {
    root = rootSessionForDev(runtime, rawSession);
    subagentId = rawSession;
  }
  if (!subagentId && toolCallId) {
    for (const key of runtime.subagents.keys()) {
      if (toolCallId.startsWith(key + ':')) {
        subagentId = key;
        break;
      }
    }
  }
  const requestId = `elicit-${runtime.nextElicitation++}`;
  runtime.elicitations.set(requestId, { jsonrpcId: id, sessionId: root, subagentId, schema: schema as Record<string, unknown> });
  const payload: Record<string, unknown> = {
    repoPath: runtime.repoPath,
    sessionId: root,
    type: 'elicitation',
    requestId,
    message,
    schema,
  };
  if (subagentId) payload.subagentId = subagentId;
  if (toolCallId) payload.toolCallId = toolCallId;
  runtime.events.push(payload);
}

function acpParseResult(response: unknown): unknown {
  if (!response || typeof response !== 'object') throw new Error('ACP returned an empty response.');
  const record = response as { error?: { message?: string; data?: unknown }; result?: unknown };
  if (record.error) {
    const message = record.error.message || 'ACP request failed.';
    const data = record.error.data === undefined || record.error.data === null ? '' : ' (' + JSON.stringify(record.error.data) + ')';
    throw new Error(message + data);
  }
  return record.result ?? null;
}

function acpHandleMessage(runtime: DevAcpRuntime, raw: string): void {
  const line = raw.trim();
  if (!line) return;
  let message: Record<string, unknown>;
  try {
    message = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return;
  }
  const method = typeof message.method === 'string' ? message.method : null;
  const params = (message.params && typeof message.params === 'object' ? message.params : {}) as Record<string, unknown>;
  if (method) {
    const id = message.id;
    if (method === 'session/request_permission') {
      const { root, subagentId } = permissionContextDev(runtime, params);
      const buildMode = runtime.sessionModes.get(root) === 'build';
      const decision = interactivePermissionDecisionDev(
        params,
        runtime.sessionGrants.get(root) ?? [],
        runtime.sessionReadGrants.get(root) ?? [],
        runtime.repoPath,
        buildMode,
        true,
      );
      const options = permissionOptionsDev(params);
      const tool = (params.toolCall && typeof params.toolCall === 'object' ? params.toolCall : {}) as Record<string, unknown>;
      const kind = typeof tool.kind === 'string' ? tool.kind : 'other';
      const emitPermissionRow = (allowed: boolean, reason: string) => {
        const payload: Record<string, unknown> = {
          repoPath: runtime.repoPath,
          sessionId: root,
          type: 'permission',
          toolCallId: typeof tool.toolCallId === 'string' ? tool.toolCallId : null,
          title: typeof tool.title === 'string' ? tool.title : 'Tool permission',
          kind,
          allowed,
          reason,
        };
        if (subagentId) payload.subagentId = subagentId;
        runtime.events.push(payload);
      };
      if (decision.action === 'allow') {
        if (id !== undefined) acpWrite(runtime.child, { jsonrpc: '2.0', id, result: permissionOutcomeDev(permissionAllowOnceIdDev(options)) });
        if (!toolLooksLikeFileReadDev(tool, kind) || toolIsWebRequestDev(tool, kind)) emitPermissionRow(true, decision.reason);
      } else if (decision.action === 'deny') {
        if (id !== undefined) acpWrite(runtime.child, { jsonrpc: '2.0', id, result: permissionOutcomeDev(permissionRejectIdDev(options)) });
        emitPermissionRow(false, decision.reason);
      } else if (permissionAllowOnceIdDev(options) === null || id === undefined) {
        const reason = decision.reason + ' (the provider offered no allow option)';
        if (id !== undefined) acpWrite(runtime.child, { jsonrpc: '2.0', id, result: permissionOutcomeDev(permissionRejectIdDev(options)) });
        emitPermissionRow(false, reason);
      } else {
        const requestId = `perm-${runtime.nextPermission++}`;
        const pending: DevPendingPermission = {
          jsonrpcId: id,
          sessionId: root,
          subagentId,
          promptKind: decision.promptKind,
          folders: decision.folders,
          targets: decision.targets,
          options,
        };
        runtime.permissions.set(requestId, pending);
        emitPermissionRequestDev(runtime, params, requestId, root, subagentId, decision.promptKind, decision.reason, decision.folders, decision.targets);
      }
    } else if (method === 'elicitation/create') {
      if (id !== undefined) handleElicitationCreateDev(runtime, id, params);
    } else if (method === '$/cancel_request') {
      const requestId = params.requestId;
      for (const [key, pending] of [...runtime.elicitations]) {
        if (pending.jsonrpcId === requestId) {
          runtime.elicitations.delete(key);
          emitElicitationResolvedDev(runtime, key, pending.sessionId, pending.subagentId, 'cancel', undefined, 'The agent cancelled the question.');
          break;
        }
      }
      for (const [key, pending] of [...runtime.permissions]) {
        if (pending.jsonrpcId === requestId) {
          runtime.permissions.delete(key);
          emitPermissionResolvedDev(runtime, key, pending, 'cancelled', false, 'The agent cancelled the permission request.');
          break;
        }
      }
    } else if (method === 'session/update') {
      const outerSessionId = typeof params.sessionId === 'string' ? params.sessionId : '';
      const update = (params.update && typeof params.update === 'object' ? params.update : {}) as Record<string, unknown>;
      const kind = typeof update.sessionUpdate === 'string' ? update.sessionUpdate : '';
      if (kind === 'subagent_update') {
        handleStandardSubagentUpdateDev(runtime, outerSessionId, update);
      } else {
        const { root, subagentId } = resolveUpdateContextDev(runtime, outerSessionId, update);
        const suppressed = runtime.suppressSession === root;
        if (kind === 'session_message' || kind === 'session_message_chunk') {
          if (subagentId && !suppressed) handleSubagentMessageDev(runtime, root, subagentId, outerSessionId, update);
        } else if (kind === 'available_commands_update') {
          if (!subagentId && !suppressed) {
            const event = acpNormalizeUpdate(root, runtime.repoPath, update, null);
            if (event) runtime.events.push(event);
          }
        } else if (!suppressed) {
          const event = acpNormalizeUpdate(root, runtime.repoPath, update, subagentId);
          if (event) runtime.events.push(event);
        }
      }
    } else if (id !== undefined) {
      acpWrite(runtime.child, { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not supported by Lantern ACP client.' } });
    }
    return;
  }
  const id = typeof message.id === 'number' ? message.id : null;
  if (id === null) return;
  const pending = runtime.pending.get(id);
  if (pending) {
    runtime.pending.delete(id);
    clearTimeout(pending.timer);
    pending.resolve(message);
    return;
  }
  const promptSession = runtime.prompts.get(id);
  if (promptSession) {
    runtime.prompts.delete(id);
    const result = (message.result && typeof message.result === 'object' ? message.result : {}) as Record<string, unknown>;
    const error = (message.error && typeof message.error === 'object' ? message.error : null) as { message?: string } | null;
    runtime.events.push({
      repoPath: runtime.repoPath,
      sessionId: promptSession,
      type: 'turn_finished',
      stopReason: typeof result.stopReason === 'string' ? result.stopReason : null,
      error: error?.message ?? null,
    });
    cancelPendingElicitationsDev(runtime, promptSession, 'The turn ended before the question was answered.', true);
    cancelPendingPermissionsDev(runtime, promptSession, 'The turn ended before the permission was answered.', true);
  }
}

function acpAcquireRuntime(repoPath: string, bin: string, provider: DevProviderId): Promise<DevAcpRuntime> {
  const existing = devAcpRuntime.get(repoPath);
  if (existing && existing.alive && existing.provider === provider) return Promise.resolve(existing);
  if (existing) {
    existing.child.kill('SIGTERM');
    devAcpRuntime.delete(repoPath);
  }
  const label = devProviderLabel(provider);
  return new Promise<DevAcpRuntime>((resolve, reject) => {
    const child = spawnProviderDev(provider, bin, repoPath, ACP_INTERACTIVE_PERMISSIONS);
    const runtime: DevAcpRuntime = {
      provider,
      repoPath,
      child,
      nextId: 1,
      pending: new Map(),
      prompts: new Map(),
      suppressSession: null,
      events: [],
      stderrTail: '',
      alive: true,
      buffer: '',
      sessionGrants: new Map(),
      sessionModes: new Map(),
      sessionOptions: new Map(),
      subagents: new Map(),
      elicitations: new Map(),
      nextElicitation: 1,
      sessionReadGrants: new Map(),
      permissions: new Map(),
      nextPermission: 1,
    };
    devAcpRuntime.set(repoPath, runtime);
    let stdoutBuffer = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString('utf8');
      let index = stdoutBuffer.indexOf('\n');
      while (index !== -1) {
        acpHandleMessage(runtime, stdoutBuffer.slice(0, index));
        stdoutBuffer = stdoutBuffer.slice(index + 1);
        index = stdoutBuffer.indexOf('\n');
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      runtime.stderrTail = (runtime.stderrTail + chunk.toString('utf8')).slice(-4000);
    });
    child.on('error', (error) => {
      runtime.alive = false;
      for (const pending of runtime.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error(`${label} error: ${error.message}`));
      }
      runtime.pending.clear();
      reject(new Error(`Could not start ${label}: ${error.message}`));
    });
    child.on('close', () => {
      runtime.alive = false;
      const tail = runtime.stderrTail.trim() ? ' · ' + runtime.stderrTail.trim().slice(0, 500) : '';
      for (const pending of runtime.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error(label + ' closed the connection.' + tail));
      }
      runtime.pending.clear();
      for (const [requestId, pending] of runtime.elicitations) {
        runtime.events.push({ repoPath: runtime.repoPath, sessionId: pending.sessionId, type: 'elicitation_resolved', requestId, action: 'cancel', reason: 'The agent connection closed.' });
      }
      runtime.elicitations.clear();
      for (const [requestId, pending] of runtime.permissions) {
        emitPermissionResolvedDev(runtime, requestId, pending, 'cancelled', false, 'The agent connection closed.');
      }
      runtime.permissions.clear();
      for (const sessionId of runtime.prompts.values()) {
        runtime.events.push({ repoPath: runtime.repoPath, sessionId, type: 'turn_finished', stopReason: null, error: label + ' closed the connection.' + tail });
      }
      runtime.prompts.clear();
    });
    acpRequest(runtime, 'initialize', acpInteractiveInitializeParams(), 15_000)
      .then(() => resolve(runtime))
      .catch((error) => {
        runtime.alive = false;
        child.kill('SIGTERM');
        reject(error instanceof Error ? error : new Error(String(error)));
      });
  });
}

function acpRequest(runtime: DevAcpRuntime, method: string, params: Record<string, unknown>, timeoutMs: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (!runtime.alive) {
      reject(new Error(devProviderLabel(runtime.provider) + ' is not running.'));
      return;
    }
    const id = runtime.nextId++;
    const timer = setTimeout(() => {
      runtime.pending.delete(id);
      reject(new Error(`${devProviderLabel(runtime.provider)} timed out waiting for ${method}.`));
    }, timeoutMs);
    runtime.pending.set(id, {
      resolve: (value) => {
        try {
          resolve(acpParseResult(value));
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      },
      reject: (error) => reject(error),
      timer,
    });
    try {
      acpWrite(runtime.child, { jsonrpc: '2.0', id, method, params });
    } catch (error) {
      clearTimeout(timer);
      runtime.pending.delete(id);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function acpConfigSupports(options: DevAgentConfigOption[], id: string, value: string): boolean {
  const option = options.find((item) => item.id === id);
  if (!option) return false;
  if (Array.isArray(option.options) && option.options.length > 0) return option.options.some((item) => item.value === value);
  return true;
}

function acpIsEffortOption(option: DevAgentConfigOption): boolean {
  const raw = option as unknown as Record<string, unknown>;
  return option.id === 'effort' || option.id === 'reasoning_effort' || raw.category === 'thought_level';
}

function acpIsModeOption(option: DevAgentConfigOption): boolean {
  const raw = option as unknown as Record<string, unknown>;
  return option.id === 'mode' || raw.category === 'mode';
}

function acpRawEffortOptionId(options: DevAgentConfigOption[]): string {
  return options.find(acpIsEffortOption)?.id ?? 'effort';
}

function normalizeDevConfigOptions(rawOptions: DevAgentConfigOption[], logicalMode: string): DevAgentConfigOption[] {
  const out: DevAgentConfigOption[] = [];
  for (const option of rawOptions) {
    if (option.id === 'model') {
      out.push(option);
    } else if (acpIsEffortOption(option)) {
      if (!out.some((item) => item.id === 'effort')) out.push({ ...option, id: 'effort' });
    } else if (acpIsModeOption(option)) {
      if (!out.some((item) => item.id === 'mode')) {
        out.push({
          ...option,
          id: 'mode',
          currentValue: logicalMode,
          options: [
            { value: 'plan', name: 'Plan' },
            { value: 'build', name: 'Build' },
          ],
        });
      }
    }
  }
  return out;
}

function devProviderModeId(provider: DevProviderId, logicalMode: string): string {
  if (provider === 'opencode') return logicalMode === 'build' ? 'build' : 'plan';
  if (provider === 'codex') return 'read-only';
  return logicalMode === 'build' ? 'default' : 'plan';
}

function canSetProviderMode(provider: DevProviderId, rawOptions: DevAgentConfigOption[], logicalMode: string): boolean {
  const option = rawOptions.find(acpIsModeOption);
  if (!option) return false;
  const values = Array.isArray(option.options) ? option.options.map((item) => item.value) : [];
  if (!values.length) return provider !== 'opencode' ? true : acpModeSupportsPlan(rawOptions);
  if (provider === 'opencode') return logicalMode === 'plan' ? acpModeSupportsPlan(rawOptions) : values.includes(logicalMode);
  return values.includes(devProviderModeId(provider, logicalMode));
}

async function acpApplySessionConfig(runtime: DevAcpRuntime, sessionId: string, initial: DevAgentConfigOption[], model: string | null, effort: string | null): Promise<DevAgentConfigOption[]> {
  const provider = runtime.provider;
  let raw = initial;
  runtime.sessionOptions.set(sessionId, raw);
  runtime.sessionModes.set(sessionId, 'plan');
  if (model && model.trim() && acpConfigValue(raw, 'model') !== model) {
    try {
      const result = await acpRequest(runtime, 'session/set_config_option', { sessionId, configId: 'model', value: model }, 20_000);
      const next = acpConfigOptions(result);
      if (next.length > 0) raw = next;
    } catch {
      // Keep the session's current model; the UI reports the fallback.
    }
  }
  if (effort && effort.trim()) {
    const effortId = acpRawEffortOptionId(raw);
    if (acpConfigSupports(raw, effortId, effort) && acpConfigValue(raw, effortId) !== effort) {
      try {
        const result = await acpRequest(runtime, 'session/set_config_option', { sessionId, configId: effortId, value: effort }, 20_000);
        const next = acpConfigOptions(result);
        if (next.length > 0) raw = next;
      } catch {
        // Keep the session's current effort; the UI reports the fallback.
      }
    }
  }
  const targetMode = devProviderModeId(provider, 'plan');
  const needsPlan = provider === 'opencode'
    ? acpModeSupportsPlan(raw) && acpConfigValue(raw, 'mode') !== 'plan'
    : canSetProviderMode(provider, raw, 'plan') && acpConfigValue(raw, 'mode') !== targetMode;
  if (needsPlan) {
    try {
      await acpRequest(runtime, 'session/set_mode', { sessionId, modeId: targetMode }, 20_000);
    } catch (error) {
      if (provider !== 'opencode') throw new Error('Could not set ' + devProviderLabel(provider) + ' mode: ' + (error instanceof Error ? error.message : String(error)));
    }
  }
  runtime.sessionModes.set(sessionId, 'plan');
  runtime.sessionOptions.set(sessionId, raw);
  return normalizeDevConfigOptions(raw, 'plan');
}

function unavailableProviderDev(provider: DevProviderId, error: string, cli: string | null = null): Record<string, unknown> {
  return { id: provider, name: DEV_PROVIDER_SPECS[provider].name, available: false, acp: false, binary: null, version: null, error, present: cli !== null, cli };
}

async function probeAdapterDev(provider: DevProviderId, bin: string, cli: string | null = null): Promise<Record<string, unknown>> {
  const name = DEV_PROVIDER_SPECS[provider].name;
  return new Promise((resolve) => {
    const child = spawnProviderDev(provider, bin, process.cwd(), ACP_READ_ONLY_PERMISSIONS);
    let settled = false;
    let buffer = '';
    let stderrTail = '';
    const finish = (info: Record<string, unknown>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.kill('SIGTERM'); } catch { /* already gone */ }
      resolve(info);
    };
    const timer = setTimeout(() => finish({ id: provider, name, available: true, acp: false, binary: bin, version: null, error: name + ' ACP did not answer initialize in time.', present: true, cli }), 10_000);
    child.on('error', (error) => finish({ ...unavailableProviderDev(provider, 'Could not start ' + name + ' ACP: ' + error.message, cli), available: true, binary: bin, present: true }));
    child.stderr?.on('data', (chunk: Buffer) => { stderrTail = (stderrTail + chunk.toString('utf8')).slice(-1000); });
    child.stdout?.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      let index = buffer.indexOf('\n');
      while (index !== -1) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        index = buffer.indexOf('\n');
        if (!line) continue;
        let message: Record<string, unknown>;
        try { message = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
        if (message.id !== 1) continue;
        const err = message.error && typeof message.error === 'object' ? (message.error as { message?: string }).message : null;
        if (err) {
          finish({ id: provider, name, available: true, acp: false, binary: bin, version: null, error: err, present: true, cli });
          return;
        }
        const result = (message.result && typeof message.result === 'object' ? message.result : {}) as Record<string, unknown>;
        const agentInfo = result.agentInfo && typeof result.agentInfo === 'object' ? (result.agentInfo as Record<string, unknown>) : {};
        finish({
          id: provider, name, available: true, acp: true, binary: bin,
          version: typeof agentInfo.version === 'string' ? agentInfo.version : null,
          error: null,
          present: true, cli,
        });
        return;
      }
    });
    child.on('close', () => finish({
      id: provider, name, available: true, acp: false, binary: bin, version: null,
      error: name + ' ACP closed the connection during initialize.' + (stderrTail.trim() ? ' · ' + stderrTail.trim().slice(0, 500) : ''),
      present: true, cli,
    }));
    acpWrite(child, { jsonrpc: '2.0', id: 1, method: 'initialize', params: acpInitializeParams() });
  });
}

async function agentProbeDev(rawProvider: unknown = 'opencode', allowInstall: boolean = true): Promise<Record<string, unknown>> {
  let provider: DevProviderId;
  try { provider = devProviderId(rawProvider); } catch (error) {
    return { id: 'unknown', name: 'Unknown', available: false, acp: false, binary: null, version: null, error: error instanceof Error ? error.message : String(error), present: false, cli: null };
  }
  const cli = findProviderCliDev(provider);
  let bin: string;
  try {
    bin = await resolveProviderBinDev(provider, allowInstall);
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error);
    if (!allowInstall && provider !== 'opencode' && message.includes('ACP adapter is not installed yet')) {
      const name = DEV_PROVIDER_SPECS[provider].name;
      message = cli
        ? name + ' CLI found on this Mac. Select ' + name + ' to install its ACP adapter automatically.'
        : name + ' CLI not found on PATH. Install ' + (provider === 'claude' ? 'Claude Code' : name) + ' or set ' + DEV_PROVIDER_SPECS[provider].envVar + '.';
    }
    return unavailableProviderDev(provider, message, cli);
  }
  if (provider === 'opencode') {
    let version: string | null = null;
    try {
      const result = await execCommand(bin, ['--version'], { env: acpEnv(bin, ACP_READ_ONLY_PERMISSIONS, provider), timeout: 5000 });
      version = result.stdout.trim().split('\n')[0] || result.stderr.trim().split('\n')[0] || null;
    } catch {
      version = null;
    }
    let acp = true;
    let error: string | null = null;
    try {
      await execCommand(bin, ['acp', '--help'], { env: acpEnv(bin, ACP_READ_ONLY_PERMISSIONS, provider), timeout: 5000 });
    } catch (err) {
      acp = false;
      error = err instanceof Error ? err.message : 'This OpenCode build does not expose `opencode acp`.';
    }
    return { id: 'opencode', name: 'OpenCode', available: true, acp, binary: bin, version, error, present: true, cli: bin };
  }
  return probeAdapterDev(provider, bin, cli);
}

async function agentProvidersDev(): Promise<Array<Record<string, unknown>>> {
  return Promise.all(DEV_PROVIDER_ORDER.map((provider) => agentProbeDev(provider, false)));
}

async function agentRuntimeForDev(rawRepo: string, rawProvider: unknown = 'opencode'): Promise<{ runtime: DevAcpRuntime; repoPath: string; provider: DevProviderId }> {
  const provider = devProviderId(rawProvider);
  const repoPath = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const bin = await resolveProviderBinDev(provider, true);
  const runtime = await acpAcquireRuntime(repoPath, bin, provider);
  return { runtime, repoPath, provider };
}

async function agentNewSessionDev(rawRepo: string, rawModel: string | null, rawEffort: string | null = null, rawProvider: unknown = 'opencode'): Promise<Record<string, unknown>> {
  const { runtime, repoPath, provider } = await agentRuntimeForDev(rawRepo, rawProvider);
  const result = await acpRequest(runtime, 'session/new', { cwd: repoPath, mcpServers: [] }, 45_000);
  const record = result as { sessionId?: unknown; configOptions?: unknown };
  if (typeof record.sessionId !== 'string') throw new Error(devProviderLabel(provider) + ' did not return a session id.');
  const sessionId = record.sessionId;
  const config = await acpApplySessionConfig(runtime, sessionId, acpConfigOptions(result), rawModel || null, rawEffort || null);
  return { provider, sessionId, cwd: repoPath, configOptions: config };
}

async function agentLoadSessionDev(rawRepo: string, rawSessionId: string, rawModel: string | null, rawEffort: string | null = null, rawProvider: unknown = 'opencode'): Promise<Record<string, unknown>> {
  const sessionId = String(rawSessionId ?? '').trim();
  if (!sessionId) throw new Error('A session id is required.');
  const { runtime, repoPath, provider } = await agentRuntimeForDev(rawRepo, rawProvider);
  runtime.suppressSession = sessionId;
  let result: unknown;
  try {
    result = await acpRequest(runtime, 'session/load', { cwd: repoPath, sessionId, mcpServers: [] }, 45_000);
  } finally {
    runtime.suppressSession = null;
  }
  const record = result as { sessionId?: unknown } | null;
  const loadedId = record && typeof record.sessionId === 'string' ? record.sessionId : sessionId;
  const config = await acpApplySessionConfig(runtime, loadedId, acpConfigOptions(result), rawModel || null, rawEffort || null);
  return { provider, sessionId: loadedId, cwd: repoPath, configOptions: config };
}

async function agentSetConfigDev(rawRepo: string, rawSessionId: string, configId: string, value: string, rawProvider: unknown = 'opencode'): Promise<DevAgentConfigOption[]> {
  if (!configId.trim()) throw new Error('A config id is required.');
  const { runtime, provider } = await agentRuntimeForDev(rawRepo, rawProvider);
  if (configId === 'mode') {
    const granted = runtime.sessionGrants.get(rawSessionId)?.length ?? 0;
    if (value === 'build' && granted === 0) throw new Error('Build mode requires an authorized write scope.');
    if (value !== 'plan' && value !== 'build') throw new Error('Unknown session mode: ' + value);
    const rawOptions = runtime.sessionOptions.get(rawSessionId) ?? [];
    if (provider === 'opencode') {
      await acpRequest(runtime, 'session/set_mode', { sessionId: rawSessionId, modeId: value }, 20_000);
    } else if (provider === 'codex') {
      if (value === 'plan' && canSetProviderMode(provider, rawOptions, 'plan')) {
        await acpRequest(runtime, 'session/set_mode', { sessionId: rawSessionId, modeId: 'read-only' }, 20_000);
      }
    } else if (canSetProviderMode(provider, rawOptions, value)) {
      await acpRequest(runtime, 'session/set_mode', { sessionId: rawSessionId, modeId: devProviderModeId(provider, value) }, 20_000);
    } else {
      throw new Error('Could not set ' + devProviderLabel(provider) + ' mode: mode is not available.');
    }
    runtime.sessionModes.set(rawSessionId, value);
    return normalizeDevConfigOptions(rawOptions, value);
  }
  const rawOptions = runtime.sessionOptions.get(rawSessionId) ?? [];
  const actualId = configId === 'effort' ? acpRawEffortOptionId(rawOptions) : configId;
  const result = await acpRequest(runtime, 'session/set_config_option', { sessionId: rawSessionId, configId: actualId, value }, 20_000);
  const next = acpConfigOptions(result);
  const stored = next.length > 0 ? next : rawOptions;
  runtime.sessionOptions.set(rawSessionId, stored);
  return normalizeDevConfigOptions(stored, runtime.sessionModes.get(rawSessionId) ?? 'plan');
}

async function agentSetSessionGrantsDev(rawRepo: string, rawSessionId: string, roots: string[], rawReadRoots: unknown = [], rawProvider: unknown = 'opencode'): Promise<null> {
  const sessionId = String(rawSessionId ?? '').trim();
  if (!sessionId) throw new Error('An agent session id is required.');
  if (roots.length > 4) throw new Error('At most 4 workspace roots can be granted to a session.');
  const readRoots = Array.isArray(rawReadRoots) ? rawReadRoots.map((root) => String(root)) : [];
  if (readRoots.length > 50) throw new Error('At most 50 read folders can be allowed for a session.');
  const { runtime } = await agentRuntimeForDev(rawRepo, rawProvider);
  const clean: string[] = [];
  for (const raw of roots) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;
    let canonical: string;
    try {
      canonical = realpathSync(path.resolve(expandHome(trimmed)));
    } catch {
      throw new Error('Workspace folder not found: ' + trimmed);
    }
    if (!statSync(canonical).isDirectory()) throw new Error('Not a folder: ' + trimmed);
    if (!clean.includes(canonical)) clean.push(canonical);
  }
  if (clean.length) runtime.sessionGrants.set(sessionId, clean);
  else runtime.sessionGrants.delete(sessionId);
  const cleanRead: string[] = [];
  for (const raw of readRoots) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;
    try {
      const canonical = realpathSync(path.resolve(expandHome(trimmed)));
      if (statSync(canonical).isDirectory() && !cleanRead.includes(canonical)) cleanRead.push(canonical);
    } catch {
      // Ignore folders that no longer exist.
    }
  }
  if (cleanRead.length) runtime.sessionReadGrants.set(sessionId, cleanRead);
  else runtime.sessionReadGrants.delete(sessionId);
  return null;
}

async function agentAnswerPermissionDev(
  rawRepo: string,
  rawSessionId: string,
  rawRequestId: string,
  rawDecision: string,
  rawProvider: unknown = 'opencode',
): Promise<null> {
  const provider = devProviderId(rawProvider);
  const repoPath = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const runtime = devAcpRuntime.get(repoPath);
  if (!runtime || !runtime.alive || runtime.provider !== provider) throw new Error('The agent session is not running.');
  const decision = String(rawDecision ?? '').trim().toLowerCase();
  if (!['allow_once', 'allow_always', 'deny'].includes(decision)) throw new Error('Unknown permission decision.');
  const requestId = String(rawRequestId ?? '').trim();
  if (!requestId) throw new Error('A permission request id is required.');
  const pending = runtime.permissions.get(requestId);
  if (!pending) throw new Error('That permission request is no longer pending.');
  const sessionId = String(rawSessionId ?? '').trim();
  if (sessionId && pending.sessionId !== sessionId) throw new Error('That permission request does not belong to this session.');
  const allowed = decision !== 'deny';
  if (allowed && pending.promptKind === 'plan_edit' && runtime.sessionModes.get(pending.sessionId) !== 'build') {
    throw new Error('Switch this chat to Build before allowing the edit.');
  }
  const optionId = decision === 'deny'
    ? permissionRejectIdDev(pending.options)
    : decision === 'allow_always'
      ? permissionAllowAlwaysIdDev(pending.options)
      : permissionAllowOnceIdDev(pending.options);
  if (allowed && !optionId) throw new Error('The provider did not offer an allow option for this request.');
  runtime.permissions.delete(requestId);
  acpWrite(runtime.child, { jsonrpc: '2.0', id: pending.jsonrpcId, result: permissionOutcomeDev(optionId) });
  if (allowed && decision === 'allow_always' && pending.promptKind === 'read') {
    const current = runtime.sessionReadGrants.get(pending.sessionId) ?? [];
    for (const folder of pending.folders) {
      try {
        const canonical = realpathSync(folder);
        if (statSync(canonical).isDirectory() && !current.includes(canonical)) current.push(canonical);
      } catch {
        // Folder disappeared between prompt and answer.
      }
    }
    if (current.length) runtime.sessionReadGrants.set(pending.sessionId, current);
  }
  let reason = 'Allowed by you.';
  let decisionLabel: string = decision;
  if (decision === 'deny') {
    reason = 'Denied by you.';
    decisionLabel = 'deny';
  } else if (decision === 'allow_always' && pending.promptKind === 'read') {
    reason = 'Allowed by you for this folder.';
  } else if (decision === 'allow_always') {
    decisionLabel = 'allow_once';
  }
  emitPermissionResolvedDev(runtime, requestId, pending, decisionLabel, allowed, reason);
  return null;
}

async function agentPromptDev(rawRepo: string, sessionId: string, text: string, rawProvider: unknown = 'opencode'): Promise<null> {
  if (!text.trim()) throw new Error('Ask ' + DEV_PROVIDER_SPECS[devProviderId(rawProvider)].name + ' something first.');
  const { runtime, repoPath } = await agentRuntimeForDev(rawRepo, rawProvider);
  cancelPendingElicitationsDev(runtime, sessionId, 'A new turn started before the question was answered.', true);
  cancelPendingPermissionsDev(runtime, sessionId, 'A new turn started before the permission was answered.', true);
  const id = runtime.nextId++;
  runtime.prompts.set(id, sessionId);
  runtime.events.push({ repoPath, sessionId, type: 'turn_started' });
  acpWrite(runtime.child, {
    jsonrpc: '2.0', id, method: 'session/prompt',
    params: { sessionId, prompt: [{ type: 'text', text }] },
  });
  return null;
}

async function agentCancelDev(rawRepo: string, sessionId: string, rawProvider: unknown = 'opencode'): Promise<null> {
  const provider = devProviderId(rawProvider);
  const repoPath = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const runtime = devAcpRuntime.get(repoPath);
  if (runtime && runtime.alive && runtime.provider === provider) {
    const root = rootSessionForDev(runtime, sessionId);
    acpWrite(runtime.child, { jsonrpc: '2.0', method: 'session/cancel', params: { sessionId } });
    cancelPendingElicitationsDev(runtime, root, 'The turn was cancelled.', true);
    cancelPendingPermissionsDev(runtime, root, 'The turn was cancelled.', true);
  }
  return null;
}

async function agentAnswerElicitationDev(
  rawRepo: string,
  rawSessionId: string,
  rawRequestId: string,
  rawAction: string,
  rawContent: unknown,
  rawProvider: unknown = 'opencode',
): Promise<null> {
  const provider = devProviderId(rawProvider);
  const repoPath = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const runtime = devAcpRuntime.get(repoPath);
  if (!runtime || !runtime.alive || runtime.provider !== provider) throw new Error('The agent session is not running.');
  const action = String(rawAction ?? '').trim().toLowerCase();
  if (!['accept', 'decline', 'cancel'].includes(action)) throw new Error('Unknown elicitation action.');
  const requestId = String(rawRequestId ?? '').trim();
  if (!requestId) throw new Error('An elicitation request id is required.');
  const pending = runtime.elicitations.get(requestId);
  if (!pending) throw new Error('That question is no longer pending.');
  const sessionId = String(rawSessionId ?? '').trim();
  if (sessionId && pending.sessionId !== sessionId) throw new Error('That question does not belong to this session.');
  let content: Record<string, unknown> | null = null;
  if (action === 'accept') {
    content = rawContent && typeof rawContent === 'object' && !Array.isArray(rawContent) ? (rawContent as Record<string, unknown>) : {};
    const validation = validateElicitationContentDev(pending.schema, content);
    if (validation) throw new Error(validation);
  }
  const resultPayload = action === 'accept' ? { action: 'accept', content } : { action };
  runtime.elicitations.delete(requestId);
  acpWrite(runtime.child, { jsonrpc: '2.0', id: pending.jsonrpcId, result: resultPayload });
  emitElicitationResolvedDev(runtime, requestId, pending.sessionId, pending.subagentId, action, action === 'accept' ? content : undefined, null);
  return null;
}

async function agentDeleteSessionDev(rawRepo: string, rawSessionId: string, rawProvider: unknown = 'opencode'): Promise<null> {
  const provider = devProviderId(rawProvider);
  const sessionId = String(rawSessionId ?? '').trim();
  if (!sessionId) return null;
  const repoPath = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim()))).catch(() => null);
  if (!repoPath) return null;
  const runtime = devAcpRuntime.get(repoPath);
  if (!runtime || !runtime.alive || runtime.provider !== provider) return null;
  cancelPendingElicitationsDev(runtime, rootSessionForDev(runtime, sessionId), 'The session was deleted.', true);
  cancelPendingPermissionsDev(runtime, rootSessionForDev(runtime, sessionId), 'The session was deleted.', true);
  try {
    await acpRequest(runtime, 'session/delete', { sessionId }, 10_000);
  } catch {
    // Deleting the provider-side session is best-effort; local history is already gone.
  }
  return null;
}

async function agentCloseDev(rawRepo: string | null, rawProvider: unknown = null): Promise<null> {
  const provider = rawProvider == null || rawProvider === '' ? null : devProviderId(rawProvider);
  if (!rawRepo) {
    for (const runtime of devAcpRuntime.values()) {
      if (!provider || runtime.provider === provider) runtime.child.kill('SIGTERM');
    }
    if (!provider) devAcpRuntime.clear();
    else for (const [key, runtime] of devAcpRuntime) { if (runtime.provider === provider) devAcpRuntime.delete(key); }
    return null;
  }
  const repoPath = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim()))).catch(() => null);
  if (!repoPath) return null;
  const runtime = devAcpRuntime.get(repoPath);
  if (runtime && (!provider || runtime.provider === provider)) {
    runtime.child.kill('SIGTERM');
    devAcpRuntime.delete(repoPath);
  }
  return null;
}

async function agentPollDev(rawRepo: string): Promise<Array<Record<string, unknown>>> {
  const repoPath = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim()))).catch(() => null);
  if (!repoPath) return [];
  const runtime = devAcpRuntime.get(repoPath);
  if (!runtime) return [];
  return runtime.events.splice(0, runtime.events.length);
}

function agentStoreKey(repoPath: string, scope: string | null = null): string {
  const trimmed = (scope ?? '').trim();
  if (trimmed.length > 120) throw new Error('Agent thread scope is too long.');
  return crypto.createHash('sha256').update(trimmed ? repoPath + '\0' + trimmed : repoPath).digest('hex').slice(0, 16);
}

function agentStoreFile(repoPath: string, scope: string | null = null): string {
  return path.join(process.cwd(), '.lantern-dev-agent', agentStoreKey(repoPath, scope) + '.json');
}

async function agentStoreGetDev(rawRepo: string, scope: string | null = null): Promise<unknown | null> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  try {
    const text = await fs.readFile(agentStoreFile(root, scope), 'utf8');
    if (text.length > 6 * 1024 * 1024) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function agentStoreSetDev(rawRepo: string, thread: unknown, scope: string | null = null): Promise<null> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const file = agentStoreFile(root, scope);
  const payload = JSON.stringify(thread, null, 2) + '\n';
  if (payload.length > 6 * 1024 * 1024) throw new Error('Agent thread is too large to store locally.');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, payload, 'utf8');
  return null;
}


const DEV_AGENT_HISTORY_LIMIT = 100;

interface DevAgentConversationMeta {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  model: string | null;
  sessionId: string | null;
  turns: number;
  preview: string;
}

interface DevAgentHistoryIndex {
  version: number;
  activeId: string | null;
  conversations: DevAgentConversationMeta[];
}

function devHistoryDir(repoPath: string, scope: string | null): string {
  return path.join(process.cwd(), '.lantern-dev-agent', 'history', agentStoreKey(repoPath, scope));
}

function devHistoryLegacyFile(repoPath: string, scope: string | null): string {
  return agentStoreFile(repoPath, scope);
}

function devHistoryIdOk(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,80}$/.test(id);
}

function devHistoryNormalizeText(value: unknown, maxChars: number, fallback: string): string {
  const normalized = String(value ?? '').split(/\s+/).filter(Boolean).join(' ');
  if (!normalized) return fallback;
  if (normalized.length <= maxChars) return normalized;
  return normalized.slice(0, Math.max(1, maxChars - 1)) + '…';
}

function devHistoryTrimOptional(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function devHistoryDeriveMeta(id: string, thread: Record<string, unknown>, createdHint?: number, now: number = Date.now()): DevAgentConversationMeta {
  const items = Array.isArray(thread.items) ? (thread.items as Array<Record<string, unknown>>) : [];
  const firstUser = items.find((item) => item && item.kind === 'user' && typeof item.text === 'string');
  const lastText = [...items].reverse().find((item) => item && ['user', 'assistant', 'notice'].includes(String(item.kind)) && typeof item.text === 'string');
  const updatedAt = typeof thread.updatedAt === 'number' && Number.isFinite(thread.updatedAt) ? Math.max(0, Math.round(thread.updatedAt)) : now;
  const createdAt = createdHint ?? updatedAt;
  return {
    id,
    title: devHistoryNormalizeText(firstUser?.text, 56, 'Untitled conversation'),
    createdAt,
    updatedAt: Math.max(updatedAt, createdAt),
    model: devHistoryTrimOptional(thread.model),
    sessionId: devHistoryTrimOptional(thread.sessionId),
    turns: items.filter((item) => item && item.kind === 'user').length,
    preview: devHistoryNormalizeText(lastText?.text, 120, ''),
  };
}

async function devAtomicWrite(file: string, payload: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid + '-' + crypto.randomBytes(4).toString('hex');
  await fs.writeFile(tmp, payload, 'utf8');
  await fs.rename(tmp, file);
}

async function devReadHistoryIndex(dir: string): Promise<DevAgentHistoryIndex | null> {
  try {
    const text = await fs.readFile(path.join(dir, 'index.json'), 'utf8');
    const parsed = JSON.parse(text) as Partial<DevAgentHistoryIndex>;
    return {
      version: 1,
      activeId: typeof parsed.activeId === 'string' ? parsed.activeId : null,
      conversations: Array.isArray(parsed.conversations) ? (parsed.conversations as DevAgentConversationMeta[]) : [],
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function devSortHistory(index: DevAgentHistoryIndex): DevAgentHistoryIndex {
  index.version = 1;
  index.conversations.sort((left, right) => right.updatedAt - left.updatedAt || left.id.localeCompare(right.id));
  if (index.activeId && !index.conversations.some((item) => item.id === index.activeId)) index.activeId = null;
  return index;
}

async function devLoadHistoryIndex(dir: string, legacyFile: string): Promise<DevAgentHistoryIndex> {
  const existing = await devReadHistoryIndex(dir);
  if (existing) return existing;
  const index: DevAgentHistoryIndex = { version: 1, activeId: null, conversations: [] };
  try {
    const text = await fs.readFile(legacyFile, 'utf8');
    if (text.length <= 6 * 1024 * 1024) {
      const thread = JSON.parse(text) as Record<string, unknown>;
      const items = Array.isArray(thread.items) ? thread.items : [];
      if (items.length > 0) {
        const id = 'legacy';
        const meta = devHistoryDeriveMeta(id, thread, typeof thread.updatedAt === 'number' ? Math.round(thread.updatedAt) : undefined);
        await devAtomicWrite(path.join(dir, 'conversations', id + '.json'), JSON.stringify(thread, null, 2) + '\n');
        index.conversations.push(meta);
        index.activeId = id;
        await devAtomicWrite(path.join(dir, 'index.json'), JSON.stringify(index, null, 2) + '\n');
      }
    }
  } catch {
    // Missing or unreadable legacy thread is an empty history.
  }
  return devSortHistory(index);
}

async function agentResolveFolderDev(rawRepo: string): Promise<string> {
  const trimmed = String(rawRepo ?? '').trim();
  if (!trimmed) throw new Error('A folder path is required.');
  let root: string;
  try {
    root = await fs.realpath(path.resolve(expandHome(trimmed)));
  } catch {
    throw new Error('Folder not found: ' + trimmed);
  }
  if (!statSync(root).isDirectory()) throw new Error('Not a folder: ' + root);
  return root;
}

async function agentHistoryListDev(rawRepo: string, scope: string | null = null): Promise<DevAgentHistoryIndex> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const index = await devLoadHistoryIndex(devHistoryDir(root, scope), devHistoryLegacyFile(root, scope));
  return devSortHistory(index);
}

async function agentHistoryGetDev(rawRepo: string, scope: string | null, id: string): Promise<unknown | null> {
  if (!devHistoryIdOk(id)) throw new Error('Invalid conversation id.');
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  try {
    const text = await fs.readFile(path.join(devHistoryDir(root, scope), 'conversations', id + '.json'), 'utf8');
    if (text.length > 6 * 1024 * 1024) throw new Error('Conversation is too large to read.');
    return JSON.parse(text);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function agentHistorySaveDev(
  rawRepo: string,
  scope: string | null,
  id: string,
  thread: unknown,
  rawMeta: Record<string, unknown> | null,
): Promise<DevAgentHistoryIndex> {
  if (!devHistoryIdOk(id)) throw new Error('Invalid conversation id.');
  const record = (thread && typeof thread === 'object' ? thread : null) as Record<string, unknown> | null;
  if (!record || !Array.isArray(record.items) || record.items.length === 0) throw new Error('Empty conversations are not stored in history.');
  const payload = JSON.stringify(thread, null, 2) + '\n';
  if (payload.length > 6 * 1024 * 1024) throw new Error('Agent thread is too large to store locally.');
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const dir = devHistoryDir(root, scope);
  const index = await devLoadHistoryIndex(dir, devHistoryLegacyFile(root, scope));
  const existing = index.conversations.find((item) => item.id === id);
  const derived = devHistoryDeriveMeta(id, record, existing?.createdAt);
  const meta: DevAgentConversationMeta = {
    id,
    title: devHistoryNormalizeText(rawMeta?.title ?? derived.title, 96, 'Untitled conversation'),
    createdAt: existing?.createdAt ?? (typeof rawMeta?.createdAt === 'number' && rawMeta.createdAt > 0 ? Math.round(rawMeta.createdAt) : derived.createdAt),
    updatedAt: Math.max(typeof rawMeta?.updatedAt === 'number' ? Math.round(rawMeta.updatedAt) : derived.updatedAt, existing?.createdAt ?? 0),
    model: devHistoryTrimOptional(rawMeta?.model ?? derived.model),
    sessionId: devHistoryTrimOptional(rawMeta?.sessionId ?? derived.sessionId),
    turns: typeof rawMeta?.turns === 'number' ? Math.max(0, Math.round(rawMeta.turns)) : derived.turns,
    preview: devHistoryNormalizeText(rawMeta?.preview ?? derived.preview, 180, ''),
  };
  meta.updatedAt = Math.max(meta.updatedAt, meta.createdAt);
  await devAtomicWrite(path.join(dir, 'conversations', id + '.json'), payload);
  const at = index.conversations.findIndex((item) => item.id === id);
  if (at >= 0) index.conversations[at] = meta;
  else index.conversations.push(meta);
  index.activeId = id;
  devSortHistory(index);
  const removed: string[] = [];
  while (index.conversations.length > DEV_AGENT_HISTORY_LIMIT) {
    let dropAt = index.conversations.length - 1;
    while (dropAt >= 0 && (index.conversations[dropAt].id === id || index.conversations[dropAt].id === index.activeId)) dropAt -= 1;
    if (dropAt < 0) break;
    removed.push(index.conversations[dropAt].id);
    index.conversations.splice(dropAt, 1);
  }
  await devAtomicWrite(path.join(dir, 'index.json'), JSON.stringify(index, null, 2) + '\n');
  for (const removedId of removed) await fs.rm(path.join(dir, 'conversations', removedId + '.json'), { force: true });
  return index;
}

async function agentHistorySetActiveDev(rawRepo: string, scope: string | null, id: string | null): Promise<DevAgentHistoryIndex> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const dir = devHistoryDir(root, scope);
  const index = await devLoadHistoryIndex(dir, devHistoryLegacyFile(root, scope));
  const target = typeof id === 'string' ? id.trim() : '';
  if (target) {
    if (!devHistoryIdOk(target)) throw new Error('Invalid conversation id.');
    if (!index.conversations.some((item) => item.id === target)) throw new Error('Conversation not found.');
    index.activeId = target;
    await devAtomicWrite(path.join(dir, 'index.json'), JSON.stringify(devSortHistory(index), null, 2) + '\n');
  } else {
    index.activeId = null;
    if (existsSync(path.join(dir, 'index.json')) || index.conversations.length > 0) {
      await devAtomicWrite(path.join(dir, 'index.json'), JSON.stringify(devSortHistory(index), null, 2) + '\n');
    }
  }
  return devSortHistory(index);
}

async function agentHistoryDeleteDev(rawRepo: string, scope: string | null, id: string): Promise<DevAgentHistoryIndex> {
  if (!devHistoryIdOk(id)) throw new Error('Invalid conversation id.');
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const dir = devHistoryDir(root, scope);
  const index = await devLoadHistoryIndex(dir, devHistoryLegacyFile(root, scope));
  index.conversations = index.conversations.filter((item) => item.id !== id);
  if (index.activeId === id) index.activeId = null;
  await fs.rm(path.join(dir, 'conversations', id + '.json'), { force: true });
  await devAtomicWrite(path.join(dir, 'index.json'), JSON.stringify(devSortHistory(index), null, 2) + '\n');
  return devSortHistory(index);
}

function acpAskHandle(one: DevAcpOneShot, raw: string): void {
  const line = raw.trim();
  if (!line) return;
  let message: Record<string, unknown>;
  try {
    message = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return;
  }
  const method = typeof message.method === 'string' ? message.method : null;
  const params = (message.params && typeof message.params === 'object' ? message.params : {}) as Record<string, unknown>;
  if (method) {
    const id = message.id;
    if (method === 'session/request_permission') {
      const decision = acpPermissionDecision(params);
      if (!decision.allowed) one.denied += 1;
      if (id !== undefined) acpWrite(one.child, { jsonrpc: '2.0', id, result: { outcome: decision.outcome } });
    } else if (method === 'session/update') {
      const sessionId = typeof params.sessionId === 'string' ? params.sessionId : '';
      if (one.activeSession !== sessionId) return;
      const update = (params.update && typeof params.update === 'object' ? params.update : {}) as Record<string, unknown>;
      const kind = typeof update.sessionUpdate === 'string' ? update.sessionUpdate : '';
      if (kind === 'agent_message_chunk') {
        const content = (update.content && typeof update.content === 'object' ? update.content : {}) as Record<string, unknown>;
        if (typeof content.text === 'string') one.text += content.text;
      } else if (kind === 'tool_call') {
        one.toolCalls += 1;
      }
    } else if (id !== undefined) {
      acpWrite(one.child, { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not supported by Lantern ACP client.' } });
    }
    return;
  }
  const id = typeof message.id === 'number' ? message.id : null;
  if (id === null) return;
  const pending = one.pending.get(id);
  if (pending) {
    one.pending.delete(id);
    pending.resolve(message);
  }
}

async function agentAskDev(rawRepo: string, rawPrompt: string, rawModel: string | null, rawProvider: unknown = 'opencode'): Promise<Record<string, unknown>> {
  const prompt = String(rawPrompt ?? '');
  if (!prompt.trim()) throw new Error('Ask a question first.');
  const provider = devProviderId(rawProvider);
  const label = devProviderLabel(provider);
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const bin = await resolveProviderBinDev(provider, true);
  const timeoutSeconds = Math.min(600, Math.max(1, Number(process.env.LANTERN_AGENT_TIMEOUT_SECS ?? 120)));
  const started = Date.now();
  const child = spawnProviderDev(provider, bin, root, ACP_READ_ONLY_PERMISSIONS);
  const one: DevAcpOneShot = {
    provider, child, pending: new Map(), nextId: 1, activeSession: null, text: '', toolCalls: 0, denied: 0,
    events: [], stderrTail: '', buffer: '',
  };
  let stdoutBuffer = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutBuffer += chunk.toString('utf8');
    let index = stdoutBuffer.indexOf('\n');
    while (index !== -1) {
      acpAskHandle(one, stdoutBuffer.slice(0, index));
      stdoutBuffer = stdoutBuffer.slice(index + 1);
      index = stdoutBuffer.indexOf('\n');
    }
  });
  child.stderr?.on('data', (chunk: Buffer) => { one.stderrTail = (one.stderrTail + chunk.toString('utf8')).slice(-4000); });
  const deadline = started + timeoutSeconds * 1000;
  const request = (method: string, params: Record<string, unknown>, timeoutMs: number): Promise<unknown> => new Promise((resolve, reject) => {
    const remaining = Math.min(timeoutMs, deadline - Date.now());
    if (remaining <= 0) {
      reject(new Error(label + ' timed out.'));
      return;
    }
    const id = one.nextId++;
    const timer = setTimeout(() => {
      one.pending.delete(id);
      reject(new Error(label + ' timed out.'));
    }, remaining);
    one.pending.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        try {
          resolve(acpParseResult(value));
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      },
      reject: (error) => { clearTimeout(timer); reject(error); },
    });
    acpWrite(child, { jsonrpc: '2.0', id, method, params });
  });
  try {
    await request('initialize', acpInitializeParams(), 15_000);
    const created = await request('session/new', { cwd: root, mcpServers: [] }, 30_000);
    const createdRecord = created as { sessionId?: unknown; configOptions?: unknown };
    if (typeof createdRecord.sessionId !== 'string') throw new Error(label + ' did not return a session id.');
    const sessionId = createdRecord.sessionId;
    one.activeSession = sessionId;
    let config = Array.isArray(createdRecord.configOptions) ? (createdRecord.configOptions as DevAgentConfigOption[]) : [];
    if (rawModel && acpConfigValue(config, 'model') !== rawModel) {
      try {
        const updated = await request('session/set_config_option', { sessionId, configId: 'model', value: rawModel }, 15_000);
        const next = acpConfigOptions(updated);
        if (next.length > 0) config = next;
      } catch {
        // fall back to current model
      }
    }
    const targetMode = devProviderModeId(provider, 'plan');
    const needsPlan = provider === 'opencode'
      ? acpModeSupportsPlan(config) && acpConfigValue(config, 'mode') !== 'plan'
      : canSetProviderMode(provider, config, 'plan') && acpConfigValue(config, 'mode') !== targetMode;
    if (needsPlan) {
      await request('session/set_mode', { sessionId, modeId: targetMode }, 15_000);
    }
    const promptId = one.nextId++;
    const promptPromise = new Promise<unknown>((resolve, reject) => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        reject(new Error(label + ' timed out.'));
        return;
      }
      const timer = setTimeout(() => {
        one.pending.delete(promptId);
        reject(new Error(label + ' timed out.'));
      }, remaining);
      one.pending.set(promptId, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
    });
    acpWrite(child, { jsonrpc: '2.0', id: promptId, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: prompt }] } });
    const response = await promptPromise;
    acpParseResult(response);
    const text = one.text.trim();
    if (!text) throw new Error(label + ' returned no answer.');
    return {
      text,
      provider,
      model: acpConfigValue(config, 'model'),
      durationMs: Date.now() - started,
      toolCalls: one.toolCalls,
      deniedPermissions: one.denied,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const tail = one.stderrTail.trim();
    throw new Error(tail && message.includes('closed the connection') ? `${message} · ${tail.slice(0, 500)}` : message);
  } finally {
    child.kill('SIGTERM');
  }
}

/* ---------- streaming system reading runs (dev preview; mirrors src-tauri/src/acp.rs) ---------- */

interface DevReadingResult {
  text: string;
  provider: string;
  model: string | null;
  durationMs: number;
  toolCalls: number;
  deniedPermissions: number;
}

interface DevReadingRun {
  runId: string;
  provider: DevProviderId;
  repoPath: string;
  status: 'running' | 'done' | 'failed' | 'cancelled';
  events: Array<Record<string, unknown>>;
  text: string;
  error: string | null;
  result: DevReadingResult | null;
  model: string | null;
  startedAt: number;
  durationMs: number;
  toolCalls: number;
  denied: number;
  usage: Record<string, number> | null;
  seenTools: Set<string>;
  sessionId: string | null;
  promptId: number | null;
  child: ReturnType<typeof spawn>;
  pending: Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>;
  nextId: number;
  promptResolve: ((value: unknown) => void) | null;
  promptReject: ((error: Error) => void) | null;
  promptTimer: NodeJS.Timeout | null;
  promptStartedAt: number;
  lastActivityAt: number;
  cancelRequested: boolean;
  alive: boolean;
  stderrTail: string;
}

const devReadingRuns = new Map<string, DevReadingRun>();
let devReadingCounter = 0;

function devReadingInactivityMs(): number {
  const raw = process.env.LANTERN_READING_TIMEOUT_SECS ?? process.env.LANTERN_AGENT_TIMEOUT_SECS;
  const seconds = Math.min(600, Math.max(1, Number(raw ?? 120)));
  return seconds * 1000;
}

function devReadingMaxMs(): number {
  const seconds = Math.min(3600, Math.max(1, Number(process.env.LANTERN_READING_MAX_SECS ?? 600)));
  return seconds * 1000;
}

function devReadingStopWatchdog(run: DevReadingRun): void {
  if (run.promptTimer) {
    clearInterval(run.promptTimer);
    run.promptTimer = null;
  }
}

function readingEventFromUpdate(update: Record<string, unknown>): Record<string, unknown> | null {
  const kind = typeof update.sessionUpdate === 'string' ? update.sessionUpdate : '';
  if (kind === 'agent_thought_chunk' || kind === 'agent_message_chunk') {
    const content = (update.content && typeof update.content === 'object' ? update.content : {}) as Record<string, unknown>;
    if (typeof content.text !== 'string' || !content.text) return null;
    return { kind: kind === 'agent_thought_chunk' ? 'thought' : 'message', text: content.text };
  }
  if (kind === 'tool_call' || kind === 'tool_call_update') {
    const toolCallId = typeof update.toolCallId === 'string' ? update.toolCallId : '';
    if (!toolCallId) return null;
    const event: Record<string, unknown> = {
      kind: 'tool',
      toolCallId,
      status: typeof update.status === 'string' ? update.status : kind === 'tool_call' ? 'pending' : 'in_progress',
    };
    if (typeof update.title === 'string') event.title = update.title;
    if (typeof update.kind === 'string') event.toolKind = update.kind;
    if (Array.isArray(update.locations)) {
      const first = update.locations[0] as { path?: unknown } | undefined;
      if (first && typeof first.path === 'string') event.path = first.path;
    }
    return event;
  }
  return null;
}

function normalizeDevUsage(message: Record<string, unknown>): Record<string, number> | null {
  const result = (message.result && typeof message.result === 'object' ? message.result : {}) as Record<string, unknown>;
  const usage = result.usage;
  if (!usage || typeof usage !== 'object') return null;
  const u = usage as Record<string, unknown>;
  const pick = (...keys: string[]): number | undefined => {
    for (const key of keys) {
      const value = u[key];
      if (typeof value === 'number' && Number.isFinite(value)) return value;
    }
    return undefined;
  };
  const out: Record<string, number> = {};
  const input = pick('inputTokens', 'input_tokens');
  if (input !== undefined) out.inputTokens = input;
  const output = pick('outputTokens', 'output_tokens');
  if (output !== undefined) out.outputTokens = output;
  const cached = pick('cachedTokens', 'cached_tokens', 'cachedReadTokens', 'cached_read_tokens', 'cacheRead');
  if (cached !== undefined) out.cachedTokens = cached;
  return Object.keys(out).length ? out : null;
}

function readingHandleRunMessage(run: DevReadingRun, raw: string): void {
  const line = raw.trim();
  if (!line) return;
  let message: Record<string, unknown>;
  try {
    message = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return;
  }
  const method = typeof message.method === 'string' ? message.method : null;
  const params = (message.params && typeof message.params === 'object' ? message.params : {}) as Record<string, unknown>;
  if (method) {
    const id = message.id;
    if (method === 'session/request_permission') {
      run.lastActivityAt = Date.now();
      const decision = acpPermissionDecision(params);
      if (!decision.allowed) run.denied += 1;
      const tool = (params.toolCall && typeof params.toolCall === 'object' ? params.toolCall : {}) as Record<string, unknown>;
      if (run.status === 'running') {
        const event: Record<string, unknown> = {
          kind: 'permission',
          title: typeof tool.title === 'string' ? tool.title : 'Tool permission',
          toolKind: typeof tool.kind === 'string' ? tool.kind : 'other',
          allowed: decision.allowed,
          reason: decision.reason,
        };
        if (typeof tool.toolCallId === 'string') event.toolCallId = tool.toolCallId;
        run.events.push(event);
      }
      if (id !== undefined) acpWrite(run.child, { jsonrpc: '2.0', id, result: { outcome: decision.outcome } });
    } else if (method === 'session/update') {
      const sessionId = typeof params.sessionId === 'string' ? params.sessionId : '';
      if (!run.sessionId || run.sessionId !== sessionId || run.status !== 'running') return;
      run.lastActivityAt = Date.now();
      const update = (params.update && typeof params.update === 'object' ? params.update : {}) as Record<string, unknown>;
      const event = readingEventFromUpdate(update);
      if (!event) return;
      if (event.kind === 'message' && typeof event.text === 'string') run.text += event.text;
      if (event.kind === 'tool' && typeof event.toolCallId === 'string' && !run.seenTools.has(event.toolCallId)) {
        run.seenTools.add(event.toolCallId);
        run.toolCalls += 1;
      }
      run.events.push(event);
    } else if (id !== undefined) {
      acpWrite(run.child, { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not supported by Lantern ACP client.' } });
    }
    return;
  }
  const id = typeof message.id === 'number' ? message.id : null;
  if (id === null) return;
  const pending = run.pending.get(id);
  if (pending) {
    run.pending.delete(id);
    clearTimeout(pending.timer);
    pending.resolve(message);
    return;
  }
  if (run.promptId === id && run.promptResolve) {
    const resolve = run.promptResolve;
    run.promptResolve = null;
    run.promptReject = null;
    devReadingStopWatchdog(run);
    const usage = normalizeDevUsage(message);
    if (usage) run.usage = usage;
    resolve(message);
  }
}

function readingFinishRun(run: DevReadingRun, outcome: { text?: string; model?: string | null; fail?: string }): void {
  if (run.status !== 'running') return;
  devReadingStopWatchdog(run);
  run.durationMs = Date.now() - run.startedAt;
  if (outcome.fail !== undefined) {
    run.status = 'failed';
    run.error = outcome.fail;
  } else {
    run.model = outcome.model ?? run.model;
    run.result = {
      text: outcome.text ?? '',
      provider: run.provider,
      model: run.model,
      durationMs: run.durationMs,
      toolCalls: run.toolCalls,
      deniedPermissions: run.denied,
      ...(run.usage ? { usage: run.usage } : {}),
    };
    run.status = 'done';
  }
  try {
    run.child.kill('SIGTERM');
  } catch {
    // The process may already be gone.
  }
}

async function readingModelsDev(rawRepo: string, rawProvider: unknown = 'opencode'): Promise<Record<string, unknown>> {
  const provider = devProviderId(rawProvider);
  const label = devProviderLabel(provider);
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const bin = await resolveProviderBinDev(provider, true);
  const child = spawnProviderDev(provider, bin, root, ACP_READ_ONLY_PERMISSIONS);
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  let nextId = 1;
  let stderrTail = '';
  let buffer = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    let index = buffer.indexOf('\n');
    while (index !== -1) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      index = buffer.indexOf('\n');
      if (!line) continue;
      let message: Record<string, unknown>;
      try {
        message = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
      const method = typeof message.method === 'string' ? message.method : null;
      const params = (message.params && typeof message.params === 'object' ? message.params : {}) as Record<string, unknown>;
      if (method) {
        const id = message.id;
        if (method === 'session/request_permission') {
          const decision = acpPermissionDecision(params);
          if (id !== undefined) acpWrite(child, { jsonrpc: '2.0', id, result: { outcome: decision.outcome } });
        } else if (id !== undefined) {
          acpWrite(child, { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not supported by Lantern ACP client.' } });
        }
        continue;
      }
      const rid = typeof message.id === 'number' ? message.id : null;
      if (rid !== null) {
        const entry = pending.get(rid);
        if (entry) {
          pending.delete(rid);
          entry.resolve(message);
        }
      }
    }
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4000);
  });
  child.on('close', () => {
    for (const entry of pending.values()) entry.reject(new Error(label + ' closed the connection.'));
    pending.clear();
  });
  const request = (method: string, params: Record<string, unknown>, timeoutMs: number): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(label + ' timed out waiting for ' + method + '.'));
      }, timeoutMs);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          try {
            resolve(acpParseResult(value));
          } catch (error) {
            reject(error instanceof Error ? error : new Error(String(error)));
          }
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      acpWrite(child, { jsonrpc: '2.0', id, method, params });
    });
  try {
    await request('initialize', acpInitializeParams(), 15_000);
    const created = (await request('session/new', { cwd: root, mcpServers: [] }, 30_000)) as { configOptions?: unknown };
    const rawOptions = Array.isArray(created.configOptions) ? (created.configOptions as DevAgentConfigOption[]) : [];
    const configOptions = normalizeDevConfigOptions(rawOptions, 'plan');
    return { provider, model: acpConfigValue(rawOptions, 'model'), configOptions };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(stderrTail.trim() && message.includes('closed the connection') ? message + ' · ' + stderrTail.trim().slice(0, 500) : message);
  } finally {
    try {
      child.kill('SIGTERM');
    } catch {
      // The process may already be gone.
    }
  }
}

async function readingRunStartDev(rawRepo: string, rawPrompt: string, rawModel: string | null, rawProvider: unknown = 'opencode'): Promise<Record<string, unknown>> {
  const prompt = String(rawPrompt ?? '');
  if (!prompt.trim()) throw new Error('A reading prompt is required.');
  const provider = devProviderId(rawProvider);
  const label = devProviderLabel(provider);
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const bin = await resolveProviderBinDev(provider, true);
  for (const existing of devReadingRuns.values()) {
    if (existing.repoPath === root && existing.status === 'running') readingRunCancelDev(existing.runId);
  }
  const runId = 'reading-' + process.pid + '-' + ++devReadingCounter;
  const child = spawnProviderDev(provider, bin, root, ACP_READ_ONLY_PERMISSIONS);
  const requestedModel = rawModel && rawModel.trim() ? rawModel : null;
  const run: DevReadingRun = {
    runId,
    provider,
    repoPath: root,
    status: 'running',
    events: [],
    text: '',
    error: null,
    result: null,
    model: requestedModel,
    startedAt: Date.now(),
    durationMs: 0,
    toolCalls: 0,
    denied: 0,
    usage: null,
    seenTools: new Set(),
    sessionId: null,
    promptId: null,
    child,
    pending: new Map(),
    nextId: 1,
    promptResolve: null,
    promptReject: null,
    promptTimer: null,
    promptStartedAt: 0,
    lastActivityAt: 0,
    cancelRequested: false,
    alive: true,
    stderrTail: '',
  };
  devReadingRuns.set(runId, run);
  if (devReadingRuns.size > 6) {
    for (const [id, item] of devReadingRuns) {
      if (devReadingRuns.size <= 6) break;
      if (item.status !== 'running' && id !== runId) devReadingRuns.delete(id);
    }
  }
  let stdoutBuffer = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutBuffer += chunk.toString('utf8');
    let index = stdoutBuffer.indexOf('\n');
    while (index !== -1) {
      readingHandleRunMessage(run, stdoutBuffer.slice(0, index));
      stdoutBuffer = stdoutBuffer.slice(index + 1);
      index = stdoutBuffer.indexOf('\n');
    }
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    run.stderrTail = (run.stderrTail + chunk.toString('utf8')).slice(-4000);
  });
  child.on('error', (error) => {
    run.alive = false;
    readingFinishRun(run, { fail: 'Could not start ' + devProviderLabel(run.provider) + ': ' + error.message });
  });
  child.on('close', () => {
    run.alive = false;
    const tail = run.stderrTail.trim() ? ' · ' + run.stderrTail.trim().slice(0, 500) : '';
    for (const entry of run.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(label + ' closed the connection.' + tail));
    }
    run.pending.clear();
    if (run.promptReject) {
      const reject = run.promptReject;
      run.promptReject = null;
      run.promptResolve = null;
      devReadingStopWatchdog(run);
      reject(new Error(label + ' closed the connection.' + tail));
    }
  });
  const request = (method: string, params: Record<string, unknown>, timeoutMs: number): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const id = run.nextId++;
      const timer = setTimeout(() => {
        run.pending.delete(id);
        reject(new Error(label + ' timed out waiting for ' + method + '.'));
      }, timeoutMs);
      run.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          try {
            resolve(acpParseResult(value));
          } catch (error) {
            reject(error instanceof Error ? error : new Error(String(error)));
          }
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
        timer,
      });
      acpWrite(child, { jsonrpc: '2.0', id, method, params });
    });
  void (async () => {
    try {
      await request('initialize', acpInitializeParams(), 15_000);
      if (run.cancelRequested) return;
      const created = (await request('session/new', { cwd: root, mcpServers: [] }, 30_000)) as { sessionId?: unknown; configOptions?: unknown };
      if (typeof created.sessionId !== 'string') throw new Error(label + ' did not return a session id.');
      const sessionId = created.sessionId;
      run.sessionId = sessionId;
      let config = Array.isArray(created.configOptions) ? (created.configOptions as DevAgentConfigOption[]) : [];
      const wanted = run.model;
      if (wanted && wanted.trim() && acpConfigValue(config, 'model') !== wanted) {
        try {
          const updated = await request('session/set_config_option', { sessionId, configId: 'model', value: wanted }, 15_000);
          const next = acpConfigOptions(updated);
          if (next.length > 0) config = next;
        } catch (error) {
          throw new Error('Could not select ' + wanted + ': ' + (error instanceof Error ? error.message : String(error)));
        }
      }
      const targetMode = devProviderModeId(provider, 'plan');
      const needsPlan = provider === 'opencode'
        ? acpModeSupportsPlan(config) && acpConfigValue(config, 'mode') !== 'plan'
        : canSetProviderMode(provider, config, 'plan') && acpConfigValue(config, 'mode') !== targetMode;
      if (needsPlan) {
        await request('session/set_mode', { sessionId, modeId: targetMode }, 15_000);
      }
      if (run.cancelRequested) return;
      const promptId = run.nextId++;
      run.promptId = promptId;
      const promptResponse = await new Promise<unknown>((resolve, reject) => {
        run.promptResolve = resolve;
        run.promptReject = reject;
        run.promptStartedAt = Date.now();
        run.lastActivityAt = run.promptStartedAt;
        run.promptTimer = setInterval(() => {
          const now = Date.now();
          const maxMs = devReadingMaxMs();
          const idleMs = devReadingInactivityMs();
          let message: string | null = null;
          if (now - run.promptStartedAt >= maxMs) {
            message = label + ' timed out after ' + Math.round(maxMs / 1000) + ' s.';
          } else if (now - run.lastActivityAt >= idleMs) {
            message = label + ' timed out after ' + Math.round(idleMs / 1000) + ' s with no activity.';
          }
          if (!message) return;
          const rejectPrompt = run.promptReject;
          run.promptReject = null;
          run.promptResolve = null;
          devReadingStopWatchdog(run);
          if (rejectPrompt) rejectPrompt(new Error(message));
        }, 100);
        acpWrite(child, { jsonrpc: '2.0', id: promptId, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: prompt }] } });
      });
      if (run.cancelRequested) return;
      acpParseResult(promptResponse);
      const text = run.text.trim();
      if (!text) throw new Error(label + ' returned no answer.');
      readingFinishRun(run, { text, model: acpConfigValue(config, 'model') ?? wanted ?? null });
    } catch (error) {
      if (run.cancelRequested || run.status !== 'running') return;
      const message = error instanceof Error ? error.message : String(error);
      readingFinishRun(run, { fail: message });
    }
  })();
  return { runId, model: requestedModel };
}

function readingRunCancelDev(runId: string): null {
  const run = devReadingRuns.get(runId);
  if (run && run.status === 'running') {
    run.cancelRequested = true;
    run.status = 'cancelled';
    run.durationMs = Date.now() - run.startedAt;
    run.error = null;
    run.result = null;
    if (run.sessionId) acpWrite(run.child, { jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: run.sessionId } });
    try {
      run.child.kill('SIGTERM');
    } catch {
      // The process may already be gone.
    }
    if (run.promptReject) {
      const reject = run.promptReject;
      run.promptReject = null;
      run.promptResolve = null;
      devReadingStopWatchdog(run);
      reject(new Error('cancelled'));
    }
  }
  return null;
}

function readingRunPollDev(runId: string, since: number): Record<string, unknown> {
  const run = devReadingRuns.get(runId);
  if (!run) throw new Error('Reading run not found.');
  const start = Math.max(0, Math.min(since, run.events.length));
  return {
    runId: run.runId,
    status: run.status,
    events: run.events.slice(start),
    nextCursor: run.events.length,
    error: run.status === 'failed' ? run.error : null,
    result: run.status === 'done' ? run.result : null,
    model: run.model,
    durationMs: run.status === 'running' ? Date.now() - run.startedAt : run.durationMs,
  };
}
/* ---------- scoped guide (dev preview only; mirrors src-tauri/src/guide.rs) ---------- */

const GUIDE_SCHEMA = JSON.stringify({
  type: 'object',
  properties: {
    claims: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          anchors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                path: { type: 'string' },
                startLine: { type: 'integer' },
                endLine: { type: 'integer' },
              },
              required: ['path', 'startLine', 'endLine'],
              additionalProperties: false,
            },
          },
        },
        required: ['text', 'anchors'],
        additionalProperties: false,
      },
    },
  },
  required: ['claims'],
  additionalProperties: false,
});

function resolveGuideBinDev(): string | null {
  const explicit = process.env.LANTERN_GUIDE_BIN;
  if (explicit) return existsSync(explicit) && statSync(explicit).isFile() ? explicit : null;
  for (const dir of toolSearchDirs()) {
    const candidate = path.join(dir, 'codex');
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

async function guideAskDev(rawRepo: string, rawPrompt: string): Promise<string> {
  const prompt = String(rawPrompt ?? '');
  if (!prompt.trim()) throw new Error('Ask a question first.');
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const binary = resolveGuideBinDev();
  if (!binary) throw new Error('Local guide unavailable: Codex CLI not found on PATH. Install codex or set LANTERN_GUIDE_BIN.');
  const timeoutSeconds = Math.min(600, Math.max(1, Number(process.env.LANTERN_GUIDE_TIMEOUT_SECS ?? 120)));
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lantern-guide-'));
  const schemaPath = path.join(workDir, 'schema.json');
  const outputPath = path.join(workDir, 'answer.json');
  await fs.writeFile(schemaPath, GUIDE_SCHEMA, 'utf8');
  try {
    return await new Promise<string>((resolve, reject) => {
      const child = spawn(binary, [
        'exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral', '--color', 'never',
        '-C', root, '--output-schema', schemaPath, '-o', outputPath, '-',
      ], {
        cwd: root,
        env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', PATH: [path.dirname(binary), ...toolSearchDirs()].join(path.delimiter) },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill('SIGKILL');
        reject(new Error(`Local guide timed out after ${timeoutSeconds}s without returning an answer.`));
      }, timeoutSeconds * 1000);
      child.stdout?.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8'); });
      child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8'); });
      child.on('error', (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Could not start local guide: ${error.message}`));
      });
      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (code !== 0) {
          const detail = (stderr.trim() || stdout.trim()).split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join(' · ').slice(0, 700);
          reject(new Error(detail ? `Local guide failed: ${detail}` : 'Local guide failed without an error message.'));
          return;
        }
        fs.readFile(outputPath, 'utf8')
          .then((text) => {
            const answer = text.trim() || stdout.trim();
            if (!answer) reject(new Error('Local guide returned no answer.'));
            else resolve(answer);
          })
          .catch(() => {
            const fallback = stdout.trim();
            if (!fallback) reject(new Error('Local guide returned no answer.'));
            else resolve(fallback);
          });
      });
      child.stdin?.end(prompt, 'utf8');
    });
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/* ---------- VCS: change set, history and commit detail (dev bridge mirror) ---------- */

const VCS_MAX_CHANGE_FILES = 200;
const VCS_MAX_HISTORY_COMMITS = 40;
const VCS_MAX_DIFF_CHARS = 180000;
const VCS_MAX_COMMIT_PATCH_CHARS = 180000;

function truncateChars(input: string, max: number): string {
  if (input.length <= max) return input;
  return input.slice(0, max) + '…';
}

function runGitRaw(root: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile('git', ['-C', root, ...args], { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' }, (error, stdout, stderr) => {
      resolve({
        code: error ? 1 : 0,
        stdout: String(stdout ?? ''),
        stderr: String(stderr ?? '') || (error ? error.message : ''),
      });
    });
  });
}

function countPatchLines(diff: string): [number, number] {
  let added = 0;
  let removed = 0;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) added += 1;
    else if (line.startsWith('-')) removed += 1;
  }
  return [added, removed];
}

function normalizeChangeStatus(raw: string): string {
  const x = raw[0] ?? ' ';
  const y = raw[1] ?? ' ';
  if (x === '?' && y === '?') return 'untracked';
  if (x === 'A' || y === 'A') return 'added';
  if (x === 'D' || y === 'D') return 'deleted';
  if (x === 'R' || y === 'R') return 'renamed';
  if (x === 'C' || y === 'C') return 'copied';
  return 'modified';
}

async function readChangeSetDev(rawRepo: string) {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const inside = await runGitRaw(root, ['rev-parse', '--is-inside-work-tree']);
  if (inside.code !== 0 || inside.stdout.trim() !== 'true') {
    throw new Error('Not a git working tree. Change entry needs local git history.');
  }
  let branch: string | null = null;
  const branchRes = await runGitRaw(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (branchRes.code === 0) {
    const name = branchRes.stdout.trim();
    if (name && name !== 'HEAD') branch = name;
  }
  const status = await runGitRaw(root, ['status', '--porcelain=v1', '-uall']);
  if (status.code !== 0) throw new Error(status.stderr.trim() || 'git status failed');
  const files: Array<{ path: string; status: string; added: number; removed: number; diff: string }> = [];
  for (const line of status.stdout.split('\n')) {
    if (files.length >= VCS_MAX_CHANGE_FILES || line.length < 4) continue;
    const normalized = normalizeChangeStatus(line.slice(0, 2));
    let rawPath = line.slice(3).trim();
    if (rawPath.includes(' -> ')) rawPath = rawPath.split(' -> ').pop()!.trim();
    const filePath = rawPath.replace(/^"|"$/g, '');
    if (!filePath || filePath.includes('..')) continue;
    let diff = '';
    if (normalized === 'untracked') {
      const res = await runGitRaw(root, ['diff', '--no-index', '--no-color', '--', '/dev/null', path.join(root, filePath)]);
      diff = res.stdout;
    } else {
      const res = await runGitRaw(root, ['diff', '--no-color', 'HEAD', '--', filePath]);
      diff = res.stdout;
      if (!diff.trim()) {
        const cached = await runGitRaw(root, ['diff', '--no-color', '--cached', '--', filePath]);
        diff = cached.stdout;
      }
    }
    const [added, removed] = countPatchLines(diff);
    files.push({ path: filePath, status: normalized, added, removed, diff: truncateChars(diff, VCS_MAX_DIFF_CHARS) });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return {
    repoPath: root,
    branch,
    files,
    stats: {
      files: files.length,
      added: files.reduce((sum, file) => sum + file.added, 0),
      removed: files.reduce((sum, file) => sum + file.removed, 0),
    },
    fetchedAt: Date.now(),
  };
}

function stripMd(input: string): string {
  return input
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .replace(/`/g, '')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim();
}

function firstDate(text: string): string | null {
  const match = /(?:19|20)\d{2}-\d{2}-\d{2}/.exec(text);
  return match ? match[0] : null;
}

async function readHistoryDev(rawRepo: string) {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const decisions: Array<Record<string, unknown>> = [];
  const adrDir = path.join(root, 'docs', 'adr');
  let names: string[] = [];
  try {
    names = (await fs.readdir(adrDir)).filter((name) => name.endsWith('.md')).sort();
  } catch {
    names = [];
  }
  for (const name of names) {
    try {
      const text = await fs.readFile(path.join(adrDir, name), 'utf8');
      const titleMatch = /^#\s+(.+)$/m.exec(text);
      const title = titleMatch ? titleMatch[1].trim() : name;
      const statusLine = text.split('\n').find((line) => line.toLowerCase().includes('status:'));
      const status = statusLine ? stripMd(statusLine.includes(':') ? statusLine.slice(statusLine.indexOf(':') + 1) : statusLine) : 'recorded';
      const date = firstDate(text.split('\n').slice(0, 20).join('\n'));
      const lines = text.split('\n');
      let inDecision = false;
      const decisionLines: string[] = [];
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('## ')) {
          if (inDecision) break;
          inDecision = trimmed.toLowerCase() === '## decision' || trimmed.toLowerCase() === '## decision record';
          continue;
        }
        if (inDecision) decisionLines.push(line);
      }
      const quoteSource = decisionLines.length
        ? decisionLines.join('\n')
        : lines.filter((line) => !line.trimStart().startsWith('#') && !line.includes('Status:') && !line.includes('Date:')).slice(0, 14).join('\n');
      const stem = name.replace(/\.md$/, '');
      decisions.push({
        id: 'adr:' + stem,
        title,
        date,
        status: truncateChars(status, 140),
        source: 'adr',
        sourceRef: 'docs/adr/' + name,
        quote: truncateChars(stripMd(quoteSource), 760),
        body: truncateChars(text, 4200),
      });
    } catch {
      // Skip unreadable ADR docs.
    }
  }
  const commits: Array<Record<string, unknown>> = [];
  const log = await runGitRaw(root, [
    'log',
    '--branches',
    '--tags',
    'HEAD',
    '--topo-order',
    '--diff-merges=first-parent',
    '-n' + String(VCS_MAX_HISTORY_COMMITS),
    '--name-only',
    '--pretty=format:%x1e%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1f%b%x1f%P%x1f%D%x1f',
  ]);
  if (log.code === 0) {
    for (const record of log.stdout.split('\x1e')) {
      const cleaned = record.replace(/^[\r\n]+/, '');
      if (!cleaned.trim()) continue;
      const parts = cleaned.split('\x1f');
      if (parts.length < 9) continue;
      const files = [...new Set(parts[8].split('\n').map((line) => line.trim()).filter(Boolean))].sort();
      const parents = parts[6].split(/\s+/).map((value) => value.trim()).filter(Boolean);
      const refs = parts[7].split(',').map((value) => value.trim()).filter(Boolean);
      commits.push({
        hash: parts[0].trim(),
        shortHash: parts[1].trim(),
        author: parts[2].trim(),
        date: parts[3].trim(),
        subject: parts[4].trim(),
        body: parts[5].trim(),
        parents,
        refs,
        files,
      });
    }
  }
  return { decisions, commits, generatedAt: Date.now() };
}

function validCommitPath(filePath: string): boolean {
  return Boolean(filePath) && !filePath.startsWith('/') && !filePath.includes('\0') && !filePath.includes('\n')
    && filePath.split('/').every((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
}

function parseNameStatusZ(raw: string): Array<{ path: string; oldPath: string | null; status: string }> {
  const tokens = raw.split('\0').filter(Boolean);
  const entries: Array<{ path: string; oldPath: string | null; status: string }> = [];
  let index = 0;
  while (index < tokens.length) {
    const code = tokens[index][0] ?? 'M';
    const status = code === 'A' ? 'A' : code === 'D' ? 'D' : code === 'R' ? 'R' : 'M';
    if (code === 'R' || code === 'C') {
      if (index + 2 >= tokens.length) break;
      entries.push({ path: tokens[index + 2], oldPath: tokens[index + 1], status: code === 'C' ? 'A' : status });
      index += 3;
    } else {
      if (index + 1 >= tokens.length) break;
      entries.push({ path: tokens[index + 1], oldPath: null, status });
      index += 2;
    }
  }
  return entries;
}

function parseNumstatZ(raw: string): Map<string, { added: number; removed: number; binary: boolean }> {
  const tokens = raw.split('\0');
  const stats = new Map<string, { added: number; removed: number; binary: boolean }>();
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (!token) { index += 1; continue; }
    const fields = token.split('\t');
    if (fields.length < 3) { index += 1; continue; }
    const binary = fields[0] === '-' || fields[1] === '-';
    const added = Number.parseInt(fields[0], 10) || 0;
    const removed = Number.parseInt(fields[1], 10) || 0;
    const filePath = fields.slice(2).join('\t');
    if (!filePath && index + 2 < tokens.length) {
      stats.set(tokens[index + 2], { added, removed, binary });
      index += 3;
    } else if (filePath) {
      stats.set(filePath, { added, removed, binary });
      index += 1;
    } else {
      index += 1;
    }
  }
  return stats;
}

async function readCommitDetailDev(rawRepo: string, rawHash: string) {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const hash = String(rawHash ?? '').trim();
  if (!/^[0-9a-fA-F]{7,40}$/.test(hash)) throw new Error('Invalid commit hash.');
  const metaRes = await runGitRaw(root, ['show', '-s', '--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1f%b', hash]);
  if (metaRes.code !== 0) throw new Error(metaRes.stderr.trim() || 'Commit metadata could not be read.');
  const parts = metaRes.stdout.split('\x1f');
  if (parts.length < 6) throw new Error('Commit metadata could not be read.');
  const numstat = await runGitRaw(root, ['show', '--numstat', '--format=', '-M', '-m', '--first-parent', '-z', hash]);
  const stats = parseNumstatZ(numstat.stdout);
  const nameStatus = await runGitRaw(root, ['show', '--name-status', '--format=', '-M', '-m', '--first-parent', '-z', hash]);
  const files: Array<{ path: string; oldPath: string | null; status: string; added: number; removed: number; binary: boolean }> = [];
  const seen = new Set<string>();
  for (const entry of parseNameStatusZ(nameStatus.stdout)) {
    const stat = stats.get(entry.path);
    seen.add(entry.path);
    files.push({
      path: entry.path,
      oldPath: entry.oldPath,
      status: entry.status,
      added: stat?.added ?? 0,
      removed: stat?.removed ?? 0,
      binary: stat?.binary ?? false,
    });
  }
  for (const [filePath, stat] of stats) {
    if (seen.has(filePath)) continue;
    files.push({ path: filePath, oldPath: null, status: 'M', added: stat.added, removed: stat.removed, binary: stat.binary });
  }
  return {
    hash: parts[0].trim(),
    shortHash: parts[1].trim(),
    author: parts[2].trim(),
    date: parts[3].trim(),
    subject: parts[4].trim(),
    body: parts[5].trim(),
    files,
  };
}

async function readCommitFileDiffDev(rawRepo: string, rawHash: string, rawPath: string, rawOldPath: string | null) {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const hash = String(rawHash ?? '').trim();
  if (!/^[0-9a-fA-F]{7,40}$/.test(hash)) throw new Error('Invalid commit hash.');
  const filePath = String(rawPath ?? '');
  if (!validCommitPath(filePath)) throw new Error('Invalid file path.');
  const oldPath = rawOldPath ? String(rawOldPath) : null;
  if (oldPath && !validCommitPath(oldPath)) throw new Error('Invalid file path.');
  const args = ['show', '--format=', '--no-color', '--unified=3', '-M', '-m', '--first-parent', hash, '--', filePath];
  if (oldPath) args.push(oldPath);
  const res = await runGitRaw(root, args);
  if (res.code !== 0) throw new Error(res.stderr.trim() || 'git show failed');
  const binary = res.stdout.includes('Binary files ') || res.stdout.includes('GIT binary patch');
  const truncated = res.stdout.length > VCS_MAX_COMMIT_PATCH_CHARS;
  return { path: filePath, diff: truncateChars(res.stdout, VCS_MAX_COMMIT_PATCH_CHARS), binary, truncated };
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

/* ---------- Overview V3: Trail digest and local reading store (mirrors src-tauri/src/reading.rs) ---------- */

const READING_MAX_DIGEST_CHARS = 28_000;
const READING_MAX_CACHE_FILES = 24;
const READING_MAX_PART_FILES = 5;
const READING_MAX_PART_SYMBOLS = 5;
const READING_MAX_CACHE_EXCERPT_LINES = 14;
const READING_MAX_SUMMARY_CHARS = 900;
const READING_MAX_DOCS = 4;
const READING_MAX_DOC_CHARS = 700;
const READING_MAX_LEARNINGS = 6;
const READING_MAX_LEARNING_CHARS = 220;
const READING_MAX_HOTSPOTS = 12;
const READING_MAX_ENTRY_POINTS = 12;
const READING_MAX_FILE_INDEX = 300;
const READING_MAX_BYTES = 512 * 1024;
const READING_MAX_MAP_DIRS = 24;

function readingTruncate(input: string, max: number): string {
  if (input.length <= max) return input;
  return input.slice(0, Math.max(0, max - 1)) + '…';
}

function readingClip(input: string, max: number): string {
  return input.length <= max ? input : input.slice(0, max);
}

function readingIsSupportPath(filePath: string): boolean {
  const clean = filePath.replace(/^\.\//, '');
  if (clean.startsWith('tests/') || clean.startsWith('test/') || clean.startsWith('scripts/')) return true;
  const name = clean.split('/').pop() ?? clean;
  if ((name.startsWith('test_') && name.endsWith('.py')) || name.endsWith('_test.py')) return true;
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(name);
}

function readingPartIdForPath(filePath: string): string {
  const segments = filePath.replace(/^\.\//, '').split('/').filter(Boolean);
  if (segments.length === 0) return '(root)';
  const first = segments[0];
  if ((first === 'apps' || first === 'packages') && segments.length > 1) {
    const second = segments[1];
    if (!second.includes('.') && !readingIsSupportPath(`${first}/${second}/x`)) return `${first}/${second}`;
    return first;
  }
  if (segments.length === 1) return '(root)';
  return first;
}

function readingPartKind(partId: string): string {
  if (partId === 'tests' || partId === 'scripts' || partId === 'test') return 'support';
  if (partId.startsWith('apps/')) return 'app';
  if (partId.startsWith('packages/') || partId === 'apps' || partId === 'packages') return 'package';
  return 'other';
}

function readingPartLayer(kind: string): number {
  if (kind === 'app') return 0;
  if (kind === 'package') return 1;
  if (kind === 'other') return 2;
  if (kind === 'support') return 3;
  return 4;
}

function readingEntryReason(filePath: string): { reason: string; priority: number } | null {
  const name = filePath.split('/').pop() ?? filePath;
  if (name === 'main.py') return { reason: 'Python entry module', priority: 1 };
  if (name === 'main.tsx' || name === 'main.ts') return { reason: 'UI bootstrap module', priority: 2 };
  if (name === 'App.tsx') return { reason: 'UI root component', priority: 3 };
  if (name === 'routes.py') return { reason: 'HTTP route module', priority: 4 };
  if (name === '__main__.py') return { reason: 'CLI entry module', priority: 5 };
  return null;
}

async function readingCacheCards(cacheRoot: string): Promise<Map<string, string>> {
  const cards = new Map<string, string>();
  const visit = async (dir: string, rel: string): Promise<void> => {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const name = entry.name;
      if (name === '.graph' || name.startsWith('.')) continue;
      const nextRel = rel ? rel + '/' + name : name;
      const full = path.join(dir, name);
      if (entry.isDirectory()) {
        await visit(full, nextRel);
      } else if (entry.isFile() && name.endsWith('.md') && name !== 'INDEX.md') {
        cards.set(nextRel.slice(0, -3), full);
      }
    }
  };
  await visit(cacheRoot, '');
  return cards;
}

async function readingExcerptCacheCard(file: string): Promise<{ excerpt: string; truncated: boolean }> {
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch {
    return { excerpt: '', truncated: false };
  }
  let heading = '';
  const symbolLines: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (!heading && trimmed.startsWith('# ')) {
      heading = trimmed;
      continue;
    }
    if (trimmed.startsWith('- ')) symbolLines.push(readingClip(trimmed, 150));
  }
  const truncated = symbolLines.length > READING_MAX_CACHE_EXCERPT_LINES;
  let text = '';
  if (heading) text += heading + '\n';
  text += symbolLines.slice(0, READING_MAX_CACHE_EXCERPT_LINES).join('\n');
  return { excerpt: readingTruncate(text.trimEnd(), READING_MAX_SUMMARY_CHARS), truncated };
}

async function readingExcerptDoc(file: string, maxChars: number): Promise<{ excerpt: string; truncated: boolean }> {
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch {
    return { excerpt: '', truncated: false };
  }
  const lines: string[] = [];
  let total = 0;
  let truncated = false;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trimEnd();
    if (!trimmed.trim()) continue;
    total += trimmed.length + 1;
    if (total > maxChars || lines.length >= 16) {
      truncated = true;
      break;
    }
    lines.push(trimmed);
  }
  const joined = lines.join('\n');
  const excerpt = readingTruncate(joined, maxChars);
  return { excerpt, truncated: truncated || excerpt.length < joined.length };
}

async function readingExcerptLearning(file: string, maxChars: number): Promise<{ title: string; excerpt: string }> {
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch {
    return { title: '', excerpt: '' };
  }
  let title = '';
  let excerpt = '';
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (!title && trimmed.startsWith('#')) {
      title = trimmed.replace(/^#+\s*/, '');
      continue;
    }
    if (!excerpt) {
      excerpt = readingTruncate(trimmed, maxChars);
      break;
    }
  }
  return { title, excerpt };
}

interface DevDigestPartAcc {
  files: Array<{ path: string; symbols: number; nodes: number }>;
  symbols: Array<{ name: string; kind: string; path: string; span: string; incoming: number }>;
  languages: Set<string>;
  symbolCount: number;
  nodeCount: number;
}

async function readingDigestDev(rawRepo: string): Promise<Record<string, unknown>> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  await ensureTrailReadyDev(root);
  const repoName = path.basename(root);
  const wiringPath = path.join(root, '.trail', 'cache', '.graph', 'wiring.json');
  let raw: Buffer;
  try {
    raw = await fs.readFile(wiringPath);
  } catch {
    throw new Error('No readable Trail code map at .trail/cache/.graph/wiring.json. Run trail build first.');
  }
  let graph: { nodes?: any[]; edges?: any[] };
  try {
    graph = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new Error('The Trail code map could not be parsed.');
  }
  const nodes = Array.isArray(graph.nodes) ? graph.nodes : null;
  if (!nodes || nodes.length === 0) throw new Error('The Trail code map contains no readable nodes. Run trail build first.');
  const edges = Array.isArray(graph.edges) ? graph.edges : [];
  const graphStamp = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);

  const incoming = new Map<string, number>();
  for (const edge of edges) {
    if (['calls', 'references', 'extends'].includes(edge?.relation)) {
      const target = typeof edge?.target === 'string' ? edge.target : '';
      if (target) incoming.set(target, (incoming.get(target) ?? 0) + 1);
    }
  }

  const fileSpans = new Map<string, string>();
  const fileSymbols = new Map<string, number>();
  const fileNodes = new Map<string, number>();
  const parts = new Map<string, DevDigestPartAcc>();
  const languagesSet = new Set<string>();
  let symbolTotal = 0;

  const ensurePart = (partId: string): DevDigestPartAcc => {
    let acc = parts.get(partId);
    if (!acc) {
      acc = { files: [], symbols: [], languages: new Set(), symbolCount: 0, nodeCount: 0 };
      parts.set(partId, acc);
    }
    return acc;
  };

  for (const node of nodes) {
    const kind = typeof node?.kind === 'string' ? node.kind : '';
    const p = typeof node?.path === 'string' ? node.path : '';
    if (!p) continue;
    const partId = readingPartIdForPath(p);
    const acc = ensurePart(partId);
    acc.nodeCount += 1;
    fileNodes.set(p, (fileNodes.get(p) ?? 0) + 1);
    const lang = languageForPath(p);
    acc.languages.add(lang);
    languagesSet.add(lang);
    if (kind === 'file') {
      fileSpans.set(p, typeof node?.span === 'string' ? node.span : '');
    } else {
      symbolTotal += 1;
      acc.symbolCount += 1;
      fileSymbols.set(p, (fileSymbols.get(p) ?? 0) + 1);
      const id = typeof node?.id === 'string' ? node.id : '';
      acc.symbols.push({
        name: typeof node?.name === 'string' ? node.name : '',
        kind,
        path: p,
        span: typeof node?.span === 'string' ? node.span : '',
        incoming: incoming.get(id) ?? 0,
      });
    }
  }
  for (const p of fileNodes.keys()) {
    const partId = readingPartIdForPath(p);
    const acc = parts.get(partId);
    if (acc) acc.files.push({ path: p, symbols: fileSymbols.get(p) ?? 0, nodes: fileNodes.get(p) ?? 1 });
  }
  const partsJson: Array<Record<string, unknown>> = [...parts.entries()]
    .map(([partId, acc]) => {
      const kind = readingPartKind(partId);
      const topFiles = [...acc.files]
        .sort((a, b) => b.symbols - a.symbols || a.path.localeCompare(b.path))
        .slice(0, READING_MAX_PART_FILES)
        .map((file) => ({ path: file.path, symbolCount: file.symbols, nodeCount: file.nodes }));
      const topSymbols = [...acc.symbols]
        .sort((a, b) => b.incoming - a.incoming || a.name.localeCompare(b.name))
        .slice(0, READING_MAX_PART_SYMBOLS);
      return {
        sortLayer: readingPartLayer(kind),
        id: partId,
        value: {
          id: partId,
          kind,
          fileCount: acc.files.length,
          symbolCount: acc.symbolCount,
          nodeCount: acc.nodeCount,
          languages: [...acc.languages].sort(),
          topFiles,
          topSymbols,
        },
      };
    })
    .sort((a, b) => a.sortLayer - b.sortLayer || a.id.localeCompare(b.id))
    .map((item) => item.value);

  const sortedFiles = [...fileNodes.keys()]
    .map((p) => ({ path: p, symbols: fileSymbols.get(p) ?? 0, nodes: fileNodes.get(p) ?? 1 }))
    .sort((a, b) => b.symbols - a.symbols || a.path.localeCompare(b.path));

  let anyTruncated = false;
  const cards = await readingCacheCards(path.join(root, '.trail', 'cache'));
  const summaries: Array<Record<string, unknown>> = [];
  for (const file of sortedFiles) {
    if (summaries.length >= READING_MAX_CACHE_FILES) break;
    const stem = file.path.includes('.') ? file.path.slice(0, file.path.lastIndexOf('.')) : file.path;
    const card = cards.get(stem);
    if (!card) continue;
    const { excerpt, truncated } = await readingExcerptCacheCard(card);
    if (!excerpt) continue;
    if (truncated) anyTruncated = true;
    summaries.push({ path: file.path, excerpt, truncated });
  }

  const docCandidates: string[] = [];
  for (const name of ['README.md', 'PRODUCT.md']) {
    const candidate = path.join(root, name);
    if (existsSync(candidate)) docCandidates.push(candidate);
  }
  try {
    const docsDir = path.join(root, 'docs');
    const docFiles = (await fs.readdir(docsDir, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .map((entry) => path.join(docsDir, entry.name))
      .sort();
    docCandidates.push(...docFiles);
  } catch {
    // No docs directory.
  }
  const docs: Array<Record<string, unknown>> = [];
  for (const candidate of docCandidates.slice(0, READING_MAX_DOCS)) {
    const rel = path.relative(root, candidate).split(path.sep).join('/');
    const { excerpt, truncated } = await readingExcerptDoc(candidate, READING_MAX_DOC_CHARS);
    if (!excerpt) continue;
    if (truncated) anyTruncated = true;
    docs.push({ path: rel, excerpt, truncated });
  }

  const learnings: Array<Record<string, unknown>> = [];
  try {
    const files = (await fs.readdir(path.join(root, '.trail', 'learnings'), { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .map((entry) => entry.name)
      .sort();
    for (const name of files.slice(0, READING_MAX_LEARNINGS)) {
      const { title, excerpt } = await readingExcerptLearning(path.join(root, '.trail', 'learnings', name), READING_MAX_LEARNING_CHARS);
      if (!title && !excerpt) continue;
      learnings.push({ path: '.trail/learnings/' + name, title, excerpt });
    }
  } catch {
    // No learnings.
  }

  const hotspots = nodes
    .filter((node) => node?.kind !== 'file' && (incoming.get(node?.id) ?? 0) > 0)
    .map((node) => ({
      name: node.name ?? '',
      kind: node.kind ?? '',
      path: node.path ?? '',
      span: node.span ?? '',
      incoming: incoming.get(node.id) ?? 0,
    }))
    .sort((a, b) => b.incoming - a.incoming || String(a.name).localeCompare(String(b.name)))
    .slice(0, READING_MAX_HOTSPOTS);
  hotspots.forEach((spot, index) => { (spot as any).incoming = (hotspots as any[])[index].incoming; });

  const entryPoints = [...fileSpans.keys()]
    .map((p) => {
      const rule = readingEntryReason(p);
      return rule ? { path: p, reason: rule.reason, span: fileSpans.get(p) ?? '', priority: rule.priority } : null;
    })
    .filter((entry): entry is { path: string; reason: string; span: string; priority: number } => Boolean(entry))
    .sort((a, b) => a.priority - b.priority || a.path.localeCompare(b.path))
    .slice(0, READING_MAX_ENTRY_POINTS)
    .map(({ path: p, reason, span }) => ({ path: p, reason, span }));

  let scopes: Array<Record<string, unknown>> = [];
  let mapDirs = 0;
  let mapDropped = 0;
  const trail = resolveTrail();
  if (trail) {
    try {
      const { stdout } = await execCommand(trail, ['map', '--json', '--no-refresh', '--max-dirs', String(READING_MAX_MAP_DIRS)], { cwd: root, env: trailEnv(trail) });
      const map = JSON.parse(stdout);
      mapDropped = Number(map?.dropped ?? 0);
      for (const scope of Array.isArray(map?.scopes) ? map.scopes : []) {
        const dirs = (Array.isArray(scope?.dirs) ? scope.dirs : []).map((dir: any) => {
          mapDirs += 1;
          return {
            path: dir?.path ?? '',
            files: dir?.files ?? 0,
            symbols: dir?.symbols ?? 0,
            languages: Array.isArray(dir?.languages) ? dir.languages : [],
            hubs: Array.isArray(dir?.hubs) ? dir.hubs.slice(0, 3) : [],
          };
        });
        scopes.push({ scope: scope?.scope ?? scope?.path ?? '', dirs, dropped: scope?.dropped ?? 0 });
      }
    } catch {
      scopes = [];
    }
  }

  let repoFilesAll: string[] = [];
  try {
    repoFilesAll = await walkRepoFiles(root);
  } catch {
    repoFilesAll = [...fileSpans.keys()];
  }
  const files = repoFilesAll.slice(0, READING_MAX_FILE_INDEX);

  const totals = {
    files: fileSpans.size,
    symbols: symbolTotal,
    edges: edges.length,
    languages: [...languagesSet].sort(),
  };

  const sections: string[] = [];
  sections.push(`## Header\n# Trail digest — ${repoName}\nEvery path and fact below comes from the local Trail code map, Trail cache or repository docs. Do not invent files, paths or spans.\nGraph stamp: ${graphStamp}\nTotals: ${fileSpans.size} files, ${symbolTotal} symbols, ${edges.length} edges · languages: ${[...languagesSet].sort().join(', ')}`);

  let mapText = '';
  if (scopes.length === 0) {
    mapText = 'Trail map output unavailable; use derived path groups and file outlines below.';
  } else {
    for (const scope of scopes) {
      const label = String(scope.scope ?? '');
      mapText += `Scope ${label || '(repo root)'}:\n`;
      for (const dir of scope.dirs as any[]) {
        const hubs = (dir.hubs ?? []).map((hub: any) => `${hub.name} (${hub.kind}, ${hub.path} ${hub.span}, in ${hub.inDegree})`).join('; ') || 'none';
        mapText += `- ${dir.path} — ${dir.files} files, ${dir.symbols} symbols [${(dir.languages ?? []).join('/')}]; hubs: ${hubs}\n`;
      }
      if (Number(scope.dropped ?? 0) > 0) mapText += `  (${scope.dropped} more directories dropped by the map budget)\n`;
    }
  }
  sections.push('## Trail map — directory clusters\n' + mapText.trimEnd());

  let partsText = '';
  for (const part of partsJson as any[]) {
    const topFiles = (part.topFiles ?? []).map((file: any) => file.path).join(', ');
    const topSymbols = (part.topSymbols ?? []).map((symbol: any) => `${symbol.name} (${symbol.kind}, ${symbol.path} ${symbol.span})`).join('; ');
    partsText += `- ${part.id} [${part.kind}] — ${part.fileCount} files, ${part.nodeCount} nodes, ${part.symbolCount} symbols; top files: ${topFiles}; top symbols: ${topSymbols}\n`;
  }
  sections.push('## Derived path groups\n' + partsText.trimEnd());

  let docsText = '';
  for (const doc of docs as any[]) docsText += `### ${doc.path}\n${doc.excerpt}\n\n`;
  sections.push('## Repository docs\n' + (docsText.trimEnd() || 'No README, PRODUCT or docs markdown files found.'));

  let learningsText = '';
  for (const learning of learnings as any[]) learningsText += `- ${learning.title} (${learning.path}) — ${learning.excerpt}\n`;
  sections.push('## Trail learnings\n' + (learningsText.trimEnd() || 'No Trail learnings in this repository.'));

  let entriesText = '';
  for (const entry of entryPoints as any[]) entriesText += `- ${entry.path} ${entry.span} — ${entry.reason}\n`;
  sections.push('## Entry candidates\n' + (entriesText.trimEnd() || 'No entry candidates matched the filename rules.'));

  let hotspotsText = '';
  for (const spot of hotspots as any[]) hotspotsText += `- ${spot.name} (${spot.kind}) ${spot.path} ${spot.span} — ${spot.incoming} incoming\n`;
  sections.push('## Hotspots (resolved incoming calls/references)\n' + (hotspotsText.trimEnd() || 'No resolved incoming calls or references in this graph.'));

  let summariesText = '';
  for (const summary of summaries as any[]) summariesText += `### ${summary.path}\n${summary.excerpt}\n\n`;
  sections.push('## Trail cache outlines (ranked files)\n' + (summariesText.trimEnd() || 'No Trail cache outlines found for the files in this graph.'));

  sections.push('## File index (real repository files)\n' + files.join('\n'));

  let text = sections.join('\n\n');
  if (text.length > READING_MAX_DIGEST_CHARS) {
    text = readingClip(text, READING_MAX_DIGEST_CHARS - 48) + '\n\n[digest truncated at 28000 characters]';
    anyTruncated = true;
  }
  const chars = text.length;
  const manifest = {
    files: repoFilesAll.length,
    parts: partsJson.length,
    dirs: mapDirs,
    summaries: summaries.length,
    docs: docs.length,
    learnings: learnings.length,
    hotspots: hotspots.length,
    chars,
    truncated: anyTruncated,
    limits: {
      maxChars: READING_MAX_DIGEST_CHARS,
      maxCacheFiles: READING_MAX_CACHE_FILES,
      maxCacheExcerptLines: READING_MAX_CACHE_EXCERPT_LINES,
      maxDocs: READING_MAX_DOCS,
      maxLearnings: READING_MAX_LEARNINGS,
      maxFileIndex: READING_MAX_FILE_INDEX,
    },
  };
  return {
    repoPath: root,
    repoName,
    graphStamp,
    generatedAt: Date.now(),
    engine: 'lantern-reading-digest/v1',
    totals,
    parts: partsJson,
    scopes,
    mapDirs,
    mapDropped,
    summaries,
    docs,
    learnings,
    hotspots,
    entryPoints,
    files,
    manifest,
    text,
  };
}

function readingStoreKey(repoPath: string): string {
  return crypto.createHash('sha256').update(repoPath).digest('hex').slice(0, 16);
}

function readingStoreFile(repoPath: string): string {
  return path.join(process.cwd(), '.lantern-dev-reading', readingStoreKey(repoPath) + '.json');
}

async function readingStoreGetDev(rawRepo: string): Promise<unknown | null> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  try {
    const text = await fs.readFile(readingStoreFile(root), 'utf8');
    if (text.length > READING_MAX_BYTES) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function readingStoreSetDev(rawRepo: string, record: unknown): Promise<null> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const file = readingStoreFile(root);
  const payload = JSON.stringify(record, null, 2) + '\n';
  if (payload.length > READING_MAX_BYTES) throw new Error('Reading record is too large to store locally.');
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, payload, 'utf8');
  await fs.rename(tmp, file);
  return null;
}

function readingCheckpointFile(repoPath: string): string {
  return path.join(process.cwd(), '.lantern-dev-reading', 'checkpoint-' + readingStoreKey(repoPath) + '.json');
}

async function readingCheckpointGetDev(rawRepo: string): Promise<unknown | null> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  try {
    const text = await fs.readFile(readingCheckpointFile(root), 'utf8');
    if (text.length > READING_MAX_BYTES) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function readingCheckpointSetDev(rawRepo: string, record: unknown): Promise<null> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const file = readingCheckpointFile(root);
  const payload = JSON.stringify(record);
  if (payload.length > READING_MAX_BYTES) throw new Error('Reading checkpoint is too large to store locally.');
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, payload, 'utf8');
  await fs.rename(tmp, file);
  return null;
}

async function readingCheckpointClearDev(rawRepo: string): Promise<null> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  try {
    await fs.unlink(readingCheckpointFile(root));
  } catch {
    // Already absent.
  }
  return null;
}

const devDigestCache = new Map<string, { stamp: string; digest: Record<string, unknown> }>();
async function readingDigestCachedDev(rawRepo: string): Promise<Record<string, unknown>> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  let stamp = '';
  try {
    const wiring = await fs.readFile(path.join(root, '.trail', 'cache', '.graph', 'wiring.json'));
    stamp = crypto.createHash('sha256').update(wiring).digest('hex').slice(0, 16);
  } catch {
    return readingDigestDev(rawRepo);
  }
  const hit = devDigestCache.get(root);
  if (hit && hit.stamp === stamp) return hit.digest;
  const digest = await readingDigestDev(rawRepo);
  if (devDigestCache.size >= 8) {
    const first = devDigestCache.keys().next().value;
    if (first) devDigestCache.delete(first);
  }
  devDigestCache.set(root, { stamp, digest });
  return digest;
}

const devModelsCache = new Map<string, { at: number; info: Record<string, unknown> }>();
async function readingModelsCachedDev(rawRepo: string, rawProvider: unknown = 'opencode'): Promise<Record<string, unknown>> {
  const provider = devProviderId(rawProvider);
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const key = provider + '|' + root + '|' + (findProviderBinDev(provider) ?? '');
  const hit = devModelsCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.info;
  const info = await readingModelsDev(rawRepo, provider);
  if (devModelsCache.size >= 8) devModelsCache.clear();
  devModelsCache.set(key, { at: Date.now(), info });
  return info;
}

function narrationStoreFile(repoPath: string): string {
  return path.join(process.cwd(), '.lantern-dev-narration', readingStoreKey(repoPath) + '.json');
}

async function loadNarrationStoreDev(file: string): Promise<Record<string, unknown>> {
  try {
    const text = await fs.readFile(file, 'utf8');
    if (text.length > READING_MAX_BYTES) return {};
    const value = JSON.parse(text) as Record<string, unknown>;
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

async function narrationStoreGetDev(rawRepo: string, fingerprint: string): Promise<unknown | null> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const store = await loadNarrationStoreDev(narrationStoreFile(root));
  return Object.prototype.hasOwnProperty.call(store, fingerprint) ? store[fingerprint] : null;
}

async function narrationStoreSetDev(rawRepo: string, fingerprint: string, record: unknown): Promise<null> {
  const root = await fs.realpath(path.resolve(expandHome(String(rawRepo ?? '').trim())));
  const file = narrationStoreFile(root);
  const store = await loadNarrationStoreDev(file);
  store[fingerprint] = record;
  const keys = Object.keys(store).sort();
  while (keys.length > 12) {
    const first = keys.shift();
    if (first !== undefined) delete store[first];
  }
  const payload = JSON.stringify(store);
  if (payload.length > READING_MAX_BYTES) throw new Error('Narration store is too large to store locally.');
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, payload, 'utf8');
  await fs.rename(tmp, file);
  return null;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

const handler: Connect.NextHandleFunction = (req, res, next) => {
  if (!req.url || !req.url.startsWith('/__lantern/')) return next();
  const command = req.url.slice('/__lantern/'.length).split('?')[0];
  readBody(req)
    .then(async (body) => {
      switch (command) {
        case 'open_repo':
          return openRepoDev(String(body.path ?? ''));
        case 'refresh_code_map':
          return refreshCodeMapDev(String(body.path ?? ''));
        case 'read_repo_file':
          return readRepoFileDev(String(body.repoPath ?? ''), String(body.relPath ?? ''));
        case 'read_local_plugin_manifest':
          return readLocalPluginManifestDev(String(body.folderPath ?? ''));
        case 'read_local_plugin_skills':
          return readLocalPluginSkillsDev(body);
        case 'run_local_plugin_surface':
          return runLocalPluginSurfaceDev(body);
        case 'prepare_local_plugin_ui':
          return prepareLocalPluginUiDev(body);
        case 'get_app_state':
          return (await getStateDev()) ?? null;
        case 'set_app_state':
          await setStateDev(body.state);
          return null;
        case 'detect_local_agents':
          return detectAgentsDev();
        case 'lsp_open_file':
          return lspOpenFileDev(String(body.repoPath ?? ''), String(body.language ?? ''), String(body.relPath ?? ''), String(body.text ?? ''));
        case 'lsp_diagnostics':
          return lspDiagnosticsDev(String(body.repoPath ?? ''), String(body.language ?? ''), String(body.relPath ?? ''));
        case 'lsp_hover':
          return lspHoverDev(String(body.repoPath ?? ''), String(body.language ?? ''), String(body.relPath ?? ''), Number(body.line ?? 0), Number(body.character ?? 0));
        case 'lsp_definition':
          return lspDefinitionDev(String(body.repoPath ?? ''), String(body.language ?? ''), String(body.relPath ?? ''), Number(body.line ?? 0), Number(body.character ?? 0));
        case 'lsp_shutdown':
          return lspShutdownDev();
        case 'guide_ask':
          return guideAskDev(String(body.repoPath ?? ''), String(body.prompt ?? ''));
        case 'agent_probe':
          return agentProbeDev(body.provider ?? 'opencode', true);
        case 'agent_providers':
          return agentProvidersDev();
        case 'agent_new_session':
          return agentNewSessionDev(String(body.repoPath ?? ''), body.model == null ? null : String(body.model), body.effort == null ? null : String(body.effort), body.provider ?? 'opencode');
        case 'agent_load_session':
          return agentLoadSessionDev(String(body.repoPath ?? ''), String(body.sessionId ?? ''), body.model == null ? null : String(body.model), body.effort == null ? null : String(body.effort), body.provider ?? 'opencode');
        case 'agent_set_config':
          return agentSetConfigDev(String(body.repoPath ?? ''), String(body.sessionId ?? ''), String(body.configId ?? ''), String(body.value ?? ''), body.provider ?? 'opencode');
        case 'agent_prompt':
          return agentPromptDev(String(body.repoPath ?? ''), String(body.sessionId ?? ''), String(body.text ?? ''), body.provider ?? 'opencode');
        case 'agent_cancel':
          return agentCancelDev(String(body.repoPath ?? ''), String(body.sessionId ?? ''), body.provider ?? 'opencode');
        case 'agent_answer_elicitation':
          return agentAnswerElicitationDev(String(body.repoPath ?? ''), String(body.sessionId ?? ''), String(body.requestId ?? ''), String(body.action ?? ''), body.content ?? null, body.provider ?? 'opencode');
        case 'agent_answer_permission':
          return agentAnswerPermissionDev(String(body.repoPath ?? ''), String(body.sessionId ?? ''), String(body.requestId ?? ''), String(body.decision ?? ''), body.provider ?? 'opencode');
        case 'agent_close':
          return agentCloseDev(body.repoPath == null ? null : String(body.repoPath), body.provider ?? null);
        case 'agent_delete_session':
          return agentDeleteSessionDev(String(body.repoPath ?? ''), String(body.sessionId ?? ''), body.provider ?? 'opencode');
        case 'agent_ask':
          return agentAskDev(String(body.repoPath ?? ''), String(body.prompt ?? ''), body.model == null ? null : String(body.model), body.provider ?? 'opencode');
        case 'agent_poll':
          return agentPollDev(String(body.repoPath ?? ''));
        case 'agent_store_get':
          return agentStoreGetDev(String(body.repoPath ?? ''), body.scope == null ? null : String(body.scope));
        case 'agent_store_set':
          return agentStoreSetDev(String(body.repoPath ?? ''), body.thread ?? null, body.scope == null ? null : String(body.scope));
        case 'agent_resolve_folder':
          return agentResolveFolderDev(String(body.repoPath ?? ''));
        case 'agent_history_list':
          return agentHistoryListDev(String(body.repoPath ?? ''), body.scope == null ? null : String(body.scope));
        case 'agent_history_get':
          return agentHistoryGetDev(String(body.repoPath ?? ''), body.scope == null ? null : String(body.scope), String(body.id ?? ''));
        case 'agent_history_save':
          return agentHistorySaveDev(
            String(body.repoPath ?? ''),
            body.scope == null ? null : String(body.scope),
            String(body.id ?? ''),
            body.thread ?? null,
            body.meta && typeof body.meta === 'object' ? (body.meta as Record<string, unknown>) : null,
          );
        case 'agent_history_set_active':
          return agentHistorySetActiveDev(String(body.repoPath ?? ''), body.scope == null ? null : String(body.scope), body.id == null ? null : String(body.id));
        case 'agent_history_delete':
          return agentHistoryDeleteDev(String(body.repoPath ?? ''), body.scope == null ? null : String(body.scope), String(body.id ?? ''));
        case 'agent_set_session_grants':
          return agentSetSessionGrantsDev(String(body.repoPath ?? ''), String(body.sessionId ?? ''), Array.isArray(body.roots) ? body.roots.map((root) => String(root)) : [], body.readRoots ?? [], body.provider ?? 'opencode');
        case 'reading_models':
          return readingModelsCachedDev(String(body.repoPath ?? ''), body.provider ?? 'opencode');
        case 'reading_run_start':
          return readingRunStartDev(String(body.repoPath ?? ''), String(body.prompt ?? ''), body.model == null ? null : String(body.model), body.provider ?? 'opencode');
        case 'reading_run_poll':
          return readingRunPollDev(String(body.runId ?? ''), Number(body.since ?? 0));
        case 'reading_run_cancel':
          return readingRunCancelDev(String(body.runId ?? ''));
        case 'reading_digest':
          return readingDigestCachedDev(String(body.repoPath ?? ''));
        case 'reading_store_get':
          return readingStoreGetDev(String(body.repoPath ?? ''));
        case 'reading_store_set':
          return readingStoreSetDev(String(body.repoPath ?? ''), body.record ?? null);
        case 'reading_checkpoint_get':
          return readingCheckpointGetDev(String(body.repoPath ?? ''));
        case 'reading_checkpoint_set':
          return readingCheckpointSetDev(String(body.repoPath ?? ''), body.record ?? null);
        case 'reading_checkpoint_clear':
          return readingCheckpointClearDev(String(body.repoPath ?? ''));
        case 'narration_store_get':
          return narrationStoreGetDev(String(body.repoPath ?? ''), String(body.fingerprint ?? ''));
        case 'narration_store_set':
          return narrationStoreSetDev(String(body.repoPath ?? ''), String(body.fingerprint ?? ''), body.record ?? null);
        case 'read_change_set':
          return readChangeSetDev(String(body.repoPath ?? body.path ?? ''));
        case 'read_history':
          return readHistoryDev(String(body.repoPath ?? body.path ?? ''));
        case 'read_commit_detail':
          return readCommitDetailDev(String(body.repoPath ?? body.path ?? ''), String(body.hash ?? ''));
        case 'read_commit_file_diff':
          return readCommitFileDiffDev(
            String(body.repoPath ?? body.path ?? ''),
            String(body.hash ?? ''),
            String(body.path ?? ''),
            body.oldPath != null ? String(body.oldPath) : null,
          );
        case 'terminal_start':
        case 'terminal_write':
        case 'terminal_resize':
        case 'terminal_stop':
          throw new Error('Terminal requires the desktop PTY shell.');
        case 'plugin_storage_get':
        case 'plugin_storage_set':
        case 'plugin_storage_delete':
        case 'plugin_storage_list':
        case 'plugin_storage_clear':
        case 'plugin_workspace_info':
        case 'plugin_workspace_files':
        case 'plugin_workspace_read_text':
        case 'plugin_workspace_write_text':
        case 'plugin_workspace_asset_base':
        case 'plugin_capture_html':
        case 'plugin_workspace_agent_root':
        case 'plugin_data_clear':
        case 'plugin_github_status':
        case 'plugin_github_workflows':
        case 'plugin_github_runs':
        case 'plugin_github_run':
        case 'plugin_github_log':
        case 'plugin_github_dispatch':
        case 'plugin_github_rerun':
        case 'plugin_github_cancel':
        case 'plugin_github_open_run':
        case 'plugin_github_pulls':
        case 'plugin_github_pull':
        case 'plugin_github_issues':
        case 'plugin_github_issue':
        case 'plugin_github_branches':
        case 'plugin_github_open_path':
          return pluginCommandDev(command, body);
        default:
          throw new Error('Unknown dev bridge command: ' + command);
      }
    })
    .then((payload) => sendJson(res, 200, payload))
    .catch((error) => sendJson(res, 500, error instanceof Error ? error.message : String(error)));
};

export function lanternDevBridge(): Plugin {
  return {
    name: 'lantern-dev-bridge',
    configureServer(server) {
      server.middlewares.use(servePluginUiDev);
      server.middlewares.use(servePluginAssetsDev);
      server.middlewares.use(handler);
    },
  };
}
