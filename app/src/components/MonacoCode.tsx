import { useEffect, useRef } from 'react';
import Editor, { loader, type BeforeMount, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/language/typescript/ts.worker?worker';
import type { ResolvedTheme } from '../types';
import type { LspMarker } from '../model/lsp';

loader.config({ monaco });

(self as unknown as { MonacoEnvironment: { getWorker: (_moduleId: string, label: string) => Worker } }).MonacoEnvironment = {
  getWorker(_moduleId: string, label: string) {
    if (label === 'json') return new jsonWorker();
    if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker();
    if (label === 'typescript' || label === 'javascript') return new tsWorker();
    return new editorWorker();
  },
};

const DARK_RULES = [
  { token: 'keyword', foreground: 'b392f0' },
  { token: 'string', foreground: '8fc79a' },
  { token: 'number', foreground: 'c7a3e0' },
  { token: 'comment', foreground: '707780', fontStyle: 'italic' },
  { token: 'type', foreground: '86c8e8' },
  { token: 'type.identifier', foreground: '86c8e8' },
  { token: 'identifier', foreground: 'd6d6d6' },
  { token: 'delimiter', foreground: '9da0a8' },
  { token: 'function', foreground: 'e0b080' },
  { token: 'decorator', foreground: 'e2b36f' },
  { token: 'variable', foreground: 'd6d6d6' },
  { token: 'constant', foreground: 'c7a3e0' },
];

const LIGHT_RULES = [
  { token: 'keyword', foreground: '8b3dbb' },
  { token: 'string', foreground: '2f7d4f' },
  { token: 'number', foreground: '8f4bb8' },
  { token: 'comment', foreground: '9b9a97', fontStyle: 'italic' },
  { token: 'type', foreground: '1f6fb2' },
  { token: 'type.identifier', foreground: '1f6fb2' },
  { token: 'identifier', foreground: '37352f' },
  { token: 'delimiter', foreground: '6f6e69' },
  { token: 'function', foreground: 'b45309' },
  { token: 'decorator', foreground: '9a5b13' },
  { token: 'variable', foreground: '37352f' },
  { token: 'constant', foreground: '8f4bb8' },
];

const beforeMount: BeforeMount = (instance) => {
  instance.editor.defineTheme('lantern-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: DARK_RULES,
    colors: {
      'editor.background': '#1e1e1e',
      'editor.foreground': '#d6d6d6',
      'editorGutter.background': '#1e1e1e',
      'editorLineNumber.foreground': '#5f5f5f',
      'editorLineNumber.activeForeground': '#adadad',
      'editor.lineHighlightBackground': '#222a33',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#264f78',
      'editor.inactiveSelectionBackground': '#1f3a57',
      'editorCursor.foreground': '#6aa6f8',
      'editorIndentGuide.background1': '#2f2f2f',
      'editorIndentGuide.activeBackground1': '#424242',
      'editorWidget.background': '#202020',
      'editorWidget.border': '#2f2f2f',
      'editorSuggestWidget.background': '#202020',
      'editorOverviewRuler.border': '#00000000',
      'scrollbarSlider.background': '#3a3a3a66',
      'scrollbarSlider.hoverBackground': '#4a4a4a99',
      'scrollbarSlider.activeBackground': '#555555aa',
    },
  });
  instance.editor.defineTheme('lantern-light', {
    base: 'vs',
    inherit: true,
    rules: LIGHT_RULES,
    colors: {
      'editor.background': '#f7f7f5',
      'editor.foreground': '#37352f',
      'editorGutter.background': '#f7f7f5',
      'editorLineNumber.foreground': '#a9a8a3',
      'editorLineNumber.activeForeground': '#6a6964',
      'editor.lineHighlightBackground': '#eef4fb',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#d6e8fa',
      'editor.inactiveSelectionBackground': '#e6eff9',
      'editorCursor.foreground': '#2383e2',
      'editorIndentGuide.background1': '#e6e6e4',
      'editorIndentGuide.activeBackground1': '#d3d3d0',
      'editorWidget.background': '#ffffff',
      'editorWidget.border': '#e6e6e4',
      'editorSuggestWidget.background': '#ffffff',
      'editorOverviewRuler.border': '#00000000',
      'scrollbarSlider.background': '#0000001f',
      'scrollbarSlider.hoverBackground': '#00000033',
      'scrollbarSlider.activeBackground': '#00000044',
    },
  });
};

export interface CursorPosition {
  line: number;
  column: number;
}

export interface MonacoAnchorRange {
  startLine: number;
  endLine: number;
}

