# Web / PWA reader

This Next.js app is the Read to Me web reader.

- Open a text PDF, scanned PDF, `.txt` / `.md`, or paste text.
- Scanned pages with little or no text layer are rendered in the browser and read with `tesseract.js`.
- Default speech is in-browser Kokoro-82M, starting on the British male `bm_george` voice.
- Device `speechSynthesis` is available immediately while Kokoro downloads, if Kokoro fails, or if you pick Device voice.
- The app is installable as a PWA (`manifest.webmanifest` + `/sw.js` app-shell cache).

```bash
npm install
npm run dev
npm run build
npm start
```
