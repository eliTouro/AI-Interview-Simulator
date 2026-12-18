// The interviewer's voice: the browser's built-in speech synthesis.

const PREFERRED = [
  /Microsoft (Andrew|Brian|Ava|Emma|Aria|Jenny|Guy).*(Natural|Online)/i,
  /Google US English/i,
  /Samantha|Ava \(Premium\)|Ava \(Enhanced\)|Zoe|Allison/i,
  /Daniel|Karen|Moira/i,
];

let chosen: SpeechSynthesisVoice | null = null;

export const ttsAvailable = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    const v = speechSynthesis.getVoices();
    if (v.length) return resolve(v);
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1200);
  });
}

async function voice() {
  if (chosen) return chosen;
  const voices = (await loadVoices()).filter((v) => v.lang?.toLowerCase().startsWith('en'));
  for (const re of PREFERRED) {
    const v = voices.find((x) => re.test(x.name));
    if (v) return (chosen = v);
  }
  return (chosen = voices.find((v) => v.lang === 'en-US') ?? voices[0] ?? null);
}

/** Must be called from a click/tap so iOS and Safari allow speech later. */
export function unlockTts() {
  if (!ttsAvailable()) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
    void voice();
  } catch {
    /* ignore */
  }
}

let currentToken = 0;

export function cancelSpeech() {
  currentToken++;
  if (ttsAvailable()) speechSynthesis.cancel();
}

/**
 * Speaks text sentence by sentence (avoids Chrome cutting off long utterances).
 * Resolves when finished or cancelled. Never rejects: if speech fails, the question
 * is still on screen.
 */
export async function speak(text: string, onStart?: () => void): Promise<void> {
  if (!ttsAvailable()) return;
  const token = ++currentToken;
  speechSynthesis.cancel();
  const v = await voice();
  const parts = text.match(/[^.!?]+[.!?]*\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
  let started = false;
  for (const part of parts) {
    if (token !== currentToken) return;
    await new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(part);
      if (v) u.voice = v;
      u.lang = v?.lang ?? 'en-US';
      u.rate = 1.0;
      u.pitch = 1.0;
      const words = part.split(/\s+/).length;
      // Safety net: some browsers never fire `end`.
      const guard = setTimeout(resolve, 2500 + words * 520);
      const finish = () => {
        clearTimeout(guard);
        resolve();
      };
      u.onstart = () => {
        if (!started) {
          started = true;
          onStart?.();
        }
      };
      u.onend = finish;
      u.onerror = finish;
      speechSynthesis.speak(u);
    });
  }
}
