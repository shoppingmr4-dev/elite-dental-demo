import { chromium } from 'playwright';

const baseURL = process.env.BASE_URL;
if (!baseURL) throw new Error('BASE_URL is required');

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true
  });

  await page.addInitScript(() => {
    window.__ruwaPerfDiagnostics = { lcp: [], longTasks: [] };
    try {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          const el = entry.element;
          window.__ruwaPerfDiagnostics.lcp.push({
            startTime: Math.round(entry.startTime * 100) / 100,
            renderTime: Math.round((entry.renderTime || 0) * 100) / 100,
            loadTime: Math.round((entry.loadTime || 0) * 100) / 100,
            size: entry.size,
            url: entry.url || '',
            tag: el?.tagName || '',
            className: typeof el?.className === 'string' ? el.className : '',
            id: el?.id || ''
          });
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {}
    try {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          window.__ruwaPerfDiagnostics.longTasks.push({
            startTime: Math.round(entry.startTime * 100) / 100,
            duration: Math.round(entry.duration * 100) / 100,
            name: entry.name
          });
        }
      }).observe({ type: 'longtask', buffered: true });
    } catch {}
  });

  const navigationStarted = Date.now();
  await page.goto(baseURL, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(3500);

  const result = await page.evaluate(async () => {
    const img = document.querySelector('.hero-portrait');
    const beforeDecode = performance.now();
    if (img && !img.complete) {
      await new Promise(resolve => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      });
    }
    let decodeMs = null;
    if (img?.decode) {
      const started = performance.now();
      try { await img.decode(); decodeMs = Math.round((performance.now() - started) * 100) / 100; }
      catch { decodeMs = -1; }
    }
    const resource = img ? performance.getEntriesByName(new URL(img.currentSrc || img.src).href).map(r => ({
      name: r.name,
      startTime: Math.round(r.startTime * 100) / 100,
      responseEnd: Math.round(r.responseEnd * 100) / 100,
      duration: Math.round(r.duration * 100) / 100,
      transferSize: r.transferSize,
      encodedBodySize: r.encodedBodySize,
      decodedBodySize: r.decodedBodySize,
      initiatorType: r.initiatorType
    })) : [];
    const rect = img?.getBoundingClientRect();
    const style = img ? getComputedStyle(img) : null;
    const lcp = window.__ruwaPerfDiagnostics?.lcp || [];
    return {
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      navigation: performance.getEntriesByType('navigation').map(n => ({
        domContentLoaded: Math.round(n.domContentLoadedEventEnd * 100) / 100,
        loadEventEnd: Math.round(n.loadEventEnd * 100) / 100,
        responseEnd: Math.round(n.responseEnd * 100) / 100
      })),
      lcpEntries: lcp,
      finalLcp: lcp.at(-1) || null,
      heroImage: img ? {
        currentSrc: img.currentSrc,
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        decodeMs,
        rect: rect ? { top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height } : null,
        style: style ? { opacity: style.opacity, visibility: style.visibility, display: style.display, transform: style.transform, contentVisibility: style.contentVisibility } : null,
        resource
      } : null,
      longTasks: window.__ruwaPerfDiagnostics?.longTasks || [],
      fontsStatus: document.fonts.status
    };
  });

  console.log('RUWA LCP DIAGNOSTICS — mobile 390x844');
  console.log(JSON.stringify(result, null, 2));
  if (!result.heroImage?.naturalWidth) {
    throw new Error('Hero image did not load during LCP diagnostics.');
  }
} finally {
  await browser.close();
}


// Temporary isolated RUWA hero-delivery A/B experiment.
await import('./ruwa-hero-delivery-ab.mjs');
