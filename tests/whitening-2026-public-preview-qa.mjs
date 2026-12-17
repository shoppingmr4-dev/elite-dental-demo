import assert from "node:assert/strict";
import { chromium } from "playwright";

const previewUrl = process.env.PUBLIC_PREVIEW_URL;
assert.ok(previewUrl, "PUBLIC_PREVIEW_URL must be set to the immutable public preview URL");

const viewports = [
  { name: "laptop-1024", width: 1024, height: 900 },
  { name: "laptop-1280", width: 1280, height: 800 },
  { name: "desktop-1440", width: 1440, height: 900 }
];

const ctaAuditViewport = { name: "tablet-768", width: 768, height: 800 };

const browser = await chromium.launch({ headless: true });
const results = [];

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport });
    // rawcdn.githack serves an interstitial unless its documented confirmation
    // cookie is present; preserve HTML parsing by using this static-file host.
    await context.addCookies([{
      name: "__Http-phish",
      value: "1",
      domain: "rawcdn.githack.com",
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "Lax"
    }]);
    const page = await context.newPage();
    const pageErrors = [];
    const localResourceFailures = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    page.on("response", response => {
      try {
        if (new URL(response.url()).origin === "https://raw.githubusercontent.com" && response.status() >= 400) {
          localResourceFailures.push({ status: response.status(), url: response.url() });
        }
      } catch {}
    });

    const response = await page.goto(previewUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
    assert.ok(response && response.ok(), `${viewport.name}: public preview did not return HTTP 2xx`);
    if (viewport.name === "laptop-1024") {
      const socialMeta = await page.evaluate(() => ({
        title: document.querySelector('meta[property="og:title"]')?.content || "",
        description: document.querySelector('meta[property="og:description"]')?.content || "",
        type: document.querySelector('meta[property="og:type"]')?.content || "",
        image: document.querySelector('meta[property="og:image"]')?.content || "",
        imageAlt: document.querySelector('meta[property="og:image:alt"]')?.content || "",
        twitterCard: document.querySelector('meta[name="twitter:card"]')?.content || "",
        twitterImage: document.querySelector('meta[name="twitter:image"]')?.content || "",
        pageDescription: document.querySelector('meta[name="description"]')?.content || ""
      }));
      assert.equal(socialMeta.type, "website", "Open Graph website type is missing");
      assert.match(socialMeta.title, /تبييض الأسنان بخطة تناسب حالتك/, "Open Graph title must lead with the whitening service and patient-specific plan");
      assert.match(socialMeta.description, /تعرّف إلى أسباب تغيّر لون الأسنان وخيارات التبييض/, "Open Graph description must explain the whitening subject and its useful content");
      assert.match(socialMeta.pageDescription, /تبييض الأسنان وخياراته، وأسباب تغيّر اللون/, "Search description must explain the whitening content without a demo label");
      assert.ok(socialMeta.imageAlt.includes("صورة توضيحية لطبيب أسنان"), "Open Graph image alt must accurately describe the portrait");
      const footerDisclosure=await page.locator(".footer-notes").innerText();
      const demoNote = page.locator("#appointment-demo-note");
      assert.equal(await demoNote.getAttribute("role"), "note",
        "The appointment demo must expose its privacy disclosure as a note");
      // The page defers off-screen section rendering with content-visibility:auto.
      // Bring the point-of-use disclosure into the viewport before auditing rendered text.
      await demoNote.scrollIntoViewIfNeeded();
      // #consultation uses content-visibility:auto. Its intrinsic placeholder can
      // enter the viewport before Chromium activates the real subtree; boundingBox()
      // alone therefore does not prove the disclosure text has been rendered.
      await page.waitForFunction(() => {
        const note=document.querySelector("#appointment-demo-note");
        return Boolean(note && note.checkVisibility({contentVisibilityAuto:true}));
      }, null, {timeout:8000});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const demoNoteBox = await demoNote.boundingBox();
      assert.ok(demoNoteBox && demoNoteBox.y >= 0 && demoNoteBox.y + demoNoteBox.height <= viewport.height,
        "The appointment privacy disclosure must be visible in the viewport when audited");
      const demoNoteText = (await demoNote.innerText()).replace(/\s+/g, " ").trim();
      assert.ok(demoNoteText.includes("لا تكتب اسمك أو رقم هاتفك أو أي معلومات شخصية"),
        `The appointment demo must clearly prohibit entering personal information: ${demoNoteText}`);
      await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" }));
      await page.waitForFunction(() => window.scrollY === 0, null, { timeout: 3000 });
      assert.equal(await page.locator("#appointment-request-form").getAttribute("aria-describedby"),
        "appointment-demo-note", "The form must be programmatically associated with its privacy disclosure");
      assert.equal(await page.locator("#appointment-request-form input, #appointment-request-form textarea").count(), 0,
        "The demo form must not collect names, phone numbers, or free-text personal information");
      assert.equal(await page.locator("#appointment-request-form select[name='service']").count(), 1,
        "The demo form must expose only its non-personal service selector");
      const footerLogoLink = page.locator("a.footer-brand-link");
      const footerLogoVisibleText = (await footerLogoLink.innerText()).replace(/\s+/g, " ").trim();
      const footerLogoAccessibleName = await footerLogoLink.getAttribute("aria-label");
      assert.ok(footerLogoVisibleText.includes("Ruwa") && footerLogoVisibleText.includes("رُواء لطب الأسنان"),
        `Footer logo visible text changed unexpectedly: ${footerLogoVisibleText}`);
      assert.ok(footerLogoAccessibleName.includes("Ruwa") && footerLogoAccessibleName.includes("رُواء لطب الأسنان"),
        `Footer logo accessible name must include all visible brand text: ${footerLogoAccessibleName}`);
      assert.equal(await page.getByRole("link", {
        name: "Ruwa رُواء لطب الأسنان — العودة إلى أعلى الصفحة"
      }).count(), 1, "Footer logo must expose the complete visible brand text in its accessible link name");
      assert.ok(footerDisclosure.includes("رُواء نموذج تصميمي ضمن معرض أعمال أبيكس ستوديو") && footerDisclosure.includes("لا يمثّل عيادة قائمة"), "Fictional-project disclosure must appear in the footer");
      assert.ok(footerDisclosure.includes("صور الأطباء في قسم «فريق رُواء الطبي» مولّدة بالذكاء الاصطناعي لأغراض العرض") && footerDisclosure.includes("لا تمثّل أشخاصًا حقيقيين"), "AI-generated-image disclosure must appear in the footer");
      const preFooterCopy=await page.locator("body").evaluate(el=>{
        const footer=el.querySelector(".footer");
        const clone=el.cloneNode(true);
        clone.querySelector(".footer")?.remove();
        return clone.innerText;
      });
      assert.doesNotMatch(preFooterCopy,/رُواء نموذج تصميمي ضمن معرض أعمال أبيكس ستوديو، ولا يمثّل عيادة قائمة|صور الأطباء في قسم «فريق رُواء الطبي» مولّدة بالذكاء الاصطناعي لأغراض العرض، ولا تمثّل أشخاصًا حقيقيين أو أطباء يعملون في رُواء/, "Keep the complete portfolio and team-image disclosures in the footer while preserving concise, point-of-use demo and accessibility disclosures");
      assert.equal(socialMeta.twitterCard, "summary_large_image", "Twitter large-image card type is missing");
      assert.equal(socialMeta.twitterImage, socialMeta.image, "Twitter and Open Graph image URLs must match");
      const imageResponse = await context.request.get(socialMeta.image, { timeout: 45000 });
      assert.equal(imageResponse.status(), 200, `Open Graph image must resolve: ${socialMeta.image}`);
      assert.match(imageResponse.headers()["content-type"] || "", /image\/webp/i, "Open Graph image must be served as WebP");
      const imageBytes = await imageResponse.body();
      assert.ok(imageBytes.length > 20000, `Open Graph image response is unexpectedly small (<20 KB): ${imageBytes.length} bytes`);
      await imageResponse.dispose();
      console.log("[PASS] public social metadata: whitening-focused copy, footer-only project disclosure, and immutable Open Graph/Twitter image resolve.");
    }
    await page.waitForSelector("#hero-title", { state: "visible", timeout: 30000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      const images = [...document.images].filter(image => image.loading !== "lazy" || image.complete);
      await Promise.all(images.map(image => image.decode().catch(() => {})));
    });

    const initial = await page.evaluate(() => {
      const header = document.querySelector(".site-header");
      const title = document.querySelector("#hero-title");
      const logo = document.querySelector(".brand-mark img");
      const heroPortrait = document.querySelector(".hero-portrait");
      const cta = document.querySelector(".header-action");
      const rect = element => {
        const r = element.getBoundingClientRect();
        return { left:r.left, right:r.right, width:r.width, height:r.height };
      };
      return {
        titleVisible: Boolean(title && title.getBoundingClientRect().height > 0),
        titleText: title?.innerText?.trim() || "",
        bodyTextLength: document.body.innerText.trim().length,
        expectations: (() => {
          const section=document.querySelector("#suitability .expectations-panel");
          const grid=section?.querySelector(".expect-grid");
          const cards=[...(section?.querySelectorAll(".expect-card")||[])];
          return {
            cardTitles:cards.map(card=>card.querySelector("h3")?.textContent?.replace(/\\s+/g," ").trim()||""),
            gridColumnCount:grid?getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length:0,
            horizontalOverflow:Boolean(section&&section.scrollWidth>section.clientWidth)
          };
        })(),
        bodyHeight: document.documentElement.scrollHeight,
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        header: rect(header),
        brand: rect(document.querySelector(".brand")),
        nav: rect(document.querySelector("#main-nav")),
        navLabels:[...document.querySelectorAll("#main-nav a")].map(link=>link.innerText.trim()),
        navLinkTypography:[...document.querySelectorAll("#main-nav a")].map(link=>{
          const style=getComputedStyle(link),bounds=link.getBoundingClientRect();
          return {fontFamily:style.fontFamily,fontSize:Number.parseFloat(style.fontSize),
            fontWeight:Number.parseInt(style.fontWeight,10),lineHeight:Number.parseFloat(style.lineHeight),
            color:style.color,whiteSpace:style.whiteSpace,height:bounds.height};
        }),
        cta: rect(cta),
        logoLoaded: Boolean(logo?.complete && logo.naturalWidth > 0),
        heroImageCount: document.querySelectorAll(".hero img").length,
        heroImageLoaded: Boolean(heroPortrait?.complete&&heroPortrait.naturalWidth===768&&heroPortrait.naturalHeight===1152),
        heroImageVisible: Boolean(heroPortrait&&heroPortrait.getBoundingClientRect().width>0&&heroPortrait.getBoundingClientRect().height>0&&getComputedStyle(heroPortrait).visibility==="visible"&&getComputedStyle(heroPortrait).display!=="none"),
        heroImageSource: heroPortrait?.getAttribute("src")||"",
        heroImageWidth: heroPortrait?.naturalWidth||0,
        heroImageHeight: heroPortrait?.naturalHeight||0,
        heroImageTiltDegrees:(()=>{if(!heroPortrait)return 0;const transform=getComputedStyle(heroPortrait).transform;if(transform==="none")return 0;const values=transform.slice(transform.indexOf("(")+1,-1).split(",").map(Number);return values.length===6?Math.atan2(values[1],values[0])*180/Math.PI:0;})(),
        heroImageCurrentSrc: heroPortrait?.currentSrc||"",
        heroImagePreloadPresent: [...document.querySelectorAll('link[rel="preload"][as="image"]')].some(link=>link.href===(heroPortrait?.currentSrc||"")),
        heroAvifSourcePresent: Boolean(document.querySelector('.hero picture source[type="image/avif"]')),
        heroMarkupImageReferencePresent: Boolean(heroPortrait&&document.querySelector(".hero")?.contains(heroPortrait)&&heroPortrait.getAttribute("src")==="assets/ruwa-hero-90-768.webp"&&heroPortrait.currentSrc.endsWith("/assets/ruwa-hero-90-768.webp")),
        heroImageDisclosurePresent: Boolean(document.querySelector(".footer-notes")?.innerText.includes("صور الأطباء في قسم «فريق رُواء الطبي» مولّدة بالذكاء الاصطناعي لأغراض العرض")),
        heroVisualNodeCount: document.querySelectorAll(".photo-frame,.visual-backdrop,.visual-outline,.visual-index,.visual-caption,.visual-side-note,.photo-label").length,
        heroBottomItemCount: document.querySelectorAll(".hero-bottom-item").length,
        heroCopyLayoutValid: (() => {
          const copy=title.closest(".hero-copy"),wrap=document.querySelector(".hero .wrap"),grid=document.querySelector(".hero-grid");
          if(!copy||!wrap||!grid)return false;
          const a=copy.getBoundingClientRect(),b=wrap.getBoundingClientRect(),g=grid.getBoundingClientRect();
          const withinWrap=a.left>=b.left-1&&a.right<=b.right+1;
          const centered=Math.abs((a.left+a.right)/2-(b.left+b.right)/2)<=2;
          const alignedToRightColumn=Math.abs(a.right-g.right)<=2;
          return withinWrap&&(innerWidth<=720?centered:alignedToRightColumn);
        })(),
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        markerSystem: {
          markers:[...document.querySelectorAll(".section-marker")].map(marker=>({
            number:marker.querySelector(".section-marker-number")?.textContent?.replace(/\\s+/g," ").trim()||"",
            label:marker.querySelector(".section-marker-label")?.textContent?.replace(/\\s+/g," ").trim()||"",
            context:[...marker.classList].find(name=>name.startsWith("section-marker--"))?.replace("section-marker--","")||"",
            numberWidth:marker.querySelector(".section-marker-number")?.getBoundingClientRect().width||0,
            numberHeight:marker.querySelector(".section-marker-number")?.getBoundingClientRect().height||0,
            numberBorder:getComputedStyle(marker.querySelector(".section-marker-number")).borderTopWidth,
            numberRadius:getComputedStyle(marker.querySelector(".section-marker-number")).borderRadius,
            numberBackground:getComputedStyle(marker.querySelector(".section-marker-number")).backgroundColor,
            numberShadow:getComputedStyle(marker.querySelector(".section-marker-number")).boxShadow,
            separatorWidth:getComputedStyle(marker.querySelector(".section-marker-divider")).width,
            separatorHeight:getComputedStyle(marker.querySelector(".section-marker-divider")).height
          })),
          benefit:(()=>{
            const element=document.querySelector(".hero-title-benefit");
            if(!element)return null;
            const style=getComputedStyle(element);
            return {
              text:element.innerText.replace(/\s+/g," ").trim(),
              color:style.color,
              textDecorationLine:style.textDecorationLine,
              accentElements:element.querySelectorAll(".accent").length,
              underlineElements:element.querySelectorAll(".accent-underline,svg").length
            };
          })()
        },
        progress: Number.parseFloat(getComputedStyle(header).getPropertyValue("--header-progress")),
        panel: (() => {
          const s = getComputedStyle(header, "::before");
          return { left:parseFloat(s.left), right:parseFloat(s.right) };
        })(),
        frameLeftPadding: cta.getBoundingClientRect().left -
          (header.getBoundingClientRect().left + parseFloat(getComputedStyle(header,"::before").left)),
        frameRightPadding: (header.getBoundingClientRect().right -
          parseFloat(getComputedStyle(header,"::before").right)) -
          document.querySelector(".brand").getBoundingClientRect().right
      };
    });

    assert.equal(initial.lang, "ar-SA", `${viewport.name}: Arabic document language is missing`);
    assert.equal(initial.dir, "rtl", `${viewport.name}: RTL direction is missing`);
    assert.ok(initial.titleVisible && initial.titleText.length > 5, `${viewport.name}: RUWA hero content is not rendered`);
    assert.ok(initial.bodyTextLength > 300, `${viewport.name}: document body appears blank`);
    assert.ok(initial.bodyHeight > viewport.height * 2, `${viewport.name}: full landing page did not load`);
    assert.ok(initial.logoLoaded, `${viewport.name}: local RUWA logo failed to load`);
    assert.equal(initial.heroImageCount, 1, `${viewport.name}: approved Hero dentist portrait is missing`);
    assert.equal(initial.heroImageLoaded, true, `${viewport.name}: approved local Hero portrait did not load at its intrinsic size`);
    assert.equal(initial.heroImageVisible, true, `${viewport.name}: Hero portrait is not visibly rendered`);
    assert.ok(initial.heroImageSource==="assets/ruwa-hero-90-768.webp", `${viewport.name}: Hero portrait is not the approved external immutable WebP asset`);
    assert.equal(initial.heroImageWidth, 768, `${viewport.name}: portrait intrinsic width is incorrect`);
    assert.equal(initial.heroImageHeight, 1152, `${viewport.name}: portrait intrinsic height is incorrect`);
    assert.ok(initial.heroImageTiltDegrees >= 0.2 && initial.heroImageTiltDegrees <= 1.1, `${viewport.name}: dentist portrait must lean slightly toward the Hero copy`);
    assert.equal(initial.heroImagePreloadPresent, true, `${viewport.name}: external Hero image must match its preload`);
    assert.equal(initial.heroAvifSourcePresent, false, `${viewport.name}: unexpected AVIF source remains in Hero markup`);
    assert.equal(initial.heroMarkupImageReferencePresent, true, `${viewport.name}: Hero does not use the approved local portrait`);
    assert.equal(initial.heroImageDisclosurePresent, true, `${viewport.name}: AI-generated portrait disclosure is missing`);
    assert.equal(initial.heroVisualNodeCount, 0, `${viewport.name}: image frame/decorative elements remain`);
    assert.equal(initial.heroBottomItemCount, 3, `${viewport.name}: approved Hero principles are missing`);
    assert.equal(initial.heroCopyLayoutValid, true, `${viewport.name}: Hero copy is outside its approved responsive content column`);
    assert.equal(initial.horizontalOverflow, false, `${viewport.name}: horizontal overflow detected`);

    assert.deepEqual(initial.expectations.cardTitles,["النتائج تختلف من شخص لآخر","قد تحدث حساسية أو تهيّج مؤقت","الحشوات والتيجان والقشور لا تستجيب للتبييض","العناية بعد التبييض"],"Published expectations cards are incomplete or out of order");
    assert.equal(initial.expectations.gridColumnCount,2,"Desktop expectations must use two balanced columns");
    assert.equal(initial.expectations.horizontalOverflow,false,"Published expectations section must not overflow horizontally");
    assert.deepEqual(initial.markerSystem.markers.map(({number,label,context})=>({number,label,context})),[
      {number:"01",label:"العناية بابتسامتك",context:"hero"},
      {number:"02",label:"افهم سبب تغيّر اللون أولًا",context:"paper"},
      {number:"03",label:"طرق التبييض",context:"canvas"},
      {number:"04",label:"خطوات التقييم",context:"canvas"},
      {number:"05",label:"السلامة والملاءمة",context:"paper"},
      {number:"06",label:"رعاية تبدأ بالفهم",context:"paper"},
      {number:"07",label:"آراء المرضى",context:"canvas"},
      {number:"08",label:"تصوّر مكاني تجريبي",context:"paper"},
      {number:"09",label:"الأسئلة الشائعة",context:"canvas"},
      {number:"10",label:"معاينة تفاعلية",context:"dark"}
    ], `${viewport.name}: immutable preview does not render the complete approved ten-marker system`);
    assert.ok(initial.markerSystem.markers.every(marker=>marker.numberWidth>=10&&marker.numberWidth<=22&&
      marker.numberHeight>=12&&marker.numberHeight<=18&&marker.numberBorder==="0px"&&
      marker.numberRadius==="0px"&&marker.numberBackground==="rgba(0, 0, 0, 0)"&&
      marker.numberShadow==="none"&&marker.separatorWidth==="2px"&&
      Number.parseFloat(marker.separatorHeight)>=14.2&&Number.parseFloat(marker.separatorHeight)<=14.6&&
      Math.abs(Number.parseFloat(marker.separatorHeight)-marker.numberHeight)<=.2),
      `${viewport.name}: published marker numbers must remain plain text and each separator must match the number height`);
    assert.ok(initial.markerSystem.benefit&&
      initial.markerSystem.benefit.text==="بخطة تناسب حالتك"&&
      initial.markerSystem.benefit.color==="rgb(24, 122, 128)"&&
      initial.markerSystem.benefit.textDecorationLine==="none"&&
      initial.markerSystem.benefit.accentElements===0&&
      initial.markerSystem.benefit.underlineElements===0,
      `${viewport.name}: published Hero benefit line does not use the complete, unadorned RUWA Teal treatment`);
    assert.deepEqual(initial.navLabels,
      ["أسباب تغيّر اللون","خيارات التبييض","خطوات التقييم","السلامة والتوقعات","الفريق الطبي","آراء المرضى","تصوّر مكاني تجريبي","الأسئلة الشائعة"],
      `${viewport.name}: the eight navigation labels or their order changed`);
    assert.ok(initial.navLinkTypography.every(link=>
      link.fontFamily.includes("IBM Plex Sans Arabic")&&link.fontSize===14&&
      link.fontWeight===600&&Math.abs(link.lineHeight-22.4)<.2&&
      link.color==="rgb(48, 74, 84)"&&link.whiteSpace==="nowrap"&&
      (link.height===0||link.height>=36)
    ), `${viewport.name}: visible and collapsed navigation links must retain the approved typography: ${JSON.stringify(initial.navLinkTypography)}`);
    assert.equal(initial.navLinkTypography.filter(link=>link.height>=36).length,3,
      `${viewport.name}: expanded desktop navigation must show exactly its three primary links`);
    assert.equal(initial.navLinkTypography.filter(link=>link.height===0).length,5,
      `${viewport.name}: the five secondary links must remain collapsed until navigation opens`);

    await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
    await page.waitForFunction(() => {
      const header=document.querySelector(".site-header");
      return header&&Number.parseFloat(getComputedStyle(header).getPropertyValue("--header-progress"))>=.999;
    }, null, { timeout: 15000 });
    await page.waitForTimeout(420);
    const compact = await page.evaluate(() => {
      const header = document.querySelector(".site-header");
      const rect = element => {
        const r = element.getBoundingClientRect();
        return { left:r.left, right:r.right, width:r.width, centerX:r.left+r.width/2 };
      };
      const panel = getComputedStyle(header, "::before");
      const nav = rect(document.querySelector("#main-nav"));
      return {
        progress: Number.parseFloat(getComputedStyle(header).getPropertyValue("--header-progress")),
        header: rect(header),
        brand: rect(document.querySelector(".brand")),
        nav,
        cta: rect(document.querySelector(".header-action")),
        navLinkSizes:[...document.querySelectorAll("#main-nav a")].map(link=>Number.parseFloat(getComputedStyle(link).fontSize)),
        headerLeft: header.getBoundingClientRect().left,
        headerRight: header.getBoundingClientRect().right,
        panelLeft: parseFloat(panel.left),
        panelRight: parseFloat(panel.right),
        panelWidth: header.getBoundingClientRect().width - parseFloat(panel.left) - parseFloat(panel.right),
        frameLeftPadding: rect(document.querySelector(".header-action")).left -
          (header.getBoundingClientRect().left + parseFloat(panel.left)),
        frameRightPadding: (header.getBoundingClientRect().right - parseFloat(panel.right)) -
          rect(document.querySelector(".brand")).right
      };
    });

    assert.equal(compact.progress, 1, `${viewport.name}: shared header progress did not reach compact state`);
    assert.ok(compact.navLinkSizes.length===8&&compact.navLinkSizes.every(size=>size===14),
      `${viewport.name}: navigation typography changed unexpectedly in the compact header`);
    assert.ok(compact.panelLeft > initial.panel.left && compact.panelRight > initial.panel.right,
      `${viewport.name}: both public preview frame edges did not move inward`);
    assert.ok(compact.panelWidth < initial.header.width - initial.panel.left - initial.panel.right,
      `${viewport.name}: public preview frame did not become narrower`);
    const frameLeftTravel=compact.panelLeft-initial.panel.left;
    const frameRightTravel=compact.panelRight-initial.panel.right;
    const whatsappLeftTravel=compact.cta.left-initial.cta.left;
    const brandRightTravel=initial.brand.right-compact.brand.right;
    assert.ok(Math.abs(frameLeftTravel-whatsappLeftTravel)<=1.5,
      `${viewport.name}: public glass-frame left edge differs from WhatsApp edge travel by more than 1.5px`);
    assert.ok(Math.abs(frameRightTravel-brandRightTravel)<=1.5,
      `${viewport.name}: public glass-frame right edge differs from brand edge travel by more than 1.5px`);
    assert.ok(Math.abs(compact.frameLeftPadding-initial.frameLeftPadding)<=1.5,
      `${viewport.name}: public preview frame-to-WhatsApp padding drifted`);
    assert.ok(Math.abs(compact.frameRightPadding-initial.frameRightPadding)<=1.5,
      `${viewport.name}: public preview frame-to-brand padding drifted`);
    assert.ok(compact.brand.centerX < initial.brand.left + initial.brand.width/2,
      `${viewport.name}: brand did not converge toward centered navigation`);
    assert.ok(compact.cta.centerX > initial.cta.left + initial.cta.width/2,
      `${viewport.name}: WhatsApp CTA did not converge toward centered navigation`);
    assert.ok(Math.abs(compact.nav.centerX - (initial.header.left + initial.header.width/2)) <= 1,
      `${viewport.name}: centered navigation drifted`);
    assert.equal(pageErrors.length, 0, `${viewport.name}: JavaScript runtime errors: ${pageErrors.join(" | ")}`);
    assert.equal(localResourceFailures.length, 0, `${viewport.name}: local CDN resources failed: ${JSON.stringify(localResourceFailures)}`);

    results.push({
      ...viewport,
      httpStatus: response.status(),
      title: await page.title(),
      bodyTextLength: initial.bodyTextLength,
      pageHeight: initial.bodyHeight,
      logoLoaded: initial.logoLoaded,
      heroImageCount: initial.heroImageCount,
      heroVisualNodeCount: initial.heroVisualNodeCount,
      initialFrameWidth: Number((initial.header.width-initial.panel.left-initial.panel.right).toFixed(2)),
      compactFrameWidth: Number(compact.panelWidth.toFixed(2)),
      leftInsetPx: Number(compact.panelLeft.toFixed(2)),
      rightInsetPx: Number(compact.panelRight.toFixed(2)),
      jsErrors: pageErrors.length,
      localResourceFailures: localResourceFailures.length
    });

    console.log(`[PASS] ${viewport.name}: public URL rendered complete RUWA page; assets, RTL and synchronized header passed.`);
    await context.close();
  }
  const context = await browser.newContext({ viewport: ctaAuditViewport });
  await context.addCookies([{
    name: "__Http-phish", value: "1", domain: "rawcdn.githack.com", path: "/",
    httpOnly: true, secure: true, sameSite: "Lax"
  }]);
  const page = await context.newPage();
  const response = await page.goto(previewUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
  assert.ok(response && response.ok(), "tablet-768: public preview did not return HTTP 2xx");
  await page.waitForSelector(".header-action > span", { state: "visible", timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  const ctaTypography = await page.evaluate(() => {
    const parent = document.querySelector(".header-action");
    const label = parent?.querySelector(":scope > span");
    if (!parent || !label) return null;
    const parentStyle = getComputedStyle(parent);
    const labelStyle = getComputedStyle(label);
    return {
      parentFontSizePx: Number.parseFloat(parentStyle.fontSize),
      labelFontSizePx: Number.parseFloat(labelStyle.fontSize),
      differencePx: Math.abs(Number.parseFloat(parentStyle.fontSize) - Number.parseFloat(labelStyle.fontSize)),
      parentFontFamily: parentStyle.fontFamily,
      labelFontFamily: labelStyle.fontFamily
    };
  });
  assert.ok(ctaTypography, "tablet-768: CTA parent or direct label was not found");
  assert.ok(ctaTypography.differencePx <= 0.5,
    `tablet-768: CTA parent/label font-size difference exceeds 0.5px: ${JSON.stringify(ctaTypography)}`);
  results.push({ ...ctaAuditViewport, ctaTypography });
  console.log(`[PASS] tablet-768: CTA parent/label font-size difference ${ctaTypography.differencePx}px.`);
  await context.close();
} finally {
  await browser.close();
}

console.log(JSON.stringify({ previewUrl, results }, null, 2));
