import { chromium } from "playwright";
import fs from "node:fs/promises";
const out="artifacts/ruwa-font-swap-cdp";
await fs.mkdir(out,{recursive:true});
const evidence={network:[],console:[],stages:[]};
const browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
const context=await browser.newContext({viewport:{width:412,height:823},deviceScaleFactor:1.75,isMobile:true,hasTouch:true});
const page=await context.newPage();
const cdp=await page.context().newCDPSession(page);
await cdp.send("DOM.enable");
await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:204800,uploadThroughput:98304,connectionType:"cellular3g"});
await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
await cdp.send("CSS.enable");
const pausedFontRequests=[];
let holdFontRequests=true;
cdp.on("Fetch.requestPaused",async request=>{
 if(holdFontRequests){pausedFontRequests.push(request);return;}
 try{await cdp.send("Fetch.continueRequest",{requestId:request.requestId});}catch(e){evidence.console.push({type:"fetch-continue-error",text:String(e)});}
});
await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*Qw3C*.woff2",requestStage:"Request"},{urlPattern:"*Qw3N*.woff2",requestStage:"Request"}]});
for(const event of ["requestWillBeSent","responseReceived","loadingFinished","loadingFailed"]) cdp.on("Network."+event,p=>evidence.network.push({event,at:Date.now(),...p}));
page.on("console",m=>evidence.console.push({type:m.type(),text:m.text()}));
page.on("pageerror",e=>evidence.console.push({type:"pageerror",text:String(e)}));
await page.addInitScript(()=>{window.__fontEvents=[];window.__shifts=[];for(const t of ["loading","loadingdone","loadingerror"])document.fonts.addEventListener(t,e=>window.__fontEvents.push({type:t,time:performance.now(),faces:[...(e.fontfaces||[])].map(f=>({family:f.family,weight:f.weight,status:f.status}))}));try{new PerformanceObserver(l=>{for(const e of l.getEntries())window.__shifts.push({startTime:e.startTime,value:e.value,hadRecentInput:e.hadRecentInput,sources:(e.sources||[]).map(s=>({tag:s.node?.tagName,id:s.node?.id,className:s.node?.className,previousRect:s.previousRect,currentRect:s.currentRect}))})}).observe({type:"layout-shift",buffered:true})}catch{}});
await page.goto("http://127.0.0.1:4173/whitening-2026.html",{waitUntil:"domcontentloaded"});
await page.waitForSelector(".hero h1");
async function capture(label){
 const metrics=await page.evaluate(()=>{const sels=[".hero",".hero-copy",".hero h1",".hero-lead",".hero-visual",".hero-portrait"];const box=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,top:r.top,right:r.right,bottom:r.bottom,left:r.left}};const o={time:performance.now(),readyState:document.readyState,fontStatus:document.fonts.status,fontFaces:[...document.fonts].map(f=>({family:f.family,weight:f.weight,status:f.status})),elements:{},fontEvents:window.__fontEvents,layoutShifts:window.__shifts};for(const s of sels){const e=document.querySelector(s);if(!e)continue;const r=document.createRange();r.selectNodeContents(e);const c=getComputedStyle(e);o.elements[s]={rect:box(e),lineRects:[...r.getClientRects()].map(x=>({x:x.x,y:x.y,width:x.width,height:x.height})),computed:{fontFamily:c.fontFamily,fontSize:c.fontSize,fontWeight:c.fontWeight,lineHeight:c.lineHeight,letterSpacing:c.letterSpacing,display:c.display,visibility:c.visibility},text:e.innerText?.slice(0,500)}}return o});
 const platformFonts={};const d=await cdp.send("DOM.getDocument");for(const pair of [[".hero-copy","heroCopy"],[".hero h1","h1"],[".hero-lead","heroLead"]]){const q=await cdp.send("DOM.querySelector",{nodeId:d.root.nodeId,selector:pair[0]});if(q.nodeId){try{platformFonts[pair[1]]=await cdp.send("CSS.getPlatformFontsForNode",{nodeId:q.nodeId})}catch(e){platformFonts[pair[1]]={error:String(e)}}}}
 const item={label:label,capturedAt:new Date().toISOString(),metrics:metrics,platformFonts:platformFonts};evidence.stages.push(item);
 await fs.writeFile(out+"/"+label+".json",JSON.stringify(item,null,2));const screenshot=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});
 await fs.writeFile(out+"/"+label+".png",Buffer.from(screenshot.data,"base64"));
 await fs.writeFile(out+"/network-events.json",JSON.stringify(evidence.network,null,2));
 await fs.writeFile(out+"/browser-events.json",JSON.stringify({stages:evidence.stages.map(s=>({label:s.label,fontEvents:s.metrics.fontEvents,layoutShifts:s.metrics.layoutShifts})),console:evidence.console},null,2));
 await fs.writeFile(out+"/all-evidence.json",JSON.stringify(evidence,null,2));
}
await capture("01-initial-html-domcontentloaded");
await page.waitForFunction(() => [...document.styleSheets].some(sheet => sheet.href?.includes("local-fonts.css")), null, {timeout:10000});
for(let i=0;i<60 && pausedFontRequests.length===0;i++) await page.waitForTimeout(100);
await capture("02-fallback-fonts-held-pending");
if(pausedFontRequests.length===0) throw new Error("No IBM Plex font requests were intercepted; fallback stage is not proven.");
holdFontRequests=false;
for(const request of pausedFontRequests.splice(0)){
 await cdp.send("Fetch.continueRequest",{requestId:request.requestId});
}

