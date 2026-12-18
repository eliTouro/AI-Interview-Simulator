# Spec issues: AI Interview Simulator v1

This file lists items in the **AI Interview Simulator — v1 Spec** (Dec 8, 2026) that contradict each other, are wrong or implausible as written, or read like artifacts of AI-generated text. Each entry quotes the spec, explains the problem, and says what this build does about it. Where it helps, the earlier **MVP Spec** (Dec 3, 2026, Ari) is quoted for comparison.

Entries are grouped by kind and ordered roughly by how much they matter.

---

## A. Requirements that contradict each other

### 1. "Only Done answering ends a turn", but the turn also ends at 3:00
> **I2.** "A turn ends only when the user clicks Done answering. A pause never ends it."
> **I6.** "An answer may run 3 minutes. The user is warned at 2:30, and the turn ends at 3:00."
> **Screens:** "the turn ends only on Done answering."

Two ways to end a turn can't both be the *only* way.

**What we did:** Done answering is the normal way to end a turn. At 3:00 the turn ends on its own, and the answer is saved with `endedBy: "time_limit"` so the analyzer and Team view can tell the two apart. A pause never ends a turn: the live recognizer restarts itself after silence (acceptance check 3).

### 2. Answer length is "first word to Done answering", but a 3:00 answer has no Done
> **Measure, Answer length:** "Time from the user's first word to Done answering."

When I6 cuts the answer off, or the user clicks End interview mid-answer, nobody clicks Done.

**What we did:** We measure from the first word to whatever ended the turn (Done, the 3:00 limit, or End interview).

### 3. Long answers are flagged at 2:00 but allowed for 3:00, and the warning comes at 2:30
> **Measure, Answer length:** "Flagged when … over 2 minutes."
> **I6.** "An answer may run 3 minutes. The user is warned at 2:30."

From 2:00 to 2:30 the user is already "too long" and hasn't been told. The 2:30 warning is about the hard cutoff, not about good length, so the two thresholds work against each other.

**What we did:** Both rules are implemented as written. The Setup page and the report say "aim for 30 seconds to 2 minutes", and the Help page lists the 2-minute flag, so the user knows the target before they start. The 3 minutes are counted from the first word, the same way answer length is.

### 4. The report "ends with" the top 3 fixes, but also "leads with" them
> **F4.** "The report **ends** with the top 3 things to fix."
> **Screens:** "The report **leads** with the three fixes."

**What we did:** The fixes lead the report. That matches the Screens section and the MVP wireframe, and it's the more useful order. Each fix links down to the answer it points to.

### 5. "Delete" that deletes nothing
> **H3.** "It disappears from that user's History, but nothing is erased."
> **Screens:** "Delete only removes an interview from this list."

The button is called Delete, but it's really "hide from me". Users reasonably expect Delete to erase data. The spec also gives no way to actually erase a recording, which a real product would likely need for privacy law.

**What we did:** Soft delete, as specified. The confirmation dialog and the first-sign-in notice both say plainly that the team keeps a copy, so the label doesn't mislead anyone.

### 6. "Not shared with anyone" vs "the team and instructor listen to them"
> **P4.** "Recordings and transcripts go only to the AI services that process them. They are not shared or used for anything else."
> **A4 / T1.** "the team and the instructor can read and hear them to improve the product" … "can list every user's interviews … and open any of them: transcript, audio."

P4 says recordings go *only* to AI services. T1 sends them to people, and "to improve the product" is a use beyond processing.

**What we did:** The notice the user must accept (A4) says exactly who can see and hear recordings. P4 is read as "no third parties beyond the AI services, the team and the instructor". The privacy section of the Help page lists every destination, including the browser's own speech service (see #13).

### 7. "Supported: laptop or desktop" vs a class rubric that grades phones
> **Failure cases:** "Supported: current Chrome, Edge and Safari on a laptop or desktop."

The course rubric scores "works on a phone as well as a laptop". The spec rules phones out.

**What we did:** The whole app is responsive and works on phones (Chrome on Android, Safari on iOS). On a phone, the Setup page notes that a laptop with Chrome, Edge or Safari gives the most reliable speech recognition. Unsupported browsers (for example Firefox, which has no speech recognition) get a clear message on Setup, before the interview starts.

