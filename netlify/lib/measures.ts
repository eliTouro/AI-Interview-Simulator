import { THRESHOLDS, type AnswerMeasures, type FillerCounts } from '../../shared/types';

// Unambiguous fillers are counted with patterns. "like", "sort of" and "kind of" need
// context ("I like Python" is not a filler), so the analyzer judges those.
const PATTERNS: Record<'um' | 'uh' | 'you know' | 'I mean' | 'basically', RegExp> = {
  um: /\b(u+m+|u+h+m+|e+r+m+|hmm+|mm+)\b/gi,
  uh: /\b(u+h+|e+h+|a+h+|e+r+)\b/gi,
  'you know': /\byou know\b(?!\s+(what|how|where|when|why|who|that|if|the|a|an|it|him|her|them|me|about)\b)/gi,
  'I mean': /\bI mean\b(?!\s+(it|that|this)\b)/gi,
  basically: /\bbasically\b/gi,
};

export function countPatternFillers(text: string) {
  const out = { um: 0, uh: 0, 'you know': 0, 'I mean': 0, basically: 0 };
  for (const k of Object.keys(PATTERNS) as (keyof typeof PATTERNS)[]) out[k] = (text.match(PATTERNS[k]) || []).length;
  return out;
}

/** Fallback when the analyzer is unavailable: comma-delimited "like" is almost always filler. */
export function heuristicContextFillers(text: string) {
  return {
    like: (text.match(/(^|[,.]\s*|\b(was|is|it's|and|but|so|just|were)\s+)like,/gi) || []).length,
    sortOf: (text.match(/\bsort of\b/gi) || []).length,
    kindOf: (text.match(/\bkind of\b(?!\s+(a|an|the|thing|person|project|work|people)\b)/gi) || []).length,
  };
}

export function buildMeasures(opts: {
  transcript: string;
  answerLengthMs: number | null;
  timeToStartMs: number | null;
  context: { like: number; sortOf: number; kindOf: number };
  rambling: { rambling: boolean; quote: string; reason: string };
}): AnswerMeasures {
  const p = countPatternFillers(opts.transcript);
  const counts: FillerCounts = {
    um: p.um,
    uh: p.uh,
    like: clamp(opts.context.like),
    'you know': p['you know'],
    'I mean': p['I mean'],
    'sort of': clamp(opts.context.sortOf),
    'kind of': clamp(opts.context.kindOf),
    basically: p.basically,
  };
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const minutes = opts.answerLengthMs ? opts.answerLengthMs / 60_000 : null;
  const perMin = minutes && minutes > 0 ? round1(total / Math.max(minutes, 0.25)) : null;
  const len = opts.answerLengthMs;
  return {
    fillerCounts: counts,
    fillerTotal: total,
    fillersPerMinute: perMin,
    fillerFlag: perMin !== null && perMin > THRESHOLDS.fillersPerMinute,
    answerLengthMs: len,
    answerLengthFlag: len === null ? null : len < THRESHOLDS.answerMinMs ? 'short' : len > THRESHOLDS.answerMaxMs ? 'long' : null,
    rambling: opts.rambling.rambling,
    ramblingQuote: opts.rambling.rambling ? opts.rambling.quote || null : null,
    ramblingReason: opts.rambling.rambling ? opts.rambling.reason || null : null,
    timeToStartMs: opts.timeToStartMs,
    timeToStartFlag: opts.timeToStartMs !== null && opts.timeToStartMs > THRESHOLDS.timeToStartMs,
  };
}

const clamp = (n: number) => (Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 200) : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;
