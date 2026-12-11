import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { PNG } from "pngjs";

const OUT="artifacts/production-caption-only-ab";
const cases=[
  {name:"mobile-360",width:360,height:900,mobile:true,reps:6},
  {name:"mobile-412",width:412,height:900,mobile:true,reps:6},
  {name:"desktop-1024",width:1024,height:1000,mobile:false,reps:3},
  {name:"desktop-1440",width:1440,height:1000,mobile:false,reps:3}
];
const results=[];
await fs.mkdir(OUT,{recursive:true});
const browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});

async function capture(variant,port,config,rep){
  const context=await browser.newContext({
    viewport:{width:config.width,height:config.height},
    deviceScaleFactor:1,
    isMobile:config.mobile,
    hasTouch:config.mobile
  });
  const page=await context.newPage();
  const cdp=await context.newCDPSession(page);
  const failed=[];
  await page.addInitScript(()=>{
    window.__ruwaCLS=[];
    new PerformanceObserver(list=>list.getEntries().forEach(e=>window.__ruwaCLS.push({
      value:e.value,hadRecentInput:e.hadRecentInput,
      sources:(e.sources||[]).map(s=>({node:s.node?.nodeName,id:s.node?.id,className:typeof s.node?.className==="string"?s.node.className:null}))
    }))).observe({type:"layout-shift",buffered:true});
  });
  await cdp.send("DOM.enable"); await cdp.send("CSS.enable"); await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});
  cdp.on("Network.loadingFailed",e=>failed.push({errorText:e.errorText,requestId:e.requestId}));
  await page.goto(`http://127.0.0.1:${port}/whitening-2026.html`,{waitUntil:"domcontentloaded",timeout:60000});
  await page.waitForSelector(".hero-portrait-caption",{timeout:20000});
  await page.evaluate(async()=>{
    const img=document.querySelector(".hero-portrait");
    if(img&&!img.complete) await new Promise(resolve=>{img.addEventListener("load",resolve,{once:true});img.addEventListener("error",resolve,{once:true})});
    await document.fonts.ready;
  });
  await page.waitForTimeout(350);
  const metrics=await page.evaluate(()=>{
    const rect=el=>{const r=el.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom}};
    const caption=document.querySelector(".hero-portrait-caption");
    const range=document.createRange();range.selectNodeContents(caption);
    const lines=[...range.getClientRects()].map(r=>({x:r.x,y:r.y,width:r.width,height:r.height}));
    const img=document.querySelector(".hero-portrait");
    const image=rect(img), cap=rect(caption);
    const shifts=window.__ruwaCLS||[];
    const hero=document.querySelector(".hero");
    const copy=document.querySelector(".hero-copy");
    const visual=document.querySelector(".hero-visual");
    const style=getComputedStyle(caption);
    return {
      viewport:{width:innerWidth,documentWidth:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth},
      hero:rect(hero),heroCopy:rect(copy),heroVisual:rect(visual),image,
      caption:cap,captionStyle:{width:style.width,boxSizing:style.boxSizing,fontFamily:style.fontFamily,fontSize:style.fontSize,lineHeight:style.lineHeight},
      lineCount:lines.length,lineRects:lines,
      clipping:{parent:cap.left<rect(visual).left-.5||cap.right>rect(visual).right+.5,viewport:cap.left<0||cap.right>innerWidth},
      clsEntries:shifts,cls:shifts.reduce((n,s)=>n+(s.hadRecentInput?0:s.value),0),
      fonts:{status:document.fonts.status,faces:[...document.fonts].map(f=>({family:f.family,weight:f.weight,status:f.status}))},
      imageSource:img.currentSrc,imageComplete:img.complete,imageNaturalWidth:img.naturalWidth,imageNaturalHeight:img.naturalHeight
    };
  });
  const doc=await cdp.send("DOM.getDocument");
  const q=await cdp.send("DOM.querySelector",{nodeId:doc.root.nodeId,selector:".hero-portrait-caption"});
  const platformFonts=q.nodeId?(await cdp.send("CSS.getPlatformFontsForNode",{nodeId:q.nodeId})).fonts:[];
  const key=`${variant}-${config.name}-run${rep}`;
  const shot=path.join(OUT,key+".png");
  await page.locator(".hero").screenshot({path:shot,animations:"disabled"});
  const row={variant,case:config.name,width:config.width,rep,metrics,platformFonts,failedRequests:failed,screenshot:shot};
  await fs.writeFile(path.join(OUT,key+".json"),JSON.stringify(row,null,2));
  await context.close();
  return row;
}

