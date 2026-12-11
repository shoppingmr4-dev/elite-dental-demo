import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const out = process.env.ARTIFACT_DIR || "artifacts/caption-intrinsic-ab";
const baselineUrl = process.env.BASELINE_URL;
const candidateUrl = process.env.CANDIDATE_URL;
if (!baselineUrl || !candidateUrl) throw new Error("BASELINE_URL and CANDIDATE_URL are required");
await fs.mkdir(out, { recursive: true });

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const results = [];

async function runOne(version, viewport, index) {
  const url = version === "existing-candidate" ? baselineUrl : candidateUrl;
  const isMobile = viewport.width < 600;
  const context = await browser.newContext({
    viewport, deviceScaleFactor: isMobile ? 1.75 : 1,
    isMobile, hasTouch: isMobile
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const network = [];
  cdp.on("Network.requestWillBeSent", e => network.push({event:"request",time:e.timestamp,url:e.request.url,type:e.type}));
  cdp.on("Network.responseReceived", e => network.push({event:"response",time:e.timestamp,url:e.response.url,status:e.response.status,mimeType:e.response.mimeType}));
  cdp.on("Network.loadingFailed", e => network.push({event:"failed",time:e.timestamp,requestId:e.requestId,errorText:e.errorText}));
  await cdp.send("Network.enable");
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});
  await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:200*1024,uploadThroughput:96*1024,connectionType:"cellular3g"});
  await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});

  let holdFonts = true;
  const held = [];
  await cdp.send("Fetch.enable",{patterns:[
    {urlPattern:"*Qw3C*.woff2",requestStage:"Request"},
    {urlPattern:"*Qw3N*.woff2",requestStage:"Request"}
  ]});
  cdp.on("Fetch.requestPaused",async e=>{
    if(holdFonts) held.push(e);
    else { try { await cdp.send("Fetch.continueRequest",{requestId:e.requestId}); } catch {} }
  });

  await page.addInitScript(()=>{
    window.__shifts=[];
    window.__fontEvents=[];
    new PerformanceObserver(list=>{
      for(const e of list.getEntries()) if(!e.hadRecentInput)
        window.__shifts.push({time:e.startTime,value:e.value,sources:(e.sources||[]).map(s=>({
          node:s.node?.nodeName||null,id:s.node?.id||null,className:typeof s.node?.className==="string"?s.node.className:null,
          previousRect:s.previousRect,currentRect:s.currentRect
        }))});
    }).observe({type:"layout-shift",buffered:true});
    document.fonts?.addEventListener("loading",e=>window.__fontEvents.push({type:"loading",time:performance.now(),faces:[...e.fontfaces].map(f=>({family:f.family,weight:f.weight,status:f.status}))}));
    document.fonts?.addEventListener("loadingdone",e=>window.__fontEvents.push({type:"loadingdone",time:performance.now(),faces:[...e.fontfaces].map(f=>({family:f.family,weight:f.weight,status:f.status}))}));
    document.fonts?.addEventListener("loadingerror",e=>window.__fontEvents.push({type:"loadingerror",time:performance.now(),faces:[...e.fontfaces].map(f=>({family:f.family,weight:f.weight,status:f.status}))}));
  });

  const tag = `${viewport.width}x${viewport.height}-${String(index).padStart(2,"0")}-${version}`;
  await page.goto(url,{waitUntil:"domcontentloaded",timeout:45000});
  await page.waitForSelector(".hero-portrait-caption",{timeout:15000});
  await page.waitForTimeout(250);

  async function capture(stage) {
    const dom = await page.evaluate(()=>{
      const sels=[".hero",".hero-grid",".hero-copy",".hero h1",".hero-lead",".hero-visual",".hero-portrait",".hero-portrait-caption"];
      const nodes={};
      for(const sel of sels){
        const el=document.querySelector(sel); if(!el) {nodes[sel]=null;continue;}
        const r=el.getBoundingClientRect(),cs=getComputedStyle(el),range=document.createRange();
        range.selectNodeContents(el);
        nodes[sel]={rect:{x:r.x,y:r.y,width:r.width,height:r.height,top:r.top,right:r.right,bottom:r.bottom,left:r.left},
          lineRects:[...range.getClientRects()].map(x=>({x:x.x,y:x.y,width:x.width,height:x.height})),
          computed:{width:cs.width,maxWidth:cs.maxWidth,minWidth:cs.minWidth,fontFamily:cs.fontFamily,fontWeight:cs.fontWeight,fontSize:cs.fontSize,lineHeight:cs.lineHeight,boxSizing:cs.boxSizing},
          scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,text:el.innerText};
      }
      const caption=document.querySelector(".hero-portrait-caption");
      const hero=document.querySelector(".hero");
      return {nodes,document:{scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth,
        bodyScrollWidth:document.body.scrollWidth,viewportWidth:innerWidth,overflowX:document.documentElement.scrollWidth>innerWidth},
        captionClipped:caption?caption.scrollWidth>caption.clientWidth:false,
        heroClipped:hero?hero.scrollWidth>hero.clientWidth:false,
        image:document.querySelector(".hero-portrait")?{src:document.querySelector(".hero-portrait").currentSrc,
          naturalWidth:document.querySelector(".hero-portrait").naturalWidth,naturalHeight:document.querySelector(".hero-portrait").naturalHeight}:null};
    });
    const platformFonts={};
    for(const sel of [".hero h1",".hero-lead",".hero-portrait-caption"]){
      const {root}=await cdp.send("DOM.getDocument");
      const {nodeId}=await cdp.send("DOM.querySelector",{nodeId:root.nodeId,selector:sel});
      if(nodeId) platformFonts[sel]=(await cdp.send("CSS.getPlatformFontsForNode",{nodeId})).fonts;
    }
    const browserMetrics=await page.evaluate(()=>({
      readyState:document.readyState,fontStatus:document.fonts.status,
      fontFaces:[...document.fonts].map(f=>({family:f.family,weight:f.weight,status:f.status})),
      fontEvents:window.__fontEvents,layoutShifts:window.__shifts,
      cls:window.__shifts.reduce((s,x)=>s+x.value,0)
    }));
    const payload={version,viewport,index,stage,capturedAt:new Date().toISOString(),dom,platformFonts,browserMetrics,networkFailures:network.filter(x=>x.event==="failed")};
    await fs.writeFile(path.join(out,`${tag}-${stage}.json`),JSON.stringify(payload,null,2));
    const shot=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});
    await fs.writeFile(path.join(out,`${tag}-${stage}.png`),Buffer.from(shot.data,"base64"));
    return payload;
  }

  const fallback=await capture("fonts-held");
  if(held.length===0) throw new Error(`No target WOFF2 requests intercepted in ${tag}; fallback stage is invalid.`);
  const heldFontRequestCount=held.length;
  holdFonts=false;
  for(const req of held.splice(0)) await cdp.send("Fetch.continueRequest",{requestId:req.requestId});
  await Promise.race([
    page.evaluate(()=>document.fonts.ready),
    new Promise((_,reject)=>setTimeout(()=>reject(new Error("document.fonts.ready timed out after 20s")),20000))
  ]);
  await page.waitForTimeout(1000);
  const settled=await capture("fonts-settled");
  await fs.writeFile(path.join(out,`${tag}-network.json`),JSON.stringify(network,null,2));
  const result={version,viewport,index,fallback,settled,heldFontRequestCount,networkRequestCount:network.length};
  results.push(result);
  await context.close();
}

