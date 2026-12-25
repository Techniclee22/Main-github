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
| Canonical URL, robots.txt, sitemap | `src/lib/site.ts`, `src/app/layout.tsx`, `src/app/robots.ts`, `src/app/sitemap.ts` |

## Live-site checklist

Apply this on Read to Me and on any new site we ship:

- Pages are server rendered (the first HTML response includes the real page content).
- The live domain has no `noindex` meta tag and no `x-robots-tag`. Preview `x-robots-tag: noindex` from Vercel is fine and must stay off production.
- Each page has a self-referencing canonical on the live domain, never a staging or preview host. Keep `SITE_URL` in `src/lib/site.ts` as that live origin.
- `/robots.txt` returns 200 and allows search and AI crawlers.
- Any form on the site actually submits or otherwise completes its job.
- The layout works on a phone-width viewport.
- Do not weaken COOP, COEP, CSP, or the other security headers to satisfy this list.

## Do not

- Point Vercel at Astro. This repo is Next.js; `vercel.json` must keep `"framework": "nextjs"`.
- Load tesseract.js worker/core/traineddata from a CDN. COEP `require-corp` needs the same-origin copies in `public/tesseract/`.
- Merge this work to `main` or promote a Vercel production deploy unless Lee asks.
- Rename Kokoro voice ids or the default `bm_george` without updating the picker.
