# Voice Engine and Fallback

Voice Engine and Fallback selects the optimal speech synthesis engine based on platform availability and user configuration. It supports Kokoro neural TTS, live macOS `say`, and browser speech synthesis, with instant prefetching and fallback mechanisms.

## Sub-features

- `engine-kokoro` provides neural text-to-speech via the local Kokoro ONNX worker.
- `engine-say` provides low-latency streaming live speech via native macOS `say`.
- `engine-fallback` automatically falls back to macOS `say` or browser voice when Kokoro is unavailable or when `READ_TO_ME_FORCE_SAY=1` is set.
- `engine-supervisor-warm` spawns a background Node worker to keep neural models loaded in memory for near-instant speech start.
- `engine-status-report` reports the active voice and engine name back to the pill status bar.

## How to get to it (user POV)

- Start reading by clicking `Read` (`#readBtn`).
- Observe status bar indicating the selected voice (e.g. "Voice: Heart (Kokoro)" or system voice name).
- Hear speech synthesized either through neural Kokoro or native macOS system voices.
- When running with `READ_TO_ME_FORCE_SAY=1`, speech seamlessly defaults to macOS `say`.

## Driving it with control-read-to-me

Preconditions:
- Read to Me instance is running and healthy (`control-read-to-me doctor` passes).

- **Verify engine contract constants.** Run `control-read-to-me drive voice-engine`. Ensure `api-contract.json` defines `liveMac: "macos-say-live"` and `liveKokoro: "kokoro-live"`.
- **Verify force-say override.** Assert `selectVoice("ready", { forceSay: true, platform: "darwin" })` selects `macos-say-live`.
- **Verify platform fallback.** Assert that on non-macOS platforms (or when Kokoro is not installed), `selectVoice` gracefully falls back to `macos-say-live`.
- **Verify Kokoro selection.** Assert that on macOS when Kokoro is ready and `forceSay` is false, `kokoro-live` is selected.
- **Capture proof.** Run `control-read-to-me evidence voice-engine`. Inspect output report for verified engine contracts.

## Gotchas

- The Kokoro worker is spawned as a standalone `node` process, not Electron, so ONNX Runtime's native binding matches Node's ABI rather than Electron's ABI.
- Prefetching utterance N+1 must not cancel an in-flight synthesis of utterance N; prefetches are tracked with an explicit adoption token.
