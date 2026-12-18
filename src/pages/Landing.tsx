import { motion } from 'motion/react';
import { ArrowRight, Clock, FileText, Hand, MessageSquareQuote, Mic, Repeat, Sparkles, Timer, Waves as WavesIcon } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { GoogleSignIn } from '../components/SignIn';
import { ButtonLink, Card, Pill } from '../components/ui';
import { InterviewerPortrait, Waves } from '../components/visuals';
import { useSession } from '../lib/session';

export function Landing() {
  const { me, loading } = useSession();
  const ready = me?.user.noticeAcceptedAt;

  // Links like /#privacy arrive before the page has rendered; scroll once it has.
  useEffect(() => {
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 50);
  }, []);

  return (
    <>
      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pt-20 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pb-24">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <Pill tone="accent">
            <Sparkles className="size-3.5" /> Behavioral interview practice, by voice
          </Pill>
          <h1 className="mt-5 text-[2.6rem] font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            Rehearse the interview.
            <br />
            <span className="serif text-gradient text-[1.12em] italic">Hear how you came across.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted">
            A businesslike AI interviewer asks you behavioral questions out loud and follows up on what you actually said. It never cuts you off
            when you pause to think. Afterward you get a report with the three things to fix first.
          </p>
          <div className="mt-8 min-h-12">
            {loading ? null : me ? (
              <div className="flex flex-wrap items-center gap-3">
                <ButtonLink to={ready ? '/setup' : '/setup'} size="lg">
                  <Mic className="size-5" /> {ready ? 'Start a practice interview' : 'Continue'}
                </ButtonLink>
                {ready && (
                  <ButtonLink to="/history" size="lg" variant="secondary">
                    View history
                  </ButtonLink>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <GoogleSignIn />
                <p className="text-sm text-faint">Free for practice · up to 3 interviews a day · about 10 minutes each</p>
                <p className="text-xs text-faint">A class project. Your recordings are saved, and the project team and course instructor can review them.</p>
              </div>
            )}
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 }}>
          <HeroMock />
        </motion.div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6" aria-labelledby="how">
        <h2 id="how" className="text-sm font-medium uppercase tracking-widest text-faint">
          How it works
        </h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <Step n={1} icon={<Mic className="size-5" />} title="Set up in a minute">
            Type the role you’re aiming for (optional), pick Short (3 questions) or Standard (5), and check your microphone.
          </Step>
          <Step n={2} icon={<WavesIcon className="size-5" />} title="Answer out loud">
            The interviewer speaks each question. Take your time. Pauses never end your turn. Click <b>Done answering</b> when you’re finished.
          </Step>
          <Step n={3} icon={<FileText className="size-5" />} title="Get your report">
            About a minute after you finish: the top 3 fixes, a note on every answer with a quote, and four delivery measures.
          </Step>
        </div>
      </section>

      {/* What the report measures */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6" aria-labelledby="measures">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:items-center">
          <div>
            <h2 id="measures" className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Feedback on <span className="serif italic text-gradient">what</span> you said and <span className="serif italic text-gradient">how</span>
            </h2>
            <p className="mt-4 text-muted">
              Every answer gets a short coach’s note that quotes you, plus four measures. Anything outside a healthy range is flagged so you know
              where to focus.
            </p>
            <ul className="mt-8 grid gap-3 sm:grid-cols-2">
              <Measure icon={<MessageSquareQuote className="size-4" />} title="Filler words" body="um, uh, like, you know… flagged above 5 per minute" />
              <Measure icon={<Timer className="size-4" />} title="Answer length" body="Flagged under 30 seconds or over 2 minutes" />
              <Measure icon={<Repeat className="size-4" />} title="Rambling" body="Repeating a point or never reaching a result, with a quote" />
              <Measure icon={<Clock className="size-4" />} title="Time to start" body="From the end of the question to your first word; flagged over 10s" />
            </ul>
          </div>
          <SampleReport />
        </div>
      </section>

      {/* Privacy, readable before signing in */}
      <section className="mx-auto max-w-6xl scroll-mt-20 px-4 py-12 sm:px-6" id="privacy" aria-labelledby="privacy-title">
        <h2 id="privacy-title" className="text-sm font-medium uppercase tracking-widest text-faint">
          Privacy
        </h2>
        <ul className="mt-5 grid gap-3 text-[15px] text-muted sm:grid-cols-2">
          <li>• Your voice and transcripts are recorded and saved so you can review them in History.</li>
          <li>• The project team and the course instructor can read and hear them to improve the product. Other users can’t, by any link.</li>
          <li>• Recordings go only to the AI services that process them (OpenAI, and your browser’s speech service for live captions).</li>
          <li>• Deleting an interview removes it from your History; the team keeps its copy.</li>
        </ul>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6">
        <Card className="relative overflow-hidden p-8 sm:p-12">
          <div className="absolute -right-24 -top-24 size-72 rounded-full bg-accent/20 blur-3xl" aria-hidden />
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ready when you are.</h2>
              <p className="mt-2 text-muted">
                Works best in Chrome, Edge or Safari with headphones or a quiet room.{' '}
                {me && (
                  <a className="underline decoration-line-strong underline-offset-4 hover:text-fg" href="/help">
                    Read the full guide →
                  </a>
                )}
              </p>
            </div>
            {me ? (
              <ButtonLink to="/setup" size="lg">
                Start practicing <ArrowRight className="size-5" />
              </ButtonLink>
            ) : (
              <GoogleSignIn />
            )}
          </div>
        </Card>
      </section>
    </>
  );
}

