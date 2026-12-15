import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const cwd = '/Users/marianif/Developer/trackly-expense-tracker';
const configPath = '/Users/marianif/Developer/lantern/spikes/m0/lantern-probe-agent.json';
const model = 'opencode-go/deepseek-v4.1-flash';
const graph = JSON.parse(fs.readFileSync(path.join(cwd, '.trail/cache/.graph/wiring.json'), 'utf8'));
const byId = new Map(graph.nodes.map((n) => [n.id, n]));
const flowEdges = graph.edges.filter((e) => e.relation === 'calls' || e.relation === 'references');
const sliceText = fs.readFileSync(new URL('./evidence/t5-slice.txt', import.meta.url), 'utf8');
const allowedIds = new Set();
for (const line of sliceText.split('\n')) { const m = /^([^|\n]+?) \| (function|method|class|interface|type|struct|enum|module) \|/.exec(line); if (m) allowedIds.add(m[1].trim()); }
const seed = 'src/store/trackly.tsx#useTrackly';

const prompt = `You are a code-reading guide for a student who already knows syntax and is new to this codebase.
Plan a guided tour for this flow: "How an expense is added and saved" starting at node ${seed}.

Rules:
- Use ONLY node ids listed under "Allowed node ids" below. Never invent ids or files.
- Return JSON only, no markdown fence, matching this shape:
{"title":"...","goal":"...","stops":[{"nodeId":"...","title":"...","why":"...","relationFromPrevious":"calls|called_by|references|referenced_by|conceptual|null","jumpNote":"...","question":{"prompt":"Where do we go next?","options":["...","..."],"correctIndex":0,"explanation":"..."}}]}
- 4 to 8 stops. First stop must be ${seed} with relationFromPrevious null.
- Each stop title is short; why is 1-3 English sentences addressed to the student explaining why this stop matters.
- relationFromPrevious: only "calls", "called_by", "references", "referenced_by" when a direct Trail edge supports it; otherwise use "conceptual" and add a non-empty jumpNote explaining the real link (event, dispatch, state, model usage). If unsure, use "conceptual" with a jumpNote.
- Add a question on every transition except the last stop: prompt "Where do we go next?", 2-4 plausible options (the correct one names the next stop; distractors are other nearby symbols from the listing), correctIndex, explanation.
- Output English JSON only.

${sliceText}`;

function run(args, input, env = process.env, timeoutMs = 180000) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn('opencode', args, { cwd, env, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', firstByte = null;
    child.stdout.on('data', (d) => { if (firstByte === null) firstByte = Date.now() - started; stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    if (input) { child.stdin.write(input); child.stdin.end(); }
    const timer = setTimeout(() => { stderr += '\n[timeout]'; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 2000); }, timeoutMs);
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, elapsedMs: Date.now() - started, firstByteMs: firstByte, stdout, stderr }); });
  });
}
function extractJson(text) {
  let t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = t.indexOf('{'); if (start === -1) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const ch = t[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true; else if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth === 0) { try { return JSON.parse(t.slice(start, i + 1)); } catch (e) { return { __parseError: String(e) }; } } }
  }
  return null;
}
function relationEdge(prev, cur) {
  const has = (a, b, rel) => flowEdges.some((e) => e.source === a && e.target === b && e.relation === rel);
  if (has(prev, cur, 'calls')) return 'calls'; if (has(cur, prev, 'calls')) return 'called_by';
  if (has(prev, cur, 'references')) return 'references'; if (has(cur, prev, 'references')) return 'referenced_by';
  return null;
}

const env = { ...process.env, OPENCODE_CONFIG: configPath };
const res = await run(['run', '--format', 'json', '--standalone', '--agent', 'lantern-probe', '--model', model, '--title', 'Lantern M0 tour no-tools'], prompt, env);
const events = []; for (const l of res.stdout.split('\n').filter(Boolean)) { try { events.push(JSON.parse(l)); } catch {} }
const rawText = events.filter((e) => e.type === 'text').map((e) => e.part?.text || '').join('');
const sessionID = events[0]?.sessionID;
const toolEvents = events.filter((e) => String(e.type).includes('tool')).map((e) => ({ type: e.type, tool: e.part?.tool, status: e.part?.state?.status }));
fs.writeFileSync(new URL('./evidence/t6b-raw-text.txt', import.meta.url), rawText);
fs.writeFileSync(new URL('./evidence/t6b-events.jsonl', import.meta.url), res.stdout);

