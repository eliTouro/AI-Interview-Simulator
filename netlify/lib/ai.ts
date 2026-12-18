import OpenAI, { toFile } from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import { PROMPT_VERSION, type AiLog } from '../../shared/types';
import { config } from './config';
import { HttpError } from './http';
import * as mock from './mock';
import {
  ANALYZER_SYSTEM,
  BLOCK_INSTRUCTION,
  FIXES_INSTRUCTION,
  FOLLOWUP_DECISION,
  INTERVIEWER_SYSTEM,
  nextTurnInstruction,
} from './prompts';
import { saveLog } from './store';

let client: OpenAI | null = null;
function openai() {
  const key = config.openaiKey();
  if (!key) throw new HttpError(503, 'The AI service is not configured on the server yet.', 'ai_unavailable');
  // Retries are handled explicitly (the spec says "retry once"), so the SDK's own are off.
  client ??= new OpenAI({ apiKey: key, maxRetries: 0 });
  return client;
}

type Step = AiLog['step'];

// I4: the interviewer must answer fast; a slow reply fails over to the retry.
const INTERVIEWER_TIMEOUT_MS = 6_000;
// Report and transcription calls get most of the function's time limit, minus room to log.
const longTimeout = () => config.functionLimitMs() - 1_500;

async function logged<T>(
  interviewId: string,
  step: Step,
  model: string,
  input: unknown,
  run: () => Promise<{ output: T; costUsd: number }>,
): Promise<T> {
  const started = Date.now();
  const base = { id: crypto.randomUUID().slice(0, 8), interviewId, step, promptVersion: PROMPT_VERSION, model, input };
  try {
    const { output, costUsd } = await run();
    await saveLog({ ...base, output, responseMs: Date.now() - started, costUsd, at: new Date().toISOString() }).catch(() => {});
    return output;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await saveLog({ ...base, output: null, responseMs: Date.now() - started, costUsd: 0, error: msg, at: new Date().toISOString() }).catch(() => {});
    throw toFriendly(e);
  }
}

function toFriendly(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  if (e instanceof OpenAI.APIConnectionTimeoutError) return new HttpError(504, 'The AI service took too long to respond.', 'ai_timeout');
  if (e instanceof OpenAI.RateLimitError) return new HttpError(503, 'The AI service is busy right now.', 'ai_busy');
  if (e instanceof OpenAI.AuthenticationError) return new HttpError(503, 'The AI service rejected the server’s key. Tell the site owner.', 'ai_unavailable');
  if (e instanceof OpenAI.APIError) return new HttpError(502, 'The AI service returned an error.', 'ai_error');
  if (e instanceof OpenAI.APIConnectionError) return new HttpError(502, 'Could not reach the AI service.', 'ai_error');
  return new HttpError(502, 'The AI service returned something unexpected.', 'ai_error');
}

function chatCost(model: string, usage?: { prompt_tokens?: number; completion_tokens?: number } | null) {
  if (!usage) return 0;
  const p = config.priceFor(model);
  return ((usage.prompt_tokens ?? 0) * p.input + (usage.completion_tokens ?? 0) * p.output) / 1_000_000;
}

// ---------------------------------------------------------------- interviewer
export interface Exchange {
  kind: 'question' | 'followup' | 'closing';
  question: string;
  answer?: string;
}

const TurnSchema = z.object({ text: z.string() });
const DecisionSchema = z.object({ ask_another_followup: z.boolean(), text: z.string() });

function interviewerMessages(history: Exchange[], instruction: string): OpenAI.Chat.ChatCompletionMessageParam[] {
  const msgs: OpenAI.Chat.ChatCompletionMessageParam[] = [{ role: 'system', content: INTERVIEWER_SYSTEM }];
  for (const h of history) {
    msgs.push({ role: 'assistant', content: h.question });
    if (h.answer !== undefined) msgs.push({ role: 'user', content: h.answer || '(no answer)' });
  }
  msgs.push({ role: 'system', content: instruction });
  return msgs;
}

