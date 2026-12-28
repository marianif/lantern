import { describe, expect, it } from 'vitest';
import {
  areaHighlight,
  incidentAreaLinks,
  roundedOrthogonalPath,
  routeAreaLinks,
  spatialNeighbor,
  type MapRect,
} from './areaMap';
import type { AreaLink, SystemArea, SystemAreasModel } from './areas';

function rect(x: number, y: number, w = 220, h = 112): MapRect {
  return { x, y, w, h };
}

const grid = new Map<string, MapRect>([
  ['screens', rect(0, 38)],
  ['client', rect(0, 174)],
  ['api', rect(278, 38)],
  ['store', rect(278, 174)],
  ['binder', rect(556, 38)],
  ['operators', rect(556, 174)],
]);

function link(id: string, from: string, to: string, verified = true) {
  return { id, from, to, graphVerified: verified };
}

describe('roundedOrthogonalPath', () => {
  it('returns an empty string for no points and a move/line for a straight segment', () => {
    expect(roundedOrthogonalPath([])).toBe('');
    expect(roundedOrthogonalPath([[10, 20], [10, 80]])).toBe('M 10.0 20.0 L 10.0 80.0');
  });

  it('rounds corners with clamped quadratic bends', () => {
    const d = roundedOrthogonalPath([[0, 0], [100, 0], [100, 100]], 8);
    expect(d).toBe('M 0.0 0.0 L 92.0 0.0 Q 100.0 0.0 100.0 8.0 L 100.0 100.0');
  });

  it('clamps the radius to half of the shortest adjacent segment and survives zero-length legs', () => {
    expect(roundedOrthogonalPath([[0, 0], [6, 0], [6, 80]], 8)).toBe('M 0.0 0.0 L 3.0 0.0 Q 6.0 0.0 6.0 3.0 L 6.0 80.0');
    expect(roundedOrthogonalPath([[0, 0], [0, 0], [40, 0], [40, 40]], 8)).toBe(
      'M 0.0 0.0 L 0.0 0.0 L 32.0 0.0 Q 40.0 0.0 40.0 8.0 L 40.0 40.0',
    );
  });
});

