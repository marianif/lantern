import { spawn } from 'node:child_process';
import fs from 'node:fs';

const cwd = '/Users/marianif/Developer/trackly-expense-tracker';

function run({ args, input, timeoutMs = 90000, onStdout }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn('opencode', args, { cwd, env: process.env, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', firstByte = null;
    const samples = [];
    child.stdout.on('data', (d) => {
      if (firstByte === null) firstByte = Date.now() - started;
      const s = d.toString();
      stdout += s;
      samples.push({ atMs: Date.now() - started, bytes: s.length });
      if (onStdout) onStdout(s, child, samples);
    });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    if (input) { child.stdin.write(input); child.stdin.end(); }
    const timer = setTimeout(() => { stderr += '\n[probe timeout, killing]\n'; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 2000); }, timeoutMs);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const lines = stdout.split('\n').filter(Boolean);
      const events = [];
      for (const l of lines) { try { events.push(JSON.parse(l)); } catch {} }
      resolve({ code, signal, elapsedMs: Date.now() - started, firstByteMs: firstByte, stdoutBytes: stdout.length, chunks: samples, events, raw: stdout, stderr });
    });
  });
}

// 1. Session continuity: continue T2 session
const t2 = JSON.parse(fs.readFileSync(new URL('./evidence/t2-summary.json', import.meta.url), 'utf8'));
const sessionId = JSON.parse(fs.readFileSync(new URL('./evidence/t2-events.jsonl', import.meta.url), 'utf8').split('\n')[0]).sessionID;
const prev = await run({ args: ['run', '--format', 'json', '--session', sessionId, '--title', 'Lantern M0 continuity', 'What exact JSON object did I ask you to return in your previous message? Reply with only that JSON object, no markdown fence.'] });
const continuity = {
  parentSessionId: sessionId,
  code: prev.code, elapsedMs: prev.elapsedMs,
  sessionID: prev.events[0]?.sessionID,
  sameSession: prev.events[0]?.sessionID === sessionId,
  types: prev.events.map((e) => e.type),
  texts: prev.events.filter((e) => e.type === 'text').map((e) => e.part?.text),
};

// 2. Streaming probe: longer answer, inspect text event pattern
const streamPrompt = 'Explain in about 130 words, plain prose, no markdown, how a hash map works and why lookups are fast.';
const stream = await run({ args: ['run', '--format', 'json', '--title', 'Lantern M0 streaming', streamPrompt] });
fs.writeFileSync(new URL('./evidence/t4-streaming-events.jsonl', import.meta.url), stream.raw);
const textEvents = stream.events.filter((e) => e.type === 'text');
const streaming = {
  code: stream.code, elapsedMs: stream.elapsedMs, firstByteMs: stream.firstByteMs, chunks: stream.chunks,
  eventTypes: stream.events.map((e) => e.type),
  eventTimings: stream.events.map((e) => ({ type: e.type, timestamp: e.timestamp, partId: e.part?.id, partType: e.part?.type, textLen: e.part?.text?.length ?? null, time: e.part?.time ?? null })),
  textEventCount: textEvents.length,
  textPartIds: [...new Set(textEvents.map((e) => e.part?.id))],
  textLengths: textEvents.map((e) => e.part?.text?.length ?? 0),
  isCumulative: textEvents.length > 1 ? textEvents.every((e, i) => i === 0 || (e.part?.text || '').startsWith((textEvents[i - 1].part?.text || '').slice(0, 20))) : null,
  finalText: textEvents.at(-1)?.part?.text?.slice(0, 400),
};

const out = { continuity, streaming };
fs.writeFileSync(new URL('./evidence/t4a-summary.json', import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
