// The whole HTTP API lives in one function with a small router. Every feature the UI
// uses is reachable here, so it can be tested without the UI.
import type { Config, Context } from '@netlify/functions';
import {
  DAILY_CAP,
  MAX_ANSWER_MS,
  PROMPT_VERSION,
  QUESTIONS_BY_LENGTH,
  type AnswerFeedback,
  type Interview,
  type InterviewLength,
  type InterviewSummary,
  type MeResponse,
  type Quota,
  type Turn,
  type TeamSummary,
} from '../../shared/types';
import * as ai from '../lib/ai';
import {
  clearCookie,
  isStaff,
  requireAcceptedUser,
  requireStaff,
  requireUser,
  sessionCookie,
  upsertUser,
  verifyGoogleCredential,
} from '../lib/auth';
import { config as settings, isLocalDev } from '../lib/config';
import { HttpError, fail, json, num, readJson, str } from '../lib/http';
import { buildMeasures, heuristicContextFillers } from '../lib/measures';
import * as db from '../lib/store';
import type { StoredUser } from '../lib/store';
import { dayKey, nextMidnight } from '../lib/time';

export const config: Config = { path: '/api/*' };

type Handler = (req: Request, params: Record<string, string>) => Promise<Response>;
const routes: { method: string; pattern: RegExp; keys: string[]; handler: Handler }[] = [];
function route(method: string, path: string, handler: Handler) {
  const keys: string[] = [];
  const pattern = new RegExp(
    '^' + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$',
  );
  routes.push({ method, pattern, keys, handler });
}

export default async (req: Request, _context: Context) => {
  const url = new URL(req.url);
  try {
    for (const r of routes) {
      const m = url.pathname.match(r.pattern);
      if (!m || r.method !== req.method) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      return await r.handler(req, params);
    }
    return fail(404, 'Not found.', 'not_found');
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message, e.code);
    console.error(e);
    return fail(500, 'Something went wrong on our side. Please try again.', 'server_error');
  }
};

// ======================================================================= helpers
const STALE_MS = 10 * 60_000;
const CLOSING = 'Thank you, that is all the questions I have for you today. Your feedback report will be ready in a moment.';

async function quotaFor(user: StoredUser): Promise<Quota> {
  const tz = settings.timeZone();
  const now = new Date();
  const today = dayKey(now, tz);
  const mine = await db.listInterviewsForUser(user.sub);
  // Failed interviews do not count toward the cap. Deleted ones still do.
  const used = mine.filter((iv) => iv.status !== 'failed' && dayKey(new Date(iv.startedAt), tz) === today).length;
  const exempt = isStaff(user);
  return {
    used,
    limit: exempt ? null : DAILY_CAP,
    remaining: exempt ? null : Math.max(0, DAILY_CAP - used),
    resetsAt: nextMidnight(now, tz).toISOString(),
    timeZone: tz,
  };
}

const publicUser = (u: StoredUser) => ({
  sub: u.sub,
  email: u.email,
  name: u.name,
  picture: u.picture,
  role: u.role,
  firstSignInAt: u.firstSignInAt,
  noticeAcceptedAt: u.noticeAcceptedAt,
});

/** Mark abandoned interviews (tab closed, connection lost) as ended early. */
async function settle(iv: Interview) {
  if (iv.status === 'in_progress' && Date.now() - new Date(iv.lastActivityAt).getTime() > STALE_MS) {
    iv.status = 'ended_early';
    iv.endedAt = iv.lastActivityAt;
    await db.saveInterview(iv);
  }
  return iv;
}

