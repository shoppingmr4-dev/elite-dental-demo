import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const BASELINE_SHA = "5fc586099fb2d5652db64f7494ea577ca7e88f8a";
const ASSET_PATH = "assets/ruwa-hero-90-768.webp";
const EXPECTED_GIT_BLOB = "170e1f3df855525aa96f75eface14dd0b7c1c674";
const EXPECTED_BYTES = 23890;
const EXPECTED_SHA256 = "92cd65e6dc729283dd0fdc5242525af1afbd7e6011518bd5a334b1212f4f094a";
const A_PAGE = "https://rawcdn.githack.com/shoppingmr4-dev/elite-dental-demo/5fc586099fb2d5652db64f7494ea577ca7e88f8a/whitening-2026.html";
const B_PAGE = "https://rawcdn.githack.com/shoppingmr4-dev/elite-dental-demo/d5da0af52e40b9ceddb34c06c893fa5ddc7c3ace/whitening-2026-ab-b-test.html";
const A_IMAGE = "https://rawcdn.githack.com/shoppingmr4-dev/elite-dental-demo/5fc586099fb2d5652db64f7494ea577ca7e88f8a/assets/ruwa-hero-90-768.webp";
const B_IMAGE = "https://raw.githubusercontent.com/shoppingmr4-dev/elite-dental-demo/5fc586099fb2d5652db64f7494ea577ca7e88f8a/assets/ruwa-hero-90-768.webp";
const OUT = path.resolve("artifacts/ruwa-hero-delivery-ab-forensic-report");
const ORDER = [
  { label: "A1", group: "A", url: A_PAGE, expectedImage: A_IMAGE },
  { label: "B1", group: "B", url: B_PAGE, expectedImage: B_IMAGE },
  { label: "A2", group: "A", url: A_PAGE, expectedImage: A_IMAGE },
  { label: "B2", group: "B", url: B_PAGE, expectedImage: B_IMAGE },
  { label: "A3", group: "A", url: A_PAGE, expectedImage: A_IMAGE },
  { label: "B3", group: "B", url: B_PAGE, expectedImage: B_IMAGE }
];
const THROTTLE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  cpuSlowdownMultiplier: 4,
  latencyMs: 150,
  downloadBytesPerSecond: 1.6 * 1024 * 1024 / 8,
  uploadBytesPerSecond: 750 * 1024 / 8,
  browserCacheDisabled: true,
  freshBrowserProcessPerSample: true,
  serviceWorkersBypassed: true,
  waitUntil: "load",
  postLoadObservationMs: 2500
};
const results = [];
const redirects = [];
const networkEvents = [];
const integrity = {
  expected: { gitBlob: EXPECTED_GIT_BLOB, bytes: EXPECTED_BYTES, sha256: EXPECTED_SHA256 },
  preflight: {},
  sampleResponses: []
};
const environment = {
  baselineCommit: BASELINE_SHA,
  aPage: A_PAGE,
  bPage: B_PAGE,
  aImage: A_IMAGE,
  bImage: B_IMAGE,
  node: process.version,
  platform: process.platform,
  release: os.release(),
  arch: process.arch,
  cpu: os.cpus()?.[0]?.model || null,
  playwrightVersion: JSON.parse(await readFile("node_modules/playwright/package.json", "utf8")).version,
  chromiumExecutable: chromium.executablePath(),
  throttle: THROTTLE,
  browserSamples: []
};
let fatalIntegrityFailure = null;
await mkdir(OUT, { recursive: true });

