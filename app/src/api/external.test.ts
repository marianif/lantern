import { afterEach, describe, expect, it, vi } from 'vitest';
import { openExternalUrl, safeExternalUrl } from './external';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('external links', () => {
  it('allows only http and https URLs', () => {
    expect(safeExternalUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(safeExternalUrl('http://example.com')).toBe('http://example.com/');
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('file:///etc/passwd')).toBeNull();
    expect(safeExternalUrl('/relative/path')).toBeNull();
    expect(safeExternalUrl('')).toBeNull();
  });

  it('opens safe URLs in a new browser tab outside Tauri', async () => {
    const open = vi.fn();
    vi.stubGlobal('window', { open });
    await openExternalUrl('https://example.com/docs');
    expect(open).toHaveBeenCalledWith('https://example.com/docs', '_blank', 'noopener,noreferrer');
    open.mockClear();
    await openExternalUrl('javascript:alert(1)');
    expect(open).not.toHaveBeenCalled();
  });
});
