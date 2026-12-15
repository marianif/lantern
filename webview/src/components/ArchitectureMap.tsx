import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import type { ArchitectureMap as ArchitectureMapData } from "../../../src/shared/messages";
import type { Tour } from "../../../src/shared/schema";
import { layoutArchitectureMap, type ArchitectureLayout } from "../graphLayout";

export const RELATION_LABEL: Record<string, string> = {
  calls: "calls",
  called_by: "is called by",
  references: "references",
  referenced_by: "is referenced by",
  conceptual: "conceptual jump",
};

const MIN_SCALE = 0.35;
const MAX_SCALE = 1.6;

function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

function computeFit(layout: ArchitectureLayout, vw: number, vh: number) {
  const scale = clampScale(Math.min((vw - 24) / layout.width, (vh - 24) / layout.height));
  return {
    scale,
    x: (vw - layout.width * scale) / 2,
    y: (vh - layout.height * scale) / 2,
  };
}

function computeFocus(layout: ArchitectureLayout, currentStop: number, vw: number, vh: number, expanded: boolean) {
  const node = layout.nodes.find((item) => item.stopIndex === currentStop);
  if (!node) return computeFit(layout, vw, vh);
  const scale = expanded ? 1 : 0.95;
  return {
    scale,
    x: vw / 2 - (node.x + node.width / 2) * scale,
    y: vh / 2 - (node.y + node.height / 2) * scale,
  };
}

