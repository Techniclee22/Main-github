import assert from "node:assert/strict";
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.RTM_BASE || "http://127.0.0.1:3000";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function launch() {
  try {
    return await chromium.launch({ headless: true, executablePath: "/usr/bin/google-chrome" });
  } catch {
    return await chromium.launch({ headless: true });
  }
}

function cspErrors(page) {
  const errors = [];
  page.on("console", (message) => {
    const text = message.text();
    if (/content security policy|refused to/i.test(text)) errors.push(text);
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

const headers = await fetch(BASE);
assert.equal(headers.headers.get("x-content-type-options"), "nosniff");
assert.equal(headers.headers.get("x-frame-options"), "DENY");
assert.equal(headers.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
assert.match(headers.headers.get("permissions-policy") || "", /camera=\(\)/);
const csp = headers.headers.get("content-security-policy") || "";
assert.match(csp, /wasm-unsafe-eval/);
assert.match(csp, /nonce-/);
assert.doesNotMatch(csp, /unsafe-inline'; script|script-src[^;]*unsafe-inline/);
assert.match(csp, /worker-src 'self' blob:/);
assert.match(csp, /img-src 'self' blob: data:/);
assert.match(csp, /object-src 'none'/);
assert.match(csp, /frame-ancestors 'none'/);

for (const path of ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png", "/sw.js"]) {
  const response = await fetch(new URL(path, BASE));
  assert.equal(response.status, 200, `${path} returned ${response.status}`);
}

const browser = await launch();

const delayed = await browser.newPage({ viewport: { width: 390, height: 844 } });
await delayed.addInitScript(() => {
  const orig = crypto.subtle.digest.bind(crypto.subtle);
  crypto.subtle.digest = (...args) =>
    new Promise((resolve, reject) => {
      window.setTimeout(() => {
        orig(...args).then(resolve, reject);
      }, 1500);
    });
});
await delayed.goto(BASE, { waitUntil: "domcontentloaded" });
await delayed.waitForSelector("#rtm-sample");
await delayed.waitForFunction(() => !!window.__rtmState);
const delayedTap = Date.now();
await delayed.locator("#rtm-sample").click();
await delayed.waitForFunction(() => (window.__rtmState?.().chunks.length ?? 0) >= 2, null, { timeout: 800 });
await delayed.waitForFunction(() => !!window.__rtmState?.().lastSynthText, null, { timeout: 800 });
assert.ok(Date.now() - delayedTap < 1200, "sample playback waited on the document fingerprint");
assert.match(await delayed.evaluate(() => window.__rtmState?.().lastSynthText || ""), /harbour lights/i);
await delayed.close();

const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = cspErrors(page);
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__rtmState?.().naturalReady, null, { timeout: 180000 });
assert.match(await page.locator(".rtm-privacy").innerText(), /100% on-device/);
await page.locator("#rtm-sample").click();
await page.waitForFunction(() => (window.__rtmState?.().chunks.length ?? 0) >= 2, null, { timeout: 15000 });
await page.waitForFunction(() => {
  const status = window.__rtmState?.().status;
  return status === "speaking" || status === "loading-voice" || status === "paused";
}, null, { timeout: 30000 });
assert.equal(await page.locator("h1").innerText(), "Sample page");

await page.locator("#rtm-pause").click();
await page.waitForFunction(() => window.__rtmState?.().status === "paused");
await page.locator("[data-sentence-id='1']").click();
await page.waitForFunction(() => window.__rtmState?.().current === 1, null, { timeout: 30000 });
await page.locator("#rtm-pause").click();
await page.waitForFunction(() => window.__rtmState?.().status === "paused");
const saved = await page.evaluate(() => localStorage.getItem("rtm-progress-v1") || "");
assert.match(saved, /"sentenceId":1/);
assert.equal(saved.includes("harbour lights"), false);

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__rtmState?.().naturalReady, null, { timeout: 180000 });
await page.locator("#rtm-sample").click();
await page.waitForFunction(() => window.__rtmState?.().current === 1, null, { timeout: 15000 });
assert.match(await page.locator(".rtm-status").innerText(), /Resumed at page 1/);
assert.equal(await page.locator("#rtm-restart").count(), 1);

const bad = join(root, "scripts/fixtures/broken.pdf");
writeFileSync(bad, "this is not a pdf");
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.locator("#rtm-file").setInputFiles(bad);
await page.waitForFunction(() => /could not open|not supported|damaged/i.test(window.__rtmState?.().error || ""), null, { timeout: 15000 });
assert.equal(await page.locator("h1").count(), 1);

const pdf = join(root, "scripts/fixtures/two-column.pdf");
await page.locator("#rtm-file").setInputFiles(pdf);
await page.waitForSelector("#rtm-pages canvas", { timeout: 30000 });
assert.deepEqual(errors, []);
await browser.close();
console.log("reader launch checks passed");
