import { describe, expect, it } from 'vitest';
import { normalizeSurfacePanel, normalizeSurfaceTitle, normalizeVisualReviewRequest, parsePluginUiMessage } from './pluginUi';

describe('plugin UI bridge protocol', () => {
  it('accepts ready notifications and well-formed requests', () => {
    expect(parsePluginUiMessage({ source: 'lantern-plugin', type: 'ready' })).toEqual({ kind: 'ready' });
    expect(parsePluginUiMessage({ source: 'lantern-plugin', type: 'request', id: 1, method: 'surface.setTitle', params: { title: 'Canvas' } })).toEqual({
      kind: 'request', id: 1, method: 'surface.setTitle', params: { title: 'Canvas' },
    });
    expect(parsePluginUiMessage({ source: 'lantern-plugin', type: 'request', id: 2, method: 'ping' })).toEqual({ kind: 'request', id: 2, method: 'ping', params: {} });
  });

  it('rejects foreign, malformed and unsafe messages', () => {
    expect(parsePluginUiMessage(null)).toBeNull();
    expect(parsePluginUiMessage('ready')).toBeNull();
    expect(parsePluginUiMessage({ source: 'lantern-host', type: 'ready' })).toBeNull();
    expect(parsePluginUiMessage({ source: 'lantern-plugin', type: 'request' })).toBeNull();
    expect(parsePluginUiMessage({ source: 'lantern-plugin', type: 'request', id: -1, method: 'a' })).toBeNull();
    expect(parsePluginUiMessage({ source: 'lantern-plugin', type: 'request', id: 1.5, method: 'a' })).toBeNull();
    expect(parsePluginUiMessage({ source: 'lantern-plugin', type: 'request', id: 1, method: '' })).toBeNull();
    expect(parsePluginUiMessage({ source: 'lantern-plugin', type: 'request', id: 1, method: 'a', params: [] })).toBeNull();
    expect(parsePluginUiMessage({ source: 'lantern-plugin', type: 'unknown' })).toBeNull();
  });

  it('normalizes surface titles with a bounded length', () => {
    expect(normalizeSurfaceTitle('  Flow   canvas  ')).toEqual({ title: 'Flow canvas' });
    expect(normalizeSurfaceTitle('   ').error).toContain('empty');
    expect(normalizeSurfaceTitle(42).error).toBeTruthy();
    expect(normalizeSurfaceTitle('x'.repeat(61)).error).toContain('60');
  });
});


describe('surface side panel model', () => {
  it('normalizes sections and items published by a plugin UI', () => {
    const result = normalizeSurfacePanel({
      sections: [{
        heading: '  Studio   views ',
        items: [
          { id: 'canvas', label: ' Canvas ', count: 3, active: true },
          { id: 'revisions', label: 'Revisions', disabled: true },
        ],
      }],
    });
    expect(result.error).toBeUndefined();
    expect(result.panel).toEqual({
      sections: [{
        heading: 'Studio views',
        items: [
          { id: 'canvas', label: 'Canvas', count: 3, active: true },
          { id: 'revisions', label: 'Revisions', disabled: true },
        ],
      }],
    });
  });

  it('rejects malformed panels, ids and counts', () => {
    expect(normalizeSurfacePanel(null).error).toBeTruthy();
    expect(normalizeSurfacePanel({}).error).toContain('array');
    expect(normalizeSurfacePanel({ sections: [{ heading: '', items: [] }] }).error).toContain('heading');
    expect(normalizeSurfacePanel({ sections: [{ heading: 'A', items: [{ id: 'Bad Id', label: 'x' }] }] }).error).toContain('kebab');
    expect(normalizeSurfacePanel({ sections: [{ heading: 'A', items: [{ id: 'a', label: 'x', count: 1.5 }] }] }).error).toContain('whole');
    expect(normalizeSurfacePanel({ sections: [{ heading: 'A', items: [{ id: 'a', label: 'x', active: 'yes' }] }] }).error).toContain('boolean');
    expect(normalizeSurfacePanel({ sections: [{ heading: 'A', items: [{ id: 'a', label: 'x' }, { id: 'a', label: 'y' }] }] }).error).toContain('unique');
    const many = Array.from({ length: 25 }, (_, index) => ({ id: 'item-' + index, label: 'Item ' + index }));
    expect(normalizeSurfacePanel({ sections: [{ heading: 'A', items: many }] }).error).toContain('24');
  });
});

describe('plugin visual review requests', () => {
  const item = {
    id: 'explore-results-design',
    title: 'Explore · risultati',
    kind: 'artifact',
    source: 'artifacts/explore-results-design/index.html',
    image: 'previews/explore-results-design.png',
    width: 390,
    height: 844,
    device: 'iphone',
    reason: 'artifact changed',
    report: { viewport: '390×844', horizontalScroll: false },
  };

  it('accepts a well-formed capture batch', () => {
    const parsed = normalizeVisualReviewRequest({ items: [item, { ...item, id: 'button-solid', kind: 'component', source: 'components/button/solid.html', image: 'previews/components-button-solid.png', device: undefined }] });
    expect(parsed.error).toBeUndefined();
    expect(parsed.review?.items).toHaveLength(2);
    expect(parsed.review?.items[0]).toMatchObject({ id: 'explore-results-design', device: 'iphone', kind: 'artifact', report: { viewport: '390×844' } });
    expect(parsed.review?.items[1]).toMatchObject({ kind: 'component', device: null });
  });

  it('rejects paths outside previews, non-png screenshots and bad ids or frames', () => {
    expect(normalizeVisualReviewRequest({ items: [] }).error).toContain('at least one');
    expect(normalizeVisualReviewRequest({ items: Array.from({ length: 9 }, (_, i) => ({ ...item, id: 'item-' + i })) }).error).toContain('at most 8');
    expect(normalizeVisualReviewRequest({ items: [{ ...item, image: 'artifacts/x.png' }] }).error).toContain('previews/');
    expect(normalizeVisualReviewRequest({ items: [{ ...item, image: 'previews/../x.png' }] }).error).toBeTruthy();
    expect(normalizeVisualReviewRequest({ items: [{ ...item, image: 'previews/x.jpg' }] }).error).toContain('.png');
    expect(normalizeVisualReviewRequest({ items: [{ ...item, source: 'artifacts/x.css' }] }).error).toContain('.html');
    expect(normalizeVisualReviewRequest({ items: [{ ...item, id: 'Bad Id' }] }).error).toContain('slugs');
    expect(normalizeVisualReviewRequest({ items: [{ ...item, width: 100 }] }).error).toContain('160–1600');
    expect(normalizeVisualReviewRequest({ items: [{ ...item, title: 'x'.repeat(81) }] }).error).toContain('1–80');
  });

  it('drops oversized reports and normalizes the device', () => {
    const parsed = normalizeVisualReviewRequest({ items: [{ ...item, device: 'pixel', report: { blob: 'x'.repeat(5000) } }] });
    expect(parsed.review?.items[0].device).toBeNull();
    expect(parsed.review?.items[0].report).toBeNull();
    expect(normalizeVisualReviewRequest({ items: [{ ...item, reason: '   ' }] }).review?.items[0].reason).toBeNull();
  });
});
