// Gapless scheduler: trim edge silence from each chunk, then place it on the
// AudioContext timeline right after the previous chunk plus a small fixed pause.
// Speed is applied with playbackRate so highlight windows stay locked to what
// is actually audible: end = start + buffer.duration / playbackRate.

export type ScheduledChunk = {
  index: number;
  start: number; // AudioContext time
  end: number;
  duration: number; // buffer duration in seconds, before playbackRate
  leadTrim: number;
  trailTrim: number;
};

type LiveChunk = ScheduledChunk & {
  source: AudioBufferSourceNode;
  buffer: AudioBuffer;
  gapBefore: number;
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

/** Audible length of a buffer at the given playback rate. */
export function audibleDuration(bufferDuration: number, playbackRate: number) {
  const rate = playbackRate > 0 ? playbackRate : 1;
  return bufferDuration / rate;
}

/**
 * Highlight follows the audio clock only.
 * A future chunk that has been prefetched or scheduled stays inactive until
 * currentTime reaches its start. During the gap after a sentence, keep that
 * sentence highlighted until the next one actually starts.
 */
export function activeChunkIndex(scheduled: ScheduledChunk[], now: number, fallback = -1) {
  if (!scheduled.length) return fallback;
  let active = fallback;
  for (const chunk of scheduled) {
    if (now + 0.0001 < chunk.start) break;
    active = chunk.index;
  }
  return active;
}

export class GaplessPlayer {
  ctx: AudioContext;
  playbackRate = 1;
  private nextTime = 0;
  private live: LiveChunk[] = [];
  scheduled: ScheduledChunk[] = [];
  paused = false;
  gain: GainNode;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.gain = ctx.createGain();
    this.gain.connect(ctx.destination);
  }

  reset() {
    for (const item of this.live) {
      try { item.source.stop(); } catch {}
    }
    this.live = [];
    this.scheduled = [];
    this.nextTime = 0;
  }

  private publish() {
    this.scheduled = this.live.map(({ index, start, end, duration, leadTrim, trailTrim }) => ({
      index, start, end, duration, leadTrim, trailTrim,
    }));
  }

  private startSource(buffer: AudioBuffer, start: number, rate: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(this.gain);
    src.start(start);
    src.onended = () => {
      const current = this.live.find((item) => item.source === src);
      if (current) current.source = src;
    };
    return src;
  }

  /** Schedule a chunk. gapBefore is the pause inserted before it (seconds). */
  schedule(index: number, samples: Float32Array, sampleRate: number, gapBefore: number): ScheduledChunk {
    const trimmed = trimSilence(samples, sampleRate);
    const buffer = this.ctx.createBuffer(1, trimmed.samples.length, sampleRate);
    buffer.copyToChannel(new Float32Array(trimmed.samples), 0);
    const earliest = this.ctx.currentTime + 0.05;
    const start = this.nextTime === 0 ? earliest : Math.max(this.nextTime + gapBefore, this.ctx.currentTime);
    const source = this.startSource(buffer, start, this.playbackRate);
    const entry: LiveChunk = {
      index,
      start,
      end: start + audibleDuration(buffer.duration, this.playbackRate),
      duration: buffer.duration,
      leadTrim: trimmed.leadTrim,
      trailTrim: trimmed.trailTrim,
      source,
      buffer,
      gapBefore,
    };
    this.live.push(entry);
    this.nextTime = entry.end;
    this.publish();
    return entry;
  }

  /** Change speed for the chunk that is playing and every chunk already queued. */
  setPlaybackRate(rate: number) {
    const next = rate > 0 ? rate : 1;
    const previous = this.playbackRate > 0 ? this.playbackRate : 1;
    if (next === previous) return;
    const now = this.ctx.currentTime;
    this.playbackRate = next;
    let cursor = 0;
    for (const item of this.live) {
      if (item.end <= now) {
        cursor = Math.max(cursor, item.end);
        continue;
      }
      if (item.start <= now) {
        const played = Math.max(0, (now - item.start) * previous);
        const remain = Math.max(0, item.duration - played);
        item.source.playbackRate.value = next;
        item.end = now + audibleDuration(remain, next);
        cursor = item.end;
        continue;
      }
      try { item.source.stop(); } catch {}
      const start = Math.max(cursor + item.gapBefore, now);
      item.source = this.startSource(item.buffer, start, next);
      item.start = start;
      item.end = start + audibleDuration(item.duration, next);
      cursor = item.end;
    }
    this.nextTime = cursor;
    this.publish();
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
