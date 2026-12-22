import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ZOOM,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
  ZOOM_STORAGE_KEY,
  nextZoom,
  normalizeZoom,
  parseStoredZoom,
  zoomActionFromEvent,
  zoomPercent,
} from './zoom';
import type { ZoomKeyEvent } from './zoom';

function evt(partial: Partial<ZoomKeyEvent>): ZoomKeyEvent {
  return { key: '', code: undefined, metaKey: false, ctrlKey: false, altKey: false, ...partial };
}

describe('zoom constants', () => {
  it('exposes the expected bounds, step and storage key', () => {
    expect(ZOOM_MIN).toBe(0.7);
    expect(ZOOM_MAX).toBe(1.5);
    expect(ZOOM_STEP).toBe(0.1);
    expect(DEFAULT_ZOOM).toBe(1);
    expect(ZOOM_STORAGE_KEY).toBe('lantern-zoom-v1');
  });
});

describe('nextZoom', () => {
  it('steps in and out from 1', () => {
    expect(nextZoom(1, 'in')).toBe(1.1);
    expect(nextZoom(1, 'out')).toBe(0.9);
  });

  it('resets to 1', () => {
    expect(nextZoom(1.5, 'reset')).toBe(1);
    expect(nextZoom(0.7, 'reset')).toBe(1);
    expect(nextZoom(1.2, 'reset')).toBe(1);
  });

  it('stays float-stable across repeated steps', () => {
    let level = 1;
    const up: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      level = nextZoom(level, 'in');
      up.push(level);
    }
    expect(up).toEqual([1.1, 1.2, 1.3, 1.4, 1.5, 1.5, 1.5, 1.5]);
    expect(Object.is(up[0], 1.1)).toBe(true);
    expect(Object.is(up[1], 1.2)).toBe(true);
    expect(Object.is(up[2], 1.3)).toBe(true);
    expect(Object.is(up[3], 1.4)).toBe(true);
    expect(Object.is(up[4], 1.5)).toBe(true);

    level = 1;
    const down: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      level = nextZoom(level, 'out');
      down.push(level);
    }
    expect(down).toEqual([0.9, 0.8, 0.7, 0.7, 0.7, 0.7]);
    expect(Object.is(down[0], 0.9)).toBe(true);
    expect(Object.is(down[1], 0.8)).toBe(true);
    expect(Object.is(down[2], 0.7)).toBe(true);
  });

  it('round-trips from min to max in exact 0.1 steps', () => {
    let level = ZOOM_MIN;
    const seen: number[] = [level];
    for (let i = 0; i < 8; i += 1) {
      level = nextZoom(level, 'in');
      seen.push(level);
    }
    expect(seen).toEqual([0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5]);
  });

  it('clamps at both ends', () => {
    expect(nextZoom(ZOOM_MAX, 'in')).toBe(ZOOM_MAX);
    expect(nextZoom(ZOOM_MIN, 'out')).toBe(ZOOM_MIN);
    expect(nextZoom(1.45, 'in')).toBe(ZOOM_MAX);
    expect(nextZoom(0.75, 'out')).toBe(ZOOM_MIN);
  });
});

describe('normalizeZoom', () => {
  it('clamps to the supported range', () => {
    expect(normalizeZoom(5)).toBe(ZOOM_MAX);
    expect(normalizeZoom(1.51)).toBe(ZOOM_MAX);
    expect(normalizeZoom(-3)).toBe(ZOOM_MIN);
    expect(normalizeZoom(0.69)).toBe(ZOOM_MIN);
  });

  it('rounds to two decimals', () => {
    expect(normalizeZoom(1.234)).toBe(1.23);
    expect(normalizeZoom(1.236)).toBe(1.24);
    expect(normalizeZoom(0.704)).toBe(0.7);
    expect(normalizeZoom(1.25)).toBe(1.25);
    expect(normalizeZoom(1.505)).toBe(1.5);
  });

  it('falls back to the default for non-finite input', () => {
    expect(normalizeZoom(Number.NaN)).toBe(DEFAULT_ZOOM);
    expect(normalizeZoom(Number.POSITIVE_INFINITY)).toBe(DEFAULT_ZOOM);
    expect(normalizeZoom(Number.NEGATIVE_INFINITY)).toBe(DEFAULT_ZOOM);
  });
});

describe('zoomPercent', () => {
  it('returns whole percentages for normalized levels', () => {
    expect(zoomPercent(1)).toBe(100);
    expect(zoomPercent(1.1)).toBe(110);
    expect(zoomPercent(0.7)).toBe(70);
    expect(zoomPercent(1.5)).toBe(150);
    expect(zoomPercent(1.2)).toBe(120);
  });

  it('normalizes before converting', () => {
    expect(zoomPercent(9)).toBe(150);
    expect(zoomPercent(0.1)).toBe(70);
    expect(zoomPercent(1.234)).toBe(123);
    expect(zoomPercent(Number.NaN)).toBe(100);
  });
});

