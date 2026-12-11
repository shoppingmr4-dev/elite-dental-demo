import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const OUT = "artifacts/mobile-caption-intrinsic";
const widths = [360, 412];
const repetitions = 6;
const rows = [];
await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

async function run(width, rep) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  const cdp = await page.context().newCDPSession(page);
  const failed = [];
  await page.addInitScript(() => {
    window.__ruwaCLS = [];
    new PerformanceObserver(list => list.getEntries().forEach(entry => {
      window.__ruwaCLS.push({
        value: entry.value,
        hadRecentInput: entry.hadRecentInput,
        sources: (entry.sources || []).map(source => ({
          node: source.node?.nodeName,
          id: source.node?.id,
          className: typeof source.node?.className === "string" ? source.node.className : null
        }))
      });
    })).observe({ type: "layout-shift", buffered: true });
  });
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  cdp.on("Network.loadingFailed", event => failed.push({ errorText: event.errorText }));
  await page.goto("http://127.0.0.1:4175/whitening-2026.html", { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector(".hero-portrait-caption", { timeout: 15000 });
  await page.evaluate(async () => {
    const image = document.querySelector(".hero-portrait");
    if (image && !image.complete) await new Promise(resolve => {
      image.addEventListener("load", resolve, { once: true });
      image.addEventListener("error", resolve, { once: true });
    });
    await document.fonts.ready;
  });
  await page.waitForTimeout(500);

  const metrics = await page.evaluate(() => {
    const caption = document.querySelector(".hero-portrait-caption");
    const parent = caption.parentElement;
    const c = caption.getBoundingClientRect();
    const p = parent.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(caption);
    const lines = [...range.getClientRects()].map(rect => ({
      x: rect.x, y: rect.y, width: rect.width, height: rect.height
    }));
    const style = getComputedStyle(caption);
    const shifts = window.__ruwaCLS || [];
    const image = document.querySelector(".hero-portrait");
    return {
      viewport: {
        width: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth
      },
      caption: {
        x: c.x, y: c.y, width: c.width, height: c.height,
        left: c.left, right: c.right, top: c.top, bottom: c.bottom,
        boxSizing: style.boxSizing, computedWidth: style.width,
        fontFamily: style.fontFamily, fontSize: style.fontSize,
        fontWeight: style.fontWeight, lineHeight: style.lineHeight
      },
      parent: { x: p.x, width: p.width, left: p.left, right: p.right },
      lineCount: lines.length,
      textLines: lines,
      clipping: {
        outsideParent: c.left < p.left - 0.5 || c.right > p.right + 0.5,
        outsideViewport: c.left < 0 || c.right > innerWidth
      },
      cls: shifts,
      clsTotal: shifts.reduce((sum, shift) => sum + (shift.hadRecentInput ? 0 : shift.value), 0),
      fonts: {
        status: document.fonts.status,
        faces: [...document.fonts].map(face => ({ family: face.family, weight: face.weight, status: face.status }))
      },
      image: { src: image.currentSrc, complete: image.complete, naturalWidth: image.naturalWidth }
    };
  });
  const doc = await cdp.send("DOM.getDocument");
  const node = await cdp.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: ".hero-portrait-caption" });
  const platformFonts = node.nodeId
    ? (await cdp.send("CSS.getPlatformFontsForNode", { nodeId: node.nodeId })).fonts
    : [];
  const result = { width, rep, metrics, platformFonts, failedRequests: failed };
  const key = width + "px-run" + rep;
  await fs.writeFile(path.join(OUT, key + ".json"), JSON.stringify(result, null, 2));
  await page.screenshot({ path: path.join(OUT, key + ".png"), fullPage: false });
  rows.push(result);
  await context.close();
}

try {
  for (const width of widths) {
    for (let rep = 1; rep <= repetitions; rep++) await run(width, rep);
  }
} finally {
  await browser.close();
}

const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const summary = widths.map(width => {
  const group = rows.filter(row => row.width === width);
  return {
    width,
    runs: group.length,
    captionWidthMedian: median(group.map(row => row.metrics.caption.width)),
    captionHeightMedian: median(group.map(row => row.metrics.caption.height)),
    lineCountMedian: median(group.map(row => row.metrics.lineCount)),
    clsMedian: median(group.map(row => row.metrics.clsTotal)),
    overflowRuns: group.filter(row => row.metrics.viewport.horizontalOverflow).length,
    clippingRuns: group.filter(row => row.metrics.clipping.outsideParent || row.metrics.clipping.outsideViewport).length,
    failedRequests: group.reduce((sum, row) => sum + row.failedRequests.length, 0),
    platformFonts: [...new Set(group.flatMap(row => row.platformFonts.map(font => font.family)))]
  };
});

const errors = [];
for (const row of rows) {
  const m = row.metrics;
  if (m.caption.width < 100 || m.caption.width > 220) errors.push(`Unexpected intrinsic caption width at ${row.width}px run ${row.rep}: ${m.caption.width}`);
  if (m.lineCount !== 1) errors.push(`Caption wrapped at ${row.width}px run ${row.rep}`);
  if (m.viewport.horizontalOverflow) errors.push(`Horizontal overflow at ${row.width}px run ${row.rep}`);
  if (m.clipping.outsideParent || m.clipping.outsideViewport) errors.push(`Caption clipping at ${row.width}px run ${row.rep}`);
  if (m.clsTotal > 0.01) errors.push(`CLS regression at ${row.width}px run ${row.rep}: ${m.clsTotal}`);
  if (!m.image.complete || m.image.naturalWidth !== 768 || !m.image.src.endsWith("/assets/ruwa-hero-90-768.webp")) errors.push(`Hero image verification failed at ${row.width}px run ${row.rep}`);
  if (row.failedRequests.length) errors.push(`Failed network requests at ${row.width}px run ${row.rep}`);
}
if (rows.length !== widths.length * repetitions) errors.push("Incorrect total run count.");

const report = [
  "# RUWA Mobile Intrinsic Caption Validation",
  "",
  "- This test measures the committed page CSS; no runtime CSS override is injected.",
  "- Viewports: 360×900 and 412×900; DPR 1; mobile emulation.",
  "- Six independent cold-cache browser contexts per viewport (12 total).",
  "- Reference A/B intrinsic medians: 171.00px caption width, 35.1875px height, one text line, CLS 0 at both widths.",
  "",
  "|Viewport|Runs|Caption median width|Height|Text lines|CLS median|Overflow|Clipping|Failed requests|Platform font|",
  "|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|"
];
for (const s of summary) report.push(`|${s.width}px|${s.runs}|${s.captionWidthMedian.toFixed(2)}px|${s.captionHeightMedian.toFixed(4)}px|${s.lineCountMedian}|${s.clsMedian.toFixed(6)}|${s.overflowRuns}/6|${s.clippingRuns}/6|${s.failedRequests}|${s.platformFonts.join(", ") || "not reported"}|`);
report.push("", "## Assertions", "", errors.length ? errors.map(error => "- FAIL: " + error).join("\n") : "- PASS: all geometry, wrapping, CLS, overflow, clipping, image-load, and request assertions passed.", "", "Raw per-run JSON includes caption and parent geometry, text line rectangles, CLS entries, font-face and CDP platform-font evidence, image source, and failed requests.");
await fs.writeFile(path.join(OUT, "all-runs.json"), JSON.stringify({ widths, repetitions, summary, rows, errors }, null, 2));
await fs.writeFile(path.join(OUT, "report.md"), report.join("\n"));
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
}
