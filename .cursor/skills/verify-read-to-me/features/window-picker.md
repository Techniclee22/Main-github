# Window Picker

The Window Picker enables the user to view open application windows, exclude irrelevant or self-referential windows (like the floating pill itself), and choose a specific window as the target for OCR reading and speech.

## Sub-features

- `pick-toggle` opens and closes the window dropdown list when clicking the Pick button.
- `pick-filter` filters out hidden windows and the floating pill's own window from available choices.
- `pick-focus` automatically prioritizes the frontmost application window based on OS focus hints.
- `pick-select` updates the target label and sets the active target upon clicking a window entry.
- `pick-refresh` re-scans the system for newly opened or closed windows.

## How to get to it (user POV)

- Click the `Pick` button (`#pickBtn`) on the floating pill.
- Bring any external application window (e.g. Preview, Safari, Terminal) to the foreground to update the target via focus polling.
- Click `Refresh` (`#refreshBtn`) inside the expanded window picker dropdown.
- Click any list item inside `#pickerList` to select that window.

## Driving it with control-read-to-me

Preconditions:
- Read to Me instance is running and healthy (`control-read-to-me doctor` passes).
- At least one external application window is open.

- **Check picker UI elements.** Inspect the DOM for `#pickBtn`, `#picker`, `#pickerList`, `#targetLabel`, and `#refreshBtn`. Run `control-read-to-me drive window-picker`. All required IDs exist in `api-contract.json` and `desktop/renderer/pill.html`.
- **Exclude own window.** Enumerate open windows and evaluate candidates. Run `control-read-to-me drive window-picker`. The floating pill's own window ("Read to Me") is excluded from candidate selection.
- **Select target window by focus hint.** Provide a focus hint containing the frontmost app name and title. Run `control-read-to-me drive window-picker`. `pickSource` matches and selects the focused target.
- **Select terminal or reading app.** Provide terminal or reading app focus hints. Run `control-read-to-me drive window-picker`. Window selection correctly resolves terminal tabs or PDF viewers.
- **Capture proof.** Run `control-read-to-me evidence window-picker`. Output shows verified invariants, check passes, and timestamped transcript.

## Gotchas

- Window titles in Electron's `desktopCapturer` often omit process names (e.g. Terminal tabs might report "zsh" rather than "Terminal"). `belongsToFocus` handles this mapping.
- Clicking outside the picker or clicking `Pick` a second time toggles `#picker.hidden`.
- When focus changes while reading is already underway, focus debounce must settle before retargeting to avoid double speech loops.