/** Load an interview the caller may see. Anyone else gets the same 404 as a missing id (P1). */
async function loadFor(user: StoredUser, id: string, opts: { ownerOnly?: boolean } = {}) {
  if (!/^[a-z0-9-]{8,64}$/i.test(id)) throw new HttpError(404, 'Interview not found.', 'not_found');
  const iv = await db.getInterview(id);
  const isOwner = iv?.ownerSub === user.sub;
  if (!iv) throw new HttpError(404, 'Interview not found.', 'not_found');
  if (opts.ownerOnly ? !isOwner : !isOwner && !isStaff(user)) throw new HttpError(404, 'Interview not found.', 'not_found');
  if (isOwner && iv.deletedByUser && !isStaff(user)) throw new HttpError(404, 'Interview not found.', 'not_found');
  return settle(iv);
}

async function withTranscripts(iv: Interview) {
  const [t, stored] = await Promise.all([db.getTranscripts(iv.id), db.audioTurns(iv.id)]);
  for (const turn of iv.turns) {
    // Show a player only for audio that was actually saved.
    if (turn.answer) turn.answer.hasAudio = stored.has(turn.index);
    if (turn.answer && t[turn.index]?.text) {
      turn.answer.transcript = t[turn.index].text;
      turn.answer.transcriptSource = t[turn.index].source;
    }
  }
  return iv;
}

const answerText = (t: Turn) => (t.answer?.transcript || t.answer?.browserTranscript || '').trim();

function summarize(iv: Interview, cost = 0): InterviewSummary {
  return {
    id: iv.id,
    targetRole: iv.targetRole,
    length: iv.length,
    status: iv.status,
    startedAt: iv.startedAt,
    endedAt: iv.endedAt,
    answers: iv.turns.filter((t) => t.answer).length,
    hasReport: !!iv.report,
    rating: iv.rating?.score,
    deletedByUser: iv.deletedByUser,
    ownerEmail: iv.ownerEmail,
    ownerName: iv.ownerName,
    aiCostUsd: Math.round(cost * 10000) / 10000,
  };
}

const exchanges = (iv: Interview): ai.Exchange[] =>
  iv.turns.map((t) => ({ kind: t.kind, question: t.text, answer: t.answer ? answerText(t) : undefined }));

// ======================================================================= config + auth
route('GET', '/api/config', async () =>
  json({
    googleClientId: settings.googleClientId() || null,
    devAuth: settings.devAuth(),
    mockAi: settings.mockAi(),
    dailyCap: DAILY_CAP,
    maxAnswerMs: MAX_ANSWER_MS,
  }),
);

route('POST', '/api/auth/google', async (req) => {
  const body = await readJson(req);
  const credential = str(body.credential, 5000);
  if (!credential) throw new HttpError(400, 'Missing Google credential.');
  const user = await upsertUser(await verifyGoogleCredential(credential));
  return json({ user: publicUser(user) }, 200, { 'set-cookie': await sessionCookie(user.sub) });
});

// Local testing only: sign in as any email without Google. Refused in production.
route('POST', '/api/auth/dev', async (req) => {
  if (!settings.devAuth() || !isLocalDev()) throw new HttpError(404, 'Not found.', 'not_found');
  const body = await readJson(req);
  const email = str(body.email, 200).toLowerCase() || 'student@example.com';
  const user = await upsertUser({ sub: `dev:${email}`, googleSub: email, email, name: str(body.name, 100) || email.split('@')[0] });
  return json({ user: publicUser(user) }, 200, { 'set-cookie': await sessionCookie(user.sub) });
});

route('POST', '/api/auth/logout', async () => json({ ok: true }, 200, { 'set-cookie': clearCookie() }));

route('GET', '/api/me', async (req) => {
  let user: StoredUser;
  try {
    user = await requireUser(req);
  } catch (e) {
    // ?soft=1 is the app's own "am I signed in?" check: answer null instead of a 401,
    // so a signed-out visitor's browser console shows no error.
    if (e instanceof HttpError && e.status === 401 && new URL(req.url).searchParams.has('soft')) return json(null);
    throw e;
  }
  const body: MeResponse = { user: publicUser(user), quota: await quotaFor(user) };
  return json(body);
});