try{
 for(const config of cases){
  for(let rep=1;rep<=config.reps;rep++){
   results.push(await capture("A",4175,config,rep));
   results.push(await capture("B",4176,config,rep));
  }
 }
}finally{await browser.close()}

function median(values){const a=[...values].sort((x,y)=>x-y);return a[Math.floor(a.length/2)]}
function pngDiff(aPath,bPath,maskRects){
 const a=PNG.sync.read(requireBuffer(aPath)),b=PNG.sync.read(requireBuffer(bPath));
 if(a.width!==b.width||a.height!==b.height)return{sameDimensions:false};
 let changed=0,changedOutsideMask=0,minX=a.width,minY=a.height,maxX=-1,maxY=-1;
 for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++){
  const i=(y*a.width+x)*4;
  const diff=a.data[i]!==b.data[i]||a.data[i+1]!==b.data[i+1]||a.data[i+2]!==b.data[i+2]||a.data[i+3]!==b.data[i+3];
  if(diff){
   changed++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
   const masked=maskRects.some(r=>x>=Math.floor(r.x)&&x<=Math.ceil(r.x+r.width)&&y>=Math.floor(r.y)&&y<=Math.ceil(r.y+r.height));
   if(!masked)changedOutsideMask++;
  }
 }
 return{sameDimensions:true,width:a.width,height:a.height,changedPixels:changed,changedOutsideCaptionMask:changedOutsideMask,diffBounds:changed?{minX,minY,maxX,maxY}:null};
}
function requireBuffer(p){return fsSync.readFileSync(p)}
import fsSync from "node:fs";

