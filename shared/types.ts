// Types shared by the browser app and the Netlify Functions API.

export type Role = 'user' | 'team' | 'instructor';
export type InterviewLength = 'short' | 'standard';
export type InterviewStatus = 'in_progress' | 'completed' | 'ended_early' | 'failed';
export type TurnKind = 'question' | 'followup' | 'closing';

export const QUESTIONS_BY_LENGTH: Record<InterviewLength, number> = { short: 3, standard: 5 };
export const DAILY_CAP = 3;
export const MAX_ANSWER_MS = 180_000; // I6: answers may run 3 minutes
export const WARN_ANSWER_MS = 150_000; // I6: warn at 2:30
export const PROMPT_VERSION = 'v1.0';

export const THRESHOLDS = {
  fillersPerMinute: 5, // flagged when more than 5 per minute
  answerMinMs: 30_000, // flagged under 30 seconds
  answerMaxMs: 120_000, // flagged over 2 minutes
  timeToStartMs: 10_000, // flagged over 10 seconds
};

export interface PublicUser {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  role: Role;
  firstSignInAt: string;
  noticeAcceptedAt?: string;
}

export interface Quota {
  used: number;
  limit: number | null; // null = exempt (team / instructor)
  remaining: number | null;
  resetsAt: string; // ISO time of the next midnight in the app's time zone
  timeZone: string;
}

export interface MeResponse {
  user: PublicUser;
  quota: Quota;
}

/** One interviewer turn, plus the user's answer to it once given. */
export interface Turn {
  index: number;
  kind: TurnKind;
  questionNumber: number; // which main question this belongs to (1-based)
  text: string;
  askedAt: string;
  answer?: AnswerRecord;
}

export interface AnswerRecord {
  browserTranscript: string;
  transcript?: string; // saved transcript (server transcription when available)
  transcriptSource?: 'openai' | 'browser';
  timeToStartMs: number | null;
  answerLengthMs: number | null;
  endedBy: 'done' | 'time_limit' | 'end_interview';
  hasAudio: boolean;
  audioMime?: string;
  answeredAt: string;
}

export interface FillerCounts {
  um: number;
  uh: number;
  like: number;
  'you know': number;
  'I mean': number;
  'sort of': number;
  'kind of': number;
  basically: number;
}

export interface AnswerMeasures {
  fillerCounts: FillerCounts;
  fillerTotal: number;
  fillersPerMinute: number | null;
  fillerFlag: boolean;
  answerLengthMs: number | null;
  answerLengthFlag: 'short' | 'long' | null;
  rambling: boolean;
  ramblingQuote: string | null;
  ramblingReason: string | null;
  timeToStartMs: number | null;
  timeToStartFlag: boolean;
}

export interface AnswerFeedback {
  turnIndex: number;
  note: string;
  quote: string;
  measures: AnswerMeasures;
}

export interface Fix {
  title: string;
  detail: string;
  turnIndex: number; // the answer this fix points to
}

export interface Report {
  generatedAt: string;
  promptVersion: string;
  model: string;
  summary: string;
  answers: AnswerFeedback[];
  fixes: Fix[];
}

export interface Rating {
  score: number;
  comment: string;
  ratedAt: string;
}

export interface Interview {
  id: string;
  ownerSub: string;
  ownerEmail: string;
  ownerName: string;
  type: 'behavioral';
  targetRole: string;
  length: InterviewLength;
  plannedQuestions: number;
  status: InterviewStatus;
  failureReason?: string;
  startedAt: string;
  endedAt?: string;
  lastActivityAt: string;
  deletedByUser: boolean;
  deletedAt?: string;
  promptVersion: string;
  turns: Turn[];
  report?: Report;
  reportError?: string;
  rating?: Rating;
  aiCostUsd: number;
}

export interface InterviewSummary {
  id: string;
  targetRole: string;
  length: InterviewLength;
  status: InterviewStatus;
  startedAt: string;
  endedAt?: string;
  answers: number;
  hasReport: boolean;
  rating?: number;
  deletedByUser: boolean;
  ownerEmail: string;
  ownerName: string;
  aiCostUsd: number;
}

export interface AiLog {
  id: string;
  interviewId: string;
  step: 'question' | 'follow-up' | 'transcription' | 'report';
  promptVersion: string;
  model: string;
  input: unknown;
  output: unknown;
  responseMs: number;
  costUsd: number;
  error?: string;
  at: string;
}

export interface TeamSummary {
  started: number;
  completed: number;
  endedEarly: number;
  failed: number;
  inProgress: number;
  averageRating: number | null;
  ratingsCount: number;
  averageCostUsd: number | null;
}

export interface ApiError {
  error: string;
  code?: string;
}
