import type { AreaLink, SystemArea, SystemAreasModel } from './areas';

/** Geometry shared by the System map stage: orthogonal routing, highlights and keyboard navigation. */

export interface MapRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapLinkInput {
  id: string;
  from: string;
  to: string;
  graphVerified: boolean;
}

export type MapRouteKind = 'vertical' | 'horizontal' | 'bent' | 'side';

export interface RoutedAreaEdge {
  id: string;
  from: string;
  to: string;
  d: string;
  verified: boolean;
  kind: MapRouteKind;
}

export type SpatialDirection = 'left' | 'right' | 'up' | 'down';

export interface AreaHighlight {
  focusId: string | null;
  nodeIds: Set<string>;
  edgeIds: Set<string>;
}

export interface IncidentAreaLink {
  key: string;
  direction: 'in' | 'out';
  area: SystemArea;
  link: AreaLink;
}

const SAME_COLUMN_TOLERANCE = 14;
const SAME_COLUMN_MAX_GAP = 72;
const PORT_INSET = 2;
const PORT_GAP = 4;
const SIDE_GUTTER = 24;
const SIDE_LANE_STEP = 10;
const CROSS_LANE_OFFSET = 5;
const OPPOSITE_PORT_OFFSET = 5;

function fmt(value: number): string {
  return value.toFixed(1);
}

/**
 * SVG path for an orthogonal polyline with rounded (quadratic) corners.
 * Corner radii are clamped to half of the adjacent segment lengths so short
 * detours never loop back on themselves.
 */
