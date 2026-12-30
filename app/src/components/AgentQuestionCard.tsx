import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { AgentElicitationAction } from '../api/bridge';
import type { AgentQuestionItem } from '../model/agent';
import {
  buildElicitationContent,
  createInitialElicitationValues,
  parseElicitationForm,
  type ElicitationFormField,
  type ElicitationValues,
} from '../model/agentElicitation';
import { Icon } from './Icon';

export interface AgentQuestionCardProps {
  item: AgentQuestionItem;
  providerName: string;
  subagentLabel?: string | null;
  variant: 'interactive' | 'record';
  onSubmit?: (requestId: string, action: AgentElicitationAction, content?: Record<string, unknown> | null) => Promise<void>;
}

const STATUS_LABELS: Record<AgentQuestionItem['status'], string> = {
  pending: 'waiting',
  answered: 'answered',
  declined: 'declined',
  cancelled: 'dismissed',
  expired: 'expired',
};

const IS_MAC = typeof navigator !== 'undefined' && /(Mac|iPod|iPhone|iPad)/.test(navigator.platform);
const ENTER_SHORTCUT = IS_MAC ? '⌘⏎' : 'Ctrl+⏎';
const BACK_SHORTCUT = IS_MAC ? '⌘[' : 'Alt+←';
const ENTER_ARIA = 'Meta+Enter Control+Enter';
const BACK_ARIA = IS_MAC ? 'Meta+[' : 'Alt+ArrowLeft';

function fieldInputId(requestId: string, key: string): string {
  return 'aq-' + requestId.replace(/[^A-Za-z0-9_-]/g, '_') + '-' + key.replace(/[^A-Za-z0-9_-]/g, '_');
}

function otherValue(field: ElicitationFormField, values: ElicitationValues): string {
  return field.otherKey && typeof values[field.otherKey] === 'string' ? (values[field.otherKey] as string) : '';
}

function hasDraftValue(field: ElicitationFormField, values: ElicitationValues): boolean {
  if (otherValue(field, values).trim()) return true;
  const value = values[field.key];
  if (field.kind === 'multi') return Array.isArray(value) && value.length > 0;
  if (field.kind === 'boolean') return value === true;
  if (typeof value === 'string') return value.trim().length > 0;
  return value !== undefined && value !== null;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) return !['radio', 'checkbox', 'button', 'submit'].includes(target.type);
  return target.isContentEditable;
}

