// Canned AI responses for local testing only (MOCK_AI=1 under `netlify dev`).
// Lets the whole product be exercised end to end without an API key.
import type { BlockAnalysis, Exchange } from './ai';
import { HttpError } from './http';

const QUESTIONS = [
  'Tell me about a time you disagreed with a teammate. How did you handle it?',
  'Describe a time you missed a deadline or made a mistake. What happened next?',
  'Tell me about a time you took the lead on something without being asked.',
  'Describe a situation where you had to learn something new very quickly.',
  'Tell me about a time you had to convince someone to see things your way.',
];

function failIfAsked(text: string) {
  if (/\[\[fail\]\]/i.test(text)) throw new HttpError(502, 'Mock AI failure (requested by test).', 'ai_error');
}

function specific(answer: string) {
  const num = answer.match(/\b\d[\d,.%]*\b/);
  if (num) return `you mentioned ${num[0]}`;
  const words = answer.split(/\s+/).slice(1);
  const name = words.find((w) => /^[A-Z][a-z]{2,}/.test(w) && !['I', 'The', 'We', 'So', 'And', 'But'].includes(w));
  if (name) return `you mentioned ${name.replace(/[^\w]/g, '')}`;
  const phrase = answer.split(/\s+/).slice(0, 6).join(' ');
  return `you said "${phrase}"`;
}

export function turn(opts: { history: Exchange[]; action: string; questionNumber: number; targetRole: string }) {
  const last = opts.history.at(-1)?.answer ?? '';
  failIfAsked(last);
  const q = QUESTIONS[(opts.questionNumber - 1) % QUESTIONS.length];
  if (opts.action === 'first') return `Hello, thanks for joining me today${opts.targetRole ? ` to talk about the ${opts.targetRole} role` : ''}. ${q}`;
  if (opts.action === 'followup') return `Thanks. Earlier ${specific(last)}. What exactly did you do there, and what was the result?`;
  return `Understood. Let's move on. ${q}`;
}

export function decide(opts: { history: Exchange[]; questionNumber: number; isLastQuestion: boolean }) {
  const last = opts.history.at(-1)?.answer ?? '';
  failIfAsked(last);
  const another = last.split(/\s+/).length < 25;
  if (another) return { another, text: `Can you be more specific about the outcome, since ${specific(last)}?` };
  return { another, text: opts.isLastQuestion ? '' : `Thanks. ${QUESTIONS[(opts.questionNumber - 1) % QUESTIONS.length]}` };
}

export function transcribe(browserTranscript: string) {
  failIfAsked(browserTranscript);
  return browserTranscript;
}

export function block(items: { answerId: number; answer: string }[]): BlockAnalysis[] {
  return items.map((i) => {
    failIfAsked(i.answer);
    const words = i.answer.split(/\s+/).filter(Boolean);
    const quote = words.slice(0, Math.min(10, words.length)).join(' ');
    const long = words.length > 120;
    return {
      answer_id: i.answerId,
      note: long
        ? 'You covered the situation in detail but took a long time to reach what you personally did and how it ended.'
        : 'A clear start, but the answer stayed general. Name what you did yourself and the concrete result.',
      quote,
      rambling: long,
      rambling_quote: long ? words.slice(40, 52).join(' ') : '',
      rambling_reason: long ? 'The same point about the team setup is repeated before any result.' : '',
      like_filler: (i.answer.match(/,\s*like,?/gi) || []).length,
      sort_of_filler: (i.answer.match(/\bsort of\b/gi) || []).length,
      kind_of_filler: (i.answer.match(/\bkind of\b(?! \w+ (project|thing|work))/gi) || []).length,
    };
  });
}

export function fixes(ids: number[]) {
  const pick = (n: number) => ids[Math.min(n, ids.length - 1)];
  return {
    summary: 'You come across as thoughtful and honest, but answers stay general and often stop before the result.',
    fixes: [
      { title: 'State the result', detail: 'End this answer with what changed because of you, ideally with a number.', turnIndex: pick(0) },
      { title: 'Say “I”, not “we”', detail: 'Make clear which decisions and actions were yours.', turnIndex: pick(1) },
      { title: 'Swap filler words for a short pause', detail: 'When you feel an “um” coming, pause silently instead.', turnIndex: pick(2) },
    ],
  };
}
