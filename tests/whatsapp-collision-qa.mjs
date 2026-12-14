import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4173/whitening-2026.html";
const OUT = "artifacts/whitening-2026";
const viewports = [
  { name: "mobile-320", width: 320, height: 740 },
  { name: "mobile-360", width: 360, height: 800 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-430", width: 430, height: 900 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "laptop-1024", width: 1024, height: 900 },
  { name: "laptop-1280", width: 1280, height: 900 },
  { name: "laptop-1366", width: 1366, height: 900 },
  { name: "desktop-1440", width: 1440, height: 900 }
];
const CONTENT_SELECTOR = [
  "main h1","main h2","main h3","main h4","main p","main li","main dt","main dd",
  "main summary","main a","main button","main input","main select","main textarea",
  "main label","main [role='button']",
  "footer h1","footer h2","footer h3","footer h4","footer p","footer li","footer dt","footer dd",
  "footer summary","footer a","footer button","footer input","footer select","footer textarea",
  "footer label","footer [role='button']"
].join(",");
const INTERACTIVE_SELECTOR = "a,button,input,select,textarea,summary,[role='button']";

async function readCollisionState(page) {
  return page.evaluate(({ contentSelector, interactiveSelector }) => {
    const button = document.getElementById("whatsapp-float");
    const heroCta = document.querySelector(".hero-actions .primary-cta");
    // Compare collisions against the control's fully visible footprint.
    // The production safeguard measures this same geometry before deciding
    // whether to reveal the button; measuring its hidden transform here would
    // incorrectly report no collision after the control has been hidden.
    const wasVisible=button.classList.contains("is-visible");
    const wasCollisionHidden=button.classList.contains("is-collision-hidden");
    const previousTransition=button.style.transition;
    button.style.transition="none";
    button.classList.add("is-visible");
    button.classList.remove("is-collision-hidden");
    const buttonRect=button.getBoundingClientRect();
    button.classList.toggle("is-visible",wasVisible);
    button.classList.toggle("is-collision-hidden",wasCollisionHidden);
    button.style.transition=previousTransition;
    const overlaps = (a,b) => a.width>0 && a.height>0 && b.width>0 && b.height>0 &&
      a.left<b.right-1 && a.right>b.left+1 && a.top<b.bottom-1 && a.bottom>b.top+1;
    const collisions = [];
    for (const element of document.querySelectorAll(contentSelector)) {
      if (element===button || button.contains(element) || element.contains(button)) continue;
      const style=getComputedStyle(element);
      if(style.display==="none" || style.visibility==="hidden") continue;
      if(element.matches(interactiveSelector)) {
        const rect=element.getBoundingClientRect();
        if(overlaps(buttonRect,rect)) collisions.push(element.tagName.toLowerCase()+"."+String(element.className||""));
      } else {
        const range=document.createRange();
        range.selectNodeContents(element);
        for(const rect of range.getClientRects()) {
          if(overlaps(buttonRect,rect)) {
            collisions.push(element.tagName.toLowerCase()+"."+String(element.className||""));
            break;
          }
        }
      }
      if(collisions.length>=6) break;
    }
    const heroRect=heroCta.getBoundingClientRect();
    const heroVisible=heroRect.bottom>0&&heroRect.top<window.innerHeight&&heroRect.right>0&&heroRect.left<window.innerWidth;
    return {
      visible:button.classList.contains("is-visible"),
      collisionHidden:button.classList.contains("is-collision-hidden"),
      ariaHidden:button.getAttribute("aria-hidden"),
      tabIndex:button.tabIndex,
      disabled:button.disabled,
      heroVisible,
      // The production control only activates collision suppression after the Hero CTA leaves view.
      // Ignore geometric overlap samples while the Hero CTA itself is still keeping the float hidden.
      collision:!heroVisible&&collisions.length>0,
      collisions
    };
  }, { contentSelector: CONTENT_SELECTOR, interactiveSelector: INTERACTIVE_SELECTOR });
}

const browser = await chromium.launch({ headless:true, args:["--no-sandbox","--disable-dev-shm-usage"] });
await mkdir(OUT,{recursive:true});
const results=[];
let totalVisibleSamples=0;
let totalCollisionSamples=0;

try {
  for (const viewport of viewports) {
    const page=await browser.newPage({
      viewport:{width:viewport.width,height:viewport.height},
      deviceScaleFactor:1,
      reducedMotion:"reduce"
    });
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    const response=await page.goto(BASE_URL,{waitUntil:"domcontentloaded",timeout:45000});
    assert.ok(response?.ok(),viewport.name+": page did not load");
    await page.waitForTimeout(120);
    await page.evaluate(()=>document.fonts?.ready);

    const initial=await readCollisionState(page);
    assert.equal(initial.heroVisible,true,viewport.name+": Hero contact CTA should be visible at the top");
    assert.equal(initial.visible,false,viewport.name+": floating control appeared while the Hero CTA was visible");
    assert.equal(initial.ariaHidden,"true",viewport.name+": hidden floating control must be aria-hidden");
    assert.equal(initial.tabIndex,-1,viewport.name+": hidden floating control must leave keyboard navigation");
    assert.equal(initial.disabled,true,viewport.name+": hidden floating control must be disabled");

    if(viewport.width===390) {
      const heroButton=page.locator(".hero-actions .primary-cta");
      await heroButton.click();
      const dialog=page.locator("#contact-unavailable-dialog");
      await page.waitForFunction(()=>document.getElementById("contact-unavailable-dialog")?.open===true);
      const dialogState=await page.evaluate(()=>{
        const dialog=document.getElementById("contact-unavailable-dialog");
        const title=document.getElementById(dialog.getAttribute("aria-labelledby"));
        const description=document.getElementById(dialog.getAttribute("aria-describedby"));
        return {
          labelled:title?.textContent?.trim()||"",
          described:description?.textContent?.trim()||"",
          focusOnTitle:document.activeElement===title,
          modal:dialog.getAttribute("aria-modal")
        };
      });
      assert.ok(dialogState.labelled && dialogState.described, "Contact dialog must expose an accessible name and description");
      assert.equal(dialogState.focusOnTitle,true,"Contact dialog must move focus to its heading");
      assert.equal(dialogState.modal,"true","Contact dialog must be modal");
      await page.keyboard.press("Escape");
      await page.waitForFunction(()=>!document.getElementById("contact-unavailable-dialog")?.open &&
        document.activeElement===document.querySelector(".hero-actions .primary-cta"),null,{timeout:3000});
      assert.equal(await page.locator('a[href^="tel:"],a[href*="wa.me"]').count(),0,"No live contact links may exist while contact settings remain empty");
    }

    const maxScroll=await page.evaluate(()=>Math.max(0,document.documentElement.scrollHeight-window.innerHeight));
    const step=Math.max(150,Math.round(viewport.height*.42));
    const positions=new Set([0,maxScroll]);
    for(let y=step;y<maxScroll;y+=step)positions.add(y);
    for(const id of ["causes","options","journey","suitability","faq","consultation"]) {
      const sectionTop=await page.evaluate(sectionId=>{
        const element=document.getElementById(sectionId);
        return element?element.getBoundingClientRect().top+window.scrollY:null;
      },id);
      if(sectionTop!==null) {
        positions.add(Math.max(0,Math.min(maxScroll,Math.round(sectionTop-viewport.height*.35))));
      }
    }

    let visibleSamples=0;
    let collisionSamples=0;
    for(const y of [...positions].sort((a,b)=>a-b)) {
      await page.evaluate(scrollY=>window.scrollTo({top:scrollY,behavior:"instant"}),y);
      await page.waitForTimeout(55);
      const state=await readCollisionState(page);
      const persistentMobile=viewport.width<=720;
      const shouldBeVisible=!state.heroVisible&&(persistentMobile||!state.collision);
      assert.equal(state.visible,shouldBeVisible,viewport.name+" at scroll "+y+": visibility does not match Hero/mobile-persistent state: "+JSON.stringify(state));
      if(state.collision&&!persistentMobile) {
        collisionSamples++;
        assert.equal(state.visible,false,viewport.name+" at scroll "+y+": floating control covers visible content");
        assert.equal(state.ariaHidden,"true",viewport.name+": collision-hidden control must be aria-hidden");
        assert.equal(state.tabIndex,-1,viewport.name+": collision-hidden control remains tabbable");
        assert.equal(state.disabled,true,viewport.name+": collision-hidden control must be disabled");
        assert.equal(state.collisionHidden,true,viewport.name+": collision must trigger the immediate-hide state");
      }
      if(state.visible) {
        visibleSamples++;
        if(!persistentMobile)assert.equal(state.collision,false,viewport.name+": visible floating control intersects reading content");
        assert.equal(state.ariaHidden,"false",viewport.name+": visible control must be exposed to assistive technology");
        assert.equal(state.tabIndex,0,viewport.name+": visible control must be keyboard reachable");
        assert.equal(state.disabled,false,viewport.name+": visible control must be enabled");
      }
    }

    if(viewport.width===390||viewport.width===1440) {
      for(const sectionId of ["journey","suitability"]) {
        await page.evaluate(id=>{
          const section=document.getElementById(id);
          const y=section.getBoundingClientRect().top+window.scrollY+section.offsetHeight*.42-window.innerHeight*.45;
          window.scrollTo({top:Math.max(0,y),behavior:"instant"});
        },sectionId);
        await page.waitForTimeout(80);
        await page.screenshot({
          path:OUT+"/whatsapp-"+viewport.name+"-"+sectionId+".png",
          fullPage:false,
          animations:"disabled"
        });
      }
    }

    assert.deepEqual(errors,[],viewport.name+": browser JavaScript errors detected");
    totalVisibleSamples+=visibleSamples;
    totalCollisionSamples+=collisionSamples;
    results.push({viewport:viewport.name,sampledPositions:positions.size,visibleSamples,collisionSamples,maxScroll});
    await page.close();
  }

  assert.ok(totalVisibleSamples>0,"Floating WhatsApp never appeared at any safe scroll position; it may have been disabled globally");
  console.log("[PASS] RUWA floating WhatsApp collision avoidance across all required widths");
  console.log(JSON.stringify({totalVisibleSamples,totalCollisionSamples,viewports:results},null,2));
} finally {
  await browser.close();
}