const sha256 = buffer => createHash("sha256").update(buffer).digest("hex");
const gitBlobSha = buffer => createHash("sha1").update(Buffer.concat([
  Buffer.from("blob " + buffer.length + "\0"),
  buffer
])).digest("hex");
const median = values => {
  const finite = values.filter(value => Number.isFinite(value)).sort((a, b) => a - b);
  if (!finite.length) return null;
  const middle = Math.floor(finite.length / 2);
  return finite.length % 2 ? finite[middle] : (finite[middle - 1] + finite[middle]) / 2;
};
const round = value => Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
const writeJson = (name, value) => writeFile(path.join(OUT, name), JSON.stringify(value, null, 2) + "\n");
const urlHasHero = value => String(value || "").includes("ruwa-hero-90-768.webp");
const requestChain = request => {
  const urls = [];
  let cursor = request;
  while (cursor) {
    urls.unshift(cursor.url());
    cursor = cursor.redirectedFrom();
  }
  return urls;
};
const isRedirect = status => [301, 302, 303, 307, 308].includes(status);

async function fetchWithRedirects(startUrl, includeCookie) {
  let currentUrl = startUrl;
  const hops = [];
  for (let i = 0; i < 10; i += 1) {
    const headers = includeCookie && new URL(currentUrl).hostname === "rawcdn.githack.com"
      ? { Cookie: "__Http-phish=1" }
      : {};
    const response = await fetch(currentUrl, { redirect: "manual", headers, cache: "no-store" });
    const responseHeaders = Object.fromEntries(response.headers.entries());
    const location = response.headers.get("location");
    hops.push({
      url: currentUrl,
      status: response.status,
      location: location ? new URL(location, currentUrl).href : null,
      headers: responseHeaders
    });
    if (isRedirect(response.status) && location) {
      currentUrl = new URL(location, currentUrl).href;
      continue;
    }
    const body = Buffer.from(await response.arrayBuffer());
    return {
      initialUrl: startUrl,
      finalUrl: currentUrl,
      redirected: hops.length > 1,
      hops,
      status: response.status,
      headers: responseHeaders,
      bytes: body.length,
      sha256: sha256(body),
      gitBlobSha: gitBlobSha(body)
    };
  }
  throw new Error("Redirect loop or more than 10 redirects for " + startUrl);
}