route('POST', '/api/me/accept-notice', async (req) => {
  const user = await requireUser(req);
  if (!user.noticeAcceptedAt) {
    user.noticeAcceptedAt = new Date().toISOString();
    await db.saveUser(user);
  }
  return json({ user: publicUser(user) });
});

// ======================================================================= interviews
route('GET', '/api/interviews', async (req) => {
  const user = await requireAcceptedUser(req);
  const list = await Promise.all((await db.listInterviewsForUser(user.sub)).map(settle));
  const visible = list.filter((iv) => !iv.deletedByUser).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return json({ interviews: visible.map((iv) => summarize(iv)) });
});

route('POST', '/api/interviews', async (req) => {
  const user = await requireAcceptedUser(req);
  const body = await readJson(req);
  const length: InterviewLength = body.length === 'standard' ? 'standard' : 'short';
  const targetRole = str(body.targetRole, 80).replace(/\s+/g, ' ').trim();
  const quota = await quotaFor(user);
  if (quota.remaining === 0) {
    throw new HttpError(429, `You've used all ${DAILY_CAP} interviews for today. You can start another after midnight.`, 'daily_cap');
  }
  const now = new Date().toISOString();
  const iv: Interview = {
    id: crypto.randomUUID(),
    ownerSub: user.sub,
    ownerEmail: user.email,
    ownerName: user.name,
    type: 'behavioral',
    targetRole,
    length,
    plannedQuestions: QUESTIONS_BY_LENGTH[length],
    status: 'in_progress',
    startedAt: now,
    lastActivityAt: now,
    deletedByUser: false,
    promptVersion: PROMPT_VERSION,
    turns: [],
    aiCostUsd: 0,
  };
  await db.saveInterview(iv);
  return json({ interview: iv }, 201);
});

route('GET', '/api/interviews/:id', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await withTranscripts(await loadFor(user, p.id));
  const logs = await db.listLogs(iv.id);
  iv.aiCostUsd = Math.round(logs.reduce((a, l) => a + (l.costUsd || 0), 0) * 10000) / 10000;
  return json({ interview: iv, viewerIsOwner: iv.ownerSub === user.sub, viewerIsStaff: isStaff(user) });
});

route('DELETE', '/api/interviews/:id', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await loadFor(user, p.id, { ownerOnly: true });
  // H3: removes it from the user's History only. Nothing is erased.
  iv.deletedByUser = true;
  iv.deletedAt = new Date().toISOString();
  await db.saveInterview(iv);
  return json({ ok: true });
});

