// Browser capability checks. Spec: supported = current Chrome, Edge and Safari.

export type BrowserName = 'chrome' | 'edge' | 'safari' | 'firefox' | 'brave' | 'other';

export function browserName(): BrowserName {
  const ua = navigator.userAgent;
  const nav = navigator as Navigator & { brave?: unknown };
  if (nav.brave) return 'brave';
  if (/Edg\//.test(ua)) return 'edge';
  if (/Firefox\//.test(ua) || /FxiOS/.test(ua)) return 'firefox';
  if (/Chrome\//.test(ua) || /CriOS/.test(ua)) return 'chrome';
  if (/Safari\//.test(ua)) return 'safari';
  return 'other';
}

export const isMobile = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

type SRConstructor = new () => SpeechRecognitionLike;
export interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}
export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

export function getSpeechRecognition(): SRConstructor | null {
  const w = window as unknown as { SpeechRecognition?: SRConstructor; webkitSpeechRecognition?: SRConstructor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface Support {
  ok: boolean;
  problems: string[];
  browser: BrowserName;
  mobile: boolean;
}

export function checkSupport(): Support {
  const problems: string[] = [];
  const browser = browserName();
  if (!window.isSecureContext) problems.push('This page must be opened over HTTPS for the microphone to work.');
  if (!navigator.mediaDevices?.getUserMedia) problems.push('This browser cannot use the microphone.');
  if (typeof window.MediaRecorder === 'undefined') problems.push('This browser cannot record audio.');
  if (!getSpeechRecognition()) problems.push('This browser has no built-in speech recognition.');
  if (!('speechSynthesis' in window)) problems.push('This browser cannot speak the questions aloud.');
  if (browser === 'firefox') problems.unshift('Firefox does not support speech recognition.');
  if (browser === 'brave') problems.unshift('Brave blocks the speech recognition service this app uses.');
  return { ok: problems.length === 0, problems: [...new Set(problems)], browser, mobile: isMobile() };
}

export function micHelp(browser: BrowserName): string[] {
  switch (browser) {
    case 'safari':
      return [
        'In the menu bar choose Safari → Settings for This Website (or Settings → Websites → Microphone).',
        'Set Microphone to “Allow”, then reload this page.',
        'On iPhone: Settings → Safari → Microphone → Allow.',
      ];
    case 'edge':
      return [
        'Click the lock icon at the left of the address bar.',
        'Set Microphone to “Allow”, then reload this page.',
        'If it’s still blocked, check Windows Settings → Privacy → Microphone.',
      ];
    default:
      return [
        'Click the icon at the left of the address bar (a lock or sliders).',
        'Turn Microphone on (or choose “Allow”), then reload this page.',
        'On a Mac, also check System Settings → Privacy & Security → Microphone for your browser.',
      ];
  }
}
