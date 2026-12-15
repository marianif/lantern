import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const cwd = '/Users/marianif/Developer/trackly-expense-tracker';
const configPath = '/Users/marianif/Developer/lantern/spikes/m0/lantern-probe-agent.json';
const prompt = 'Use only this listing: useTrackly -> addExpenseThunk (calls); addExpenseThunk -> moveWallet (calls). Question: which node calls addExpenseThunk? If you need information that is not in the listing, say so in the "note" field instead of using tools. Return only JSON: {"caller":"...","note":"..."}';
const started = Date.now();
const result = await new Promise((resolve) => {
  const child = spawn('opencode', ['run', '--format', 'json', '--standalone', '--agent', 'lantern-probe', '--title', 'Lantern M0 no-tools probe', prompt], { cwd, env: { ...process.env, OPENCODE_CONFIG: configPath }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.on('data', d => stdout += d.toString());
  child.stderr.on('data', d => stderr += d.toString());
  const timer = setTimeout(() => { stderr += '\n[timeout]'; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 2000); }, 90000);
  child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, elapsedMs: Date.now() - started, stdout, stderr }); });
});
const events = [];
for (const l of result.stdout.split('\n').filter(Boolean)) { try { events.push(JSON.parse(l)); } catch {} }
const out = {
  code: result.code, signal: result.signal, elapsedMs: result.elapsedMs,
  eventTypes: events.map(e => e.type),
  toolEvents: events.filter(e => String(e.type).includes('tool')).map(e => ({ type: e.type, tool: e.part?.tool, status: e.part?.state?.status, error: (e.part?.state?.output || '').slice(0, 200) })),
  texts: events.filter(e => e.type === 'text').map(e => e.part?.text),
  stderrHead: result.stderr.slice(0, 600),
  sessionID: events[0]?.sessionID,
};
fs.writeFileSync(new URL('./evidence/t3-agent-profile.json', import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