### 8. I4's 5-second promise vs "retry once"
> **I4.** "The interviewer starts speaking within 5 seconds of Done answering."
> **AI service error or timeout:** "Tell the user in plain words and retry once."

A call that times out and is retried can't fit in 5 seconds, so the two rules conflict on the bad path.

**What we did:** The interviewer runs on a fast model at low reasoning effort with a 6-second timeout, and the next question is requested in parallel with the audio upload, not after it (except when the live captions caught nothing, when the server transcript is needed first to rule out an empty answer). On an error the screen says so in plain words and retries once, after 0.4 s. A retry can't fit in 5 seconds, so on that path I4 is not met. If that also fails, the interview is saved as *failed* and doesn't count toward the cap.

### 9. The A5 roles: "Team" and "Instructor" are the same role
> **A5.** "There are three roles. … Team and Instructor accounts also see every interview (Team view) and are exempt from the daily cap."

Nothing in the spec gives Team and Instructor different permissions, so there are really two roles. A distinction with no effect is a typical generated-text artifact.

**What we did:** Both roles exist and are set by two separate email lists (`TEAM_EMAILS`, `INSTRUCTOR_EMAILS`), so they can be told apart later. For now they have identical access.

---

## B. Requirements that are implausible or under-specified

### 10. Acceptance check 6 assumes the transcript keeps "um"
> **Check 6.** "Say 'um' five times in one answer → The filler count for that answer is 4, 5 or 6."

Browser speech recognition (Chrome, Safari) and many transcription models **strip disfluencies** by design. Counting "um" from the browser's live transcript usually gives 0. The spec never says which transcript the measures use.

**What we did:** Each answer's recorded audio is also transcribed by OpenAI with a prompt that tells it to keep filler words, and that transcript is the one the measures use. If server transcription fails, the browser transcript is the fallback, and the record notes which source was used.

### 11. "like (as filler)" needs judgment, not counting
> **Filler words:** "Count of 'um', 'uh', 'like' (as filler), 'you know', 'I mean', 'sort of', 'kind of', 'basically'."

"I *like* Python", "a *kind of* database" and "*sort of* thing" aren't fillers. A count can't tell them apart.

**What we did:** Unambiguous fillers (um, uh, you know, I mean, basically) are counted exactly with patterns. "Like", "sort of" and "kind of" are counted by the analyzer, which reads them in context. The report shows a per-word breakdown.

### 12. Calendar-day cap with no time zone
> **A3.** "Each account may start at most 3 interviews per calendar day."

The spec doesn't say whose calendar. A server in UTC would reset at 7 or 8 pm Eastern.

**What we did:** Days are counted in `America/New_York` (the class's time zone; you can change it with `APP_TIME_ZONE`). The reset time is shown in the user's own local time, for example "Resets at 12:00 AM".

### 13. "Nothing lives only in the browser"
> **D1.** "Everything in the table below is saved in a database, and the audio in file storage. Nothing lives only in the browser."

As written, this can't be done: an answer in progress, the mic check and the live captions exist only in the browser until the turn ends. The failure table admits this: "Answers **already given** stay saved." Live captions also come from the browser's speech service (Google for Chrome, Apple for Safari), which isn't one of "the AI services" the spec has in mind.

**What we did:** Everything in the table is saved at every turn boundary. Audio and the transcript are uploaded as soon as the user clicks Done. If the tab closes mid-answer, the answers already given are kept and the interview shows as *ended early*. The Help page's privacy section names the browser speech service.

### 14. The Interview record has no "in progress" status
> **Interview record:** "status (completed, ended early, failed)."

A live interview is none of those. Without an in-progress state the server can't tell an interview that's still running from one whose tab was closed.

**What we did:** We added `in_progress`. When the tab closes, the page tells the server right away and the interview is marked `ended_early`. As a fallback, an interview left in progress with no activity for 10 minutes is marked the same way, which covers "Connection lost or tab closed".

### 15. "Report within 60 seconds" for an interview whose tab was closed
> **F1.** "The report appears within 60 seconds of the interview ending."
> **Connection lost or tab closed:** "The interview appears in History as ended early."

When the tab is closed, nobody is there to see a report, and the spec doesn't say what produces it.

**What we did:** The report is built when the interview ends normally. For an interview that ended early, it's built the first time the user opens it from History. Either way it follows I7 ("ended early still gets a report on the answers given").

### 16. The problem is pauses, but the only pause measure is time to start
> **Problem:** "Today's AI voice modes cut you off when you pause to think."
> **MVP:** "long pauses before answering" … "feedback on pacing."

v1 keeps a single pause measure, "Time to start", and drops anything about pauses *within* an answer or pacing, even though the problem statement is about pauses.

**What we did:** Implemented as specified (time to start, flagged over 10 s). The saved timings and audio are enough to add a mid-answer pause measure later (D2).

### 17. "Time from the end of the question" is not directly observable
> **Measure, Time to start:** "Time from the end of the question to the user's first word."

The browser doesn't report reliably when speech synthesis finishes (Safari's `onend` is known to misfire), and speech recognizers report words late, sometimes by a second or more.

