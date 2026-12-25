# Read to Me

Open a PDF or text file in the browser and hear it read aloud. The web app is a installable PWA: it works on a phone, tablet, or desktop, and speech runs on the device.

## What it does

- Open a text PDF, a scanned PDF, `.txt` / `.md`, or paste text
- Scanned pages with little or no text layer are OCR'd in the browser (`tesseract.js`)
- Default voice is Kokoro-82M, British male **George** (`bm_george`)
- Voice picker includes the other Kokoro voices, including `bm_daniel`
- Device `speechSynthesis` voices work immediately while Kokoro downloads, if Kokoro cannot load, or if you choose Device voice

## Run locally

Node 22 is required.

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

```bash
npm run lint
npm run build
npm start
```

## Vercel preview

This branch is draft/staging. Preview deploys use Next.js (`vercel.json` sets `"framework": "nextjs"`). Do not promote to production unless asked.

The live site is [https://readtome.techniclee.co.nz](https://readtome.techniclee.co.nz). Canonical URLs, `robots.txt`, and the sitemap always point at that origin, including on preview deployments.

The linked Vercel project was previously set to Astro, which made `astro build` fail. The Next.js framework override is required for preview builds.

## Checks

```bash
npm run lint
npm run build
npm --prefix desktop run check
```

`desktop/` is the legacy Mac Electron pill and is not the web app.

## Legacy desktop pill

The old Mac floating pill still lives in `desktop/`. It is unused by the web/PWA reader.