export async function interviewerTurn(opts: {
  interviewId: string;
  history: Exchange[];
  action: 'first' | 'followup' | 'next';
  questionNumber: number;
  plannedQuestions: number;
  targetRole: string;
}): Promise<string> {
  const model = config.interviewerModel();
  const instruction = nextTurnInstruction(opts);
  const step: Step = opts.action === 'followup' ? 'follow-up' : 'question';
  if (config.mockAi()) return logged(opts.interviewId, step, `mock:${model}`, { instruction }, async () => ({ output: mock.turn(opts), costUsd: 0 }));
  const messages = interviewerMessages(opts.history, instruction + ' Return JSON {"text": "..."} with exactly what you will say.');
  return logged(opts.interviewId, step, model, messages, async () => {
    const res = await openai().chat.completions.parse(
      { model, messages, reasoning_effort: 'low', response_format: zodResponseFormat(TurnSchema, 'interviewer_turn') },
      { timeout: INTERVIEWER_TIMEOUT_MS },
    );
    const text = res.choices[0]?.message.parsed?.text?.trim();
    if (!text) throw new HttpError(502, 'The AI service returned an empty question.', 'ai_error');
    return { output: text, costUsd: chatCost(model, res.usage) };
  });
}

/** After a first follow-up has been answered: ask a second follow-up, or move on. */
export async function decideAfterFollowup(opts: {
  interviewId: string;
  history: Exchange[];
  questionNumber: number; // the NEXT main question number if moving on
  plannedQuestions: number;
  targetRole: string;
  isLastQuestion: boolean;
}): Promise<{ another: boolean; text: string }> {
  const model = config.interviewerModel();
  const moveOn = opts.isLastQuestion
    ? 'If false, set text to an empty string.'
    : `If false, text is a brief neutral transition and main question ${opts.questionNumber} of ${opts.plannedQuestions}, on a competency not yet covered${opts.targetRole ? `, fitted to the target role "${opts.targetRole}"` : ''}.`;
  const instruction = `${FOLLOWUP_DECISION} If true, text is ONE more follow-up that refers to something specific from their answers. ${moveOn} Return JSON {"ask_another_followup": boolean, "text": "..."}.`;
  if (config.mockAi()) return logged(opts.interviewId, 'follow-up', `mock:${model}`, { instruction }, async () => ({ output: mock.decide(opts), costUsd: 0 }));
  const messages = interviewerMessages(opts.history, instruction);
  return logged(opts.interviewId, 'follow-up', model, messages, async () => {
    const res = await openai().chat.completions.parse(
      { model, messages, reasoning_effort: 'low', response_format: zodResponseFormat(DecisionSchema, 'interviewer_decision') },
      { timeout: INTERVIEWER_TIMEOUT_MS },
    );
    const p = res.choices[0]?.message.parsed;
    if (!p) throw new HttpError(502, 'The AI service returned an empty reply.', 'ai_error');
    return { output: { another: p.ask_another_followup, text: p.text.trim() }, costUsd: chatCost(model, res.usage) };
  });
}

// ---------------------------------------------------------------- transcription
const FILLER_PROMPT =
  'Umm, so, uh, let me think. I was, like, you know, sort of leading the project. Um, basically, I mean, we kind of had to, uh, ship it.';

export async function transcribe(opts: { interviewId: string; turnIndex: number; audio: ArrayBuffer; mime: string; durationMs: number; browserTranscript: string }) {
  const model = config.transcribeModel();
  const input = { turnIndex: opts.turnIndex, mime: opts.mime, bytes: opts.audio.byteLength, durationMs: opts.durationMs };
  const cost = (Math.max(opts.durationMs, 1000) / 60_000) * config.transcribePerMinute();
  if (config.mockAi()) return logged(opts.interviewId, 'transcription', `mock:${model}`, input, async () => ({ output: mock.transcribe(opts.browserTranscript), costUsd: 0 }));
  const ext = opts.mime.includes('mp4') ? 'mp4' : opts.mime.includes('ogg') ? 'ogg' : opts.mime.includes('wav') ? 'wav' : 'webm';
  return logged(opts.interviewId, 'transcription', model, input, async () => {
    const file = await toFile(new Uint8Array(opts.audio), `answer.${ext}`, { type: opts.mime.split(';')[0] });
    const params: OpenAI.Audio.TranscriptionCreateParamsNonStreaming = {
      file,
      model,
      prompt: FILLER_PROMPT,
      response_format: 'json',
      ...(model === 'gpt-transcribe' ? { languages: ['en'], keywords: ['um', 'uh', 'like', 'you know'] } : { language: 'en' }),
    };
    const res = await openai().audio.transcriptions.create(params, { timeout: longTimeout() });
    return { output: (res.text || '').trim(), costUsd: cost };
  });
}

