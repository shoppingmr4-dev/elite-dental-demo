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
  const client = await page.context().newCDPSession(page);
  await client.send('Profiler.enable');
  await client.send('Profiler.setSamplingInterval', { interval: 1000 });
  await client.send('Profiler.start');

  await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(5000);

  const { profile } = await client.send('Profiler.stop');
  const nodes = new Map(profile.nodes.map(node => [node.id, node]));
  const rows = [];
  for (const node of profile.nodes) {
    const fn = node.callFrame?.functionName || '(anonymous)';
    const url = node.callFrame?.url || '(inline or runtime)';
    const line = (node.callFrame?.lineNumber ?? -1) + 1;
    const self = (node.hitCount || 0) * (profile.samples ? 1 : 1);
    if (self > 0) rows.push({ samples: self, function: fn, url, line });
  }
  rows.sort((a, b) => b.samples - a.samples);
  const total = rows.reduce((sum, row) => sum + row.samples, 0);
  console.log('CPU PROFILE — mobile 390x844 — 5s after DOMContentLoaded');
  console.log('Total sampled hits:', total);
  console.table(rows.slice(0, 35));

  const heavy = rows.filter(row => row.samples >= 5);
  if (heavy.length) {
    console.log('HOT FUNCTIONS (>=5 samples):');
    for (const row of heavy.slice(0, 20)) {
      console.log(JSON.stringify(row));
    }
  }
  await client.detach();
} finally {
  await browser.close();
}
