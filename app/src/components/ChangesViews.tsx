import type { ChangeUnit, ParsedDiff } from '../model/changes';

export const KIND_LABEL: Record<ChangeUnit['kind'], string> = {
  new_boundary: 'New boundary',
  state_shape: 'State shape',
  consumer: 'Consumer',
  fix: 'Fix / small',
};

export function DiffBlock({
  parsed,
  title,
  emptyText,
  truncatedText,
}: {
  parsed: ParsedDiff;
  title?: string;
  emptyText?: string;
  truncatedText?: string;
}) {
  if (parsed.lines.length === 0) {
    return <div className="diff-empty">{emptyText ?? 'No textual diff hunk is available for this file in the working tree.'}</div>;
  }
  return (
    <div className="diff-block">
      {title && <div className="diff-title">{title}</div>}
      <div className="diff-lines" role="region" aria-label="Unified diff">
        {parsed.lines.map((line, index) => (
          <div className={`dl dl-${line.type}`} key={index}>
            <span className="dl-num">{line.oldLine ?? ''}</span>
            <span className="dl-num">{line.newLine ?? ''}</span>
            <span className="dl-sign">
              {line.type === 'add' ? '+' : line.type === 'remove' ? '−' : line.type === 'context' ? ' ' : ''}
            </span>
            <span className="dl-text">{line.text || ' '}</span>
          </div>
        ))}
      </div>
      {parsed.truncated && (
        <div className="diff-truncated">
          {truncatedText ?? 'Diff is long; preview truncated. Open the file for the full text.'}
        </div>
      )}
    </div>
  );
}
