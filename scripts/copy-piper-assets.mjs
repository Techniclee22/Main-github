// Copy Piper phonemizer + ONNX Runtime WASM into /public, and download the
// lightweight British male voices used on iPhone/iPad. Safe to run more than once.
import { createWriteStream, existsSync, mkdirSync, copyFileSync, statSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { execFileSync } from "node:child_process";
import { Readable } from "node:stream";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const phonemeDest = join(root, "public", "phonemize");
const ortDest = join(root, "public", "ort");
const piperDest = join(root, "public", "piper");

const VOICES = [
  {
    id: "en_GB-alan-medium",
    archive: "vits-piper-en_GB-alan-medium-fp16.tar.bz2",
    file: "en_GB-alan-medium",
    bytes: 31951609,
  },
  {
    id: "en_GB-northern_english_male-medium",
    archive: "vits-piper-en_GB-northern_english_male-medium-int8.tar.bz2",
    file: "en_GB-northern_english_male-medium",
    bytes: 18681752,
  },
  {
    id: "en_GB-alan-low",
    archive: "vits-piper-en_GB-alan-low-int8.tar.bz2",
    file: "en_GB-alan-low",
    bytes: 18657565,
  },
];

function copyRequired(src, dest) {
  if (!existsSync(src)) throw new Error(`Missing ${src}. Run npm install first.`);
  copyFileSync(src, dest);
}

mkdirSync(phonemeDest, { recursive: true });
mkdirSync(ortDest, { recursive: true });
mkdirSync(piperDest, { recursive: true });

const phonemeSrc = join(root, "node_modules", "@diffusionstudio", "piper-wasm", "build");
for (const name of ["piper_phonemize.js", "piper_phonemize.wasm", "piper_phonemize.data"]) {
  copyRequired(join(phonemeSrc, name), join(phonemeDest, name));
}

const ortSrc = join(root, "node_modules", "onnxruntime-web", "dist");
for (const name of [
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs",
  "ort-wasm-simd-threaded.jsep.wasm",
  "ort-wasm-simd-threaded.jsep.mjs",
]) {
  copyRequired(join(ortSrc, name), join(ortDest, name));
}

async function download(url, dest) {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Download failed ${response.status} for ${url}`);
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(dest));
}

for (const voice of VOICES) {
  const onnxDest = join(piperDest, `${voice.id}.onnx`);
  const jsonDest = join(piperDest, `${voice.id}.onnx.json`);
  if (existsSync(onnxDest) && statSync(onnxDest).size === voice.bytes && existsSync(jsonDest)) {
    continue;
  }

  const tmp = join(root, ".piper-download");
  mkdirSync(tmp, { recursive: true });
  const archivePath = join(tmp, voice.archive);
  const url = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${voice.archive}`;
  console.log(`Downloading ${voice.id} from ${voice.archive}`);
  await download(url, archivePath);
  execFileSync("tar", ["-xjf", archivePath, "-C", tmp]);
  const extracted = join(tmp, voice.archive.replace(/\.tar\.bz2$/, ""), `${voice.file}.onnx`);
  const extractedJson = `${extracted}.json`;
  if (!existsSync(extracted) || statSync(extracted).size !== voice.bytes) {
    throw new Error(`${voice.id} ONNX size mismatch. Expected ${voice.bytes} bytes.`);
  }
  copyFileSync(extracted, onnxDest);
  copyFileSync(extractedJson, jsonDest);
  rmSync(tmp, { recursive: true, force: true });
  console.log(`${voice.id}: ${voice.bytes} bytes`);
}
