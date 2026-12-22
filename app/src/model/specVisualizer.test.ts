import { describe, expect, it } from 'vitest';
import { buildSpecVisualizerDocument, parseGoverningDoc, selectGoverningDocs } from './specVisualizer';

describe('spec visualizer', () => {
  it('selects specs and ADRs, ignoring README files and other markdown', () => {
    const picked = selectGoverningDocs([
      'README.md',
      'specs/README.md',
      'specs/TEMPLATE.md',
      'specs/0038-one.md',
      'specs/0040-two.md',
      'specs/nested/ignored.md',
      'docs/adr/0001-first.md',
      'docs/adr/README.md',
      'docs/notes.md',
      'src/features.tsx',
    ]);
    expect(picked.specs).toEqual(['specs/0040-two.md', 'specs/0038-one.md']);
    expect(picked.adrs).toEqual(['docs/adr/0001-first.md']);
  });

  it('parses the title, status and plain-language summary of a spec', () => {
    const text = [
      '# 0040 — Reicon icons',
      '',
      '> Design study note',
      '',
      '**Status:** verified (22 Dec 2026)',
      '**Editor:** agent',
      '',
      'The icon set is bundled locally behind one semantic adapter so call sites never name a vendor glyph.',
      '',
      '## Scope',
      'More text.',
    ].join('\n');
    const row = parseGoverningDoc('specs/0040-reicon-icons.md', text);
    expect(row.title).toBe('0040 — Reicon icons');
    expect(row.status).toBe('Verified');
    expect(row.ref).toBe('specs/0040-reicon-icons.md');
    expect(row.file).toBe('specs/0040-reicon-icons.md');
    expect(row.text).toContain('bundled locally behind one semantic adapter');
  });

  it('maps pending and accepted statuses and falls back when a document has no heading', () => {
    const pending = parseGoverningDoc('specs/0041-x.md', '# Feature X\n\nStatus: pending\n\nA longer paragraph explaining what this feature is meant to do for people reading it.\n');
    expect(pending.status).toBe('Pending');
    const adr = parseGoverningDoc('docs/adr/0003-choice.md', '# Use one channel\n\nStatus: Accepted\n\nOne WebSocket channel carries lobby state so the order of events stays predictable.\n');
    expect(adr.status).toBe('Accepted');
    const plain = parseGoverningDoc('specs/no-heading.md', 'No heading here.\nJust a plain paragraph that is long enough to be used as the summary text for this document.\n');
    expect(plain.title).toBe('No Heading');
    expect(plain.status).toBeUndefined();
    expect(plain.text).toContain('plain paragraph');
  });

  it('builds sections and stats and returns null when nothing is found', () => {
    const doc = buildSpecVisualizerDocument(
      'storyroom',
      [
        { path: 'specs/0002-b.md', text: '# Second spec\n\nStatus: verified\n\nThe second spec explains a real rule of the system in plain language for readers.\n' },
        { path: 'specs/0001-a.md', text: '# First spec\n\nStatus: pending\n\nThe first spec explains another rule of the system in plain language for readers.\n' },
      ],
      [{ path: 'docs/adr/0001-first.md', text: '# First decision\n\nStatus: accepted\n\nThis decision explains why one transport was chosen over the other options considered.\n' }],
    );
    expect(doc).not.toBeNull();
    expect(doc?.title).toBe('Governing docs');
    expect(doc?.lede).toContain('storyroom');
    expect(doc?.stats).toEqual([['2', 'specs'], ['1', 'ADR']]);
    expect(doc?.sections.map((section) => section.heading)).toEqual(['In force', 'Decisions']);
    expect(doc?.sections[0].rows.map((row) => row.title)).toEqual(['Second spec', 'First spec']);
    expect(buildSpecVisualizerDocument('storyroom', [], [])).toBeNull();
  });
});