try {
  for(const viewport of [{width:412,height:823},{width:1440,height:900}]){
    for(let i=1;i<=6;i++){
      const first=i%2===1?"existing-candidate":"intrinsic-width";
      await runOne(first,viewport,i);
      await runOne(first==="existing-candidate"?"intrinsic-width":"existing-candidate",viewport,i);
      console.log(`Completed ${viewport.width}px pair ${i}/6`);
    }
  }
} finally { await browser.close(); }

const summary={viewports:[{width:412,height:823},{width:1440,height:900}],runsPerVersionPerViewport:6,
  cacheDisabled:true,network:{latencyMs:150,downloadBytesPerSecond:204800,uploadBytesPerSecond:98304},cpuSlowdown:4,results};
await fs.writeFile(path.join(out,"all-results.json"),JSON.stringify(summary,null,2));
function median(a){const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)]}
const lines=["# RUWA intrinsic caption width A/B","",
"Controlled Chromium experiment. Six independent cold-cache runs per version at 412×823 and 1440×900.",
"Font requests are held for the fallback snapshot, then released before the settled snapshot. Network cache disabled; 150ms RTT; 4× CPU throttling.","",
"| Viewport | Version | Run | Caption width held → settled | Caption height held → settled | CLS after settlement | Font family (CDP) | Overflow |",
"|---|---|---:|---:|---:|---:|---|---|"];
for(const r of results){
 const capA=r.fallback.dom.nodes[".hero-portrait-caption"]?.rect||{};
 const capB=r.settled.dom.nodes[".hero-portrait-caption"]?.rect||{};
 const fonts=r.settled.platformFonts[".hero-portrait-caption"]||[];
 const family=fonts.map(f=>f.familyName).join(", ")||"not reported";
 const overflow=r.settled.dom.document.overflowX||r.settled.dom.captionClipped||r.settled.dom.heroClipped?"YES":"no";
 lines.push(`|${r.viewport.width}×${r.viewport.height}|${r.version}|${r.index}|${capA.width} → ${capB.width}|${capA.height} → ${capB.height}|${r.settled.browserMetrics.cls.toFixed(6)}|${family}|${overflow}|`);
}
for(const width of [412,1440]){
 for(const version of ["existing-candidate","intrinsic-width"]){
  const rs=results.filter(r=>r.viewport.width===width&&r.version===version);
  const cls=rs.map(r=>r.settled.browserMetrics.cls);
  const caption=rs.map(r=>r.settled.dom.nodes[".hero-portrait-caption"].rect.width);
  lines.push("",`## ${width}px — ${version}`,
   `- Median CLS: ${median(cls).toFixed(6)}`,
   `- Median settled caption width: ${median(caption).toFixed(3)}px`,
   `- Failed requests: ${rs.reduce((n,r)=>n+r.settled.networkFailures.length,0)}`,
   `- Horizontal overflow/clipping: ${rs.some(r=>r.settled.dom.document.overflowX||r.settled.dom.captionClipped||r.settled.dom.heroClipped)?"detected":"none"}`);
 }
}
lines.push("","This is a Chromium geometry/CLS comparison, not a Lighthouse performance score. Review per-run JSON, all layout-shift source rectangles, CDP platform fonts, screenshots, and network logs.");
await fs.writeFile(path.join(out,"comparison-report.md"),lines.join("\n"));
