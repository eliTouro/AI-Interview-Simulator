// Persistence on Netlify Blobs. Blobs are private: nothing here is reachable by
// URL. The browser only gets data through the API, which checks ownership.
import { getStore } from '@netlify/blobs';
import type { AiLog, Interview, PublicUser } from '../../shared/types';

const store = (name: string) => getStore({ name, consistency: 'strong' });

const users = () => store('users');
const interviews = () => store('interviews');
const userIndex = () => store('user-index');
const audio = () => store('audio');
const logs = () => store('ai-logs');

export interface StoredUser extends PublicUser {
  googleSub: string;
  lastSignInAt: string;
}

// ---------- users ----------
export const getUser = async (sub: string) => (await users().get(sub, { type: 'json' })) as StoredUser | null;
export const saveUser = (u: StoredUser) => users().setJSON(u.sub, u);

// ---------- interviews ----------
export const getInterview = async (id: string) =>
  (await interviews().get(id, { type: 'json' })) as Interview | null;

export async function saveInterview(iv: Interview) {
  await interviews().setJSON(iv.id, iv);
  // Index by owner so a user's History never needs to scan everyone's data.
  await userIndex().setJSON(`${iv.ownerSub}/${iv.id}`, { startedAt: iv.startedAt });
}

export async function listInterviewsForUser(sub: string): Promise<Interview[]> {
  const { blobs } = await userIndex().list({ prefix: `${sub}/` });
  const ids = blobs.map((b) => b.key.split('/')[1]);
  const all = await Promise.all(ids.map((id) => getInterview(id)));
  return all.filter((x): x is Interview => !!x);
}

export async function listAllInterviews(): Promise<Interview[]> {
  const out: Interview[] = [];
  for await (const page of interviews().list({ paginate: true })) {
    const batch = await Promise.all(page.blobs.map((b) => getInterview(b.key)));
    for (const iv of batch) if (iv) out.push(iv);
  }
  return out;
}

// ---------- audio ----------
export const audioKey = (id: string, turn: number) => `${id}/${turn}`;
export const saveAudio = (id: string, turn: number, data: ArrayBuffer, mime: string) =>
  audio().set(audioKey(id, turn), data, { metadata: { mime } });
export async function getAudio(id: string, turn: number) {
  const res = await audio().getWithMetadata(audioKey(id, turn), { type: 'arrayBuffer' });
  if (!res) return null;
  return { data: res.data, mime: String((res.metadata as { mime?: string })?.mime || 'audio/webm') };
}

/** Which answers of an interview really have stored audio. */
export async function audioTurns(id: string): Promise<Set<number>> {
  const { blobs } = await audio().list({ prefix: `${id}/` });
  return new Set(blobs.map((b) => Number(b.key.slice(id.length + 1))));
}

// ---------- AI call logs ----------
// The key carries the call's cost (millionths of a dollar), so Team view can total costs
// by listing keys instead of reading every log.
export const saveLog = (log: AiLog) => logs().setJSON(`${log.interviewId}/${log.at}-${log.id}~${Math.round((log.costUsd || 0) * 1e6)}`, log);
export async function listLogs(interviewId: string): Promise<AiLog[]> {
  const { blobs } = await logs().list({ prefix: `${interviewId}/` });
  const all = await Promise.all(blobs.map((b) => logs().get(b.key, { type: 'json' }) as Promise<AiLog | null>));
  return all.filter((x): x is AiLog => !!x).sort((a, b) => a.at.localeCompare(b.at));
}

// ---------- server transcripts (kept apart from the interview doc so the audio
// upload and the next-question request can run in parallel without clobbering) ----------
const transcripts = () => store('transcripts');
export interface StoredTranscript {
  text: string;
  source: 'openai' | 'browser';
  mime: string;
  at: string;
}
export const saveTranscript = (id: string, turn: number, t: StoredTranscript) =>
  transcripts().setJSON(`${id}/${turn}`, t);
export async function getTranscripts(id: string): Promise<Record<number, StoredTranscript>> {
  const { blobs } = await transcripts().list({ prefix: `${id}/` });
  const out: Record<number, StoredTranscript> = {};
  await Promise.all(
    blobs.map(async (b) => {
      const t = (await transcripts().get(b.key, { type: 'json' })) as StoredTranscript | null;
      if (t) out[Number(b.key.split('/')[1])] = t;
    }),
  );
  return out;
}

export async function costsByInterview(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for await (const page of logs().list({ paginate: true })) {
    for (const b of page.blobs) {
      const interviewId = b.key.split('/')[0];
      const micro = b.key.match(/~(\d+)$/);
      out[interviewId] = (out[interviewId] ?? 0) + (micro ? Number(micro[1]) / 1e6 : 0);
    }
  }
  return out;
}

// ---------- per-question analyzer drafts (written in parallel, one key per question) ----------
const drafts = () => store('report-drafts');
export const saveDraft = (id: string, q: number, data: unknown) => drafts().setJSON(`${id}/${q}`, data);
export async function getDrafts<T>(id: string): Promise<Record<number, T>> {
  const { blobs } = await drafts().list({ prefix: `${id}/` });
  const out: Record<number, T> = {};
  await Promise.all(
    blobs.map(async (b) => {
      const d = (await drafts().get(b.key, { type: 'json' })) as T | null;
      if (d) out[Number(b.key.split('/')[1])] = d;
    }),
  );
  return out;
}
