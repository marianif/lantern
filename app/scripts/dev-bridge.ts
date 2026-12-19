import type { Plugin, Connect } from 'vite';
import { promises as fs, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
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

function resolveTrail(): string | null {
  if (process.env.LANTERN_TRAIL_BIN && existsSync(process.env.LANTERN_TRAIL_BIN)) {
    return process.env.LANTERN_TRAIL_BIN;
  }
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
  const binDir = path.dirname(trail);
  return {
    ...process.env,
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    PATH: binDir + path.delimiter + (process.env.PATH ?? ''),
  };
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
  const trail = resolveTrail();
  if (!trail) {
    return unavailable(root, repoName, branch, repoFiles, workingTreeChanges,
      'Trail CLI not found. Install Trail, make it available on PATH, then try again.', false);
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
  let raw: Buffer;
  try {
    raw = await fs.readFile(wiringPath);
  } catch {
    return unavailable(root, repoName, branch, repoFiles, workingTreeChanges,
      'No readable Trail code map at .trail/cache/.graph/wiring.json. Run trail build or choose another repository.', true);
  }
  let graph: { nodes?: unknown[]; edges?: unknown[] };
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
  const graphStamp = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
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
  const trail = resolveTrail();
  if (!trail) throw new Error('Trail CLI not found. Install Trail and try again.');
  try {
    await execCommand(trail, ['build'], { cwd: root, env: trailEnv(trail), timeout: 180_000 });
  } catch (error) {
    throw new Error('trail build failed: ' + (error instanceof Error ? error.message : String(error)));
  }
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
        case 'get_app_state':
          return (await getStateDev()) ?? null;
        case 'set_app_state':
          await setStateDev(body.state);
          return null;
        case 'detect_local_agents':
          return detectAgentsDev();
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
      server.middlewares.use(handler);
    },
  };
}
