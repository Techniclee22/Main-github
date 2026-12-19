# Read to Me

## Product

The product is the **web / PWA reader** in `src/`. It opens a PDF or text file, OCRs scanned pages in the browser, and speaks with in-browser Kokoro-82M (default British male `bm_george`) or a device `speechSynthesis` voice.

`desktop/` is the legacy Mac Electron pill. Leave it unless a change specifically needs it. Keep `npm --prefix desktop run check` green.

## Commands that must stay green

CI and `.nvmrc` pin Node 22.

```bash
npm run lint
npm run build
npm --prefix desktop run check
```

Do not add a test that needs macOS `say`, Screen Recording, or a live Electron window unless you also add a Linux-safe skip.

## Where to edit

| Change | Start here |
| --- | --- |
| Reader UI, voice picker, Read / Pause / Stop | `src/components/DocReader.tsx` |
| PDF text extract and scanned-page OCR | `src/lib/reader/pdf.ts`, `src/lib/reader/ocr.ts` |
| Reflow and sentence chunks | `src/lib/reader/text.ts` |
| Kokoro worker | `src/lib/reader/kokoro.worker.ts` |
| Gapless Web Audio playback | `src/lib/reader/player.ts` |
| Device `speechSynthesis` fallback | `src/lib/reader/device-speech.ts` |
| PWA manifest, icons, service worker | `public/manifest.webmanifest`, `public/sw.js`, `src/components/PwaRegister.tsx` |
| COOP/COEP headers | `next.config.ts`, `vercel.json` |

## Do not

- Point Vercel at Astro. This repo is Next.js; `vercel.json` must keep `"framework": "nextjs"`.
- Load tesseract.js worker/core/traineddata from a CDN. COEP `require-corp` needs the same-origin copies in `public/tesseract/`.
- Merge this work to `main` or promote a Vercel production deploy unless Lee asks.
- Rename Kokoro voice ids or the default `bm_george` without updating the picker.