/** Ask the interviewer for the first question, or record an answer and get the next turn. */
route('POST', '/api/interviews/:id/next', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await loadFor(user, p.id, { ownerOnly: true });
  const body = await readJson(req);
  if (iv.status !== 'in_progress') throw new HttpError(409, 'This interview has already ended.', 'not_in_progress');

  const now = new Date().toISOString();
  const last = iv.turns.at(-1);

  if (last) {
    const turnIndex = num(body.turnIndex);
    // Retried request for an answer we already recorded: return what we produced.
    if (turnIndex !== null && turnIndex < last.index && iv.turns[turnIndex]?.answer) {
      return json({ turn: last, status: iv.status });
    }
    if (turnIndex !== last.index) throw new HttpError(409, 'The interview is out of sync. Please reload.', 'out_of_sync');
    const a = (body.answer ?? {}) as Record<string, unknown>;
    let text = str(a.browserTranscript, 20_000).trim();
    if (!text) {
      const t = await db.getTranscripts(iv.id);
      text = (t[last.index]?.text ?? '').trim();
    }
    if (!text) throw new HttpError(422, "We didn't catch any words in that answer. Please answer again.", 'empty_answer');
    const length = num(a.answerLengthMs);
    const tts = num(a.timeToStartMs);
    last.answer = {
      browserTranscript: text,
      timeToStartMs: tts === null ? null : Math.max(0, Math.round(tts)),
      answerLengthMs: length === null ? null : Math.min(MAX_ANSWER_MS + 5000, Math.max(0, Math.round(length))),
      endedBy: a.endedBy === 'time_limit' ? 'time_limit' : a.endedBy === 'end_interview' ? 'end_interview' : 'done',
      hasAudio: a.hasAudio === true,
      audioMime: str(a.audioMime, 60) || undefined,
      answeredAt: now,
    };
    iv.lastActivityAt = now;
    if (body.endAfter === true) {
      iv.status = 'ended_early';
      iv.endedAt = now;
    }
    // Save the answer before calling the AI, so it survives an AI failure.
    await db.saveInterview(iv);
    if (iv.status !== 'in_progress') return json({ turn: null, status: iv.status });
  }

  const base = { interviewId: iv.id, plannedQuestions: iv.plannedQuestions, targetRole: iv.targetRole, history: exchanges(iv) };
  let next: Omit<Turn, 'index' | 'askedAt'>;

  if (!last) {
    next = { kind: 'question', questionNumber: 1, text: await ai.interviewerTurn({ ...base, action: 'first', questionNumber: 1 }) };
  } else {
    const qn = last.questionNumber;
    const followups = iv.turns.filter((t) => t.questionNumber === qn && t.kind === 'followup').length;
    const isLast = qn >= iv.plannedQuestions;
    const moveOnTo = async (): Promise<typeof next> =>
      isLast
        ? { kind: 'closing', questionNumber: qn, text: CLOSING }
        : { kind: 'question', questionNumber: qn + 1, text: await ai.interviewerTurn({ ...base, action: 'next', questionNumber: qn + 1 }) };

    if (last.kind === 'question') {
      // I3: always at least one follow-up that refers to what they said.
      next = { kind: 'followup', questionNumber: qn, text: await ai.interviewerTurn({ ...base, action: 'followup', questionNumber: qn }) };
    } else if (followups < 2) {
      const d = await ai.decideAfterFollowup({ ...base, questionNumber: qn + 1, isLastQuestion: isLast });
      if (d.another && d.text) next = { kind: 'followup', questionNumber: qn, text: d.text };
      else if (!isLast && d.text) next = { kind: 'question', questionNumber: qn + 1, text: d.text };
      else next = await moveOnTo();
    } else {
      next = await moveOnTo();
    }
  }

  // The AI call takes seconds; the user may have ended the interview meanwhile,
  // or a retried request may already have added this turn. Re-read before writing.
  const fresh = (await db.getInterview(iv.id)) ?? iv;
  if (fresh.status !== 'in_progress') return json({ turn: null, status: fresh.status });
  if (fresh.turns.length !== iv.turns.length) return json({ turn: fresh.turns.at(-1) ?? null, status: fresh.status });
  const turn: Turn = { ...next, index: fresh.turns.length, askedAt: new Date().toISOString() };
  fresh.turns.push(turn);
  fresh.lastActivityAt = turn.askedAt;
  if (turn.kind === 'closing') {
    fresh.status = 'completed';
    fresh.endedAt = turn.askedAt;
  }
  await db.saveInterview(fresh);
  return json({ turn, status: fresh.status });
});