**What we did:** The question "ends" when speech synthesis finishes, or earlier if the user clicks "Start answering now". The first word is detected from the microphone level, cross-checked against the first recognized words.

### 18. "Exactly 3 fixes, each pointing to a specific answer", even after one answer
> **F4** and **Check 5:** "exactly 3 fixes." **Check 7:** "End the interview after one answer → A report appears for that one answer."

After one short answer, all three "top" fixes have to point at the same answer, which can make the third one feel forced.

**What we did:** Always exactly 3 fixes. When there are fewer answers, the analyzer is told to give three *different* kinds of fix (content, structure, delivery) rather than three versions of one.

### 19. Voice-only with no alternative
> **I2.** "Answers are by voice only. There is no typed answer."

This shuts out users who can't speak or can't use a microphone, and the spec has no accessibility note at all.

**What we did:** Kept voice-only, as specified. Every control works from the keyboard and has a screen-reader label, the live captions help hard-of-hearing users, and the interviewer's question is always shown as text.

### 20. "Average AI cost" that the APIs don't report
> **T3.** "the average AI cost per interview."

OpenAI returns token counts, not dollars, and browser speech is free, so any "cost" is an estimate.

**What we did:** Cost is estimated from token usage and per-model prices (which you can override with `PRICE_<MODEL>`), plus audio minutes for transcription. Team view labels it an estimate.

---

## C. Artifacts and leftovers

### 21. Placeholder author
> "Dec 8, 2026 · **@Someone**"

An unfilled mention placeholder, so the spec has no real owner.

### 22. "Based on the MVP spec" while reversing its main decisions
> "Based on the MVP spec by Ari Gross and Avi Maltz."

The MVP put "Login, saved interviews, and a history page" **out of scope**, said "Nothing has to be saved", and protected credits with "a shared class passcode". v1 requires Google login, saves everything, adds History and Team view, and says "There is no passcode." That may be the professor's call (the MVP left it open), but "based on" hides that the architecture changed completely.

### 23. Credit protection dropped
> **A2.** "Any Google account may sign in. Classmates and peer reviewers need no invitation."

The MVP's "Credit protection … so outsiders can't use up the AI credits" is gone. Anyone on the internet can sign in, and the per-account cap doesn't stop someone with several Google accounts.

**What we did:** Per-account cap as specified, and staff are exempt. The README recommends a monthly spend limit on the OpenAI project as the real backstop.

### 24. The "testable back end" course requirement silently dropped
> **MVP:** "Testable back end — Course requirement: every feature can also be reached through an API, so it can be tested without the UI."

v1 doesn't mention it, even though the MVP calls it a *course* requirement.

**What we did:** Every feature goes through a JSON API under `/api/*`, documented in the README, and the repository includes an end-to-end test (`tests/e2e.cjs`) that runs acceptance checks 1–13 and the failure paths against a mock AI. Check 14 is a one-line search, given in the README.

### 25. "Rambling" is a verdict, not a measure
> **Measure, Rambling:** "The answer repeats a point or never reaches a result." **Flagged when:** "The analyzer judges so, and quotes where."

The other three are numbers with thresholds. Rambling is defined by its own flag, so the "measure" and the "flagged when" columns say the same thing.

**What we did:** Rambling is a yes/no with a quote showing where. It's shown next to the three numeric measures and kept visually distinct from them.
