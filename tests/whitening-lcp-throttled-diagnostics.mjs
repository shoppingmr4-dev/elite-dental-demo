import { chromium } from 'playwright';

const baseURL = process.env.BASE_URL;
if (!baseURL) throw new Error('BASE_URL is required');

const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (let run = 1; run <= 3; run += 1) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: 1.6 * 1024 * 1024 / 8,
      uploadThroughput: 750 * 1024 / 8,
      connectionType: 'cellular3g'
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    await page.addInitScript(() => {
      window.__ruwaThrottledLcp = [];
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            const el = entry.element;
            window.__ruwaThrottledLcp.push({
              startTime: Math.round(entry.startTime * 10) / 10,
              renderTime: Math.round((entry.renderTime || 0) * 10) / 10,
              loadTime: Math.round((entry.loadTime || 0) * 10) / 10,
              size: entry.size,
              tag: el?.tagName || '',
              className: typeof el?.className === 'string' ? el.className : '',
              url: entry.url || ''
            });
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      } catch {}
    });

    const started = Date.now();
    await page.goto(baseURL, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(2500);
    const result = await page.evaluate(() => {
      const image = document.querySelector('.hero-portrait');
      const lcp = window.__ruwaThrottledLcp || [];
      const nav = performance.getEntriesByType('navigation')[0];
      const resource = image
        ? performance.getEntriesByName(new URL(image.currentSrc || image.src).href).at(-1)
        : null;
      return {
        lcp: lcp.at(-1) || null,
        lcpCandidates: lcp.length,
        navigation: nav ? {
          responseEnd: Math.round(nav.responseEnd),
          domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
          loadEventEnd: Math.round(nav.loadEventEnd)
        } : null,
        heroImage: image ? {
          complete: image.complete,
          naturalWidth: image.naturalWidth,
          resourceStart: resource ? Math.round(resource.startTime) : null,
          resourceEnd: resource ? Math.round(resource.responseEnd) : null,
          transferSize: resource?.transferSize ?? null
        } : null
      };
    });
    results.push({ run, wallClockMs: Date.now() - started, ...result });
    await page.close();
  }
} finally {
  await browser.close();
}

console.log('RUWA MOBILE THROTTLED LCP — 390x844, 4x CPU, 150ms RTT, 1.6Mbps down, 750Kbps up, cache disabled');
console.log(JSON.stringify(results, null, 2));
if (results.some(r => !r.heroImage?.naturalWidth || !r.lcp)) {
  throw new Error('A throttled cold-load run did not produce a loaded hero image and LCP entry.');
}
