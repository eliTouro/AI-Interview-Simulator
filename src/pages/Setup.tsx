import { motion } from 'motion/react';
import { AlertTriangle, Briefcase, Check, CheckCircle2, Clock, Info, Mic, MicOff, RotateCcw, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, Card, Notice, Pill } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { resetLabel } from '../lib/format';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { LevelMeter, MicError, openMic, stopStream, type MicErrorKind } from '../voice/mic';
import { LiveRecognizer } from '../voice/recognizer';
import { checkSupport, micHelp } from '../voice/support';
import { speak, unlockTts } from '../voice/tts';

const ROLE_IDEAS = ['Software engineering intern', 'Product manager', 'Data analyst', 'Marketing associate', 'Consulting analyst', 'Nurse'];

export default function Setup() {
  const { me, refresh } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const support = useMemo(checkSupport, []);
  const [role, setRole] = useState(params.get('role') ?? '');
  const [length, setLength] = useState<'short' | 'standard'>(params.get('length') === 'standard' ? 'standard' : 'short');
  const [micOk, setMicOk] = useState(false);
  const [starting, setStarting] = useState(false);
  const quota = me?.quota;
  const atCap = quota?.remaining === 0;

  useEffect(() => {
    void refresh().catch(() => {});
  }, [refresh]);

  const canStart = support.ok && micOk && !atCap && !starting;

  async function start() {
    if (!canStart) return;
    unlockTts(); // must happen inside the click for Safari/iOS
    setStarting(true);
    try {
      const { interview } = await api.createInterview({ targetRole: role.trim(), length });
      navigate(`/interview/${interview.id}`, { state: { fresh: true } });
    } catch (e) {
      setStarting(false);
      if (e instanceof ApiError && e.code === 'daily_cap') await refresh();
      toast({ kind: 'error', title: 'Could not start the interview', body: e instanceof Error ? e.message : undefined }, 8000);
    }
  }

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-accent">New interview</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Set up your practice interview</h1>
          <p className="mt-2 text-muted">Three quick steps, then the interviewer takes it from there.</p>
        </div>
        {quota && <QuotaBadge quota={quota} />}
      </div>

      {!support.ok && (
        <div className="mt-6">
          <Notice tone="bad" title="This browser isn’t supported for voice interviews" icon={<AlertTriangle className="size-5" />}>
            <ul className="list-disc space-y-0.5 pl-5">
              {support.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <p className="mt-2">Please open this page in the current version of <b>Chrome</b>, <b>Edge</b> or <b>Safari</b>. A laptop or desktop works best.</p>
          </Notice>
        </div>
      )}
      {support.warning && (
        <div className="mt-6">
          <Notice tone="warn" title="Unsupported browser" icon={<AlertTriangle className="size-5" />}>
            {support.warning}
          </Notice>
        </div>
      )}
      {support.ok && support.mobile && (
        <div className="mt-6">
          <Notice tone="accent" title="You’re on a phone" icon={<Info className="size-5" />}>
            Phones work, but a laptop with Chrome, Edge or Safari gives the most reliable speech recognition. Keep this page open and the screen on during the interview.
          </Notice>
        </div>
      )}
      {atCap && quota && (
        <div className="mt-6">
          <Notice tone="warn" title="You’ve used all of today’s interviews" icon={<Clock className="size-5" />}>
            Each account can start {quota.limit} interviews per day. You can start another {resetLabel(quota.resetsAt)}. Meanwhile, review your past reports in History.
          </Notice>
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <Card className="p-6 sm:p-7">
          <StepTitle n={1} title="The interview" />
          <div className="mt-5 space-y-6">
            <div>
              <p className="text-sm font-medium">Interview type</p>
              <p className="mt-1.5 text-[15px]">
                <b className="font-semibold">Behavioral</b> <span className="text-muted">· “Tell me about a time…” questions about real things you’ve done.</span>
              </p>
            </div>

            <div>
              <label htmlFor="role" className="text-sm font-medium">
                Target role <span className="font-normal text-faint">(optional)</span>
              </label>
              <div className="relative mt-2">
                <Briefcase className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
                <input
                  id="role"
                  value={role}
                  maxLength={80}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g. Software engineering intern"
                  className="h-12 w-full rounded-xl border border-line-strong bg-surface-2 pl-10 pr-4 text-[15px] outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
                  autoComplete="organization-title"
                />
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {ROLE_IDEAS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r)}
                    className={`min-h-9 rounded-full border px-3 py-1.5 text-xs transition ${role === r ? 'border-accent/50 bg-accent-soft text-accent' : 'border-line text-muted hover:border-line-strong hover:text-fg'}`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-faint">Questions are tailored to this role. Leave it blank for general questions.</p>
            </div>

            <fieldset>
              <legend className="text-sm font-medium">Length</legend>
              <div className="mt-2 grid grid-cols-2 gap-3" role="radiogroup">
                <LengthCard active={length === 'short'} onClick={() => setLength('short')} title="Short" sub="3 questions" time="about 10 min" />
                <LengthCard active={length === 'standard'} onClick={() => setLength('standard')} title="Standard" sub="5 questions" time="about 15–20 min" />
              </div>
              <p className="mt-2 text-xs text-faint">Each question gets 1–2 follow-ups based on what you say.</p>
            </fieldset>

            <div className="flex items-center gap-3 rounded-xl border border-line p-3.5 text-sm">
              <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
                <Volume2 className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">Interviewer: balanced and businesslike</p>
                <p className="text-muted">Neutral and efficient. Asks for specifics and results.</p>
              </div>
              <button
                type="button"
                className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-accent hover:bg-accent-soft"
                onClick={() => {
                  unlockTts();
                  void speak('Hello. I will be your interviewer today. Take your time with each answer.');
                }}
              >
                Hear voice
              </button>
            </div>
          </div>
        </Card>

        <div className="flex flex-col gap-6">
          <MicCheck disabled={!support.ok} onPass={setMicOk} />

          <Card className="p-6 sm:p-7">
            <StepTitle n={3} title="Start" />
            <ul className="mt-4 space-y-2 text-sm text-muted">
              <Tip>Answer out loud. There’s no typing.</Tip>
              <Tip>Take your time. Pauses never end your turn.</Tip>
              <Tip>
                Click <b className="text-fg">Done answering</b> when you’re finished. Aim for 30 seconds to 2 minutes per answer (the limit is 3).
              </Tip>
              <Tip>Feedback comes after the interview, not during it.</Tip>
              <Tip>
                Good answers tell a short story: the situation, what <i>you</i> did, and the result (a number if you can).
              </Tip>
            </ul>
            <Button size="lg" className="mt-6 w-full" disabled={!canStart} loading={starting} onClick={start} data-testid="start-interview">
              <Mic className="size-5" /> Start interview
            </Button>
            <p className="mt-2.5 text-center text-xs text-faint">
              {!support.ok
                ? 'Switch to a supported browser to continue.'
                : atCap
                  ? `Start is available again ${quota ? resetLabel(quota.resetsAt) : 'tomorrow'}.`
                  : !micOk
                    ? 'Finish the microphone check to enable Start.'
                    : 'You’re all set.'}
            </p>
          </Card>
        </div>
      </div>
    </section>
  );
}

function QuotaBadge({ quota }: { quota: NonNullable<ReturnType<typeof useSession>['me']>['quota'] }) {
  if (quota.limit === null) return <Pill tone="accent" className="self-start">Team account · no daily limit</Pill>;
  const left = quota.remaining ?? 0;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line px-4 py-2.5" data-testid="quota">
      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: quota.limit }).map((_, i) => (
          <span key={i} className={`h-2 w-5 rounded-full ${i < left ? 'bg-accent' : 'bg-line-strong'}`} />
        ))}
      </div>
      <p className="text-sm">
        <b>{left}</b> of {quota.limit} interviews left today
      </p>
    </div>
  );
}

