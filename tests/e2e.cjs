// End-to-end test of the main flows against `netlify dev` with MOCK_AI=1 and DEV_AUTH=1.
// Usage: node tests/e2e.cjs [baseUrl] [screenshotDir]
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');

const BASE = process.argv[2] || 'http://localhost:8888';
const SHOTS = process.argv[3] || path.join(__dirname, '..', 'test-results', 'shots');
const QUICK = process.env.QUICK === '1';
fs.mkdirSync(SHOTS, { recursive: true });
const FAKES = fs.readFileSync(path.join(__dirname, 'fakes.js'), 'utf8');
const results = [];
const run = Date.now().toString(36);

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1360, height: 900 },
    permissions: ['microphone'],
    colorScheme: 'dark',
    ...opts.context,
  });
  if (opts.blockMic) await ctx.addInitScript('window.__blockMic = true');
  await ctx.addInitScript(FAKES);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('  [pageerror]', e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && console.log('  [console.error]', m.text()));
  return { ctx, page };
}

const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
const viewShot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

async function signIn(page, email) {
  await page.goto(BASE + '/setup');
  await page.getByTestId('dev-email').fill(email);
  await page.getByTestId('dev-signin').click();
  await page.getByText('Sign in to continue').waitFor({ state: 'detached' });
}

async function acceptNotice(page) {
  await page.getByTestId('notice-checkbox').check();
  await page.getByTestId('accept-notice').click();
  await page.getByText('Set up your practice interview').waitFor();
}

async function say(page, text) {
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate((t) => window.__say(t), text)) return;
    await page.waitForTimeout(100);
  }
  throw new Error('recognizer never became active');
}

async function micCheck(page) {
  await page.getByTestId('mic-test').click();
  await page.waitForTimeout(300);
  await say(page, "I'm ready for my interview");
  await page.getByText('Your voice is coming through clearly').waitFor({ timeout: 5000 });
}

async function waitListening(page) {
  await page.getByTestId('phase').getByText('Your turn').waitFor({ timeout: 15000 });
}

