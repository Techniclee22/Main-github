import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeMultiPagePdf } from "./fixtures/write-multipage-pdf.mjs";

const BASE = process.env.RTM_BASE || "http://127.0.0.1:3000";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = join(root, "scripts/fixtures/multi-page-columns.pdf");
writeMultiPagePdf(fixture);

const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

async function openReader(browser, options, pdfPath = fixture) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__rtmState?.().naturalReady, null, { timeout: 180000 });
  await page.locator("#rtm-file").setInputFiles(pdfPath);
  await page.waitForSelector("#rtm-pages [data-page='1']", { timeout: 30000 });
  await page.waitForFunction(() => (window.__rtmState?.().chunks.length ?? 0) > 8, null, { timeout: 30000 });
  return { context, page, errors };
}

async function clickSentence(page, text) {
  const hit = page.locator(`.rtm-hit[aria-label="${text}"]`).first();
  await hit.scrollIntoViewIfNeeded();
  const sentenceId = await hit.getAttribute("data-sentence-id");
  await hit.click();
  await page.waitForFunction(
    (expected) => window.__rtmState?.().lastSynthText === expected,
    text,
    { timeout: 30000 },
  );
  const state = await page.evaluate(() => window.__rtmState?.());
  assert.equal(state.lastSynthText, text);
  assert.equal(state.chunks[Number(sentenceId)], text);
  const clicked = await page.locator(`.rtm-hit[data-sentence-id="${sentenceId}"]`).first().getAttribute("aria-label");
  assert.equal(clicked, text);
  const aligned = await hit.evaluate((node) => {
    const y = node.getBoundingClientRect().y;
    const activeYs = [...document.querySelectorAll(`.rtm-hit.is-active[data-sentence-id="${node.dataset.sentenceId}"]`)].map(
      (el) => el.getBoundingClientRect().y,
    );
    return { active: node.classList.contains("is-active"), y, activeYs };
  });
  assert.equal(aligned.active, true, "clicked sentence should stay highlighted");
  assert.ok(
    aligned.activeYs.some((y) => Math.abs(y - aligned.y) < 6),
    `highlight y ${aligned.activeYs.join(",")} drifted from click y ${aligned.y}`,
  );
}

const chrome = await chromium.launch({ headless: true, executablePath: "/usr/bin/google-chrome" });
const desktop = await openReader(chrome, { viewport: { width: 1280, height: 800 } });
await desktop.page.selectOption("#rtm-speed", "0.9");
await clickSentence(desktop.page, "Page 1 left column second sentence.");
await clickSentence(desktop.page, "Page 2 right column first sentence.");
await clickSentence(desktop.page, "Page 3 left column third sentence.");
assert.equal(await desktop.page.evaluate(() => window.__rtmPlayback?.().playbackRate ?? 1), 1);
await desktop.page.waitForFunction(() => window.__rtmState?.().synthSpeed === 0.9, null, { timeout: 30000 });
assert.deepEqual(desktop.errors, []);
await desktop.context.close();
await chrome.close();

