#!/usr/bin/env node
// Package one first-party plugin from plugins/<id> as a release zip + sha256.
// Usage: node scripts/package-plugin.mjs <plugin-id> [--out <dir>]
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
let outDir = path.join(ROOT, 'dist', 'plugins');
let pluginId = null;

function fail(message) {
  process.stderr.write('package-plugin: ' + message + '\n');
  process.exit(1);
}

for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === '--out') {
    const value = args[index + 1];
    if (!value) fail('--out needs a directory.');
    outDir = path.resolve(ROOT, value);
    index += 1;
  } else if (arg.startsWith('--')) {
    fail('Unknown option ' + arg + '.');
  } else if (pluginId) {
    fail('Pass one plugin id at a time.');
  } else {
    pluginId = arg;
  }
}
if (!pluginId || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(pluginId)) {
  fail('Usage: node scripts/package-plugin.mjs <plugin-id> [--out <dir>]');
}

const pluginDir = path.join(ROOT, 'plugins', pluginId);
const manifestPath = path.join(pluginDir, 'plugin.json');
if (!existsSync(manifestPath)) fail('Missing plugins/' + pluginId + '/plugin.json.');

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (error) {
  fail('plugins/' + pluginId + '/plugin.json is not valid JSON: ' + (error instanceof Error ? error.message : String(error)));
}
if (!manifest || manifest.id !== pluginId) fail('plugin.json id must equal "' + pluginId + '".');
if (typeof manifest.version !== 'string' || !/^[0-9A-Za-z][0-9A-Za-z.+-]*$/.test(manifest.version)) {
  fail('plugin.json needs a valid version such as 0.2.7.');
}
if (typeof manifest.license !== 'string' || !manifest.license.trim()) {
  fail('plugin.json must declare a license (for example "license": "MIT") before packaging a public release.');
}
const licensePath = path.join(pluginDir, 'LICENSE');
if (!existsSync(licensePath)) {
  fail('Missing plugins/' + pluginId + '/LICENSE next to the manifest.');
}
const licenseText = readFileSync(licensePath, 'utf8');
if (!licenseText.trim()) fail('plugins/' + pluginId + '/LICENSE is empty.');
if (manifest.license === 'MIT' && !/The MIT License \(MIT\)|Permission is hereby granted, free of charge/i.test(licenseText)) {
  fail('plugin.json declares MIT but plugins/' + pluginId + '/LICENSE does not contain the MIT license text.');
}

const stageRoot = mkdtempSync(path.join(tmpdir(), 'lantern-plugin-package-'));
const zipName = pluginId + '-' + manifest.version + '.zip';
const zipPath = path.join(outDir, zipName);
try {
  const skipNames = new Set(['.DS_Store', 'node_modules', '.git']);
  cpSync(pluginDir, path.join(stageRoot, pluginId), {
    recursive: true,
    filter: (source) => {
      if (source === pluginDir) return true;
      const parts = path.relative(pluginDir, source).split(path.sep);
      return !parts.some((part) => skipNames.has(part));
    },
  });
  mkdirSync(outDir, { recursive: true });
  rmSync(zipPath, { force: true });
  try {
    execFileSync('zip', ['-q', '-r', '-X', zipPath, pluginId], { cwd: stageRoot, stdio: 'inherit' });
  } catch (error) {
    fail('Could not run the zip CLI: ' + (error instanceof Error ? error.message : String(error)));
  }
  const digest = createHash('sha256').update(readFileSync(zipPath)).digest('hex');
  writeFileSync(zipPath + '.sha256', digest + '  ' + zipName + '\n');
  process.stdout.write('Packaged plugins/' + pluginId + ' ' + manifest.version + ' -> ' + path.relative(ROOT, zipPath) + '\n');
  process.stdout.write('SHA-256 ' + digest + '\n');
} finally {
  rmSync(stageRoot, { recursive: true, force: true });
}