describe('routeAreaLinks', () => {
  it('routes same-column adjacent nodes vertically through the gap', () => {
    const edges = routeAreaLinks(grid, [link('screens->client', 'screens', 'client')]);
    expect(edges).toHaveLength(1);
    expect(edges[0].kind).toBe('vertical');
    // centers at x = 110; screens bottom 150 + 2, client top 174 - 4
    expect(edges[0].d).toBe('M 110.0 152.0 V 170.0');
  });

  it('routes upward when the target sits above the source', () => {
    const edges = routeAreaLinks(grid, [link('client->screens', 'client', 'screens')]);
    expect(edges[0].d).toBe('M 110.0 172.0 V 154.0');
    expect(edges[0].kind).toBe('vertical');
  });

  it('splits the port when both directions exist between adjacent nodes', () => {
    const edges = routeAreaLinks(grid, [
      link('screens->client', 'screens', 'client'),
      link('client->screens', 'client', 'screens'),
    ]);
    const first = edges.find((edge) => edge.id === 'screens->client')!;
    const second = edges.find((edge) => edge.id === 'client->screens')!;
    // Port offsets follow id order, so the two directions never overlap.
    expect(first.d).toBe('M 115.0 152.0 V 170.0');
    expect(second.d).toBe('M 105.0 172.0 V 154.0');
    expect(first.d).not.toBe(second.d);
  });

  it('falls back to a side gutter for same-column non-adjacent nodes', () => {
    const tall = new Map<string, MapRect>([
      ['top', rect(0, 0)],
      ['middle', rect(0, 160)],
      ['bottom', rect(0, 320)],
    ]);
    const edges = routeAreaLinks(tall, [link('top->bottom', 'top', 'bottom')]);
    expect(edges[0].kind).toBe('side');
    // right edge x = 220 + inset 2; side gutter at 220 + 24; corners rounded by 8; target stops 4px right of the node.
    expect(edges[0].d).toBe(
      'M 222.0 56.0 L 236.0 56.0 Q 244.0 56.0 244.0 64.0 L 244.0 368.0 Q 244.0 376.0 236.0 376.0 L 224.0 376.0',
    );
  });

  it('routes aligned cross-column links as a single horizontal line', () => {
    const edges = routeAreaLinks(grid, [link('api->binder', 'api', 'binder')]);
    expect(edges[0].kind).toBe('horizontal');
    // api right edge 498 + 2 = 500; binder left 556 - 4 = 552; centers y 38 + 56 = 94
    expect(edges[0].d).toBe('M 500.0 94.0 H 552.0');
  });

  it('routes bent cross-column links through the gutter midpoint and offsets opposite directions', () => {
    const edges = routeAreaLinks(grid, [
      link('client->api', 'client', 'api', false),
      link('api->client', 'api', 'client', false),
    ]);
    const out = edges.find((edge) => edge.id === 'client->api')!;
    const back = edges.find((edge) => edge.id === 'api->client')!;
    expect(out.kind).toBe('bent');
    expect(back.kind).toBe('bent');
    // client (x 0..220) -> api (x 278..498): base midX 249, right-going lane +5 -> 254; cys 230 -> 94.
    expect(out.d).toContain('M 222.0 230.0 L 246.0 230.0 Q 254.0 230.0 254.0 222.0');
    expect(out.d).toBe(
      'M 222.0 230.0 L 246.0 230.0 Q 254.0 230.0 254.0 222.0 L 254.0 102.0 Q 254.0 94.0 262.0 94.0 L 274.0 94.0',
    );
    // reverse link is left-going: lane -5 -> 244, from api left edge 276 to client right edge 224.
    expect(back.d).toContain('M 276.0 94.0 L 252.0 94.0 Q 244.0 94.0 244.0 102.0');
    expect(back.d).toContain('L 244.0 222.0 Q 244.0 230.0 236.0 230.0 L 224.0 230.0');
    expect(out.d).not.toBe(back.d);
  });

  it('staggered non-opposite links get deterministic small lane offsets', () => {
    const edges = routeAreaLinks(grid, [
      link('a', 'client', 'api', true),
      link('b', 'client', 'binder', true),
    ]);
    // index 0 -> lane -4: base gutter midpoint 249 becomes 245; index 1 -> lane 0: midpoint (220 + 556) / 2 = 388.
    expect(edges[0].d).toBe(
      'M 222.0 230.0 L 237.0 230.0 Q 245.0 230.0 245.0 222.0 L 245.0 102.0 Q 245.0 94.0 253.0 94.0 L 274.0 94.0',
    );
    expect(edges[1].d).toBe(
      'M 222.0 230.0 L 380.0 230.0 Q 388.0 230.0 388.0 222.0 L 388.0 102.0 Q 388.0 94.0 396.0 94.0 L 552.0 94.0',
    );
  });

  it('skips self links, unknown nodes and duplicate ids', () => {
    const edges = routeAreaLinks(grid, [
      link('self', 'api', 'api'),
      link('missing', 'api', 'ghost'),
      link('dup', 'screens', 'client'),
      link('dup', 'screens', 'client'),
    ]);
    expect(edges.map((edge) => edge.id)).toEqual(['dup']);
  });
});

describe('areaHighlight', () => {
  const links = [
    link('screens->client', 'screens', 'client', true),
    link('client->api', 'client', 'api', false),
    link('api->store', 'api', 'store', true),
    link('api->binder', 'api', 'binder', true),
    link('binder->operators', 'binder', 'operators', true),
  ];

  it('returns an empty highlight when nothing is focused', () => {
    const highlight = areaHighlight(links, null);
    expect(highlight.focusId).toBeNull();
    expect([...highlight.nodeIds]).toEqual([]);
    expect([...highlight.edgeIds]).toEqual([]);
  });

  it('keeps the focused node, its direct neighbours and incident edges only', () => {
    const highlight = areaHighlight(links, 'api');
    expect([...highlight.nodeIds].sort()).toEqual(['api', 'binder', 'client', 'store']);
    expect([...highlight.edgeIds].sort()).toEqual(['api->binder', 'api->store', 'client->api']);
    expect(highlight.nodeIds.has('screens')).toBe(false);
    expect(highlight.nodeIds.has('operators')).toBe(false);
    expect(highlight.edgeIds.has('screens->client')).toBe(false);
    expect(highlight.edgeIds.has('binder->operators')).toBe(false);
  });
});

