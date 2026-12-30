import type { VisualReviewItem } from './pluginUi';

export const VISUAL_REVIEW_MAX_ROUNDS = 3;
export const VISUAL_REVIEW_MAX_ITEMS = 8;

/** Frames at phone widths use the mobile checks (touch targets, small text, safe area). */
export function isMobileVisualFrame(item: Pick<VisualReviewItem, 'width' | 'height'>): boolean {
  return item.width <= 480 || (item.height > item.width && item.width <= 600);
}

export function visualReviewDeviceLabel(item: Pick<VisualReviewItem, 'device' | 'width' | 'height'>): string {
  if (item.device === 'iphone') return 'iPhone shell';
  return isMobileVisualFrame(item) ? 'mobile-width frame' : 'desktop frame';
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string').slice(0, 5) : [];
}

function positiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
}

/** One readable line summarising the host's render report for the prompt. */
export function describeRenderReport(report: Record<string, unknown> | null, mobile: boolean): string {
  if (!report) return 'no render report';
  if (typeof report.error === 'string' && report.error.trim()) return 'render report unavailable: ' + report.error.trim().slice(0, 120);
  const parts: string[] = [];
  if (typeof report.viewport === 'string') parts.push('viewport ' + report.viewport);
  if (typeof report.document === 'string') parts.push('document ' + report.document);
  if (report.horizontalScroll === true) {
    const overflow = stringList(report.overflowElements);
    parts.push('horizontal scroll: YES' + (overflow.length ? ' (' + overflow.join('; ') + ')' : ''));
  } else if (report.horizontalScroll === false) {
    const overflow = stringList(report.overflowElements);
    parts.push('horizontal scroll: none' + (overflow.length ? ' (elements past the edge: ' + overflow.join('; ') + ')' : ''));
  }
  if (report.bodyEmpty === true) parts.push('body is empty');
  if (mobile) {
    const tapCount = positiveInt(report.smallTapTargetCount) ?? (Array.isArray(report.smallTapTargets) ? report.smallTapTargets.length : null);
    if (tapCount !== null) {
      const taps = stringList(report.smallTapTargets);
      parts.push('tap targets under 44 px: ' + tapCount + (taps.length ? ' (' + taps.join('; ') + ')' : ''));
    }
    const tinyCount = positiveInt(report.tinyTextCount);
    if (tinyCount !== null) {
      const tiny = stringList(report.tinyText);
      parts.push('text under 12 px: ' + tinyCount + (tiny.length ? ' (' + tiny.join('; ') + ')' : ''));
    }
  }
  const imageCount = positiveInt(report.imageCount);
  if (imageCount !== null) {
    const broken = stringList(report.brokenImages);
    parts.push(imageCount + (imageCount === 1 ? ' image' : ' images') + (broken.length ? ' (' + broken.length + ' broken: ' + broken.join('; ') + ')' : ''));
  }
  return parts.length ? parts.join('; ') : 'no measured issues reported';
}

const SAFE_AREA_NOTE =
  'Mobile safe area: keep the top 47 px clear of content (the shell draws a 92×26 island at top center) and the bottom 34 px clear; the shell clips 46 px rounded corners. Do not draw a fake status bar, clock, signal or battery — the iPhone shell already frames the phone.';

/** Prompt for an automatic visual review turn sent by the Flow canvas plugin. */
export function buildVisualReviewPrompt(items: VisualReviewItem[], round: number, maxRounds: number): string {
  const hasArtifacts = items.some((item) => item.kind !== 'component');
  const hasComponents = items.some((item) => item.kind === 'component');
  const lines: string[] = [];
  lines.push('[Lantern visual review · automatic · round ' + round + ' of ' + maxRounds + ']');
  lines.push(
    'The Flow canvas re-rendered ' + (items.length === 1 ? 'this HTML file' : 'these HTML files') + '. Open every screenshot below with your image-reading tool and judge the real pixels before you reply — never approve a screen from its source code alone. Fix real visual problems (composition, hierarchy, spacing, overflow, contrast, touch targets, mobile safe area).',
  );
  const saveParts: string[] = [];
  if (hasArtifacts) saveParts.push('for artifact screens edit the HTML/CSS/JS files, bump rev and save project.json');
  if (hasComponents) saveParts.push('for component variants edit the variant HTML files and keep component ids, variant ids and chosen stable');
  lines.push('When you change files, ' + saveParts.join('; ') + ': the canvas captures new screenshots and asks for another review. Leave frames that are already good untouched.');
  lines.push('If your tools cannot open an image, say so explicitly and work from the render report and the source; never claim to have seen a screenshot you could not read.');
  lines.push('');
  items.forEach((item, index) => {
    const mobile = isMobileVisualFrame(item) || item.device === 'iphone';
    lines.push(
      (index + 1) + '. ' + item.title + ' [' + item.kind + '] — ' + item.source,
    );
    lines.push(
      '   Frame: ' + item.width + '×' + item.height + ' · ' + visualReviewDeviceLabel(item) + ' · screenshot: ' + item.image,
    );
    if (item.device === 'iphone') lines.push('   ' + SAFE_AREA_NOTE);
    lines.push('   Render report: ' + describeRenderReport(item.report, mobile) + '.');
    if (mobile) {
      lines.push('   Mobile checks: touch targets at least 44×44 px, text at least 12 px (body 15–16 px), one clear visual idea per screen, real imagery or illustration instead of only flat tiles and outline icons, no desktop-density shrink.');
    }
    if (item.reason) lines.push('   Captured because: ' + item.reason + '.');
  });
  lines.push('');
  lines.push('Reply with a short Visual review note: what you checked, what you changed, and end with "Visual review passed · <id>" for every frame that needs no further changes.');
  return lines.join('\n');
}
