#!/usr/bin/env node
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const releaseApp = path.resolve('src-tauri/target/release/bundle/macos/Lantern.app');
const debugApp = path.resolve('src-tauri/target/debug/bundle/macos/Lantern.app');
const appPath = process.env.LANTERN_APP
  ? path.resolve(process.env.LANTERN_APP)
  : existsSync(releaseApp)
    ? releaseApp
    : debugApp;
const binary = process.argv[2] ?? path.join(appPath, 'Contents/MacOS/lantern');

if (!existsSync(binary)) {
  console.error(`Shell smoke: binary not found at ${binary}. Build it with: npm run tauri:build`);
  process.exit(1);
}

function dirSizeBytes(target) {
  const stat = statSync(target);
  if (stat.isFile()) return stat.size;
  let total = 0;
  for (const entry of readdirSync(target)) {
    total += dirSizeBytes(path.join(target, entry));
  }
  return total;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const startedAt = Date.now();
let readyMs = null;
let output = '';
const child = spawn(binary, [], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, LANTERN_SMOKE: '1' },
});

const onData = (chunk) => {
  output += chunk.toString();
  if (readyMs === null && output.includes('LANTERN_PAGE_LOADED')) {
    readyMs = Date.now() - startedAt;
  }
};
child.stdout.on('data', onData);
child.stderr.on('data', onData);

let exited = false;
child.on('exit', () => {
  exited = true;
});

for (let i = 0; i < 100 && readyMs === null && !exited; i += 1) {
  await sleep(200);
}

let idleRssMb = null;
if (!exited) {
  await sleep(1800);
  try {
    const rssKb = Number(execFileSync('ps', ['-o', 'rss=', '-p', String(child.pid)], { encoding: 'utf8' }).trim());
    if (Number.isFinite(rssKb)) idleRssMb = Math.round((rssKb / 1024) * 10) / 10;
  } catch {
    idleRssMb = null;
  }
}

const bundleMb = Math.round((dirSizeBytes(appPath) / (1024 * 1024)) * 10) / 10;
if (!exited) {
  child.kill('SIGTERM');
  await sleep(300);
  if (!exited) child.kill('SIGKILL');
}

const report = {
  shell: 'tauri',
  binary,
  launched: readyMs !== null,
  readyMs,
  idleRssMb,
  bundleMb,
  log: output.trim().split('\n').slice(-5),
};
console.log(JSON.stringify(report, null, 2));
process.exit(report.launched ? 0 : 1);
