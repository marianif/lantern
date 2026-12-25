const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:']);

/** Returns the normalized URL for an allowed external protocol, otherwise null. */
export function safeExternalUrl(href: string): string | null {
  const trimmed = href.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return EXTERNAL_PROTOCOLS.has(parsed.protocol) ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Open an http/https URL outside the app. Tauri uses the system browser through
 * the opener plugin; browser/dev uses a new tab. Other protocols are ignored.
 */
export async function openExternalUrl(href: string): Promise<void> {
  const url = safeExternalUrl(href);
  if (!url) return;
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
      return;
    } catch {
      // Fall through to window.open if the plugin rejects the URL.
    }
  }
  if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
}
