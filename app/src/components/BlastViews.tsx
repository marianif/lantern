import type { BlastLeafModel, BlastRadiusModel, BlastScenario, LeafCandidate, RadiusNeighbor, ScenarioRow, TestHit } from '../model/blast';
import { formatNumber } from '../model/format';
import { Icon } from './Icon';
import { ProvChip } from './common';

type Severity = ScenarioRow['severity'];

function severityLabel(severity: Severity): string {
  if (severity === 'breaks') return 'breaks';
  if (severity === 'fails') return 'fails';
  return 'safe';
}

function neighborMeta(node: RadiusNeighbor): string {
  const fileName = node.path.split('/').pop() ?? node.path;
  return node.kind + ' · ' + fileName + (node.span ? ' ' + node.span : '');
}

function testMeta(test: TestHit): string {
  const fileName = test.path.split('/').pop() ?? test.path;
  return fileName + (test.span ? ' ' + test.span : '');
}

function NodeList({
  nodes,
  empty,
  onOpenFile,
  testRows = false,
}: {
  nodes: Array<RadiusNeighbor | TestHit>;
  empty: string;
  onOpenFile: (path: string) => void;
  testRows?: boolean;
}) {
  if (nodes.length === 0) return <div className="panel-empty blast-col-empty">{empty}</div>;
  return (
    <div className="blast-node-list">
      {nodes.map((node) => {
        const test = testRows && 'direct' in node ? node : null;
        return (
          <button
            type="button"
            className="blast-node-row"
            key={node.nodeId}
            onClick={() => onOpenFile(node.path)}
            title={`Open ${node.path} in Files`}
          >
            <span className="blast-node-main">
              <span className="blast-node-name">
                {node.name}
                {test && <span className={`tag ${test.direct ? 'blue' : 'neutral'}`}>{test.direct ? 'direct' : 'indirect'}</span>}
              </span>
              <span className="blast-node-sub">{test ? testMeta(test) : neighborMeta(node as RadiusNeighbor)}</span>
            </span>
            <Icon name="chevronRight" size={13} />
          </button>
        );
      })}
    </div>
  );
}

