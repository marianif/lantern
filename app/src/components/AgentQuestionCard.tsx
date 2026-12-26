import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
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

function OptionList({
  field,
  requestId,
  values,
  disabled,
  headingId,
  onChange,
}: {
  field: ElicitationFormField;
  requestId: string;
  values: ElicitationValues;
  disabled: boolean;
  headingId: string;
  onChange: (key: string, value: unknown) => void;
}) {
  const selected = values[field.key];
  const multi = field.kind === 'multi';
  const selectedList = multi && Array.isArray(selected) ? (selected as unknown[]) : [];
  const other = otherValue(field, values);
  return (
    <div className="agent-question-options" role={multi ? 'group' : 'radiogroup'} aria-labelledby={headingId}>
      <div className="agent-question-option-list">
        {field.options.map((option) => {
          const id = fieldInputId(requestId, field.key + '-' + String(option.value));
          const checked = multi ? selectedList.includes(option.value) : selected === option.value;
          return (
            <label key={String(option.value)} htmlFor={id} className={'agent-question-option' + (checked ? ' selected' : '')}>
              <input
                id={id}
                type={multi ? 'checkbox' : 'radio'}
                name={multi ? undefined : fieldInputId(requestId, field.key)}
                checked={checked}
                disabled={disabled}
                onChange={() => {
                  if (multi) {
                    const next = checked ? selectedList.filter((value) => value !== option.value) : [...selectedList, option.value];
                    onChange(field.key, next);
                  } else {
                    onChange(field.key, option.value);
                  }
                }}
              />
              <span className="agent-question-option-text">
                <span className="agent-question-option-label">{option.label}</span>
                {option.description && <span className="agent-question-option-desc">{option.description}</span>}
              </span>
            </label>
          );
        })}
      </div>
      {field.otherKey && (
        <label className={'agent-question-other' + (other.trim() ? ' has-value' : '')} htmlFor={fieldInputId(requestId, field.otherKey)}>
          <span className="agent-question-other-label">{field.otherLabel || 'Other'}</span>
          <input
            id={fieldInputId(requestId, field.otherKey)}
            className="agent-question-input"
            type="text"
            value={other}
            placeholder={field.otherDescription || 'Type your own answer (optional)'}
            disabled={disabled}
            autoComplete="off"
            onChange={(event) => onChange(field.otherKey as string, event.target.value)}
          />
        </label>
      )}
    </div>
  );
}

function FieldControl({
  field,
  requestId,
  values,
  disabled,
  headingId,
  onChange,
}: {
  field: ElicitationFormField;
  requestId: string;
  values: ElicitationValues;
  disabled: boolean;
  headingId: string;
  onChange: (key: string, value: unknown) => void;
}) {
  if (field.kind === 'single' || field.kind === 'multi') {
    return <OptionList field={field} requestId={requestId} values={values} disabled={disabled} headingId={headingId} onChange={onChange} />;
  }
  const id = fieldInputId(requestId, field.key);
  const value = values[field.key];
  if (field.kind === 'boolean') {
    return (
      <label className="agent-question-inline" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          disabled={disabled}
          onChange={(event) => onChange(field.key, event.target.checked)}
        />
        <span>Yes</span>
      </label>
    );
  }
  if (field.kind === 'number' || field.kind === 'integer') {
    return (
      <input
        id={id}
        className="agent-question-input"
        type="number"
        inputMode={field.kind === 'integer' ? 'numeric' : 'decimal'}
        step={field.kind === 'integer' ? 1 : 'any'}
        min={field.minimum ?? undefined}
        max={field.maximum ?? undefined}
        value={typeof value === 'string' ? value : ''}
        disabled={disabled}
        aria-labelledby={headingId}
        onChange={(event) => onChange(field.key, event.target.value)}
      />
    );
  }
  if (field.kind === 'text') {
    return (
      <input
        id={id}
        className="agent-question-input"
        type="text"
        value={typeof value === 'string' ? value : ''}
        maxLength={field.maxLength ?? undefined}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        aria-labelledby={headingId}
        onChange={(event) => onChange(field.key, event.target.value)}
      />
    );
  }
  return (
    <p className="agent-question-desc">This field uses a format Lantern cannot display as a form. Decline to let the agent continue without an answer.</p>
  );
}