export function AgentQuestionCard({ item, providerName, subagentLabel, variant, onSubmit }: AgentQuestionCardProps) {
  const form = useMemo(() => parseElicitationForm(item.schema), [item.schema]);
  const [values, setValues] = useState<ElicitationValues>(() => createInitialElicitationValues(form));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<AgentElicitationAction | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [customEditing, setCustomEditing] = useState(false);
  const rootRef = useRef<HTMLFormElement | null>(null);
  const headingRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLInputElement | null>>([]);
  const customInputRef = useRef<HTMLInputElement | null>(null);

  const supported = form.supported && form.fields.length > 0;
  const fields = form.fields;
  const total = fields.length;
  const currentIndex = Math.min(stepIndex, Math.max(0, total - 1));
  const field = supported ? fields[currentIndex] : null;

  useEffect(() => {
    setValues(createInitialElicitationValues(form));
    setErrors({});
    setSubmitError(null);
    setBusy(null);
    setStepIndex(0);
    setMinimized(false);
    setCustomEditing(false);
  }, [form, item.requestId]);

  // Focus the first control of the current question like OpenCode does (options, custom answer or text field).
  useEffect(() => {
    if (variant !== 'interactive' || item.status !== 'pending' || !supported || !field || minimized) return undefined;
    const raf = requestAnimationFrame(() => {
      if (field.kind === 'single' || field.kind === 'multi' || field.kind === 'boolean') {
        const first = optionRefs.current.find((el) => el && !el.disabled);
        if (first) first.focus();
        else if (field.otherKey) customInputRef.current?.focus();
      } else if (field.kind === 'text' || field.kind === 'number' || field.kind === 'integer') {
        optionRefs.current[0]?.focus();
      } else {
        headingRef.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [variant, item.status, item.requestId, supported, currentIndex, minimized, field]);

  const update = (key: string, value: unknown) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const respond = async (action: AgentElicitationAction, content: Record<string, unknown> | null = null) => {
    if (!onSubmit || busy) return;
    setSubmitError(null);
    setBusy(action);
    try {
      await onSubmit(item.requestId, action, content);
    } catch (error) {
      setBusy(null);
      setSubmitError(error instanceof Error ? error.message : String(error));
    }
  };

  const goToStep = (index: number) => {
    if (!supported || busy || index === currentIndex || index < 0 || index >= total) return;
    setStepIndex(index);
  };

  const submitCurrent = () => {
    if (!supported || busy || !field) return;
    const built = buildElicitationContent(form, values);
    const firstErrorIndex = fields.findIndex((candidate) => Boolean(built.errors[candidate.key]));
    if (firstErrorIndex >= 0) {
      setErrors(built.errors);
      if (firstErrorIndex !== currentIndex) setStepIndex(firstErrorIndex);
      else headingRef.current?.focus({ preventScroll: true });
      return;
    }
    setErrors({});
    void respond('accept', built.content);
  };

  const goNext = () => {
    if (!supported || busy || !field) return;
    const built = buildElicitationContent(form, values);
    if (built.errors[field.key]) {
      setErrors(built.errors);
      headingRef.current?.focus({ preventScroll: true });
      return;
    }
    setErrors((prev) => {
      if (!prev[field.key]) return prev;
      const next = { ...prev };
      delete next[field.key];
      return next;
    });
    if (currentIndex < total - 1) {
      setStepIndex(currentIndex + 1);
      return;
    }
    submitCurrent();
  };

  const handlePrimary = () => {
    if (!supported || busy) return;
    if (currentIndex < total - 1) goNext();
    else submitCurrent();
  };

  const selectOption = (optionIndex: number) => {
    if (!field || busy) return;
    if (field.kind !== 'single' && field.kind !== 'multi') return;
    const option = field.options[optionIndex];
    if (!option) return;
    if (field.kind === 'single') {
      update(field.key, option.value);
    } else {
      const selected = Array.isArray(values[field.key]) ? (values[field.key] as unknown[]) : [];
      const next = selected.includes(option.value) ? selected.filter((value) => value !== option.value) : [...selected, option.value];
      update(field.key, next);
    }
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLFormElement>) => {
    if (variant !== 'interactive' || item.status !== 'pending' || event.defaultPrevented) return;
    if (event.key === 'Escape') {
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!busy) void respond('cancel');
      return;
    }
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.altKey && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (!busy) handlePrimary();
      return;
    }
    const backCombo = IS_MAC
      ? mod && !event.ctrlKey && !event.altKey && event.key === '['
      : event.altKey && !mod && event.key === 'ArrowLeft';
    if (backCombo) {
      event.preventDefault();
      if (!busy && supported && currentIndex > 0) goToStep(currentIndex - 1);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (busy || !supported || !field || minimized) return;
    if (isTypingTarget(event.target)) return;

    if (/^[1-9]$/.test(event.key)) {
      const index = Number(event.key) - 1;
      if (field.kind === 'single' || field.kind === 'multi') {
        if (index < field.options.length) {
          event.preventDefault();
          selectOption(index);
          optionRefs.current[index]?.focus();
          return;
        }
        if (index === field.options.length && field.otherKey) {
          event.preventDefault();
          customInputRef.current?.focus();
          return;
        }
      } else if (field.kind === 'boolean' && index === 0) {
        event.preventDefault();
        update(field.key, values[field.key] !== true);
        optionRefs.current[0]?.focus();
        return;
      }
    }

    if (field.kind === 'single' || field.kind === 'multi') {
      const focusables: HTMLInputElement[] = optionRefs.current.filter((el): el is HTMLInputElement => Boolean(el));
      if (field.otherKey && customInputRef.current) focusables.push(customInputRef.current);
      if (!focusables.length) return;
      const active = document.activeElement instanceof HTMLInputElement ? document.activeElement : null;
      const at = active ? focusables.indexOf(active) : -1;
      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
        event.preventDefault();
        focusables[(at < 0 ? 0 : at + 1) % focusables.length].focus();
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
        event.preventDefault();
        focusables[at <= 0 ? focusables.length - 1 : at - 1].focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        focusables[0].focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        focusables[focusables.length - 1].focus();
      }
    }
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handlePrimary();
  };

  if (variant === 'record' || item.status !== 'pending') {
    const state = item.status === 'pending' ? 'pending' : item.status;
    return (
      <div className={'agent-question-record status-' + state} role="group" aria-label="Agent question">
        <div className="agent-question-record-head">
          <span className="agent-question-kicker"><Icon name="shield" size={11} /> Question · {providerName}{subagentLabel ? ' · ' + subagentLabel : ''}</span>
          <span className={'agent-question-tag status-' + state}>{STATUS_LABELS[item.status]}</span>
        </div>
        <p className="agent-question-message">{item.message}</p>
        {item.status === 'pending' ? (
          <p className="agent-question-record-note">Waiting for your answer below.</p>
        ) : item.status === 'answered' ? (
          <p className="agent-question-answer"><b>Your answer</b> · {item.answerSummary || 'Answered'}</p>
        ) : item.answerSummary ? (
          <p className="agent-question-answer muted">{item.answerSummary}</p>
        ) : null}
      </div>
    );
  }

  const originLabel = subagentLabel ? ' · ' + subagentLabel : '';

  if (!supported) {
    return (
      <form
        ref={rootRef}
        className="agent-question-card"
        onSubmit={(event) => event.preventDefault()}
        onKeyDown={handleKeyDown}
        aria-label={'Question from ' + providerName}
        noValidate
      >
        <div className="agent-question-body">
          <header className="agent-question-header">
            <div className="agent-question-header-top">
              <div className="agent-question-header-title" title={'Question from ' + providerName + originLabel}>Question{originLabel}</div>
            </div>
          </header>
          <div className="agent-question-details">
            <p className="agent-question-context">{item.message}</p>
          </div>
          <div className="agent-question-content">
            <div className="agent-question-unsupported" role="alert">
              <Icon name="alert" size={13} />
              <span>{form.error || 'The agent asked a question without form fields.'}</span>
            </div>
            {submitError && <p className="agent-question-error" role="alert">{submitError}</p>}
          </div>
        </div>
        <footer className="agent-question-foot">
          <button type="button" className="agent-question-btn quiet" onClick={() => void respond('decline')} disabled={Boolean(busy)} title="Let the agent continue without your answers">
            {busy === 'decline' ? <span className="spinner small" aria-hidden="true" /> : null}
            {busy === 'decline' ? 'Declining…' : 'Decline'}
          </button>
          <div className="agent-question-nav">
            <button type="button" className="agent-question-btn secondary" data-question-action="dismiss" onClick={() => void respond('cancel')} disabled={Boolean(busy)} title="Dismiss question (Esc)" aria-keyshortcuts="Escape">
              Dismiss
            </button>
          </div>
        </footer>
      </form>
    );
  }

  const activeField = field as ElicitationFormField;
  const fieldValidation = buildElicitationContent(form, values);
  const canAdvance = !fieldValidation.errors[activeField.key];
  const isLast = currentIndex === total - 1;
  const headingId = fieldInputId(item.requestId, 'heading-' + activeField.key);
  const displayError = errors[activeField.key] || (hasDraftValue(activeField, values) ? fieldValidation.errors[activeField.key] : undefined);
  const message = item.message.trim();
  const showContext = Boolean(message) && message !== activeField.label.trim();
  const isChoice = activeField.kind === 'single' || activeField.kind === 'multi';
  const selectHint = activeField.kind === 'multi' ? 'Select all that apply' : activeField.kind === 'single' ? 'Select one' : null;
  const hint = activeField.description || selectHint;
  const titleSummary = total > 1 ? 'Question ' + (currentIndex + 1) + ' of ' + total : 'Question';
  const headerTitle = titleSummary + originLabel;
  const selectedValue = values[activeField.key];
  const selectedList = activeField.kind === 'multi' && Array.isArray(selectedValue) ? (selectedValue as unknown[]) : [];
  const other = otherValue(activeField, values);
  const groupName = fieldInputId(item.requestId, activeField.key);
  const groupLabelId = headingId;
  const groupProps = isChoice
    ? { role: activeField.kind === 'multi' ? 'group' : 'radiogroup', 'aria-labelledby': groupLabelId }
    : {};

  return (
    <form
      ref={rootRef}
      className={'agent-question-card' + (minimized ? ' is-minimized' : '')}
      onSubmit={handleFormSubmit}
      onKeyDown={handleKeyDown}
      aria-label={'Question from ' + providerName}
      noValidate
    >
      <div className="agent-question-body">
        <header className="agent-question-header">
          <div className="agent-question-header-top">
            <div className="agent-question-header-title" title={'Question from ' + providerName + originLabel}>{headerTitle}</div>
            <div className="agent-question-header-actions">
              {total > 1 && (
                <div className="agent-question-progress" role="group" aria-label="Question progress">
                  {fields.map((entry, index) => {
                    const cls = index === currentIndex ? ' active' : hasDraftValue(entry, values) ? ' done' : '';
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        className={'agent-question-seg' + cls}
                        disabled={Boolean(busy)}
                        onClick={() => goToStep(index)}
                        aria-label={'Question ' + (index + 1) + ': ' + entry.label}
                        aria-current={index === currentIndex ? 'step' : undefined}
                      />
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                className="agent-question-minimize"
                onClick={() => setMinimized((value) => !value)}
                disabled={Boolean(busy)}
                aria-label={minimized ? 'Restore question' : 'Minimize question'}
                aria-expanded={!minimized}
                title={minimized ? 'Restore question' : 'Minimize question'}
              >
                <Icon name="chevronDown" size={14} />
              </button>
            </div>
          </div>
          <div className="agent-question-details">
            {showContext && <p className="agent-question-context">{message}</p>}
            <div className="agent-question-text" id={headingId} ref={headingRef} tabIndex={-1}>{activeField.label}</div>
            {hint && <p className="agent-question-hint">{hint}</p>}
          </div>
        </header>

        {!minimized && (
          <div className="agent-question-content">
            {isChoice ? (
              <div className={'agent-question-options' + (activeField.kind === 'multi' ? ' multi' : '')} {...groupProps}>
                {activeField.options.map((option, index) => {
                  const checked = activeField.kind === 'multi' ? selectedList.includes(option.value) : selectedValue === option.value;
                  return (
                    <label key={String(option.value)} className={'agent-question-option' + (checked ? ' selected' : '')} data-picked={checked ? 'true' : 'false'}>
                      <input
                        ref={(element) => {
                          optionRefs.current[index] = element;
                        }}
                        type={activeField.kind === 'multi' ? 'checkbox' : 'radio'}
                        name={activeField.kind === 'multi' ? undefined : groupName}
                        checked={checked}
                        disabled={Boolean(busy)}
                        onChange={() => selectOption(index)}
                      />
                      <span className="agent-question-option-main">
                        <span className="agent-question-option-label">{option.label}</span>
                        {option.description && <span className="agent-question-option-desc">{option.description}</span>}
                      </span>
                    </label>
                  );
                })}
                {activeField.otherKey && (
                  <div
                    className={'agent-question-option agent-question-custom-option' + (other.trim() ? ' selected' : '') + (customEditing ? ' editing' : '')}
                    data-custom="true"
                    data-picked={other.trim() ? 'true' : 'false'}
                    data-editing={customEditing ? 'true' : 'false'}
                    onMouseDown={(event) => {
                      if (event.target === customInputRef.current) return;
                      event.preventDefault();
                      customInputRef.current?.focus();
                    }}
                  >
                    <span className={'agent-question-custom-mark ' + (activeField.kind === 'multi' ? 'checkbox' : 'radio')} aria-hidden="true">
                      {other.trim() ? (activeField.kind === 'multi' ? <Icon name="check" size={11} /> : <span />) : null}
                    </span>
                    <input
                      ref={customInputRef}
                      id={fieldInputId(item.requestId, activeField.otherKey)}
                      className="agent-question-custom-input"
                      type="text"
                      value={other}
                      placeholder="Type your own answer…"
                      aria-label="Type your own answer…"
                      disabled={Boolean(busy)}
                      autoComplete="off"
                      spellCheck={false}
                      onFocus={() => setCustomEditing(true)}
                      onBlur={() => setCustomEditing(false)}
                      onChange={(event) => update(activeField.otherKey as string, event.target.value)}
                      onKeyDown={(event) => {
                        if (event.metaKey || event.ctrlKey || event.altKey) return;
                        if (event.key === 'Escape' || event.key === 'Enter') {
                          event.preventDefault();
                          event.stopPropagation();
                          event.currentTarget.blur();
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            ) : activeField.kind === 'boolean' ? (
              <div className="agent-question-options">
                <label className={'agent-question-option' + (selectedValue === true ? ' selected' : '')} data-picked={selectedValue === true ? 'true' : 'false'}>
                  <input
                    ref={(element) => {
                      optionRefs.current[0] = element;
                    }}
                    type="checkbox"
                    checked={selectedValue === true}
                    disabled={Boolean(busy)}
                    onChange={(event) => update(activeField.key, event.target.checked)}
                  />
                  <span className="agent-question-option-main">
                    <span className="agent-question-option-label">Yes</span>
                  </span>
                </label>
              </div>
            ) : activeField.kind === 'text' ? (
              <div className="agent-question-field">
                <input
                  ref={(element) => {
                    optionRefs.current[0] = element;
                  }}
                  id={fieldInputId(item.requestId, activeField.key)}
                  className="agent-question-input"
                  type="text"
                  value={typeof selectedValue === 'string' ? selectedValue : ''}
                  maxLength={activeField.maxLength ?? undefined}
                  disabled={Boolean(busy)}
                  autoComplete="off"
                  spellCheck={false}
                  aria-labelledby={headingId}
                  onChange={(event) => update(activeField.key, event.target.value)}
                />
              </div>
            ) : (
              <div className="agent-question-field">
                <input
                  ref={(element) => {
                    optionRefs.current[0] = element;
                  }}
                  id={fieldInputId(item.requestId, activeField.key)}
                  className="agent-question-input"
                  type="number"
                  inputMode={activeField.kind === 'integer' ? 'numeric' : 'decimal'}
                  step={activeField.kind === 'integer' ? 1 : 'any'}
                  min={activeField.minimum ?? undefined}
                  max={activeField.maximum ?? undefined}
                  value={typeof selectedValue === 'string' ? selectedValue : ''}
                  disabled={Boolean(busy)}
                  aria-labelledby={headingId}
                  onChange={(event) => update(activeField.key, event.target.value)}
                />
              </div>
            )}
            {displayError && <p className="agent-question-error" role="alert">{displayError}</p>}
            {submitError && <p className="agent-question-error" role="alert">{submitError}</p>}
          </div>
        )}
      </div>

      <footer className="agent-question-foot">
        <button
          type="button"
          className="agent-question-btn quiet"
          data-question-action="dismiss"
          onClick={() => void respond('cancel')}
          disabled={Boolean(busy)}
          title="Dismiss question (Esc)"
          aria-keyshortcuts="Escape"
        >
          {busy === 'cancel' ? <span className="spinner small" aria-hidden="true" /> : null}
          {busy === 'cancel' ? 'Dismissing…' : 'Dismiss'}
        </button>
        <div className="agent-question-nav">
          {currentIndex > 0 && (
            <button
              type="button"
              className="agent-question-btn secondary"
              data-question-action="back"
              onClick={() => goToStep(currentIndex - 1)}
              disabled={Boolean(busy)}
              title={'Back (' + BACK_SHORTCUT + ')'}
              aria-keyshortcuts={BACK_ARIA}
            >
              Back
            </button>
          )}
          <button
            type="submit"
            className={'agent-question-btn ' + (isLast ? 'primary' : 'secondary')}
            data-question-action={isLast ? 'submit' : 'next'}
            disabled={Boolean(busy) || !canAdvance}
            title={(isLast ? 'Submit' : 'Next') + ' (' + ENTER_SHORTCUT + ')'}
            aria-keyshortcuts={ENTER_ARIA}
          >
            {busy === 'accept' ? <span className="spinner small" aria-hidden="true" /> : null}
            {busy === 'accept' ? 'Sending…' : isLast ? 'Submit' : 'Next'}
            {busy !== 'accept' && <span className="agent-question-shortcut" aria-hidden="true">{ENTER_SHORTCUT}</span>}
          </button>
        </div>
      </footer>
    </form>
  );
}
