import assert from "node:assert/strict";
import { chromium } from "playwright";

const baseUrl = process.env.BASE_URL || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto(baseUrl + "/whitening-2026.html", { waitUntil: "domcontentloaded" });
  const result = await page.evaluate(async () => {
    async function pixels(path) {
      const response = await fetch(path, { cache: "no-store" });
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(bitmap, 0, 0);
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      bitmap.close();
      return { width: canvas.width, height: canvas.height, data, bytes: blob.size, type: blob.type };
    }
    const webp = await pixels("/assets/ruwa-hero-90-768.webp");
    const avif = await pixels("/assets/ruwa-hero-portrait-v3.avif");
    if (webp.width !== avif.width || webp.height !== avif.height) {
      return { sameDimensions: false, webp: {width:webp.width,height:webp.height,bytes:webp.bytes}, avif: {width:avif.width,height:avif.height,bytes:avif.bytes} };
    }
    let abs = 0, squared = 0, alphaAbs = 0, count = webp.data.length;
    for (let i = 0; i < count; i++) {
      const delta = webp.data[i] - avif.data[i];
      abs += Math.abs(delta);
      squared += delta * delta;
      if (i % 4 === 3) alphaAbs += Math.abs(delta);
    }
    const mae = abs / count;
    const rmse = Math.sqrt(squared / count);
    return {
      sameDimensions: true,
      dimensions: [webp.width, webp.height],
      webp: { bytes: webp.bytes, type: webp.type },
      avif: { bytes: avif.bytes, type: avif.type },
      byteReductionPercent: Number((100 * (1 - avif.bytes / webp.bytes)).toFixed(2)),
      meanAbsolutePixelError: Number(mae.toFixed(4)),
      rootMeanSquarePixelError: Number(rmse.toFixed(4)),
      alphaMeanAbsoluteError: Number((alphaAbs / (count / 4)).toFixed(4))
    };
  });
  console.log("RUWA HERO IMAGE PIXEL COMPARISON");
  console.log(JSON.stringify(result, null, 2));
  assert.equal(result.sameDimensions, true, "AVIF candidate dimensions differ from the approved WebP");
} finally {
  await browser.close();
}
