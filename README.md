# Interview Practice: AI Interview Simulator (v1)

Practice a **behavioral job interview out loud**. An AI interviewer asks questions, listens to your spoken answers, follows up on what you actually said, and never cuts you off when you pause to think. After the interview you get a **feedback report**: the top 3 things to fix, a note on every answer with a quote, and four delivery measures. Every interview is saved, so you can reopen it later from History.

Built for MCON 368 from the class's *AI Interview Simulator — v1 Spec*. Problems found in that spec are listed in [`SPEC_ISSUES.md`](SPEC_ISSUES.md).

---

## Using it

1. **Sign in with Google.** On your first visit, read and accept the recording notice.
2. **Set up.** Optionally type the role you're aiming for, pick **Short** (3 questions) or **Standard** (5), and run the **microphone check**. The page shows how many of your 3 daily interviews are left.
3. **Interview.** The interviewer speaks each question and shows it as text. Answer out loud. Pauses never end your turn; click **Done answering** when you're finished. Each answer can run up to 3 minutes (you're warned at 2:30). Expect 1–2 follow-ups per question about something specific you said. Hide or show your live transcript any time.
4. **Report** (ready in about 15–45 seconds):
   - The top 3 fixes, each linked to the answer it's about.
   - Per answer: a short note with a quote from what you said, plus filler words, answer length, rambling and time to start. Anything outside a healthy range is flagged.
   - Your audio and the full transcript.
   - Rate the report from 1 to 5.
5. **History.** Every interview, newest first. Open one to see its report, transcript and audio, or remove it from your list.

**Browsers:** current Chrome, Edge or Safari. A laptop or desktop is best; phones work too (Safari on iPhone, Chrome on Android). Firefox and Brave lack the speech recognition this app needs, and the Setup page says so before you start.

### Measures

| Measure | What it is | Flagged when |
|---|---|---|
| Filler words | "um", "uh", "like" (as filler), "you know", "I mean", "sort of", "kind of", "basically" | More than 5 per minute |
| Answer length | From your first word to the end of the answer | Under 30 s or over 2 min |
| Rambling | The answer repeats a point or never reaches a result (quoted) | The analyzer judges so |
| Time to start | From the end of the question to your first word | Over 10 s |

### Team view

Accounts listed in `TEAM_EMAILS` or `INSTRUCTOR_EMAILS` see a **Team view**:
- Every interview from every user, including failed ones and ones users deleted (marked as deleted).
- Each interview's transcript, audio, report, rating and full AI call log (step, prompt version, model, input, output, response time, estimated cost, error).
- A one-click **JSON export** of all interviews without audio, enough to rerun the analyzer offline.
- A summary: interviews started, completed and failed; average rating; average AI cost per interview (averaged over interviews that made at least one AI call).

Team accounts have no daily cap.

---

## How it works

```
Browser (React)                                   Netlify Function  /api/*            OpenAI
───────────────                                   ───────────────────────            ──────
speechSynthesis ── speaks the question
Web Speech API ─── live captions (hideable)
MediaRecorder ──── records each answer ──upload──▶ save audio ──────────────────────▶ transcription
Web Audio ──────── level meter, first-word timing                                     (keeps "um"/"uh")
"Done answering" ─────────────────────────────────▶ save answer, ask interviewer ───▶ chat model
                                                   ◀── next question / follow-up
Report page ── plan → analyze each question ──────▶ per-question analysis (parallel) ▶ chat model
              (in parallel) → finalize             measures + top 3 fixes
                                                   Netlify Blobs: users, interviews,
                                                   transcripts, audio, AI logs
```

