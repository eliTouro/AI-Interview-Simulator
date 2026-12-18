import type {
  AiLog,
  Interview,
  InterviewSummary,
  MeResponse,
  PublicUser,
  Rating,
  Report,
  TeamSummary,
  Turn,
} from '../../shared/types';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

const OFFLINE_MSG = "Can't reach the server. Check your internet connection and try again.";

async function request<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: 'same-origin',
      ...rest,
      headers: json !== undefined ? { 'content-type': 'application/json', ...rest.headers } : rest.headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError(0, OFFLINE_MSG, 'offline');
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const d = (data ?? {}) as { error?: string; code?: string };
    const fallback = res.status >= 500 ? 'The server had a problem. Please try again in a moment.' : `Request failed (${res.status}).`;
    if (res.status === 401) window.dispatchEvent(new CustomEvent('auth:signed-out'));
    throw new ApiError(res.status, d.error || fallback, d.code);
  }
  return data as T;
}

export interface AppConfig {
  googleClientId: string | null;
  devAuth: boolean;
  mockAi: boolean;
  dailyCap: number;
  maxAnswerMs: number;
}

export interface InterviewDetail {
  interview: Interview;
  viewerIsOwner: boolean;
  viewerIsStaff: boolean;
}

export const api = {
  config: () => request<AppConfig>('/api/config'),
  me: () => request<MeResponse | null>('/api/me?soft=1'),
  signInGoogle: (credential: string) => request<{ user: PublicUser }>('/api/auth/google', { method: 'POST', json: { credential } }),
  signInDev: (email: string, name: string) => request<{ user: PublicUser }>('/api/auth/dev', { method: 'POST', json: { email, name } }),
  signOut: () => request<{ ok: true }>('/api/auth/logout', { method: 'POST' }),
  acceptNotice: () => request<{ user: PublicUser }>('/api/me/accept-notice', { method: 'POST' }),

  listInterviews: () => request<{ interviews: InterviewSummary[] }>('/api/interviews'),
  createInterview: (body: { targetRole: string; length: 'short' | 'standard' }) =>
    request<{ interview: Interview }>('/api/interviews', { method: 'POST', json: body }),
  getInterview: (id: string) => request<InterviewDetail>(`/api/interviews/${id}`),
  deleteInterview: (id: string) => request<{ ok: true }>(`/api/interviews/${id}`, { method: 'DELETE' }),
  next: (id: string, body: unknown) =>
    request<{ turn: Turn | null; status: Interview['status'] }>(`/api/interviews/${id}/next`, { method: 'POST', json: body }),
  uploadAudio: (id: string, turn: number, audio: Blob, browserTranscript: string, durationMs: number) => {
    const form = new FormData();
    const ext = audio.type.includes('mp4') ? 'mp4' : audio.type.includes('ogg') ? 'ogg' : 'webm';
    form.append('audio', audio, `answer-${turn}.${ext}`);
    form.append('mime', audio.type);
    form.append('browserTranscript', browserTranscript);
    form.append('durationMs', String(Math.round(durationMs)));
    return request<{ transcript: string; source: 'openai' | 'browser' }>(`/api/interviews/${id}/turns/${turn}/audio`, {
      method: 'POST',
      body: form,
    });
  },
  end: (id: string) => request<{ status: Interview['status'] }>(`/api/interviews/${id}/end`, { method: 'POST', json: {} }),
  fail: (id: string, reason: string) =>
    request<{ status: Interview['status'] }>(`/api/interviews/${id}/fail`, { method: 'POST', json: { reason } }),
  reportPlan: (id: string) => request<{ questions: number[]; done: number[]; hasReport: boolean }>(`/api/interviews/${id}/report/plan`),
  reportBlock: (id: string, q: number) => request<{ ok: true }>(`/api/interviews/${id}/report/block/${q}`, { method: 'POST' }),
  reportFinalize: (id: string) => request<{ report: Report }>(`/api/interviews/${id}/report/finalize`, { method: 'POST' }),
  rate: (id: string, score: number, comment: string) =>
    request<{ rating: Rating }>(`/api/interviews/${id}/rating`, { method: 'POST', json: { score, comment } }),
  audioUrl: (id: string, turn: number) => `/api/interviews/${id}/audio/${turn}`,
  logs: (id: string) => request<{ logs: AiLog[] }>(`/api/interviews/${id}/logs`),
  team: () => request<{ summary: TeamSummary; interviews: InterviewSummary[] }>('/api/team/interviews'),
  exportPage: (offset: number) =>
    request<{ exportedAt: string; promptVersion: string; total: number; next: number | null; interviews: unknown[] }>(`/api/team/export?offset=${offset}&limit=10`),
};

/** Fire-and-forget: mark an interview ended early when the tab closes. */
export function beaconEnd(id: string) {
  try {
    navigator.sendBeacon(`/api/interviews/${id}/end`, new Blob(['{}'], { type: 'application/json' }));
  } catch {
    /* ignore */
  }
}
