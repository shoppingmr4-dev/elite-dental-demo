import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
const out="artifacts/desktop-validation"; await fs.mkdir(out,{recursive:true});
const BASE=process.env.BASELINE_URL, CAND=process.env.CANDIDATE_URL;
const browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
const all=[];
async function run(version,i){
 const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false});
 const page=await context.newPage(),cdp=await context.newCDPSession(page),net=[],held=[];
 cdp.on("Network.requestWillBeSent",e=>net.push({type:"request",url:e.request.url,time:e.timestamp,resourceType:e.type}));
 cdp.on("Network.responseReceived",e=>net.push({type:"response",url:e.response.url,time:e.timestamp,status:e.response.status}));
 cdp.on("Network.loadingFailed",e=>net.push({type:"failed",requestId:e.requestId,error:e.errorText}));
 await cdp.send("Network.enable");await cdp.send("DOM.enable");await cdp.send("CSS.enable");
 await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});
 await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:200*1024,uploadThroughput:96*1024,connectionType:"cellular3g"});
 await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
 let hold=true;
 cdp.on("Fetch.requestPaused",async e=>{if(hold)held.push(e);else try{await cdp.send("Fetch.continueRequest",{requestId:e.requestId})}catch{}});
 await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*Qw3C*.woff2",requestStage:"Request"},{urlPattern:"*Qw3N*.woff2",requestStage:"Request"}]});
 await page.addInitScript(()=>{
  window.__shifts=[];window.__fonts=[];
  new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__shifts.push({time:e.startTime,value:e.value,sources:(e.sources||[]).map(s=>({node:s.node?.nodeName,id:s.node?.id,className:s.node?.className,previousRect:s.previousRect,currentRect:s.currentRect}))}))).observe({type:"layout-shift",buffered:true});
  document.fonts?.addEventListener("loading",e=>window.__fonts.push({type:"loading",time:performance.now(),faces:[...e.fontfaces].map(f=>({family:f.family,weight:f.weight,status:f.status}))}));
  document.fonts?.addEventListener("loadingdone",e=>window.__fonts.push({type:"loadingdone",time:performance.now(),faces:[...e.fontfaces].map(f=>({family:f.family,weight:f.weight,status:f.status}))}));
 });
 const url=version==="baseline"?BASE:CAND;
 await page.goto(url,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForSelector(".hero h1",{timeout:15000});await page.waitForTimeout(300);
 async function capture(stage){
  const dom=await page.evaluate(()=>{
   const sels=[".hero",".hero-grid",".hero-copy",".hero h1",".hero-lead",".hero-visual",".hero-portrait",".hero-portrait-caption"];
   const out={};for(const sel of sels){const e=document.querySelector(sel);if(!e)continue;const r=e.getBoundingClientRect(),s=getComputedStyle(e),range=document.createRange();range.selectNodeContents(e);out[sel]={rect:{x:r.x,y:r.y,width:r.width,height:r.height,top:r.top,right:r.right,bottom:r.bottom,left:r.left},lines:[...range.getClientRects()].map(q=>({x:q.x,y:q.y,width:q.width,height:q.height})),fontFamily:s.fontFamily,fontWeight:s.fontWeight,fontSize:s.fontSize,lineHeight:s.lineHeight,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth};}
   return {elements:out,viewport:{width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth,overflow:document.documentElement.scrollWidth>innerWidth},fontStatus:document.fonts.status,fontFaces:[...document.fonts].map(f=>({family:f.family,weight:f.weight,status:f.status})),fonts:window.__fonts,shifts:window.__shifts,paint:performance.getEntriesByType("paint").map(e=>({name:e.name,startTime:e.startTime}))};
  });
  const platform={};const {root}=await cdp.send("DOM.getDocument");
  for(const sel of [".hero h1",".hero-lead",".hero-portrait-caption"]){const {nodeId}=await cdp.send("DOM.querySelector",{nodeId:root.nodeId,selector:sel});if(nodeId)platform[sel]=(await cdp.send("CSS.getPlatformFontsForNode",{nodeId})).fonts;}
  const tag=`${String(i).padStart(2,"0")}-${version}-${stage}`;
  await fs.writeFile(path.join(out,tag+".json"),JSON.stringify({version,index:i,stage,dom,platform,network:net},null,2));
  const shot=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});
  await fs.writeFile(path.join(out,tag+".png"),Buffer.from(shot.data,"base64"));
  return dom;
 }
 const fallback=await capture("fallback");
 if(!held.length)throw new Error("No IBM Plex font request held; fallback capture invalid");
 hold=false;for(const q of held)await cdp.send("Fetch.continueRequest",{requestId:q.requestId});
 await Promise.race([page.evaluate(()=>document.fonts.ready),new Promise((_,rej)=>setTimeout(()=>rej(Error("Font settlement timeout")),20000))]);
 await page.waitForTimeout(700);const settled=await capture("settled");
 all.push({version,index:i,fallback,settled,heldFontRequests:held.length});
 await context.close();
}
try{for(let i=1;i<=6;i++){const first=i%2?"baseline":"candidate";await run(first,i);await run(first==="baseline"?"candidate":"baseline",i);}}finally{await browser.close();}
await fs.writeFile(path.join(out,"desktop-all-results.json"),JSON.stringify({viewport:"1440x900",dpr:1,network:{rttMs:150,downMbps:1.6,upKbps:768},cpuSlowdown:4,runs:all},null,2));
const report=["# RUWA Desktop Validation","", "1440×900, DPR 1, six alternating cold-cache runs per version. This is Chromium evidence, not Lighthouse.", "", "|Version|Run|Hero copy width fallback→settled|Caption width fallback→settled|Overflow|", "|---|---:|---:|---:|---|"];
for(const r of all){const a=r.fallback.elements[".hero-copy"]?.rect.width,b=r.settled.elements[".hero-copy"]?.rect.width,c=r.fallback.elements[".hero-portrait-caption"]?.rect.width,d=r.settled.elements[".hero-portrait-caption"]?.rect.width;report.push(`|${r.version}|${r.index}|${a}→${b}|${c}→${d}|${r.settled.viewport.overflow}|`);}
report.push("","Review all JSON and screenshots for platform fonts, shifts, overflow, and clipping before acceptance.");
await fs.writeFile(path.join(out,"desktop-validation-report.md"),report.join("\n"));
