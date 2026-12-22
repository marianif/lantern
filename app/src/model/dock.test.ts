import { describe, expect, it } from 'vitest';
import {
  AGENT_DOCK_DEFAULT_WIDTH,
  AGENT_DOCK_MAX_WIDTH,
  AGENT_DOCK_MIN_WIDTH,
  clampAgentDockWidth,
  maxAgentDockWidth,
  parseAgentDockPrefs,
  serializeAgentDockPrefs,
} from './dock';

describe('agent dock sizing', () => {
  it('caps the dock while keeping the stage usable', () => {
    expect(maxAgentDockWidth(1440, true)).toBe(AGENT_DOCK_MAX_WIDTH);
    expect(maxAgentDockWidth(1280, true)).toBe(516);
    expect(maxAgentDockWidth(1024, true)).toBe(AGENT_DOCK_MIN_WIDTH);
    expect(maxAgentDockWidth(1280, false)).toBe(640);
    expect(maxAgentDockWidth(900, true)).toBe(AGENT_DOCK_MIN_WIDTH);
  });

  it('clamps widths to the allowed range and viewport', () => {
    expect(clampAgentDockWidth(120, 1440, true)).toBe(AGENT_DOCK_MIN_WIDTH);
    expect(clampAgentDockWidth(999, 1440, true)).toBe(AGENT_DOCK_MAX_WIDTH);
    expect(clampAgentDockWidth(600, 1280, true)).toBe(516);
    expect(clampAgentDockWidth(600, 1280, false)).toBe(600);
    expect(clampAgentDockWidth(Number.NaN, 1440, true)).toBe(AGENT_DOCK_DEFAULT_WIDTH);
    expect(clampAgentDockWidth(399.6, 1440, true)).toBe(400);
  });

  it('parses stored preferences defensively and round-trips them', () => {
    expect(parseAgentDockPrefs(null)).toEqual({ open: true, width: 340 });
    expect(parseAgentDockPrefs('not json')).toEqual({ open: true, width: 340 });
    expect(parseAgentDockPrefs('{"open":false,"width":420}')).toEqual({ open: false, width: 420 });
    expect(parseAgentDockPrefs('{"open":"nope","width":9999}')).toEqual({ open: true, width: AGENT_DOCK_MAX_WIDTH });
    expect(parseAgentDockPrefs('{"width":10}')).toEqual({ open: true, width: AGENT_DOCK_MIN_WIDTH });
    expect(serializeAgentDockPrefs({ open: false, width: 480 })).toBe('{"open":false,"width":480}');
    expect(serializeAgentDockPrefs({ open: true, width: 9999 })).toBe('{"open":true,"width":640}');
  });
});