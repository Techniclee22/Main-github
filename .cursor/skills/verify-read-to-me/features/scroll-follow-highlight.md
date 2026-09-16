# Scroll Follow and Highlight

Scroll Follow and Highlight synchronizes visual reading assistance with speech playback. It displays a floating reading-band overlay over the active sentence and automatically scrolls the target window when reading approaches the bottom of the visible page.

## Sub-features

- `highlight-display` shows a semi-transparent colored reading band over the current line of text in the target window.
- `highlight-hide` hides the reading-band overlay when speech finishes or is stopped.
- `follow-peek` takes low-resolution column thumbnail samples to detect vertical scroll movement.
- `follow-scroll-target` sends scroll commands via AppleScript to the frontmost application when reading nears the bottom of the viewport.
- `follow-debounce` ensures window focus transitions settle before re-OCR occurs.

## How to get to it (user POV)

- Start reading any multi-page document or long window by clicking `Read` (`#readBtn`).
- Observe the reading-band overlay positioned over the current sentence.
- As speech reaches the bottom portion of the window, observe the background window automatically scrolling downward.
- When speech finishes or the user clicks `Stop`, the highlight band disappears.

## Driving it with control-read-to-me

Preconditions:
- Read to Me instance is running and healthy (`control-read-to-me doctor` passes).
- Accessibility and screen recording permissions are granted (on macOS).

- **Verify highlight and scroll contract.** Run `control-read-to-me drive scroll-follow-highlight`. Assert `highlightReading`, `hideReadingHighlight`, and `scrollTargetWindow` exist in `api-contract.json`.
- **Verify follow peek calculation.** Pass two synthetic column luminance profiles with a simulated vertical shift. `scrollFraction` calculates displacement fraction.
- **Verify scroll movement threshold.** Assert that vertical displacement between `0.05` and `0.25` is detected as a scroll event (`SCROLL_MOVE_FRACTION = 0.25`).
- **Capture proof.** Run `control-read-to-me evidence scroll-follow-highlight`. Verify artifacts record correct detection and method mapping.

## Gotchas

- `highlightReading` and `scrollTargetWindow` do not target arbitrary background windows by ID; macOS accessibility constraints mean they operate on the frontmost external application window.
- Do not poll scroll peek faster than the settle debounce time, as high-frequency peeking can trigger Leptonica memory churn.