export function AgentQuestionCard({ item, providerName, subagentLabel, variant, onSubmit }: AgentQuestionCardProps) {
  const form = useMemo(() => parseElicitationForm(item.schema), [item.schema]);
  const [values, setValues] = useState<ElicitationValues>(() => createInitialElicitationValues(form));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<AgentElicitationAction | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [maxVisited, setMaxVisited] = useState(0);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const focusStepRef = useRef(false);

  useEffect(() => {
    setValues(createInitialElicitationValues(form));
    setErrors({});
    setSubmitError(null);
    setBusy(null);
    setStepIndex(0);
    setMaxVisited(0);
  }, [form, item.requestId]);

  const measureScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) {
      setHasMoreBelow(false);
      return;
    }
    const more = el.scrollHeight - el.scrollTop - el.clientHeight > 6;
    setHasMoreBelow((prev) => (prev === more ? prev : more));
  }, []);

  const supported = form.supported && form.fields.length > 0;
  const fields = form.fields;
  const total = fields.length;
  const currentIndex = Math.min(stepIndex, Math.max(0, total - 1));
  const field = supported ? fields[currentIndex] : null;

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) {
      setHasMoreBelow(false);
      return;
    }
    el.scrollTop = 0;
    measureScroll();
    const inner = el.firstElementChild;
    const observer = new ResizeObserver(measureScroll);
    observer.observe(el);
    if (inner) observer.observe(inner);
    window.addEventListener('resize', measureScroll);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measureScroll);
    };
  }, [measureScroll, currentIndex, supported, item.requestId]);

  useEffect(() => {
    if (!focusStepRef.current) return;
    focusStepRef.current = false;
    headingRef.current?.focus({ preventScroll: true });
  }, [currentIndex, item.requestId]);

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
          <p className="agent-question-record-note">Waiting for your answer above the composer.</p>
        ) : item.status === 'answered' ? (
          <p className="agent-question-answer"><b>Your answer</b> · {item.answerSummary || 'Answered'}</p>
        ) : item.answerSummary ? (
          <p className="agent-question-answer muted">{item.answerSummary}</p>
        ) : null}
      </div>
    );
  }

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
    if (!supported || busy || index === currentIndex || index < 0 || index >= total || index > maxVisited) return;
    focusStepRef.current = true;
    setStepIndex(index);
  };

  const goNext = () => {
    if (!supported || busy || !field) return;
    const built = buildElicitationContent(form, values);
    if (built.errors[field.key]) {
      setErrors(built.errors);
      return;
    }
    setErrors((prev) => {
      if (!prev[field.key]) return prev;
      const next = { ...prev };
      delete next[field.key];
      return next;
    });
    const next = Math.min(total - 1, currentIndex + 1);
    if (next === currentIndex) return;
    setMaxVisited((value) => Math.max(value, next));
    focusStepRef.current = true;
    setStepIndex(next);
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!supported || busy || !onSubmit || !field) return;
    if (currentIndex < total - 1) {
      goNext();
      return;
    }
    const built = buildElicitationContent(form, values);
    const firstErrorIndex = fields.findIndex((candidate) => Boolean(built.errors[candidate.key]));
    if (firstErrorIndex >= 0) {
      setErrors(built.errors);
      const target = built.errors[field.key] ? currentIndex : firstErrorIndex;
      if (target !== currentIndex) {
        focusStepRef.current = true;
        setStepIndex(target);
      } else {
        headingRef.current?.focus({ preventScroll: true });
      }
      return;
    }
    setErrors({});
    void respond('accept', built.content);
  };

  const header = (
    <header className="agent-question-head">
      <span className="agent-question-ask">{providerName} asks{subagentLabel ? ' · ' + subagentLabel : ''}</span>
      <div className="agent-question-head-right">
        {supported && total > 1 && (
          <span className="agent-question-step-count">{currentIndex + 1} / {total}</span>
        )}
        <button
          type="button"
          className="agent-question-btn quiet icon"
          onClick={() => void respond('cancel')}
          disabled={Boolean(busy)}
          aria-label={busy === 'cancel' ? 'Cancelling question' : 'Cancel question'}
          title="Cancel question"
        >
          {busy === 'cancel' ? <span className="spinner small" aria-hidden="true" /> : <Icon name="x" size={13} />}
        </button>
      </div>
    </header>
  );

  if (!supported) {
    return (
      <form className="agent-question-card" onSubmit={(event) => event.preventDefault()} aria-label={'Question from ' + providerName} noValidate>
        {header}
        <div className="agent-question-body-wrap">
          <div className="agent-question-scroll" ref={scrollerRef} tabIndex={0}>
            <div className="agent-question-scroll-inner">
              <p className="agent-question-message">{item.message}</p>
              <div className="agent-question-unsupported" role="alert">
                <Icon name="alert" size={12} />
                <span>{form.error || 'The agent asked a question without form fields.'}</span>
              </div>
              {submitError && <p className="agent-question-error" role="alert">{submitError}</p>}
            </div>
          </div>
        </div>
        <footer className="agent-question-foot">
          <button type="button" className="agent-question-btn quiet" onClick={() => void respond('decline')} disabled={Boolean(busy)} title="Let the agent continue without your answers">
            {busy === 'decline' ? 'Declining…' : 'Decline'}
          </button>
        </footer>
      </form>
    );
  }

  const fieldValidation = buildElicitationContent(form, values);
  const canAdvance = !fieldValidation.errors[field!.key];
  const isLast = currentIndex === total - 1;
  const headingId = fieldInputId(item.requestId, 'heading-' + field!.key);
  const displayError = errors[field!.key] || (hasDraftValue(field!, values) ? fieldValidation.errors[field!.key] : undefined);
  const showContext = item.message.trim() !== field!.label.trim();

  return (
    <form className="agent-question-card" onSubmit={handleFormSubmit} aria-label={'Question from ' + providerName} noValidate>
      {header}
      {total > 1 && (
        <div className="agent-question-progress" role="group" aria-label="Question progress">
          {fields.map((entry, index) => {
            const cls = index === currentIndex ? ' active' : index < currentIndex ? ' done' : '';
            const locked = Boolean(busy) || index > maxVisited;
            return (
              <button
                key={entry.key}
                type="button"
                className={'agent-question-seg' + cls}
                disabled={locked}
                onClick={() => goToStep(index)}
                aria-label={'Question ' + (index + 1) + ': ' + entry.label}
                aria-current={index === currentIndex ? 'step' : undefined}
              >
                <span />
              </button>
            );
          })}
        </div>
      )}
      <div className="agent-question-body-wrap">
        <div className="agent-question-scroll" ref={scrollerRef} tabIndex={0} onScroll={measureScroll}>
          <div className="agent-question-scroll-inner">
            {showContext && <p className="agent-question-message">{item.message}</p>}
            <div className="agent-question-title-row">
              <h3 className="agent-question-title" id={headingId} ref={headingRef} tabIndex={-1}>{field!.label}</h3>
              {field!.required && <span className="agent-question-required">Required</span>}
            </div>
            {field!.description && <p className="agent-question-desc">{field!.description}</p>}
            <FieldControl
              field={field!}
              requestId={item.requestId}
              values={values}
              disabled={Boolean(busy)}
              headingId={headingId}
              onChange={update}
            />
            {displayError && <p className="agent-question-error" role="alert">{displayError}</p>}
            {submitError && <p className="agent-question-error" role="alert">{submitError}</p>}
          </div>
        </div>
        {hasMoreBelow && <div className="agent-question-scroll-hint" aria-hidden="true">More below ↓</div>}
      </div>
      <footer className="agent-question-foot">
        <button
          type="button"
          className="agent-question-btn quiet"
          onClick={() => void respond('decline')}
          disabled={Boolean(busy)}
          title="Let the agent continue without your answers"
        >
          {busy === 'decline' ? 'Declining…' : 'Decline'}
        </button>
        <div className="agent-question-nav">
          <button type="button" className="agent-question-btn secondary" onClick={() => goToStep(currentIndex - 1)} disabled={Boolean(busy) || currentIndex === 0}>
            Back
          </button>
          <button
            type="submit"
            className="agent-question-btn primary"
            disabled={Boolean(busy) || !canAdvance}
          >
            {busy === 'accept' ? <span className="spinner small" aria-hidden="true" /> : null}
            {busy === 'accept' ? 'Sending…' : isLast ? 'Submit answers' : 'Next'}
            {busy === 'accept' ? null : <Icon name="arrowRight" size={12} />}
          </button>
        </div>
      </footer>
    </form>
  );
}
