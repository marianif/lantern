const LANGUAGE_LABELS: Record<string, string> = {
  python: 'Python',
  typescript: 'TypeScript',
  tsx: 'React / TSX',
  javascript: 'JavaScript',
  jsx: 'React / JSX',
  rust: 'Rust',
  go: 'Go',
  shell: 'Shell',
  css: 'CSS',
  scss: 'SCSS',
  html: 'HTML',
  json: 'JSON',
  markdown: 'Markdown',
  yaml: 'YAML',
  sql: 'SQL',
  plaintext: 'Plain text',
};

export function languageDisplayName(language: string): string {
  return LANGUAGE_LABELS[language] ?? language;
}

export function LanguageGlyph({ language }: { language: string }) {
  if (language === 'python') {
    return (
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <path
          fill="#4b8bbe"
          d="M7.9 1.2c-2.1 0-2 .9-2 2v1.3h3.3v.7H3.6c-1.5 0-2.5 1-2.5 2.7 0 1.7 1 2.7 2.5 2.7h1V9.2c0-1.4 1.1-2.4 2.5-2.4h2.8c1.1 0 1.9-.9 1.9-2V2.9c0-1.1-1.2-1.7-3.9-1.7Z"
        />
        <path
          fill="#ffd43b"
          d="M8.1 14.8c2.1 0 2-.9 2-2v-1.3H6.8v-.7h5.6c1.5 0 2.5-1 2.5-2.7 0-1.7-1-2.7-2.5-2.7h-1v1.4c0 1.4-1.1 2.4-2.5 2.4H6.1c-1.1 0-1.9.9-1.9 2v1.9c0 1.1 1.2 1.7 3.9 1.7Z"
        />
        <circle cx="5.9" cy="3.1" r=".7" fill="var(--panel)" />
        <circle cx="10.1" cy="12.9" r=".7" fill="var(--panel)" />
      </svg>
    );
  }
  if (language === 'tsx' || language === 'jsx') {
    return (
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <g fill="none" stroke="#61dafb" strokeWidth="1">
          <ellipse cx="8" cy="8" rx="6.4" ry="2.5" />
          <ellipse cx="8" cy="8" rx="6.4" ry="2.5" transform="rotate(60 8 8)" />
          <ellipse cx="8" cy="8" rx="6.4" ry="2.5" transform="rotate(120 8 8)" />
        </g>
        <circle cx="8" cy="8" r="1.3" fill="#61dafb" />
      </svg>
    );
  }
  if (language === 'typescript' || language === 'javascript') {
    const isTs = language === 'typescript';
    return (
      <span className={`lang-badge ${isTs ? 'ts' : 'js'}`} aria-hidden="true">
        {isTs ? 'TS' : 'JS'}
      </span>
    );
  }
  if (language === 'rust') {
    return (
      <span className="lang-badge rust" aria-hidden="true">
        R
      </span>
    );
  }
  if (language === 'go') {
    return (
      <span className="lang-badge go" aria-hidden="true">
        GO
      </span>
    );
  }
  const fallback: Record<string, string> = {
    shell: '›_',
    css: '#',
    scss: '#',
    html: '<>',
    json: '{}',
    markdown: 'M',
    yaml: 'Y',
    sql: 'DB',
  };
  return (
    <span className="lang-badge neutral" aria-hidden="true">
      {fallback[language] ?? language.slice(0, 2).toUpperCase()}
    </span>
  );
}

export function LanguageIcons({ languages }: { languages: string[] }) {
  const unique = [...new Set(languages.filter(Boolean))];
  if (unique.length === 0) return null;
  return (
    <span className="repo-langs" role="group" aria-label={`Languages in the code map: ${unique.join(', ')}`}>
      {unique.map((language) => {
        const label = LANGUAGE_LABELS[language] ?? language;
        return (
          <span className="lang-icon" key={language} title={label} role="img" aria-label={label}>
            <LanguageGlyph language={language} />
          </span>
        );
      })}
    </span>
  );
}
