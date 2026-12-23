import { describe, expect, it } from 'vitest';
import { normalizeSurfaceTitle, parsePluginUiMessage } from './pluginUi';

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
