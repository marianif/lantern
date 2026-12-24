import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type {
  ReadingCheckpoint,
  ReadingDigest,
  ReadingModelsInfo,
  ReadingRecord,
  ReadingRunEvent,
  ReadingRunResult,
  RepoSnapshot,
  SystemReading,
} from '../types';
import {
  buildReadingPhases,
  buildReadingTimeline,
  displayReadingPath,
  formatElapsed,
  readingModelChoices,
  readingModelDisplay,
  readingModelLabel,
  readingResultFacts,
  type ReadingFlowStage,
  type ReadingModelChoice,
  type ReadingPhase,
  type ReadingTimelineBlock,
} from '../model/readingRun';
import {
  READING_PROMPT_VERSION,
  buildIncrementalReadingPrompt,
  buildIncrementalRepairPrompt,
  buildIncrementalResumePrompt,
  buildReadingPrompt,
  buildReadingRepairPrompt,
  buildReadingResumePrompt,
  isCheckpointFresh,
  loadReadingCheckpoint,
  mergeIncrementalReading,
  parseReadingResult,
  planIncrementalReading,
  readingDigestHash,
  type IncrementalReadingPlan,
} from '../model/reading';
import { narratedSyllabusStats } from '../model/syllabus';
import {
  readingCheckpointClear,
  readingCheckpointGet,
  readingCheckpointSet,
  readingDigest,
  readingModels,
  readingRunCancel,
  readingRunPoll,
  readingRunStart,
  readingStoreSet,
} from '../api/bridge';
import { errorMessage } from '../model/state';
import { codeMapStatusLabel, formatBytes, formatNumber } from '../model/format';
import { BrandMark, Icon } from './Icon';
import { LanguageIcons } from './LanguageIcons';

export type ReadingFlowOutcome = 'overview' | 'syllabus' | 'close';

export interface ReadingFlowProgress {
  phase: 'idle' | 'loading' | 'generating';
  digest: ReadingDigest | null;
  error: string | null;
}

interface ReadingFlowLayerProps {
  snapshot: RepoSnapshot;
  languages: string[];
  gateEntry: boolean;
  initialStage: 'choice' | 'setup';
  hasPreviousReading: boolean;
  previousReading: ReadingRecord | null;
  agentReady: boolean;
  providerId?: string;
  providerName?: string;
  onOpenSettings: () => void;
  onClose: (outcome: ReadingFlowOutcome) => void;
  onReadingSaved: (record: ReadingRecord) => void;
  onProgress: (progress: ReadingFlowProgress) => void;
}

interface ReadingFailure {
  kind: 'validation' | 'runtime' | 'save';
  message: string;
  raw: string | null;
}

function toolStatusText(status: Extract<ReadingTimelineBlock, { kind: 'tool' }>['status']): string {
  if (status === 'completed') return '✓ done';
  if (status === 'failed') return '× failed';
  if (status === 'in_progress') return 'in progress';
  if (status === 'pending') return 'pending';
  return 'running';
}

function readingTimelineBlocks(
  blocks: ReadingTimelineBlock[],
  opts: {
    repoPath: string;
    writingState: 'active' | 'done' | 'invalid' | 'stopped';
  },
): ReactElement[] {
  return blocks.map((block) => {
    if (block.kind === 'thought') {
      return (
        <div className="rf-ev rf-thought" key={block.id}>
          <div className="rf-thought-head">
            <span className="rf-ico" aria-hidden="true">◇</span> Reasoning
          </div>
          <p>{block.text}</p>
        </div>
      );
    }
    if (block.kind === 'tool') {
      const path = displayReadingPath(block.path, opts.repoPath);
      const running = block.status === 'pending' || block.status === 'in_progress' || block.status === 'unknown';
      return (
        <div className="rf-ev rf-tool" key={block.id}>
          <span className="rf-tool-kind">{block.action}</span>
          <span className="rf-tool-main">
            <span className="rf-tool-title">{block.title}</span>
            {path && <span className="rf-tool-path" title={path}>{path}</span>}
          </span>
          <span className={`rf-tool-status ${block.status}`}>
            {running && <span className="rf-spinner tiny" aria-hidden="true" />}
            {toolStatusText(block.status)}
          </span>
        </div>
      );
    }
    if (block.kind === 'permission') {
      return (
        <div className={`rf-ev rf-permission ${block.allowed ? 'allowed' : 'denied'}`} key={block.id}>
          <span className="rf-permission-main">
            <b>{block.allowed ? 'Permission allowed' : 'Read-only · write blocked'}</b>
            <small>{block.title} · {block.reason}</small>
          </span>
          <span className="rf-permission-tag">{block.allowed ? 'allowed' : 'denied'}</span>
        </div>
      );
    }
    if (opts.writingState === 'active') {
      return (
        <div className="rf-ev rf-writing" key={block.id}>
          <span className="rf-spinner" aria-hidden="true" />
          <b>Writing the reading</b>
          <span className="rf-writing-meta">{formatNumber(block.chars)} characters</span>
        </div>
      );
    }
    if (opts.writingState === 'done') {
      return (
        <div className="rf-ev rf-writing" key={block.id}>
          <span className="rf-check ok" aria-hidden="true">✓</span>
          <b>Reading written</b>
          <span className="rf-writing-meta">{formatBytes(block.chars)}</span>
        </div>
      );
    }
    if (opts.writingState === 'invalid') {
      return (
        <div className="rf-ev rf-writing" key={block.id}>
          <span className="rf-check bad" aria-hidden="true">×</span>
          <b>Writing the reading</b>
          <span className="rf-writing-meta bad">output did not validate</span>
        </div>
      );
    }
    return (
      <div className="rf-ev rf-writing" key={block.id}>
        <span className="rf-check stopped" aria-hidden="true">■</span>
        <b>Stopped while writing</b>
        <span className="rf-writing-meta">{formatNumber(block.chars)} characters</span>
      </div>
    );
  });
}

function phaseMark(phase: ReadingPhase, index: number): ReactElement | string {
  if (phase.status === 'current') return <span className="rf-spinner tiny" aria-hidden="true" />;
  if (phase.status === 'done') return '✓';
  if (phase.status === 'failed') return '×';
  if (phase.status === 'stopped') return '■';
  if (phase.status === 'skipped') return '–';
  return String(index + 1);
}

