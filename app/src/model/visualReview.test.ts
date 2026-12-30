import { describe, expect, it } from 'vitest';
import type { VisualReviewItem } from './pluginUi';
import { buildVisualReviewPrompt, describeRenderReport, isMobileVisualFrame, visualReviewDeviceLabel } from './visualReview';

const mobileItem: VisualReviewItem = {
  id: 'explore-results-design',
  title: 'Explore · risultati',
  kind: 'artifact',
  source: 'artifacts/explore-results-design/index.html',
  image: 'previews/explore-results-design.png',
  width: 390,
  height: 844,
  device: 'iphone',
  reason: 'artifact changed',
  report: {
    viewport: '390×844',
    document: '390×844',
    horizontalScroll: false,
    overflowElements: [],
    smallTapTargets: ['Cancella ricerca 36×36'],
    smallTapTargetCount: 1,
    tinyTextCount: 3,
    tinyText: ['cultura 11px', 'sociale 11px', 'civico 11px'],
    imageCount: 0,
    brokenImages: [],
  },
};

const desktopItem: VisualReviewItem = {
  id: 'landing-desktop',
  title: 'Landing',
  kind: 'artifact',
  source: 'artifacts/landing-desktop/index.html',
  image: 'previews/landing-desktop.png',
  width: 1440,
  height: 900,
  device: null,
  reason: 'HTML file written',
  report: { viewport: '1440×900', document: '1440×1300', horizontalScroll: false, overflowElements: ['hero 120→1500'], imageCount: 2, brokenImages: ['missing.png'] },
};

describe('visual review prompt', () => {
  it('classifies mobile frames and device labels', () => {
    expect(isMobileVisualFrame(mobileItem)).toBe(true);
    expect(isMobileVisualFrame(desktopItem)).toBe(false);
    expect(visualReviewDeviceLabel(mobileItem)).toBe('iPhone shell');
    expect(visualReviewDeviceLabel(desktopItem)).toBe('desktop frame');
  });

  it('describes the mobile render report with tap targets and tiny text', () => {
    const text = describeRenderReport(mobileItem.report, true);
    expect(text).toContain('viewport 390×844');
    expect(text).toContain('horizontal scroll: none');
    expect(text).toContain('tap targets under 44 px: 1 (Cancella ricerca 36×36)');
    expect(text).toContain('text under 12 px: 3 (cultura 11px; sociale 11px; civico 11px)');
    expect(text).toContain('0 images');
  });

  it('keeps desktop reports free of mobile-only checks', () => {
    const text = describeRenderReport(desktopItem.report, false);
    expect(text).toContain('viewport 1440×900');
    expect(text).toContain('elements past the edge: hero 120→1500');
    expect(text).toContain('2 images (1 broken: missing.png)');
    expect(text).not.toContain('tap targets');
    expect(describeRenderReport(null, true)).toContain('no render report');
  });

  it('builds the mandatory review prompt with screenshot, safe area and save rules', () => {
    const prompt = buildVisualReviewPrompt([mobileItem, desktopItem], 1, 3);
    expect(prompt).toContain('[Lantern visual review · automatic · round 1 of 3]');
    expect(prompt).toContain('Open every screenshot below with your image-reading tool and judge the real pixels');
    expect(prompt).toContain('never approve a screen from its source code alone');
    expect(prompt).toContain('1. Explore · risultati [artifact] — artifacts/explore-results-design/index.html');
    expect(prompt).toContain('Frame: 390×844 · iPhone shell · screenshot: previews/explore-results-design.png');
    expect(prompt).toContain('Mobile safe area: keep the top 47 px clear of content');
    expect(prompt).toContain('Do not draw a fake status bar');
    expect(prompt).toContain('Mobile checks: touch targets at least 44×44 px');
    expect(prompt).toContain('2. Landing [artifact] — artifacts/landing-desktop/index.html');
    expect(prompt).toContain('Frame: 1440×900 · desktop frame · screenshot: previews/landing-desktop.png');
    expect(prompt).toContain('bump rev and save project.json');
    expect(prompt).toContain('Captured because: artifact changed');
    expect(prompt).toContain('Visual review passed · <id>');
  });

  it('mentions component variants without asking for a project.json rev', () => {
    const component: VisualReviewItem = { ...desktopItem, id: 'button-solid', title: 'Button · Solid', kind: 'component', source: 'components/button/solid.html', image: 'previews/components-button-solid.png', width: 360, height: 240, device: null, report: null };
    const prompt = buildVisualReviewPrompt([component], 2, 3);
    expect(prompt).toContain('for component variants edit the variant HTML files and keep component ids, variant ids and chosen stable');
    expect(prompt).not.toContain('bump rev and save project.json');
    expect(prompt).toContain('1. Button · Solid [component] — components/button/solid.html');
  });
});
