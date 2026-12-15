import fs from 'node:fs';
import path from 'node:path';

const root = '/Users/marianif/Developer/trackly-expense-tracker';
const graph = JSON.parse(fs.readFileSync(path.join(root, '.trail/cache/.graph/wiring.json'), 'utf8'));
const map = JSON.parse(fs.readFileSync(new URL('./evidence/map.json', import.meta.url), 'utf8'));
const byId = new Map(graph.nodes.map((n) => [n.id, n]));
const flowEdges = graph.edges.filter((e) => e.relation === 'calls' || e.relation === 'references');
const outgoing = new Map(), incoming = new Map();
for (const e of flowEdges) {
  if (!outgoing.has(e.source)) outgoing.set(e.source, []);
  outgoing.get(e.source).push(e);
  if (!incoming.has(e.target)) incoming.set(e.target, []);
  incoming.get(e.target).push(e);
}
const lines = new Map();
function nodeLine(n) {
  if (!lines.has(n.id)) {
    const sig = (n.signature || '').replace(/\s+/g, ' ').slice(0, 120);
    lines.set(n.id, `${n.id} | ${n.kind} | ${n.name} | ${n.path}:${n.span} | ${sig}`);
  }
  return lines.get(n.id);
}
const isModelish = (n) => {
  if (!['interface', 'type', 'class', 'struct', 'enum'].includes(n.kind)) return false;
  return /model|entity|schema|store|db|expense|wallet|category|type|rule/i.test(n.name + ' ' + n.path) || /(^|\/)(models?|entities|types?|schema)\//.test(n.path);
};
const isEntryish = (n) => {
  if (n.kind === 'file') return false;
  return /(route|handler|screen|command|main|index|entry|page|thunk|hook|use[A-Z]|Provider|Screen|Page)/i.test(n.name + ' ' + n.path) || (incoming.get(n.id)?.length || 0) >= 5;
};
const degree = (id) => (outgoing.get(id)?.length || 0) + (incoming.get(id)?.length || 0);

// resolve node by pointer from ask hits
const ask = JSON.parse(fs.readFileSync(new URL('./evidence/ask.json', import.meta.url), 'utf8'));
const pointerToNode = (pointer) => {
  const m = /^(.*):(L\d+-L?\d+)$/.exec(pointer);
  if (!m) return null;
  return graph.nodes.find((n) => n.path === m[1] && n.span === m[2]) || null;
};
const askSeeds = (ask.hits || []).map((h) => pointerToNode(h.pointer)).filter(Boolean).map((n) => ({ id: n.id, name: n.name, kind: n.kind, span: n.span }));

// ---- Proposal context ----
const hubs = [...graph.nodes].sort((a, b) => degree(b.id) - degree(a.id)).slice(0, 30);
const entry = graph.nodes.filter(isEntryish).sort((a, b) => degree(b.id) - degree(a.id)).slice(0, 40);
const models = graph.nodes.filter(isModelish).sort((a, b) => degree(b.id) - degree(a.id)).slice(0, 40);

let proposal = `Repository: trackly-expense-tracker\nGraph: ${graph.meta.nodeCount} nodes, ${graph.meta.edgeCount} edges, languages: ${graph.meta.languages.join(', ')}\n`;
proposal += `\n## Map (scopes/dirs/hubs)\n`;
const mapTrim = { totals: map.totals, scopes: (map.scopes || []).map((s) => ({ scope: s.scope, dirs: (s.dirs || []).slice(0, 8).map((d) => ({ path: d.path, files: d.files, symbols: d.symbols, hubs: (d.hubs || []).slice(0, 3).map((h) => h.name) })) })), hotspots: (map.hotspots || []).slice(0, 15) };
proposal += JSON.stringify(mapTrim).slice(0, 5000) + '\n';
proposal += `\n## Candidate entrypoints\n` + entry.map(nodeLine).join('\n') + '\n';
proposal += `\n## Model-ish nodes\n` + models.map(nodeLine).join('\n') + '\n';
proposal += `\n## Hubs\n` + hubs.map(nodeLine).join('\n') + '\n';
proposal += `\n## Seed hits for goal "how is an expense saved"\n` + askSeeds.map((s) => `${s.id} | ${s.kind} | ${s.span}`).join('\n') + '\n';
if (proposal.length > 24000) proposal = proposal.slice(0, 23800) + '\n…(truncated)\n';