export function ReadingFlowLayer({
  snapshot,
  languages,
  gateEntry,
  initialStage,
  hasPreviousReading,
  previousReading,
  agentReady,
  providerId = 'opencode',
  providerName = 'OpenCode',
  onOpenSettings,
  onClose,
  onReadingSaved,
  onProgress,
}: ReadingFlowLayerProps) {
  const [stage, setStage] = useState<ReadingFlowStage>(initialStage);
  const [modelsInfo, setModelsInfo] = useState<ReadingModelsInfo | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [digest, setDigest] = useState<ReadingDigest | null>(null);
  const [events, setEvents] = useState<ReadingRunEvent[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [writingComplete, setWritingComplete] = useState(false);
  const [validating, setValidating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<ReadingFailure | null>(null);
  const [result, setResult] = useState<ReadingRecord | null>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [checkpoint, setCheckpoint] = useState<ReadingCheckpoint | null>(null);
  const [repairNotice, setRepairNotice] = useState(false);
  const [canSaveAgain, setCanSaveAgain] = useState(false);

  const seqRef = useRef(0);
  const pollTimerRef = useRef<number | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const cursorRef = useRef(0);
  const eventsRef = useRef<ReadingRunEvent[]>([]);
  const runIdRef = useRef<string | null>(null);
  const digestRef = useRef<ReadingDigest | null>(null);
  const modelMenuRef = useRef<HTMLDivElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const modelsReqRef = useRef(0);
  const modelRequestedRef = useRef(false);
  const mountRef = useRef(true);
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const savingRef = useRef(saving);
  savingRef.current = saving;
  const validatingRef = useRef(false);
  const answerTextRef = useRef('');
  const basePartialRef = useRef('');
  const repairAttemptedRef = useRef(false);
  const pendingRecordRef = useRef<ReadingRecord | null>(null);
  const checkpointRef = useRef<ReadingCheckpoint | null>(null);
  const lastCheckpointAtRef = useRef(0);
  const selectedModelRef = useRef<string | null>(selectedModel);
  const incrementalRef = useRef<{ previous: SystemReading; plan: IncrementalReadingPlan } | null>(null);

  const choices = useMemo(
    () => (modelsInfo ? readingModelChoices(modelsInfo.configOptions, modelsInfo.model, providerName) : []),
    [modelsInfo, providerName],
  );
  const selectedDisplay = useMemo(
    () => readingModelDisplay(selectedModel, choices, providerName),
    [selectedModel, choices, providerName],
  );
  const selectedLabel = selectedModel
    ? selectedDisplay.provider
      ? selectedDisplay.provider + ' / ' + selectedDisplay.name
      : selectedDisplay.name
    : null;
  const timeline = useMemo(() => buildReadingTimeline(events), [events]);
  const hasAgentActivity = events.length > 0;
  const phases = useMemo(
    () =>
      buildReadingPhases({
        stage,
        digest,
        hasAgentActivity,
        writingComplete,
        validating,
        saving,
        failureKind: failure?.kind ?? null,
        failureMessage: failure?.message ?? null,
        modelLabel: selectedLabel,
        record: result,
        repoName: snapshot.repoName,
        providerName,
      }),
    [stage, digest, hasAgentActivity, writingComplete, validating, saving, failure, selectedLabel, result, snapshot.repoName, providerName],
  );
  const usedModelLabel = readingModelLabel(selectedModel, choices, providerName) ?? providerName + ' default';
  const readyModelLabel = readingModelLabel(result?.model ?? selectedModel, choices, providerName) ?? providerName + ' default';
  const writingState: 'active' | 'done' | 'invalid' | 'stopped' =
    stage === 'running'
      ? writingComplete || validating || saving
        ? 'done'
        : 'active'
      : stage === 'ready'
        ? 'done'
        : stage === 'failed' && failure?.kind === 'validation'
          ? 'invalid'
          : 'stopped';

  function clearTimers() {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  }

  useEffect(() => {
    mountRef.current = true;
    return () => {
      mountRef.current = false;
      seqRef.current += 1;
      clearTimers();
      if (stageRef.current !== 'ready') {
        const record = buildCheckpointRecord();
        if (record) void readingCheckpointSet(snapshot.repoPath, record).catch(() => undefined);
      }
      const runId = runIdRef.current;
      runIdRef.current = null;
      if (runId) void readingRunCancel(runId).catch(() => undefined);
    };
    // Cleanup only: refs are stable for the lifetime of the layer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    selectedModelRef.current = selectedModel;
  }, [selectedModel]);

  useEffect(() => {
    let cancelled = false;
    const stamp = snapshot.codeMap.graphStamp ?? '';
    void readingCheckpointGet(snapshot.repoPath)
      .then((raw) => {
        if (cancelled || !mountRef.current) return;
        const loaded = loadReadingCheckpoint(raw);
        const fresh = Boolean(loaded && loaded.repoPath === snapshot.repoPath && (!stamp || isCheckpointFresh(loaded, snapshot.repoPath, stamp)));
        if (loaded && fresh) {
          checkpointRef.current = loaded;
          setCheckpoint(loaded);
        } else {
          if (raw) void readingCheckpointClear(snapshot.repoPath).catch(() => undefined);
          checkpointRef.current = null;
          setCheckpoint(null);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [snapshot.repoPath, snapshot.codeMap.graphStamp]);

  useEffect(() => {
    if (stage !== 'running') return;
    const element = timelineRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [stage, events]);

  useEffect(() => {
    if (!modelMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(event.target as Node)) setModelMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModelMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [modelMenuOpen]);

  function loadModels() {
    const request = ++modelsReqRef.current;
    setModelsLoading(true);
    setModelsError(null);
    readingModels(snapshot.repoPath, providerId)
      .then((info) => {
        if (modelsReqRef.current !== request || !mountRef.current) return;
        const nextChoices = readingModelChoices(info.configOptions, info.model, providerName);
        setModelsInfo(info);
        setSelectedModel((current) => {
          if (current && nextChoices.some((choice) => choice.value === current)) return current;
          return info.model ?? nextChoices[0]?.value ?? null;
        });
        setModelsLoading(false);
      })
      .catch((error) => {
        if (modelsReqRef.current !== request || !mountRef.current) return;
        setModelsError(errorMessage(error));
        setModelsLoading(false);
      });
  }

  useEffect(() => {
    if (stage !== 'setup' || modelRequestedRef.current) return;
    modelRequestedRef.current = true;
    loadModels();
    // loadModels only depends on the repository path; the stage check gates the first call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  function buildCheckpointRecord(): ReadingCheckpoint | null {
    const d = digestRef.current;
    if (!d) return null;
    const text = (answerTextRef.current || basePartialRef.current).slice(0, 120_000);
    return {
      version: 1,
      repoPath: snapshot.repoPath,
      graphStamp: d.graphStamp,
      model: selectedModelRef.current,
      digest: d,
      text,
      elapsedMs: Math.max(0, Date.now() - startedAtRef.current),
      repairAttempted: repairAttemptedRef.current,
      updatedAt: Date.now(),
      incremental: incrementalRef.current
        ? {
            previous: incrementalRef.current.previous,
            unchangedIds: incrementalRef.current.plan.unchangedIds,
            changedIds: incrementalRef.current.plan.changedIds,
          }
        : null,
    };
  }

  function writeCheckpoint(syncState = true) {
    const record = buildCheckpointRecord();
    if (!record) return;
    checkpointRef.current = record;
    if (syncState) setCheckpoint(record);
    void readingCheckpointSet(snapshot.repoPath, record).catch(() => undefined);
  }

  function discardCheckpoint() {
    checkpointRef.current = null;
    setCheckpoint(null);
    void readingCheckpointClear(snapshot.repoPath).catch(() => undefined);
  }

  function failRun(seq: number, kind: 'validation' | 'runtime' | 'save', message: string, raw: string | null) {
    if (seqRef.current !== seq) return;
    clearTimers();
    runIdRef.current = null;
    validatingRef.current = false;
    savingRef.current = false;
    setValidating(false);
    setSaving(false);
    setRepairNotice(false);
    setCanSaveAgain(kind === 'save' && Boolean(pendingRecordRef.current));
    if (kind !== 'save') {
      if (raw) basePartialRef.current = raw;
      writeCheckpoint();
    }
    setFailure({ kind, message, raw });
    setStage('failed');
    onProgress({ phase: 'idle', digest: digestRef.current, error: message });
  }

  async function persistValidated(seq: number, record: ReadingRecord) {
    savingRef.current = true;
    setSaving(true);
    try {
      await readingStoreSet(snapshot.repoPath, record);
    } catch (error) {
      savingRef.current = false;
      failRun(seq, 'save', 'The reading validated but could not be saved locally: ' + errorMessage(error), null);
      return;
    }
    if (seqRef.current !== seq) return;
    savingRef.current = false;
    pendingRecordRef.current = null;
    setSaving(false);
    setCanSaveAgain(false);
    setRepairNotice(false);
    checkpointRef.current = null;
    setCheckpoint(null);
    incrementalRef.current = null;
    digestRef.current = null;
    answerTextRef.current = '';
    basePartialRef.current = '';
    void readingCheckpointClear(snapshot.repoPath).catch(() => undefined);
    setResult(record);
    setStage('ready');
    onReadingSaved(record);
    onProgress({ phase: 'idle', digest: digestRef.current, error: null });
  }

  function saveAgain() {
    const record = pendingRecordRef.current;
    if (!record || stageRef.current !== 'failed') return;
    const seq = seqRef.current;
    setFailure(null);
    setValidating(false);
    validatingRef.current = false;
    setStage('running');
    onProgress({ phase: 'generating', digest: digestRef.current, error: null });
    void persistValidated(seq, record);
  }

  function startRepair(seq: number, d: ReadingDigest, previousOutput: string, issue: string) {
    repairAttemptedRef.current = true;
    setRepairNotice(true);
    basePartialRef.current = previousOutput;
    answerTextRef.current = '';
    validatingRef.current = false;
    setValidating(false);
    setWritingComplete(false);
    setSaving(false);
    savingRef.current = false;
    cursorRef.current = 0;
    runIdRef.current = null;
    lastCheckpointAtRef.current = Date.now();
    writeCheckpoint();
    const inc = incrementalRef.current;
    const prompt = inc
      ? buildIncrementalRepairPrompt(d, inc.previous, inc.plan, previousOutput, issue)
      : buildReadingRepairPrompt(d, previousOutput, issue);
    void (async () => {
      let start: { runId: string };
      try {
        start = await readingRunStart(snapshot.repoPath, prompt, selectedModelRef.current, providerId);
      } catch (error) {
        failRun(seq, 'runtime', errorMessage(error), null);
        return;
      }
      if (seqRef.current !== seq) {
        void readingRunCancel(start.runId).catch(() => undefined);
        return;
      }
      runIdRef.current = start.runId;
      schedulePoll(seq, start.runId);
    })();
  }

  function handleDone(seq: number, runResult: ReadingRunResult | null) {
    const d = digestRef.current;
    if (!runResult || !d) {
      failRun(seq, 'runtime', providerName + ' ACP returned no reading.', null);
      return;
    }
    // Let the Validate anchors phase paint before the (synchronous) parse and save run.
    pollTimerRef.current = window.setTimeout(() => {
      pollTimerRef.current = null;
      if (seqRef.current !== seq) return;
      const parseContext = {
        repoPath: snapshot.repoPath,
        repoName: snapshot.repoName,
        graphStamp: d.graphStamp,
        repoFiles: snapshot.repoFiles,
        graph: snapshot.graph,
        model: runResult.model ?? selectedModelRef.current ?? 'opencode',
        provider: runResult.provider || providerId,
        digest: d.manifest,
        promptVersion: READING_PROMPT_VERSION,
        digestHash: readingDigestHash(d.text),
        usage: runResult.usage ?? null,
      };
      const incremental = incrementalRef.current;
      const parsed = incremental
        ? mergeIncrementalReading(incremental.previous, runResult.text, incremental.plan, parseContext)
        : parseReadingResult(runResult.text, parseContext);
      if (!parsed.ok || !parsed.record) {
        const issue = parsed.error ?? 'Agent reading could not be validated.';
        if (!repairAttemptedRef.current) {
          startRepair(seq, d, runResult.text, issue);
          return;
        }
        validatingRef.current = false;
        failRun(seq, 'validation', issue, runResult.text);
        return;
      }
      const record = parsed.record;
      pendingRecordRef.current = record;
      validatingRef.current = false;
      setValidating(false);
      setCanSaveAgain(false);
      void persistValidated(seq, record);
    }, 220);
  }

  function schedulePoll(seq: number, runId: string) {
    const tick = (failures: number) => {
      if (seqRef.current !== seq) return;
      readingRunPoll(runId, cursorRef.current)
        .then((poll) => {
          if (seqRef.current !== seq) return;
          if (poll.events.length > 0) {
            cursorRef.current = poll.nextCursor;
            for (const event of poll.events) {
              if (event.kind === 'message' && event.text) answerTextRef.current += event.text;
            }
            eventsRef.current = [...eventsRef.current, ...poll.events];
            setEvents(eventsRef.current);
            if (Date.now() - lastCheckpointAtRef.current >= 1000) {
              lastCheckpointAtRef.current = Date.now();
              writeCheckpoint();
            }
          }
          if (poll.status === 'running') {
            pollTimerRef.current = window.setTimeout(() => tick(0), 160);
            return;
          }
          if (poll.status === 'cancelled') {
            stopRun();
            return;
          }
          if (poll.status === 'failed') {
            failRun(seq, 'runtime', poll.error || providerName + ' ACP failed before finishing.', null);
            return;
          }
          if (elapsedTimerRef.current !== null) {
            window.clearInterval(elapsedTimerRef.current);
            elapsedTimerRef.current = null;
          }
          runIdRef.current = null;
          validatingRef.current = true;
          setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
          setWritingComplete(true);
          setValidating(true);
          handleDone(seq, poll.result ?? null);
        })
        .catch((error) => {
          if (seqRef.current !== seq) return;
          if (failures < 4) {
            pollTimerRef.current = window.setTimeout(() => tick(failures + 1), 400 * (failures + 1));
            return;
          }
          void readingRunCancel(runId).catch(() => undefined);
          failRun(seq, 'runtime', errorMessage(error), null);
        });
    };
    tick(0);
  }

  function beginRun(options?: { resume?: ReadingCheckpoint }) {
    if (!agentReady) return;
    const cp = options?.resume ?? null;
    clearTimers();
    const seq = ++seqRef.current;
    runIdRef.current = null;
    cursorRef.current = 0;
    lastCheckpointAtRef.current = 0;
    eventsRef.current = [];
    answerTextRef.current = '';
    basePartialRef.current = cp?.text ?? '';
    digestRef.current = cp?.digest ?? null;
    pendingRecordRef.current = null;
    repairAttemptedRef.current = cp?.repairAttempted ?? false;
    incrementalRef.current = cp?.incremental
      ? {
          previous: cp.incremental.previous,
          plan: { unchangedIds: cp.incremental.unchangedIds, changedIds: cp.incremental.changedIds },
        }
      : null;
    validatingRef.current = false;
    savingRef.current = false;
    const model = selectedModel ?? cp?.model ?? null;
    selectedModelRef.current = model;
    startedAtRef.current = cp ? Date.now() - cp.elapsedMs : Date.now();
    const seeded: ReadingRunEvent[] = cp && cp.text.trim() ? [{ kind: 'message', text: cp.text }] : [];
    eventsRef.current = seeded;
    setStage('running');
    setEvents(seeded);
    setDigest(cp?.digest ?? null);
    setElapsed(cp ? Math.floor(cp.elapsedMs / 1000) : 0);
    setWritingComplete(false);
    setValidating(false);
    setSaving(false);
    setCanSaveAgain(false);
    setRepairNotice(false);
    setFailure(null);
    setResult(null);
    setShowRaw(false);
    setShowActivity(false);
    setModelMenuOpen(false);
    onProgress({ phase: cp ? 'generating' : 'loading', digest: cp?.digest ?? null, error: null });
    elapsedTimerRef.current = window.setInterval(() => {
      if (seqRef.current !== seq) return;
      setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 500);

    const launch = (d: ReadingDigest, prompt: string, runModel: string | null) => {
      digestRef.current = d;
      lastCheckpointAtRef.current = Date.now();
      writeCheckpoint();
      void (async () => {
        let start: { runId: string };
        try {
          start = await readingRunStart(snapshot.repoPath, prompt, runModel, providerId);
        } catch (error) {
          failRun(seq, 'runtime', errorMessage(error), null);
          return;
        }
        if (seqRef.current !== seq) {
          // Stopped or left while the session was starting.
          void readingRunCancel(start.runId).catch(() => undefined);
          return;
        }
        runIdRef.current = start.runId;
        schedulePoll(seq, start.runId);
      })();
    };

    if (cp) {
      const inc = incrementalRef.current;
      launch(
        cp.digest,
        inc
          ? buildIncrementalResumePrompt(cp.digest, inc.previous, inc.plan, cp.text)
          : buildReadingResumePrompt(cp.digest, cp.text),
        model,
      );
      return;
    }

    void (async () => {
      let d: ReadingDigest;
      try {
        d = await readingDigest(snapshot.repoPath);
      } catch (error) {
        failRun(seq, 'runtime', errorMessage(error), null);
        return;
      }
      if (seqRef.current !== seq) return;
      digestRef.current = d;
      setDigest(d);
      onProgress({ phase: 'generating', digest: d, error: null });
      const previous = previousReading && previousReading.repoPath === snapshot.repoPath ? previousReading : null;
      const plan = previous ? planIncrementalReading(previous, snapshot.graph) : null;
      if (previous && plan) {
        incrementalRef.current = { previous: previous.reading, plan };
        launch(d, buildIncrementalReadingPrompt(d, previous.reading, plan), model);
      } else {
        incrementalRef.current = null;
        launch(d, buildReadingPrompt(d), model);
      }
    })();
  }

  function startOver() {
    discardCheckpoint();
    beginRun();
  }

  function stopRun() {
    if (stageRef.current !== 'running' || savingRef.current || validatingRef.current) return;
    seqRef.current += 1;
    clearTimers();
    const runId = runIdRef.current;
    runIdRef.current = null;
    if (runId) void readingRunCancel(runId).catch(() => undefined);
    writeCheckpoint();
    setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
    setValidating(false);
    setRepairNotice(false);
    setStage('stopped');
    onProgress({ phase: 'idle', digest: digestRef.current, error: null });
  }

  function changeModel() {
    seqRef.current += 1;
    clearTimers();
    const runId = runIdRef.current;
    runIdRef.current = null;
    if (runId) void readingRunCancel(runId).catch(() => undefined);
    cursorRef.current = 0;
    eventsRef.current = [];
    answerTextRef.current = '';
    digestRef.current = null;
    validatingRef.current = false;
    savingRef.current = false;
    pendingRecordRef.current = null;
    incrementalRef.current = null;
    setCanSaveAgain(false);
    setRepairNotice(false);
    setEvents([]);
    setDigest(null);
    setWritingComplete(false);
    setValidating(false);
    setSaving(false);
    setFailure(null);
    setResult(null);
    setShowRaw(false);
    setShowActivity(false);
    setStage('setup');
    onProgress({ phase: 'idle', digest: null, error: null });
  }

  function goBackFromSetup() {
    setModelMenuOpen(false);
    if (gateEntry) setStage('choice');
    else onClose('close');
  }

  const selectedChoice = choices.find((choice) => choice.value === selectedModel) ?? null;
  const defaultModelValue = modelsInfo?.model ?? null;
  const noModelOptions = modelsInfo !== null && choices.length === 0;
  const modelsPending = modelsLoading || (modelsInfo === null && !modelsError);
  const setupBlocked = !agentReady || modelsPending || Boolean(modelsError) || (!noModelOptions && choices.length === 0);
  const currentStamp = snapshot.codeMap.graphStamp ?? '';
  const checkpointFresh = Boolean(
    checkpoint && checkpoint.repoPath === snapshot.repoPath && (!currentStamp || isCheckpointFresh(checkpoint, snapshot.repoPath, currentStamp)),
  );
  const resumeCheckpoint = checkpointFresh ? checkpoint : null;
  const exploreLabel = hasPreviousReading ? 'Back to Overview →' : 'Explore with code-map facts →';
  const stopLede = hasPreviousReading
    ? 'Stopped at ' + formatElapsed(elapsed) + '. Nothing was saved — the previous reading is untouched.'
    : 'Stopped at ' + formatElapsed(elapsed) + '. Nothing was saved — ' + snapshot.repoName + ' still has no agent reading, and nothing on disk changed.';

  const phaseList = (
    <ol className="rf-phase-list">
      {phases.map((phase, index) => (
        <li className={`rf-phase ${phase.status}`} key={phase.key} data-phase={phase.key} data-status={phase.status}>
          <span className="rf-phase-mark" aria-hidden="true">{phaseMark(phase, index)}</span>
          <span className="rf-phase-main">
            <span className="rf-phase-name">{phase.name}</span>
            <span className="rf-phase-detail">{phase.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  );

  function renderChoice() {
    const off = !agentReady;
    return (
      <div className="rf-wrap rf-choice-wrap">
        <div className="eyebrow"><span className="dot blue" />{snapshot.repoName} · first open</div>
        <h1 className="rf-title">How do you want to read {snapshot.repoName}?</h1>
        <p className="rf-lede">
          Lantern already has code-map facts for this repository — files, paths, entry candidates and call edges. An agent
          reading adds the human layer: what the system is for, how its areas fit together, and where to start.
        </p>
        <div className="rf-facts-row">
          <span className="rf-fact-chip"><span className="dot blue" /> Code map · {codeMapStatusLabel(snapshot.codeMap.status)}</span>
          <span className="rf-fact-chip">Local · read-only</span>
          <span className="rf-fact-chip">{formatNumber(snapshot.repoFiles.length)} text files</span>
        </div>
        <div className="rf-choices">
          <section className={`rf-choice-card ${off ? '' : 'primary'}`} data-choice="agent" aria-labelledby="rf-choice-agent-title">
            <div className="rf-choice-head">
              <span className={`rf-choice-ico ${off ? '' : 'blue'}`} aria-hidden="true"><Icon name="book" size={16} /></span>
              <div className="rf-choice-body">
                <div className="rf-choice-title-row">
                  <h2 id="rf-choice-agent-title">Read it with the agent</h2>
                  {!off && <span className="rf-soft-tag blue">Recommended</span>}
                </div>
                <p className="rf-choice-desc">
                  {providerName} reads a bounded digest of the code map and docs, then writes the areas, briefs, orientation and
                  starting points in plain language.
                </p>
              </div>
            </div>
            {off ? (
              <>
                <div className="rf-notice in-card" role="status">
                  <b>{providerName} ACP is off</b>
                  <span>Lantern could not reach the local {providerName} CLI. Install {providerName} or point Lantern to it in Settings, then come back.</span>
                </div>
                <div className="rf-choice-foot">
                  <button type="button" className="btn" onClick={onOpenSettings} id="rf-open-settings">Open Settings</button>
                  <span className="rf-choice-hint">The code-map facts below still work.</span>
                </div>
              </>
            ) : (
              <div className="rf-choice-foot">
                <button type="button" className="btn primary rf-btn-lg" onClick={() => setStage('setup')} id="rf-continue">
                  Continue to model <Icon name="arrowRight" size={13} />
                </button>
                <span className="rf-choice-hint">Choose the model next · usually about a minute · read-only</span>
              </div>
            )}
          </section>
          <section className="rf-choice-card" data-choice="facts" aria-labelledby="rf-choice-facts-title">
            <div className="rf-choice-head">
              <span className="rf-choice-ico" aria-hidden="true"><Icon name="map" size={16} /></span>
              <div className="rf-choice-body">
                <div className="rf-choice-title-row">
                  <h2 id="rf-choice-facts-title">Explore with code-map facts</h2>
                </div>
                <p className="rf-choice-desc">
                  A deterministic map built from folders and the call graph: areas, connectors, flows and chapters. Available
                  right now, with no agent.
                </p>
              </div>
            </div>
            <div className="rf-limits" id="rf-facts-limits">
              <span className="rf-limits-label">What the map won’t have</span>
              <ul className="rf-limits-list">
                <li>No human brief or “Good to know” on the area cards</li>
                <li>No agent-chosen orientation or starting points</li>
                <li>The compass falls back to code-map facts only</li>
              </ul>
              <p className="rf-limits-note">
                You can still generate the reading later from the <b>Derived areas</b> pill at the top of the Overview.
              </p>
            </div>
            <div className="rf-choice-foot">
              <button type="button" className="btn rf-btn-lg" onClick={() => onClose('close')} id="rf-explore">
                Explore the map <Icon name="arrowRight" size={13} />
              </button>
              <span className="rf-choice-hint">Instant · no agent session</span>
            </div>
          </section>
        </div>
        <p className="rf-footnote">
          Read-only and local: nothing is uploaded, and the agent only reads this repository through your own {providerName} setup.
        </p>
      </div>
    );
  }

  function renderSetup() {
    return (
      <div className="rf-wrap">
        <div className="rf-head">
          <div>
            <div className="eyebrow"><span className="dot blue" />Agent reading · {snapshot.repoName}</div>
            <h1 className="rf-title">Read {snapshot.repoName}</h1>
            <p className="rf-lede">
              Pick a model, then {providerName} reads a bounded digest of the code map and docs and writes the reading. Nothing on
              disk is modified.
            </p>
          </div>
        </div>
        <section className="rf-panel" aria-label="Reading setup">
          {resumeCheckpoint && (
            <div className="rf-notice amber rf-checkpoint-notice" id="rf-checkpoint-notice" role="status">
              <b>Interrupted reading</b>
              <span>
                A previous attempt stopped after {formatElapsed(Math.max(0, Math.floor(resumeCheckpoint.elapsedMs / 1000)))} ·{' '}
                {formatNumber(resumeCheckpoint.text.length)} characters received. Resuming reuses the same digest and keeps what the agent already wrote.
              </span>
              <span className="rf-checkpoint-actions">
                <button type="button" className="btn small primary" onClick={() => beginRun({ resume: resumeCheckpoint })} id="rf-resume">
                  Resume reading
                </button>
                <button type="button" className="btn small" onClick={discardCheckpoint} id="rf-discard">Discard</button>
              </span>
            </div>
          )}
          <div className="rf-setup-block">
            <div className="rf-label-row">
              <span className="block-label" id="rf-model-label">Model</span>
              <span className="rf-quiet">used for this reading only</span>
            </div>
            <div className="rf-model-picker" ref={modelMenuRef}>
              <button
                type="button"
                className="rf-model-btn"
                id="rf-model-btn"
                onClick={() => setModelMenuOpen((open) => !open)}
                aria-haspopup="listbox"
                aria-expanded={modelMenuOpen}
                aria-labelledby="rf-model-label rf-model-btn-name"
                disabled={modelsPending || Boolean(modelsError)}
              >
                <span className="rf-model-ico" aria-hidden="true"><Icon name="book" size={13} /></span>
                {modelsPending ? (
                  <span className="rf-model-main">
                    <b>Loading models from {providerName}…</b>
                    <small>{providerName} ACP</small>
                  </span>
                ) : (
                  <span className="rf-model-main">
                    <b id="rf-model-btn-name">{selectedChoice ? selectedChoice.label : selectedDisplay.name}</b>
                    <small id="rf-model-btn-provider">{selectedChoice ? selectedChoice.provider : selectedDisplay.provider ?? providerName + ' ACP'}</small>
                  </span>
                )}
                {!modelsPending && selectedChoice?.isDefault && <span className="rf-soft-tag blue" id="rf-default-tag">{providerName} default</span>}
                {!modelsPending && !modelsError && choices.length > 0 && <span className="rf-chev" aria-hidden="true"><Icon name="chevronDown" size={12} /></span>}
              </button>
              {modelMenuOpen && choices.length > 0 && (
                <div className="rf-model-menu" id="rf-model-menu" role="listbox" aria-labelledby="rf-model-label">
                  {groupChoices(choices).map((group) => (
                    <div className="rf-model-group" role="group" aria-label={group.provider} key={group.provider}>
                      <div className="rf-model-group-label">{group.provider}</div>
                      {group.items.map((choice) => {
                        const selected = choice.value === selectedModel;
                        return (
                          <button
                            type="button"
                            className="rf-model-option"
                            role="option"
                            id={'rf-model-opt-' + choice.value.replace(/[^a-z0-9]+/gi, '-')}
                            aria-selected={selected}
                            key={choice.value}
                            onClick={() => {
                              setSelectedModel(choice.value);
                              setModelMenuOpen(false);
                            }}
                          >
                            <span className="rf-model-check" aria-hidden="true">{selected ? '✓' : ''}</span>
                            <span className="rf-model-opt-main">
                              <b>{choice.label}</b>
                              <small>{choice.value}</small>
                            </span>
                            {choice.value === defaultModelValue && <span className="rf-soft-tag blue">default</span>}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
            {modelsError ? (
              <div className="rf-notice amber" id="rf-models-error" role="alert">
                <b>Could not load models from {providerName}</b>
                <span>{modelsError}</span>
                <span>
                  <button type="button" className="btn small" onClick={() => loadModels()} id="rf-models-retry">
                    <Icon name="refresh" size={12} /> Try again
                  </button>
                </span>
              </div>
            ) : modelsPending ? (
              <p className="rf-setup-note">Asking {providerName} ACP for the models available in this session…</p>
            ) : noModelOptions ? (
              <p className="rf-setup-note" id="rf-model-note">
                {providerName} did not list models for this session; the reading will use its current default model.
              </p>
            ) : selectedChoice?.isDefault ? (
              <p className="rf-setup-note" id="rf-model-note">
                This is {providerName}’s current default. Pick another model if you prefer — the choice applies to this reading only.
              </p>
            ) : (
              <p className="rf-setup-note" id="rf-model-note">
                {selectedChoice ? selectedChoice.label + ' from ' + selectedChoice.provider : providerName + ' default'} is used for this
                reading only; {providerName}’s default is {readingModelDisplay(defaultModelValue, choices, providerName).name}.
              </p>
            )}
            {!agentReady && (
              <div className="rf-notice amber" role="status">
                <b>{providerName} ACP is off</b>
                <span>Open Settings to restore the local {providerName} connection, then try again.</span>
              </div>
            )}
          </div>
          <div className="rf-setup-section">
            <span className="block-label">What happens next</span>
            <ol className="rf-next-list">
              <li>
                <span className="rf-next-num">1</span>
                <div>
                  <b>Prepare a bounded digest</b>
                  <p>The code map, path groups, ranked outlines, docs excerpts and Trail learnings, under a fixed size — read locally from this repository.</p>
                </div>
              </li>
              <li>
                <span className="rf-next-num">2</span>
                <div>
                  <b>{providerName} reads and writes the reading</b>
                  <p>Title, summary, areas, links, orientation and starting points, each anchored to real files and symbols.</p>
                </div>
              </li>
              <li>
                <span className="rf-next-num">3</span>
                <div>
                  <b>Lantern validates and saves it</b>
                  <p>Every anchor and target must resolve. Only then is the reading stored locally for {snapshot.repoName} — nothing else changes.</p>
                </div>
              </li>
            </ol>
          </div>
          <div className="rf-panel-foot">
            <div className="rf-foot-tags">
              <span className="rf-ro-tag"><Icon name="shield" size={11} /> read-only</span>
              <span className="rf-quiet">shell, edit and web tools disabled</span>
            </div>
            <div className="rf-foot-actions">
              <button type="button" className="btn secondary" onClick={goBackFromSetup} id="rf-back">← Back</button>
              <button
                type="button"
                className="btn primary rf-btn-lg"
                onClick={() => beginRun()}
                disabled={setupBlocked}
                title={setupBlocked ? (modelsError ? 'Models could not be loaded' : modelsPending ? 'Loading models…' : providerName + ' ACP is off') : 'Start reading with the selected model'}
                id="rf-start"
              >
                Start reading
              </button>
            </div>
          </div>
        </section>
        <p className="rf-footnote">You can stop at any time. Stopping cancels the {providerName} turn and saves nothing.</p>
      </div>
    );
  }

  function renderRunPanel(extraTop?: ReactElement | null) {
    return (
      <section className="rf-panel rf-run-panel" aria-label="Generation cycle">
        <aside className="rf-phases" aria-label="Phases">
          <span className="block-label">Cycle</span>
          {phaseList}
        </aside>
        <div className="rf-live">
          <div className="rf-live-head">
            <span className="block-label">Agent activity</span>
            <span className="rf-live-note"><Icon name="shield" size={11} /> read-only · reasoning, file reads and tool calls appear as they happen</span>
          </div>
          {extraTop}
          <div className="rf-timeline" id="rf-timeline" role="log" aria-live="polite" aria-label="Agent reasoning and file reads" ref={timelineRef}>
            {timeline.blocks.length === 0 ? (
              <div className="rf-timeline-empty">
                {stage === 'running'
                  ? digest
                    ? 'Opening the read-only ' + providerName + ' session… The agent’s reasoning and file reads will appear here as they happen.'
                    : 'Preparing the code map digest… The agent’s reasoning and file reads will appear here as they happen.'
                  : 'No agent activity was recorded before the reading stopped.'}
              </div>
            ) : (
              readingTimelineBlocks(timeline.blocks, { repoPath: snapshot.repoPath, writingState })
            )}
          </div>
        </div>
      </section>
    );
  }

  function renderRunning() {
    const hasModel = Boolean(usedModelLabel);
    return (
      <div className="rf-wrap rf-wrap-wide">
        <div className="rf-head">
          <div>
            <div className="eyebrow"><span className="dot blue" />Agent reading · {snapshot.repoName}</div>
            <h1 className="rf-title">Reading {snapshot.repoName}</h1>
            <div className="rf-run-meta">
              {hasModel && <span className="rf-soft-tag"><span className="dot blue" /> {usedModelLabel}</span>}
              <span className="rf-meta-sep">·</span>
              <span className="rf-mono" id="rf-elapsed">{formatElapsed(elapsed)}</span>
              <span className="rf-meta-sep">·</span>
              <span>elapsed</span>
            </div>
          </div>
          {!saving && !validating && (
            <button type="button" className="rf-stop-btn" onClick={stopRun} id="rf-stop">
              <span className="rf-stop-square" aria-hidden="true" /> Stop reading
            </button>
          )}
        </div>
        {renderRunPanel(
          repairNotice ? (
            <div className="rf-notice" id="rf-repair-notice" role="status">
              <b>Repairing the answer</b>
              <span>The first answer did not validate — Lantern asked the model once to fix it using the same digest.</span>
            </div>
          ) : null,
        )}
        <p className="rf-footnote">Nothing is saved unless the reading validates. Stop cancels the {providerName} turn and leaves {snapshot.repoName} as it was.</p>
      </div>
    );
  }

  function renderStopped() {
    return (
      <div className="rf-wrap rf-wrap-wide">
        <div className="rf-head">
          <div>
            <div className="eyebrow"><span className="dot amber" />Agent reading · {snapshot.repoName}</div>
            <h1 className="rf-title">Reading stopped</h1>
            <p className="rf-lede" id="rf-stopped-lede">{stopLede}</p>
            <div className="rf-actions">
              <button
                type="button"
                className="btn primary"
                onClick={resumeCheckpoint ? () => beginRun({ resume: resumeCheckpoint }) : () => beginRun()}
                id="rf-retry"
                disabled={!agentReady}
              >
                {resumeCheckpoint ? 'Resume reading' : 'Try again'}
              </button>
              {resumeCheckpoint && (
                <button type="button" className="btn secondary" onClick={startOver} id="rf-start-over">Start over</button>
              )}
              <button type="button" className="btn secondary" onClick={changeModel} id="rf-change-model">Change model</button>
              <button type="button" className="link-btn" onClick={() => onClose('close')} id="rf-explore-facts">{exploreLabel}</button>
            </div>
          </div>
        </div>
        {renderRunPanel()}
        <p className="rf-footnote">
          {resumeCheckpoint
            ? 'Resume reading reuses the digest and continues from what was written; Start over rebuilds the digest. Both use ' + (selectedLabel ?? 'the selected model') + '.'
            : 'Try again reuses ' + (selectedLabel ?? 'the selected model') + '. Change model goes back to setup and keeps your current choice selected.'}
        </p>
      </div>
    );
  }

  function renderFailed() {
    if (!failure) return null;
    const validation = failure.kind === 'validation';
    const saveFailure = failure.kind === 'save';
    const raw = failure.raw ?? '';
    const preview = raw.length > 4000 ? raw.slice(0, 4000) + ' ...' : raw;
    const box = (
      <div className={'rf-outcome-box' + (validation || saveFailure ? ' error' : '')} id="rf-validation-box" role="alert">
        <div className="rf-outcome-title">
          <span aria-hidden="true">{validation || saveFailure ? '×' : '!'}</span>{' '}
          {saveFailure ? 'Could not save the reading' : validation ? 'Validation failed · ' + failure.message : providerName + ' ACP failed'}
        </div>
        <p>
          {saveFailure
            ? failure.message + ' The validated reading is still in memory — Save again retries the local write without asking the model again.'
            : validation
              ? 'The model answered, but the result did not pass Lantern’s anchor check' + (repairAttemptedRef.current ? ' even after one automatic repair attempt' : '') + '. The reading was not saved and nothing on disk changed.'
              : failure.message}
        </p>
        {validation && raw && (
          <>
            <button
              type="button"
              className="link-btn rf-disclosure"
              onClick={() => setShowRaw((value) => !value)}
              aria-expanded={showRaw}
              id="rf-toggle-raw"
            >
              {showRaw ? 'Hide agent output' : 'Show agent output'}
            </button>
            {showRaw && <pre className="rf-raw-output" id="rf-raw-output">{preview}</pre>}
          </>
        )}
      </div>
    );
    return (
      <div className="rf-wrap rf-wrap-wide">
        <div className="rf-head">
          <div>
            <div className="eyebrow"><span className="dot amber" />Agent reading · {snapshot.repoName}</div>
            <h1 className="rf-title">
              {saveFailure ? 'The reading could not be saved' : validation ? 'The reading could not be validated' : 'The reading could not be completed'}
            </h1>
            <p className="rf-lede">
              {saveFailure
                ? 'The reading is valid and kept in memory. Nothing was written to disk yet.'
                : validation
                  ? 'The model answered, but the result did not pass validation. Nothing was saved.'
                  : providerName + ' ACP could not finish the reading. Nothing was saved.'}
            </p>
            <div className="rf-actions">
              {saveFailure && canSaveAgain ? (
                <button type="button" className="btn primary" onClick={saveAgain} id="rf-save-again">Save again</button>
              ) : (
                <button
                  type="button"
                  className="btn primary"
                  onClick={resumeCheckpoint ? () => beginRun({ resume: resumeCheckpoint }) : () => beginRun()}
                  id="rf-retry"
                  disabled={!agentReady}
                >
                  {resumeCheckpoint ? 'Resume reading' : 'Try again'}
                </button>
              )}
              {!saveFailure && resumeCheckpoint && (
                <button type="button" className="btn secondary" onClick={startOver} id="rf-start-over">Start over</button>
              )}
              {!(saveFailure && canSaveAgain) && (
                <button type="button" className="btn secondary" onClick={changeModel} id="rf-change-model">Change model</button>
              )}
              <button type="button" className="link-btn" onClick={() => onClose('close')} id="rf-explore-facts">{exploreLabel}</button>
            </div>
          </div>
        </div>
        {renderRunPanel(box)}
        <p className="rf-footnote">
          {saveFailure && canSaveAgain
            ? 'Save again writes the validated reading already in memory; no new agent run starts.'
            : (resumeCheckpoint ? 'Resume reading reuses the digest and continues from what was written; Start over rebuilds the digest.' : 'Trying again reuses ' + (selectedLabel ?? 'the selected model') + '.') + ' Change model goes back to setup.'}
        </p>
      </div>
    );
  }

  function renderReady() {
    const record = result;
    if (!record) return null;
    const reading = record.reading;
    const facts = readingResultFacts(record);
    const syllabusStats = narratedSyllabusStats(reading);
    return (
      <div className="rf-wrap rf-wrap-wide">
        <div className="rf-head">
          <div>
            <div className="eyebrow"><span className="dot green" />Agent reading · {snapshot.repoName}</div>
            <h1 className="rf-title">Reading ready</h1>
            <p className="rf-lede" id="rf-ready-lede">
              Saved locally for {snapshot.repoName} · {formatElapsed(elapsed)} · {readyModelLabel}. Nothing on disk was modified.
            </p>
            <div className="rf-actions">
              <button type="button" className="btn primary rf-btn-lg" onClick={() => onClose('overview')} id="rf-open-overview">
                Open overview <Icon name="arrowRight" size={13} />
              </button>
              <button type="button" className="btn secondary rf-btn-lg" onClick={() => onClose('syllabus')} id="rf-open-syllabus">
                Open syllabus <Icon name="arrowRight" size={13} />
              </button>
            </div>
          </div>
        </div>
        <section className="rf-panel rf-run-panel" aria-label="Generation cycle">
          <aside className="rf-phases" aria-label="Phases">
            <span className="block-label">Cycle</span>
            {phaseList}
          </aside>
          <div className="rf-live">
            <div className="rf-result" id="rf-result">
              <span className="block-label">What the agent wrote</span>
              <h2 className="rf-result-title">{reading.title}</h2>
              <p className="rf-result-summary">{reading.summary}</p>
              <div className="rf-result-facts">
                {facts.map((fact) => (
                  <span className="rf-soft-tag" key={fact}>{fact}</span>
                ))}
                {syllabusStats && (
                  <span className="rf-soft-tag blue" id="rf-syllabus-tag">
                    {syllabusStats.chapters} {syllabusStats.chapters === 1 ? 'chapter' : 'chapters'} · {syllabusStats.steps} {syllabusStats.steps === 1 ? 'step' : 'steps'} in the syllabus
                  </span>
                )}
              </div>
              {reading.areas.length > 0 && (
                <div className="rf-result-section">
                  <span className="block-label">Areas</span>
                  <div className="rf-result-areas">
                    {reading.areas.map((area) => (
                      <div className="rf-result-area" key={area.id}>
                        <span className="rf-role">{area.role}</span>
                        <b>{area.name}</b>
                        <small>{area.summary}</small>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <button
                type="button"
                className="link-btn rf-disclosure"
                onClick={() => setShowActivity((value) => !value)}
                aria-expanded={showActivity}
                id="rf-toggle-activity"
              >
                {showActivity ? 'Hide activity log' : 'Show activity log'}
              </button>
              {showActivity && (
                <div className="rf-timeline rf-activity-log" id="rf-timeline" role="log" aria-label="Agent activity log">
                  {readingTimelineBlocks(timeline.blocks, { repoPath: snapshot.repoPath, writingState })}
                </div>
              )}
            </div>
          </div>
        </section>
        <p className="rf-footnote">You can read again later from the reading pill at the top of the Overview.</p>
      </div>
    );
  }

  return (
    <div className="reading-layer" role="dialog" aria-modal="true" aria-label="Agent reading" data-stage={stage} id="reading-layer">
      <header className="rf-topbar">
        <div className="brand">
          <BrandMark size={22} />
          <span>Lantern</span>
        </div>
        <div className="repo-pill rf-repo-pill" title={snapshot.repoPath}>
          <Icon name="folder" size={13} />
          <span className="repo-name">{snapshot.repoName}</span>
          <LanguageIcons languages={languages} />
          {snapshot.branch && (
            <>
              <span className="repo-sep">/</span>
              <span className="repo-branch"><Icon name="changes" size={11} />{snapshot.branch}</span>
            </>
          )}
        </div>
        <span className="rf-sync"><span className="dot blue" /> Code map · {snapshot.codeMap.status === 'in_sync' ? 'In sync' : snapshot.codeMap.status === 'behind' ? 'Behind' : 'Unavailable'}</span>
        <div className="rf-top-spacer" />
        <span className={`rf-acp-pill ${agentReady ? '' : 'off'}`} id="rf-acp-pill">
          <span className={`dot ${agentReady ? 'green' : 'red'}`} /> {agentReady ? providerName + ' ACP ready' : providerName + ' ACP off'}
        </span>
        <button type="button" className="icon-btn" onClick={onOpenSettings} aria-label="Settings" title="Settings" id="rf-settings">
          <Icon name="settings" size={16} />
        </button>
      </header>
      <main className="rf-main" id="rf-main">
        {stage === 'choice' && renderChoice()}
        {stage === 'setup' && renderSetup()}
        {stage === 'running' && renderRunning()}
        {stage === 'stopped' && renderStopped()}
        {stage === 'failed' && renderFailed()}
        {stage === 'ready' && renderReady()}
      </main>
    </div>
  );
}

function groupChoices(choices: ReadingModelChoice[]): Array<{ provider: string; items: ReadingModelChoice[] }> {
  const groups: Array<{ provider: string; items: ReadingModelChoice[] }> = [];
  for (const choice of choices) {
    const existing = groups.find((group) => group.provider === choice.provider);
    if (existing) existing.items.push(choice);
    else groups.push({ provider: choice.provider, items: [choice] });
  }
  return groups;
}