async function run() {
  const asset = await readFile(ASSET_PATH);
  const sourceIntegrity = {
    path: ASSET_PATH,
    bytes: asset.length,
    sha256: sha256(asset),
    gitBlobSha: execFileSync("git", ["hash-object", ASSET_PATH], { encoding: "utf8" }).trim(),
    computedGitBlobSha: gitBlobSha(asset)
  };
  integrity.source = sourceIntegrity;
  if (
    sourceIntegrity.bytes !== EXPECTED_BYTES ||
    sourceIntegrity.sha256 !== EXPECTED_SHA256 ||
    sourceIntegrity.gitBlobSha !== EXPECTED_GIT_BLOB ||
    sourceIntegrity.computedGitBlobSha !== EXPECTED_GIT_BLOB
  ) {
    fatalIntegrityFailure = { stage: "source-asset", expected: integrity.expected, actual: sourceIntegrity };
  }

  if (!fatalIntegrityFailure) {
    try {
      const [aPreflight, bPreflight] = await Promise.all([
        fetchWithRedirects(A_IMAGE, true),
        fetchWithRedirects(B_IMAGE, false)
      ]);
      integrity.preflight = { A: aPreflight, B: bPreflight };
      redirects.push({ stage: "preflight", A: aPreflight.hops, B: bPreflight.hops });
      if ([aPreflight, bPreflight].some(item =>
        item.status !== 200 ||
        item.bytes !== EXPECTED_BYTES ||
        item.sha256 !== EXPECTED_SHA256 ||
        item.gitBlobSha !== EXPECTED_GIT_BLOB ||
        !(item.headers["content-type"] || "").toLowerCase().startsWith("image/webp")
      )) {
        fatalIntegrityFailure = {
          stage: "delivery-preflight",
          expected: integrity.expected,
          A: aPreflight,
          B: bPreflight
        };
      }
    } catch (error) {
      fatalIntegrityFailure = { stage: "delivery-preflight-request", error: String(error?.stack || error) };
    }
  }

  for (const spec of ORDER) {
    if (fatalIntegrityFailure) break;
    let browser;
    let context;
    let page;
    let cdp;
    let traceStarted = false;
    let traceComplete = null;
    const traceEvents = [];
    const sampleNetwork = [];
    const heroRequestIds = new Set();
    const pageErrors = [];
    const consoleErrors = [];
    const responseBodyPromises = [];
    const sampleRedirects = [];
    const sample = {
      label: spec.label,
      group: spec.group,
      pageUrl: spec.url,
      expectedHeroUrl: spec.expectedImage,
      startedAt: new Date().toISOString(),
      status: "started"
    };

    try {
      browser = await chromium.launch({
        headless: true,
        args: ["--no-sandbox", "--disable-dev-shm-usage"]
      });
      const browserVersion = browser.version();
      context = await browser.newContext({
        viewport: THROTTLE.viewport,
        deviceScaleFactor: THROTTLE.deviceScaleFactor,
        isMobile: THROTTLE.isMobile,
        hasTouch: THROTTLE.hasTouch,
        serviceWorkers: "block"
      });
      await context.addCookies([{
        name: "__Http-phish",
        value: "1",
        domain: "rawcdn.githack.com",
        path: "/",
        httpOnly: true,
        secure: true,
        sameSite: "Lax"
      }]);
      page = await context.newPage();
      page.setDefaultNavigationTimeout(90000);
      page.on("pageerror", error => pageErrors.push(String(error)));
      page.on("console", message => {
        if (message.type() === "error") consoleErrors.push(message.text());
      });
      page.on("request", request => {
        if (urlHasHero(request.url()) || requestChain(request).some(urlHasHero)) {
          sampleRedirects.push({
            type: "request",
            url: request.url(),
            resourceType: request.resourceType(),
            method: request.method(),
            chain: requestChain(request)
          });
        }
      });
      page.on("response", response => {
        const request = response.request();
        const chain = requestChain(request);
        if (urlHasHero(response.url()) || chain.some(urlHasHero)) {
          sampleRedirects.push({
            type: "response",
            url: response.url(),
            status: response.status(),
            headers: response.headers(),
            requestChain: chain
          });
          responseBodyPromises.push((async () => {
            try {
              const body = await response.body();
              return {
                sample: spec.label,
                url: response.url(),
                status: response.status(),
                headers: response.headers(),
                bytes: body.length,
                sha256: sha256(body),
                gitBlobSha: gitBlobSha(body),
                requestChain: chain
              };
            } catch (error) {
              return {
                sample: spec.label,
                url: response.url(),
                status: response.status(),
                headers: response.headers(),
                error: String(error),
                requestChain: chain
              };
            }
          })());
        }
      });

      cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.clearBrowserCache");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      await cdp.send("Network.setBypassServiceWorker", { bypass: true });
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: THROTTLE.latencyMs,
        downloadThroughput: THROTTLE.downloadBytesPerSecond,
        uploadThroughput: THROTTLE.uploadBytesPerSecond,
        connectionType: "cellular3g"
      });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE.cpuSlowdownMultiplier });

      cdp.on("Network.requestWillBeSent", event => {
        if (urlHasHero(event.request?.url) || urlHasHero(event.redirectResponse?.url)) {
          heroRequestIds.add(event.requestId);
          sampleNetwork.push({
            method: "Network.requestWillBeSent",
            requestId: event.requestId,
            timestamp: event.timestamp,
            wallTime: event.wallTime,
            url: event.request?.url,
            resourceType: event.type,
            redirectResponse: event.redirectResponse ? {
              url: event.redirectResponse.url,
              status: event.redirectResponse.status,
              headers: event.redirectResponse.headers,
              encodedDataLength: event.redirectResponse.encodedDataLength
            } : null
          });
        }
      });
      cdp.on("Network.responseReceived", event => {
        if (urlHasHero(event.response?.url)) {
          heroRequestIds.add(event.requestId);
          sampleNetwork.push({
            method: "Network.responseReceived",
            requestId: event.requestId,
            timestamp: event.timestamp,
            type: event.type,
            response: event.response
          });
        }
      });
      cdp.on("Network.responseReceivedExtraInfo", event => {
        if (heroRequestIds.has(event.requestId)) {
          sampleNetwork.push({
            method: "Network.responseReceivedExtraInfo",
            requestId: event.requestId,
            statusCode: event.statusCode,
            headers: event.headers
          });
        }
      });
      cdp.on("Network.loadingFinished", event => {
        if (heroRequestIds.has(event.requestId)) {
          sampleNetwork.push({
            method: "Network.loadingFinished",
            requestId: event.requestId,
            timestamp: event.timestamp,
            encodedDataLength: event.encodedDataLength
          });
        }
      });
      cdp.on("Network.loadingFailed", event => {
        if (heroRequestIds.has(event.requestId)) {
          sampleNetwork.push({
            method: "Network.loadingFailed",
            requestId: event.requestId,
            timestamp: event.timestamp,
            errorText: event.errorText,
            canceled: event.canceled,
            blockedReason: event.blockedReason
          });
        }
      });
      cdp.on("Tracing.dataCollected", event => traceEvents.push(...event.value));
      traceComplete = new Promise(resolve => cdp.once("Tracing.tracingComplete", resolve));
      await cdp.send("Tracing.start", {
        transferMode: "ReportEvents",
        categories: "devtools.timeline,v8.execute,blink.user_timing,loading,disabled-by-default-devtools.timeline"
      });
      traceStarted = true;

      await page.addInitScript(() => {
        window.__ruwaAbLcp = [];
        try {
          new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
              const element = entry.element;
              window.__ruwaAbLcp.push({
                startTime: entry.startTime,
                renderTime: entry.renderTime,
                loadTime: entry.loadTime,
                size: entry.size,
                url: entry.url || "",
                tag: element?.tagName || "",
                className: typeof element?.className === "string" ? element.className : ""
              });
            }
          }).observe({ type: "largest-contentful-paint", buffered: true });
        } catch (error) {
          window.__ruwaAbLcpError = String(error);
        }
      });

      const navigationResponse = await page.goto(spec.url, { waitUntil: "load", timeout: 90000 });
      sample.document = {
        status: navigationResponse?.status() ?? null,
        url: navigationResponse?.url() ?? null,
        headers: navigationResponse ? await navigationResponse.allHeaders() : null
      };
      await page.waitForTimeout(THROTTLE.postLoadObservationMs);

      const measured = await page.evaluate(async () => {
        const image = document.querySelector(".hero-portrait");
        const lcpEntries = window.__ruwaAbLcp || [];
        const lcp = lcpEntries.at(-1) || null;
        const nav = performance.getEntriesByType("navigation")[0];
        const heroUrl = image ? (image.currentSrc || image.src) : "";
        const resourceEntries = heroUrl
          ? performance.getEntriesByType("resource").filter(entry => entry.name === heroUrl)
          : [];
        const resource = resourceEntries.at(-1) || null;
        const preload = [...document.querySelectorAll('link[rel="preload"][as="image"]')]
          .find(link => link.href === heroUrl) || null;
        let decodeMs = null;
        if (image && image.complete && image.naturalWidth) {
          const start = performance.now();
          try { await image.decode(); } catch {}
          decodeMs = performance.now() - start;
        }
        const fields = [
          "startTime", "duration", "fetchStart", "domainLookupStart", "domainLookupEnd",
          "connectStart", "secureConnectionStart", "connectEnd", "requestStart",
          "responseStart", "responseEnd", "transferSize", "encodedBodySize",
          "decodedBodySize", "nextHopProtocol", "workerStart", "responseStatus"
        ];
        const timing = resource ? Object.fromEntries(fields.map(key => [key, resource[key] ?? null])) : null;
        const navFields = [
          "startTime", "duration", "fetchStart", "domainLookupStart", "domainLookupEnd",
          "connectStart", "secureConnectionStart", "connectEnd", "requestStart",
          "responseStart", "responseEnd", "domContentLoadedEventEnd", "loadEventEnd",
          "transferSize", "encodedBodySize", "decodedBodySize", "nextHopProtocol"
        ];
        const navTiming = nav ? Object.fromEntries(navFields.map(key => [key, nav[key] ?? null])) : null;
        return {
          title: document.title,
          hasExpectedRuwaContent: document.body.innerText.includes("تبييض الأسنان"),
          userAgent: navigator.userAgent,
          viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
          fcpMs: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null,
          lcp,
          lcpCandidateCount: lcpEntries.length,
          lcpObserverError: window.__ruwaAbLcpError || null,
          navigation: navTiming,
          heroImage: image ? {
            currentSrc: image.currentSrc,
            src: image.src,
            complete: image.complete,
            naturalWidth: image.naturalWidth,
            naturalHeight: image.naturalHeight,
            fetchPriority: image.fetchPriority || image.getAttribute("fetchpriority"),
            decoding: image.decoding,
            loading: image.loading,
            decodeMs,
            preloadHref: preload?.href || null,
            preloadMatchesImage: !!preload && preload.href === heroUrl,
            resourceEntryCount: resourceEntries.length,
            resourceTiming: timing
          } : null
        };
      });

      const heroResponseBodies = await Promise.all(responseBodyPromises);
      const goodBody = heroResponseBodies.find(item => item.status === 200 && !item.error);
      const phaseResource = measured.heroImage?.resourceTiming;
      const lcp = measured.lcp;
      const nav = measured.navigation;
      const heroStart = Number.isFinite(phaseResource?.startTime) && phaseResource.startTime > 0
        ? phaseResource.startTime
        : null;
      const heroEnd = Number.isFinite(phaseResource?.responseEnd) && phaseResource.responseEnd > 0
        ? phaseResource.responseEnd
        : (Number.isFinite(lcp?.loadTime) && lcp.loadTime > 0 ? lcp.loadTime : null);
      const phases = {
        ttfbMs: Number.isFinite(nav?.responseStart) && nav.responseStart > 0 ? round(nav.responseStart) : null,
        resourceLoadDelayMs: heroStart !== null && Number.isFinite(nav?.responseEnd) && nav.responseEnd > 0
          ? round(heroStart - nav.responseEnd) : null,
        resourceLoadDurationMs: heroStart !== null && heroEnd !== null
          ? round(heroEnd - heroStart) : null,
        elementRenderDelayMs: heroEnd !== null && Number.isFinite(lcp?.startTime)
          ? round(lcp.startTime - heroEnd) : null
      };
      const uniqueRequestIds = [...new Set(sampleNetwork
        .filter(item => item.method === "Network.requestWillBeSent" && urlHasHero(item.url))
        .map(item => item.requestId))];
      sample.measurements = {
        lcpMs: round(lcp?.startTime),
        fcpMs: round(measured.fcpMs),
        lcpElement: lcp ? { tag: lcp.tag, className: lcp.className, url: lcp.url } : null,
        phases,
        heroRequest: {
          expectedUrl: spec.expectedImage,
          currentSrc: measured.heroImage?.currentSrc || null,
          responseStatus: goodBody?.status ?? null,
          contentType: goodBody?.headers?.["content-type"] || null,
          contentEncoding: goodBody?.headers?.["content-encoding"] || null,
          bytes: goodBody?.bytes ?? null,
          sha256: goodBody?.sha256 ?? null,
          gitBlobSha: goodBody?.gitBlobSha ?? null,
          transferBytes: sampleNetwork
            .filter(item => item.method === "Network.loadingFinished")
            .reduce((sum, item) => sum + (item.encodedDataLength || 0), 0),
          cdpRequestCount: uniqueRequestIds.length,
          cdpRequestIds: uniqueRequestIds
        },
        heroImage: measured.heroImage,
        navigation: measured.navigation
      };
      sample.browser = { version: browserVersion, userAgent: measured.userAgent };
      sample.errors = { page: pageErrors, console: consoleErrors };
      sample.redirects = sampleRedirects;
      sample.networkEvents = sampleNetwork;
      sample.status = "completed";
      sample.finishedAt = new Date().toISOString();

      const responseIntegrityFailure = heroResponseBodies.some(item =>
        item.status === 200 &&
        (item.bytes !== EXPECTED_BYTES || item.sha256 !== EXPECTED_SHA256 || item.gitBlobSha !== EXPECTED_GIT_BLOB)
      );
      if (
        !measured.heroImage?.naturalWidth ||
        measured.heroImage.naturalWidth !== 768 ||
        measured.heroImage.naturalHeight !== 1152 ||
        !goodBody ||
        goodBody.bytes !== EXPECTED_BYTES ||
        goodBody.sha256 !== EXPECTED_SHA256 ||
        goodBody.gitBlobSha !== EXPECTED_GIT_BLOB ||
        !(goodBody.headers?.["content-type"] || "").toLowerCase().startsWith("image/webp") ||
        responseIntegrityFailure
      ) {
        fatalIntegrityFailure = {
          stage: "browser-sample-" + spec.label,
          expected: integrity.expected,
          actual: { heroImage: measured.heroImage, responseBodies: heroResponseBodies }
        };
        sample.status = "integrity-failure";
      }
      integrity.sampleResponses.push(...heroResponseBodies);
      redirects.push({ sample: spec.label, document: sample.document, hero: sampleRedirects });
      networkEvents.push({ sample: spec.label, events: sampleNetwork });
      results.push(sample);

      if (traceStarted) {
        await cdp.send("Tracing.end");
        await traceComplete;
        traceStarted = false;
      }
      await writeFile(path.join(OUT, "trace-" + spec.label + ".json"), JSON.stringify({
        metadata: { sample: spec.label, pageUrl: spec.url, chromium: browserVersion },
        traceEvents
      }));
    } catch (error) {
      sample.status = "failed";
      sample.error = String(error?.stack || error);
      sample.finishedAt = new Date().toISOString();
      results.push(sample);
      if (traceStarted && cdp) {
        try {
          await cdp.send("Tracing.end");
          await Promise.race([traceComplete, new Promise(resolve => setTimeout(resolve, 10000))]);
          await writeFile(path.join(OUT, "trace-" + spec.label + ".json"), JSON.stringify({
            metadata: { sample: spec.label, pageUrl: spec.url, failed: true, error: String(error) },
            traceEvents
          }));
        } catch {}
      }
    } finally {
      try { await context?.close(); } catch {}
      try { await browser?.close(); } catch {}
    }
    await writeJson("integrity.json", integrity);
    await writeJson("redirects.json", redirects);
    await writeJson("network-events.json", networkEvents);
    await writeJson("environment.json", environment);
  }

  const complete = results.filter(item => item.status === "completed" && item.measurements);
  const groupStats = {};
  for (const group of ["A", "B"]) {
    const rows = complete.filter(item => item.group === group);
    groupStats[group] = {
      sampleCount: rows.length,
      medianLcpMs: median(rows.map(item => item.measurements.lcpMs)),
      medianFcpMs: median(rows.map(item => item.measurements.fcpMs)),
      medianTtfbMs: median(rows.map(item => item.measurements.phases.ttfbMs)),
      medianResourceLoadDelayMs: median(rows.map(item => item.measurements.phases.resourceLoadDelayMs)),
      medianResourceLoadDurationMs: median(rows.map(item => item.measurements.phases.resourceLoadDurationMs)),
      medianElementRenderDelayMs: median(rows.map(item => item.measurements.phases.elementRenderDelayMs))
    };
  }
  const pairs = ["1", "2", "3"].map(number => {
    const a = complete.find(item => item.label === "A" + number);
    const b = complete.find(item => item.label === "B" + number);
    return {
      pair: number,
      aLcpMs: a?.measurements?.lcpMs ?? null,
      bLcpMs: b?.measurements?.lcpMs ?? null,
      bMinusAMs: a && b ? round(b.measurements.lcpMs - a.measurements.lcpMs) : null,
      bFaster: a && b ? b.measurements.lcpMs < a.measurements.lcpMs : null
    };
  });
  const allSixValid = results.length === 6 && complete.length === 6 && !fatalIntegrityFailure &&
    complete.every(item =>
      item.measurements.lcpMs !== null &&
      item.measurements.fcpMs !== null &&
      item.measurements.lcpElement?.tag === "IMG" &&
      String(item.measurements.lcpElement?.className || "").includes("hero-portrait")
    );
  let verdict = "RESULTS INCONCLUSIVE";
  let verdictReason = "The six valid alternating samples and integrity checks were not all completed.";
  if (allSixValid) {
    const wins = pairs.filter(pair => pair.bFaster === true).length;
    const aMedian = groupStats.A.medianLcpMs;
    const bMedian = groupStats.B.medianLcpMs;
    const improvementPct = aMedian > 0 ? ((aMedian - bMedian) / aMedian) * 100 : 0;
    if (improvementPct >= 5 && wins === 3) {
      verdict = "DIRECT ORIGIN IMPROVES LCP";
      verdictReason = "B reduced median LCP by at least 5% and was faster in all three paired comparisons.";
    } else if (bMedian >= aMedian && wins <= 1) {
      verdict = "DIRECT ORIGIN DOES NOT IMPROVE LCP";
      verdictReason = "B did not reduce median LCP and was not consistently faster in paired comparisons.";
    } else {
      verdict = "RESULTS INCONCLUSIVE";
      verdictReason = "The median difference did not meet the 5% improvement threshold with consistent 3/3 paired wins; three samples per condition are directional only.";
    }
  }
  if (complete.length === 0) {
    verdictReason = "NOT EXECUTED — NO VALID A/B MEASUREMENTS. " +
      (fatalIntegrityFailure ? "Integrity or preflight failure: " + fatalIntegrityFailure.stage : "No valid A/B sample completed.");
  }

  const csvHeaders = [
    "sample","group","status","lcp_ms","fcp_ms","ttfb_ms","resource_load_delay_ms",
    "resource_load_duration_ms","element_render_delay_ms","lcp_tag","lcp_class",
    "hero_status","hero_mime","hero_content_encoding","hero_bytes","hero_sha256",
    "hero_transfer_bytes","hero_request_count","preload_matches_image","resource_entry_count",
    "decode_ms","document_status","page_url","hero_url","page_errors","console_errors"
  ];
  const csvRows = results.map(item => {
    const m = item.measurements || {};
    const h = m.heroRequest || {};
    const im = m.heroImage || {};
    const values = [
      item.label,item.group,item.status,m.lcpMs,m.fcpMs,m.phases?.ttfbMs,
      m.phases?.resourceLoadDelayMs,m.phases?.resourceLoadDurationMs,m.phases?.elementRenderDelayMs,
      m.lcpElement?.tag,m.lcpElement?.className,h.responseStatus,h.contentType,h.contentEncoding,
      h.bytes,h.sha256,h.transferBytes,h.cdpRequestCount,im.preloadMatchesImage,im.resourceEntryCount,
      im.decodeMs,item.document?.status,item.pageUrl,h.currentSrc || im.currentSrc,
      (item.errors?.page || []).join(" | "),(item.errors?.console || []).join(" | ")
    ];
    return values.map(value => {
      const cell = value === null || value === undefined ? "" : String(value);
      return '"' + cell.replaceAll('"', '""') + '"';
    }).join(",");
  });
  await writeFile(path.join(OUT, "results.csv"), [csvHeaders.join(","), ...csvRows].join("\n") + "\n");

  const report = [
    "# RUWA — Forensic Hero Delivery A/B Report",
    "",
    "- Source baseline commit: " + BASELINE_SHA,
    "- A page: " + A_PAGE,
    "- B page: " + B_PAGE,
    "- Exact order: A1 → B1 → A2 → B2 → A3 → B3",
    "- Samples completed: " + complete.length + "/6",
    "- Browser cache: fresh Chromium process per sample, new context, browser cache disabled and cleared, service workers bypassed",
    "- CDN edge cache: cannot be flushed from the runner; cache headers are preserved in the integrity and network records",
    "",
    "## Integrity",
    "",
    "- Source asset Git blob SHA: " + (integrity.source?.gitBlobSha || "not verified"),
    "- Source asset SHA-256: " + (integrity.source?.sha256 || "not verified"),
    "- Source asset bytes: " + (integrity.source?.bytes ?? "not verified"),
    "- Both image endpoints preflighted before measurements: " + (integrity.preflight.A && integrity.preflight.B ? "yes" : "no"),
    "- Integrity failure: " + (fatalIntegrityFailure ? JSON.stringify(fatalIntegrityFailure) : "none"),
    "",
    "## Environment and throttling",
    "",
    "See environment.json for the full runner, browser, Playwright and throttling configuration.",
    "",
    "## A/B measurements",
    "",
    "| Group | n | Median LCP (ms) | Median FCP (ms) | TTFB (ms) | Resource Load Delay (ms) | Resource Load Duration (ms) | Element Render Delay (ms) |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
    ...["A","B"].map(group => {
      const s = groupStats[group];
      return "| " + group + " | " + s.sampleCount + " | " +
        [s.medianLcpMs,s.medianFcpMs,s.medianTtfbMs,s.medianResourceLoadDelayMs,s.medianResourceLoadDurationMs,s.medianElementRenderDelayMs]
          .map(value => value === null ? "n/a" : round(value)).join(" | ") + " |";
    }),
    "",
    "## Paired comparisons",
    "",
    "| Pair | A LCP (ms) | B LCP (ms) | B − A (ms) | B faster? |",
    "|---|---:|---:|---:|---|",
    ...pairs.map(pair => "| " + pair.pair + " | " + (pair.aLcpMs ?? "n/a") + " | " + (pair.bLcpMs ?? "n/a") + " | " + (pair.bMinusAMs ?? "n/a") + " | " + (pair.bFaster === null ? "n/a" : pair.bFaster ? "yes" : "no") + " |"),
    "",
    "## Verdict",
    "",
    "**" + verdict + "**",
    "",
    verdictReason,
    "",
    "Three samples per condition are directional evidence, not statistical certainty.",
    "",
    "Lighthouse note: the existing RUWA workflow also runs ordinary local-server Lighthouse checks. Those results are not this public-origin A/B comparison and are not mixed into these figures. No local Lighthouse run was substituted for the six controlled public-browser samples.",
    "",
    "## Files",
    "",
    "results.csv — sample-level measurements",
    "integrity.json — source and response integrity plus preflight headers",
    "environment.json — runner, browser and throttling settings",
    "redirects.json — document and hero redirects",
    "network-events.json — CDP request/response/loading events",
    "trace-A1.json through trace-B3.json — Chromium trace events where captured"
  ].join("\n");
  await writeFile(path.join(OUT, "report.md"), report + "\n");
  await writeJson("integrity.json", integrity);
  await writeJson("environment.json", environment);
  await writeJson("redirects.json", redirects);
  await writeJson("network-events.json", networkEvents);

  console.log("RUWA HERO DELIVERY A/B RESULT");
  console.log(JSON.stringify({
    status: complete.length === 6 && !fatalIntegrityFailure ? "COMPLETED" : "INCOMPLETE",
    baselineCommit: BASELINE_SHA,
    bPage: B_PAGE,
    groupStats,
    pairs,
    verdict,
    verdictReason,
    artifactDirectory: OUT
  }, null, 2));

  if (!allSixValid || fatalIntegrityFailure) {
    throw new Error("A/B experiment did not produce six valid, integrity-verified samples. See the uploaded forensic report.");
  }
}

await run();
