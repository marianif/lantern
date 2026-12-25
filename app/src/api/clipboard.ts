function inTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Copy plain text to the system clipboard.
 * Tauri uses the native clipboard plugin; browser/dev falls back to the Web Clipboard API
 * and finally to a hidden textarea + execCommand for webviews without clipboard permissions.
 */
export async function copyText(text: string): Promise<void> {
  if (inTauri()) {
    try {
      const { writeText } = await import('@tauri-apps/plugin-clipboard-manager');
      await writeText(text);
      return;
    } catch {
      // Fall through to the web APIs if the native plugin is unavailable.
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Permission denied or insecure context: try the legacy path.
    }
  }
  if (typeof document === 'undefined') throw new Error('Clipboard unavailable');
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '-1000px';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    document.body.removeChild(area);
  }
  if (!ok) throw new Error('Copy failed');
}
