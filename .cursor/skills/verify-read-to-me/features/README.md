# Read to Me Verification Feature Map

This directory is the maintained source for verifying user-facing behavior of Read to Me. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Environment running Node.js >= 22.
- Clean working directory with all API contract checks passing (`npm --prefix desktop run check-api`).
- Run `control-read-to-me doctor` and require a `HEALTHY` verdict.
- Launch an isolated session via `control-read-to-me launch --run-id <run-id>`.
- Never drive an instance not started by the current verification run.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions state otherwise.
- In GUI mode, prefer stable DOM IDs (`#pickBtn`, `#readBtn`, `#pauseBtn`, `#resumeBtn`, `#stopBtn`, `#pickerList`, `#targetLabel`) over visual coordinates.
- In CLI/headless mode, drive through `control-read-to-me drive <feature> --run-id <run-id>`.
- Retain all proof artifacts in `artifacts/verification/<feature>/` across teardowns.

## Proof and skip reporting

- Capture the user action, state change, and resulting artifacts, not only a boolean exit code.
- Verification outputs include `evidence.json`, `transcript.txt`, and `report.md`.
- Side effects (button toggles, voice worker communication, column split bounds) must be explicitly asserted.
- An unreachable path (e.g. live audio output on headless Linux) must be reported with the environment prerequisite and the fallback verification exercised.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order:

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with <harness>` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

## Features

- [Window Picker](./window-picker.md) covers window enumeration, filtering own pill, focus hints, and manual selection.
- [Read and Speak](./read-and-speak.md) covers window capture, 2-column layout ordering, quote/hyphen reflow, and sentence-by-sentence TTS.
- [Playback Controls](./playback-controls.md) covers Pause, Resume, Stop, and speech session invalidation.
- [Scroll Follow and Highlight](./scroll-follow-highlight.md) covers reading-band overlay positioning, peek-scroll detection, and target window scrolling.
- [Voice Engine and Fallback](./voice-engine.md) covers Kokoro neural TTS, supervisor warming, and macOS `say` fallback.
