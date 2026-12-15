import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const cwd = '/Users/marianif/Developer/trackly-expense-tracker';
const graph = JSON.parse(fs.readFileSync(path.join(cwd, '.trail/cache/.graph/wiring.json'), 'utf8'));
const byId = new Map(graph.nodes.map((n) => [n.id, n]));
const flowEdges = graph.edges.filter((e) => e.relation === 'calls' || e.relation === 'references');

const sliceText = fs.readFileSync(new URL('./evidence/t5-slice.txt', import.meta.url), 'utf8');
const allowedIds = new Set();
for (const line of sliceText.split('\n')) {
  const m = /^([^|\n]+?) \| (function|method|class|interface|type|struct|enum|module) \|/.exec(line);
  if (m) allowedIds.add(m[1].trim());
}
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

const started = Date.now();
const result = await new Promise((resolve) => {
  const child = spawn('opencode', ['run', '--format', 'json', '--title', 'Lantern M0 tour generation'], { cwd, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '', stderr = '', firstByte = null;
  child.stdout.on('data', (d) => { if (firstByte === null) firstByte = Date.now() - started; stdout += d.toString(); });
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  child.stdin.write(prompt); child.stdin.end();
  const timer = setTimeout(() => { stderr += '\n[probe timeout 180s, killing]\n'; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 2000); }, 180000);
  child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, elapsedMs: Date.now() - started, firstByteMs: firstByte, stdout, stderr }); });
});

const events = [];
for (const l of result.stdout.split('\n').filter(Boolean)) { try { events.push(JSON.parse(l)); } catch {} }
const rawText = events.filter((e) => e.type === 'text').map((e) => e.part?.text || '').join('');
const sessionID = events[0]?.sessionID;
const toolEvents = events.filter((e) => String(e.type).includes('tool')).map((e) => ({ type: e.type, tool: e.part?.tool, status: e.part?.state?.status }));
fs.writeFileSync(new URL('./evidence/t6-raw-text.txt', import.meta.url), rawText);
fs.writeFileSync(new URL('./evidence/t6-events.jsonl', import.meta.url), result.stdout);

// JSON extraction: strip fences, first balanced object
function extractJson(text) {
  let t = text.trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = t.indexOf('{');
  if (start === -1) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const ch = t[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) { try { return JSON.parse(t.slice(start, i + 1)); } catch (e) { return { __parseError: String(e) }; } } }
  }
  return null;
}

const draft = extractJson(rawText);
const errors = [];
let stops = [];
let validation = null;

function relationEdges(prev, cur) {
  // graph authoritative direct edges
  const has = (source, target, relation) => flowEdges.some((e) => e.source === source && e.target === target && e.relation === relation);
  if (has(prev, cur, 'calls')) return 'calls';
  if (has(cur, prev, 'calls')) return 'called_by';
  if (has(prev, cur, 'references')) return 'references';
  if (has(cur, prev, 'references')) return 'referenced_by';
  return null;
}

