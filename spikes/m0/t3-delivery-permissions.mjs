import { spawn } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';

const cwd = '/Users/marianif/Developer/trackly-expense-tracker';

function runOnce({ args, input, timeoutMs = 75000 }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn('opencode', args, { cwd, env: process.env, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', firstByte = null;
    child.stdout.on('data', (d) => { if (firstByte === null) firstByte = Date.now() - started; stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    if (input) { child.stdin.write(input); child.stdin.end(); }
    const timer = setTimeout(() => { stderr += '\n[probe timeout, killing]\n'; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 2000); }, timeoutMs);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const lines = stdout.split('\n').filter(Boolean);
      const events = [];
      for (const l of lines) { try { events.push(JSON.parse(l)); } catch {} }
      const types = events.map((e) => e.type);
      const texts = events.filter((e) => e.type === 'text').map((e) => e.part?.text ?? '');
      const tools = events.filter((e) => String(e.type).includes('tool')).map((e) => ({ type: e.type, name: e.part?.tool, state: e.part?.state?.status }));
      resolve({ code, signal, elapsedMs: Date.now() - started, firstByteMs: firstByte, stdoutBytes: stdout.length, lineCount: lines.length, types, textPreview: texts.join('').slice(0, 300), tools, stderrHead: stderr.slice(0, 400), sessionID: events[0]?.sessionID });
    });
  });
}

const marker = 'M0-7F3K';
const filler = Array.from({ length: 90 }, (_, i) => `Line ${i + 1}: the quick brown fox jumps over the lazy dog while reading code.`).join('\n');
const longPrompt = `Use only the text between the markers. Do not use tools.\n<<<CONTEXT\n${filler}\nThe audit marker is ${marker}.\nCONTEXT>>>\nReturn only this JSON and nothing else, no markdown fence: {"marker":"<the audit marker>","ok":true}`;

const longArg = await runOnce({ args: ['run', '--format', 'json', '--title', 'Lantern M0 long prompt', longPrompt] });

const stdinPrompt = 'Return only this JSON object and nothing else, no markdown fence: {"via":"stdin","ok":true}';
const stdinRun = await runOnce({ args: ['run', '--format', 'json', '--title', 'Lantern M0 stdin'], input: stdinPrompt, timeoutMs: 30000 });

const result = {
  longPromptChars: longPrompt.length,
  longArg,
  stdinRun,
};
fs.writeFileSync(new URL('./evidence/t3-summary.json', import.meta.url), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
