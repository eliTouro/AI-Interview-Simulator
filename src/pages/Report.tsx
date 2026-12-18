import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Clock,
  FileText,
  Flag,
  Loader2,
  MessageSquareQuote,
  Mic,
  Printer,
  RefreshCw,
  Repeat,
  Star,
  Timer,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { THRESHOLDS, type AiLog, type AnswerFeedback, type Interview, type Turn } from '../../shared/types';
import { Button, ButtonLink, Card, Notice, PageLoader, Pill, StatusBadge } from '../components/ui';
import { api, ApiError, type InterviewDetail } from '../lib/api';
import { dateTime, duration, lengthLabel, usd } from '../lib/format';
import { useToast } from '../lib/toast';
import { NotFound } from './NotFound';

type Gen = { state: 'idle' } | { state: 'running'; done: number; total: number; step: string } | { state: 'error'; message: string };

export default function ReportPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const staffRoute = location.pathname.startsWith('/team/');
  const [detail, setDetail] = useState<InterviewDetail | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [gen, setGen] = useState<Gen>({ state: 'idle' });
  const [tab, setTab] = useState<'report' | 'transcript'>('report');

  const load = useCallback(async () => {
    try {
      const d = await api.getInterview(id);
      setDetail(d);
      return d;
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Could not load this interview.'));
      return null;
    }
  }, [id]);

  const generate = useCallback(async () => {
    const started = Date.now();
    try {
      setGen({ state: 'running', done: 0, total: 1, step: 'Reading your answers…' });
      const plan = await api.reportPlan(id);
      const todo = plan.questions.filter((q) => !plan.done.includes(q));
      const total = plan.questions.length + 1;
      let done = plan.questions.length - todo.length;
      setGen({ state: 'running', done, total, step: 'Analyzing your answers…' });
      await Promise.all(
        todo.map(async (q) => {
          try {
            await api.reportBlock(id, q);
          } catch {
            await api.reportBlock(id, q); // retry once
          }
          done++;
          setGen({ state: 'running', done, total, step: `Analyzed ${done} of ${plan.questions.length} questions…` });
        }),
      );
      setGen({ state: 'running', done, total, step: 'Choosing your top 3 fixes…' });
      try {
        await api.reportFinalize(id);
      } catch {
        await api.reportFinalize(id);
      }
      await load();
      setGen({ state: 'idle' });
      console.info(`Report ready in ${Math.round((Date.now() - started) / 1000)}s`);
    } catch (e) {
      setGen({ state: 'error', message: e instanceof Error ? e.message : 'The report could not be produced.' });
    }
  }, [id, load]);

  useEffect(() => {
    void (async () => {
      const d = await load();
      const iv = d?.interview;
      if (iv && !iv.report && (iv.status === 'completed' || iv.status === 'ended_early') && iv.turns.some((t) => t.answer)) {
        void generate();
      }
    })();
  }, [load, generate]);

  if (error) {
    if (error.status === 404) return <NotFound title="Interview not found" body="This interview doesn’t exist, was deleted, or isn’t yours." />;
    return (
      <section className="mx-auto max-w-lg px-4 py-16">
        <Notice tone="bad" title="Couldn’t load this interview" icon={<AlertTriangle className="size-5" />}>
          {error.message}
        </Notice>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          <RefreshCw className="size-4" /> Try again
        </Button>
      </section>
    );
  }
  if (!detail) {
    // Straight from the interview: show the report progress right away, not a bare spinner.
    if ((location.state as { justFinished?: boolean } | null)?.justFinished) {
      return (
        <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
          <Generating gen={{ state: 'running', done: 0, total: 1, step: 'Saving your last answer…' }} onRetry={() => {}} />
        </section>
      );
    }
    return <PageLoader label="Loading your interview…" />;
  }

  const iv = detail.interview;
  const answered = iv.turns.filter((t) => t.answer);
  const backTo = staffRoute ? '/team' : '/history';

  return (
    <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <Link to={backTo} className="no-print inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> {staffRoute ? 'Team view' : 'History'}
      </Link>

      <header className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={iv.status} />
            {iv.deletedByUser && (
              <Pill tone="bad">
                <Trash2 className="size-3" /> Deleted by user
              </Pill>
            )}
          </div>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{iv.targetRole || 'Behavioral interview'}</h1>
          <p className="mt-1.5 text-sm text-muted">
            {dateTime(iv.startedAt)} · {lengthLabel(iv.length)} · {answered.length} answer{answered.length === 1 ? '' : 's'}
            {iv.endedAt && ` · ${duration(new Date(iv.endedAt).getTime() - new Date(iv.startedAt).getTime())}`}
          </p>
          {detail.viewerIsStaff && !detail.viewerIsOwner && (
            <p className="mt-1 text-sm text-muted">
              {iv.ownerName} · {iv.ownerEmail} · AI cost {usd(iv.aiCostUsd)}
            </p>
          )}
        </div>
        <div className="no-print flex flex-wrap gap-2">
          {iv.report && (
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="size-4" /> Print / PDF
            </Button>
          )}
          {detail.viewerIsOwner && (
            <ButtonLink to={`/setup?role=${encodeURIComponent(iv.targetRole)}&length=${iv.length}`} size="sm">
              <Mic className="size-4" /> Start a new interview
            </ButtonLink>
          )}
        </div>
      </header>

      {iv.status === 'in_progress' && detail.viewerIsOwner && (
        <div className="mt-8">
          <Notice tone="accent" title="This interview is still in progress" icon={<Mic className="size-5" />}>
            <p>You can pick up where you left off.</p>
            <ButtonLink to={`/interview/${iv.id}`} size="sm" className="mt-3">Resume interview</ButtonLink>
          </Notice>
        </div>
      )}

      {iv.status === 'failed' && (
        <div className="mt-8">
          <Notice tone="bad" title="This interview failed" icon={<AlertTriangle className="size-5" />}>
            <p>{iv.failureReason || 'The AI service failed.'} It was saved with what was captured, and it doesn’t count toward the daily limit.</p>
          </Notice>
        </div>
      )}

      <div className="no-print mt-8 flex gap-1 rounded-xl border border-line p-1 sm:inline-flex" role="tablist" aria-label="Interview sections">
        <TabBtn active={tab === 'report'} onClick={() => setTab('report')} icon={<FileText className="size-4" />} id="report">
          Report
        </TabBtn>
        <TabBtn active={tab === 'transcript'} onClick={() => setTab('transcript')} icon={<MessageSquareQuote className="size-4" />} id="transcript">
          <span>
            Transcript<span className="max-sm:hidden"> &amp; audio</span>
          </span>
        </TabBtn>
      </div>

      <div className="mt-6" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'transcript' ? (
          <FullTranscript iv={iv} />
        ) : iv.report ? (
          <ReportBody iv={iv} />
        ) : answered.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="font-medium">No answers were recorded</p>
            <p className="mt-1 text-sm text-muted">This interview ended before any answer was given, so there’s nothing to report on.</p>
            {detail.viewerIsOwner && <ButtonLink to="/setup" className="mt-5">Start a new interview</ButtonLink>}
          </Card>
        ) : iv.status === 'in_progress' ? null : iv.status === 'failed' ? (
          <Card className="p-8 text-center">
            <p className="font-medium">No report for a failed interview</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">The answers that were captured are under <b>Transcript &amp; audio</b>.</p>
            {detail.viewerIsOwner && <ButtonLink to="/setup" className="mt-5">Start a new interview</ButtonLink>}
          </Card>
        ) : (
          <Generating gen={gen} onRetry={generate} />
        )}
      </div>

      {iv.report && tab === 'report' && (detail.viewerIsOwner || iv.rating) && (
        <div className="no-print mt-10">
          <RatingCard iv={iv} editable={detail.viewerIsOwner} onSaved={load} />
        </div>
      )}

      {detail.viewerIsStaff && (
        <div className="no-print mt-10">
          <AiLogs id={iv.id} />
        </div>
      )}

      {detail.viewerIsOwner && <DeleteRow id={iv.id} />}
    </section>
  );
}

