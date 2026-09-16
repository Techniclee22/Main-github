---
name: verify-read-to-me
description: "Drive and verify Read to Me (Mac floating pill OCR and live TTS app) the way a user does — on macOS and Linux CI. Use for verify-read-to-me, verifying window capture/OCR/playback/follow flows, or proving desktop changes."
---

# Verify Read to Me

Read to Me is a macOS desktop app consisting of a floating pill UI (`desktop/renderer/pill.html`), an OCR layout analyzer (`desktop/lib/ocr-layout.cjs`), and a speech engine (`desktop/lib/tts.cjs` with macOS `say` and Kokoro neural TTS). It captures open application windows, extracts and clusters text, reflows line wraps, and speaks paragraphs sentence by sentence while highlighting and scrolling the target window.

This verification skill teaches agents how to launch, doctor-check, drive, and capture evidence proving Read to Me features work end-to-end.

## Launch

Read to Me supports two verification modes depending on the execution environment:

1. **Live macOS Mode** (when running on macOS with desktop GUI):
   ```bash
   ./.cursor/skills/verify-read-to-me/scripts/control-read-to-me launch --run-id <run-id>
   ```
   Or launch directly via Electron:
   ```bash
   npm --prefix desktop start
   ```
   Ready signal: The pill window appears on screen with `#targetLabel` showing "Click Pick or focus a window", and stdout prints `readToMe supervisor ready` or Electron debugging port responds.

2. **Headless Verification Mode** (Linux CI, Cloud Agent VMs, or headless environments):
   ```bash
   ./.cursor/skills/verify-read-to-me/scripts/control-read-to-me launch --run-id <run-id>
   ```
   Ready signal: Process starts in background, stores its PID in `/tmp/read-to-me-verify-<run-id>/app.pid`, and registers session metadata at `/tmp/read-to-me-verify-<run-id>/session.json`.

Teardown:
Always teardown using the control script:
```bash
./.cursor/skills/verify-read-to-me/scripts/control-read-to-me cleanup --run-id <run-id>
```

## Doctor

Before driving any feature, verify that the environment and app instance are in a healthy, drivable state:

```bash
./.cursor/skills/verify-read-to-me/scripts/control-read-to-me doctor
```

The Doctor check executes read-only validation:
- Verifies Node.js runtime satisfies `Node >= 22`.
- Confirms presence of all required desktop core files and IPC contract (`desktop/api-contract.json`).
- Executes contract validation via `desktop/scripts/check-api-contract.cjs` to ensure zero identifier drift between preload, main, renderer, and TTS.
- Checks platform capabilities (`darwin` for `say`, `osascript`, `screencapture`; headless verification mode on Linux).
- Runs core test suites (`desktop/scripts/*.test.cjs`).

Exit code `0` confirms the instance is healthy. If Doctor fails, do not attempt driving; fix contract or dependencies first.

## Drive

To drive features programmatically, use `control-read-to-me drive <feature>` or interact with the UI elements using stable DOM identifiers defined in `desktop/api-contract.json`:

| Element | DOM ID | Role / Action |
| --- | --- | --- |
| Window Picker Button | `#pickBtn` | Click to toggle window picker dropdown |
| Target Label | `#targetLabel` | Shows currently focused or selected window title |
| Read Button | `#readBtn` | Initiates OCR capture and begins live speech playback |
| Pause Button | `#pauseBtn` | Pauses active speech utterance (`pauseLiveSay`) |
| Resume Button | `#resumeBtn` | Resumes paused speech utterance (`resumeLiveSay`) |
| Stop Button | `#stopBtn` | Terminates speech and stops scroll-follow (`stopLiveSay`) |
| Picker Dropdown | `#picker` | Window selection container (hidden by default) |
| Picker List | `#pickerList` | Dynamic list of clickable window items |
| Refresh Button | `#refreshBtn` | Refreshes open window listing |
| Status Message | `#status` | Displays operational state ("Scanning...", "Voice: ...") |

Drive individual features:
```bash
# 1. Drive Window Picker
./.cursor/skills/verify-read-to-me/scripts/control-read-to-me drive window-picker --run-id <run-id>

# 2. Drive Read & Speech pipeline
./.cursor/skills/verify-read-to-me/scripts/control-read-to-me drive read-and-speak --run-id <run-id>

# 3. Drive Playback Controls
./.cursor/skills/verify-read-to-me/scripts/control-read-to-me drive playback-controls --run-id <run-id>

# 4. Drive Scroll-Follow & Reading Highlight
./.cursor/skills/verify-read-to-me/scripts/control-read-to-me drive scroll-follow-highlight --run-id <run-id>

# 5. Drive Voice Engine & Fallback
./.cursor/skills/verify-read-to-me/scripts/control-read-to-me drive voice-engine --run-id <run-id>

# Drive all features in sequence:
./.cursor/skills/verify-read-to-me/scripts/control-read-to-me drive all --run-id <run-id>
```

Refer to `features/` for detailed user-POV driving recipes, inputs, and expected outcomes.

## Evidence

Every verification drive generates durable evidence stored under `artifacts/verification/<feature>/`:
- `evidence.json`: Structured assertions, check statuses, timestamps, platform, and run details.
- `transcript.txt`: Terminal execution log with check marks and step outputs.
- `report.md`: Markdown summary of verified invariants and evidence.

On Cursor Cloud Agent VMs, artifacts are also automatically mirrored to `/opt/cursor/artifacts/verification/<feature>/`.

Proof standards:
1. Exercise the real code path and data transformation (e.g. `clusterColumns`, `textFromOcrPage`, `splitSentences`, `packSentences`, `pickSource`, `selectVoice`).
2. Verify side effects and state transitions (e.g., button hidden states, status text updates, PID registration, session invalidation).
3. Confirm that proof artifacts survive cleanup and remain accessible after teardown.

To inspect captured evidence:
```bash
./.cursor/skills/verify-read-to-me/scripts/control-read-to-me evidence <feature>
```

## Cleanup

Cleanup terminates running verification instances and cleans up temporary state while **guaranteeing proof artifacts are preserved**:

```bash
./.cursor/skills/verify-read-to-me/scripts/control-read-to-me cleanup --run-id <run-id>
```

Invariants:
- Never kills processes indiscriminately; kills only the PID recorded in `/tmp/read-to-me-verify-<run-id>/app.pid`.
- Removes scratch directory `/tmp/read-to-me-verify-<run-id>/`.
- Leaves `artifacts/verification/` intact.

## Helpers

The verification skill ships with an executable helper script:
- Path: `.cursor/skills/verify-read-to-me/scripts/control-read-to-me`
- Permissions: Executable (`chmod +x`)
- Invocation:
  ```bash
  ./.cursor/skills/verify-read-to-me/scripts/control-read-to-me <command> [options]
  ```
  Commands:
  - `doctor`: Run environment, contract, and test suite verification.
  - `launch [--run-id <id>]`: Start isolated verification instance.
  - `drive <feature> [--run-id <id>]`: Drive a specific feature and record proof.
  - `evidence <feature>`: Display captured proof report.
  - `cleanup [--run-id <id>]`: Stop process and clean scratch directories.
