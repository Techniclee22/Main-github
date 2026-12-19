import test from "node:test";
import assert from "node:assert/strict";
import { activeChunkIndex, audibleDuration } from "../src/lib/reader/player.ts";
import { DEFAULT_SPEED, SPEED_OPTIONS } from "../src/lib/reader/speed.ts";

test("default playback speed is 0.9x and the selector includes it", () => {
  assert.equal(DEFAULT_SPEED, 0.9);
  assert.deepEqual([...SPEED_OPTIONS], [0.75, 0.9, 1, 1.15, 1.25, 1.5, 1.75, 2]);
});

test("highlight windows use the synthesized buffer duration at playbackRate 1", () => {
  assert.equal(audibleDuration(2.4, 1), 2.4);
});

test("highlight stays on sentence 0 until sentence 1 actually starts", () => {
  const sentence0 = {
    index: 0,
    start: 1,
    duration: 2.4,
    end: 1 + 2.4,
    leadTrim: 0,
    trailTrim: 0,
  };
  const sentence1 = {
    index: 1,
    start: sentence0.end + 0.12,
    duration: 1.6,
    end: sentence0.end + 0.12 + 1.6,
    leadTrim: 0,
    trailTrim: 0,
  };
  const scheduled = [sentence0, sentence1];

  assert.equal(activeChunkIndex(scheduled, sentence0.start), 0);
  assert.equal(activeChunkIndex(scheduled, sentence0.end - 0.01), 0);
  assert.equal(activeChunkIndex(scheduled, sentence0.end + 0.01), 0);
  assert.equal(activeChunkIndex(scheduled, sentence1.start - 0.001), 0);
  assert.equal(activeChunkIndex(scheduled, sentence1.start), 1);
});
