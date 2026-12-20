import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CodeMapStatus } from '../types';
import { formatNumber } from '../model/format';
import type { SystemAreasModel } from '../model/areas';
import { buildFileGroups } from '../model/files';
import { partIdForPath } from '../model/support';
import { stepSpanLabel, type FlowProposal } from '../model/flow';
import { Icon } from './Icon';

export function SystemSidebar({
  model,
  repoName,
  status,
  selectedAreaId,
  showSupport,
  areaCoverage = null,
  onSelectArea,
}: {
  model: SystemAreasModel;
  repoName: string;
  status: CodeMapStatus;
  selectedAreaId: string | null;
  showSupport: boolean;
  areaCoverage?: Record<string, string> | null;
  onSelectArea: (areaId: string) => void;
}) {
  const visibleAreas = model.areas.filter((area) => showSupport || area.kind !== 'support');
  const roles = model.roles.filter((role) => visibleAreas.some((area) => area.role === role));
  return (
    <div className="sidebar-inner" aria-label="System areas">
      <div className="side-head">
        <span className="side-title">System</span>
        <span className="side-count">{visibleAreas.length} areas</span>
      </div>
      <div className="side-sub">
        {repoName} · {status === 'in_sync' ? 'in sync' : status}
      </div>
      <div className="side-scroll">
        {roles.map((role) => {
          const areas = visibleAreas.filter((area) => area.role === role);
          return (
            <div className="side-group" key={role}>
              <div className="side-label">
                {role}
                {role === 'Support' && <span>outside the map</span>}
              </div>
              {areas.map((area) => (
                <button
                  key={area.id}
                  type="button"
                  className={`side-part ${selectedAreaId === area.id ? 'sel' : ''} ${area.kind === 'support' ? 'dim' : ''}`}
                  onClick={() => onSelectArea(area.id)}
                  aria-current={selectedAreaId === area.id ? 'true' : undefined}
                  title={`${area.name} · ${area.role} · ${area.stats.files} files · ${area.stats.nodes} nodes`}
                >
                  <span className={`dot ${area.kind === 'support' ? 'gray' : 'blue'}`} />
                  <span className="sp-name">{area.name}</span>
                  {areaCoverage && areaCoverage[area.id] && (
                    <span
                      className={`cov-mini cov-${areaCoverage[area.id]}`}
                      title={`Coverage · ${areaCoverage[area.id].replace('_', ' ')}`}
                    />
                  )}
                  <span className="sp-count">{area.stats.files}</span>
                </button>
              ))}
            </div>
          );
        })}
        {visibleAreas.length === 0 && <div className="side-empty">No readable areas in this code map.</div>}
        {!showSupport && model.areas.some((area) => area.kind === 'support') && (
          <div className="side-empty">
            Support folders (tests, scripts) are hidden. Enable them in Settings → Reading.
          </div>
        )}
      </div>
    </div>
  );
}