const mobileBrowser = await webkit.launch({ headless: true });
const mobile = await openReader(mobileBrowser, {
  userAgent: IPHONE_UA,
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
await mobile.page.locator("#rtm-read").click();
await mobile.page.waitForFunction(() => window.__rtmState?.().status === "speaking" || window.__rtmState?.().status === "loading-voice", null, { timeout: 30000 });
await mobile.page.locator("#rtm-pause").click();
await mobile.page.waitForFunction(() => window.__rtmState?.().status === "paused");
const page3 = mobile.page.locator("[data-page='3']");
await page3.scrollIntoViewIfNeeded();
await clickSentence(mobile.page, "Page 3 right column second sentence.");
const rendered = await mobile.page.locator("canvas.rtm-canvas").evaluateAll((canvases) =>
  canvases.filter((canvas) => canvas.width > 0 && canvas.height > 0).length,
);
assert.ok(rendered > 0 && rendered <= 3, `rendered canvases ${rendered}`);
assert.equal(await mobile.page.locator("#rtm-pages").count(), 1);
assert.equal(await mobile.page.locator("[data-page]").count(), 5);
assert.equal(await mobile.page.evaluate(() => window.__rtmState?.().engine), "piper");
assert.equal(await mobile.page.evaluate(() => window.__rtmPlayback?.().playbackRate ?? 1), 1);
const piper = await mobile.page.evaluate(() => window.__rtmState?.());
await mobile.page.waitForFunction(() => window.__rtmState?.().synthSpeed === 0.9, null, { timeout: 30000 });
const piperReady = await mobile.page.evaluate(() => window.__rtmState?.());
assert.equal(piperReady.synthSpeed, 0.9);
assert.ok(Math.abs(piperReady.lengthScale - 1 / 0.9) < 0.05, `length scale ${piperReady.lengthScale}`);
assert.deepEqual(mobile.errors, []);
await mobile.context.close();

const sixPage = join(root, "scripts/fixtures/six-page-columns.pdf");
writeMultiPagePdf(sixPage, 6);
const memory = await openReader(mobileBrowser, {
  userAgent: IPHONE_UA,
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
}, sixPage);
await memory.page.locator("#rtm-read").click();
await memory.page.waitForFunction(() => window.__rtmState?.().status === "speaking" || window.__rtmState?.().status === "loading-voice", null, { timeout: 30000 });
await memory.page.locator("#rtm-pause").click();
await memory.page.waitForFunction(() => window.__rtmState?.().status === "paused");
await memory.page.locator("[data-page='4']").scrollIntoViewIfNeeded();
await clickSentence(memory.page, "Page 4 left column second sentence.");
const memoryCanvases = await memory.page.locator("canvas.rtm-canvas").evaluateAll((canvases) =>
  canvases.filter((canvas) => canvas.width > 0 && canvas.height > 0).length,
);
assert.ok(memoryCanvases > 0 && memoryCanvases <= 3, `rendered canvases ${memoryCanvases}`);
assert.equal(await memory.page.locator("#rtm-pages").count(), 1);
assert.equal(await memory.page.locator("[data-page]").count(), 6);
assert.deepEqual(memory.errors, []);
await memory.context.close();
await mobileBrowser.close();

const smoke = await chromium.launch({ headless: true, executablePath: "/usr/bin/google-chrome" });
const smokePage = await smoke.newPage({ viewport: { width: 1280, height: 800 } });
const smokeErrors = [];
smokePage.on("pageerror", (error) => smokeErrors.push(String(error)));
smokePage.on("console", (message) => {
  if (message.type() === "error") smokeErrors.push(message.text());
});
await smokePage.goto(BASE, { waitUntil: "domcontentloaded" });
await smokePage.waitForFunction(() => window.__rtmState?.().naturalReady, null, { timeout: 180000 });

const docxPath = join(root, "scripts/fixtures/sample.docx");
await smokePage.locator("#rtm-file").setInputFiles(docxPath);
await smokePage.waitForSelector("#rtm-text .rtm-chunk", { timeout: 30000 });
const docxSentence = smokePage.locator("#rtm-text .rtm-chunk").first();
const docxText = (await docxSentence.innerText()).trim();
await docxSentence.click();
await smokePage.waitForFunction((expected) => window.__rtmState?.().lastSynthText === expected, docxText, { timeout: 30000 });
assert.equal(await smokePage.locator("#rtm-text .rtm-chunk.is-active").count(), 1);

const pngPath = join(root, "scripts/fixtures/sample.png");
await writeSamplePng(smokePage, pngPath);
await smokePage.locator("#rtm-file").setInputFiles(pngPath);
await smokePage.waitForSelector("#rtm-pages .rtm-hit", { timeout: 90000 });
const imageHit = smokePage.locator("#rtm-pages .rtm-hit").first();
const imageText = await imageHit.getAttribute("aria-label");
await imageHit.click();
await smokePage.waitForFunction((expected) => window.__rtmState?.().lastSynthText === expected, imageText, { timeout: 30000 });
assert.ok((await smokePage.locator("#rtm-pages .rtm-hit.is-active").count()) > 0);
assert.deepEqual(smokeErrors, []);
await smoke.close();
console.log("reader bug checks passed");

async function writeSamplePng(page, path) {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 280;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#111111";
    ctx.font = "42px sans-serif";
    ctx.fillText("Harbour lights came on.", 40, 110);
    ctx.fillText("Second sentence follows.", 40, 190);
    return canvas.toDataURL("image/png");
  });
  const { writeFileSync } = await import("node:fs");
  writeFileSync(path, Buffer.from(dataUrl.split(",")[1], "base64"));
}