/** Save one answer's audio and produce the saved transcript. */
route('POST', '/api/interviews/:id/turns/:turn/audio', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await loadFor(user, p.id, { ownerOnly: true });
  const turnIndex = Number(p.turn);
  if (!Number.isInteger(turnIndex) || !iv.turns[turnIndex]) throw new HttpError(404, 'Turn not found.', 'not_found');
  if (iv.report || iv.status === 'failed') throw new HttpError(409, 'This interview is already closed.', 'closed');
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, 'The recording could not be read.');
  }
  const file = form.get('audio');
  const browserTranscript = str(form.get('browserTranscript'), 20_000);
  const durationMs = Number(form.get('durationMs')) || 0;
  if (!(file instanceof Blob) || file.size < 100) throw new HttpError(400, 'The recording was empty.', 'empty_audio');
  if (file.size > 5_500_000) throw new HttpError(413, 'The recording was too large.');
  const mime = (file.type || str(form.get('mime'), 60) || 'audio/webm').slice(0, 60);
  const data = await file.arrayBuffer();
  await db.saveAudio(iv.id, turnIndex, data, mime);

  let text = '';
  let source: 'openai' | 'browser' = 'openai';
  try {
    text = await ai.transcribe({ interviewId: iv.id, turnIndex, audio: data, mime, durationMs, browserTranscript });
  } catch {
    // The live browser transcript is still a real transcript of this answer.
    text = browserTranscript.trim();
    source = 'browser';
  }
  if (!text && browserTranscript.trim()) {
    text = browserTranscript.trim();
    source = 'browser';
  }
  if (text) await db.saveTranscript(iv.id, turnIndex, { text, source, mime, at: new Date().toISOString() });
  return json({ transcript: text, source });
});

route('POST', '/api/interviews/:id/end', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await loadFor(user, p.id, { ownerOnly: true });
  if (iv.status === 'in_progress') {
    const answered = iv.turns.some((t) => t.answer);
    iv.status = answered && iv.turns.at(-1)?.kind === 'closing' ? 'completed' : 'ended_early';
    iv.endedAt = new Date().toISOString();
    iv.lastActivityAt = iv.endedAt;
    await db.saveInterview(iv);
  }
  return json({ status: iv.status });
});

route('POST', '/api/interviews/:id/fail', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await loadFor(user, p.id, { ownerOnly: true });
  const body = await readJson(req);
  if (iv.status === 'in_progress') {
    // Only the server's own log can mark an interview failed: the last AI call must
    // have errored recently. Otherwise a client could dodge the daily cap.
    // Look only at interviewer calls: a transcription that succeeded in parallel must not hide the error.
    const lastTurnCall = (await db.listLogs(iv.id)).filter((l) => l.step === 'question' || l.step === 'follow-up').at(-1);
    const recent = lastTurnCall && Date.now() - new Date(lastTurnCall.at).getTime() < 5 * 60_000;
    if (!lastTurnCall?.error || !recent) throw new HttpError(409, 'No AI failure was recorded for this interview.', 'not_failed');
    iv.status = 'failed';
    iv.failureReason = str(body.reason, 300) || 'The AI service failed twice.';
    iv.endedAt = new Date().toISOString();
    iv.lastActivityAt = iv.endedAt;
    await db.saveInterview(iv);
  }
  return json({ status: iv.status });
});

// ======================================================================= report
interface Draft {
  analyses: ai.BlockAnalysis[];
}

/** F2: the note must quote the transcript. Accept the model's quote only if it really appears there. */
function quoteIsReal(quote: string, transcript: string) {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const q = norm(quote);
  return q.length > 0 && norm(transcript).includes(q.slice(0, Math.min(q.length, 40)));
}

function answeredByQuestion(iv: Interview) {
  const groups = new Map<number, Turn[]>();
  for (const t of iv.turns) {
    if (t.kind === 'closing' || !t.answer || !answerText(t)) continue;
    groups.set(t.questionNumber, [...(groups.get(t.questionNumber) ?? []), t]);
  }
  return groups;
}

async function canReport(user: StoredUser, id: string) {
  const iv = await withTranscripts(await loadFor(user, id));
  if (iv.ownerSub !== user.sub && !isStaff(user)) throw new HttpError(404, 'Interview not found.', 'not_found');
  if (iv.status === 'in_progress') throw new HttpError(409, 'The interview is still in progress.', 'in_progress');
  if (iv.status === 'failed') throw new HttpError(409, 'Failed interviews don’t get a report.', 'failed');
  return iv;
}

