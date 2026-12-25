import { describe, expect, it } from 'vitest';
import { normalizeSurfacePanel, normalizeSurfaceTitle, parsePluginUiMessage } from './pluginUi';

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