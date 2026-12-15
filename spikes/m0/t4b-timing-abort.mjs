import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const cwd = '/Users/marianif/Developer/trackly-expense-tracker';
const graph = JSON.parse(fs.readFileSync(path.join(cwd, '.trail/cache/.graph/wiring.json'), 'utf8'));
const evPath = new URL('./evidence/t4b-summary.json', import.meta.url);

function nodeLine(n) {
  const sig = (n.signature || '').replace(/\s+/g, ' ').slice(0, 120);
  return `${n.id} | ${n.kind} | ${n.name} | ${n.path}:${n.span} | ${sig}`;
}
const lines = graph.nodes.filter((n) => n.kind !== 'file').map(nodeLine);
function buildContext(targetChars) {
  let out = '';
  for (const l of lines) { if (out.length + l.length + 1 > targetChars) break; out += l + '\n'; }
  return out;
}

function run({ args, timeoutMs = 120000 }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn('opencode', args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', firstByte = null;
    child.stdout.on('data', (d) => { if (firstByte === null) firstByte = Date.now() - started; stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    const timer = setTimeout(() => { stderr += '\n[probe timeout, killing]\n'; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 2000); }, timeoutMs);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const events = [];
      for (const l of stdout.split('\n').filter(Boolean)) { try { events.push(JSON.parse(l)); } catch {} }
      const text = events.filter((e) => e.type === 'text').map((e) => e.part?.text || '').join('');
      const finish = events.find((e) => e.type === 'step_finish');
      const textEv = events.find((e) => e.type === 'text');
      const stepStart = events.find((e) => e.type === 'step_start');
      resolve({ code, signal, elapsedMs: Date.now() - started, firstByteMs: firstByte, stepStartMs: stepStart ? stepStart.timestamp - events[0].timestamp : null, textEventAtMs: textEv ? textEv.timestamp - (stepStart?.timestamp ?? textEv.timestamp) : null, eventTypes: events.map((e) => e.type), textPreview: text.slice(0, 200), tokens: finish?.part?.tokens, cost: finish?.part?.cost, stderrHead: stderr.slice(0, 300), sessionID: events[0]?.sessionID });
    });
  });
}

const out = { timing: [], abort: null };
for (const [label, contextChars] of [['ask', 16000], ['proposal', 24000], ['tour', 32000]]) {
  const ctx = buildContext(contextChars);
  const instr = `You are given a code graph listing. Use only the listing below.\n${ctx}\nReturn only this JSON and nothing else, no markdown fence: {"received":<number of lines above>,"ok":true}`;
  const res = await run({ args: ['run', '--format', 'json', '--title', `Lantern M0 timing ${label}`, instr] });
  out.timing.push({ label, promptChars: instr.length, ...res });
  fs.writeFileSync(evPath, JSON.stringify(out, null, 2));
  console.log(label, { promptChars: instr.length, elapsedMs: res.elapsedMs, firstByteMs: res.firstByteMs, tokenIn: res.tokens?.input, tokenOut: res.tokens?.output, preview: res.textPreview });
}

// Abort probe
const abort = await new Promise((resolve) => {
  const started = Date.now();
  const title = 'Lantern M0 abort probe';
  const child = spawn('opencode', ['run', '--format', 'json', '--title', title, 'Write about 900 words on the history of computing. Plain prose.'], { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '', killedAt = null;
  child.stdout.on('data', (d) => { stdout += d.toString(); if (!killedAt) { killedAt = Date.now() - started; child.kill('SIGTERM'); } });
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  const hard = setTimeout(() => child.kill('SIGKILL'), 8000);
  child.on('close', (code, signal) => {
    clearTimeout(hard);
    setTimeout(() => resolve({ code, signal, elapsedMs: Date.now() - started, killedAfterFirstOutputMs: killedAt, stdoutBytes: stdout.length, stderrHead: stderr.slice(0, 200), title }), 1000);
  });
});
let leftover = '';
try { leftover = execSync(`pgrep -fl "Lantern M0 abort probe" || true`, { encoding: 'utf8' }); } catch { leftover = ''; }
out.abort = { ...abort, leftoverProcesses: leftover.trim() };
fs.writeFileSync(evPath, JSON.stringify(out, null, 2));
console.log('abort', JSON.stringify(out.abort, null, 2));