function StepTitle({ n, title, done }: { n: number; title: string; done?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`grid size-7 place-items-center rounded-full text-xs font-semibold ${done ? 'bg-good text-white' : 'bg-accent-soft text-accent'}`}>
        {done ? <Check className="size-4" /> : n}
      </span>
      <h2 className="text-lg font-semibold">{title}</h2>
    </div>
  );
}

function LengthCard({ active, onClick, title, sub, time }: { active: boolean; onClick: () => void; title: string; sub: string; time: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`rounded-xl border p-4 text-left transition ${active ? 'border-accent bg-accent-soft ring-4 ring-accent-soft' : 'border-line-strong hover:border-accent/40'}`}
    >
      <div className="flex items-center justify-between">
        <p className="font-semibold">{title}</p>
        <span className={`grid size-5 place-items-center rounded-full border ${active ? 'border-accent bg-accent text-accent-fg' : 'border-line-strong'}`}>
          {active && <Check className="size-3" />}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted">{sub}</p>
      <p className="text-xs text-faint">{time}</p>
    </button>
  );
}

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-good" />
      <span>{children}</span>
    </li>
  );
}

type MicState = 'idle' | 'asking' | 'listening' | 'passed' | 'error';

/** S4: proves the user's voice is being picked up before Start is enabled. */
function MicCheck({ onPass, disabled }: { onPass: (ok: boolean) => void; disabled: boolean }) {
  const [state, setState] = useState<MicState>('idle');
  const [errKind, setErrKind] = useState<MicErrorKind | null>(null);
  const [errMsg, setErrMsg] = useState('');
  const [heard, setHeard] = useState('');
  const [level, setLevel] = useState(0);
  const [voiceMs, setVoiceMs] = useState(0);
  const [quiet, setQuiet] = useState(false);

  // After 8 seconds with nothing heard, say so instead of waiting silently.
  useEffect(() => {
    setQuiet(false);
    if (state !== 'listening') return;
    const t = setTimeout(() => setQuiet(true), 8000);
    return () => clearTimeout(t);
  }, [state]);
  useEffect(() => {
    if (heard || voiceMs > 300) setQuiet(false);
  }, [heard, voiceMs]);
  const streamRef = useRef<MediaStream | null>(null);
  const meterRef = useRef<LevelMeter | null>(null);
  const recRef = useRef<LiveRecognizer | null>(null);
  const support = useMemo(checkSupport, []);

  const cleanup = () => {
    recRef.current?.abort();
    meterRef.current?.close();
    stopStream(streamRef.current);
    recRef.current = null;
    meterRef.current = null;
    streamRef.current = null;
  };
  useEffect(() => cleanup, []);

  useEffect(() => {
    if (state !== 'listening') return;
    let raf = 0;
    let last = performance.now();
    let voiced = 0;
    const tick = (t: number) => {
      const lv = meterRef.current?.level() ?? 0;
      setLevel(lv);
      if (lv > 0.45) voiced += t - last;
      last = t;
      setVoiceMs(voiced);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state]);

  // Pass when we've clearly heard speech: either the recognizer produced words,
  // or sustained voice level (in case the speech service is slow).
  useEffect(() => {
    if (state === 'listening' && (heard.split(/\s+/).filter(Boolean).length >= 2 || voiceMs > 2000)) {
      setState('passed');
      onPass(true);
      setTimeout(() => {
        cleanup();
        setLevel(0);
      }, 1500);
    }
  }, [heard, voiceMs, state, onPass]);

  async function begin() {
    cleanup();
    setErrKind(null);
    setHeard('');
    setVoiceMs(0);
    onPass(false);
    setState('asking');
    try {
      const stream = await openMic();
      streamRef.current = stream;
      meterRef.current = new LevelMeter(stream);
      meterRef.current.resume();
      const rec = new LiveRecognizer({
        onText: (f, i) => setHeard(`${f} ${i}`.trim()),
        onFatal: (kind, msg) => {
          if (kind === 'blocked') {
            setErrKind('blocked');
            setErrMsg(msg);
            setState('error');
          }
        },
      });
      recRef.current = rec;
      rec.start();
      setState('listening');
    } catch (e) {
      setErrKind(e instanceof MicError ? e.kind : 'unknown');
      setErrMsg(e instanceof Error ? e.message : 'The microphone could not be started.');
      setState('error');
    }
  }

  return (
    <Card className="p-6 sm:p-7" data-testid="mic-check">
      <StepTitle n={2} title="Microphone check" done={state === 'passed'} />
      <div className="mt-5">
        {state === 'idle' && (
          <div>
            <p className="text-sm text-muted">
              Click the button, choose <b className="text-fg">Allow</b> when your browser asks, then say <span className="font-medium text-fg">“I’m ready for my interview.”</span>
            </p>
            <Button className="mt-4 w-full" variant="secondary" onClick={begin} disabled={disabled} data-testid="mic-test">
              <Mic className="size-4" /> Test my microphone
            </Button>
          </div>
        )}

        {state === 'asking' && <p className="text-sm text-muted">Waiting for microphone permission… look for the prompt near the address bar.</p>}

        {(state === 'listening' || state === 'passed') && (
          <div>
            <p className="text-sm text-muted">
              {state === 'passed' ? (
                <span className="font-medium text-good">Your voice is coming through clearly.</span>
              ) : (
                <>
                  Say out loud: <span className="font-medium text-fg">“I’m ready for my interview.”</span>
                </>
              )}
            </p>
            <div className="mt-4 flex items-center gap-3">
              <div className={`grid size-10 shrink-0 place-items-center rounded-full ${state === 'passed' ? 'bg-good-soft text-good' : 'bg-accent-soft text-accent'}`}>
                {state === 'passed' ? <Check className="size-5" /> : <Mic className="size-5" />}
              </div>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-surface-2" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
                <motion.div
                  className={`h-full rounded-full ${state === 'passed' ? 'bg-good' : 'bg-gradient-to-r from-accent to-accent-2'}`}
                  animate={{ width: `${state === 'passed' ? 100 : Math.max(3, level * 100)}%` }}
                  transition={{ duration: 0.08 }}
                />
              </div>
            </div>
            <div className="mt-3 min-h-11 rounded-lg bg-surface-2 px-3 py-2.5 text-sm" aria-live="polite">
              {heard ? <span>“{heard}”</span> : <span className="text-faint">{state === 'listening' ? 'Listening…' : ''}</span>}
            </div>
            {state === 'listening' && quiet && (
              <p className="mt-3 text-sm text-warn" role="status">
                We can’t hear you yet. Check that your microphone isn’t muted, or choose a different input in your computer’s sound settings.
              </p>
            )}
            {state === 'passed' && (
              <button className="-ml-2 mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs text-muted hover:text-fg" onClick={begin}>
                <RotateCcw className="size-3.5" /> Test again
              </button>
            )}
          </div>
        )}

        {state === 'error' && (
          <div className="space-y-4" data-testid="mic-error">
            <Notice tone="bad" title={errKind === 'blocked' ? 'Microphone access is blocked' : errKind === 'missing' ? 'No microphone found' : 'Microphone problem'} icon={<MicOff className="size-5" />}>
              <p>{errMsg} The interview can’t start without a working microphone.</p>
              {errKind === 'blocked' && (
                <>
                  <p className="mt-2 font-medium">To turn it on:</p>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                    {micHelp(support.browser).map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                </>
              )}
            </Notice>
            <Button variant="secondary" className="w-full" onClick={begin}>
              <RotateCcw className="size-4" /> Try again
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