- **Frontend:** Vite, React 19, TypeScript, Tailwind CSS v4, Motion, Lucide icons. Dark and light themes, responsive down to phone size, keyboard and screen-reader friendly.
- **Backend:** a single Netlify Function (`netlify/functions/api.mts`) with a small router. **Every feature is a JSON endpoint**, so the app can be tested without the UI (see the API table below).
- **Storage:** Netlify Blobs, private by default. Audio is served only through `/api/.../audio/:turn` after an owner or staff check, with `cache-control: private, no-store`.
- **Auth:** the Google Identity Services button gives the browser a Google ID token. The server verifies it against Google's public keys and sets its own signed, HttpOnly session cookie. Only the Google **Client ID** is needed, which is public; there's no client secret.
- **AI:** the OpenAI API, with structured outputs validated by Zod.
  - The interviewer runs on a fast model at low reasoning effort, so it replies in a few seconds.
  - The analyzer runs once per question, in parallel, plus one call for the top 3 fixes.
  - Answer audio is transcribed with a prompt that keeps filler words. The browser's live captions drop them.
  - Every call is logged with its prompt version, model, input, output, timing, estimated cost and any error.
- **Measures** are computed on the server from the saved transcript and timings (`netlify/lib/measures.ts`). Unambiguous fillers are counted exactly. "Like", "sort of" and "kind of" are judged in context by the analyzer.
- **Failures:**
  - An AI error is retried once. A second error saves the interview as *failed*, which doesn't count toward the cap. Only the server's own AI log can mark an interview failed.
  - A lost connection waits and retries instead of failing.
  - Closing the tab marks the interview *ended early*, and so do 10 minutes of inactivity.
  - If the report fails, the page shows a Retry button.
  - An empty answer asks you to answer again.

### Project layout

```
src/
  pages/        Landing, Welcome (notice), Setup, Interview, Report, History, Team, Help
  components/   Layout, UI kit, visuals (interviewer portrait, audio waves), Google sign-in
  voice/        mic + level meter + onset detector, live recognizer, recorder, text-to-speech, browser support
  lib/          API client, session, toasts, formatting
netlify/
  functions/api.mts   all HTTP routes
  lib/                auth, AI calls, prompts, measures, storage, time zone, mock AI for local tests
shared/types.ts       types and constants shared by browser and server (thresholds, limits)
tests/                end-to-end test of acceptance checks 1–13 and the failure paths (Playwright)
```

### API

All routes are under `/api` and use the session cookie. Errors are `{ "error": "...", "code": "..." }`.

| Method & path | What it does |
|---|---|
| `GET /config` | Public settings (Google Client ID, daily cap) |
| `POST /auth/google` · `POST /auth/logout` | Sign in with a Google ID token · sign out |
| `GET /me` · `POST /me/accept-notice` | Current user and today's quota · accept the recording notice |
| `GET /interviews` · `POST /interviews` | Your History · start an interview (429 at the daily cap) |
| `GET /interviews/:id` · `DELETE /interviews/:id` | One interview with transcript and report · soft delete |
| `POST /interviews/:id/next` | Save an answer and get the next question or follow-up |
| `POST /interviews/:id/turns/:turn/audio` | Upload an answer's audio, which also transcribes it |
| `POST /interviews/:id/end` · `POST /interviews/:id/fail` | End early · record a failure (only after a logged AI error) |
| `GET /interviews/:id/report/plan` · `POST …/report/block/:q` · `POST …/report/finalize` | Build the report step by step |
| `POST /interviews/:id/rating` | Rate the report (1–5 and an optional comment) |
| `GET /interviews/:id/audio/:turn` | Play an answer's audio (owner or staff only) |
| `GET /interviews/:id/logs` · `GET /team/interviews` · `GET /team/export?offset=0&limit=10` | Staff only: AI call log, all interviews with summary, JSON export (paged; the Export button joins the pages into one file) |

---

## Configuration

Set these in **Netlify → Site configuration → Environment variables**. Never commit them. `.env.example` lists them all.