describe('spatialNeighbor', () => {
  it('moves vertically inside a column and horizontally to the closest aligned node', () => {
    expect(spatialNeighbor(grid, 'screens', 'down')).toBe('client');
    expect(spatialNeighbor(grid, 'client', 'up')).toBe('screens');
    // from client (row 2) right prefers the aligned store over the diagonal api
    expect(spatialNeighbor(grid, 'client', 'right')).toBe('store');
    // from api (row 1) left prefers the aligned screens over the diagonal client
    expect(spatialNeighbor(grid, 'api', 'left')).toBe('screens');
    expect(spatialNeighbor(grid, 'store', 'left')).toBe('client');
  });

  it('returns null when there is no node in that direction', () => {
    expect(spatialNeighbor(grid, 'screens', 'up')).toBeNull();
    expect(spatialNeighbor(grid, 'screens', 'left')).toBeNull();
    expect(spatialNeighbor(grid, 'operators', 'right')).toBeNull();
    expect(spatialNeighbor(grid, 'operators', 'down')).toBeNull();
    expect(spatialNeighbor(grid, 'ghost', 'down')).toBeNull();
  });

  it('falls back to the nearest node in a sparse column', () => {
    const sparse = new Map<string, MapRect>([
      ['top', rect(0, 0)],
      ['bottom', rect(0, 320)],
      ['right', rect(278, 40)],
    ]);
    expect(spatialNeighbor(sparse, 'bottom', 'up')).toBe('top');
    expect(spatialNeighbor(sparse, 'top', 'right')).toBe('right');
    expect(spatialNeighbor(sparse, 'right', 'down')).toBe('bottom');
  });
});

describe('incidentAreaLinks', () => {
  function area(id: string, name: string): SystemArea {
    return {
      id,
      name,
      role: 'Role',
      summary: 'Summary',
      description: 'Description',
      source: 'agent',
      kind: 'other',
      anchors: [],
      directories: [],
      files: [],
      partIds: [],
      primaryPartId: null,
      stats: { files: 1, nodes: 2, symbols: 0, parts: 1 },
    };
  }
  function areaLink(id: string, from: string, to: string, verified: boolean): AreaLink {
    return {
      id,
      from,
      to,
      fromName: from,
      toName: to,
      summary: 'link ' + id,
      source: 'agent',
      graphVerified: verified,
      total: verified ? 2 : 0,
      relations: {},
      evidence: [],
    };
  }
  const model: SystemAreasModel = {
    source: 'agent',
    status: 'fresh',
    areas: [area('a', 'Area A'), area('b', 'Area B'), area('c', 'Area C')],
    roles: ['Role'],
    links: [
      areaLink('a->b', 'a', 'b', true),
      areaLink('c->a', 'c', 'a', false),
      areaLink('b->a', 'b', 'a', true),
      areaLink('ghost->a', 'ghost', 'a', true),
      areaLink('b->c', 'b', 'c', true),
    ],
    coveredFiles: 3,
    totalFiles: 3,
    unassignedFiles: [],
  };

  it('lists incoming and outgoing links with the neighbour area, skipping unknown ids', () => {
    const links = incidentAreaLinks(model, 'a');
    expect(links.map((entry) => [entry.direction, entry.area.id, entry.link.id])).toEqual([
      ['out', 'b', 'a->b'],
      ['in', 'c', 'c->a'],
      ['in', 'b', 'b->a'],
    ]);
    expect(links[0].key).toBe('a->b:out');
    expect(links[1].link.summary).toBe('link c->a');
  });

  it('returns an empty list when there is no model or no link touches the area', () => {
    expect(incidentAreaLinks(null, 'a')).toEqual([]);
    expect(incidentAreaLinks(model, 'missing')).toEqual([]);
  });
});