function Step({ n, icon, title, children }: { n: number; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card className="p-6">
      <div className="flex items-center justify-between">
        <div className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">{icon}</div>
        <span className="serif text-4xl text-faint/60">0{n}</span>
      </div>
      <h3 className="mt-5 text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-[15px] text-muted">{children}</p>
    </Card>
  );
}

function Measure({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <li className="flex gap-3 rounded-xl border border-line p-4">
      <div className="mt-0.5 text-accent">{icon}</div>
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted">{body}</p>
      </div>
    </li>
  );
}

function HeroMock() {
  return (
    <Card className="relative p-5 sm:p-6" aria-label="Preview of the interview screen">
      <div className="flex items-center justify-between text-xs text-faint">
        <span>Behavioral · Businesslike</span>
        <span>Question 2 of 5</span>
      </div>
      <div className="mt-4 grid grid-cols-[96px_1fr] gap-4 sm:grid-cols-[120px_1fr]">
        <div>
          <InterviewerPortrait speaking className="aspect-square" />
          <div className="mt-3 space-y-1.5 text-[11px] text-faint">
            <div className="flex items-center justify-between gap-2">
              Interviewer <Waves active synthetic bars={9} className="h-4" />
            </div>
            <div className="flex items-center justify-between gap-2">
              You <Waves active={false} bars={9} tone="teal" className="h-4" />
            </div>
          </div>
        </div>
        <div className="space-y-3">
          <div className="rounded-xl border border-line bg-surface-2 p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-faint">Question</p>
            <p className="mt-1 text-[15px] leading-snug">
              You said the launch slipped by two weeks. What did <i>you</i> change after that?
            </p>
          </div>
          <div className="rounded-xl border border-line p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-faint">Your live transcript</p>
            <p className="mt-1 text-sm text-muted">
              So I set up a daily fifteen-minute check-in with the design team and we…<span className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 animate-pulse bg-accent" />
            </p>
          </div>
          <div className="flex gap-2">
            <span className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-sm font-medium text-accent-fg">
              <Hand className="size-4" /> Done answering
            </span>
            <span className="inline-flex h-10 items-center rounded-xl border border-line-strong px-3 text-sm text-muted">End</span>
          </div>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-faint">Pausing never ends your turn. Only the button does.</p>
    </Card>
  );
}

function SampleReport() {
  return (
    <Card className="p-5 sm:p-6" aria-label="Sample report">
      <div className="flex items-center justify-between">
        <p className="font-semibold">Your feedback report</p>
        <Pill>Sample</Pill>
      </div>
      <p className="mt-1 text-sm text-muted">Clear stories, but answers ran long and often skipped the result.</p>
      <div className="mt-4 rounded-xl border border-accent/30 bg-accent-soft p-4">
        <p className="text-sm font-semibold text-accent">Top 3 things to fix</p>
        <ol className="mt-2 space-y-1.5 text-sm">
          <li>1. State the result: what changed because of you? <span className="text-faint">(Q1)</span></li>
          <li>2. Keep each answer to about 2 minutes. <span className="text-faint">(Q2)</span></li>
          <li>3. Swap “um” for a short silent pause. <span className="text-faint">(Q3 follow-up)</span></li>
        </ol>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[
          ['Filler words', '6.2/min', true],
          ['Answer length', '2m 40s', true],
          ['Rambling', 'Yes', true],
          ['Time to start', '3s', false],
        ].map(([k, v, flag]) => (
          <div key={k as string} className="rounded-lg border border-line p-2.5">
            <p className="text-[11px] text-faint">{k}</p>
            <p className={`mt-0.5 font-semibold ${flag ? 'text-warn' : 'text-good'}`}>{v}</p>
          </div>
        ))}
      </div>
      <blockquote className="mt-4 border-l-2 border-accent pl-3 text-sm text-muted">
        “we kind of just split it up and it worked out” — you named the conflict but not what <i>you</i> did to resolve it.
      </blockquote>
    </Card>
  );
}