export function ArchitectureMap({
  map,
  tour,
  currentStop,
  visited,
  expanded,
  onToggleExpand,
  onSelectStop,
  onOpenInFile,
}: {
  map: ArchitectureMapData;
  tour: Tour;
  currentStop: number;
  visited: number[];
  expanded: boolean;
  onToggleExpand: () => void;
  onSelectStop: (stopIndex: number) => void;
  onOpenInFile: (path: string, span: string) => void;
}) {
  const layout = useMemo(() => layoutArchitectureMap(map), [map]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; camX: number; camY: number } | null>(null);
  const [camera, setCamera] = useState({ x: 0, y: 0, scale: 1 });
  const [dragging, setDragging] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const width = element.clientWidth;
    const height = element.clientHeight;
    if (!width || !height) return;
    setCamera(expanded ? computeFit(layout, width, height) : computeFocus(layout, currentStop, width, height, expanded));
  }, [expanded, currentStop, layout]);

  const focusView = () => {
    const element = viewportRef.current;
    if (!element) return;
    const width = element.clientWidth;
    const height = element.clientHeight;
    if (!width || !height) return;
    setCamera(computeFocus(layout, currentStop, width, height, expanded));
  };
  const fitView = () => {
    const element = viewportRef.current;
    if (!element) return;
    const width = element.clientWidth;
    const height = element.clientHeight;
    if (!width || !height) return;
    setCamera(computeFit(layout, width, height));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("button") || target.closest(".graph-inspector")) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      camX: camera.x,
      camY: camera.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setCamera((current) => ({
      ...current,
      x: drag.camX + (event.clientX - drag.startX),
      y: drag.camY + (event.clientY - drag.startY),
    }));
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
  };
  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    const element = viewportRef.current;
    if (!element) return;
    event.preventDefault();
    const rect = element.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    setCamera((current) => {
      const nextScale = clampScale(current.scale * (event.deltaY < 0 ? 1.1 : 0.9));
      const ratio = nextScale / current.scale;
      return {
        scale: nextScale,
        x: px - (px - current.x) * ratio,
        y: py - (py - current.y) * ratio,
      };
    });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape" && selectedNodeId) setSelectedNodeId(null);
  };

  const selectedNode = selectedNodeId ? layout.nodes.find((node) => node.nodeId === selectedNodeId) ?? null : null;
  const currentStopNodeId = layout.nodes.find((node) => node.stopIndex === currentStop)?.nodeId ?? null;
  let selectedRelation: string | null = null;
  if (selectedNode && currentStopNodeId) {
    const edge = map.edges.find(
      (item) =>
        (item.from === currentStopNodeId && item.to === selectedNode.nodeId) ||
        (item.from === selectedNode.nodeId && item.to === currentStopNodeId),
    );
    if (edge) {
      if (edge.from === currentStopNodeId) selectedRelation = RELATION_LABEL[edge.relation] ?? edge.relation;
      else if (edge.relation === "calls") selectedRelation = "is called by";
      else if (edge.relation === "references") selectedRelation = "is referenced by";
      else selectedRelation = edge.relation;
    }
  }
  const highlightNodeId = hoveredNodeId ?? selectedNodeId;

  return (
    <nav
      className={`architecture-map${expanded ? " expanded" : ""}${dragging ? " dragging" : ""}`}
      aria-label="Architecture map"
      onKeyDown={onKeyDown}
    >
      <div className="graph-toolbar">
        <span className="graph-toolbar-title">Architecture map</span>
        <div className="graph-toolbar-actions">
          <button type="button" className="ghost-button" onClick={fitView}>
            Fit
          </button>
          <button type="button" className="ghost-button" onClick={focusView}>
            Current
          </button>
          <button type="button" className="ghost-button" onClick={onToggleExpand}>
            {expanded ? "Collapse map" : "Expand map"}
          </button>
        </div>
      </div>
      <div
        className="graph-viewport"
        ref={viewportRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={onWheel}
      >
        <div
          className="graph-canvas"
          style={{
            width: layout.width,
            height: layout.height,
            transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`,
          }}
        >
          {layout.zones.map((zone) => (
            <div key={zone.zone} className="graph-zone-header" style={{ left: zone.x, top: 6, width: zone.width }}>
              {zone.zone}
            </div>
          ))}
          <svg className="graph-edges" width={layout.width} height={layout.height} aria-hidden="true">
            <defs>
              <marker
                id="graph-arrow-tour"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 8 4 L 0 8 z" className="graph-arrow-tour" />
              </marker>
              <marker
                id="graph-arrow-context"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 8 4 L 0 8 z" className="graph-arrow-context" />
              </marker>
            </defs>
            {layout.edges.map((item, index) => {
              const edge = item.edge;
              const classes = ["graph-edge", edge.tour ? "tour" : "context"];
              if (edge.conceptual) classes.push("conceptual");
              if (highlightNodeId && (edge.from === highlightNodeId || edge.to === highlightNodeId)) classes.push("connected");
              return (
                <g key={`${edge.from}-${edge.to}-${edge.relation}-${index}`} className={classes.join(" ")}>
                  <path
                    d={item.path}
                    markerEnd={`url(#${edge.tour ? "graph-arrow-tour" : "graph-arrow-context"})`}
                  />
                  {edge.tour ? (
                    <text className="graph-edge-label" x={item.labelX} y={item.labelY} textAnchor="middle">
                      {RELATION_LABEL[edge.relation] ?? edge.relation}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
          {layout.nodes.map((node) => {
            const isStop = node.stopIndex !== null;
            const stop = isStop ? tour.stops[node.stopIndex as number] : null;
            const status = isStop
              ? node.stopIndex === currentStop
                ? "current"
                : visited.includes(node.stopIndex as number)
                  ? "visited"
                  : "upcoming"
              : "context";
            const classes = ["graph-node", isStop ? "stop" : "context"];
            if (isStop) classes.push(status);
            if (selectedNodeId === node.nodeId) classes.push("selected");
            const ariaLabel = stop
              ? `Stop ${(node.stopIndex as number) + 1}: ${stop.title}`
              : `${node.name}, ${node.kind}, ${node.path}:${node.span}`;
            const title = stop
              ? `Stop ${(node.stopIndex as number) + 1}: ${stop.title} — ${node.path}:${node.span}`
              : `${node.name} (${node.kind}) — ${node.path}:${node.span}`;
            return (
              <button
                key={node.nodeId}
                type="button"
                className={classes.join(" ")}
                style={{ left: node.x, top: node.y, width: node.width, height: node.height }}
                aria-label={ariaLabel}
                aria-current={status === "current" ? "step" : undefined}
                title={title}
                data-kind={node.kind}
                onMouseEnter={() => setHoveredNodeId(node.nodeId)}
                onMouseLeave={() => setHoveredNodeId((current) => (current === node.nodeId ? null : current))}
                onClick={() => {
                  if (isStop) {
                    setSelectedNodeId(null);
                    onSelectStop(node.stopIndex as number);
                  } else {
                    setSelectedNodeId((current) => (current === node.nodeId ? null : node.nodeId));
                  }
                }}
              >
                {isStop ? (
                  <span className="graph-node-index" aria-hidden="true">
                    {(node.stopIndex as number) + 1}
                  </span>
                ) : (
                  <span className="graph-node-dot" aria-hidden="true" />
                )}
                <span className="graph-node-text">
                  <span className="graph-node-name">{node.name}</span>
                  <span className="graph-node-kind">{node.kind}</span>
                </span>
              </button>
            );
          })}
        </div>
        {selectedNode ? (
          <aside className="graph-inspector" aria-label="Node details">
            <div className="graph-inspector-head">
              <strong>{selectedNode.name}</strong>
              <button type="button" className="ghost-button" onClick={() => setSelectedNodeId(null)}>
                Close
              </button>
            </div>
            <p className="graph-inspector-meta">
              {selectedNode.kind} · {selectedNode.path}:{selectedNode.span}
            </p>
            {selectedRelation ? (
              <p className="graph-inspector-meta">Relation to current stop: {selectedRelation}</p>
            ) : null}
            <button
              type="button"
              className="action-button secondary"
              onClick={() => onOpenInFile(selectedNode.path, selectedNode.span)}
            >
              Open in file
            </button>
          </aside>
        ) : null}
      </div>
      <ul className="sr-only" aria-label="Tour route">
        {tour.stops.map((stop, index) => (
          <li key={`${stop.nodeId}-${index}`}>
            {`Stop ${index + 1}: ${stop.title}`}
            {index > 0 ? ` (${RELATION_LABEL[stop.relationFromPrevious ?? ""] ?? stop.relationFromPrevious})` : ""}
            {stop.relationFromPrevious === "conceptual" && stop.jumpNote ? `: ${stop.jumpNote}` : ""}
          </li>
        ))}
      </ul>
    </nav>
  );
}
