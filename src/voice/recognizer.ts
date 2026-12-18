// Live captions with the browser's built-in speech recognition. Browsers stop
// recognition after a few seconds of silence, so it is restarted automatically:
// a pause never ends the answer (spec I2).
import { getSpeechRecognition, type SpeechRecognitionLike } from './support';

export interface RecognizerEvents {
  onText: (finalText: string, interim: string) => void;
  onFirstResult?: (at: number) => void;
  onFatal?: (kind: 'blocked' | 'network' | 'unknown', message: string) => void;
}

export class LiveRecognizer {
  private rec: SpeechRecognitionLike | null = null;
  private active = false;
  private finals: string[] = [];
  private sessionFinals: string[] = [];
  private interim = '';
  private gotFirst = false;
  private restarts = 0;
  private errorStreak = 0;
  private fastEnds = 0;
  private lastStart = 0;

  constructor(private events: RecognizerEvents) {}

  get text() {
    return [...this.finals, ...this.sessionFinals, this.interim].join(' ').replace(/\s+/g, ' ').trim();
  }

  start() {
    const SR = getSpeechRecognition();
    if (!SR) return;
    this.active = true;
    this.finals = [];
    this.sessionFinals = [];
    this.interim = '';
    this.gotFirst = false;
    this.restarts = 0;
    this.spawn(SR);
  }

  private spawn(SR: NonNullable<ReturnType<typeof getSpeechRecognition>>) {
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const finals: string[] = [];
      let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals.push(r[0].transcript.trim());
        else interim += r[0].transcript;
      }
      this.sessionFinals = finals;
      this.interim = interim.trim();
      if (!this.gotFirst && (finals.length || this.interim)) {
        this.gotFirst = true;
        this.events.onFirstResult?.(performance.now());
      }
      this.errorStreak = 0;
      this.events.onText([...this.finals, ...this.sessionFinals].join(' ').trim(), this.interim);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.active = false;
        this.events.onFatal?.('blocked', 'Speech recognition is blocked. Allow microphone access and reload.');
      } else if ((e.error === 'network' || e.error === 'audio-capture' || e.error === 'language-not-supported') && ++this.errorStreak > 3) {
        this.active = false;
        this.events.onFatal?.('network', 'The browser’s speech service is unreachable. Your audio is still being recorded.');
      }
      // 'no-speech', 'aborted', short network blips: onend restarts.
    };
    rec.onend = () => {
      // Keep what this session recognized (including an unfinished phrase).
      const carried = [...this.sessionFinals, this.interim].filter(Boolean);
      this.finals.push(...carried);
      this.sessionFinals = [];
      this.interim = '';
      if (!this.active) return;
      this.restarts++;
      const quick = Date.now() - this.lastStart < 1000;
      this.fastEnds = quick ? this.fastEnds + 1 : 0;
      if (this.fastEnds > 10) {
        // The recognizer keeps dying instantly (common on iOS while the mic is held): stop trying.
        this.active = false;
        this.events.onFatal?.('network', 'Live captions aren’t available right now. Your answer is still being recorded and will be transcribed.');
        return;
      }
      const wait = quick ? 300 : 0;
      setTimeout(() => this.active && this.spawn(SR), wait);
    };
    this.rec = rec;
    try {
      this.lastStart = Date.now();
      rec.start();
    } catch {
      /* already started */
    }
  }

  /** Stops listening and returns the full transcript. */
  stop(): string {
    this.active = false;
    const text = this.text;
    try {
      this.rec?.stop();
    } catch {
      /* ignore */
    }
    this.rec = null;
    return text;
  }

  abort() {
    this.active = false;
    try {
      this.rec?.abort();
    } catch {
      /* ignore */
    }
    this.rec = null;
  }
}
