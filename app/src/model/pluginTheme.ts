/**
 * Theme contract for sandboxed UI plugin surfaces.
 *
 * Sandboxed plugin iframes live on an opaque origin and cannot read the workbench DOM or its CSS
 * variables. The host therefore pushes a bounded snapshot of the active theme over the existing
 * postMessage bridge: as `theme` on the `init` message and as a `theme` event on every theme
 * change. This list mirrors the public tokens in `app/src/styles.css` (`:root` and
 * `html[data-theme='light']`); it is the token-name contract documented in `docs/07-ui.md`.
 */

/** Bounded list of CSS custom properties pushed to sandboxed UI plugins. */
export const PLUGIN_THEME_TOKENS = [
  // Surface ladder
  '--frame',
  '--canvas',
  '--panel',
  '--surface',
  '--surface-2',
  '--surface-3',
  '--line',
  '--line-strong',
  // Text ramp
  '--text',
  '--text-2',
  '--text-3',
  '--text-4',
  // Accent
  '--blue',
  '--blue-fill',
  '--blue-fill-hover',
  '--blue-soft',
  '--blue-line',
  // Semantic tints
  '--amber',
  '--amber-soft',
  '--amber-line',
  '--green',
  '--green-soft',
  '--red',
  '--red-soft',
  '--red-line',
  // Code
  '--code-bg',
  '--code-head',
  // Elevation and focus
  '--pop-shadow',
  '--focus-ring',
  '--panel-shadow',
  '--card-shadow',
  '--panel-line',
  // Selection and controls
  '--area-selected',
  '--seg-track',
  // Geometry
  '--r-panel',
  '--r-card',
  '--r-ctrl',
  '--r-chip',
  '--gap-panel',
  // Typography
  '--font',
  '--mono',
  // Status bar
  '--status-text',
  '--status-icon',
] as const;

export type PluginThemeName = 'dark' | 'light';

export interface ThemePayload {
  name: PluginThemeName;
  tokens: Record<string, string>;
}

/** Reads the raw value of one CSS custom property. */
export type ThemeTokenReader = (token: string) => string;

/**
 * Build a theme payload from the bounded token list. Values are trimmed; empty or missing values
 * are omitted so a plugin never receives an unusable custom property.
 */
export function buildThemePayload(name: PluginThemeName, read: ThemeTokenReader): ThemePayload {
  const tokens: Record<string, string> = {};
  for (const token of PLUGIN_THEME_TOKENS) {
    if (!token.startsWith('--')) continue;
    const raw = read(token);
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (!value) continue;
    tokens[token] = value;
  }
  return { name, tokens };
}

/**
 * Read the active theme's resolved custom properties from the document root. Must be called after
 * the host has applied `data-theme` to `document.documentElement` for the requested theme.
 */
export function collectThemePayload(name: PluginThemeName): ThemePayload {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
    return { name, tokens: {} };
  }
  const style = getComputedStyle(document.documentElement);
  return buildThemePayload(name, (token) => style.getPropertyValue(token));
}
