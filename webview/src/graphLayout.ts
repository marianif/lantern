import type { ArchitectureMap, ArchitectureMapEdge, ArchitectureMapNode } from "../../src/shared/messages";

export interface GraphLayoutOptions {
  nodeWidth: number;
  stopHeight: number;
  contextHeight: number;
  columnPadding: number;
  columnGap: number;
  rowGap: number;
  padding: number;
  headerHeight: number;
}

export const DEFAULT_GRAPH_LAYOUT: GraphLayoutOptions = {
  nodeWidth: 172,
  stopHeight: 44,
  contextHeight: 34,
  columnPadding: 10,
  columnGap: 28,
  rowGap: 10,
  padding: 16,
  headerHeight: 30,
};

export interface PositionedNode extends ArchitectureMapNode {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ZoneColumn {
  zone: string;
  x: number;
  width: number;
}

export interface LayoutEdge {
  edge: ArchitectureMapEdge;
  path: string;
  labelX: number;
  labelY: number;
}

export interface ArchitectureLayout {
  width: number;
  height: number;
  zones: ZoneColumn[];
  nodes: PositionedNode[];
  edges: LayoutEdge[];
}

function cubicMidpoint(x1: number, y1: number, c1x: number, c1y: number, c2x: number, c2y: number, x2: number, y2: number) {
  return {
    x: (x1 + 3 * c1x + 3 * c2x + x2) / 8,
    y: (y1 + 3 * c1y + 3 * c2y + y2) / 8,
  };
}

/**
 * Deterministic architectural layout: one column per zone, ordered by the earliest tour
 * stop in that zone (context-only zones after, by name). Stops come before context nodes
 * inside a column. Edges are cubic curves anchored on node sides (different columns) or
 * top/bottom centers (same column).
 */
export function layoutArchitectureMap(
  map: ArchitectureMap,
  options: GraphLayoutOptions = DEFAULT_GRAPH_LAYOUT,
): ArchitectureLayout {
  const byZone = new Map<string, ArchitectureMapNode[]>();
  for (const node of map.nodes) {
    const list = byZone.get(node.zone) ?? [];
    list.push(node);
    byZone.set(node.zone, list);
  }
  const zoneOrder = (zone: string): [number, string] => {
    let minOrder = Number.POSITIVE_INFINITY;
    for (const node of byZone.get(zone) ?? []) {
      if (node.stopIndex !== null && node.stopIndex < minOrder) minOrder = node.stopIndex;
    }
    return [minOrder, zone];
  };
  const zoneNames = Array.from(byZone.keys()).sort((a, b) => {
    const [aOrder, aName] = zoneOrder(a);
    const [bOrder, bName] = zoneOrder(b);
    if (aOrder !== bOrder) return aOrder - bOrder;
    return aName.localeCompare(bName);
  });

  const columnWidth = options.nodeWidth + options.columnPadding * 2;
  const zones: ZoneColumn[] = [];
  const nodes: PositionedNode[] = [];
  let contentBottom = options.headerHeight + options.padding;

  zoneNames.forEach((zone, zoneIndex) => {
    const x = options.padding + zoneIndex * (columnWidth + options.columnGap);
    zones.push({ zone, x, width: columnWidth });
    const list = (byZone.get(zone) ?? []).slice().sort((a, b) => {
      const aStop = a.stopIndex;
      const bStop = b.stopIndex;
      if (aStop !== null && bStop !== null) return aStop - bStop;
      if (aStop !== null) return -1;
      if (bStop !== null) return 1;
      const byName = a.name.localeCompare(b.name);
      return byName !== 0 ? byName : a.nodeId.localeCompare(b.nodeId);
    });
    let y = options.headerHeight + options.padding;
    for (const node of list) {
      const height = node.stopIndex !== null ? options.stopHeight : options.contextHeight;
      nodes.push({
        ...node,
        x: x + options.columnPadding,
        y,
        width: options.nodeWidth,
        height,
      });
      y += height + options.rowGap;
    }
    const bottom = y - options.rowGap;
    if (bottom > contentBottom) contentBottom = bottom;
  });

  const positioned = new Map(nodes.map((node) => [node.nodeId, node]));
  const edges: LayoutEdge[] = [];
  for (const edge of map.edges) {
    const from = positioned.get(edge.from);
    const to = positioned.get(edge.to);
    if (!from || !to) continue;
    let x1: number;
    let y1: number;
    let x2: number;
    let y2: number;
    let c1x: number;
    let c1y: number;
    let c2x: number;
    let c2y: number;
    if (from.x === to.x) {
      const goingDown = from.y <= to.y;
      x1 = from.x + from.width / 2;
      x2 = to.x + to.width / 2;
      y1 = goingDown ? from.y + from.height : from.y;
      y2 = goingDown ? to.y : to.y + to.height;
      const bend = Math.max(24, Math.abs(y2 - y1) * 0.4);
      c1x = x1;
      c1y = goingDown ? y1 + bend : y1 - bend;
      c2x = x2;
      c2y = goingDown ? y2 - bend : y2 + bend;
    } else {
      const goingRight = from.x < to.x;
      y1 = from.y + from.height / 2;
      y2 = to.y + to.height / 2;
      x1 = goingRight ? from.x + from.width : from.x;
      x2 = goingRight ? to.x : to.x + to.width;
      const bend = Math.max(28, Math.abs(x2 - x1) * 0.45);
      c1x = goingRight ? x1 + bend : x1 - bend;
      c1y = y1;
      c2x = goingRight ? x2 - bend : x2 + bend;
      c2y = y2;
    }
    const midpoint = cubicMidpoint(x1, y1, c1x, c1y, c2x, c2y, x2, y2);
    edges.push({
      edge,
      path: `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`,
      labelX: midpoint.x,
      labelY: midpoint.y,
    });
  }

  const lastZone = zones[zones.length - 1];
  const width = lastZone ? lastZone.x + lastZone.width + options.padding : options.padding * 2;
  const height = contentBottom + options.padding;

  return { width, height, zones, nodes, edges };
}
