export const ZOOM_MIN = 0.7;
export const ZOOM_MAX = 1.5;
export const ZOOM_STEP = 0.1;
export const DEFAULT_ZOOM = 1;
export const ZOOM_STORAGE_KEY = 'lantern-zoom-v1';

export type ZoomAction = 'in' | 'out' | 'reset';

export interface ZoomKeyEvent {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

function roundTwo(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeZoom(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ZOOM;
  const rounded = roundTwo(value);
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, rounded));
}

export function nextZoom(current: number, action: ZoomAction): number {
  if (action === 'reset') return DEFAULT_ZOOM;
  if (action === 'in') return normalizeZoom(current + ZOOM_STEP);
  return normalizeZoom(current - ZOOM_STEP);
}

export function zoomPercent(level: number): number {
  return Math.round(normalizeZoom(level) * 100);
}

export function parseStoredZoom(raw: string | null | undefined): number {
  if (raw == null) return DEFAULT_ZOOM;
  const trimmed = raw.trim();
  if (trimmed === '') return DEFAULT_ZOOM;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return DEFAULT_ZOOM;
  return normalizeZoom(parsed);
}

function actionFromKey(key: string): ZoomAction | null {
  if (key === '=' || key === '+') return 'in';
  if (key === '-' || key === '_') return 'out';
  if (key === '0') return 'reset';
  return null;
}

function actionFromCode(code: string): ZoomAction | null {
  if (code === 'Equal' || code === 'NumpadAdd') return 'in';
  if (code === 'Minus' || code === 'NumpadSubtract') return 'out';
  if (code === 'Digit0' || code === 'Numpad0') return 'reset';
  return null;
}

export function zoomActionFromEvent(event: ZoomKeyEvent, isMac: boolean): ZoomAction | null {
  const modifierHeld = isMac ? event.metaKey : event.ctrlKey;
  if (!modifierHeld || event.altKey) return null;
  return actionFromKey(event.key) ?? actionFromCode(event.code ?? '');
}