await Promise.race([
 page.evaluate(()=>document.fonts.load('400 16px "IBM Plex Sans Arabic"')),
 new Promise((_,reject)=>setTimeout(()=>reject(new Error("Timed out waiting for IBM Plex Arabic 400 font load")),12000))
]);
await capture("03-after-ibm-400");
await Promise.race([
 page.evaluate(()=>document.fonts.load('700 16px "IBM Plex Sans Arabic"')),
 new Promise((_,reject)=>setTimeout(()=>reject(new Error("Timed out waiting for IBM Plex Arabic 700 font load")),12000))
]);
await capture("04-after-ibm-700");
await page.evaluate(()=>document.fonts.ready);
await page.waitForTimeout(500);
await capture("05-settled");
await fs.writeFile(out+"/network-events.json",JSON.stringify(evidence.network,null,2));
await fs.writeFile(out+"/browser-events.json",JSON.stringify({stages:evidence.stages.map(s=>({label:s.label,fontEvents:s.metrics.fontEvents,layoutShifts:s.metrics.layoutShifts})),console:evidence.console},null,2));
await fs.writeFile(out+"/all-evidence.json",JSON.stringify(evidence,null,2));
const rows=evidence.stages.map(s=>{const e=s.metrics.elements[".hero h1"];const fs=s.platformFonts.h1?.fonts||[];return "| "+s.label+" | "+s.metrics.fontStatus+" | "+(e?e.rect.width.toFixed(2)+" × "+e.rect.height.toFixed(2):"n/a")+" | "+(e?.lineRects.length??"n/a")+" | "+(fs.map(f=>f.familyName+" "+f.postScriptName+" ("+f.glyphCount+" glyphs)").join("; ")||"not reported")+" |"});
const report=["# RUWA browser-level font swap diagnostic","","- Target base commit: 1b6c567f39d4465632b02d59d13cea5763d31150","- Viewport 412×823; DPR 1.75; CPU 4×; RTT 150ms; down 1.6Mbps; up 768Kbps.","- IBM Plex Arabic font requests were held pending by CDP Fetch during fallback captures, then continued and explicitly loaded at 400 and 700.","- No Lighthouse, source CSS edits, font/image modifications, merge, or deployment.","","| Stage | Font status | H1 box | H1 line rects | Actual platform fonts via CDP |","|---|---|---:|---:|---|",...rows,"","Raw JSON, screenshots, Network events, FontFaceSet events, and layout-shift records are in this artifact. No root cause is asserted without interpreting the stage evidence."].join("\n");
await fs.writeFile(out+"/evidence-report.md",report);console.log(report);await browser.close();
