// Gapless scheduler: trim edge silence from each chunk, then place it on the
// AudioContext timeline right after the previous chunk plus a small fixed pause.

export type ScheduledChunk = {
  index: number;
  start: number; // AudioContext time
  end: number;
  leadTrim: number;
  trailTrim: number;
};

const THRESHOLD = 10 ** (-40 / 20);

export function trimSilence(samples: Float32Array, sampleRate: number, keepLead = 0.02, keepTrail = 0.04) {
  let a = 0;
  while (a < samples.length && Math.abs(samples[a]) <= THRESHOLD) a += 1;
  let b = samples.length - 1;
  while (b > a && Math.abs(samples[b]) <= THRESHOLD) b -= 1;
  if (a >= b) return { samples, leadTrim: 0, trailTrim: 0 };
  const start = Math.max(0, a - Math.round(keepLead * sampleRate));
  const end = Math.min(samples.length, b + 1 + Math.round(keepTrail * sampleRate));
  return { samples: samples.subarray(start, end), leadTrim: start / sampleRate, trailTrim: (samples.length - end) / sampleRate };
}

export class GaplessPlayer {
  ctx: AudioContext;
  private nextTime = 0;
  private sources = new Set<AudioBufferSourceNode>();
  scheduled: ScheduledChunk[] = [];
  paused = false;
  gain: GainNode;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.gain = ctx.createGain();
    this.gain.connect(ctx.destination);
  }

  reset() {
    for (const s of this.sources) {
      try { s.stop(); } catch {}
    }
    this.sources.clear();
    this.scheduled = [];
    this.nextTime = 0;
  }

  /** Schedule a chunk. gapBefore is the pause inserted before it (seconds). */
  schedule(index: number, samples: Float32Array, sampleRate: number, gapBefore: number): ScheduledChunk {
    const trimmed = trimSilence(samples, sampleRate);
    const buffer = this.ctx.createBuffer(1, trimmed.samples.length, sampleRate);
    buffer.copyToChannel(new Float32Array(trimmed.samples), 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.gain);
    const earliest = this.ctx.currentTime + 0.05;
    const start = this.nextTime === 0 ? earliest : Math.max(this.nextTime + gapBefore, this.ctx.currentTime);
    src.start(start);
    this.sources.add(src);
    src.onended = () => this.sources.delete(src);
    const entry = { index, start, end: start + buffer.duration, leadTrim: trimmed.leadTrim, trailTrim: trimmed.trailTrim };
    this.scheduled.push(entry);
    this.nextTime = entry.end;
    return entry;
  }

  get endTime() {
    return this.nextTime;
  }

  /** True if the scheduler ran dry: the next chunk arrived after the previous one had already ended. */
  wouldUnderrun() {
    return this.nextTime !== 0 && this.ctx.currentTime > this.nextTime;
  }

  async pause() {
    this.paused = true;
    await this.ctx.suspend();
  }

  async resume() {
    this.paused = false;
    await this.ctx.resume();
  }
}
