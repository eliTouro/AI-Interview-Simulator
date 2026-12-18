import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Hand, Loader2, Mic, MicOff, Play, RotateCcw, Square, Volume2, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { MAX_ANSWER_MS, WARN_ANSWER_MS, type Interview, type Turn } from '../../shared/types';
import { Button, ButtonLink, Card, Dialog, Notice, PageLoader, Toggle } from '../components/ui';
import { InterviewerPortrait, Waves } from '../components/visuals';
import { api, ApiError, beaconEnd } from '../lib/api';
import { clock } from '../lib/format';
import { useToast } from '../lib/toast';
import { LevelMeter, MicError, openMic, SpeechOnsetDetector, stopStream } from '../voice/mic';
import { LiveRecognizer } from '../voice/recognizer';
import { AnswerRecorder } from '../voice/recorder';
import { checkSupport, micHelp } from '../voice/support';
import { cancelSpeech, speak, unlockTts } from '../voice/tts';
import { NotFound } from './NotFound';

type Phase = 'loading' | 'ready' | 'thinking' | 'speaking' | 'listening' | 'saving' | 'repeat' | 'closing' | 'failed' | 'micError' | 'notFound';

export default function InterviewPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [interview, setInterview] = useState<Interview | null>(null);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [finalText, setFinalText] = useState('');
  const [interim, setInterim] = useState('');
  const [showTranscript, setShowTranscript] = useState(() => localStorage.getItem('showTranscript') !== 'false');
  const [elapsed, setElapsed] = useState(0);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [micErr, setMicErr] = useState<MicError | null>(null);
  const [failMsg, setFailMsg] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [retrying, setRetrying] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [failKind, setFailKind] = useState<'ai_saved' | 'ai_unsaved' | 'other'>('other');
  const [answeredAny, setAnsweredAny] = useState(false);

  const stream = useRef<MediaStream | null>(null);
  const meter = useRef<LevelMeter | null>(null);
  const recognizer = useRef<LiveRecognizer | null>(null);
  const recorder = useRef(new AnswerRecorder());
  const onset = useRef(new SpeechOnsetDetector());
  const srFirst = useRef<number | null>(null);
  const listenStart = useRef(0);
  const warned = useRef(false);
  const uploads = useRef(new Set<Promise<unknown>>());
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const turnRef = useRef(turn);
  turnRef.current = turn;
  const finishing = useRef(false);

  useEffect(() => localStorage.setItem('showTranscript', String(showTranscript)), [showTranscript]);

  // ------------------------------------------------------------ setup / teardown
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let detail;
      try {
        detail = await api.getInterview(id);
      } catch (e) {
        if (!cancelled) setPhase(e instanceof ApiError && e.status === 404 ? 'notFound' : 'failed');
        if (!(e instanceof ApiError && e.status === 404)) setFailMsg(e instanceof Error ? e.message : 'Could not load the interview.');
        return;
      }
      const iv = detail.interview;
      if (!detail.viewerIsOwner) return void (!cancelled && setPhase('notFound'));
      if (iv.status !== 'in_progress') return void navigate(`/interviews/${id}`, { replace: true });
      setInterview(iv);
      setAnsweredAny(iv.turns.some((t) => t.answer));
      if (!checkSupport().ok) {
        setMicErr(new MicError('missing', 'This browser can’t run voice interviews. Use current Chrome, Edge or Safari.'));
        return void setPhase('micError');
      }
      try {
        stream.current = await openMic();
        meter.current = new LevelMeter(stream.current);
        meter.current.resume();
        // The mic can disappear mid-interview (unplugged, taken by another app, phone call).
        stream.current.getAudioTracks()[0]?.addEventListener('ended', () => {
          if (cancelled || ['closing', 'saving', 'failed'].includes(phaseRef.current)) return;
          recognizer.current?.abort();
          recorder.current.discard();
          setMicErr(new MicError('missing', 'The microphone stopped working.'));
          setPhase('micError');
        });
      } catch (e) {
        if (cancelled) return;
        setMicErr(e instanceof MicError ? e : new MicError('unknown', 'The microphone could not be started.'));
        return void setPhase('micError');
      }
      if (cancelled) return;
      const last = iv.turns.at(-1);
      const fresh = (location.state as { fresh?: boolean } | null)?.fresh;
      if (last && !last.answer) {
        setTurn(last);
        setPhase('ready'); // resuming: wait for a click so the browser allows speech
      } else if (fresh) {
        void requestNext(iv, null);
      } else {
        setPhase('ready');
      }
    })();
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    // Audio contexts may start suspended outside a click (iOS) or after a screen lock.
    const wake = () => meter.current?.resume();
    const vis = () => document.visibilityState === 'visible' && wake();
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    window.addEventListener('pointerdown', wake);
    document.addEventListener('visibilitychange', vis);
    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', wake);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      cancelSpeech();
      recognizer.current?.abort();
      recorder.current.discard();
      meter.current?.close();
      stopStream(stream.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Warn before leaving mid-interview.
  useEffect(() => {
    const active = ['thinking', 'speaking', 'listening', 'saving'].includes(phase);
    if (!active) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [phase]);

  // Per-frame loop while listening: onset detection, timer, limits (I6).
  useEffect(() => {
    if (phase !== 'listening') return;
    let raf = 0;
    const tick = () => {
      const now = performance.now();
      if (meter.current) onset.current.feed(meter.current.rms(), now);
      // I6: an answer may run 3 minutes, counted from the first word (like answer length).
      const firstWord = onset.current.onsetAt ?? (srFirst.current !== null ? srFirst.current - 350 : null);
      const ms = firstWord !== null ? now - Math.max(firstWord, listenStart.current) : 0;
      setElapsed(ms);
      // Never wait forever for a first word: the turn also ends 3 minutes after the question.
      if (firstWord === null && now - listenStart.current >= MAX_ANSWER_MS) {
        void finishAnswer('time_limit');
        return;
      }
      if (ms >= WARN_ANSWER_MS && !warned.current) {
        warned.current = true;
        toast({ kind: 'warn', title: '30 seconds left for this answer', body: 'Start wrapping up. The turn ends automatically at 3:00.' }, 8000);
      }
      if (ms >= MAX_ANSWER_MS) {
        void finishAnswer('time_limit');
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // ------------------------------------------------------------ core flow
  const askTurn = useCallback(async (t: Turn) => {
    setTurn(t);
    setFinalText('');
    setInterim('');
    setPhase('speaking');
    await speak(t.text);
    if (turnRef.current?.index !== t.index || phaseRef.current !== 'speaking') return;
    if (t.kind === 'closing') return;
    startListening();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function startListening() {
    if (!stream.current) return;
    cancelSpeech();
    meter.current?.resume();
    setFinalText('');
    setInterim('');
    setElapsed(0);
    warned.current = false;
    finishing.current = false;
    onset.current = new SpeechOnsetDetector();
    srFirst.current = null;
    recorder.current.start(stream.current);
    const rec = new LiveRecognizer({
      onText: (f, i) => {
        setFinalText(f);
        setInterim(i);
      },
      onFirstResult: (at) => (srFirst.current = at),
      onFatal: (kind, msg) => kind === 'network' && toast({ kind: 'warn', title: 'Live captions paused', body: msg }, 8000),
    });
    recognizer.current = rec;
    rec.start();
    listenStart.current = performance.now();
    setPhase('listening');
  }

  /**
   * Calls the interviewer. An AI error is retried once (spec); a second AI error saves the
   * interview as failed. Losing the connection is not an AI error: we wait for it to come
   * back and try again, so a brief network blip never fails the interview.
   */
  async function requestNext(iv: Interview, body: Record<string, unknown> | null): Promise<void> {
    setPhase('thinking');
    const payload = body ?? {};
    let aiErrors = 0;
    let netErrors = 0;
    for (;;) {
      try {
        const res = await api.next(iv.id, payload);
        if (body?.answer) setAnsweredAny(true);
        if (res.status === 'ended_early' || res.status === 'failed') return void goToReport();
        if (!res.turn) return void goToReport();
        if (res.turn.kind === 'closing') {
          setTurn(res.turn);
          setPhase('closing');
          await speak(res.turn.text);
          return void goToReport();
        }
        return void askTurn(res.turn);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'empty_answer') return void setPhase('repeat');
        if (e instanceof ApiError && e.code === 'not_in_progress') return void goToReport();
        if (e instanceof ApiError && e.status === 0 && netErrors < 8) {
          netErrors++;
          setReconnecting(true);
          await waitForConnection();
          setReconnecting(false);
          continue;
        }
        const isAi = e instanceof ApiError && e.status >= 500;
        if (isAi && aiErrors === 0) {
          aiErrors++;
          setRetrying(true);
          await new Promise((r) => setTimeout(r, 400));
          setRetrying(false);
          continue;
        }
        const msg = e instanceof Error ? e.message : 'Something went wrong.';
        if (isAi) {
          const saved = await api.fail(iv.id, msg).then(() => true, () => false);
          setFailKind(saved ? 'ai_saved' : 'ai_unsaved');
        } else {
          setFailKind('other');
        }
        setFailMsg(msg);
        setPhase('failed');
        return;
      }
    }
  }

  async function finishAnswer(endedBy: 'done' | 'time_limit' | 'end_interview') {
    if (finishing.current || !interview || !turnRef.current) return;
    finishing.current = true;
    const t = turnRef.current;
    const doneAt = performance.now();
    const text = recognizer.current?.stop() ?? '';
    recognizer.current = null;
    setPhase(endedBy === 'end_interview' ? 'saving' : 'thinking');
    const { blob, durationMs } = await recorder.current.stop();

    const candidates = [onset.current.onsetAt, srFirst.current !== null ? srFirst.current - 350 : null].filter((x): x is number => x !== null);
    const firstWord = candidates.length ? Math.max(listenStart.current, Math.min(...candidates)) : null;
    const timeToStartMs = firstWord !== null ? firstWord - listenStart.current : null;
    const answerLengthMs = firstWord !== null ? doneAt - firstWord : null;
    const hasAudio = blob.size > 1000;

    const upload = async () => {
      for (let i = 0; i < 4; i++) {
        try {
          return await api.uploadAudio(interview.id, t.index, blob, text, durationMs);
        } catch (e) {
          if (e instanceof ApiError && e.status > 0 && e.status < 500) return null;
          if (e instanceof ApiError && e.status === 0) await waitForConnection();
          else await new Promise((r) => setTimeout(r, 800));
        }
      }
      return null;
    };

    let browserTranscript = text;
    if (!text.trim()) {
      // No live words: wait for the server transcription before deciding.
      const res = hasAudio ? await upload() : null;
      browserTranscript = res?.transcript ?? '';
      if (!browserTranscript.trim()) {
        if (endedBy === 'end_interview') {
          await api.end(interview.id).catch(() => {});
          return void goToReport();
        }
        finishing.current = false;
        return void setPhase('repeat');
      }
    } else if (hasAudio) {
      const p = upload();
      uploads.current.add(p);
      void p.finally(() => uploads.current.delete(p));
    }

    await requestNext(interview, {
      turnIndex: t.index,
      endAfter: endedBy === 'end_interview',
      answer: { browserTranscript, timeToStartMs, answerLengthMs, endedBy, hasAudio, audioMime: blob.type },
    });
  }

  async function goToReport() {
    setPhase('saving');
    cancelSpeech();
    if (uploads.current.size) await Promise.allSettled([...uploads.current]);
    navigate(`/interviews/${id}`, { replace: true, state: { justFinished: true } });
  }

  async function endInterview() {
    setConfirmEnd(false);
    cancelSpeech();
    if (phaseRef.current === 'listening') {
      const spoke = (recognizer.current?.text ?? '').trim() || onset.current.onsetAt !== null;
      if (spoke) return void finishAnswer('end_interview');
      recognizer.current?.abort();
      recorder.current.discard();
    }
    setPhase('saving');
    try {
      await api.end(id);
    } catch {
      /* the server marks stale interviews ended early anyway */
    }
    void goToReport();
  }

  function begin() {
    unlockTts();
    meter.current?.resume();
    if (turn && !turn.answer) void askTurn(turn);
    else if (interview) void requestNext(interview, null);
  }

  // Tab closed or navigated away mid-interview: tell the server right away so it shows
  // as ended early (answers already given are saved). Reloading asks first (beforeunload).
  useEffect(() => {
    const h = (e: PageTransitionEvent) => {
      if (e.persisted) return;
      if (['thinking', 'speaking', 'listening', 'repeat', 'ready'].includes(phaseRef.current) && turnRef.current) beaconEnd(id);
    };
    window.addEventListener('pagehide', h);
    return () => window.removeEventListener('pagehide', h);
  }, [id]);

  // Keep a phone's screen on during the interview.
  useEffect(() => {
    if (!['thinking', 'speaking', 'listening', 'saving', 'closing'].includes(phase)) return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request('screen').then((l) => (lock = l), () => {});
    return () => void lock?.release().catch(() => {});
  }, [phase === 'listening' || phase === 'speaking' || phase === 'thinking']); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------ render
  if (phase === 'notFound') return <NotFound title="Interview not found" body="This interview doesn’t exist or isn’t yours." />;
  if (phase === 'loading' || !interview) return <PageLoader label="Getting your interview ready…" />;

  if (phase === 'micError') {
    const help = micHelp(checkSupport().browser);
    return (
      <section className="mx-auto max-w-lg px-4 py-16">
        <Notice tone="bad" title={micErr?.kind === 'blocked' ? 'Microphone access is blocked' : 'Microphone unavailable'} icon={<MicOff className="size-5" />}>
          <p>{micErr?.message} The interview can’t continue without a working microphone.</p>
          {micErr?.kind === 'blocked' && (
            <ol className="mt-2 list-decimal space-y-0.5 pl-5">
              {help.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          )}
        </Notice>
        <div className="mt-6 flex gap-3">
          <Button onClick={() => window.location.reload()}>
            <RotateCcw className="size-4" /> Reload and try again
          </Button>
          <ButtonLink to="/setup" variant="secondary">Back to setup</ButtonLink>
        </div>
      </section>
    );
  }

  if (phase === 'failed') {
    return (
      <section className="mx-auto max-w-lg px-4 py-16">
        <Notice tone="bad" title="The interview couldn’t continue" icon={<AlertTriangle className="size-5" />}>
          <p>{failMsg || 'The AI service failed twice in a row.'}</p>
          {failKind === 'ai_saved' ? (
            <p className="mt-2">
              We tried again and it failed a second time, so we saved this interview as <b>failed</b> with your answers so far. It does <b>not</b> count toward your daily limit.
            </p>
          ) : failKind === 'ai_unsaved' ? (
            <p className="mt-2">We couldn’t reach the server to record the failure. Your answers so far are saved, and the interview will show in History as ended early.</p>
          ) : (
            <p className="mt-2">Your answers so far are saved. Reload the page to pick up where you left off.</p>
          )}
        </Notice>
        <div className="mt-6 flex flex-wrap gap-3">
          {failKind === 'other' && (
            <Button onClick={() => window.location.reload()}>
              <RotateCcw className="size-4" /> Reload
            </Button>
          )}
          <ButtonLink to="/setup" variant={failKind === 'other' ? 'secondary' : 'primary'}>Start a new interview</ButtonLink>
          <ButtonLink to="/history" variant="secondary">Go to History</ButtonLink>
        </div>
      </section>
    );
  }

  const qNum = turn?.questionNumber ?? 1;
  const interviewerTalking = phase === 'speaking' || phase === 'closing';
  const userTalking = phase === 'listening';
  const remaining = MAX_ANSWER_MS - elapsed;
  const statusLine: Record<Phase, string> = {
    loading: '',
    ready: 'Ready when you are',
    thinking: reconnecting ? 'Connection lost. Waiting to reconnect…' : retrying ? 'Taking longer than usual… trying again' : 'Interviewer is thinking…',
    speaking: 'Interviewer is speaking',
    listening: 'Your turn: answer out loud',
    saving: 'Saving your interview…',
    repeat: 'We didn’t catch that',
    closing: 'Interviewer is wrapping up',
    failed: '',
    micError: '',
    notFound: '',
  };

  return (
    <section className="mx-auto max-w-6xl px-4 pb-[calc(8rem+var(--badge-h)+env(safe-area-inset-bottom))] pt-6 sm:px-6 sm:pt-10 md:pb-12">
      <h1 className="sr-only">Interview, question {qNum} of {interview.plannedQuestions}</h1>
      {!online && (
        <div className="mb-4">
          <Notice tone="warn" title="You’re offline" icon={<WifiOff className="size-5" />}>
            Your answers so far are saved. Reconnect to continue. If you close the tab, the interview will show in History as ended early.
          </Notice>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-muted">
          <span className="font-medium text-fg">Behavioral</span>
          <span aria-hidden>·</span>
          <span>Businesslike</span>
          {interview.targetRole && (
            <>
              <span aria-hidden>·</span>
              <span className="max-w-[40vw] truncate">{interview.targetRole}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-3" aria-label={`Question ${qNum} of ${interview.plannedQuestions}`}>
          <div className="flex gap-1" aria-hidden>
            {Array.from({ length: interview.plannedQuestions }).map((_, i) => (
              <span key={i} className={`h-1.5 w-6 rounded-full transition-colors ${i < qNum - 1 ? 'bg-accent' : i === qNum - 1 ? 'bg-accent/60' : 'bg-line-strong'}`} />
            ))}
          </div>
          <span className="text-sm font-medium tabular-nums">
            Question {qNum} of {interview.plannedQuestions}
            {turn?.kind === 'followup' && <span className="font-normal text-muted"> · follow-up</span>}
          </span>
        </div>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-[280px_1fr] lg:grid-cols-[320px_1fr]">
        {/* Who is talking */}
        <Card className="flex flex-row items-center gap-3 p-3 sm:gap-4 sm:p-4 md:flex-col md:items-stretch md:p-5">
          <InterviewerPortrait speaking={interviewerTalking} className="aspect-square w-16 shrink-0 sm:w-24 md:w-full" />
          <div className="min-w-0 flex-1 space-y-2.5 md:mt-1">
            <TalkerRow label="Interviewer" active={interviewerTalking}>
              <Waves active={interviewerTalking} synthetic bars={14} />
            </TalkerRow>
            <TalkerRow label="You" active={userTalking}>
              <Waves active={userTalking} getLevel={() => meter.current?.level() ?? 0} tone="teal" bars={14} />
            </TalkerRow>
          </div>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          {/* Status */}
          <div className="flex items-center gap-2.5 text-sm font-medium">
            <span className="flex items-center gap-2.5" role="status" aria-live="polite" data-testid="phase">
            {phase === 'thinking' || phase === 'saving' ? (
              <Loader2 className="size-4 animate-spin text-accent" />
            ) : phase === 'listening' ? (
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-2 opacity-60" />
                <span className="relative inline-flex size-2.5 rounded-full bg-accent-2" />
              </span>
            ) : (
              <Volume2 className="size-4 text-accent" />
            )}
            <span>{statusLine[phase]}</span>
            </span>
            {phase === 'listening' && (
              <span className={`ml-auto tabular-nums ${remaining < MAX_ANSWER_MS - WARN_ANSWER_MS ? 'font-semibold text-warn' : 'text-muted'}`} data-testid="answer-timer">
                {clock(elapsed)} / 3:00
              </span>
            )}
          </div>

          {/* Current question */}
          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <p className="text-xs font-medium uppercase tracking-wider text-faint">
                {turn?.kind === 'followup' ? 'Follow-up' : turn?.kind === 'closing' ? 'Closing' : 'Question'}
              </p>
              {turn && (phase === 'ready' || phase === 'repeat') && turn.kind !== 'closing' && (
                <button
                  className="-my-2 ml-auto inline-flex min-h-10 items-center gap-1 rounded-lg px-3 text-xs text-muted hover:bg-surface-2 hover:text-fg"
                  onClick={() => {
                    unlockTts();
                    void speak(turn.text);
                  }}
                  title="Hear the question again"
                >
                  <Volume2 className="size-3.5" /> Replay
                </button>
              )}
            </div>
            <AnimatePresence mode="wait">
              <motion.p
                key={turn?.index ?? 'none'}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-2 text-xl leading-snug tracking-tight sm:text-[1.7rem] sm:leading-[1.3]"
                data-testid="question"
              >
                {turn ? turn.text : phase === 'thinking' ? <span className="text-faint">The interviewer is preparing the first question…</span> : <span className="text-faint">Press Begin to hear the first question.</span>}
              </motion.p>
            </AnimatePresence>
          </Card>

          {/* Live transcript */}
          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Your live transcript</p>
              <Toggle checked={showTranscript} onChange={setShowTranscript} label="Show" ariaLabel="Show live transcript" />
            </div>
            {showTranscript ? (
              <div className="mt-3 max-h-48 min-h-20 overflow-y-auto text-[15px] leading-relaxed" data-testid="live-transcript" aria-live="off">
                {finalText || interim ? (
                  <p>
                    {finalText} <span className="text-faint">{interim}</span>
                  </p>
                ) : (
                  <p className="text-faint">{phase === 'listening' ? 'Listening… start whenever you’re ready. Pauses are fine.' : 'Your words will appear here while you answer.'}</p>
                )}
              </div>
            ) : (
              <p className="mt-3 text-sm text-faint">Transcript hidden. You’re still being recorded and transcribed.</p>
            )}
          </Card>

          {phase === 'repeat' && (
            <Notice tone="warn" title="We didn’t catch any words in that answer" icon={<Mic className="size-5" />}>
              Check that your microphone isn’t muted, then answer the same question again. We won’t move on without an answer.
            </Notice>
          )}

          {/* Controls */}
          <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg p-4 pb-[calc(max(1rem,env(safe-area-inset-bottom))+var(--badge-h))] md:static md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2">
              {phase === 'ready' ? (
                <Button size="lg" className="min-w-0 flex-1 sm:max-w-xs" onClick={begin} data-testid="begin">
                  <Play className="size-5" /> {turn ? 'Resume interview' : 'Begin interview'}
                </Button>
              ) : phase === 'repeat' ? (
                <Button size="lg" className="min-w-0 flex-1 sm:max-w-xs" onClick={startListening} data-testid="answer-again">
                  <Mic className="size-5" /> Answer again
                </Button>
              ) : phase === 'speaking' ? (
                <Button size="lg" variant="secondary" className="min-w-0 flex-1 sm:max-w-xs" onClick={startListening} data-testid="skip-to-answer">
                  <Mic className="size-5" /> Start answering now
                </Button>
              ) : (
                <Button
                  size="lg"
                  className="min-w-0 flex-1 sm:max-w-xs"
                  disabled={phase !== 'listening'}
                  onClick={() => void finishAnswer('done')}
                  data-testid="done-answering"
                >
                  <Hand className="size-5" /> Done answering
                </Button>
              )}
              <Button
                size="lg"
                variant="secondary"
                onClick={() => setConfirmEnd(true)}
                disabled={phase === 'saving' || phase === 'closing' || (phase === 'thinking' && reconnecting)}
                data-testid="end-interview"
              >
                <Square className="size-4" /> End<span className="hidden sm:inline"> interview</span>
              </Button>
              <p className="w-full text-center text-xs text-faint max-sm:hidden sm:ml-3 sm:w-auto sm:flex-1 sm:text-left">
                {phase === 'listening' ? (
                  <>
                    Pausing won’t end your answer. Click <b className="font-medium text-muted">Done answering</b> when you’re finished.
                  </>
                ) : (
                  'Feedback comes after the interview.'
                )}
              </p>
            </div>
          </div>
        </div>
      </div>

      <Dialog
        open={confirmEnd}
        title="End the interview now?"
        onClose={() => setConfirmEnd(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmEnd(false)} data-autofocus>
              Keep going
            </Button>
            <Button onClick={() => void endInterview()} data-testid="confirm-end">
              End and get my report
            </Button>
          </>
        }
      >
        {answeredAny || phase === 'listening'
          ? 'You’ll get a report on the answers you’ve given so far. If you’re mid-answer, what you’ve said is included.'
          : 'You haven’t answered anything yet, so there won’t be anything to report on.'}
      </Dialog>
    </section>
  );
}

function TalkerRow({ label, active, children }: { label: string; active: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 transition-colors ${active ? 'bg-surface-2' : ''}`}>
      <span className={`text-sm ${active ? 'font-medium text-fg' : 'text-faint'}`}>{label}</span>
      {children}
    </div>
  );
}

/** Resolves once the browser is online again (then gives the network a moment). */
function waitForConnection() {
  return new Promise<void>((resolve) => {
    const done = () => setTimeout(resolve, 1000);
    if (navigator.onLine) return void setTimeout(resolve, 2500);
    window.addEventListener('online', done, { once: true });
  });
}
