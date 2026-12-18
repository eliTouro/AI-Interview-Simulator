// Microphone access + live level metering (Web Audio).

export type MicErrorKind = 'blocked' | 'missing' | 'busy' | 'insecure' | 'unknown';

export class MicError extends Error {
  constructor(public kind: MicErrorKind, message: string) {
    super(message);
  }
}

export async function openMic(): Promise<MediaStream> {
  if (!window.isSecureContext) throw new MicError('insecure', 'The microphone only works on a secure (https) page.');
  if (!navigator.mediaDevices?.getUserMedia) throw new MicError('missing', 'This browser cannot use a microphone.');
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError')
      throw new MicError('blocked', 'Microphone access is blocked for this site.');
    if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError')
      throw new MicError('missing', 'No microphone was found. Plug one in or check your sound settings.');
    if (name === 'NotReadableError' || name === 'AbortError')
      throw new MicError('busy', 'Your microphone is being used by another app (Zoom, Teams, etc.). Close it and try again.');
    throw new MicError('unknown', 'The microphone could not be started.');
  }
}

export function stopStream(s: MediaStream | null | undefined) {
  s?.getTracks().forEach((t) => t.stop());
}

/** Continuous 0..1 level reading from a stream. */
export class LevelMeter {
  private ctx: AudioContext;
  private analyser: AnalyserNode;
  private buf: Float32Array<ArrayBuffer>;
  private source: MediaStreamAudioSourceNode;

  constructor(stream: MediaStream) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    this.source = this.ctx.createMediaStreamSource(stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.6;
    this.source.connect(this.analyser);
    this.buf = new Float32Array(this.analyser.fftSize);
  }

  resume() {
    // iOS can also leave a context 'interrupted' (e.g. after a call or screen lock).
    if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => {});
  }

  /** RMS of the current frame, roughly 0 (silence) .. 0.3+ (loud speech). */
  rms() {
    this.analyser.getFloatTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i];
    return Math.sqrt(sum / this.buf.length);
  }

  /** Perceptual 0..1 level for meters. */
  level() {
    const r = this.rms();
    return Math.min(1, Math.max(0, (20 * Math.log10(r + 1e-6) + 60) / 50));
  }

  close() {
    try {
      this.source.disconnect();
      void this.ctx.close();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Detects the moment speech starts: the level must stay above an adaptive threshold
 * (a multiple of the background noise) for a short run of frames.
 */
export class SpeechOnsetDetector {
  private noise = 0.01;
  private run = 0;
  onsetAt: number | null = null;

  feed(rms: number, now: number) {
    if (this.onsetAt !== null) return;
    const threshold = Math.max(0.018, this.noise * 3.2);
    if (rms > threshold) {
      this.run++;
      if (this.run >= 8) this.onsetAt = now - this.run * 16; // ~16ms per animation frame
    } else {
      this.run = 0;
      this.noise = this.noise * 0.95 + rms * 0.05;
    }
  }
}