function TabBtn({ active, onClick, icon, children, id }: { active: boolean; onClick: () => void; icon: ReactNode; children: ReactNode; id: string }) {
  return (
    <button
      role="tab"
      id={`tab-${id}`}
      aria-controls={`panel-${id}`}
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition sm:flex-none ${active ? 'bg-elev text-fg shadow-sm ring-1 ring-line-strong' : 'text-muted hover:text-fg'}`}
    >
      {icon}
      {children}
    </button>
  );
}

function Generating({ gen, onRetry }: { gen: Gen; onRetry: () => void }) {
  if (gen.state === 'error') {
    return (
      <Card className="p-6 sm:p-8" data-testid="report-error">
        <Notice tone="bad" title="The report couldn’t be produced" icon={<AlertTriangle className="size-5" />}>
          <p>{gen.message} Your interview and answers are saved, so nothing is lost.</p>
        </Notice>
        <Button className="mt-5" onClick={onRetry} data-testid="report-retry">
          <RefreshCw className="size-4" /> Retry
        </Button>
      </Card>
    );
  }
  const pct = gen.state === 'running' ? Math.round(((gen.done + 0.4) / gen.total) * 100) : 5;
  return (
    <Card className="p-6 sm:p-8" data-testid="report-generating">
      <div className="flex items-center gap-3">
        <Loader2 className="size-5 animate-spin text-accent" />
        <p className="font-medium">Writing your feedback report</p>
      </div>
      <p className="mt-1 text-sm text-muted" role="status">{gen.state === 'running' ? gen.step : 'Starting…'} This usually takes 15–45 seconds.</p>
      <div className="mt-5 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Report progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(95, pct)}>
        <motion.div className="h-full rounded-full bg-gradient-to-r from-accent to-accent-2" animate={{ width: `${Math.min(95, pct)}%` }} transition={{ duration: 0.6 }} />
      </div>
      <div className="mt-6 space-y-3" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-surface-2" style={{ animationDelay: `${i * 150}ms` }} />
        ))}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ report body
function answerLabel(t: Turn) {
  return t.kind === 'question' ? `Question ${t.questionNumber}` : `Q${t.questionNumber} follow-up`;
}

function ReportBody({ iv }: { iv: Interview }) {
  const report = iv.report!;
  const byIndex = new Map(report.answers.map((a) => [a.turnIndex, a]));
  const answers = report.answers;
  const totals = useMemo(() => {
    const ms = answers.map((a) => a.measures);
    const avg = (xs: (number | null)[]) => {
      const v = xs.filter((x): x is number => x !== null);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    };
    const lengthSum = ms.reduce((a, m) => a + (m.answerLengthMs ?? 0), 0);
    const fillers = ms.reduce((a, m) => a + m.fillerTotal, 0);
    return {
      fillers,
      perMin: lengthSum > 0 ? Math.round((fillers / Math.max(lengthSum / 60000, 0.25 * ms.length)) * 10) / 10 : null,
      fillerFlags: ms.filter((m) => m.fillerFlag).length,
      avgLen: avg(ms.map((m) => m.answerLengthMs)),
      lenFlags: ms.filter((m) => m.answerLengthFlag).length,
      rambling: ms.filter((m) => m.rambling).length,
      avgStart: avg(ms.map((m) => m.timeToStartMs)),
      startFlags: ms.filter((m) => m.timeToStartFlag).length,
    };
  }, [answers]);

  const groups = new Map<number, Turn[]>();
  for (const t of iv.turns) if (byIndex.has(t.index)) groups.set(t.questionNumber, [...(groups.get(t.questionNumber) ?? []), t]);

  return (
    <div className="space-y-8" data-testid="report">
      <p className="serif text-2xl leading-snug sm:text-[1.7rem]">{report.summary}</p>

      {/* Top 3 fixes lead the report */}
      <Card className="relative overflow-hidden border-accent/30 p-6 sm:p-7" data-testid="fixes">
        <div className="absolute -right-20 -top-20 size-56 rounded-full bg-accent/15 blur-3xl" aria-hidden />
        <h2 className="relative flex items-center gap-2 text-lg font-semibold">
          <Flag className="size-5 text-accent" /> Top 3 things to fix
        </h2>
        <ol className="relative mt-5 space-y-4">
          {report.fixes.map((f, i) => {
            const t = iv.turns[f.turnIndex];
            return (
              <li key={i} className="flex gap-4">
                <span className="serif grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-xl text-accent">{i + 1}</span>
                <div className="min-w-0">
                  <p className="font-semibold">{f.title}</p>
                  <p className="mt-0.5 text-[15px] text-muted">{f.detail}</p>
                  {t && (
                    <a href={`#answer-${f.turnIndex}`} className="no-print mt-1 inline-block text-sm font-medium text-accent hover:underline">
                      See {answerLabel(t)} →
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </Card>

      {/* Measures overview */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<MessageSquareQuote className="size-4" />} label="Filler words" value={`${totals.fillers}`} sub={totals.perMin !== null ? `${totals.perMin} per minute` : '—'} flagged={totals.fillerFlags} />
        <Stat icon={<Timer className="size-4" />} label="Answer length" value={duration(totals.avgLen)} sub="average · aim for 30s – 2 min" flagged={totals.lenFlags} />
        <Stat icon={<Repeat className="size-4" />} label="Rambling" value={`${totals.rambling} of ${answers.length}`} sub="answers" flagged={totals.rambling} />
        <Stat icon={<Clock className="size-4" />} label="Time to start" value={duration(totals.avgStart)} sub="average · flagged over 10s" flagged={totals.startFlags} />
      </div>

      {/* Question by question */}
      <div>
        <h2 className="text-lg font-semibold">Question by question</h2>
        <div className="mt-4 space-y-6">
          {[...groups.entries()].map(([q, turns]) => (
            <div key={q} className="space-y-3">
              <h3 className="text-sm font-medium uppercase tracking-wider text-faint">Question {q}</h3>
              {turns.map((t) => (
                <AnswerCard key={t.index} iv={iv} turn={t} fb={byIndex.get(t.index)!} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs text-faint">
        Generated {dateTime(report.generatedAt)}. Feedback is AI-generated and meant for practice. Use your judgment.
      </p>
    </div>
  );
}

function Stat({ icon, label, value, sub, flagged }: { icon: ReactNode; label: string; value: string; sub: string; flagged: number }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2 text-faint">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
          <span className="shrink-0">{icon}</span> <span className="truncate">{label}</span>
        </span>
        {flagged > 0 ? <Pill tone="warn">{flagged} flagged</Pill> : <Check className="size-4 text-good" aria-label="No flags" />}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
    </Card>
  );
}

function AnswerCard({ iv, turn, fb }: { iv: Interview; turn: Turn; fb: AnswerFeedback }) {
  const [open, setOpen] = useState(false);
  const m = fb.measures;
  const text = turn.answer?.transcript || turn.answer?.browserTranscript || '';
  const fillerBreakdown = Object.entries(m.fillerCounts).filter(([, n]) => n > 0);
  return (
    <Card className="scroll-mt-24 p-5 sm:p-6" id={`answer-${turn.index}`} data-testid="answer-card">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={turn.kind === 'question' ? 'accent' : 'neutral'}>{answerLabel(turn)}</Pill>
        {turn.answer?.endedBy === 'time_limit' && <Pill tone="warn">Hit the 3-minute limit</Pill>}
      </div>
      <p className="mt-3 font-medium leading-snug">{turn.text}</p>
      <p className="mt-3 text-[15px] text-fg/90">{fb.note}</p>
      <blockquote className="mt-3 border-l-2 border-accent pl-3 text-[15px] italic text-muted">“{fb.quote}”</blockquote>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Measure
          label="Filler words"
          hint="um, uh, like, you know…"
          value={`${m.fillerTotal}${m.fillersPerMinute !== null ? ` (${m.fillersPerMinute}/min)` : ''}`}
          flag={m.fillerFlag ? `More than ${THRESHOLDS.fillersPerMinute} per minute` : null}
        />
        <Measure
          label="Answer length"
          hint="first word to Done"
          value={duration(m.answerLengthMs)}
          flag={m.answerLengthFlag === 'short' ? 'Under 30 seconds' : m.answerLengthFlag === 'long' ? 'Over 2 minutes' : null}
        />
        <Measure label="Rambling" hint="repeats or no result" value={m.rambling ? 'Yes' : 'No'} flag={m.rambling ? m.ramblingReason || 'Repeats a point or never reaches a result' : null} />
        <Measure label="Time to start" hint="silence before first word" value={duration(m.timeToStartMs)} flag={m.timeToStartFlag ? 'Over 10 seconds' : null} />
      </div>
      {m.rambling && m.ramblingQuote && (
        <p className="mt-3 text-sm text-warn">
          Where it rambled: <span className="italic">“{m.ramblingQuote}”</span>
        </p>
      )}
      {fillerBreakdown.length > 0 && (
        <p className="mt-3 text-sm text-muted">
          Fillers:{' '}
          {fillerBreakdown.map(([k, n], i) => (
            <span key={k}>
              {i > 0 && ', '}“{k}” ×{n}
            </span>
          ))}
        </p>
      )}

      <div className="no-print mt-4 flex flex-col gap-3 border-t border-line pt-4">
        {turn.answer?.hasAudio && <AudioPlayer src={api.audioUrl(iv.id, turn.index)} />}
        <button onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-muted hover:text-fg" aria-expanded={open}>
          <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} /> {open ? 'Hide' : 'Show'} your answer
        </button>
        {open && <HighlightedText text={text} />}
      </div>
    </Card>
  );
}

function Measure({ label, hint, value, flag }: { label: string; hint: string; value: string; flag: string | null }) {
  return (
    <div className={`rounded-xl border p-3 ${flag ? 'border-warn/40 bg-warn-soft' : 'border-line'}`}>
      <p className="text-[11px] font-medium uppercase tracking-wide text-faint">{label}</p>
      <p className="text-[11px] leading-tight text-faint">{hint}</p>
      <p className={`mt-1 font-semibold tabular-nums ${flag ? 'text-warn' : ''}`}>{value}</p>
      {flag && (
        <p className="mt-0.5 flex items-start gap-1 text-xs text-warn">
          <Flag className="mt-0.5 size-3 shrink-0" /> {flag}
        </p>
      )}
    </div>
  );
}

function AudioPlayer({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <p className="text-sm text-faint">The recording for this answer isn’t available.</p>;
  return <audio controls preload="none" src={src} className="h-10 w-full max-w-md" onError={() => setFailed(true)} />;
}

const FILLER_RE = /\b(u+m+|u+h+|uhm|erm|hmm+|you know|I mean|basically)\b/gi;

function HighlightedText({ text }: { text: string }) {
  if (!text) return <p className="text-sm text-faint">No transcript.</p>;
  const parts = text.split(FILLER_RE);
  return (
    <p className="rounded-xl bg-surface-2 p-4 text-[15px] leading-relaxed">
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded bg-warn-soft px-0.5 text-warn">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </p>
  );
}

// ------------------------------------------------------------------ transcript tab
function FullTranscript({ iv }: { iv: Interview }) {
  if (iv.turns.length === 0) return <Card className="p-8 text-center text-muted">No questions were asked in this interview.</Card>;
  return (
    <Card className="divide-y divide-line" data-testid="full-transcript">
      {iv.turns.map((t) => (
        <div key={t.index} className="space-y-3 p-5 sm:p-6">
          <div className="flex gap-3">
            <span className="mt-0.5 w-24 shrink-0 text-xs font-medium uppercase tracking-wide text-accent">Interviewer</span>
            <p className="min-w-0 font-medium">{t.text}</p>
          </div>
          {t.answer ? (
            <div className="flex gap-3">
              <span className="mt-4 w-24 shrink-0 text-xs font-medium uppercase tracking-wide text-accent-2">You</span>
              <div className="min-w-0 flex-1 space-y-2">
                <HighlightedText text={t.answer.transcript || t.answer.browserTranscript} />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-faint">
                  <span>Time to start {duration(t.answer.timeToStartMs)}</span>
                  <span>Answer length {duration(t.answer.answerLengthMs)}</span>
                  {t.answer.transcriptSource === 'browser' && <span>Transcript from the browser’s live captions</span>}
                </div>
                {t.answer.hasAudio && <AudioPlayer src={api.audioUrl(iv.id, t.index)} />}
              </div>
            </div>
          ) : (
            t.kind !== 'closing' && <p className="pl-27 text-sm text-faint">No answer given.</p>
          )}
        </div>
      ))}
    </Card>
  );
}

// ------------------------------------------------------------------ rating (F5)
function RatingCard({ iv, editable, onSaved }: { iv: Interview; editable: boolean; onSaved: () => Promise<unknown> }) {
  const toast = useToast();
  const [score, setScore] = useState(iv.rating?.score ?? 0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState(iv.rating?.comment ?? '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(!!iv.rating);
  const labels = ['', 'Not useful', 'A little useful', 'Somewhat useful', 'Useful', 'Very useful'];

  return (
    <Card className="p-6 sm:p-7" data-testid="rating">
      <h2 className="text-lg font-semibold">How useful was this report?</h2>
      <p className="mt-1 text-sm text-muted">{editable ? 'Your rating helps the team improve the feedback.' : 'The user’s rating.'}</p>
      <div className="mt-4 flex items-center gap-1" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="Rating from 1 to 5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={score === n}
            aria-label={`${n} – ${labels[n]}`}
            disabled={!editable}
            onMouseEnter={() => editable && setHover(n)}
            onClick={() => {
              setScore(n);
              setSaved(false);
            }}
            className="rounded-lg p-1 transition hover:scale-110 disabled:hover:scale-100"
          >
            <Star className={`size-8 ${(hover || score) >= n ? 'fill-warn text-warn' : 'text-line-strong'}`} />
          </button>
        ))}
        <span className="ml-3 text-sm text-muted">{labels[hover || score]}</span>
      </div>
      {editable ? (
        <>
          <textarea
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              setSaved(false);
            }}
            maxLength={2000}
            rows={3}
            placeholder="Optional: what was helpful, what was missing?"
            className="mt-4 w-full rounded-xl border border-line-strong bg-surface-2 p-3 text-[15px] outline-none focus:border-accent focus:ring-4 focus:ring-accent-soft"
            aria-label="Comment"
          />
          <div className="mt-3 flex items-center gap-3">
            <Button
              disabled={!score || saved}
              loading={busy}
              data-testid="save-rating"
              onClick={async () => {
                setBusy(true);
                try {
                  await api.rate(iv.id, score, comment);
                  setSaved(true);
                  toast({ kind: 'success', title: 'Thanks! Your rating was saved.' });
                  await onSaved();
                } catch (e) {
                  toast({ kind: 'error', title: 'Could not save your rating', body: e instanceof Error ? e.message : undefined });
                } finally {
                  setBusy(false);
                }
              }}
            >
              {saved ? (
                <>
                  <Check className="size-4" /> Saved
                </>
              ) : iv.rating ? (
                'Update rating'
              ) : (
                'Save rating'
              )}
            </Button>
            {!score && <span className="text-sm text-faint">Pick 1 to 5 stars</span>}
          </div>
        </>
      ) : (
        iv.rating?.comment && <p className="mt-3 rounded-xl bg-surface-2 p-3 text-[15px]">“{iv.rating.comment}”</p>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ AI logs (team)
function AiLogs({ id }: { id: string }) {
  const [logs, setLogs] = useState<AiLog[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api
      .logs(id)
      .then((r) => setLogs(r.logs))
      .catch((e) => setErr(e instanceof Error ? e.message : 'Could not load logs.'));
  }, [id]);
  return (
    <Card className="p-6" data-testid="ai-logs">
      <h2 className="text-lg font-semibold">AI call log</h2>
      <p className="mt-1 text-sm text-muted">Every AI call for this interview: step, prompt version, model, input, output, timing, cost and errors.</p>
      {err && <p className="mt-3 text-sm text-bad">{err}</p>}
      {!logs && !err && <p className="mt-3 text-sm text-muted">Loading…</p>}
      {logs && logs.length === 0 && <p className="mt-3 text-sm text-muted">No AI calls recorded.</p>}
      {logs && logs.length > 0 && (
        <div className="mt-4 space-y-2">
          {logs.map((l) => (
            <details key={l.id + l.at} className="group rounded-xl border border-line">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm">
                <ChevronDown className="size-4 text-faint transition-transform group-open:rotate-180" />
                <span className="w-24 font-medium capitalize">{l.step}</span>
                <span className="text-muted">{l.model}</span>
                <span className="tabular-nums text-muted">{(l.responseMs / 1000).toFixed(1)}s</span>
                <span className="tabular-nums text-muted">{usd(l.costUsd)}</span>
                <span className="text-faint">{l.promptVersion}</span>
                {l.error ? <Pill tone="bad">Error</Pill> : <Pill tone="good">OK</Pill>}
                <span className="ml-auto text-xs text-faint">{dateTime(l.at)}</span>
              </summary>
              <div className="grid gap-3 border-t border-line p-3 lg:grid-cols-2">
                {l.error && <p className="text-sm text-bad lg:col-span-2">{l.error}</p>}
                <Json title="Input" value={l.input} />
                <Json title="Output" value={l.output} />
              </div>
            </details>
          ))}
        </div>
      )}
    </Card>
  );
}

function Json({ title, value }: { title: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-faint">{title}</p>
      <pre className="mt-1 max-h-72 overflow-auto rounded-lg bg-surface-2 p-3 text-xs leading-relaxed">{JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}

function DeleteRow({ id }: { id: string }) {
  return (
    <div className="no-print mt-12 border-t border-line pt-6 text-sm text-muted">
      <Link to={`/history?delete=${id}`} className="inline-flex items-center gap-1.5 hover:text-bad">
        <Trash2 className="size-4" /> Delete this interview from my History
      </Link>
    </div>
  );
}