export function BlastSidebar({
  radius,
  scenarios,
  activeScenarioId,
  inScenario,
  leafCandidates,
  onOpenRadius,
  onOpenScenario,
  onSelectAnchor,
  onOpenFile,
}: {
  radius: BlastRadiusModel | null;
  scenarios: BlastScenario[];
  activeScenarioId: string | null;
  inScenario: boolean;
  leafCandidates: { total: number; nodes: LeafCandidate[] };
  onOpenRadius: () => void;
  onOpenScenario: (scenarioId: BlastScenario['id']) => void;
  onSelectAnchor: (nodeId: string) => void;
  onOpenFile: (path: string) => void;
}) {
  const callerCount = radius?.callers.length ?? 0;
  const calleeCount = radius?.callees.length ?? 0;
  if (!radius) {
    return (
      <div className="sidebar-inner" aria-label="Blast radius">
        <div className="side-head">
          <span className="side-title">Blast radius</span>
          <span className="side-count">—</span>
        </div>
        <div className="side-sub">no anchor selected</div>
        <div className="side-empty">
          Trace from a Stop step or choose Blast radius from the palette once a code map is loaded.
        </div>
      </div>
    );
  }
  const sideItem = (nodes: RadiusNeighbor[], empty: string) => {
    if (nodes.length === 0) return <div className="side-empty">{empty}</div>;
    return (
      <>
        {nodes.slice(0, 16).map((node) => (
          <button
            type="button"
            className="blast-side-node"
            key={node.nodeId}
            onClick={() => onOpenFile(node.path)}
            title={`${node.path} ${node.span} · open in Files`}
          >
            <span className="bsn-name">{node.name}</span>
            <span className="bsn-sub">{node.path.split('/').pop()} {node.span}</span>
          </button>
        ))}
        {nodes.length > 16 && <div className="side-empty">+{nodes.length - 16} more in the radius board</div>}
      </>
    );
  };
  return (
    <div className="sidebar-inner" aria-label="Blast radius">
      <div className="side-head">
        <span className="side-title">Blast radius</span>
        <span className="side-count">{callerCount} in · {calleeCount} out</span>
      </div>
      <div className="side-sub">{radius.anchor.partId} · {radius.anchor.name}</div>
      <div className="side-scroll">
        <button type="button" className={`side-link ${!inScenario ? 'active' : ''}`} onClick={onOpenRadius}>
          <Icon name="coverage" size={13} /> Radius overview
        </button>
        <div className="side-group">
          <div className="side-label">Break scenarios <span>3</span></div>
          {(Object.keys(SCENARIO_KEYS) as Array<BlastScenario['id']>).map((id) => {
            const scenario = scenarios.find((item) => item.id === id);
            return (
              <button
                key={id}
                type="button"
                className={`blast-side-scenario ${inScenario && activeScenarioId === id ? 'sel' : ''}`}
                onClick={() => onOpenScenario(id)}
              >
                <span className="bss-label">{scenario?.kind ?? id}</span>
                <span className="bss-count">{scenario?.rows.length ?? 0}</span>
              </button>
            );
          })}
        </div>
        <div className="side-group">
          <div className="side-label">Reaches this <span>{radius.callers.length}</span></div>
          {sideItem(radius.callers, 'No resolved direct callers.')}
        </div>
        {radius.indirectCallers.length > 0 && (
          <div className="side-group">
            <div className="side-label">One hop upstream <span>{radius.indirectCallers.length}</span></div>
            {sideItem(radius.indirectCallers, '')}
          </div>
        )}
        <div className="side-group">
          <div className="side-label">It relies on <span>{radius.callees.length}</span></div>
          {sideItem(radius.callees, 'No resolved callees.')}
        </div>
        <div className="side-group">
          <div className="side-label">Tests covering this <span>{radius.tests.length}</span></div>
          {radius.tests.length === 0 ? (
            <div className="side-empty">No test path resolves here. A gap, not proof of safety.</div>
          ) : (
            radius.tests.map((test) => (
              <button key={test.nodeId} type="button" className="blast-side-node" onClick={() => onOpenFile(test.path)}>
                <span className="bsn-name">{test.name}</span>
                <span className="bsn-sub">{test.direct ? 'direct' : 'indirect'} · {test.path.split('/').pop()}</span>
              </button>
            ))
          )}
        </div>
        <div className="side-group">
          <details className="blast-leaf-picker">
            <summary>Leaf check · {leafCandidates.total} zero-link</summary>
            <p className="side-empty">
              These symbols have 0 resolved callers, callees or tests in this snapshot. Open one to inspect the empty radius; no dead-code verdict.
            </p>
            {leafCandidates.nodes.map((node) => (
              <button
                key={node.nodeId}
                type="button"
                className={`blast-side-node ${radius.anchor.nodeId === node.nodeId ? 'sel' : ''}`}
                onClick={() => onSelectAnchor(node.nodeId)}
                title={`Inspect leaf ${node.name}`}
              >
                <span className="bsn-name">{node.name}</span>
                <span className="bsn-sub">{node.partId} · {node.path.split('/').pop()} {node.span}</span>
              </button>
            ))}
            {leafCandidates.total > leafCandidates.nodes.length && (
              <div className="side-empty">+{leafCandidates.total - leafCandidates.nodes.length} more zero-link symbols in this snapshot</div>
            )}
          </details>
        </div>
        {radius.flows.length > 0 && (
          <div className="side-group">
            <div className="side-label">Affected flows <span>{radius.flows.length}</span></div>
            {radius.flows.map((flow) => (
              <div className="blast-side-flow" key={flow.flowId}>
                <span className="bsn-name">{flow.title}</span>
                <span className="bsn-sub">{flow.stepCount} steps{flow.throughAnchor ? ' · passes through anchor' : ' · reaches anchor'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const SCENARIO_KEYS: Record<BlastScenario['id'], true> = {
  return_shape: true,
  request_contract: true,
  remove: true,
};

const SCENARIO_ORDER: BlastScenario['id'][] = ['return_shape', 'request_contract', 'remove'];

export function BlastRadiusView({
  radius,
  leaf,
  scenarios,
  onOpenScenario,
  onOpenFile,
  onOpenFlow,
}: {
  radius: BlastRadiusModel | null;
  leaf: BlastLeafModel | null;
  scenarios: BlastScenario[];
  onOpenScenario: (scenarioId: BlastScenario['id']) => void;
  onOpenFile: (path: string) => void;
  onOpenFlow: (flowId: string) => void;
}) {
  if (!radius) {
    return (
      <div className="stage-scroll blast-view">
        <div className="stage-header">
          <div>
            <div className="eyebrow"><span className="dot blue" /> Blast radius · Resolved graph</div>
            <h1>Blast radius</h1>
            <p className="stage-lede">Callers, callees, tests and what-if scenarios derived from resolved graph edges.</p>
          </div>
        </div>
        <div className="panel empty-card">
          <div className="empty-icon"><Icon name="coverage" size={22} /></div>
          <h2>No anchor selected</h2>
          <p>Open a Stop step and choose <b>Open blast radius</b>, or run Blast radius from the palette when a code map is loaded.</p>
        </div>
      </div>
    );
  }
  const isLeaf = leaf?.isLeaf === true;
  const leafNode = isLeaf ? radius : null;
  return (
    <div className="stage-scroll blast-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow"><span className="dot blue" /> Blast radius · Resolved graph</div>
          <h1>Blast radius of <span className="mono-inline">{radius.anchor.name}</span></h1>
          <p className="stage-lede">
            What reaches this symbol, what it relies on, and which tests or flows would be touched if its contract changed. No code is run.
          </p>
        </div>
        <div className="changes-head-tags">
          <ProvChip type="graph" />
          <ProvChip type="derived" />
          <span className="stamp-chip">graph <span>{radius.graphStamp || '—'}</span></span>
        </div>
      </div>

      <div className="panel blast-anchor-bar">
        <div className="blast-anchor-bar-main">
          <span className="tag neutral">{radius.anchor.kind}</span>
          <span className="mono blast-anchor-path">{radius.anchor.path}</span>
          <span className="range-chip">{radius.anchor.span || 'span unavailable'}</span>
          <span className="tag dim">{radius.anchor.partId}</span>
        </div>
        <button type="button" className="btn small secondary" onClick={() => onOpenFile(radius.anchor.path)}>
          <Icon name="files" size={13} /> Open anchor in Files
        </button>
      </div>
      {radius.anchor.signature && (
        <div className="blast-signature"><span className="minor-label">Signature</span><code>{radius.anchor.signature}</code></div>
      )}

      {isLeaf && leaf && leafNode ? (
        <section className="panel blast-leaf-panel" aria-labelledby="blast-leaf-heading">
          <div className="blast-leaf-grid">
            <div className="leaf-rings" aria-hidden="true">
              <span className="leaf-ring r1" />
              <span className="leaf-ring r2" />
              <span className="leaf-ring r3" />
              <span className="leaf-center">
                <b>0</b>
                <small>resolved links</small>
              </span>
            </div>
            <div className="blast-leaf-copy">
              <div className="eyebrow"><span className="dot gray" /> Nothing depends on this</div>
              <h2 id="blast-leaf-heading">{radius.anchor.name} has no resolved callers, callees or tests</h2>
              <p className="blast-leaf-message">{leaf.message}</p>
              <div className="leaf-meaning-grid">
                {leaf.meanings.map((meaning, index) => (
                  <div className="leaf-meaning-card" key={index}>
                    <span className="minor-label">{index === 0 ? 'Possibility 1' : index === 1 ? 'Possibility 2' : 'Possibility 3'}</span>
                    <b>{meaning.split(' — ')[0]}</b>
                    <p>{meaning.includes(' — ') ? meaning.split(' — ').slice(1).join(' — ') : meaning}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="info-strip single blast-leaf-strip">
            <div className="info-strip-item">
              <span className="info-icon"><Icon name="shield" size={14} /></span>
              <div>
                <b>Explicitly no dead-code verdict</b>
                <p>An empty radius is a reading prompt, not a conclusion. Dynamic dispatch, runtime wiring and unresolved imports stay unknown.</p>
              </div>
            </div>
            <div className="info-strip-item">
              <span className="info-icon"><Icon name="info" size={14} /></span>
              <div>
                <b>{radius.unresolvedEdges} unresolved edges in this graph</b>
                <p>{formatNumber(radius.otherNodes)} other nodes sit outside this radius. No runtime simulation was run.</p>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <>
          <div className="blast-board">
            <section className="panel blast-col" aria-labelledby="blast-reaches-heading">
              <div className="blast-col-head">
                <div>
                  <h2 id="blast-reaches-heading">Reaches this</h2>
                  <p>Resolved callers and references pointing at the anchor.</p>
                </div>
                <span className="incoming-badge">{radius.callers.length}</span>
              </div>
              <NodeList nodes={radius.callers} empty="No resolved direct callers point here." onOpenFile={onOpenFile} />
              {radius.indirectCallers.length > 0 && (
                <div className="blast-col-extra">
                  <div className="minor-label">One hop upstream · {radius.indirectCallers.length}</div>
                  <NodeList nodes={radius.indirectCallers} empty="" onOpenFile={onOpenFile} />
                </div>
              )}
            </section>

            <section className="panel blast-anchor-card" aria-label="Anchor symbol">
              <span className="eyebrow">Anchor symbol</span>
              <div className="blast-anchor-glyph"><Icon name="code" size={20} /></div>
              <h2 className="blast-anchor-name">{radius.anchor.name}</h2>
              <div className="blast-anchor-kind">{radius.anchor.kind} · {radius.anchor.partId}</div>
              <div className="blast-anchor-file mono">{radius.anchor.path}</div>
              <div className="blast-anchor-range">{radius.anchor.span || 'span unavailable'}</div>
              {radius.anchor.signature && <code className="blast-anchor-sig">{radius.anchor.signature}</code>}
              <div className="blast-anchor-stats">
                <div><b>{radius.callers.length}</b><span>callers</span></div>
                <div><b>{radius.callees.length}</b><span>callees</span></div>
                <div><b>{radius.tests.length}</b><span>tests</span></div>
                <div><b>{radius.indirectCallers.length}</b><span>indirect</span></div>
              </div>
              <button type="button" className="btn small secondary block" onClick={() => onOpenFile(radius.anchor.path)}>
                <Icon name="files" size={13} /> Open anchor in Files
              </button>
            </section>

            <section className="panel blast-col" aria-labelledby="blast-relies-heading">
              <div className="blast-col-head">
                <div>
                  <h2 id="blast-relies-heading">It relies on</h2>
                  <p>Resolved nodes the anchor calls or references.</p>
                </div>
                <span className="incoming-badge">{radius.callees.length}</span>
              </div>
              <NodeList nodes={radius.callees} empty="No resolved callees from this anchor." onOpenFile={onOpenFile} />
            </section>
          </div>

          <div className="blast-impact-grid">
            <section className="panel blast-impact-card">
              <div className="panel-head compact">
                <div>
                  <h2>If the signature changes</h2>
                  <p>Three derived what-if views. No runtime simulation.</p>
                </div>
              </div>
              <div className="blast-impact-copy">
                <b>{radius.callers.length} direct {radius.callers.length === 1 ? 'caller' : 'callers'} and {radius.tests.length} {radius.tests.length === 1 ? 'test' : 'tests'}</b>
                <p>may break if the return shape, request contract or the symbol itself changes. {radius.callees.length} {radius.callees.length === 1 ? 'callee stays' : 'callees stay'} outside the break row; dynamic call sites stay unknown.</p>
              </div>
              <div className="blast-impact-actions">
                {SCENARIO_ORDER.map((id) => {
                  const scenario = scenarios.find((item) => item.id === id);
                  return (
                    <button type="button" key={id} className="btn small secondary" onClick={() => onOpenScenario(id)}>
                      {id === 'return_shape' ? 'Return shape' : id === 'request_contract' ? 'Request & signature' : 'Remove'}
                      {scenario && <span className="btn-count">{scenario.rows.length}</span>}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="panel blast-impact-card">
              <div className="panel-head compact">
                <div>
                  <h2>Tests covering this</h2>
                  <p>Callers in test paths, direct or one hop upstream.</p>
                </div>
                <span className="tag dim">{radius.tests.length} {radius.tests.length === 1 ? 'test' : 'tests'}</span>
              </div>
              {radius.tests.length === 0 ? (
                <div className="panel-empty">No test caller resolves to this anchor. That is a gap in the resolved graph, not proof the change is safe.</div>
              ) : (
                <div className="blast-test-list">
                  {radius.tests.map((test) => (
                    <button type="button" key={test.nodeId} className="blast-node-row" onClick={() => onOpenFile(test.path)}>
                      <span className="blast-node-main">
                        <span className="blast-node-name">{test.name} <span className={`tag ${test.direct ? 'blue' : 'neutral'}`}>{test.direct ? 'direct' : 'indirect'}</span></span>
                        <span className="blast-node-sub">{testMeta(test)}</span>
                      </span>
                      <Icon name="chevronRight" size={13} />
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="panel blast-impact-card">
              <div className="panel-head compact">
                <div>
                  <h2>Affected flows</h2>
                  <p>Derived flows whose steps touch this radius.</p>
                </div>
                <span className="tag dim">{radius.flows.length} {radius.flows.length === 1 ? 'flow' : 'flows'}</span>
              </div>
              {radius.flows.length === 0 ? (
                <div className="panel-empty">No proposed flow passes through this radius in the current flow set. You can still trace from any caller above.</div>
              ) : (
                <div className="blast-flow-list">
                  {radius.flows.map((flow) => (
                    <button type="button" key={flow.flowId} className="blast-flow-row" onClick={() => onOpenFlow(flow.flowId)}>
                      <span className="blast-node-main">
                        <span className="blast-node-name">{flow.title}</span>
                        <span className="blast-node-sub">{flow.stepCount} steps · {flow.throughAnchor ? 'passes through anchor' : 'reaches anchor'}</span>
                      </span>
                      <Icon name="chevronRight" size={13} />
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="info-strip single">
            <div className="info-strip-item">
              <span className="info-icon"><Icon name="info" size={14} /></span>
              <div>
                <b>Not affected · {formatNumber(radius.otherNodes)} other graph nodes outside this radius</b>
                <p>Nodes not connected by a resolved calls, references or extends edge do not appear in this radius. That is scoped to the snapshot, not a safety guarantee.</p>
              </div>
            </div>
            <div className="info-strip-item">
              <span className="info-icon"><Icon name="shield" size={14} /></span>
              <div>
                <b>Uncertainty · {radius.unresolvedEdges} unresolved edges</b>
                <p>Dynamic dispatch, reflection and unresolved imports are unknown. Scenarios are derived from the resolved graph, never from a runtime simulation or a dead-code verdict.</p>
              </div>
            </div>
          </div>
        </>
      )}
      <p className="panel-note">
        Rule: {radius.rule}. Graph stamp {radius.graphStamp || 'unavailable'}.
      </p>
    </div>
  );
}

export function BlastScenarioView({
  radius,
  leaf,
  scenarios,
  scenario,
  onSelectScenario,
  onBackRadius,
  onOpenFile,
  onOpenFlow,
}: {
  radius: BlastRadiusModel | null;
  leaf: BlastLeafModel | null;
  scenarios: BlastScenario[];
  scenario: BlastScenario | null;
  onSelectScenario: (scenarioId: BlastScenario['id']) => void;
  onBackRadius: () => void;
  onOpenFile: (path: string) => void;
  onOpenFlow: (flowId: string) => void;
}) {
  if (!radius || !scenario) {
    return (
      <div className="stage-scroll blast-scenario-view">
        <div className="stage-header">
          <div>
            <div className="eyebrow"><span className="dot blue" /> Blast radius · Break scenario</div>
            <h1>Break scenarios</h1>
            <p className="stage-lede">What-if rows derived from resolved graph edges.</p>
          </div>
        </div>
        <div className="panel empty-card">
          <div className="empty-icon"><Icon name="alert" size={22} /></div>
          <h2>No scenario selected</h2>
          <p>Open a blast radius from a Stop step or the palette, then choose a scenario.</p>
          <div className="empty-actions"><button type="button" className="btn primary" onClick={onBackRadius}>Back to blast radius</button></div>
        </div>
      </div>
    );
  }
  const counts = { breaks: 0, fails: 0, safe: 0 };
  for (const row of scenario.rows) counts[row.severity] += 1;
  const isLeaf = leaf?.isLeaf === true;
  return (
    <div className="stage-scroll blast-scenario-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow"><span className="dot blue" /> Blast radius · Break scenario</div>
          <h1>{scenario.title}</h1>
          <p className="stage-lede">{scenario.description}</p>
        </div>
        <div className="changes-head-tags">
          <ProvChip type="graph" />
          <ProvChip type="derived" />
          <button type="button" className="btn small secondary" onClick={onBackRadius}>
            <Icon name="arrowRight" size={13} className="flip-x" /> Blast radius
          </button>
        </div>
      </div>

      <div className="panel blast-anchor-bar">
        <div className="blast-anchor-bar-main">
          <span className="tag neutral">{radius.anchor.kind}</span>
          <span className="mono blast-anchor-path">{radius.anchor.name}</span>
          <span className="mono blast-anchor-path blast-anchor-muted">{radius.anchor.path}</span>
          <span className="range-chip">{radius.anchor.span || 'span unavailable'}</span>
        </div>
        <span className="tag dim">{radius.anchor.partId}</span>
      </div>

      <div className="scenario-seg" role="tablist" aria-label="Break scenarios">
        {SCENARIO_ORDER.map((id) => {
          const item = scenarios.find((candidate) => candidate.id === id);
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={scenario.id === id}
              className={`scenario-seg-btn ${scenario.id === id ? 'active' : ''}`}
              onClick={() => onSelectScenario(id)}
            >
              <span>{item?.kind ?? id}</span>
              <em>{item?.rows.length ?? 0}</em>
            </button>
          );
        })}
      </div>

      <div className="scenario-summary-row">
        <div className="scenario-count breaks"><b>{counts.breaks}</b><span>breaks</span></div>
        <div className="scenario-count fails"><b>{counts.fails}</b><span>fails</span></div>
        <div className="scenario-count safe"><b>{counts.safe}</b><span>safe</span></div>
        <div className="scenario-summary-note">
          Derived from resolved <code>calls</code>, <code>references</code> and <code>extends</code> edges at this anchor. {isLeaf ? 'This anchor has no resolved links, so no rows are derived. That is not a dead-code verdict.' : 'Rows are what-if guidance, not a prediction from running the code.'}
        </div>
      </div>

      <section className="panel scenario-rows-panel" aria-label={`${scenario.title} impact rows`}>
        <div className="panel-head compact">
          <div>
            <h2>What could be affected</h2>
            <p>Every row is an anchor, a role and the derived reason. Select a row to open its file read-only.</p>
          </div>
          <span className="tag neutral">{scenario.rows.length} {scenario.rows.length === 1 ? 'row' : 'rows'}</span>
        </div>
        {scenario.rows.length === 0 ? (
          <div className="scenario-empty">
            <div className="empty-icon"><Icon name="coverage" size={22} /></div>
            <h3>{isLeaf ? 'Empty radius — nothing resolves here' : 'No resolved impact rows for this scenario'}</h3>
            <p>
              {isLeaf
                ? 'No callers, callees or tests resolve to or from this anchor in the current graph. Dynamic dispatch, unresolved imports and runtime wiring stay unknown. Lantern draws no dead-code verdict.'
                : 'The current resolved graph yields no rows for this what-if. That is not proof the change is safe; dynamic call sites and unresolved edges stay unknown.'}
            </p>
          </div>
        ) : (
          <div className="scenario-row-list">
            {scenario.rows.map((row) => (
              <button type="button" className={`scenario-row sev-${row.severity}`} key={`${row.role}:${row.nodeId}`} onClick={() => onOpenFile(row.path)} title={`Open ${row.path} in Files`}>
                <span className={`sev-tag sev-${row.severity}`}>{severityLabel(row.severity)}</span>
                <span className="scenario-row-main">
                  <span className="scenario-row-name">{row.name} <em>{row.role}</em></span>
                  <span className="scenario-row-path mono">{row.path} {row.span}</span>
                  <span className="scenario-row-reason">{row.reason}</span>
                </span>
                <Icon name="chevronRight" size={13} />
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="panel flow-impact-panel">
        <div className="panel-head compact">
          <div>
            <h2>Affected flow strip</h2>
            <p>Derived flows whose steps fall within this radius.</p>
          </div>
          <span className="tag dim">{scenario.affectedFlowIds.length} {scenario.affectedFlowIds.length === 1 ? 'flow' : 'flows'}</span>
        </div>
        {radius.flows.length === 0 ? (
          <div className="panel-empty">No proposed flow passes through this radius. Open a file in Files and use Open flow from a symbol to inspect a custom path.</div>
        ) : (
          <div className="flow-strip">
            {radius.flows.map((flow) => (
              <button type="button" key={flow.flowId} className="flow-strip-chip" onClick={() => onOpenFlow(flow.flowId)} title="Open this flow">
                <span className="flow-strip-dot" />
                <span className="flow-strip-main">
                  <b>{flow.title}</b>
                  <em>{flow.stepCount} steps · {flow.throughAnchor ? 'passes through anchor' : 'reaches anchor'}</em>
                </span>
                <Icon name="arrowRight" size={12} />
              </button>
            ))}
          </div>
        )}
      </section>

      <p className="panel-note">
        No code is executed for this scenario. A clean or empty scenario proves only what the resolved graph records; dynamic dispatch, runtime wiring and unresolved imports remain unknown. There is no dead-code verdict.
      </p>
    </div>
  );
}

export function BlastInspector({
  radius,
  leaf,
  scenarios,
  mode,
  activeScenario,
  onOpenScenario,
  onBackRadius,
  onOpenFile,
}: {
  radius: BlastRadiusModel | null;
  leaf: BlastLeafModel | null;
  scenarios: BlastScenario[];
  mode: 'radius' | 'scenario';
  activeScenario: BlastScenario | null;
  onOpenScenario: (scenarioId: BlastScenario['id']) => void;
  onBackRadius: () => void;
  onOpenFile: (path: string) => void;
}) {
  if (!radius) {
    return (
      <aside className="inspector" aria-label="Blast radius inspector">
        <div className="insp-head">
          <span className="eyebrow">Object · Blast radius</span>
          <div className="prov-row"><ProvChip type="graph" /><ProvChip type="derived" /></div>
        </div>
        <h2 className="insp-title">Blast radius</h2>
        <div className="insp-empty">
          <p>No anchor selected. Open a Stop step and choose blast radius, or pick the palette destination once a code map is loaded.</p>
        </div>
      </aside>
    );
  }
  const isLeaf = leaf?.isLeaf === true;
  const scenarioCounts = activeScenario
    ? activeScenario.rows.reduce(
        (acc, row) => {
          acc[row.severity] += 1;
          return acc;
        },
        { breaks: 0, fails: 0, safe: 0 },
      )
    : { breaks: 0, fails: 0, safe: 0 };
  return (
    <aside className="inspector" aria-label="Blast radius inspector">
      <div className="insp-head">
        <span className="eyebrow">{mode === 'scenario' ? 'Object · Scenario' : 'Object · Blast radius'}</span>
        <div className="prov-row"><ProvChip type="graph" /><ProvChip type="derived" /></div>
      </div>
      <h2 className="insp-title mono">{radius.anchor.name}</h2>
      <div className="insp-path">{radius.anchor.path} · {radius.anchor.span || 'span unavailable'}</div>

      <div className="claim">
        {isLeaf ? (
          <>
            <p><b>Nothing resolves to or from this anchor.</b> {leaf?.message}</p>
            <small>empty radius · 0 callers, 0 callees, 0 tests · no dead-code verdict</small>
          </>
        ) : mode === 'scenario' && activeScenario ? (
          <>
            <p>
              <b>{activeScenario.title}.</b> {scenarioCounts.breaks} rows break, {scenarioCounts.fails} may fail, {scenarioCounts.safe} stay safe.
            </p>
            <small>{activeScenario.description}</small>
          </>
        ) : (
          <>
            <p>
              <b>If this signature changes,</b> {radius.callers.length} direct {radius.callers.length === 1 ? 'caller' : 'callers'} and {radius.tests.length} {radius.tests.length === 1 ? 'test' : 'tests'} could break; {radius.callees.length} {radius.callees.length === 1 ? 'callee stays' : 'callees stay'} safe.
            </p>
            <small>derived from resolved calls/references/extends edges · no runtime simulation</small>
          </>
        )}
      </div>

      {mode === 'scenario' && activeScenario ? (
        <div className="facts-grid">
          <div className="fact"><span>Breaks</span><b>{scenarioCounts.breaks}</b></div>
          <div className="fact"><span>Fails</span><b>{scenarioCounts.fails}</b></div>
          <div className="fact"><span>Safe</span><b>{scenarioCounts.safe}</b></div>
          <div className="fact"><span>Affected flows</span><b>{activeScenario.affectedFlowIds.length}</b></div>
        </div>
      ) : (
        <div className="facts-grid">
          <div className="fact"><span>Callers</span><b>{radius.callers.length}</b></div>
          <div className="fact"><span>Callees</span><b>{radius.callees.length}</b></div>
          <div className="fact"><span>Tests</span><b>{radius.tests.length}</b></div>
          <div className="fact"><span>Indirect callers</span><b>{radius.indirectCallers.length}</b></div>
        </div>
      )}

      {!isLeaf && mode === 'radius' && (
        <section className="insp-section">
          <div className="insp-section-head"><h3>If this signature changes</h3><span className="minor-count">what-if</span></div>
          <div className="depends-card">
            <div className="blast-insp-claim-list">
              <span><b>{radius.callers.length}</b> direct callers could break</span>
              <span><b>{radius.indirectCallers.length}</b> indirect callers one hop upstream could fail</span>
              <span><b>{radius.tests.length}</b> tests could fail</span>
              <span><b>{radius.callees.length}</b> callees stay safe</span>
            </div>
          </div>
          <div className="action-stack blast-insp-scenarios">
            {SCENARIO_ORDER.map((id) => {
              const scenario = scenarios.find((item) => item.id === id);
              return (
                <button type="button" key={id} className="btn small secondary block" onClick={() => onOpenScenario(id)}>
                  {scenario?.title ?? id}
                  <Icon name="chevronRight" size={13} />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {isLeaf && (
        <section className="insp-section">
          <div className="insp-section-head"><h3>Possible meanings</h3><span className="minor-count">no verdict</span></div>
          <div className="depends-card">
            <div className="blast-insp-claim-list">
              <span><b>Leaf helper</b> — dynamic callers may exist</span>
              <span><b>New code</b> — not referenced by this snapshot yet</span>
              <span><b>Dead candidate</b> — worth reading, never a conclusion</span>
            </div>
          </div>
        </section>
      )}

      <section className="insp-section">
        <div className="insp-section-head"><h3>Uncertainty</h3><span className="minor-count">scoped</span></div>
        <p className="minor-empty">
          No runtime simulation was run. {radius.unresolvedEdges} unresolved graph edges and dynamic call sites stay unknown. This is not a dead-code verdict.
        </p>
      </section>

      <section className="insp-section">
        <div className="action-stack">
          <button type="button" className="btn secondary block" onClick={() => onOpenFile(radius.anchor.path)}>
            <Icon name="files" size={14} /> Open anchor in Files
          </button>
          {mode === 'scenario' && (
            <button type="button" className="btn secondary block" onClick={onBackRadius}>
              <Icon name="arrowRight" size={13} className="flip-x" /> Back to blast radius
            </button>
          )}
        </div>
      </section>
    </aside>
  );
}