export function MonacoCode({
  value,
  filePath,
  language,
  theme,
  onCursor,
  highlight = null,
  markers = [],
  selectSpan = true,
}: {
  value: string;
  filePath: string;
  language: string;
  theme: ResolvedTheme;
  onCursor?: (position: CursorPosition) => void;
  highlight?: MonacoAnchorRange | null;
  markers?: LspMarker[];
  /** Stop/Proof selects the span; the guided tour only tints it so the code stays quiet to read. */
  selectSpan?: boolean;
}) {
  const cursorDisposable = useRef<monaco.IDisposable | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const decorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);

  const applyAnchor = (editor: monaco.editor.IStandaloneCodeEditor, range: MonacoAnchorRange | null) => {
    const model = editor.getModel();
    const collection = decorationsRef.current ?? editor.createDecorationsCollection([]);
    decorationsRef.current = collection;
    if (!range || !model) {
      collection.clear();
      return;
    }
    const lineCount = model.getLineCount();
    const start = Math.max(1, Math.min(range.startLine, lineCount));
    const end = Math.max(start, Math.min(range.endLine, lineCount));
    const endColumn = Math.max(1, model.getLineMaxColumn(end));
    collection.set([
      {
        range: new monaco.Range(start, 1, end, endColumn),
        options: {
          isWholeLine: true,
          className: 'lantern-anchor-line',
          linesDecorationsClassName: 'lantern-anchor-gutter',
          overviewRuler: {
            color: '#6aa6f8',
            darkColor: '#6aa6f8',
            position: monaco.editor.OverviewRulerLane.Full,
          },
        },
      },
    ]);
    if (selectSpan) {
      // Keep the caret at the start of the proof range while selecting the whole span.
      editor.setSelection(new monaco.Selection(end, endColumn, start, 1));
    }
    editor.revealLineInCenterIfOutsideViewport(start, monaco.editor.ScrollType.Immediate);
  };

  const applyMarkers = (editor: monaco.editor.IStandaloneCodeEditor, list: LspMarker[]) => {
    const model = editor.getModel();
    if (!model) return;
    monaco.editor.setModelMarkers(
      model,
      'lantern-lsp',
      list.map((marker) => ({
        ...marker,
        severity: marker.severity as monaco.MarkerSeverity,
      })),
    );
  };

  useEffect(() => {
    return () => {
      cursorDisposable.current?.dispose();
      cursorDisposable.current = null;
      const model = editorRef.current?.getModel();
      if (model) monaco.editor.setModelMarkers(model, 'lantern-lsp', []);
      decorationsRef.current?.clear();
      decorationsRef.current = null;
      editorRef.current = null;
    };
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (editor) applyMarkers(editor, markers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers]);

  useEffect(() => {
    const editor = editorRef.current;
    if (editor) applyAnchor(editor, highlight);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlight?.startLine, highlight?.endLine, filePath]);

  const handleMount: OnMount = (editor) => {
    editorRef.current = editor;
    cursorDisposable.current?.dispose();
    cursorDisposable.current = editor.onDidChangeCursorPosition((event) => {
      onCursor?.({ line: event.position.lineNumber, column: event.position.column });
    });
    applyAnchor(editor, highlight);
    applyMarkers(editor, markers);
    const position = editor.getPosition();
    if (position) onCursor?.({ line: position.lineNumber, column: position.column });
  };

  return (
    <div className="monaco-host" data-anchor-range={highlight ? `${highlight.startLine}-${highlight.endLine}` : ''}>
    <Editor
      height="100%"
      width="100%"
      path={filePath}
      language={language}
      value={value}
      theme={theme === 'dark' ? 'lantern-dark' : 'lantern-light'}
      beforeMount={beforeMount}
      onMount={handleMount}
      loading={<div className="monaco-loading">Loading Monaco editor…</div>}
      options={{
        readOnly: true,
        domReadOnly: true,
        ariaLabel: 'Read-only code view',
        readOnlyMessage: { value: 'Lantern is read-only in this phase. Files cannot be edited.' },
        fontFamily: '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: 12.5,
        lineHeight: 20,
        fontLigatures: false,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        renderLineHighlight: 'line',
        renderValidationDecorations: 'on',
        renderWhitespace: 'selection',
        lineNumbersMinChars: 4,
        glyphMargin: false,
        folding: true,
        overviewRulerLanes: 0,
        hideCursorInOverviewRuler: true,
        overviewRulerBorder: false,
        automaticLayout: true,
        padding: { top: 12, bottom: 16 },
        wordWrap: 'off',
        scrollbar: {
          verticalScrollbarSize: 10,
          horizontalScrollbarSize: 10,
          useShadows: false,
          alwaysConsumeMouseWheel: false,
        },
        stickyScroll: { enabled: false },
        bracketPairColorization: { enabled: false },
        guides: { indentation: true, bracketPairs: false },
      }}
    />
    </div>
  );
}
