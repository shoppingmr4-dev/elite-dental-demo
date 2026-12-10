import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const out = process.env.ARTIFACT_DIR || "artifacts/font-swap-ab";
const baselineUrl = process.env.BASELINE_URL;
const candidateUrl = process.env.CANDIDATE_URL;
if (!baselineUrl || !candidateUrl) throw new Error("BASELINE_URL and CANDIDATE_URL are required");
await fs.mkdir(out, { recursive: true });

const selectors = [".hero", ".hero-copy", ".hero h1", ".hero-lead", ".hero-portrait-caption"];
const results = [];
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

async function runOne(version, index) {
  const url = version === "baseline" ? baselineUrl : candidateUrl;
  const context = await browser.newContext({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const net = [];
  cdp.on("Network.requestWillBeSent", e => net.push({type:"request",time:e.timestamp,url:e.request.url,resourceType:e.type}));
  cdp.on("Network.responseReceived", e => net.push({type:"response",time:e.timestamp,url:e.response.url,status:e.response.status,mimeType:e.response.mimeType}));
  cdp.on("Network.loadingFailed", e => net.push({type:"failed",time:e.timestamp,requestId:e.requestId,errorText:e.errorText}));
  cdp.on("Network.loadingFinished", e => net.push({type:"finished",time:e.timestamp,requestId:e.requestId,encodedDataLength:e.encodedDataLength}));
  await cdp.send("Network.enable");
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  await cdp.send("Network.setCacheDisabled", {cacheDisabled:true});
  await cdp.send("Network.emulateNetworkConditions", {offline:false, latency:150, downloadThroughput:200*1024, uploadThroughput:96*1024, connectionType:"cellular3g"});
  await cdp.send("Emulation.setCPUThrottlingRate", {rate:4});
  const paused = [];
  let holdFonts = true;
  cdp.on("Fetch.requestPaused", async e => {
    if (holdFonts) paused.push(e);
    else {
      try { await cdp.send("Fetch.continueRequest", {requestId:e.requestId}); }
      catch (error) { console.error("Late font continue failed", error.message); }
    }
  });
  await cdp.send("Fetch.enable", {patterns:[
    {urlPattern:"*Qw3C*.woff2",requestStage:"Request"},
    {urlPattern:"*Qw3N*.woff2",requestStage:"Request"}
  ]});
  await page.addInitScript(() => {
    window.__fontEvents=[];
    window.__layoutShifts=[];
    window.__lcpEntries=[];
    new PerformanceObserver(list=>{for(const e of list.getEntries())window.__lcpEntries.push({startTime:e.startTime,size:e.size,element:e.element?.tagName||null,id:e.element?.id||null,className:e.element?.className||null})}).observe({type:"largest-contentful-paint",buffered:true});
    document.addEventListener("DOMContentLoaded",()=>{});
    if(document.fonts){
      document.fonts.addEventListener("loading",e=>window.__fontEvents.push({type:"loading",time:performance.now(),faces:[...e.fontfaces].map(f=>({family:f.family,weight:f.weight,status:f.status}))}));
      document.fonts.addEventListener("loadingdone",e=>window.__fontEvents.push({type:"loadingdone",time:performance.now(),faces:[...e.fontfaces].map(f=>({family:f.family,weight:f.weight,status:f.status}))}));
      document.fonts.addEventListener("loadingerror",e=>window.__fontEvents.push({type:"loadingerror",time:performance.now(),faces:[...e.fontfaces].map(f=>({family:f.family,weight:f.weight,status:f.status}))}));
    }
    new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.__layoutShifts.push({time:e.startTime,value:e.value,sources:(e.sources||[]).map(s=>({node:s.node?.nodeName,id:s.node?.id,className:s.node?.className,previousRect:s.previousRect,currentRect:s.currentRect}))})}).observe({type:"layout-shift",buffered:true});
  });
  const tag = String(index).padStart(2,"0")+"-"+version;
  await page.goto(url,{waitUntil:"domcontentloaded",timeout:45000});
  await page.waitForFunction(()=>document.querySelector(".hero h1") && document.querySelector(".hero-copy"),null,{timeout:15000});
  await page.waitForTimeout(250);
  async function snapshot(stage) {
    const dom = await page.evaluate((sels)=>Object.fromEntries(sels.map(sel=>{
      const el=document.querySelector(sel);if(!el)return [sel,null];
      const r=el.getBoundingClientRect(),cs=getComputedStyle(el),range=document.createRange();
      range.selectNodeContents(el);
      return [sel,{rect:{x:r.x,y:r.y,width:r.width,height:r.height,top:r.top,right:r.right,bottom:r.bottom,left:r.left},
        lineRects:[...range.getClientRects()].map(x=>({x:x.x,y:x.y,width:x.width,height:x.height})),
        computed:{fontFamily:cs.fontFamily,fontWeight:cs.fontWeight,fontSize:cs.fontSize,lineHeight:cs.lineHeight,letterSpacing:cs.letterSpacing},
        text:el.innerText}];
    })),selectors);
    const platformFonts={};
    for(const sel of [".hero h1",".hero-lead",".hero-portrait-caption"]){
      const {root}=await cdp.send("DOM.getDocument");
      const {nodeId}=await cdp.send("DOM.querySelector",{nodeId:root.nodeId,selector:sel});
      if(nodeId) platformFonts[sel]=(await cdp.send("CSS.getPlatformFontsForNode",{nodeId})).fonts;
    }
    const browserMetrics=await page.evaluate(()=>({readyState:document.readyState,fontStatus:document.fonts.status,
      fontFaces:[...document.fonts].map(f=>({family:f.family,weight:f.weight,status:f.status})),
      fontEvents:window.__fontEvents,layoutShifts:window.__layoutShifts,lcpEntries:window.__lcpEntries,
      paint:Object.fromEntries(["first-contentful-paint","largest-contentful-paint"].map(n=>[n,performance.getEntriesByName(n).map(e=>({startTime:e.startTime,duration:e.duration,size:e.size,element:e.element?.tagName||null}))]))}));
    await fs.writeFile(path.join(out,tag+"-"+stage+".json"),JSON.stringify({version,index,stage,time:Date.now(),dom,platformFonts,browserMetrics},null,2));
    const shot=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});
    await fs.writeFile(path.join(out,tag+"-"+stage+".png"),Buffer.from(shot.data,"base64"));
    return {dom,browserMetrics,platformFonts};
  }
  const fallback=await snapshot("fallback-held");
  if(paused.length===0) throw new Error("IBM Plex font requests were not intercepted; fallback stage is invalid.");
  const heldFontRequestCount=paused.length;
  holdFonts = false;
  for(const req of paused.splice(0)) await cdp.send("Fetch.continueRequest",{requestId:req.requestId});
  await Promise.race([
    page.evaluate(()=>document.fonts.ready),
    new Promise((_,reject)=>setTimeout(()=>reject(new Error("document.fonts.ready exceeded 15 seconds after releasing all IBM Plex requests")),15000))
  ]);
  await page.waitForTimeout(1200);
  const settled=await snapshot("settled");
  await fs.writeFile(path.join(out,tag+"-network.json"),JSON.stringify(net,null,2));
  const item={version,index,heldFontRequestCount,fallback,settled,networkEvents:net.length};
  results.push(item);
  await context.close();
  return item;
}

