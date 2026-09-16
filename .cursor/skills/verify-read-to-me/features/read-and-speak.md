# Read and Speak

Read and Speak captures the visible contents of the target window, runs OCR layout analysis to cluster multi-column text in natural reading order, reflows line breaks into continuous prose, and speaks the text sentence by sentence using live TTS.

## Sub-features

- `read-capture` captures the screen area or thumbnail of the targeted window.
- `read-ocr-layout` detects multi-column layouts and orders left-column text before right-column text.
- `read-prose-reflow` joins hyphenated line breaks and eliminates mid-sentence newlines so TTS does not pause unnaturally.
- `read-quote-normalize` converts curly quotation marks and typographic apostrophes to ASCII while preserving contractions.
- `read-sentence-pack` splits text into clean sentences and packs one sentence per turn to enable instant, skip-free interruption.
- `read-speak-live` passes sentences to live speech synthesis with speculative next-sentence prefetching.

## How to get to it (user POV)

- Choose a window or bring a window to focus.
- Click the `Read` button (`#readBtn`) on the floating pill.
- Observe status changing from "Scanning..." to "Reading...".
- Hear live speech beginning on the first sentence, with the reading highlight band indicating active line.

## Driving it with control-read-to-me

Preconditions:
- Read to Me instance is running and healthy (`control-read-to-me doctor` passes).
- Target window contains legible text.

- **Trigger read action.** Run `control-read-to-me drive read-and-speak`.
- **Verify column clustering.** Test with a multi-column synthetic page. The analyzer clusters words into 2 separate columns with a distinct central gutter.
- **Verify reading order.** Assert that words in the left column are sorted and extracted before words in the right column (`LeftA0` appears before `RightA0`).
- **Verify prose reflow and quote cleanup.** Test with wrapped hyphenated text and curly quotes. Reflow joins hyphenated words, replaces hard newlines with spaces, and preserves contractions (e.g., "don't").
- **Verify sentence splitting and packing.** Split prose into individual sentences. Assert each sentence preserves ending punctuation (`.`, `?`, `!`) and is assigned to its own speak turn.
- **Capture proof.** Run `control-read-to-me evidence read-and-speak`. Artifacts `evidence.json`, `transcript.txt`, and `report.md` record successful completion.

## Gotchas

- Raw Tesseract box coordinates can spam stderr if boxes fall outside image boundaries; `main.cjs` installs an explicit stderr filter to suppress Leptonica warnings.
- Newlines in OCR output must never reach macOS `say` directly, as `say` pauses on every newline character.
- Large text blobs lacking terminal punctuation must be hard-split to prevent worker buffer overruns.
