import type { InterviewStatus } from '../../shared/types';

export function duration(ms: number | null | undefined) {
  if (ms === null || ms === undefined) return '—';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m}m ${String(r).padStart(2, '0')}s` : `${m}m`;
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export const dateShort = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export const timeOnly = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export function resetLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const day = d.toDateString() === today.toDateString() ? 'today' : d.toDateString() === tomorrow.toDateString() ? 'tomorrow' : d.toLocaleDateString();
  return `${day} at ${timeOnly(iso)}`;
}

export const STATUS_LABEL: Record<InterviewStatus, string> = {
  in_progress: 'In progress',
  completed: 'Completed',
  ended_early: 'Ended early',
  failed: 'Failed (tech issue)',
};

export const lengthLabel = (l: 'short' | 'standard') => (l === 'short' ? 'Short · 3 questions' : 'Standard · 5 questions');

export const usd = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`;
