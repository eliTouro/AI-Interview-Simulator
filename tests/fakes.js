// Injected into the page before any app code (Playwright addInitScript).
// Replaces the browser's speech recognition and speech synthesis with
// controllable fakes, so the voice flow can be tested headlessly.
(() => {
  const state = { active: null, finals: [], log: [] };
  window.__speech = state;

  class FakeRecognition extends EventTarget {
    constructor() {
      super();
      this.continuous = false;
      this.interimResults = false;
      this.lang = 'en-US';
      this.onresult = null;
      this.onend = null;
      this.onerror = null;
      this.onstart = null;
      this._results = [];
      this._silence = null;
    }
    start() {
      state.active = this;
      state.log.push('start');
      this._armSilence();
      setTimeout(() => this.onstart?.(), 0);
    }
    _armSilence() {
      // Like Chrome: a session ends by itself after ~5s without speech.
      clearTimeout(this._silence);
      this._silence = setTimeout(() => this.stop(), 5000);
    }
    stop() {
      clearTimeout(this._silence);
      if (state.active === this) state.active = null;
      state.log.push('end');
      setTimeout(() => this.onend?.(), 0);
    }
    abort() {
      this.stop();
    }
    _say(text) {
      this._results.push({ isFinal: true, 0: { transcript: text } });
      const results = Object.assign([...this._results], { length: this._results.length });
      this.onresult?.({ resultIndex: this._results.length - 1, results });
      this._armSilence();
    }
  }
  window.SpeechRecognition = FakeRecognition;
  window.webkitSpeechRecognition = FakeRecognition;

  window.__say = (text) => {
    if (!state.active) return false;
    state.active._say(text);
    return true;
  };

  // Speech synthesis: "speaks" instantly.
  const synth = {
    speaking: false,
    getVoices: () => [{ name: 'Fake Voice', lang: 'en-US', default: true }],
    addEventListener: () => {},
    cancel() {
      this.speaking = false;
    },
    speak(u) {
      this.speaking = true;
      setTimeout(() => u.onstart?.(), 10);
      setTimeout(() => {
        this.speaking = false;
        u.onend?.();
      }, 150);
    },
    pause() {},
    resume() {},
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };

  if (window.__blockMic) {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
  }
})();