async function answer(page, text) {
  await waitListening(page);
  const q = await page.getByTestId('question').innerText();
  await say(page, text);
  await page.waitForTimeout(200);
  await page.getByTestId('done-answering').click();
  return q;
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  try {
    // ---------------- 1. Signed out: protected pages show sign-in only
    {
      const { ctx, page } = await newPage(browser);
      await page.goto(BASE + '/');
      await page.waitForLoadState('networkidle');
      await shot(page, '01-landing');
      for (const p of ['/setup', '/history', '/team']) {
        await page.goto(BASE + p);
        await page.getByText('Sign in to continue').waitFor();
        const leaked = await page.getByText('Set up your practice interview').count();
        check(`Check 1: signed out ${p} shows sign-in only`, leaked === 0);
      }
      await shot(page, '02-signin');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(BASE + '/');
      await shot(page, 'm01-landing');
      await ctx.close();
    }

    // ---------------- 2. New user: notice, setup, full Short interview
    const user = `carol-${run}@example.com`;
    let interviewUrl = '';
    {
      const { ctx, page } = await newPage(browser);
      await signIn(page, user);
      await page.getByText('One quick notice').waitFor();
      await shot(page, '03-notice');
      check('Check 2: first sign-in shows notice before Setup', (await page.getByText('Set up your practice interview').count()) === 0);
      await acceptNotice(page);
      await shot(page, '04-setup');
      check('Start disabled before mic check', await page.getByTestId('start-interview').isDisabled());
      await micCheck(page);
      await page.fill('#role', 'Software engineering intern');
      await shot(page, '05-setup-ready');
      await page.getByTestId('start-interview').click();
      await page.waitForURL(/\/interview\//);
      interviewUrl = page.url();

      // Q1: specific number + 15s pause mid-answer (checks 3 and 4)
      await waitListening(page);
      await shot(page, '06-interview-listening');
      await say(page, 'At my internship I led 3 sprints with my teammate Dana.');
      if (!QUICK) await page.waitForTimeout(15000);
      const stillListening = (await page.getByTestId('phase').innerText()).includes('Your turn');
      await say(page, 'Then we shipped the release two days early.');
      await page.waitForTimeout(300);
      const live = await page.getByTestId('live-transcript').innerText();
      check('Check 3: 15s silence does not end the turn', stillListening && /Dana/.test(live) && /two days early/.test(live), live.slice(0, 120));
      await shot(page, '07-interview-transcript');
      await page.getByTestId('done-answering').click();
      await waitListening(page);
      const fu = await page.getByTestId('question').innerText();
      check('Check 4: follow-up refers to something specific', /3|Dana/.test(fu), fu);

      // Toggle transcript off (I5)
      await page.getByRole('switch').click();
      check('Live transcript can be hidden', (await page.getByTestId('live-transcript').count()) === 0);
      await page.getByRole('switch').click();

      // Filler test: "um" five times in one answer (check 6)
      await say(page, 'Um, so I um talked to the team, um, and um we agreed, um, to split the backend work and it went well overall for everyone involved there.');
      await page.waitForTimeout(200);
      await page.getByTestId('done-answering').click();

      // Remaining turns until the closing line
      for (let i = 0; i < 12; i++) {
        const r = await Promise.race([
          page.waitForURL(/\/interviews\//, { timeout: 20000 }).then(() => 'report'),
          waitListening(page).then(() => 'listen'),
        ]);
        if (r === 'report') break;
        await say(page, 'I took ownership of the problem, set a clear plan with my manager Priya, and we reduced bugs by 40 percent within a month, which the team kept using afterwards.');
        await page.waitForTimeout(150);
        await page.getByTestId('done-answering').click();
      }
      await page.waitForURL(/\/interviews\//, { timeout: 30000 });
      const t0 = Date.now();
      await shot(page, '08-report-generating');
      await page.getByTestId('fixes').waitFor({ timeout: 60000 });
      const secs = (Date.now() - t0) / 1000;
      const fixes = await page.getByTestId('fixes').locator('li').count();
      const cards = await page.getByTestId('answer-card').count();
      const quotes = await page.getByTestId('answer-card').locator('blockquote').count();
      check('Check 5: report within 60s with 3 fixes, a quoted note and measures per answer', fixes === 3 && cards > 0 && quotes === cards, `${secs}s, ${cards} answers, ${fixes} fixes`);
      const fillerCard = page.getByTestId('answer-card').filter({ hasText: '“um” ×' }).first();
      const fillerTxt = (await fillerCard.count()) ? await fillerCard.innerText() : '';
      const um = Number((fillerTxt.match(/“um” ×(\d+)/) || [])[1] || 0);
      check('Check 6: five "um"s counted as 4–6', um >= 4 && um <= 6, `um=${um}`);
      await shot(page, '09-report');
      await page.getByTestId('save-rating').waitFor();
      await page.getByRole('radio', { name: /^4/ }).click();
      await page.fill('textarea', 'Helpful fixes!');
      await page.getByTestId('save-rating').click();
      await page.getByText('Your rating was saved').waitFor();
      const reportId = page.url().split('/interviews/')[1].split(/[?#]/)[0];
      const saved = await page.evaluate(async (id) => (await (await fetch(`/api/interviews/${id}`)).json()).interview.rating, reportId);
      check('F5: rating saved', saved?.score === 4 && saved?.comment === 'Helpful fixes!', JSON.stringify(saved));
      const fixesBefore = await page.getByTestId('fixes').innerText();
      await page.getByRole('tab', { name: /Transcript/ }).click();
      await shot(page, '10-transcript-tab');
      const audios = await page.locator('audio').count();
      check('H2: transcript tab has audio per answer', audios > 0, `${audios} players`);

      // Mobile report view
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('tab', { name: /Report/ }).click();
      await shot(page, 'm02-report');
      await page.setViewportSize({ width: 1360, height: 900 });

      // ---------------- Check 8: sign out / in, open from History
      await page.getByLabel('Account menu').click();
      await page.getByRole('menuitem', { name: 'Sign out' }).click();
      await page.getByText('Sign in to continue').waitFor();
      await signIn(page, user);
      await page.goto(BASE + '/history');
      await page.getByTestId('history-list').waitFor();
      await shot(page, '11-history');
      await page.getByTestId('history-list').locator('a').first().click();
      await page.getByTestId('fixes').waitFor();
      const fixesAfter = await page.getByTestId('fixes').innerText();
      const audioOk = await page.evaluate(async () => {
        const a = document.querySelector('audio');
        if (!a) return 'no-audio-element';
        const r = await fetch(a.src);
        return r.ok && (r.headers.get('content-type') || '').startsWith('audio') ? 'ok' : `bad ${r.status}`;
      });
      await page.getByRole('tab', { name: /Transcript/ }).click();
      const audioOk2 = await page.evaluate(async () => {
        const a = document.querySelector('audio');
        if (!a) return 'no-audio-element';
        const r = await fetch(a.src);
        return r.ok && (r.headers.get('content-type') || '').startsWith('audio') ? 'ok' : `bad ${r.status}`;
      });
      const transcriptTxt = await page.getByTestId('full-transcript').innerText();
      check(
        'Check 8: reopened from History with transcript, audio, report (unchanged)',
        audioOk2 === 'ok' && fixesAfter === fixesBefore && /Dana/.test(transcriptTxt),
        `${audioOk}/${audioOk2}, report ${fixesAfter === fixesBefore ? 'unchanged' : 'CHANGED'}`,
      );

      // ---------------- Check 10: another user can't open it
      const other = await newPage(browser);
      await signIn(other.page, `dave-${run}@example.com`);
      await acceptNotice(other.page);
      await other.page.goto(interviewUrl.replace('/interview/', '/interviews/'));
      await other.page.getByText('Interview not found').waitFor();
      const apiStatus = await other.page.evaluate(async (u) => (await fetch(`/api/interviews/${u.split('/').pop()}`)).status, interviewUrl);
      check('Check 10: second user sees no content', (await other.page.getByTestId('fixes').count()) === 0 && apiStatus === 404, `API ${apiStatus}`);
      // Give the second user an interview of their own, for Check 11.
      await other.page.evaluate(() => fetch('/api/interviews', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ length: 'short', targetRole: 'Second user' }) }));
      await shot(other.page, '12-other-user-404');
      await other.ctx.close();

      // ---------------- Check 7: end after one answer
      await page.goto(BASE + '/setup');
      await micCheck(page);
      await page.getByTestId('start-interview').click();
      await answer(page, 'I organized a hackathon for 60 students and we raised 2000 dollars for charity.');
      await waitListening(page);
      await page.getByTestId('end-interview').click();
      await shot(page, '13-end-dialog');
      await page.getByTestId('confirm-end').click();
      await page.getByTestId('fixes').waitFor({ timeout: 60000 });
      const n = await page.getByTestId('answer-card').count();
      check('Check 7: ended after one answer still gets a report', n === 1, `${n} answer cards`);

      // ---------------- Check 9: daily cap. Third interview: fail it via AI error (doesn't count)
      await page.goto(BASE + '/setup');
      await micCheck(page);
      await page.getByTestId('start-interview').click();
      await answer(page, 'This answer triggers an AI failure [[fail]] for the test.');
      await page.getByText('The interview couldn’t continue').waitFor({ timeout: 20000 });
      await shot(page, '14-ai-failure');
      const failedId = page.url().split('/interview/')[1];
      const failedIv = await page.evaluate(async (id) => (await (await fetch(`/api/interviews/${id}`)).json()).interview, failedId);
      const failLogs = await page.evaluate(async (id) => (await fetch(`/api/interviews/${id}/logs`)).status, failedId);
      check('AI failure: retried, then saved as failed', failedIv.status === 'failed' && !!failedIv.turns[0].answer, `status ${failedIv.status}, answer kept: ${!!failedIv.turns[0].answer} (logs ${failLogs} for non-staff)`);
      await page.goto(BASE + '/setup');
      await page.getByText(/2 of 3|1 of 3/).first().waitFor();
      const quotaTxt = await page.getByTestId('quota').innerText();
      check('Failed interview does not count toward the cap', /1 of 3/.test(quotaTxt), quotaTxt);
      // Use the last one
      await micCheck(page);
      await page.getByTestId('start-interview').click();
      await waitListening(page);
      // Empty answer: Done with no words → asked to repeat (failure case)
      const qBefore = await page.getByTestId('question').innerText();
      await page.getByTestId('done-answering').click();
      await page.getByText('We didn’t catch any words').waitFor({ timeout: 15000 });
      await shot(page, '15-empty-answer');
      const qAfter = await page.getByTestId('question').innerText();
      check('Nothing transcribed: asked to repeat, same question', qAfter === qBefore);
      await page.getByTestId('answer-again').click();
      await answer(page, 'I resolved a scheduling conflict between two clubs by proposing alternating weeks.');
      await waitListening(page);
      await page.getByTestId('end-interview').click();
      await page.getByTestId('confirm-end').click();
      await page.waitForURL(/\/interviews\//);
      await page.goto(BASE + '/setup');
      await page.getByText('You’ve used all of today’s interviews').waitFor();
      const disabled = await page.getByTestId('start-interview').isDisabled();
      const resetShown = (await page.getByText(/You can start another (today|tomorrow) at/).count()) > 0;
      check('Check 9: 4th interview disabled with reset time', disabled && resetShown);
      await shot(page, '16-cap');

      // ---------------- Check 13: delete
      await page.goto(BASE + '/history');
      await page.getByTestId('history-list').waitFor();
      const before = await page.getByTestId('history-list').locator('li').count();
      await page.getByTestId('delete-interview').first().click();
      await shot(page, '17-delete-dialog');
      await page.getByTestId('confirm-delete').click();
      await page.waitForTimeout(500);
      const after = await page.getByTestId('history-list').locator('li').count();
      check('Check 13a: deleted interview gone from History', after === before - 1, `${before} → ${after}`);
      await ctx.close();
    }

    // ---------------- Check 11 + 13b: team view
    {
      const { ctx, page } = await newPage(browser);
      await signIn(page, 'team@example.com');
      if (await page.getByTestId('notice-checkbox').count()) await acceptNotice(page);
      await page.goto(BASE + '/team');
      await page.getByTestId('team-summary').waitFor();
      await shot(page, '18-team');
      const list = await page.getByTestId('team-list').innerText();
      check('Check 11: team sees both users', list.includes(user) && list.includes(`dave-${run}`));
      check('Check 13b: deleted interview visible and marked in Team view', /Deleted by user/.test(list));
      const dl = await Promise.all([page.waitForEvent('download'), page.getByTestId('export').click()]);
      const file = await dl[0].path();
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      check('Check 11: export downloads', Array.isArray(data.interviews) && data.interviews.length > 0, `${data.interviews.length} interviews`);
      await page.getByTestId('team-list').locator('a').filter({ hasText: user }).filter({ hasText: 'Completed' }).first().click();
      await page.getByTestId('ai-logs').getByText(/question|follow-up/i).first().waitFor();
      const logsTxt = await page.getByTestId('ai-logs').innerText();
      check('Check 11: AI call logs visible', /question/i.test(logsTxt) && /follow-up/i.test(logsTxt) && /transcription/i.test(logsTxt) && /report/i.test(logsTxt));
      await shot(page, '19-team-interview');
      await ctx.close();
    }

    // ---------------- Check 12: mic blocked
    {
      const { ctx, page } = await newPage(browser, { blockMic: true });
      await signIn(page, `erin-${run}@example.com`);
      await acceptNotice(page);
      await page.getByTestId('mic-test').click();
      await page.getByTestId('mic-error').waitFor();
      const instr = await page.getByTestId('mic-error').innerText();
      check('Check 12: blocked mic shows how to enable it; Start stays disabled', /To turn it on/.test(instr) && (await page.getByTestId('start-interview').isDisabled()));
      await shot(page, '20-mic-blocked');
      await page.setViewportSize({ width: 390, height: 844 });
      await shot(page, 'm03-setup-mic-blocked');
      await ctx.close();
    }

    // ---------------- Mobile interview screen
    {
      const { ctx, page } = await newPage(browser, { context: { ...devices['iPhone 13'], permissions: ['microphone'] } });
      await signIn(page, `team@example.com`);
      await page.goto(BASE + '/setup');
      await micCheck(page);
      await shot(page, 'm04-setup');
      await page.getByTestId('start-interview').click();
      await waitListening(page);
      await say(page, 'On my phone I can still answer the question clearly.');
      await shot(page, 'm05-interview');
      await viewShot(page, 'm05b-interview-viewport');
      await page.getByTestId('end-interview').click();
      await page.getByTestId('confirm-end').click();
      await page.getByTestId('fixes').waitFor({ timeout: 60000 });
      await shot(page, 'm06-report');
      await page.evaluate(() => window.scrollTo(0, 0));
      await viewShot(page, 'm06b-report-viewport');
      await page.goto(BASE + '/history');
      await shot(page, 'm07-history');
      await ctx.close();
    }
  } catch (e) {
    check('Unexpected error', false, e.message.split('\n')[0]);
    for (const c of browser.contexts()) for (const pg of c.pages()) await pg.screenshot({ path: path.join(SHOTS, 'error-' + Date.now() + '.png') }).catch(() => {});
  } finally {
    await browser.close();
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
