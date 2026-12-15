import { spawn } from 'node:child_process';
import fs from 'node:fs';

const cwd = '/Users/marianif/Developer/trackly-expense-tracker';
const prompt = 'Return only this JSON object and nothing else, no markdown fence: {"ok":true}';
const args = ['run', '--format', 'json', '--title', 'Lantern M0 probe', prompt];
const outPath = new URL('./evidence/t2-events.jsonl', import.meta.url);
const errPath = new URL('./evidence/t2-stderr.txt', import.meta.url);

const started = Date.now();
const child = spawn('opencode', args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
let stdout = '';
let stderr = '';
let firstByte = null;
child.stdout.on('data', (d) => { if (firstByte === null) firstByte = Date.now() - started; stdout += d.toString(); });
child.stderr.on('data', (d) => { stderr += d.toString(); });
const timer = setTimeout(() => { stderr += '\n[probe timeout 90s, killing]\n'; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 3000); }, 90000);
child.on('close', (code, signal) => {
  clearTimeout(timer);
  fs.writeFileSync(outPath, stdout);
  fs.writeFileSync(errPath, stderr);
  const lines = stdout.split('\n').filter(Boolean);
  const parsed = [];
  for (const l of lines) { try { parsed.push(JSON.parse(l)); } catch { parsed.push({ __unparsed: l.slice(0, 200) }); } }
  const types = parsed.map((e) => e.type ?? Object.keys(e).join(','));
  const summary = {
    code, signal, elapsedMs: Date.now() - started, firstByteMs: firstByte,
    stdoutBytes: stdout.length, stdoutLines: lines.length, stderrBytes: stderr.length,
    lineTypes: types,
    firstLines: lines.slice(0, 6).map((l) => l.slice(0, 400)),
    lastLines: lines.slice(-4).map((l) => l.slice(0, 400)),
    stderrHead: stderr.slice(0, 500),
  };
  fs.writeFileSync(new URL('./evidence/t2-summary.json', import.meta.url), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
});
