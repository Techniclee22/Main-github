import test from "node:test";
import assert from "node:assert/strict";
import { activeChunkIndex, audibleDuration } from "../src/lib/reader/player.ts";
import { DEFAULT_SPEED, SPEED_OPTIONS } from "../src/lib/reader/speed.ts";

test("default playback speed is 0.9x and the selector includes it", () => {
  assert.equal(DEFAULT_SPEED, 0.9);
  assert.deepEqual([...SPEED_OPTIONS], [0.75, 0.9, 1, 1.15, 1.25, 1.5, 1.75, 2]);
});

test("audible duration stretches when playbackRate is 0.9", () => {
  assert.equal(audibleDuration(1.8, 0.9), 2);
  assert.equal(audibleDuration(2, 1), 2);
});

test("highlight stays on sentence 0 until sentence 1 actually starts", () => {
  const rate = 0.9;
  const sentence0 = {
    index: 0,
    start: 1,
    duration: 1.8,
    end: 1 + audibleDuration(1.8, rate),
    leadTrim: 0,
    trailTrim: 0,
  };
  const sentence1 = {
    index: 1,
    start: sentence0.end + 0.12,
    duration: 1.2,
    end: sentence0.end + 0.12 + audibleDuration(1.2, rate),
    leadTrim: 0,
    trailTrim: 0,
  };
  const scheduled = [sentence0, sentence1];

  // Sentence 1 is already scheduled, as happens during prefetch.
  assert.equal(activeChunkIndex(scheduled, sentence0.start), 0);
  assert.equal(activeChunkIndex(scheduled, sentence0.end - 0.01), 0);
  assert.equal(activeChunkIndex(scheduled, sentence0.end + 0.01), 0);
  assert.equal(activeChunkIndex(scheduled, sentence1.start - 0.001), 0);
  assert.equal(activeChunkIndex(scheduled, sentence1.start), 1);
  assert.ok(sentence0.end - sentence0.start > sentence0.duration);
});