// ---------------------------------------------------------------- analyzer
const BlockSchema = z.object({
  answers: z.array(
    z.object({
      answer_id: z.number(),
      note: z.string(),
      quote: z.string(),
      rambling: z.boolean(),
      rambling_quote: z.string(),
      rambling_reason: z.string(),
      like_filler: z.number(),
      sort_of_filler: z.number(),
      kind_of_filler: z.number(),
    }),
  ),
});
export type BlockAnalysis = z.infer<typeof BlockSchema>['answers'][number];

export async function analyzeBlock(opts: {
  interviewId: string;
  targetRole: string;
  items: { answerId: number; kind: string; question: string; answer: string }[];
}): Promise<BlockAnalysis[]> {
  const model = config.analyzerModel();
  const body = [
    opts.targetRole ? `Target role: ${opts.targetRole}` : 'Target role: not specified',
    ...opts.items.map((i) => `--- answer_id ${i.answerId} (${i.kind})\nInterviewer: ${i.question}\nCandidate: ${i.answer}`),
  ].join('\n\n');
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: ANALYZER_SYSTEM },
    { role: 'user', content: `${BLOCK_INSTRUCTION}\n\n${body}` },
  ];
  if (config.mockAi()) return logged(opts.interviewId, 'report', `mock:${model}`, messages, async () => ({ output: mock.block(opts.items), costUsd: 0 }));
  return logged(opts.interviewId, 'report', model, messages, async () => {
    const res = await openai().chat.completions.parse(
      { model, messages, reasoning_effort: 'low', response_format: zodResponseFormat(BlockSchema, 'answer_notes') },
      { timeout: longTimeout() },
    );
    const p = res.choices[0]?.message.parsed;
    if (!p) throw new HttpError(502, 'The analyzer returned an empty result.', 'ai_error');
    // F2: every answer needs its own note; a skipped answer is a failure, not a placeholder.
    const missing = opts.items.filter((i) => !p.answers.some((a) => a.answer_id === i.answerId && a.note.trim()));
    if (missing.length) throw new HttpError(502, 'The analyzer skipped an answer.', 'ai_error');
    return { output: p.answers, costUsd: chatCost(model, res.usage) };
  });
}

const FixesSchema = z.object({
  summary: z.string(),
  fixes: z.array(z.object({ title: z.string(), detail: z.string(), answer_id: z.number() })),
});

export async function topFixes(opts: { interviewId: string; digest: string; validIds: number[] }) {
  const model = config.analyzerModel();
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: ANALYZER_SYSTEM },
    { role: 'user', content: `${FIXES_INSTRUCTION}\n\n${opts.digest}` },
  ];
  if (config.mockAi()) return logged(opts.interviewId, 'report', `mock:${model}`, messages, async () => ({ output: mock.fixes(opts.validIds), costUsd: 0 }));
  return logged(opts.interviewId, 'report', model, messages, async () => {
    const res = await openai().chat.completions.parse(
      { model, messages, reasoning_effort: 'low', response_format: zodResponseFormat(FixesSchema, 'top_fixes') },
      { timeout: longTimeout() },
    );
    const p = res.choices[0]?.message.parsed;
    if (!p || p.fixes.length < 3) throw new HttpError(502, 'The analyzer did not return three fixes.', 'ai_error');
    // F4: each fix must point at a real answer; never guess which one.
    if (p.fixes.slice(0, 3).some((f) => !opts.validIds.includes(f.answer_id))) throw new HttpError(502, 'The analyzer pointed a fix at an unknown answer.', 'ai_error');
    const fixes = p.fixes.slice(0, 3).map((f) => ({ title: f.title.trim(), detail: f.detail.trim(), turnIndex: f.answer_id }));
    return { output: { summary: p.summary.trim(), fixes }, costUsd: chatCost(model, res.usage) };
  });
}
