// Copy tesseract.js worker/core and English traineddata into /public so OCR
// stays same-origin under COOP/COEP (require-corp). Safe to run more than once.
import { copyFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dest = join(root, "public", "tesseract");
const coreDest = join(dest, "core");
const langDest = join(dest, "lang");

mkdirSync(coreDest, { recursive: true });
mkdirSync(langDest, { recursive: true });

const workerSrc = join(root, "node_modules", "tesseract.js", "dist", "worker.min.js");
if (!existsSync(workerSrc)) {
  throw new Error("tesseract.js is not installed. Run npm install first.");
}
copyFileSync(workerSrc, join(dest, "worker.min.js"));

const coreSrc = join(root, "node_modules", "tesseract.js-core");
for (const name of readdirSync(coreSrc)) {
  if (name.endsWith(".wasm") || name.endsWith(".wasm.js") || name.endsWith(".js")) {
    if (name === "index.js" || name === "package.json") continue;
    copyFileSync(join(coreSrc, name), join(coreDest, name));
  }
}

const langSrc = join(
  root,
  "node_modules",
  "@tesseract.js-data",
  "eng",
  "4.0.0_best_int",
  "eng.traineddata.gz",
);
if (!existsSync(langSrc)) {
  throw new Error("@tesseract.js-data/eng is not installed. Run npm install first.");
}
copyFileSync(langSrc, join(langDest, "eng.traineddata.gz"));

console.log("Copied tesseract.js OCR assets into public/tesseract");