| Variable | Required | Purpose |
|---|---|---|
| `OPENAI_API_KEY` | yes | OpenAI API key (server only) |
| `GOOGLE_CLIENT_ID` | yes | OAuth 2.0 Web client ID from Google Cloud |
| `SESSION_SECRET` | yes | Long random string used to sign session cookies (`openssl rand -base64 48`) |
| `TEAM_EMAILS` | no | Comma-separated emails with Team access |
| `INSTRUCTOR_EMAILS` | no | Comma-separated emails with Instructor access |
| `INTERVIEWER_MODEL` | no | Default `gpt-5.4-mini` |
| `ANALYZER_MODEL` | no | Default `gpt-5.4-mini` |
| `TRANSCRIBE_MODEL` | no | Default `gpt-transcribe` |
| `APP_TIME_ZONE` | no | Time zone for the daily cap. Default `America/New_York` |
| `FUNCTION_TIMEOUT_SECONDS` | no | Your Netlify function time limit (default `10`). AI calls are timed to finish inside it; raise this only if your plan allows longer functions |
| `PRICE_<MODEL>` | no | Cost estimate override, `input,output` USD per 1M tokens, e.g. `PRICE_GPT_5_4_MINI=0.75,4.5` |
| `PRICE_TRANSCRIBE_PER_MIN` | no | Transcription cost estimate per audio minute. Default `0.006` |

Roles are re-read on every request, so changing who is Team or Instructor needs no code change: edit `TEAM_EMAILS` or `INSTRUCTOR_EMAILS` in Netlify, then trigger a redeploy (Deploys → Trigger deploy) so the functions pick up the new values.

> **Spend protection:** any Google account can sign in (spec A2). The per-account cap is 3 interviews a day, but also set a monthly budget on the OpenAI project as a backstop.

---

## Running locally

Requires Node 20+ and the Netlify CLI (`npm i -g netlify-cli`).

```bash
npm install
```

Create `.env` (gitignored). For a fully offline run with fake AI and a fake sign-in:

```bash
SESSION_SECRET=<any long random string>
MOCK_AI=1          # canned interviewer and analyzer, no OpenAI calls
DEV_AUTH=1         # email-only sign-in form
TEAM_EMAILS=team@example.com
```

```bash
npm run dev        # http://localhost:8888 (Vite and the functions together)
```

`MOCK_AI` and `DEV_AUTH` work **only under `netlify dev`**. The deployed site refuses them. For real AI locally, set `OPENAI_API_KEY` and `GOOGLE_CLIENT_ID` instead, and add `http://localhost:8888` to the OAuth client's JavaScript origins.

### Tests

With `npm run dev` running in mock mode:

```bash
QUICK=1 node tests/e2e.cjs http://localhost:8888 ./screenshots
```

The test drives Chromium with a fake microphone and fake speech services. It runs the spec's acceptance checks 1–13 plus the failure paths (AI failure with retry, nothing transcribed, mic blocked) on desktop and phone sizes, and saves screenshots. Leave out `QUICK=1` to include the real 15-second silence in check 3. For check 14 (no keys in the page source or repository):

```bash
npm run build && grep -rEn "sk-[A-Za-z0-9_-]{20,}|OPENAI_API_KEY=|SESSION_SECRET=" dist src netlify shared || echo "no keys found"
```

---

## Deploying

1. **Google Cloud Console** → APIs & Services:
   - Create an **OAuth client ID** of type *Web application*.
   - Authorized JavaScript origins: `https://interview.eliweiss.me`, `https://<your-site>.netlify.app`, `http://localhost:8888`. No redirect URIs are needed.
   - On the OAuth consent screen, set the user type to *External* and click **Publish app**. Otherwise only listed test users can sign in.
2. **Netlify:**
   - Add new site → import this GitHub repo. The build settings come from `netlify.toml`: `npm run build`, publish `dist`.
   - Add the environment variables above, then deploy.
3. **Custom domain:**
   - In Netlify → Domain management, add `interview.eliweiss.me`.
   - At your DNS provider, add a `CNAME` record from `interview` to `<your-site>.netlify.app`.
   - Netlify provisions HTTPS automatically. `netlify.toml` also sends HSTS and other security headers.
4. Open the site in Chrome. Sign in, run a Short interview, and check that the report arrives.

## Privacy

- Recordings and transcripts are stored in this site's private Netlify Blobs store and sent only to OpenAI for processing. Live captions come from your browser's built-in speech service.
- The owner, the project team and the instructor can see them; no one else can, by any link.
- Deleting an interview hides it from your History. The team keeps its copy, as the recording notice says.
- No key or secret is in the browser or the repository. All traffic is HTTPS.
- The landing page has a short privacy section for visitors who haven't signed in. The full guide (`/help`) is for signed-in users.
