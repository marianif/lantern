import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = '/Users/marianif/Developer/trackly-expense-tracker';
const wiringPath = path.join(root, '.trail/cache/.graph/wiring.json');
const raw = fs.readFileSync(wiringPath);
const graph = JSON.parse(raw.toString('utf8'));

const kinds = {};
const relations = {};
const confidence = {};
for (const n of graph.nodes) kinds[n.kind] = (kinds[n.kind] || 0) + 1;
for (const e of graph.edges) {
  relations[e.relation] = (relations[e.relation] || 0) + 1;
  confidence[e.confidence] = (confidence[e.confidence] || 0) + 1;
}

const spanRe = /^L(\d+)-L?(\d+)$/;
const lineCountCache = new Map();
function lineCount(rel) {
  if (!lineCountCache.has(rel)) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) { lineCountCache.set(rel, -1); return -1; }
    const text = fs.readFileSync(abs, 'utf8');
    const n = text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length;
    lineCountCache.set(rel, Math.max(1, n));
  }
  return lineCountCache.get(rel);
}

let badSpan = 0, outOfRange = 0, missingFile = 0, badRange = 0;
const spanSamplesBad = [];
for (const n of graph.nodes) {
  const m = spanRe.exec(n.span || '');
  if (!m) { badSpan++; if (spanSamplesBad.length < 5) spanSamplesBad.push({ id: n.id, span: n.span }); continue; }
  const a = Number(m[1]), b = Number(m[2]);
  if (!(a >= 1 && a <= b)) badRange++;
  const lc = lineCount(n.path);
  if (lc === -1) missingFile++;
  else if (b > lc || a > lc) outOfRange++;
}

const stamp = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
const map = JSON.parse(fs.readFileSync(new URL('./evidence/map.json', import.meta.url), 'utf8'));
const ask = JSON.parse(fs.readFileSync(new URL('./evidence/ask.json', import.meta.url), 'utf8'));

const summary = {
  root,
  wiringPath,
  wiringBytes: raw.length,
  graphStamp: stamp,
  meta: graph.meta,
  nodeKinds: kinds,
  edgeRelations: relations,
  edgeConfidence: confidence,
  nodeSpanValidation: { total: graph.nodes.length, badSpan, badRange, missingFile, outOfRange, badSamples: spanSamplesBad },
  mapShape: { topKeys: Object.keys(map), totals: map.totals, scopeCount: map.scopes?.length, firstScopeKeys: Object.keys(map.scopes?.[0] || {}), firstScopeDirs: map.scopes?.[0]?.dirs?.length },
  askShape: { keys: Object.keys(ask), mode: ask.mode, hitCount: ask.hits?.length, firstHitKeys: Object.keys(ask.hits?.[0] || {}), hitKinds: [...new Set((ask.hits || []).map(h => h.kind))], pointerFormat: ask.hits?.[0]?.pointer },
  summaryState: Object.values(graph.nodes.reduce((acc, n) => { acc[n.summary_state] = (acc[n.summary_state] || 0) + 1; return acc; }, {})),
};
fs.writeFileSync(new URL('./evidence/t1-summary.json', import.meta.url), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