route('GET', '/api/interviews/:id/report/plan', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await canReport(user, p.id);
  const groups = answeredByQuestion(iv);
  const done = await db.getDrafts<Draft>(iv.id);
  return json({ questions: [...groups.keys()], done: Object.keys(done).map(Number), hasReport: !!iv.report });
});

route('POST', '/api/interviews/:id/report/block/:q', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await canReport(user, p.id);
  const q = Number(p.q);
  const turns = answeredByQuestion(iv).get(q);
  if (!turns) throw new HttpError(404, 'No answers for that question.', 'not_found');
  const analyses = await ai.analyzeBlock({
    interviewId: iv.id,
    targetRole: iv.targetRole,
    items: turns.map((t) => ({ answerId: t.index, kind: t.kind === 'question' ? 'main question' : 'follow-up', question: t.text, answer: answerText(t) })),
  });
  await db.saveDraft(iv.id, q, { analyses } satisfies Draft);
  return json({ ok: true });
});

route('POST', '/api/interviews/:id/report/finalize', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await canReport(user, p.id);
  const groups = answeredByQuestion(iv);
  if (groups.size === 0) throw new HttpError(422, 'There are no answers to report on.', 'no_answers');
  const drafts = await db.getDrafts<Draft>(iv.id);
  const missing = [...groups.keys()].filter((q) => !drafts[q]);
  if (missing.length) throw new HttpError(409, 'Some answers have not been analyzed yet.', 'missing_blocks');

  const answers: AnswerFeedback[] = [];
  for (const [q, turns] of groups) {
    for (const t of turns) {
      const a = drafts[q].analyses.find((x) => x.answer_id === t.index);
      if (!a) throw new HttpError(502, 'An answer is missing its analysis. Please retry.', 'ai_error');
      const text = answerText(t);
      const ctx = a ? { like: a.like_filler, sortOf: a.sort_of_filler, kindOf: a.kind_of_filler } : heuristicContextFillers(text);
      const quote = a?.quote && quoteIsReal(a.quote, text) ? a.quote : text.split(/\s+/).slice(0, 14).join(' ');
      answers.push({
        turnIndex: t.index,
        note: a.note,
        quote,
        measures: buildMeasures({
          transcript: text,
          answerLengthMs: t.answer!.answerLengthMs,
          timeToStartMs: t.answer!.timeToStartMs,
          context: ctx,
          rambling: { rambling: !!a?.rambling, quote: a?.rambling_quote ?? '', reason: a?.rambling_reason ?? '' },
        }),
      });
    }
  }

  const digest = answers
    .map((a) => {
      const t = iv.turns[a.turnIndex];
      const m = a.measures;
      return [
        `answer_id ${a.turnIndex} — ${t.kind === 'question' ? `Main question ${t.questionNumber}` : `Follow-up on question ${t.questionNumber}`}: "${t.text}"`,
        `Answer: ${answerText(t).slice(0, 1500)}`,
        `Note: ${a.note}`,
        `Measures: fillers ${m.fillerTotal}${m.fillersPerMinute !== null ? ` (${m.fillersPerMinute}/min${m.fillerFlag ? ', FLAGGED' : ''})` : ''}; length ${m.answerLengthMs !== null ? Math.round(m.answerLengthMs / 1000) + 's' : 'unknown'}${m.answerLengthFlag ? ` (FLAGGED ${m.answerLengthFlag})` : ''}; rambling ${m.rambling ? 'yes' : 'no'}; time to start ${m.timeToStartMs !== null ? Math.round(m.timeToStartMs / 1000) + 's' : 'unknown'}${m.timeToStartFlag ? ' (FLAGGED)' : ''}`,
      ].join('\n');
    })
    .join('\n\n');

  const { summary, fixes } = await ai.topFixes({ interviewId: iv.id, digest, validIds: answers.map((a) => a.turnIndex) });
  const fresh = (await db.getInterview(iv.id))!;
  fresh.report = { generatedAt: new Date().toISOString(), promptVersion: PROMPT_VERSION, model: settings.analyzerModel(), summary, answers, fixes };
  delete fresh.reportError;
  await db.saveInterview(fresh);
  return json({ report: fresh.report });
});

