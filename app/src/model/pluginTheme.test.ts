import { describe, expect, it } from 'vitest';
import { PLUGIN_THEME_TOKENS, buildThemePayload, collectThemePayload, type ThemeTokenReader } from './pluginTheme';
import { parsePluginUiMessage } from './pluginUi';

const REQUIRED_CORE_TOKENS = [
  '--frame', '--canvas', '--panel', '--surface', '--surface-2', '--surface-3', '--line', '--line-strong',
  '--text', '--text-2', '--text-3', '--text-4',
  '--blue', '--blue-fill', '--blue-fill-hover', '--blue-soft', '--blue-line',
  '--amber', '--amber-soft', '--amber-line', '--green', '--green-soft', '--red', '--red-soft', '--red-line',
  '--code-bg', '--code-head', '--pop-shadow', '--focus-ring', '--panel-shadow', '--card-shadow', '--panel-line',
  '--area-selected', '--seg-track',
  '--r-panel', '--r-card', '--r-ctrl', '--r-chip', '--gap-panel',
  '--font', '--mono', '--status-text', '--status-icon',
];

describe('plugin theme payload', () => {
  it('lists a bounded, deduplicated token contract where every name is a custom property', () => {
    const tokens: readonly string[] = PLUGIN_THEME_TOKENS;
    expect(tokens.length).toBeGreaterThanOrEqual(REQUIRED_CORE_TOKENS.length);
    expect(tokens.length).toBeLessThanOrEqual(64);
    for (const token of tokens) {
      expect(token.startsWith('--')).toBe(true);
      expect(token).toBe(token.trim());
      expect(token).not.toMatch(/\s/);
    }
    expect(new Set(tokens).size).toBe(tokens.length);
    for (const token of REQUIRED_CORE_TOKENS) expect(tokens).toContain(token);
  });

  it('builds a payload with the requested theme name and trimmed values', () => {
    const reader: ThemeTokenReader = (token) => {
      if (token === '--panel') return '  #19191b  ';
      if (token === '--font') return "  'SF Mono', monospace\n";
      return '';
    };
    expect(buildThemePayload('dark', reader)).toEqual({
      name: 'dark',
      tokens: { '--panel': '#19191b', '--font': "'SF Mono', monospace" },
    });
  });

  it('omits empty and whitespace-only token values', () => {
    const reader: ThemeTokenReader = (token) => (token === '--text' ? '   ' : token === '--blue' ? ' #2378d6 ' : '');
    expect(buildThemePayload('light', reader)).toEqual({ name: 'light', tokens: { '--blue': '#2378d6' } });
  });

  it('ignores non-string values from a reader', () => {
    const reader = ((token: string) => (token === '--line' ? undefined : ' 1px ')) as unknown as ThemeTokenReader;
    const expected = Object.fromEntries(PLUGIN_THEME_TOKENS.filter((token) => token !== '--line').map((token) => [token, '1px']));
    expect(buildThemePayload('dark', reader)).toEqual({ name: 'dark', tokens: expected });
  });

  it('returns an empty token map when no document is available', () => {
    expect(collectThemePayload('dark')).toEqual({ name: 'dark', tokens: {} });
  });

  it('does not let host-originated theme messages into the plugin inbound parser', () => {
    const theme = buildThemePayload('light', () => ' #fff ');
    expect(parsePluginUiMessage({ source: 'lantern-host', type: 'event', name: 'theme', theme })).toBeNull();
    expect(parsePluginUiMessage({ source: 'lantern-host', type: 'init', pluginId: 'flow', ui: 'index.html', theme })).toBeNull();
  });
});
