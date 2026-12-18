// Server configuration, read from environment variables (set in the Netlify UI).
// Nothing secret is ever sent to the browser.

const env = (name: string) => (process.env[name] ?? '').trim();

export const isLocalDev = () => env('NETLIFY_DEV') === 'true';

export const config = {
  openaiKey: () => env('OPENAI_API_KEY'),
  googleClientId: () => env('GOOGLE_CLIENT_ID'),
  sessionSecret: () => env('SESSION_SECRET'),
  interviewerModel: () => env('INTERVIEWER_MODEL') || 'gpt-5.4-mini',
  analyzerModel: () => env('ANALYZER_MODEL') || 'gpt-5.4-mini',
  transcribeModel: () => env('TRANSCRIBE_MODEL') || 'gpt-transcribe',
  timeZone: () => env('APP_TIME_ZONE') || 'America/New_York',
  // Netlify stops a synchronous function after this many seconds (10 by default; some
  // plans allow more). Every AI call gets a timeout that leaves room to log a failure.
  functionLimitMs: () => Math.max(10, Number(env('FUNCTION_TIMEOUT_SECONDS')) || 10) * 1000,
  // A6: role lists live in env vars, so they change without a code change.
  teamEmails: () => list(env('TEAM_EMAILS')),
  instructorEmails: () => list(env('INSTRUCTOR_EMAILS')),
  // Local testing helpers. Both are refused outside `netlify dev`.
  mockAi: () => isLocalDev() && env('MOCK_AI') === '1',
  devAuth: () => isLocalDev() && env('DEV_AUTH') === '1',
  // Estimated prices (USD) used for the AI cost column. Override per model with
  // PRICE_<MODEL>=input,output (per 1M tokens), e.g. PRICE_GPT_5_4_MINI=0.75,4.5
  priceFor: (model: string): { input: number; output: number } => {
    const override = env(`PRICE_${model.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`);
    if (override) {
      const [i, o] = override.split(',').map(Number);
      if (Number.isFinite(i) && Number.isFinite(o)) return { input: i, output: o };
    }
    if (model.includes('nano')) return { input: 0.2, output: 1.25 };
    if (model.includes('mini')) return { input: 0.75, output: 4.5 };
    return { input: 2.5, output: 15 };
  },
  transcribePerMinute: () => Number(env('PRICE_TRANSCRIBE_PER_MIN')) || 0.006,
};

function list(raw: string) {
  return raw
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}