route('POST', '/api/interviews/:id/rating', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await loadFor(user, p.id, { ownerOnly: true });
  const body = await readJson(req);
  const score = num(body.score);
  if (!iv.report) throw new HttpError(409, 'There is no report to rate yet.', 'no_report');
  if (score === null || !Number.isInteger(score) || score < 1 || score > 5) throw new HttpError(400, 'Choose a rating from 1 to 5.');
  iv.rating = { score, comment: str(body.comment, 2000).trim(), ratedAt: new Date().toISOString() };
  await db.saveInterview(iv);
  return json({ rating: iv.rating });
});

route('GET', '/api/interviews/:id/audio/:turn', async (req, p) => {
  const user = await requireAcceptedUser(req);
  const iv = await loadFor(user, p.id);
  const a = await db.getAudio(iv.id, Number(p.turn));
  if (!a) throw new HttpError(404, 'No recording for this answer.', 'not_found');
  return new Response(a.data, {
    headers: { 'content-type': a.mime.split(';')[0], 'cache-control': 'private, no-store', 'content-length': String(a.data.byteLength) },
  });
});

// ======================================================================= team view
route('GET', '/api/interviews/:id/logs', async (req, p) => {
  const user = await requireStaff(req);
  const iv = await loadFor(user, p.id);
  return json({ logs: await db.listLogs(iv.id) });
});

route('GET', '/api/team/interviews', async (req) => {
  await requireStaff(req);
  const [all, costs] = await Promise.all([db.listAllInterviews(), db.costsByInterview()]);
  const settled = await Promise.all(all.map(settle));
  settled.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const rated = settled.filter((iv) => iv.rating);
  const costed = settled.filter((iv) => costs[iv.id] !== undefined);
  const summary: TeamSummary = {
    started: settled.length,
    completed: settled.filter((iv) => iv.status === 'completed').length,
    endedEarly: settled.filter((iv) => iv.status === 'ended_early').length,
    failed: settled.filter((iv) => iv.status === 'failed').length,
    inProgress: settled.filter((iv) => iv.status === 'in_progress').length,
    averageRating: rated.length ? Math.round((rated.reduce((a, iv) => a + iv.rating!.score, 0) / rated.length) * 100) / 100 : null,
    ratingsCount: rated.length,
    averageCostUsd: costed.length ? Math.round((costed.reduce((a, iv) => a + costs[iv.id], 0) / costed.length) * 10000) / 10000 : null,
  };
  return json({ summary, interviews: settled.map((iv) => summarize(iv, costs[iv.id] ?? 0)) });
});

// T2: export everything except audio. Function responses are size-limited, so the
// export is served in pages; the Team view joins them into one downloaded file.
route('GET', '/api/team/export', async (req) => {
  await requireStaff(req);
  const url = new URL(req.url);
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
  const limit = Math.min(25, Math.max(1, Number(url.searchParams.get('limit')) || 10));
  const all = await db.listAllInterviews();
  const page = all.slice(offset, offset + limit);
  const interviews = await Promise.all(
    page.map(async (iv) => {
      const withT = await withTranscripts(await settle(iv));
      const logs = await db.listLogs(iv.id);
      return { ...withT, aiCostUsd: logs.reduce((a, l) => a + (l.costUsd || 0), 0), aiCallLogs: logs };
    }),
  );
  const next = offset + limit < all.length ? offset + limit : null;
  return json({ exportedAt: new Date().toISOString(), promptVersion: PROMPT_VERSION, total: all.length, offset, next, interviews }, 200, { 'cache-control': 'no-store' });
});
