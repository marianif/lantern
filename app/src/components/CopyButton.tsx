import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { copyText } from '../api/clipboard';
import { Icon } from './Icon';

type CopyState = 'idle' | 'copied' | 'failed';

export function CopyButton({
  text,
  label = 'Copy message',
  showLabel = false,
  className = '',
}: {
  text: string;
  label?: string;
  showLabel?: boolean;
  className?: string;
}) {
  const [state, setState] = useState<CopyState>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const handleCopy = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    try {
      await copyText(text);
      setState('copied');
    } catch {
      setState('failed');
    }
    timerRef.current = window.setTimeout(() => setState('idle'), 1600);
  };

  const visible = state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : label;
  const stateClass = state === 'idle' ? '' : ' is-' + state;
  return (
    <button
      type="button"
      className={'agent-copy-btn' + (showLabel ? ' with-label' : '') + stateClass + (className ? ' ' + className : '')}
      aria-label={visible}
      title={visible}
      onClick={(event) => void handleCopy(event)}
    >
      <Icon name={state === 'copied' ? 'check' : 'copy'} size={11} />
      {showLabel && <span>{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : label}</span>}
      <span className="visually-hidden" role="status" aria-live="polite">
        {state === 'copied' ? 'Copied to clipboard' : state === 'failed' ? 'Copy failed' : ''}
      </span>
    </button>
  );
}