if (!draft) errors.push('no JSON object extracted');
else if (draft.__parseError) errors.push('JSON parse error: ' + draft.__parseError);
else {
  if (typeof draft.title !== 'string' || !draft.title.trim() || draft.title.length > 80) errors.push('title missing or too long');
  if (typeof draft.goal !== 'string' || !draft.goal.trim() || draft.goal.length > 200) errors.push('goal missing or too long');
  if (!Array.isArray(draft.stops)) errors.push('stops is not an array');
  else {
    if (draft.stops.length < 3 || draft.stops.length > 10) errors.push(`V3 stops length ${draft.stops.length} outside 3-10`);
    const seen = new Set();
    stops = draft.stops.map((s, i) => {
      const node = byId.get(s.nodeId);
      if (!s.nodeId || !allowedIds.has(s.nodeId)) errors.push(`V1 stop ${i}: nodeId not in offered set: ${s.nodeId}`);
      if (!node) errors.push(`V1 stop ${i}: nodeId not in graph: ${s.nodeId}`);
      if (seen.has(s.nodeId)) errors.push(`V2 stop ${i}: duplicate nodeId ${s.nodeId}`); seen.add(s.nodeId);
      if (!s.title || typeof s.title !== 'string' || s.title.length > 80) errors.push(`V7 stop ${i}: invalid title`);
      if (!s.why || typeof s.why !== 'string' || s.why.length > 400) errors.push(`V7/V8 stop ${i}: invalid why`);
      let pathOk = false, spanOk = false;
      if (node) {
        const abs = path.join(cwd, node.path);
        pathOk = fs.existsSync(abs);
        const m = /^L(\d+)-L?(\d+)$/.exec(node.span);
        if (!m) errors.push(`V4 stop ${i}: bad span ${node.span}`);
        else if (pathOk) {
          const all = fs.readFileSync(abs, 'utf8').split('\n');
          const a = Number(m[1]), b = Number(m[2]);
          spanOk = a >= 1 && a <= b && b <= all.length;
          if (!spanOk) errors.push(`V4 stop ${i}: span ${node.span} out of bounds (lines=${all.length})`);
        } else errors.push(`V4 stop ${i}: file missing ${node.path}`);
      }
      return { order: i, nodeId: s.nodeId, path: node?.path, span: node?.span, name: node?.name, kind: node?.kind, title: s.title, why: s.why, relationFromPrevious: s.relationFromPrevious ?? null, jumpNote: s.jumpNote, question: s.question, _declaredRelation: s.relationFromPrevious ?? null, _pathOk: pathOk, _spanOk: spanOk };
    });
    stops.forEach((s, i) => {
      if (i === 0) { if (s.relationFromPrevious !== null) errors.push('V5 stop 0 relation must be null'); return; }
      if (s.relationFromPrevious === null) { errors.push(`V5 stop ${i}: relation is null`); return; }
      const truth = relationEdges(stops[i - 1].nodeId, s.nodeId);
      if (truth) {
        s.relationFromPrevious = truth; // graph authoritative overwrite if mismatched
        s._reportNote = `edge exists: ${truth} (declared ${s._declaredRelation})`;
        if (s._declaredRelation !== truth && s._declaredRelation !== 'conceptual') s._normalized = true;
      } else {
        if (s._declaredRelation !== 'conceptual') errors.push(`V6 stop ${i}: relation ${s.relationFromPrevious} has no supporting edge`);
        if (!s.jumpNote || typeof s.jumpNote !== 'string' || s.jumpNote.length > 240) errors.push(`V6 stop ${i}: conceptual relation requires jumpNote (1-240 chars)`);
      }
      if (s.question) {
        const q = s.question;
        if (!q.prompt || q.prompt.length > 120) errors.push(`V8 stop ${i}: invalid question prompt`);
        if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4 || q.options.some(o => typeof o !== 'string' || !o.trim() || o.length > 120) || new Set(q.options.map(o => o.trim())).size !== q.options.length) errors.push(`V8 stop ${i}: invalid question options`);
        if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= (q.options?.length || 0)) errors.push(`V8 stop ${i}: invalid correctIndex`);
        if (!q.explanation || typeof q.explanation !== 'string' || q.explanation.length > 300) errors.push(`V8 stop ${i}: invalid explanation`);
      }
      if (i === stops.length - 1 && s.question) errors.push(`V8 stop ${i}: last stop must not have a question`);
    });
  }
}

validation = {
  code: result.code, signal: result.signal, elapsedMs: result.elapsedMs, firstByteMs: result.firstByteMs,
  sessionID, eventTypes: events.map(e => e.type), toolEvents,
  promptChars: prompt.length, allowedNodeCount: allowedIds.size,
  rawTextChars: rawText.length, draftTitle: draft?.title, draftGoal: draft?.goal,
  stopCount: stops.length,
  stops: stops.map(s => ({ order: s.order, nodeId: s.nodeId, path: s.path, span: s.span, name: s.name, kind: s.kind, title: s.title, declaredRelation: s._declaredRelation, relation: s.relationFromPrevious, jumpNote: s.jumpNote, reportNote: s._reportNote, normalized: s._normalized || false, hasQuestion: !!s.question, questionOptions: s.question?.options, correctIndex: s.question?.correctIndex })),
  errorCount: errors.length,
  errors,
};
fs.writeFileSync(new URL('./evidence/t6-summary.json', import.meta.url), JSON.stringify({ validation, draft }, null, 2));
console.log(JSON.stringify(validation, null, 2));
