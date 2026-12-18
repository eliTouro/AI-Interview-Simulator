// Records one answer as a compressed audio file (saved for playback in History, H2).

function pickMime() {
  const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const m of options) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(m)) return m;
  return '';
}

export class AnswerRecorder {
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;

  start(stream: MediaStream) {
    this.chunks = [];
    const mimeType = pickMime();
    this.rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(1000);
    this.startedAt = performance.now();
  }

  get elapsedMs() {
    return this.rec ? performance.now() - this.startedAt : 0;
  }

  stop(): Promise<{ blob: Blob; durationMs: number }> {
    const rec = this.rec;
    const durationMs = this.elapsedMs;
    this.rec = null;
    if (!rec || rec.state === 'inactive') return Promise.resolve({ blob: new Blob(this.chunks), durationMs });
    return new Promise((resolve) => {
      rec.onstop = () => resolve({ blob: new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' }), durationMs });
      try {
        rec.stop();
      } catch {
        resolve({ blob: new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' }), durationMs });
      }
    });
  }

  discard() {
    try {
      this.rec?.stop();
    } catch {
      /* ignore */
    }
    this.rec = null;
    this.chunks = [];
  }
}
