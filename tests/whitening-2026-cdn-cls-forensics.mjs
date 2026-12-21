import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { mkdir, writeFile, appendFile } from "node:fs/promises";
const base=process.env.PUBLIC_PREVIEW_URL;
if(!base) throw new Error("PUBLIC_PREVIEW_URL is required");
const commit="061f0f06fda3a975839cf338d82c831b7bfee8b9";
const path="/assets/ruwa-hero-90-768.webp";
const expected="92cd65e6dc729283dd0fdc5242525af1afbd7e6011518bd5a334b1212f4f094a";
const origins=[
 {id:"rawcdn",url:null},
 {id:"raw-githubusercontent",url:"https://raw.githubusercontent.com/shoppingmr4-dev/elite-dental-demo/"+commit+path},
 {id:"jsdelivr",url:"https://cdn.jsdelivr.net/gh/shoppingmr4-dev/elite-dental-demo@"+commit+path}
];
const vps=[
 {id:"mobile390",width:390,height:844,mobile:true},
 {id:"tablet768",width:768,height:1024,mobile:false},
 {id:"desktop1024",width:1024,height:900,mobile:false},
 {id:"desktop1440",width:1440,height:1000,mobile:false}
];
const browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
const all=[];
async function test(origin,vp,run,cache){
 const ctx=await browser.newContext({viewport:{width:vp.width,height:vp.height},deviceScaleFactor:1,isMobile:vp.mobile,hasTouch:vp.mobile});
 await ctx.addCookies([{name:"__Http-phish",value:"1",domain:"rawcdn.githack.com",path:"/",httpOnly:true,secure:true,sameSite:"Lax"}]);
 const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
 await cdp.send("Network.enable");
 await cdp.send("Network.setCacheDisabled",{cacheDisabled:cache==="cold"});
 await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:1.6*1024*1024/8,uploadThroughput:750*1024/8,connectionType:"cellular3g"});
 await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
 const net={requests:[],responses:[],finished:[]};
 cdp.on("Network.requestWillBeSent",e=>{if(e.request.url.includes(path))net.requests.push({id:e.requestId,url:e.request.url,ts:e.timestamp,wallTime:e.wallTime,initiator:e.initiator?.type||null});});
 cdp.on("Network.responseReceived",e=>{if(e.response.url.includes(path))net.responses.push({id:e.requestId,url:e.response.url,status:e.response.status,mime:e.response.mimeType,protocol:e.response.protocol,timing:e.response.timing||null});});
 cdp.on("Network.loadingFinished",e=>net.finished.push({id:e.requestId,encodedDataLength:e.encodedDataLength,ts:e.timestamp}));
 await page.addInitScript(()=>{
  window.__ev={lcp:[],shifts:[],fonts:[]};
  new PerformanceObserver(l=>l.getEntries().forEach(e=>{const n=e.element;window.__ev.lcp.push({startTime:e.startTime,loadTime:e.loadTime,renderTime:e.renderTime,size:e.size,tag:n?.tagName||"",id:n?.id||"",className:typeof n?.className==="string"?n.className:"",url:e.url||""});})).observe({type:"largest-contentful-paint",buffered:true});
  new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__ev.shifts.push({startTime:e.startTime,value:e.value,hadRecentInput:e.hadRecentInput,sources:(e.sources||[]).map(s=>({node:s.node?{tag:s.node.tagName,id:s.node.id,className:typeof s.node.className==="string"?s.node.className:"",text:(s.node.textContent||"").trim().slice(0,80)}:null,previousRect:s.previousRect,currentRect:s.currentRect}))}))).observe({type:"layout-shift",buffered:true});
  for(const type of ["loading","loadingdone","loadingerror"])document.fonts.addEventListener(type,e=>window.__ev.fonts.push({type,time:performance.now(),faces:[...(e.fontfaces||[])].map(f=>({family:f.family,weight:f.weight,status:f.status}))}));
 });
 if(origin.url)await page.route("**"+path,r=>r.continue({url:origin.url}));
 const imageResponses=[];
 page.on("response",async r=>{if(r.url().includes(path)&&r.request().resourceType()==="image"){try{const b=await r.body();imageResponses.push({url:r.url(),status:r.status(),bytes:b.length,sha256:createHash("sha256").update(b).digest("hex"),contentType:r.headers()["content-type"]||""});}catch(e){imageResponses.push({error:String(e)});}}});
 if(cache==="warm"){
  const prime=await page.goto(base,{waitUntil:"load",timeout:90000});
  if(!prime?.ok())throw new Error("Warm-cache priming navigation failed");
  await page.waitForTimeout(1500);
  net.requests.length=0;net.responses.length=0;net.finished.length=0;imageResponses.length=0;
 }
 const start=Date.now(),resp=await page.goto(base,{waitUntil:"load",timeout:90000});
 if(!resp?.ok())throw new Error("Preview failed: "+origin.id+" "+vp.id);
 await page.waitForTimeout(2500);
 const m=await page.evaluate(()=>{
  const img=document.querySelector(".hero-portrait"),sh=window.__ev.shifts.filter(x=>!x.hadRecentInput).sort((a,b)=>a.startTime-b.startTime);
  let cls=0,sum=0,first=-Infinity,last=-Infinity;
  for(const e of sh){if(e.startTime-last>=1000||e.startTime-first>=5000){cls=Math.max(cls,sum);sum=0;first=e.startTime;}sum+=e.value;last=e.startTime;}cls=Math.max(cls,sum);
  return {title:document.title,lang:document.documentElement.lang,dir:document.documentElement.dir,lcp:window.__ev.lcp.at(-1)||null,shifts:window.__ev.shifts,clsSessionMax:cls,fontEvents:window.__ev.fonts,fontStatus:document.fonts.status,fonts:["#hero-title",".hero-copy",".site-header"].map(sel=>{const e=document.querySelector(sel);if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return{selector:sel,family:s.fontFamily,rect:{x:r.x,y:r.y,width:r.width,height:r.height}};}),hero:img?{src:img.currentSrc,loaded:img.complete&&img.naturalWidth>0,width:img.naturalWidth}:null,resources:img?performance.getEntriesByName(new URL(img.currentSrc||img.src).href).map(r=>({startTime:r.startTime,responseEnd:r.responseEnd,duration:r.duration,transferSize:r.transferSize,encodedBodySize:r.encodedBodySize})):[]};
 });
 const image=imageResponses.at(-1),reqs=net.requests.filter(x=>x.url.includes(path)),ids=reqs.map(x=>x.id);
 if(!m.hero?.loaded||m.lcp?.tag!=="IMG")throw new Error("Missing Hero LCP: "+origin.id+" "+vp.id);
 if(!image||image.status!==200||image.bytes!==23890||image.sha256!==expected)throw new Error("Image byte/hash mismatch: "+JSON.stringify(image));
 if(!reqs.length)throw new Error("Missing CDP image request");
 const row={origin:origin.id,viewport:vp.id,run,cache,browserVersion:browser.version(),wallClockMs:Date.now()-start,image,cdp:{requests:reqs,responses:net.responses.filter(x=>ids.includes(x.id)),finished:net.finished.filter(x=>ids.includes(x.id))},...m};
 await ctx.close();return row;
}
try{
 await mkdir("artifacts/whitening-2026/cdn-cls",{recursive:true});
 for(const o of origins)for(const v of vps){for(let i=1;i<=3;i++)all.push(await test(o,v,i,"cold"));all.push(await test(o,v,1,"warm"));}
 const groups={};for(const r of all)(groups[r.origin+"/"+r.viewport+"/"+r.cache]||=[]).push(r);
 const summary=Object.entries(groups).map(([key,rs])=>({key,lcpMs:rs.map(r=>Math.round(r.lcp.startTime)),maxLcpMs:Math.round(Math.max(...rs.map(r=>r.lcp.startTime))),cls:rs.map(r=>Number(r.clsSessionMax.toFixed(5)))}));
 const report={generatedAt:new Date().toISOString(),commit,publicPreviewUrl:base,browserVersion:browser.version(),conditions:{viewports:vps,coldRuns:3,warmRuns:1,network:"150ms RTT / 1.6Mbps down / 750Kbps up",cpu:"4x",coldCache:"CDP cache disabled",warmCache:"cache enabled but fresh context; not same-context repeat"},protectedImage:{path,bytes:23890,sha256:expected},summary,runs:all};
 await writeFile("artifacts/whitening-2026/cdn-cls/cdn-cls-report.json",JSON.stringify(report,null,2)+"\n");
 const md=["## Public CDN A/B and CLS forensic results","","| Origin / viewport / cache | LCP samples (ms) | Max LCP | CLS |","|---|---:|---:|---:|",...summary.map(r=>"| "+r.key+" | "+r.lcpMs.join(", ")+" | "+r.maxLcpMs+" | "+r.cls.join(", ")+" |")].join("\n");
 console.log(md);await appendFile(process.env.GITHUB_STEP_SUMMARY,"\n"+md+"\nFull CDP timings and CLS/font attribution are in cdn-cls/cdn-cls-report.json.\n");
}finally{await browser.close();}