export function FilesSidebar({
  repoFiles,
  activePath,
  showSupport,
  onOpenFile,
}: {
  repoFiles: string[];
  activePath: string | null;
  showSupport: boolean;
  onOpenFile: (filePath: string) => void;
}) {
  const groups = useMemo(() => buildFileGroups(repoFiles, showSupport), [repoFiles, showSupport]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!activePath) return;
    const groupId = partIdForPath(activePath);
    setExpanded((current) => {
      if (current.has(groupId)) return current;
      const next = new Set(current);
      next.add(groupId);
      return next;
    });
  }, [activePath]);

  const toggle = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  let supportHeaderShown = false;
  const rows: ReactNode[] = [];
  for (const group of groups) {
    if (group.isSupport && !supportHeaderShown) {
      supportHeaderShown = true;
      rows.push(
        <div className="side-label support-label" key="support-label">
          Support <span>tests &amp; scripts · read only</span>
        </div>,
      );
    }
    const open = expanded.has(group.id);
    rows.push(
      <div className="tree-group" key={group.id}>
        <button
          type="button"
          className={`tree-dir ${group.isSupport ? 'dim' : ''}`}
          onClick={() => toggle(group.id)}
          aria-expanded={open}
        >
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={13} />
          <Icon name="folder" size={14} />
          <span className="td-name">{group.label}</span>
          <span className="td-count">{group.files.length}</span>
        </button>
        {open && (
          <div className="tree-files">
            {group.files.map((file) => (
              <button
                key={file.path}
                type="button"
                className={`side-tree-file ${activePath === file.path ? 'sel' : ''} ${group.isSupport ? 'dim' : ''}`}
                onClick={() => onOpenFile(file.path)}
                title={file.path}
                aria-current={activePath === file.path ? 'true' : undefined}
              >
                <Icon name="fileText" size={12} />
                <span className="tf-text">
                  {file.relative && <span className="tf-dir">{file.relative}/</span>}
                  <span className="tf-name">{file.name}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>,
    );
  }

  return (
    <div className="sidebar-inner" aria-label="Files tree">
      <div className="side-head">
        <span className="side-title">Files</span>
        <span className="side-count">{formatNumber(repoFiles.length)} files</span>
      </div>
      <div className="side-sub">Read-only · local repository</div>
      <div className="side-scroll">
        {rows.length === 0 ? <div className="side-empty">No readable text files found in this repository.</div> : rows}
      </div>
    </div>
  );
}

export function FlowSidebar({
  flows,
  activeFlowId,
  selectedStepIndex,
  inStop,
  onSelectFlow,
  onSelectStep,
}: {
  flows: FlowProposal[];
  activeFlowId: string | null;
  selectedStepIndex: number;
  inStop: boolean;
  onSelectFlow: (flowId: string) => void;
  onSelectStep: (stepIndex: number) => void;
}) {
  const activeFlow = flows.find((flow) => flow.id === activeFlowId) ?? flows[0] ?? null;
  const userFlows = flows.filter((flow) => flow.source === 'user');
  const proposals = flows.filter((flow) => flow.source === 'proposal');

  const renderFlowButton = (flow: FlowProposal) => (
    <button
      key={flow.id}
      type="button"
      className={`flow-side-item ${activeFlow?.id === flow.id ? 'sel' : ''}`}
      onClick={() => onSelectFlow(flow.id)}
      title={flow.goal}
    >
      <span className="fsi-title">{flow.title}</span>
      <span className="fsi-meta">
        {flow.steps.length} steps · {flow.partIds.length} parts
      </span>
    </button>
  );

  return (
    <div className="sidebar-inner" aria-label="Flow list">
      <div className="side-head">
        <span className="side-title">Flow</span>
        <span className="side-count">{flows.length} flows</span>
      </div>
      <div className="side-sub">One flow · four lenses · same steps</div>
      <div className="side-scroll">
        {flows.length === 0 && (
          <div className="side-empty">
            No root callable with a resolved outgoing call exists in this code map. Open a file in Files and use Open flow
            to trace from a symbol, or refresh the code map.
          </div>
        )}
        {userFlows.length > 0 && (
          <div className="side-group">
            <div className="side-label">Traced from symbol</div>
            {userFlows.map(renderFlowButton)}
          </div>
        )}
        {proposals.length > 0 && (
          <div className="side-group">
            <div className="side-label">
              Proposals <span>derived</span>
            </div>
            {proposals.map(renderFlowButton)}
          </div>
        )}
        {activeFlow && (
          <div className="side-group flow-steps-group">
            <div className="side-label">
              Steps <span>{activeFlow.steps.length}</span>
            </div>
            {activeFlow.steps.map((step) => (
              <button
                key={step.nodeId}
                type="button"
                className={`flow-side-step ${inStop && selectedStepIndex === step.index ? 'sel' : ''}`}
                onClick={() => onSelectStep(step.index)}
                title={`${step.path} ${stepSpanLabel(step)}`}
              >
                <span className="fss-num">{step.order < 10 ? `0${step.order}` : step.order}</span>
                <span className="fss-main">
                  <span className="fss-name">{step.name}</span>
                  <span className="fss-meta">
                    {step.fileBase} · {stepSpanLabel(step)}
                  </span>
                </span>
                <Icon name="chevronRight" size={12} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
