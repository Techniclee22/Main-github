import assert from "node:assert/strict";
import { chromium } from "playwright";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeMultiPagePdf } from "./fixtures/write-multipage-pdf.mjs";

const BASE = process.env.RTM_BASE || "http://127.0.0.1:3000";
const PDF = new URL("./fixtures/two-column.pdf", import.meta.url);

async function launch() {
  try {
    return await chromium.launch({ headless: true, executablePath: "/usr/bin/google-chrome" });
  } catch {
    return await chromium.launch({ headless: true });
  }
}

async function canvasInk(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("#rtm-pages canvas");
    if (!canvas || !canvas.width) return 0;
    const ctx = canvas.getContext("2d");
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let dark = 0;
    for (let i = 0; i < data.length; i += 32) {
      if (data[i] < 240 || data[i + 1] < 240 || data[i + 2] < 240) dark += 1;
    }
    return dark;
  });
}

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__rtmState?.().naturalReady, null, { timeout: 180000 });

await page.evaluate(() => {
  window.__rtmLoadText?.(
    "The harbour lights came on before the tide turned across the quiet water. A second sentence follows so the highlight has somewhere later to go.",
    "speed-check",
  );
});
await page.waitForSelector("#rtm-speed");
assert.equal(await page.locator("#rtm-speed").inputValue(), "0.9");
assert.equal(await page.evaluate(() => window.__rtmState?.().speed), 0.9);

await page.locator("#rtm-file").setInputFiles(PDF.pathname);
await page.waitForSelector("#rtm-pages canvas", { timeout: 30000 });
await page.waitForFunction(() => {
  const canvas = document.querySelector("#rtm-pages canvas");
  return !!canvas && canvas.dataset.rendered === "1" && canvas.width > 0;
}, null, { timeout: 20000 });
const inkBefore = await canvasInk(page);
assert.ok(inkBefore > 0, "PDF canvas should render");
const chunksBefore = await page.evaluate(() => window.__rtmState?.().chunks.length ?? 0);
assert.ok(chunksBefore > 1);
await page.waitForTimeout(400);
const rendersBeforeSpeed = await page.evaluate(() => window.__rtmPdfRenders ?? 0);

await page.locator("#rtm-read").click();
await page.waitForFunction(() => window.__rtmState?.().status === "speaking" || window.__rtmState?.().status === "loading-voice", null, { timeout: 30000 });
await page.selectOption("#rtm-speed", "1.25");
await page.waitForTimeout(500);
await page.selectOption("#rtm-speed", "1");
await page.waitForTimeout(300);
await page.selectOption("#rtm-speed", "0.9");
await page.waitForTimeout(400);
assert.equal(await page.locator("h1").innerText(), "two-column.pdf");
assert.equal(await page.locator("#rtm-pages canvas").count(), 1);
assert.ok((await canvasInk(page)) > 0, "PDF stayed visible after speed change");
assert.equal(await page.evaluate(() => window.__rtmState?.().chunks.length ?? 0), chunksBefore);
assert.equal(await page.locator("#rtm-speed").inputValue(), "0.9");
assert.equal(await page.evaluate(() => window.__rtmPdfRenders ?? 0), rendersBeforeSpeed, "speed change redrew the PDF canvas");
assert.equal(await page.evaluate(() => window.__rtmPlayback?.().playbackRate ?? 1), 1);

await page.waitForFunction(() => (window.__rtmPlayback?.().scheduled.length ?? 0) >= 2, null, { timeout: 120000 });

const samples = [];
const started = Date.now();
while (Date.now() - started < 20000) {
  const sample = await page.evaluate(() => ({
    state: window.__rtmState?.(),
    playback: window.__rtmPlayback?.(),
    pages: document.querySelectorAll("#rtm-pages canvas").length,
    title: document.querySelector("h1")?.textContent,
  }));
  samples.push(sample);
  if (sample.state?.current === 1) break;
  await page.waitForTimeout(40);
}

const first = samples.find((sample) => sample.playback?.scheduled.some((chunk) => chunk.index === 0))?.playback;
const sentence0 = first?.scheduled.find((chunk) => chunk.index === 0);
const sentence1 = first?.scheduled.find((chunk) => chunk.index === 1);
assert.ok(sentence0 && sentence1, "both sentences should be scheduled");
assert.ok(Math.abs(sentence0.end - sentence0.start - sentence0.duration) < 0.05);
assert.equal(first.playbackRate, 1);
assert.equal(await page.evaluate(() => window.__rtmState?.().synthSpeed), 0.9);

for (const sample of samples) {
  const now = sample.playback.currentTime;
  if (now < sentence1.start) {
    assert.equal(sample.state.current, 0, `highlight jumped early at ${now}`);
  }
  assert.equal(sample.pages, 1);
  assert.equal(sample.title, "two-column.pdf");
}
assert.equal(samples.at(-1).state.current, 1);
assert.ok(samples.at(-1).playback.currentTime + 0.05 >= sentence1.start);

await page.selectOption("#rtm-speed", "1.5");
await page.waitForTimeout(400);
assert.equal(await page.locator("#rtm-pages canvas").count(), 1);
assert.ok((await canvasInk(page)) > 0, "PDF stayed visible after speed change during playback");
assert.equal(await page.evaluate(() => window.__rtmState?.().chunks.length ?? 0), chunksBefore);
assert.notEqual(await page.evaluate(() => window.__rtmState?.().status), "idle");
assert.equal(await page.evaluate(() => window.__rtmPlayback?.().playbackRate), 1);
await page.waitForFunction(() => window.__rtmState?.().synthSpeed === 1.5, null, { timeout: 30000 });