const comparisons=[];
for(const config of cases){
 const reps=config.reps;
 for(let rep=1;rep<=reps;rep++){
  const a=results.find(r=>r.variant==="A"&&r.case===config.name&&r.rep===rep);
  const b=results.find(r=>r.variant==="B"&&r.case===config.name&&r.rep===rep);
  const ar=a.metrics.caption,br=b.metrics.caption;
  const heroTop=Math.min(a.metrics.hero.y,b.metrics.hero.y);
  const mask=[{x:Math.min(ar.x,br.x)-2,y:Math.min(ar.y,br.y)-heroTop-2,width:Math.max(ar.x+ar.width,br.x+br.width)-Math.min(ar.x,br.x)+4,height:Math.max(ar.y+ar.height,br.y+br.height)-Math.min(ar.y,br.y)+4}];
  comparisons.push({case:config.name,rep,A:{caption:ar,hero:a.metrics.hero,copy:a.metrics.heroCopy,visual:a.metrics.heroVisual,image:a.metrics.image},B:{caption:br,hero:b.metrics.hero,copy:b.metrics.heroCopy,visual:b.metrics.heroVisual,image:b.metrics.image},pixelDiff:pngDiff(a.screenshot,b.screenshot,mask)});
 }
}
const errors=[];
for(const r of results){
 const m=r.metrics;
 if(m.viewport.overflow)errors.push(`${r.variant} ${r.case} run ${r.rep}: horizontal overflow`);
 if(m.clipping.parent||m.clipping.viewport)errors.push(`${r.variant} ${r.case} run ${r.rep}: caption clipping`);
 if(m.cls>0.01)errors.push(`${r.variant} ${r.case} run ${r.rep}: CLS ${m.cls}`);
 if(!m.imageComplete||m.imageNaturalWidth!==768||m.imageNaturalHeight!==1152||!m.imageSource.endsWith("/assets/ruwa-hero-90-768.webp"))errors.push(`${r.variant} ${r.case} run ${r.rep}: Hero image mismatch`);
 if(r.failedRequests.length)errors.push(`${r.variant} ${r.case} run ${r.rep}: failed requests ${r.failedRequests.length}`);
 if(!r.platformFonts.some(f=>(f.familyName||f.family||"").includes("IBM Plex Sans Arabic")||f.postScriptName?.includes("IBMPlexSansArabic")))errors.push(`${r.variant} ${r.case} run ${r.rep}: IBM Plex Sans Arabic not confirmed by CDP`);
}
for(const c of comparisons){
 const mobile=c.case.startsWith("mobile");
 if(mobile){
  if(c.B.caption.width<120||c.B.caption.width>220)errors.push(`${c.case} run ${c.rep}: intrinsic caption width outside expected range: ${c.B.caption.width}`);
  if(results.find(r=>r.variant==="B"&&r.case===c.case&&r.rep===c.rep).metrics.lineCount!==1)errors.push(`${c.case} run ${c.rep}: caption wraps`);
 }
 for(const key of ["hero","copy","visual","image"]){
  const x=c.A[key],y=c.B[key];
  for(const dim of ["x","y","width","height"])if(Math.abs(x[dim]-y[dim])>0.5)errors.push(`${c.case} run ${c.rep}: ${key} ${dim} changed A=${x[dim]} B=${y[dim]}`);
 }
 if(c.pixelDiff.changedOutsideCaptionMask!==0)errors.push(`${c.case} run ${c.rep}: pixels changed outside caption area: ${c.pixelDiff.changedOutsideCaptionMask}`);
}
const summary=[];
for(const config of cases){
 for(const variant of ["A","B"]){
  const group=results.filter(r=>r.case===config.name&&r.variant===variant);
  summary.push({
   case:config.name,variant,runs:group.length,
   captionWidthMedian:median(group.map(r=>r.metrics.caption.width)),
   captionHeightMedian:median(group.map(r=>r.metrics.caption.height)),
   linesMedian:median(group.map(r=>r.metrics.lineCount)),
   clsMedian:median(group.map(r=>r.metrics.cls)),
   heroHeightMedian:median(group.map(r=>r.metrics.hero.height)),
   copyHeightMedian:median(group.map(r=>r.metrics.heroCopy.height)),
   visualHeightMedian:median(group.map(r=>r.metrics.heroVisual.height)),
   overflow:group.filter(r=>r.metrics.viewport.overflow).length,
   clipping:group.filter(r=>r.metrics.clipping.parent||r.metrics.clipping.viewport).length,
   failedRequests:group.reduce((n,r)=>n+r.failedRequests.length,0),
   fonts:[...new Set(group.flatMap(r=>r.platformFonts.map(f=>f.familyName||f.family||"")))]
  });
 }
}
const report=[
 "# RUWA Production-Baseline Caption-Only A/B",
 "",
 "- Baseline A is extracted from exact commit 1b6c567f39d4465632b02d59d13cea5763d31150.",
 "- Variant B adds exactly one CSS declaration block inside the existing max-width:720px media query.",
 "- No runtime CSS injection is used.",
 "- Mobile: six independent cold-cache runs per variant at 360px and 412px.",
 "- Desktop: three independent cold-cache runs per variant at 1024px and 1440px.",
 "- Hero screenshots are pixel-compared; changed pixels are allowed only inside the union of the caption bounds.",
 "",
 "|Case|Variant|Runs|Caption W median|Caption H median|Lines|CLS median|Hero H|Hero copy H|Visual H|Overflow|Clipping|Failed requests|CDP font|",
 "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|"
];
for(const s of summary)report.push(`|${s.case}|${s.variant}|${s.runs}|${s.captionWidthMedian.toFixed(2)}|${s.captionHeightMedian.toFixed(4)}|${s.linesMedian}|${s.clsMedian.toFixed(6)}|${s.heroHeightMedian.toFixed(2)}|${s.copyHeightMedian.toFixed(2)}|${s.visualHeightMedian.toFixed(2)}|${s.overflow}|${s.clipping}|${s.failedRequests}|${s.fonts.join(", ")}|`);
report.push("","## Pixel comparisons","","Each A/B screenshot pair is compared pixel-by-pixel. Any changed pixel outside the combined caption bounds is a failure.", "","## Assertions","",errors.length?errors.map(e=>"- FAIL: "+e).join("\n"):"- PASS: all geometry, pixel-mask, CLS, overflow, clipping, font, image, and network assertions passed.","","Raw per-run JSON and screenshots are retained alongside the comparison summary.");
await fs.writeFile(path.join(OUT,"all-runs.json"),JSON.stringify({cases,summary,comparisons,results,errors},null,2));
await fs.writeFile(path.join(OUT,"report.md"),report.join("\n"));
if(errors.length){console.error(errors.join("\n"));process.exitCode=1;}