describe('parseStoredZoom', () => {
  it('parses valid stored values', () => {
    expect(parseStoredZoom('1.2')).toBe(1.2);
    expect(parseStoredZoom('1')).toBe(1);
    expect(parseStoredZoom(' 0.9 ')).toBe(0.9);
    expect(parseStoredZoom('1.234')).toBe(1.23);
  });

  it('clamps out-of-range stored values', () => {
    expect(parseStoredZoom('0.5')).toBe(0.7);
    expect(parseStoredZoom('0')).toBe(0.7);
    expect(parseStoredZoom('9')).toBe(1.5);
  });

  it('falls back to 1 for missing or invalid values', () => {
    expect(parseStoredZoom(null)).toBe(1);
    expect(parseStoredZoom(undefined)).toBe(1);
    expect(parseStoredZoom('')).toBe(1);
    expect(parseStoredZoom('   ')).toBe(1);
    expect(parseStoredZoom('abc')).toBe(1);
    expect(parseStoredZoom('NaN')).toBe(1);
    expect(parseStoredZoom('Infinity')).toBe(1);
    expect(parseStoredZoom('1.2px')).toBe(1);
  });
});

describe('zoomActionFromEvent', () => {
  it('detects Cmd shortcuts on macOS', () => {
    expect(zoomActionFromEvent(evt({ key: '=', code: 'Equal', metaKey: true }), true)).toBe('in');
    expect(zoomActionFromEvent(evt({ key: '+', code: 'Equal', metaKey: true }), true)).toBe('in');
    expect(zoomActionFromEvent(evt({ key: '-', code: 'Minus', metaKey: true }), true)).toBe('out');
    expect(zoomActionFromEvent(evt({ key: '_', code: 'Minus', metaKey: true }), true)).toBe('out');
    expect(zoomActionFromEvent(evt({ key: '0', code: 'Digit0', metaKey: true }), true)).toBe('reset');
  });

  it('supports Shift+= producing + and _', () => {
    expect(zoomActionFromEvent(evt({ key: '+', metaKey: true }), true)).toBe('in');
    expect(zoomActionFromEvent(evt({ key: '_', ctrlKey: true }), false)).toBe('out');
  });

  it('detects numpad codes', () => {
    expect(zoomActionFromEvent(evt({ code: 'NumpadAdd', metaKey: true }), true)).toBe('in');
    expect(zoomActionFromEvent(evt({ code: 'NumpadSubtract', metaKey: true }), true)).toBe('out');
    expect(zoomActionFromEvent(evt({ code: 'Numpad0', metaKey: true }), true)).toBe('reset');
    expect(zoomActionFromEvent(evt({ key: '7', code: 'Numpad7', metaKey: true }), true)).toBeNull();
  });

  it('falls back to code when key is empty or unknown', () => {
    expect(zoomActionFromEvent(evt({ key: '', code: 'Equal', metaKey: true }), true)).toBe('in');
    expect(zoomActionFromEvent(evt({ key: 'Unidentified', code: 'Minus', metaKey: true }), true)).toBe('out');
    expect(zoomActionFromEvent(evt({ key: 'Unidentified', code: 'Digit0', metaKey: true }), true)).toBe('reset');
    expect(zoomActionFromEvent(evt({ key: 'Dead', code: 'NumpadAdd', metaKey: true }), true)).toBe('in');
  });

  it('requires the platform modifier', () => {
    expect(zoomActionFromEvent(evt({ key: '=' }), true)).toBeNull();
    expect(zoomActionFromEvent(evt({ key: '=' }), false)).toBeNull();
    expect(zoomActionFromEvent(evt({ key: '=', ctrlKey: true }), true)).toBeNull();
    expect(zoomActionFromEvent(evt({ key: '=', metaKey: true }), false)).toBeNull();
  });

  it('ignores events with Alt held', () => {
    expect(zoomActionFromEvent(evt({ key: '=', metaKey: true, altKey: true }), true)).toBeNull();
    expect(zoomActionFromEvent(evt({ key: '-', ctrlKey: true, altKey: true }), false)).toBeNull();
    expect(zoomActionFromEvent(evt({ key: '0', metaKey: true, altKey: true }), true)).toBeNull();
  });

  it('uses Ctrl outside macOS', () => {
    expect(zoomActionFromEvent(evt({ key: '=', code: 'Equal', ctrlKey: true }), false)).toBe('in');
    expect(zoomActionFromEvent(evt({ key: '+', code: 'Equal', ctrlKey: true }), false)).toBe('in');
    expect(zoomActionFromEvent(evt({ key: '-', code: 'Minus', ctrlKey: true }), false)).toBe('out');
    expect(zoomActionFromEvent(evt({ key: '0', code: 'Digit0', ctrlKey: true }), false)).toBe('reset');
  });

  it('ignores unrelated keys even with the modifier held', () => {
    expect(zoomActionFromEvent(evt({ key: 'c', code: 'KeyC', metaKey: true }), true)).toBeNull();
    expect(zoomActionFromEvent(evt({ key: '1', code: 'Digit1', metaKey: true }), true)).toBeNull();
    expect(zoomActionFromEvent(evt({ key: '9', code: 'Digit9', metaKey: true }), true)).toBeNull();
    expect(zoomActionFromEvent(evt({ key: 'ArrowUp', code: 'ArrowUp', metaKey: true }), true)).toBeNull();
    expect(zoomActionFromEvent(evt({ key: 'r', code: 'KeyR', metaKey: true }), true)).toBeNull();
  });
});