// ---- Tour slice ----
function bfsSlice(seedId, maxHops = 3, cap = 200) {
  const dist = new Map([[seedId, 0]]);
  let frontier = [seedId];
  for (let hop = 1; hop <= maxHops; hop++) {
    const next = [];
    for (const id of frontier) {
      const neighbors = [...(outgoing.get(id) || []).map((e) => e.target), ...(incoming.get(id) || []).map((e) => e.source)];
      for (const nb of neighbors) {
        if (!byId.has(nb) || dist.has(nb)) continue;
        dist.set(nb, hop);
        next.push(nb);
      }
    }
    frontier = next;
  }
  const nodes = [...dist.keys()].map((id) => byId.get(id));
  nodes.sort((a, b) => (dist.get(a.id) - dist.get(b.id)) || (degree(b.id) - degree(a.id)));
  return { nodes: nodes.slice(0, cap), totalReached: nodes.length, dist };
}
function excerptFor(n) {
  const abs = path.join(root, n.path);
  if (!fs.existsSync(abs)) return '';
  const m = /^L(\d+)-L?(\d+)$/.exec(n.span);
  if (!m) return '';
  const all = fs.readFileSync(abs, 'utf8').split('\n');
  const start = Number(m[1]), end = Math.min(Number(m[2]), all.length);
  const slice = all.slice(start - 1, Math.min(end, start - 1 + 80));
  return slice.join('\n') + (end - start + 1 > 80 ? '\n…' : '');
}
function buildSlice(seedId) {
  const { nodes, totalReached } = bfsSlice(seedId);
  const ids = new Set(nodes.map((n) => n.id));
  const sliceModels = graph.nodes.filter((n) => isModelish(n) && (ids.has(n.id) || [...ids].some((id) => id.startsWith(n.path + '#')))).slice(0, 20);
  const excl = new Set();
  for (const n of [...nodes]) {
    if (n.kind === 'file') { excl.add(n.id); continue; }
  }
  let text = `Seed: ${seedId}\nAllowed node ids (${nodes.length}):\n` + nodes.map(nodeLine).join('\n') + '\n';
  if (sliceModels.length) text += `\nModel-ish nodes:\n` + sliceModels.map(nodeLine).join('\n') + '\n';
  const top = nodes.filter((n) => n.kind !== 'file').slice(0, 12);
  text += `\n## Source excerpts\n`;
  for (const n of top) text += `\n### ${n.id} (${n.span})\n\`\`\`\n${excerptFor(n)}\n\`\`\`\n`;
  return { text, count: nodes.length, totalReached, modelCount: sliceModels.length, excerptCount: top.length };
}

const seedCandidates = ['src/store/tracklyThunks.ts#addExpenseThunk', 'src/components/organisms/use-add-expense.ts#useAddExpense', 'src/store/trackly.tsx#useTrackly', ...askSeeds.slice(0, 3).map((s) => s.id)];
const slices = [];
for (const seed of [...new Set(seedCandidates)]) {
  if (!byId.has(seed)) continue;
  const s = buildSlice(seed);
  const neighbors = [...(outgoing.get(seed) || []).map((e) => e.target), ...(incoming.get(seed) || []).map((e) => e.source)];
  slices.push({ seed, isSeed: true, sliceChars: s.text.length, nodeCount: s.count, totalReachedIn3Hops: s.totalReached, modelCount: s.modelCount, excerptCount: s.excerptCount, degree: degree(seed), neighbors: neighbors.slice(0, 12) });
}
const chosen = slices.find((s) => s.seed === 'src/store/tracklyThunks.ts#addExpenseThunk');
const sliceEnabled = slices.reduce((a, b) => (b.degree > a.degree ? b : a));
const chosenSlice = buildSlice(sliceEnabled.seed);
fs.writeFileSync(new URL('./evidence/t5-slice.txt', import.meta.url), chosenSlice.text);
fs.writeFileSync(new URL('./evidence/t5-proposal-context.txt', import.meta.url), proposal);

const out = {
  proposalContextChars: proposal.length,
  proposalBudget: 24000,
  counts: { hubs: hubs.length, entrypoints: entry.length, modelish: models.length, askSeeds: askSeeds.length },
  askSeeds,
  slices,
  chosenSeed: sliceEnabled.seed,
  chosenSliceChars: chosenSlice.text.length,
  chosenSliceBudget: 32000,
  withinBudget: proposal.length <= 24000 && chosenSlice.text.length <= 32000,
};
fs.writeFileSync(new URL('./evidence/t5-summary.json', import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