await assertOverlayMatchesCanvas(page, "desktop");
assert.deepEqual(errors, []);
await browser.close();

const mobileBrowser = await launch();
const mobile = await mobileBrowser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
});
await mobile.goto(BASE, { waitUntil: "domcontentloaded" });
await mobile.locator("#rtm-file").setInputFiles(PDF.pathname);
await mobile.waitForFunction(() => {
  const canvas = document.querySelector("#rtm-pages canvas");
  return !!canvas && canvas.dataset.rendered === "1" && canvas.width > 0;
}, null, { timeout: 30000 });
await assertOverlayMatchesCanvas(mobile, "mobile");
await mobileBrowser.close();

const stopBrowser = await launch();
const stopPage = await stopBrowser.newPage({ viewport: { width: 390, height: 844 } });
const multi = join(dirname(fileURLToPath(import.meta.url)), "fixtures/multi-page-columns.pdf");
writeMultiPagePdf(multi, 5);
await stopPage.goto(BASE, { waitUntil: "domcontentloaded" });
await stopPage.waitForFunction(() => window.__rtmState?.().naturalReady, null, { timeout: 180000 });
await stopPage.locator("#rtm-file").setInputFiles(multi);
await stopPage.waitForSelector("#rtm-pages [data-page='5']", { timeout: 30000 });
await stopPage.locator("[data-page='4']").scrollIntoViewIfNeeded();
const page4Hit = stopPage.locator("[data-page='4'] .rtm-hit").first();
await page4Hit.click();
await stopPage.waitForFunction(() => window.__rtmState?.().status === "speaking" || window.__rtmState?.().status === "loading-voice", null, { timeout: 30000 });
await stopPage.waitForTimeout(300);
const scrolled = await stopPage.evaluate(() => window.scrollY);
assert.ok(scrolled > 200, `expected to scroll down, got ${scrolled}`);
await stopPage.locator("#rtm-stop").click();
await stopPage.waitForFunction(() => window.__rtmState?.().status === "idle");
await stopPage.waitForTimeout(400);
const afterStop = await stopPage.evaluate(() => window.scrollY);
assert.ok(afterStop > 200, `Stop jumped scroll back to ${afterStop}`);
assert.ok(Math.abs(afterStop - scrolled) < 80, `Stop moved scroll from ${scrolled} to ${afterStop}`);
await stopBrowser.close();

const scrollBrowser = await launch();
const scrollPage = await scrollBrowser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const scrollErrors = [];
scrollPage.on("pageerror", (error) => scrollErrors.push(String(error)));
scrollPage.on("console", (message) => {
  if (message.type() === "error") scrollErrors.push(message.text());
});
await scrollPage.goto(BASE, { waitUntil: "domcontentloaded" });
await scrollPage.locator("#rtm-file").setInputFiles(multi);
await scrollPage.waitForSelector("#rtm-pages [data-page='5']", { timeout: 30000 });
for (const pageNumber of [2, 3, 4, 5, 4, 3, 2, 1, 5, 1]) {
  await scrollPage.locator(`[data-page='${pageNumber}']`).scrollIntoViewIfNeeded();
}
await scrollPage.waitForTimeout(500);
const settled = await scrollPage.evaluate(() => {
  const canvases = [...document.querySelectorAll("canvas.rtm-canvas")].filter((canvas) => canvas.width > 0 && canvas.height > 0);
  const visible = [...document.querySelectorAll("[data-page]")].find((sheet) => {
    const rect = sheet.getBoundingClientRect();
    return rect.bottom > 80 && rect.top < window.innerHeight - 80;
  });
  const canvas = visible?.querySelector("canvas.rtm-canvas");
  return {
    rendered: canvases.length,
    page: visible?.getAttribute("data-page") || "",
    ready: !!canvas && canvas.dataset.rendered === "1" && canvas.width > 0,
  };
});
assert.equal(scrollErrors.length, 0, scrollErrors.join("\n"));
assert.ok(settled.rendered > 0 && settled.rendered <= 3, `rendered canvases ${settled.rendered}`);
assert.ok(settled.ready, `settled page ${settled.page} did not render`);
await scrollBrowser.close();
console.log("reader ui checks passed");

async function assertOverlayMatchesCanvas(page, label) {
  const delta = await page.evaluate(() => {
    const canvas = document.querySelector("#rtm-pages canvas");
    const overlay = document.querySelector("#rtm-pages .rtm-overlay");
    if (!canvas || !overlay) return null;
    const a = canvas.getBoundingClientRect();
    const b = overlay.getBoundingClientRect();
    return {
      top: Math.abs(a.top - b.top),
      left: Math.abs(a.left - b.left),
      width: Math.abs(a.width - b.width),
      height: Math.abs(a.height - b.height),
    };
  });
  assert.ok(delta, `${label}: canvas and overlay should both be present`);
  for (const key of ["top", "left", "width", "height"]) {
    assert.ok(delta[key] <= 1, `${label}: overlay ${key} differs from canvas by ${delta[key]}px`);
  }
}
