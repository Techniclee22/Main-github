# Playback Controls

Playback Controls provide interactive control over live speech playback, allowing the user to pause audio mid-sentence, resume seamlessly from the pause point, or stop speech immediately while resetting state.

## Sub-features

- `playback-pause` pauses active live speech playback and updates UI controls.
- `playback-resume` resumes live speech playback from the paused state.
- `playback-stop` immediately aborts speech synthesis and audio playback, hides reading highlights, and resets session state.
- `playback-session-invalidate` increments the speak session counter to prevent stale asynchronous OCR callbacks or audio chunks from speaking.

## How to get to it (user POV)

- While speech is playing:
  - Click `Pause` (`#pauseBtn`) to pause speech.
  - Click `Resume` (`#resumeBtn`) to resume speaking.
  - Click `Stop` (`#stopBtn`) to halt speech immediately.
- Keyboard or UI stop returns the pill to its initial ready state with `#readBtn` visible.

## Driving it with control-read-to-me

Preconditions:
- Read to Me instance is running and healthy (`control-read-to-me doctor` passes).
- Speech playback session is either active or ready to start.

- **Check IPC contract methods.** Verify `pauseLiveSay`, `resumeLiveSay`, and `stopLiveSay` are defined in `desktop/api-contract.json` and implemented in `desktop/preload.cjs` and `desktop/main.cjs`.
- **Verify speech controller public methods.** Verify `ReadToMeSpeech` exports `arm`, `speakLive`, `pause`, `resume`, and `stop`.
- **Exercise state machine transitions.** Run `control-read-to-me drive playback-controls`.
  - In `idle` state: `#readBtn` is visible and enabled; `#pauseBtn` and `#stopBtn` are hidden.
  - Transition to `speaking`: `#readBtn` hides; `#pauseBtn` and `#stopBtn` become visible.
  - Transition to `paused`: `#pauseBtn` hides; `#resumeBtn` shows; `#stopBtn` remains visible.
  - Transition to `speaking` (resume): `#resumeBtn` hides; `#pauseBtn` shows.
  - Transition to `idle` (stop): `#stopBtn`, `#pauseBtn`, and `#resumeBtn` hide; `#readBtn` becomes visible again.
- **Capture proof.** Run `control-read-to-me evidence playback-controls`. Assert that state transitions and contract definitions pass all assertions.

## Gotchas

- Calling `stopFollow()` must NOT bump `speakSession`, because `startFollow()` calls `stopFollow()` ~500ms into Read to arm scroll-follow without aborting speech.
- Only a new speak loop or explicit user Stop may bump `speakSession`.
- Multiple speakTextStreaming loops must never run concurrently; each new loop must claim the session and abort in-flight TTS turns.
