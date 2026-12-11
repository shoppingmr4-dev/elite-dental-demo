import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
const OUT="artifacts/mobile-caption-ab"; await fs.mkdir(OUT,{recursive:true});
const variants=["intrinsic","full-width"], widths=[412,360], results=[];
const browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
async function one(variant,width,rep){
 const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 const page=await context.newPage(),cdp=await context.newCDPSession(page),failed=[];
 await page.addInitScript(()=>{window.__cls=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__cls.push({startTime:e.startTime,value:e.value,hadRecentInput:e.hadRecentInput,sources:(e.sources||[]).map(s=>({node:s.node?.nodeName,id:s.node?.id,className:typeof s.node?.className==="string"?s.node.className:null,previousRect:s.previousRect,currentRect:s.currentRect}))}))).observe({type:"layout-shift",buffered:true});});
 await cdp.send("DOM.enable");await cdp.send("CSS.enable");await cdp.send("Network.enable");await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});
 cdp.on("Network.loadingFailed",e=>failed.push({requestId:e.requestId,errorText:e.errorText}));
 await page.goto("http://127.0.0.1:4175/whitening-2026.html",{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForSelector(".hero-portrait-caption",{timeout:15000});
 const rule=variant==="intrinsic"?"@media(max-width:720px){.hero-portrait-caption{width:auto!important;max-width:min(100%,360px)!important;box-sizing:border-box!important;margin-inline:auto!important}}":"@media(max-width:720px){.hero-portrait-caption{width:100%!important;max-width:min(100%,360px)!important;box-sizing:border-box!important;margin-inline:auto!important}}";
 await page.addStyleTag({content:rule});
 await page.evaluate(async()=>{const img=document.querySelector(".hero-portrait");if(img&&!img.complete)await new Promise(resolve=>{img.addEventListener("load",resolve,{once:true});img.addEventListener("error",resolve,{once:true});});await document.fonts.ready;});
 await page.waitForTimeout(450);
 const metrics=await page.evaluate(()=>{
  const cap=document.querySelector(".hero-portrait-caption"),parent=cap?.parentElement,grand=parent?.parentElement;
  const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return{x:r.x,y:r.y,width:r.width,height:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,display:s.display,boxSizing:s.boxSizing,fontFamily:s.fontFamily,fontSize:s.fontSize,fontWeight:s.fontWeight,lineHeight:s.lineHeight,whiteSpace:s.whiteSpace,overflowX:s.overflowX};};
  const range=document.createRange();if(cap)range.selectNodeContents(cap);
  const textLines=[...range.getClientRects()].map(r=>({x:r.x,y:r.y,width:r.width,height:r.height}));
  const c=cap?.getBoundingClientRect(),p=parent?.getBoundingClientRect();
  return {viewport:{width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,horizontalOverflow:document.documentElement.scrollWidth>innerWidth},caption:rect(cap),parent:rect(parent),grandparent:rect(grand),textLines,lineCount:textLines.length,clipping:{outsideParent:c&&p?{left:c.left<p.left,right:c.right>p.right,top:c.top<p.top,bottom:c.bottom>p.bottom}:null,outsideViewport:c?{left:c.left<0,right:c.right>innerWidth}:null},fonts:{status:document.fonts.status,faces:[...document.fonts].map(f=>({family:f.family,weight:f.weight,status:f.status}))},cls:window.__cls,clsTotal:window.__cls.reduce((a,e)=>a+(e.hadRecentInput?0:e.value),0),image:{src:document.querySelector(".hero-portrait")?.currentSrc,complete:document.querySelector(".hero-portrait")?.complete,naturalWidth:document.querySelector(".hero-portrait")?.naturalWidth}};
 });
 const platform={},doc=await cdp.send("DOM.getDocument");
 for(const selector of [".hero-portrait-caption",".hero-visual"]){const q=await cdp.send("DOM.querySelector",{nodeId:doc.root.nodeId,selector});if(q.nodeId)platform[selector]=(await cdp.send("CSS.getPlatformFontsForNode",{nodeId:q.nodeId})).fonts;}
 const key=variant+"-"+width+"px-run"+rep,data={variant,width,rep,metrics,platform,failedRequests:failed};
 await fs.writeFile(path.join(OUT,key+".json"),JSON.stringify(data,null,2));await page.screenshot({path:path.join(OUT,key+".png"),fullPage:false});results.push(data);await context.close();
}
try{for(const width of widths)for(let rep=1;rep<=6;rep++){const order=rep%2?variants:[...variants].reverse();for(const variant of order)await one(variant,width,rep);}}finally{await browser.close();}
const summary=[];
for(const width of widths)for(const variant of variants){const rows=results.filter(x=>x.width===width&&x.variant===variant),med=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};summary.push({width,variant,n:rows.length,captionWidthMedian:med(rows.map(x=>x.metrics.caption.width)),captionHeightMedian:med(rows.map(x=>x.metrics.caption.height)),lineCountMedian:med(rows.map(x=>x.metrics.lineCount)),clsMedian:med(rows.map(x=>x.metrics.clsTotal)),overflowRuns:rows.filter(x=>x.metrics.viewport.horizontalOverflow).length,clippingRuns:rows.filter(x=>x.metrics.clipping.outsideParent?.left||x.metrics.clipping.outsideParent?.right||x.metrics.clipping.outsideViewport?.left||x.metrics.clipping.outsideViewport?.right).length,platformFonts:[...new Set(rows.flatMap(x=>(x.platform[".hero-portrait-caption"]||[]).map(f=>f.family)))]});}
await fs.writeFile(path.join(OUT,"all-runs.json"),JSON.stringify({viewportWidths:widths,repetitionsPerVariantPerWidth:6,results,summary},null,2));
const lines=["# RUWA Mobile Caption A/B Evidence","","Only the caption width rule was varied at runtime. The committed page source, fonts, images, animations, and all other CSS were identical.","","- Viewports: 412×900 and 360×900; DPR 1; mobile emulation; fresh context and disabled cache per run.","- Six repetitions per variant at each width (24 total runs).","- Variants: intrinsic centered width vs full available width (max 360px).","","|Viewport|Variant|Runs|Caption median width|Height|Text lines|CLS median|Horizontal overflow|Clipping|Platform font|","|---:|---|---:|---:|---:|---:|---:|---:|---:|---|"];
for(const s of summary)lines.push("|"+s.width+"px|"+s.variant+"|"+s.n+"|"+s.captionWidthMedian.toFixed(2)+"px|"+s.captionHeightMedian.toFixed(2)+"px|"+s.lineCountMedian+"|"+s.clsMedian.toFixed(6)+"|"+s.overflowRuns+"/6|"+s.clippingRuns+"/6|"+(s.platformFonts.join(", ")||"not reported")+"|");
lines.push("","Readability and visual balance require reviewing paired screenshots; CLS is not the sole selection criterion.","Every per-run JSON contains bounding boxes, line rectangles, font faces, platform font evidence, clipping, overflow, and every layout-shift record.");
await fs.writeFile(path.join(OUT,"report.md"),lines.join("\n"));