export function roundedOrthogonalPath(points: ReadonlyArray<readonly [number, number]>, radius = 8): string {
  if (points.length === 0) return '';
  const first = points[0];
  let d = `M ${fmt(first[0])} ${fmt(first[1])}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const v1x = x1 - x0;
    const v1y = y1 - y0;
    const v2x = x2 - x1;
    const v2y = y2 - y1;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 0.01 || l2 < 0.01) {
      d += ` L ${fmt(x1)} ${fmt(y1)}`;
      continue;
    }
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const p1x = x1 - (v1x / l1) * r;
    const p1y = y1 - (v1y / l1) * r;
    const p2x = x1 + (v2x / l2) * r;
    const p2y = y1 + (v2y / l2) * r;
    d += ` L ${fmt(p1x)} ${fmt(p1y)} Q ${fmt(x1)} ${fmt(y1)} ${fmt(p2x)} ${fmt(p2y)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${fmt(last[0])} ${fmt(last[1])}`;
  return d;
}

/**
 * Routes area links between measured node rectangles (grid coordinates):
 * - same-column neighbours join vertically through the gap, with a small port
 *   offset when both directions exist;
 * - cross-column links leave from the facing edge and turn at the gutter midpoint
 *   (opposite directions take separate lanes);
 * - same-column non-neighbours fall back to a side gutter on the right.
 */
export function routeAreaLinks(
  rects: ReadonlyMap<string, MapRect>,
  links: ReadonlyArray<MapLinkInput>,
  options: { cornerRadius?: number } = {},
): RoutedAreaEdge[] {
  const radius = options.cornerRadius ?? 8;
  const seenIds = new Set<string>();
  const valid: MapLinkInput[] = [];
  for (const link of links) {
    if (link.from === link.to || seenIds.has(link.id)) continue;
    if (!rects.has(link.from) || !rects.has(link.to)) continue;
    seenIds.add(link.id);
    valid.push(link);
  }
  const directed = new Set(valid.map((link) => link.from + '\u0000' + link.to));
  const routed: RoutedAreaEdge[] = [];
  valid.forEach((link, index) => {
    const a = rects.get(link.from);
    const b = rects.get(link.to);
    if (!a || !b) return;
    const opposite = directed.has(link.to + '\u0000' + link.from);
    const acx = a.x + a.w / 2;
    const bcx = b.x + b.w / 2;
    const sameColumn = Math.abs(acx - bcx) < SAME_COLUMN_TOLERANCE;
    let d = '';
    let kind: MapRouteKind = 'vertical';
    if (sameColumn) {
      const downward = b.y >= a.y;
      const gap = downward ? b.y - (a.y + a.h) : a.y - (b.y + b.h);
      if (gap >= -PORT_GAP && gap <= SAME_COLUMN_MAX_GAP) {
        const portX = acx + (opposite ? (link.from < link.to ? -OPPOSITE_PORT_OFFSET : OPPOSITE_PORT_OFFSET) : 0);
        if (downward) {
          d = `M ${fmt(portX)} ${fmt(a.y + a.h + PORT_INSET)} V ${fmt(b.y - PORT_GAP)}`;
        } else {
          d = `M ${fmt(portX)} ${fmt(a.y - PORT_INSET)} V ${fmt(b.y + b.h + PORT_GAP)}`;
        }
        kind = 'vertical';
      } else {
        const sideX = Math.max(a.x + a.w, b.x + b.w) + SIDE_GUTTER + (index % 3) * SIDE_LANE_STEP;
        const sy = a.y + a.h / 2;
        const ty = b.y + b.h / 2;
        d = roundedOrthogonalPath(
          [
            [a.x + a.w + PORT_INSET, sy],
            [sideX, sy],
            [sideX, ty],
            [b.x + b.w + PORT_GAP, ty],
          ],
          radius,
        );
        kind = 'side';
      }
    } else {
      const toRight = bcx > acx;
      const sx = toRight ? a.x + a.w + PORT_INSET : a.x - PORT_INSET;
      const sy = a.y + a.h / 2;
      const tx = toRight ? b.x - PORT_GAP : b.x + b.w + PORT_GAP;
      const ty = b.y + b.h / 2;
      if (Math.abs(sy - ty) < 2.5) {
        d = `M ${fmt(sx)} ${fmt(sy)} H ${fmt(tx)}`;
        kind = 'horizontal';
      } else {
        const lane = opposite ? (toRight ? CROSS_LANE_OFFSET : -CROSS_LANE_OFFSET) : ((index % 3) - 1) * 4;
        const midX = toRight ? (a.x + a.w + b.x) / 2 + lane : (a.x + b.x + b.w) / 2 + lane;
        d = roundedOrthogonalPath(
          [
            [sx, sy],
            [midX, sy],
            [midX, ty],
            [tx, ty],
          ],
          radius,
        );
        kind = 'bent';
      }
    }
    routed.push({ id: link.id, from: link.from, to: link.to, d, verified: link.graphVerified, kind });
  });
  return routed;
}

/**
 * Subgraph highlighted for a focused area: the focus node, its direct neighbours
 * and every incident edge. Null focus highlights nothing.
 */
export function areaHighlight(links: ReadonlyArray<Pick<MapLinkInput, 'id' | 'from' | 'to'>>, focusId: string | null): AreaHighlight {
  if (!focusId) return { focusId: null, nodeIds: new Set(), edgeIds: new Set() };
  const nodeIds = new Set<string>([focusId]);
  const edgeIds = new Set<string>();
  for (const link of links) {
    if (link.from === focusId) {
      edgeIds.add(link.id);
      nodeIds.add(link.to);
    } else if (link.to === focusId) {
      edgeIds.add(link.id);
      nodeIds.add(link.from);
    }
  }
  return { focusId, nodeIds, edgeIds };
}

/**
 * Picks the nearest area node in a direction from the current one, using
 * measured rectangles. Forward distance dominates; sideways drift is a
 * penalty so aligned lanes win over diagonal ones.
 */
export function spatialNeighbor(
  rects: ReadonlyMap<string, MapRect>,
  fromId: string,
  direction: SpatialDirection,
  threshold = 6,
): string | null {
  const current = rects.get(fromId);
  if (!current) return null;
  const cx = current.x + current.w / 2;
  const cy = current.y + current.h / 2;
  let best: string | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  const ids = [...rects.keys()].sort();
  for (const id of ids) {
    if (id === fromId) continue;
    const rect = rects.get(id);
    if (!rect) continue;
    const nx = rect.x + rect.w / 2;
    const ny = rect.y + rect.h / 2;
    const vx = nx - cx;
    const vy = ny - cy;
    let primary: number;
    let secondary: number;
    if (direction === 'left') {
      primary = -vx;
      secondary = Math.abs(vy);
    } else if (direction === 'right') {
      primary = vx;
      secondary = Math.abs(vy);
    } else if (direction === 'up') {
      primary = -vy;
      secondary = Math.abs(vx);
    } else {
      primary = vy;
      secondary = Math.abs(vx);
    }
    if (primary <= threshold) continue;
    const score = primary + secondary * 1.8;
    if (score < bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

/** Every link touching an area, with the neighbour it reaches and the direction seen from the area. */
export function incidentAreaLinks(model: SystemAreasModel | null, areaId: string): IncidentAreaLink[] {
  if (!model) return [];
  const byId = new Map(model.areas.map((area) => [area.id, area]));
  const result: IncidentAreaLink[] = [];
  for (const link of model.links) {
    if (link.from === areaId) {
      const other = byId.get(link.to);
      if (other) result.push({ key: link.id + ':out', direction: 'out', area: other, link });
    } else if (link.to === areaId) {
      const other = byId.get(link.from);
      if (other) result.push({ key: link.id + ':in', direction: 'in', area: other, link });
    }
  }
  return result;
}