const draft = extractJson(rawText);
const errors = [];
let stops = [];
if (!draft) errors.push('no JSON object extracted');
else if (draft.__parseError) errors.push('JSON parse error: ' + draft.__parseError);
else {
  if (typeof draft.title !== 'string' || !draft.title.trim() || draft.title.length > 80) errors.push('title invalid');
  if (typeof draft.goal !== 'string' || !draft.goal.trim() || draft.goal.length > 200) errors.push('goal invalid');
  if (!Array.isArray(draft.stops)) errors.push('stops missing');
  else {
    if (draft.stops.length < 3 || draft.stops.length > 10) errors.push(`V3 stops length ${draft.stops.length}`);
    const seen = new Set();
    stops = draft.stops.map((s, i) => {
      const node = byId.get(s.nodeId);
      if (!s.nodeId || !allowedIds.has(s.nodeId)) errors.push(`V1 stop ${i}: nodeId not offered: ${s.nodeId}`);
      if (!node) errors.push(`V1 stop ${i}: nodeId not in graph: ${s.nodeId}`);
      if (seen.has(s.nodeId)) errors.push(`V2 stop ${i}: duplicate ${s.nodeId}`); seen.add(s.nodeId);
      if (!s.title || typeof s.title !== 'string' || s.title.length > 80) errors.push(`V7 stop ${i}: title invalid`);
      if (!s.why || typeof s.why !== 'string' || s.why.length > 400) errors.push(`V7 stop ${i}: why invalid`);
      if (node) {
        const abs = path.join(cwd, node.path);
        if (!fs.existsSync(abs)) errors.push(`V4 stop ${i}: missing file ${node.path}`);
        const m = /^L(\d+)-L?(\d+)$/.exec(node.span);
        if (!m) errors.push(`V4 stop ${i}: bad span`);
        else { const all = fs.readFileSync(abs, 'utf8').split('\n'); if (!(Number(m[1]) >= 1 && Number(m[1]) <= Number(m[2]) && Number(m[2]) <= all.length)) errors.push(`V4 stop ${i}: span out of bounds`); }
      }
      return { order: i, nodeId: s.nodeId, path: node?.path, span: node?.span, name: node?.name, kind: node?.kind, title: s.title, why: s.why, declaredRelation: s.relationFromPrevious ?? null, relationFromPrevious: s.relationFromPrevious ?? null, jumpNote: s.jumpNote, question: s.question };
    });
    stops.forEach((s, i) => {
      if (i === 0) { if (s.relationFromPrevious !== null) errors.push('V5 stop 0 relation must be null'); return; }
      if (s.relationFromPrevious === null) { errors.push(`V5 stop ${i}: relation null`); return; }
      const truth = relationEdge(stops[i - 1].nodeId, s.nodeId);
      if (truth) { s.relationFromPrevious = truth; s.reportNote = `edge ${truth} (declared ${s.declaredRelation})`; }
      else {
        if (s.declaredRelation !== 'conceptual') errors.push(`V6 stop ${i}: declared ${s.declaredRelation} without supporting edge`);
        if (!s.jumpNote || typeof s.jumpNote !== 'string' || s.jumpNote.length > 240) errors.push(`V6 stop ${i}: conceptual requires jumpNote`);
      }
      if (s.question) {
        const q = s.question;
        if (!q.prompt || typeof q.prompt !== 'string' || q.prompt.length > 120) errors.push(`V8 stop ${i}: prompt invalid`);
        if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4 || q.options.some(o => typeof o !== 'string' || !o.trim() || o.length > 120) || new Set(q.options.map(o => o.trim())).size !== q.options.length) errors.push(`V8 stop ${i}: options invalid`);
        if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= (q.options?.length || 0)) errors.push(`V8 stop ${i}: correctIndex invalid`);
        if (!q.explanation || typeof q.explanation !== 'string' || q.explanation.length > 300) errors.push(`V8 stop ${i}: explanation invalid`);
      }
      if (i === stops.length - 1 && s.question) errors.push(`V8 stop ${i}: last stop must not have a question`);
    });
  }
}

// standalone session continuity follow-up
let continuity = null;
if (sessionID && res.code === 0) {
  const follow = await run(['run', '--format', 'json', '--standalone', '--agent', 'lantern-probe', '--model', model, '--session', sessionID, '--title', 'Lantern M0 no-tools continuity', 'What was the first nodeId in the tour you just planned? Reply only JSON {"first":"..."}'], null, env, 60000);
  const fe = []; for (const l of follow.stdout.split('\n').filter(Boolean)) { try { fe.push(JSON.parse(l)); } catch {} }
  continuity = { code: follow.code, elapsedMs: follow.elapsedMs, sameSession: fe[0]?.sessionID === sessionID, returnedSessionID: fe[0]?.sessionID, eventTypes: fe.map(e => e.type), text: fe.filter(e => e.type === 'text').map(e => e.part?.text).join('').slice(0, 300), toolEvents: fe.filter(e => String(e.type).includes('tool')).length };
}

const validation = {
  profile: 'lantern-probe (permission * deny)', transport: 'run --format json --standalone + OPENCODE_CONFIG + --model ' + model,
  code: res.code, signal: res.signal, elapsedMs: res.elapsedMs, firstByteMs: res.firstByteMs, sessionID,
  eventTypes: events.map(e => e.type), toolEvents, promptChars: prompt.length, rawTextChars: rawText.length,
  stopCount: stops.length,
  stops: stops.map(s => ({ order: s.order, nodeId: s.nodeId, span: s.span, name: s.name, title: s.title, declaredRelation: s.declaredRelation, relation: s.relationFromPrevious, reportNote: s.reportNote, jumpNote: s.jumpNote, hasQuestion: !!s.question, questionPrompt: s.question?.prompt, correctIndex: s.question?.correctIndex })),
  errorCount: errors.length, errors,
  continuity,
};
fs.writeFileSync(new URL('./evidence/t6b-summary.json', import.meta.url), JSON.stringify({ validation, draft }, null, 2));
console.log(JSON.stringify(validation, null, 2));
