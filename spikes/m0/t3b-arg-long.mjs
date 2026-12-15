import { spawn } from 'node:child_process';
import fs from 'node:fs';
const cwd = '/Users/marianif/Developer/trackly-expense-tracker';
const filler = Array.from({ length: 130 }, (_, i) => `Line ${i + 1}: the quick brown fox jumps over the lazy dog while reading code carefully.`).join('\n');
const prompt = `Use only the text below. Do not use tools.\n${filler}\nThe audit marker is M0-9K2P.\nReturn only JSON and nothing else, no markdown fence: {"marker":"<the audit marker>","ok":true}`;
const started = Date.now();
const res = await new Promise((resolve) => {
  const child = spawn('opencode', ['run', '--format', 'json', '--title', 'Lantern M0 long arg', prompt], { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.on('data', d => stdout += d.toString());
  child.stderr.on('data', d => stderr += d.toString());
  const timer = setTimeout(() => { stderr += '\n[timeout]'; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 2000); }, 90000);
  child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, elapsedMs: Date.now() - started, stdout, stderr }); });
});
const events = []; for (const l of res.stdout.split('\n').filter(Boolean)) { try { events.push(JSON.parse(l)); } catch {} }
const out = { promptChars: prompt.length, code: res.code, elapsedMs: res.elapsedMs, eventTypes: events.map(e => e.type), text: events.filter(e => e.type === 'text').map(e => e.part?.text).join('').slice(0, 300), toolEvents: events.filter(e => String(e.type).includes('tool')).length, sessionID: events[0]?.sessionID, stderrHead: res.stderr.slice(0, 300) };
fs.writeFileSync(new URL('./evidence/t3-arg-long.json', import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
