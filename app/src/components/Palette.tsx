import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { filterPaletteItems, nextIndex } from '../model/state';
import type { PaletteItem } from '../model/palette';
import { Icon } from './Icon';

export function Palette({ items, onClose }: { items: PaletteItem[]; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => filterPaletteItems(items, query), [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const option = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    option?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, results]);

  const runItem = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => nextIndex(current, results.length, 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => nextIndex(current, results.length, -1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runItem(results[activeIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  let lastGroup = '';
  const activeId = results[activeIndex] ? `palette-opt-${results[activeIndex].id}` : undefined;

  return (
    <div
      className="scrim palette-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="palette-search">
          <Icon name="search" size={16} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Jump to a surface or run an action…"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            spellCheck={false}
          />
          <kbd className="kbd">esc</kbd>
        </div>
        <div className="palette-list" id="palette-list" role="listbox" ref={listRef} aria-label="Destinations">
          {results.length === 0 && <div className="palette-empty">No matching destinations.</div>}
          {results.map((item, index) => {
            const showHeader = item.group !== lastGroup;
            lastGroup = item.group;
            const active = index === activeIndex;
            return (
              <div key={item.id}>
                {showHeader && <div className="palette-group">{item.group}</div>}
                <button
                  type="button"
                  id={`palette-opt-${item.id}`}
                  role="option"
                  aria-selected={active}
                  data-active={active ? 'true' : 'false'}
                  className={`palette-item ${active ? 'active' : ''} ${item.available ? '' : 'planned'}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => runItem(item)}
                >
                  <span className="pi-main">
                    <span className="pi-label">{item.label}</span>
                    <span className="pi-desc">{item.description}</span>
                  </span>
                  {!item.available ? (
                    <span className="palette-planned">planned {item.plannedVersion}</span>
                  ) : active ? (
                    <span className="palette-enter">↵</span>
                  ) : null}
                </button>
              </div>
            );
          })}
        </div>
        <div className="palette-foot">
          <span>
            <kbd className="kbd">↑</kbd>
            <kbd className="kbd">↓</kbd> navigate
          </span>
          <span>
            <kbd className="kbd">↵</kbd> open
          </span>
          <span>
            <kbd className="kbd">esc</kbd> close
          </span>
          <span className="palette-foot-note">Planned items explain their milestone</span>
        </div>
      </div>
    </div>
  );
}
