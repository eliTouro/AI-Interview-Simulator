import { ChevronDown, FileText, Laptop, Lock, Mic, Waves } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { ButtonLink, Card } from '../components/ui';
import { useSession } from '../lib/session';

export default function Help() {
  const { me } = useSession();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash]);

  return (
    <section className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-sm font-medium text-accent">Guide</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">How Interview Practice works</h1>
      <p className="mt-3 text-lg text-muted">
        Run a realistic mock <b className="text-fg">behavioral</b> interview out loud, then get specific feedback on what you said and how you said it.
        It’s for practice and doesn’t replace a real interviewer.
      </p>

      <div className="mt-10 space-y-4">
        <Section icon={<Lock className="size-5" />} title="1. Sign in">
          Sign in with any Google account. The first time, you’ll read a short notice about how recordings are saved, and accept it. Each account can
          start up to <b>3 interviews per day</b> (the counter resets at midnight Eastern time; Setup shows the exact reset time). Interviews that fail because of a technical problem don’t count.
        </Section>
        <Section icon={<Mic className="size-5" />} title="2. Set up">
          Optionally type the role you’re preparing for (for example “Software engineering intern”) so questions fit it. Pick <b>Short</b> (3 questions)
          or <b>Standard</b> (5 questions). Then run the microphone check: say a sentence, and Start unlocks once we can hear you.
        </Section>
        <Section icon={<Waves className="size-5" />} title="3. Interview">
          <ul className="list-disc space-y-1 pl-5">
            <li>The interviewer speaks each question aloud and shows it as text.</li>
            <li>Answer out loud. Take your time: <b>pausing never ends your turn</b>.</li>
            <li>
              Click <b>Done answering</b> when you’re finished. The interviewer usually replies within a few seconds.
            </li>
            <li>After each main question you’ll get 1 or 2 follow-ups about something specific you said.</li>
            <li>Each answer can run up to 3 minutes. You’ll get a warning at 2:30.</li>
            <li>You can hide the live transcript, replay a question, or click <b>End interview</b> at any time. You’ll still get a report on the answers you gave.</li>
            <li>There are no scores during the interview. All feedback comes afterward.</li>
          </ul>
        </Section>
        <Section icon={<FileText className="size-5" />} title="4. Your report">
          <p>Ready within about a minute. It starts with the <b>top 3 things to fix</b>, each linked to the answer it’s about. Then every answer gets a short note that quotes you, plus four measures:</p>
          <div className="mt-3 overflow-hidden rounded-xl border border-line">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs uppercase tracking-wide text-faint">
                <tr>
                  <th className="px-3 py-2 font-medium">Measure</th>
                  <th className="px-3 py-2 font-medium">What it is</th>
                  <th className="px-3 py-2 font-medium">Flagged when</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                <Row a="Filler words" b="“um”, “uh”, “like” (as filler), “you know”, “I mean”, “sort of”, “kind of”, “basically”" c="More than 5 per minute" />
                <Row a="Answer length" b="From your first word to Done answering" c="Under 30 seconds or over 2 minutes" />
                <Row a="Rambling" b="Repeating a point, or never reaching a result" c="The analyzer judges so, and quotes where" />
                <Row a="Time to start" b="From the end of the question to your first word" c="Over 10 seconds" />
              </tbody>
            </table>
          </div>
          <p className="mt-3">You can rate how useful the report was (1–5) and leave a comment. Everything stays in <b>History</b>, including the audio of each answer.</p>
        </Section>
        <Section icon={<Laptop className="size-5" />} title="Supported browsers">
          Current <b>Chrome</b>, <b>Edge</b> or <b>Safari</b> on a laptop or desktop. Phones work in Chrome (Android) and Safari (iPhone), but speech recognition is less reliable.
          Firefox and Brave don’t support the speech recognition this app needs. Use headphones or a quiet room for the best results.
        </Section>
      </div>

      <h2 id="privacy" className="mt-14 scroll-mt-24 text-2xl font-semibold tracking-tight">
        Privacy
      </h2>
      <Card className="mt-4 space-y-3 p-6 text-[15px] text-muted">
        <p>• Your voice (the audio of each answer) and transcripts are recorded and saved with your interview.</p>
        <p>• The project team and the instructor can read and hear them to improve the product. Nobody else can: other users can’t open your interviews by any link.</p>
        <p>• Recordings and transcripts go only to the AI services that process them (OpenAI for questions, transcription and feedback; your browser’s speech service for live captions). They aren’t shared or used for anything else.</p>
        <p>• Deleting an interview removes it from your History. The team keeps its copy.</p>
        <p>• Audio files are never publicly reachable, and all traffic uses HTTPS.</p>
      </Card>

      <h2 id="faq" className="mt-14 scroll-mt-24 text-2xl font-semibold tracking-tight">
        FAQ
      </h2>
      <div className="mt-4 space-y-2">
        <Faq q="The interviewer didn’t hear me / the transcript is empty.">
          Check that the right microphone is selected and not muted. If nothing was captured, we’ll ask you to answer again. We never move on with an empty answer.
        </Faq>
        <Faq q="I don’t hear the interviewer.">
          Check your volume and output device. The question is always shown on screen too, and you can press <b>Replay</b>.
        </Faq>
        <Faq q="Can I type my answers?">No. This is voice practice, so answers are spoken only.</Faq>
        <Faq q="What happens if I close the tab or lose my connection?">
          Answers you’ve already given stay saved. The interview shows in History as <b>ended early</b> (right away if you close the tab, or after 10 minutes without a connection), and you can still get a report on those answers.
        </Faq>
        <Faq q="What if the AI service has a problem?">
          We tell you in plain words and retry once. If it fails again, the interview is saved as <b>failed</b> with what was captured, and it doesn’t count toward your daily limit.
          If the report can’t be produced, the Report page shows a <b>Retry</b> button.
        </Faq>
        <Faq q="Why is the daily limit 3?">The AI costs real money. The limit keeps the service available for everyone in the class.</Faq>
      </div>

      <div className="mt-12">
        <ButtonLink to={me ? '/setup' : '/'} size="lg">
          {me ? 'Start a practice interview' : 'Get started'}
        </ButtonLink>
      </div>
    </section>
  );
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card className="flex gap-4 p-5 sm:p-6">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">{icon}</div>
      <div className="min-w-0 text-[15px] text-muted">
        <h2 className="mb-1.5 text-lg font-semibold text-fg">{title}</h2>
        {children}
      </div>
    </Card>
  );
}

const Row = ({ a, b, c }: { a: string; b: string; c: string }) => (
  <tr>
    <td className="px-3 py-2.5 font-medium text-fg">{a}</td>
    <td className="px-3 py-2.5">{b}</td>
    <td className="px-3 py-2.5">{c}</td>
  </tr>
);

function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="group card px-5 py-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
        {q}
        <ChevronDown className="size-4 shrink-0 text-faint transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-2 text-[15px] text-muted">{children}</div>
    </details>
  );
}