try {
  for(let i=1;i<=6;i++){
    const first=i%2===1?"baseline":"candidate";
    console.log(`Starting pair ${i}/6: ${first} then ${first==="baseline"?"candidate":"baseline"}`);
    await runOne(first,i);
    await runOne(first==="baseline"?"candidate":"baseline",i);
    console.log(`Completed pair ${i}/6`);
  }
} finally { await browser.close(); }

const summary={viewport:"412x823",dpr:1.75,rttMs:150,downloadMbps:1.6,uploadKbps:768,cpuSlowdown:4,
  runsPerVersion:6,results};
await fs.writeFile(path.join(out,"all-results.json"),JSON.stringify(summary,null,2));
function median(a){const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)]}
const lines=["# RUWA font-swap geometry A/B","",
"Conditions: 412×823, DPR 1.75, 150ms RTT, 1.6Mbps down, 768Kbps up, 4× CPU; six alternating cold-cache runs per version.","",
"| Version | Run | Hero copy width (fallback → settled) | Caption width (fallback → settled) | CLS sum |",
"|---|---:|---:|---:|---:|"];
for(const r of results){
 const a=r.fallback.dom[".hero-copy"]?.rect.width,b=r.settled.dom[".hero-copy"]?.rect.width;
 const c=r.fallback.dom[".hero-portrait-caption"]?.rect.width,d=r.settled.dom[".hero-portrait-caption"]?.rect.width;
 const cls=r.settled.browserMetrics.layoutShifts.reduce((s,x)=>s+x.value,0);
 lines.push(`| ${r.version} | ${r.index} | ${a} → ${b} | ${c} → ${d} | ${cls.toFixed(6)} |`);
}
for(const v of ["baseline","candidate"]){
 const rs=results.filter(r=>r.version===v);
 const shifts=rs.map(r=>r.settled.browserMetrics.layoutShifts.reduce((s,x)=>s+x.value,0));
 const widths=rs.map(r=>Math.abs(r.settled.dom[".hero-copy"].rect.width-r.fallback.dom[".hero-copy"].rect.width));
 lines.push("",`## ${v}`,`- Median font-swap Hero copy width change: ${median(widths).toFixed(3)}px`,`- Median recorded CLS after font settlement: ${median(shifts).toFixed(6)}`);
}
lines.push("","Interpretation: this is a controlled geometry/CLS experiment, not a Lighthouse performance score. Review raw stage JSON, screenshots, Network events, actual CDP platform fonts, and layout-shift sources before accepting a fix.");
await fs.writeFile(path.join(out,"final-comparison-report.md"),lines.join("\n"));
