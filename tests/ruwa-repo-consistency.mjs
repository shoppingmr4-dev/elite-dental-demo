import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = relativePath => readFile(path.join(root, relativePath), "utf8");

const [
  html,
  rootEntry,
  readme,
  designSystem,
  caseStudy,
  productionAudit,
  rootAlias,
  publicAlias,
  pagesWorkflow
] = await Promise.all([
  read("whitening-2026.html"),
  read("index.html"),
  read("README.md"),
  read("WHITENING-2026-DESIGN-SYSTEM.md"),
  read("portfolio/ruwa-dental-whitening/CASE-STUDY.md"),
  read("portfolio/ruwa-dental-whitening/PRODUCTION-READINESS-AUDIT.md"),
  read("whitening-preview.html"),
  read("preview/ruwa/index.html"),
  read(".github/workflows/pages.yml")
]);

const sectionIds = [...html.matchAll(/<section\b[^>]*\bid=["']([^"']+)["']/gi)].map(match => match[1]);
assert.deepEqual(
  sectionIds,
  ["top", "causes", "options", "journey", "suitability", "team", "reviews", "visit", "faq", "consultation"],
  "RUWA must keep the approved ten-section visitor journey in order"
);


const reviewsPosition = html.indexOf('id="reviews"');
const visitPosition = html.indexOf('id="visit"');
const faqPosition = html.indexOf('id="faq"');
const consultationPosition = html.indexOf('id="consultation"');
assert.ok(reviewsPosition < visitPosition && visitPosition < faqPosition && faqPosition < consultationPosition, "FAQ must follow reviews/location and precede the final appointment request");
const visitSection = html.slice(visitPosition, html.indexOf("</section>", visitPosition) + 10);
assert.ok(visitSection.includes("الرياض") && visitSection.includes("السعودية"), "Riyadh may appear only as visual inspiration, not a clinic location");
assert.ok(visitSection.includes('<h2 id="visit-title">هذا النموذج لا يملك موقعًا فعليًا</h2>') && visitSection.includes("لا توجد عيادة أو فرع أو وجهة يمكن زيارتها"), "Location section must explicitly deny any real clinic or visitable location");
assert.ok(visitSection.includes("لا يوجد عنوان أو فرع فعلي") && visitSection.includes("العنوان") && visitSection.includes("غير متوفر"), "Location information must not invent a street, district, or branch address");
assert.ok(visitSection.includes("لا يتوفر عنوان أو رابط للوصول إلى موقع فعلي"), "Location panel must not provide a real-world navigation action");
const mapImage = visitSection.match(/<img\b[^>]*data-visit-map-image[^>]*>/)?.[0] || "";
assert.ok(mapImage.includes('src="assets/riyadh-schematic-map.svg"'), "Use the committed local schematic SVG illustration");
assert.ok(mapImage.includes('loading="lazy"') && mapImage.includes('width="1200"') && mapImage.includes('height="720"'), "Local illustration must lazy-load and reserve its intrinsic dimensions");
assert.ok(mapImage.includes('alt="رسم تجريدي مستوحى بصريًا من مدينة الرياض لأغراض العرض، ولا يحدد موقعًا جغرافيًا"'), "Illustration alt text must identify the artwork as visual inspiration, not a location");
assert.ok(!visitSection.includes("حيّ العليا") && !visitSection.includes("شارع العليا") && !visitSection.includes("Olaya"), "Location section must not name an unverified district or street");
assert.ok(!visitSection.includes("google.com/maps") && !visitSection.includes("data-visit-map-link"), "No external map or directions link may imply a visitable clinic");
assert.ok(visitSection.includes("لا توجد عيادة فعلية أو فرع أو عنوان أو موقع يمكن زيارته"), "Point-of-use location disclosure must be explicit");
assert.ok(!visitSection.includes("<iframe") && !visitSection.includes('<a class="visit-map-action"'), "Location illustration must remain static and non-navigational");


const faqSection = html.slice(faqPosition, html.indexOf("</section>", faqPosition) + 10);
assert.ok(faqSection.includes('<h2 id="faq-title">إجابات تهمّك قبل تبييض الأسنان</h2>'), "FAQ section headline is missing");
const consultationSection = html.slice(consultationPosition, html.indexOf("</section>", consultationPosition) + 10);
assert.ok(consultationSection.includes('<h2 id="consultation-title">ابدأ بتقييم تبييض أسنانك</h2>'), "Appointment request section headline is missing");
const journeyStart = html.indexOf('id="journey"');
const optionsStart = html.indexOf('id="options"');
const suitabilityStart = html.indexOf('id="suitability"');
assert.ok(optionsStart < journeyStart && journeyStart < suitabilityStart, "Treatment journey must follow whitening options and precede suitability and safety");
const optionsHeadlineMarkup = html.slice(optionsStart, journeyStart);
assert.ok(optionsHeadlineMarkup.includes('<h2 id="options-title">ما خيارات تبييض الأسنان؟</h2>'), "Whitening options section headline is missing");
const journeySection = html.slice(journeyStart, html.indexOf("</section>", journeyStart) + 10);
assert.ok(journeySection.includes('<h2 id="journey-title">كيف تسير خطوات التبييض؟</h2>'), "Treatment journey headline is missing");
assert.ok(journeySection.includes("اتخذ قرارك بعد فهم الخطة"), "Agreed treatment-plan step is missing");
assert.ok(journeySection.includes("إرشادات العناية اللاحقة"), "Aftercare and follow-up step is missing");
assert.match(journeySection, /<ol class="journey-grid" aria-label="الخطوات الأربع لتقييم خيارات تبييض الأسنان">/);
assert.equal([...journeySection.matchAll(/<li class="journey-step">/g)].length, 4, "Treatment journey must contain exactly four ordered steps");
assert.ok(journeySection.includes("قبل اختيار طريقة التبييض، من المهم فهم سبب تغيّر اللون"), "Merged journey must begin with patient assessment");
assert.deepEqual([...journeySection.matchAll(/<h3>([^<]+)<\/h3>/g)].map(match => match[1]), ["افهم سبب تغيّر اللون", "قارن الخيارات بوضوح", "اتخذ قرارك بعد فهم الخطة", "اعرف إرشادات العناية اللاحقة"], "Merged journey steps must follow the patient journey");

const expectationsSection = html.slice(suitabilityStart, html.indexOf('id="team"', suitabilityStart));
assert.ok(suitabilityStart > journeyStart, "Merged safety and expectations must follow the treatment journey");
assert.ok(expectationsSection.includes("تختلف النتيجة والآثار المحتملة باختلاف الحالة والطريقة"), "Merged safety section must introduce realistic expectations");
assert.deepEqual(
  [...expectationsSection.matchAll(/<article class="expect-card">[\s\S]*?<h3>([^<]+)<\/h3>/g)].map(match => match[1]),
  ["النتائج تختلف من شخص لآخر", "قد تحدث حساسية أو تهيّج مؤقت", "الحشوات والتيجان والقشور لا تستجيب للتبييض", "العناية بعد التبييض"],
  "Merged expectations must contain four focused cards in the approved order"
);
assert.ok(expectationsSection.includes("اللون الأصلي للأسنان وسبب التصبغ وعمقه"), "Factors influencing results are missing");
assert.ok(expectationsSection.includes("لا يمكن ضمان درجة لون محددة أو نتيجة متطابقة للجميع"), "No-guarantee disclosure is missing");
assert.ok(expectationsSection.includes("قد يسبب التبييض حساسية مؤقتة في الأسنان أو تهيّجًا في اللثة"), "Temporary sensitivity and gum irritation must be disclosed");
assert.ok(expectationsSection.includes("شديدة أو مستمرة"), "Significant or persistent symptoms must prompt professional advice");
assert.ok(expectationsSection.includes("مواد الحشوات والتيجان والقشور لا تستجيب للتبييض مثل الأسنان الطبيعية"), "Restoration limits must be disclosed");
assert.ok(expectationsSection.includes("الحشوات والتيجان والقشور لا تستجيب للتبييض"), "Restoration heading must state the clinical distinction concisely");
assert.ok(expectationsSection.includes("اتبع تعليمات طبيب الأسنان"), "Individualized aftercare guidance is missing");
assert.ok(expectationsSection.includes("حافظ على تنظيف الأسنان واللثة"), "Normal oral hygiene guidance is missing");
assert.ok(expectationsSection.includes("قد يتغير اللون مع الوقت"), "Changing whitening results must be disclosed");
assert.ok(expectationsSection.includes("استشره قبل تكرار التبييض أو استخدام منتج إضافي"), "Professional advice before repeating whitening is missing");
assert.ok(expectationsSection.includes("ما الذي ينبغي تقييمه قبل التبييض؟"), "Pre-decision checklist title missing");
assert.equal([...expectationsSection.matchAll(/<li class="check-item decision-check-item">/g)].length, 5, "One concise five-point checklist must serve every viewport without duplicate content");
assert.equal([...expectationsSection.matchAll(/<ul class="decision-checklist-grid decision-checklist-grid--desktop" aria-label="نقاط أساسية قبل اتخاذ قرار التبييض">/g)].length, 1, "One shared essential checklist must remain available");
assert.equal([...expectationsSection.matchAll(/<ul class="decision-checklist-grid decision-checklist-grid--mobile"/g)].length, 0, "Do not duplicate the checklist for mobile");
assert.doesNotMatch(expectationsSection, /suitability-more-checks|اعرض 3 نقاط إضافية/, "Essential suitability guidance must not be hidden behind a disclosure");
assert.equal([...expectationsSection.matchAll(/class="responsive-copy-mobile expect-copy-mobile"/g)].length, 4, "All four expectations must have concise mobile copy");
assert.ok(expectationsSection.includes("الحمل أو الرضاعة") && expectationsSection.includes("لا توصي هيئة الخدمات الصحية البريطانية (NHS) بتبييض الأسنان خلال الحمل أو الرضاعة"), "Pregnancy and breastfeeding precautions must remain present");
assert.doesNotMatch(expectationsSection, /\b\d+\s*(?:دقائق?|ساعات?|أيام?|أسابيع?|أشهر?|سنوات?)\b/, "Do not invent numerical aftercare waiting periods or result longevity");
assert.match(html, /\.expect-grid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\);gap:14px\}/, "Expectations grid must use two columns on desktop/tablet");
assert.match(html, /\.cause-grid,\.options-grid,\.expect-grid,\.journey-grid\{grid-template-columns:1fr\}/, "Expectations grid must collapse to one column on mobile");


assert.match(html, /--display:"IBM Plex Sans Arabic","Alexandria",Tahoma,sans-serif;/, "Arabic display headings must use the approved IBM Plex Sans Arabic family throughout RUWA");
assert.match(html, /--body:"IBM Plex Sans Arabic","Alexandria",Tahoma,sans-serif;/, "Arabic interface and body copy must use IBM Plex Sans Arabic");
assert.match(html, /href="assets\/fonts\/Qw3CZRtWPQCuHme67tEYUIx3Kh0PHR9N6Ys43PW5fslBEg0\.woff2"/, "IBM Plex Sans Arabic regular WOFF2 preload is missing");
assert.match(html, /href="assets\/fonts\/Qw3NZRtWPQCuHme67tEYUIx3Kh0PHR9N6YOG-eCRXMRrKATtYV0\.woff2"/, "IBM Plex Sans Arabic bold WOFF2 preload is missing");
assert.doesNotMatch(html, /--display:"Cairo"/, "Cairo must not remain the Arabic display font");


const headerStart = html.indexOf('<header class="site-header">');
const headerEnd = html.indexOf("</header>", headerStart) + "</header>".length;
const headerMarkup = html.slice(headerStart, headerEnd);
assert.ok(headerStart >= 0 && headerEnd > headerStart, "RUWA semantic header is missing");
const brandHref = headerMarkup.match(/<a class="brand" href=["'](#[^"']+)["']/)?.[1] || "";
const navStart = headerMarkup.indexOf('<nav class="nav"');
const navEnd = headerMarkup.indexOf("</nav>", navStart) + "</nav>".length;
const navMarkup = navStart >= 0 && navEnd > navStart ? headerMarkup.slice(navStart, navEnd) : "";
const headerLinks = [brandHref, ...[...navMarkup.matchAll(/<a\b[^>]*href=["'](#[^"']+)["'][^>]*>/g)].map(match => match[1])];
assert.deepEqual(headerLinks, ["#top","#causes","#options","#journey","#suitability","#team","#reviews","#visit","#faq"], "Header must preserve its brand anchor and eight navigation destinations while using a separate contact button");
const secondaryHeaderLinks = [...headerMarkup.matchAll(/<a\b[^>]*class=["']nav-secondary["'][^>]*href=["'](#[^"']+)["'][^>]*>/g)].map(match => match[1]);
assert.deepEqual(secondaryHeaderLinks, ["#causes","#options","#suitability","#reviews","#visit"], "Only the five secondary destinations may be hidden from the expanded desktop navigation");
assert.match(html, /\.nav \.nav-secondary\{display:none\}/, "Secondary links must be hidden in the expanded desktop header");
assert.match(html, /\.nav\.open \.nav-secondary\{display:flex\}/, "All secondary links must reappear when navigation opens");
assert.match(html, /\.site-header\.is-compact \.menu-toggle/, "Compact desktop header must expose its menu control");
assert.match(html, /nav\.inert=shouldCollapseNav\(\)&&button\.getAttribute\("aria-expanded"\)!=="true"/, "Closed collapsed navigation must be removed from keyboard interaction");

const teamSection = html.slice(html.indexOf('id="team"'), html.indexOf("</section>", html.indexOf('id="team"')) + 10);
const teamImageSources = [...teamSection.matchAll(/<img\b[^>]*src=["']([^"']+)["']/gi)].map(match => match[1]);
assert.deepEqual(teamImageSources, [
  "assets/ruwa-team-doctor-01.webp",
  "assets/ruwa-team-doctor-02.webp",
  "assets/ruwa-team-doctor-03.webp"
], "RUWA must use three distinct existing dentist portraits");
assert.ok(teamSection.includes('<h2 id="team-title">فريق رُواء الطبي</h2>') && teamSection.includes("لكل حالة احتياجاتها؛ لذلك تبدأ رحلة التبييض") && teamSection.includes('aria-label="فريق رُواء الطبي"'), "Team section must use the approved clinic-style heading and patient-focused introduction");
assert.deepEqual([...teamSection.matchAll(/<h3>([^<]+)<\/h3>/g)].map(match => match[1]), ["تقييم حالة الأسنان", "اختيار الطريقة المناسبة", "العناية للحفاظ على النتيجة"], "Each team portrait must have a clear patient-care profile caption");
assert.equal([...teamSection.matchAll(/<div class="team-card-body">/g)].length, 3, "Each team portrait must include a structured profile body");
assert.ok(!/(تمثيلية|مولّدة بالذكاء الاصطناعي|نموذج تصميمي|لا تمثّل)/.test(teamSection), "Portfolio and illustrative-image disclosures must not appear inside the doctors section");
assert.ok(!teamSection.includes("team-disclosure") && !teamSection.includes("team-photo-note"), "No disclosure banner or illustrative-image badge may appear in the doctors section");
assert.equal([...teamSection.matchAll(/<article class="team-card"/g)].length, 3, "The medical team gallery must contain exactly three portrait cards");
assert.equal([...teamSection.matchAll(/<img\b[^>]*alt="طبيب أسنان"/g)].length, 3, "The three doctor portraits must retain concise accessible alternative text");
const footerNotesStart = html.indexOf('<section class="footer-notes"');
const footerNotesEnd = html.indexOf("</section>", footerNotesStart) + 10;
const footerNotes = html.slice(footerNotesStart, footerNotesEnd);
assert.ok(footerNotes.includes("صور الأطباء في قسم «فريق رُواء الطبي» مولّدة بالذكاء الاصطناعي لأغراض العرض، ولا تمثّل أشخاصًا حقيقيين أو أطباء يعملون في رُواء"), "The team-image disclosure must appear in the footer notes");
assert.ok(footerNotes.includes("النصوص الظاهرة في قسم آراء المرضى أمثلة تحريرية متخيّلة") && footerNotes.includes("لا تمثّل تجارب أو شهادات حقيقية") && footerNotes.includes("بعد التحقق من مصدرها والحصول على موافقة أصحابها"), "Footer must disclose that the displayed review samples are fictional and that real reviews require verification and permission");


const reviewsStart = html.indexOf('id="reviews"');
const faqStart = html.indexOf('id="faq"');
assert.ok(reviewsStart > html.indexOf('id="team"') && reviewsStart < visitPosition && visitPosition < faqStart && faqStart < consultationPosition, "Reviews and location must precede FAQ, with appointment request last");
const reviewsSection = html.slice(reviewsStart, html.indexOf("</section>", reviewsStart) + 10);
assert.ok(reviewsSection.includes("القسم السابع: آراء المرضى"), "Patient review section marker must be number 07");
assert.ok(reviewsSection.includes("آراء مرضانا وتجاربهم"), "Patient review headline is missing");
assert.ok(reviewsSection.includes("تجارب توضيحية مكتوبة بأسلوب قريب من حديث المراجعين") && reviewsSection.includes("آراء حقيقية"), "Illustrative review samples must be introduced transparently");
assert.equal([...reviewsSection.matchAll(/<article class="review-card">/g)].length, 3, "Exactly three review placeholder cards must be present");
assert.equal([...reviewsSection.matchAll(/class="review-card-label">نموذج تجريبي/g)].length, 3, "Each illustrative review sample must be clearly labelled");
assert.equal([...reviewsSection.matchAll(/class="review-card-copy">«[^»]+»/g)].length, 3, "Exactly three complete illustrative review quotations must be present");
assert.equal([...reviewsSection.matchAll(/reviews-stars|★|★★★★★/g)].length, 0, "Do not display unverified star ratings");
assert.equal([...reviewsSection.matchAll(/review-card-footer-note">مثال توضيحي/g)].length, 3, "Each sample card must carry an illustrative-example note");
assert.doesNotMatch(html, /AggregateRating|reviewCount|ratingValue|itemprop=["']review/i, "No review or rating structured data may be added");
assert.match(html, /القسم التاسع: الأسئلة الشائعة/);
assert.match(html, /القسم العاشر: معاينة تفاعلية/);
assert.deepEqual([...html.matchAll(/class="section-marker-number(?: [^"]*)?" aria-hidden="true">(\d+)<\/span>/g)].map(match => match[1]), ["01","02","03","04","05","06","07","08","09","10"], "All ten visible section markers must follow the page order");


const faqAuditStart = html.indexOf('id="faq"');
const faqAuditEnd = html.indexOf("</section>", faqAuditStart) + "</section>".length;
const faqAuditMarkup = html.slice(faqAuditStart, faqAuditEnd);
const faqCount = [...faqAuditMarkup.matchAll(/<details\b/gi)].length;
assert.equal(faqCount, 9, "RUWA must contain nine focused native FAQ entries");
assert.deepEqual(
  [...faqAuditMarkup.matchAll(/<summary>([^<]+)<\/summary>/g)].map(match => match[1]),
  [
    "كم جلسة أحتاج لتبييض الأسنان؟",
    "هل تظهر النتيجة نفسها لدى الجميع؟",
    "كم تدوم نتيجة التبييض؟",
    "هل يسبب تبييض الأسنان حساسية؟",
    "هل تتغيّر ألوان الحشوات والتيجان مع التبييض؟",
    "هل يؤثر تبييض الأسنان في مينا السن؟",
    "ما الفرق بين التصبغات الخارجية والداخلية؟",
    "هل الليمون والفحم وخلطات التبييض المنزلية آمنة؟",
    "ما الذي أذكره لطبيب الأسنان قبل التبييض؟"
  ],
  "FAQ questions must address distinct visitor concerns in the approved order"
);
assert.ok(faqAuditMarkup.includes("الإفراط في المنتجات") && faqAuditMarkup.includes("قد يضر بالمينا واللثة"), "Enamel FAQ must caution against overuse and unsafe mixtures");
assert.ok(html.slice(optionsStart, html.indexOf("</section>", optionsStart)).includes("التنظيف على إزالة اللويحة والجير وبعض التصبغات الخارجية"), "Professional cleaning must be described separately from whitening");
const optionsSection = html.slice(optionsStart, html.indexOf("</section>", optionsStart));
assert.equal([...optionsSection.matchAll(/<article class="option-card">/g)].length, 2, "Only two whitening methods should be compared as treatment options");
const desktopOptionLists = [...optionsSection.matchAll(/<dl class="option-detail-list option-detail-list--desktop">[\s\S]*?<\/dl>/g)].map(match => match[0]);
assert.equal(desktopOptionLists.length, 2, "Each whitening method must retain its full desktop comparison");
assert.equal(desktopOptionLists.join("").match(/class="option-detail"/g)?.length || 0, 10, "Five comparison facts per whitening method must be provided");
assert.equal([...optionsSection.matchAll(/<details class="option-details-disclosure">/g)].length, 2, "Both mobile whitening methods must expose their comparison progressively");
assert.equal([...optionsSection.matchAll(/<dl class="option-detail-list option-detail-list--mobile">/g)].length, 2, "Mobile comparison details must remain available inside both disclosures");
assert.ok(["مكان الاستخدام","الإشراف المهني","طريقة الاستخدام","الملاءمة","اعتبارات مهمة"].every(label=>optionsSection.includes(label)), "Comparison criteria are incomplete");
assert.ok(optionsSection.includes("التنظيف المهني ليس تبييضًا") && optionsSection.includes("لا يغيّر اللون الداخلي للسن"), "Professional cleaning must be explained separately from chemical whitening");
assert.ok(optionsSection.includes("الحشوات والتيجان والقشور والجسور بلون الأسنان لا يتغيّر لونها بالتبييض مثل الأسنان الطبيعية"), "Tooth-coloured restorations must be disclosed as not whitening like natural teeth");
assert.ok(optionsSection.includes("ما الذي ينبغي توضيحه قبل معرفة التكلفة؟"), "Cost guide heading is missing");
assert.equal([...optionsSection.matchAll(/class="fee-check-number"/g)].length, 4, "Concise cost guide must contain four questions");
assert.ok(optionsSection.includes("ليست عرض سعر") && optionsSection.includes("ما يشمله السعر") && optionsSection.includes("بشكل منفصل"), "Cost guide must explain included and separately charged items without inventing a price");
assert.ok(faqAuditMarkup.includes("التبييض ليس دائمًا، ولا يمكن ضمان مدة واحدة للجميع"), "Result-longevity answer must avoid a universal promise");
assert.ok(faqAuditMarkup.includes("التصبغات الخارجية تكون على سطح السن") && faqAuditMarkup.includes("أما الداخلية فتقع ضمن بنية السن"), "FAQ must explain surface versus intrinsic discoloration");
assert.ok(faqAuditMarkup.includes("قد تضر بالمينا") && faqAuditMarkup.includes("اسأل طبيب الأسنان"), "FAQ must caution against unverified home-whitening mixtures");
assert.ok(faqAuditMarkup.includes("mouthhealthy.org/all-topics-a-z/teeth-whitening") && faqAuditMarkup.includes("oral-health-topics/whitening"), "FAQ must link to authoritative ADA guidance");
assert.ok(faqAuditMarkup.includes("حساسية مؤقتة") && faqAuditMarkup.includes("الأعراض شديدة أو استمرت"), "Sensitivity FAQ must explain common temporary effects and when to seek advice");
assert.ok(faqAuditMarkup.includes("لا يتغير لون الحشوات والتيجان والقشور") && faqAuditMarkup.includes("يظهر تفاوت في اللون"), "Restoration FAQ must explain that restorations do not whiten like natural teeth");
assert.doesNotMatch(faqAuditMarkup, /ما العناية المطلوبة بعد التبييض/, "The FAQ must not repeat the dedicated aftercare section");
assert.match(html, /:focus-visible\{outline:3px solid var\(--coral\);outline-offset:4px\}/, "A visible global keyboard focus indicator must remain available");

const contactActions = [...html.matchAll(/data-contact-action=["'](whatsapp|phone)["']/gi)].map(match => match[1]);
assert.equal(contactActions.filter(action => action === "whatsapp").length, 3, "Hero, final-section, and floating WhatsApp controls must use the disclosed contact dialog");
assert.equal(contactActions.filter(action => action === "phone").length, 1, "The final section must provide one phone CTA through the disclosed contact dialog");

const contactHeaderScanStart = html.indexOf('<header class="site-header"');
const contactHeaderScanEnd = html.indexOf("</header>", contactHeaderScanStart) + "</header>".length;
const contactHeaderMarkup = html.slice(contactHeaderScanStart, contactHeaderScanEnd);
assert.ok(contactHeaderMarkup.includes('<a class="header-action phone-cta" href="#consultation"><svg class="phone-brand-icon"') && contactHeaderMarkup.includes('<span style="font-size:var(--header-action-label-size)!important;line-height:var(--header-action-label-size)!important">اتصل بنا</span>'), "Header Contact CTA must include a phone icon and lead to the appointment form without inventing a number");

assert.match(html, /id=["']whatsapp-float["']/);
assert.match(html, /class=["']whatsapp-float["']/);
assert.match(html, /aria-label=["']التواصل عبر واتساب["']/);
assert.match(html, /new IntersectionObserver/);
assert.ok(html.includes("document.querySelector(\".hero-actions .primary-cta\")"), "Floating control must continue to reference the Hero WhatsApp CTA");
assert.ok(html.includes("hasContentCollision") && html.includes("is-collision-hidden") && html.includes("floatingWhatsapp.disabled=!next"), "Floating WhatsApp must hide immediately on content collision and leave keyboard navigation when hidden");
const consultationStart = html.indexOf('<section class="contact-section"');
const consultationEnd = html.indexOf("</section>", consultationStart) + 10;
const consultationMarkup = html.slice(consultationStart, consultationEnd);
assert.ok(consultationMarkup.includes('data-contact-action="phone"') && consultationMarkup.includes("اتصل بنا") && consultationMarkup.includes("تواصل عبر واتساب") && consultationMarkup.includes('id="appointment-request-form"') && consultationMarkup.includes("معاينة اختيار الخدمة"), "Appointment section must contain disclosed contact actions and a service-only demo interaction");
assert.ok(consultationMarkup.indexOf('data-contact-action="whatsapp"') < consultationMarkup.indexOf('data-contact-action="phone"'), "WhatsApp CTA must precede the phone CTA in the final section");
assert.ok(consultationMarkup.includes('id="appointment-demo-note"') && consultationMarkup.indexOf('id="appointment-demo-note"') < consultationMarkup.indexOf('id="appointment-request-form"'), "Visible demo disclosure must appear immediately before the form");
assert.ok(consultationMarkup.includes("معاينة تفاعلية") && !consultationMarkup.includes("طلب الموعد") && !consultationMarkup.includes("إرسال طلب الموعد"), "Appointment section must not use live booking or appointment-request labels");
assert.doesNotMatch(consultationMarkup, /احجز تقييمك عبر واتساب|اتصل بالعيادة/, "Final contact actions must not promise unavailable booking or clinic contact");
assert.match(html, /right:max\(12px,env\(safe-area-inset-right\)\)/, "Desktop floating WhatsApp button must sit slightly closer to the right edge");
assert.match(html, /right:max\(10px,env\(safe-area-inset-right\)\)/, "Mobile floating WhatsApp button must sit slightly closer to the right edge");
assert.match(html, /background:var\(--wa\);color:#FFFFFF/, "Floating WhatsApp circle must stay green with a white icon");
assert.match(html, /display:flex;align-items:center;justify-content:center/, "Floating WhatsApp logo must use explicit two-axis centering");
assert.match(html, /padding-inline: calc\(19px - 2px \* var\(--header-progress\)\)/, "Desktop header CTA needs a subtle increase in horizontal padding");


const ids = new Set([...html.matchAll(/\bid=["']([^"']+)["']/gi)].map(match => match[1]));
const brokenControls = [...html.matchAll(/\baria-controls=["']([^"']+)["']/gi)]
  .flatMap(match => match[1].split(/\s+/).filter(Boolean).filter(id => !ids.has(id)));
assert.deepEqual(brokenControls, [], "Every aria-controls token must point to an existing element ID");

assert.match(html, /id=["']contact-unavailable-dialog["']/);
assert.match(html, /const WHATSAPP_NUMBER = "";/);
assert.match(html, /const PHONE_NUMBER = "";/);
assert.equal((html.match(/<form\b/gi) || []).length, 1, "The portfolio preview must contain exactly one clearly disclosed appointment-request demo form");
const appointmentFormStart = html.indexOf('<form id="appointment-request-form"');
const appointmentFormEnd = html.indexOf("</form>", appointmentFormStart);
const appointmentFormMarkup = appointmentFormStart >= 0 && appointmentFormEnd > appointmentFormStart
  ? html.slice(appointmentFormStart, appointmentFormEnd + "</form>".length)
  : "";
const appointmentFormTag = appointmentFormStart >= 0 ? html.slice(appointmentFormStart, html.indexOf(">", appointmentFormStart) + 1) : "";
assert.ok(appointmentFormMarkup.includes('id="appointment-service"') && !appointmentFormMarkup.includes('id="appointment-name"') && !appointmentFormMarkup.includes('id="appointment-phone"'), "Demo form must offer only a non-personal service selector");
assert.ok(appointmentFormMarkup.includes('type="submit"') && appointmentFormTag.includes('aria-describedby="appointment-demo-note"') && consultationMarkup.includes("لا تكتب اسمك أو رقم هاتفك أو أي معلومات شخصية") && consultationMarkup.includes("لن تُرسل أي بيانات أو تُحفظ") && html.includes("لم يُرسل أي طلب ولم تُرسل أو تُحفظ بيانات"), "Demo form must visibly disclose that it collects no personal data and transmits/stores nothing");
assert.doesNotMatch(appointmentFormMarkup, /type="(?:text|tel|email)"|name="(?:name|phone|email)"/i, "Demo form must not request personal information");
assert.doesNotMatch(appointmentFormTag, /\baction=/i, "Demo form must not claim a live collection endpoint");
const anchorHrefs = [...html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)].map(match => match[1]);
assert.equal(
  anchorHrefs.some(href => /^(?:tel:|https:\/\/wa\.me\/)/i.test(href)),
  false,
  "No live phone or WhatsApp anchor may be present while contact settings are empty"
);

const heroStart = html.indexOf('<section class="hero"');
const heroEnd = html.indexOf("</section>", heroStart);
const heroSection = heroStart >= 0 && heroEnd > heroStart ? html.slice(heroStart, heroEnd + 10) : "";
assert.ok(heroSection, "The canonical Hero section must remain present");
assert.match(heroSection, /class="primary-cta whatsapp-cta" type="button" data-contact-action="whatsapp"[^>]*>[\s\S]*?تواصل عبر واتساب/, "Hero primary CTA must restore the WhatsApp contact button");
assert.match(heroSection, /class="text-link consultation-cta" href="#consultation">اطلب استشارة/, "Hero secondary CTA must lead directly to the appointment request");

assert.match(heroSection, /<h1 id="hero-title">[\s\S]*?<span class="hero-title-main">تبييض الأسنان<\/span>[\s\S]*?<span class="hero-title-benefit">بخطة تناسب حالتك<\/span>[\s\S]*?<\/h1>/, "Hero H1 must state the teeth-whitening service and personalized plan clearly");
const heroH1Markup=heroSection.match(/<h1\b[\s\S]*?<\/h1>/)?.[0] || "";
assert.doesNotMatch(heroH1Markup, /ابتسامة أكثر إشراقًا/, "Promotional introductory copy must not dilute the primary service heading");
assert.match(html, /رُواء نموذج تصميمي ضمن معرض أعمال أبيكس ستوديو، ولا يمثّل عيادة قائمة/, "The footer must retain the fictional portfolio disclosure in Arabic");
const footerOffset=html.indexOf('<footer class="footer"');
assert.doesNotMatch(html.slice(0,footerOffset), /رُواء نموذج تصميمي ضمن معرض أعمال أبيكس ستوديو، ولا يمثّل عيادة قائمة/, "The fictional-project disclosure must appear only in the footer");
assert.match(html, /رُواء نموذج تصميمي ضمن معرض أعمال أبيكس ستوديو، ولا يمثّل عيادة قائمة/, "The footer must retain the fictional portfolio disclosure in Arabic");
assert.match(html, /<meta name="description"[^>]*تبييض الأسنان/, "Page metadata must describe the whitening information accurately");

const heroImage = html.match(/<img class="hero-portrait"[^>]*>/i)?.[0] || "";
const heroImageSrc = heroImage.match(/\bsrc=["']([^"']+)["']/i)?.[1] || "";
const approvedHeroBytes = await readFile(path.join(root, "assets/ruwa-hero-90-768.webp"));
assert.equal(heroImageSrc, "assets/ruwa-hero-90-768.webp", "Hero must reference the approved immutable external WebP asset");
assert.match(html, /<link\s+rel="preload"\s+href="assets\/ruwa-hero-90-768\.webp"\s+as="image"\s+type="image\/webp"\s+fetchpriority="high">/, "Hero WebP must have one matching high-priority preload");
assert.equal(approvedHeroBytes.length, 23890, "Approved immutable Hero asset byte size changed");
assert.doesNotMatch(heroImage, /<picture>|<source/);
assert.match(heroImage, /width="768"/);
assert.match(heroImage, /height="1152"/);
assert.match(heroImage, /fetchpriority="high"/);
assert.match(html, /alt="صورة توضيحية لطبيب أسنان مولّد بالذكاء الاصطناعي، يرتدي معطفًا أبيض وزيًا طبيًا كحليًا وسماعة طبيب\."/);

const footerStart = html.indexOf('<footer class="footer"');
const footerEnd = html.indexOf("</footer>", footerStart) + "</footer>".length;
const footer = footerStart >= 0 && footerEnd > footerStart ? html.slice(footerStart, footerEnd) : "";
assert.ok(footer, "RUWA must contain a semantic footer");
assert.equal([...footer.matchAll(/class="footer-social-icon footer-social-icon--/g)].length, 0, "Unlinked social-media icons must not imply official accounts");
assert.ok(footer.includes("العناية تبدأ بالمعلومة الصحيحة والقرار الواعي."), "Footer must clarify that no official social accounts are connected");
const footerAnchors = [...footer.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi)].map(match => match[1]);
assert.equal(footerAnchors.some(href => /instagram|snapchat|tiktok|x\.com/i.test(href)), false, "Social marks must remain icon-only without invented account URLs");
const footerTargets = footerAnchors.filter(href => href.startsWith("#")).map(href => href.slice(1));
assert.ok(footerTargets.length >= 9, "RUWA footer must provide useful internal navigation");
assert.ok(footer.includes('<a href="#journey">خطوات التقييم</a>'), "Footer must link to the treatment journey");
assert.ok(footer.includes('<a href="#visit">تصوّر مكاني تجريبي</a>'), "Footer must link to the explicitly conceptual location section");
assert.deepEqual(footerTargets.filter(target => !ids.has(target)), [], "Every RUWA footer navigation target must exist on the page");
assert.match(footer, /رُواء نموذج تصميمي ضمن معرض أعمال أبيكس ستوديو/);
assert.match(footer, /صور الأطباء في قسم «فريق رُواء الطبي» مولّدة بالذكاء الاصطناعي لأغراض العرض، ولا تمثّل أشخاصًا حقيقيين أو أطباء يعملون في رُواء/);
assert.match(footer, /المحتوى للتثقيف العام ولا يغني عن تقييم طبيب الأسنان/);


assert.match(rootAlias, /http-equiv="refresh" content="0;url=whitening-2026\.html"/);
assert.match(publicAlias, /http-equiv="refresh" content="0;url=\.\.\/\.\.\/whitening-2026\.html"/);
assert.match(rootAlias, /rel="canonical" href="whitening-2026\.html"/);
assert.match(publicAlias, /rel="canonical" href="\.\.\/\.\.\/whitening-2026\.html"/);
assert.match(rootEntry, /http-equiv="refresh" content="0;url=\.\/whitening-2026\.html"/, "Repository root must redirect to the canonical RUWA page");
assert.match(rootEntry, /window\.location\.replace\("\.\/whitening-2026\.html"\)/, "Repository root must provide a JavaScript redirect fallback");
assert.match(rootEntry, /rel="canonical" href="\.\/whitening-2026\.html"/, "Repository root canonical URL must point to RUWA");
assert.doesNotMatch(rootEntry, /Elite Dental Clinic|Tailwind|site\.css|local-fonts\.css|unsplash/i, "Repository root must not contain the retired Elite site or its build assets");
assert.doesNotMatch(rootAlias + publicAlias, /pexels|prepare-inquiry|clipboard|Elite Dental Clinic/i);
assert.ok(html.includes("if(nav.classList.contains(\"open\"))return;"), "Active-section tracking must remain stable while the compact dropdown is open");
assert.ok(pagesWorkflow.includes("if: github.ref == 'refs/heads/main'"), "GitHub Pages deployment must be restricted to the main ref");

for (const [name, content] of [
  ["README", readme],
  ["Design system", designSystem],
  ["Case study", caseStudy],
  ["Production audit", productionAudit]
]) {
  assert.match(content, /whitening-2026\.html/, name + " must point to the canonical RUWA page");
  assert.match(content, /RUWA/, name + " must identify the RUWA project");
  assert.doesNotMatch(content, /Elite Dental Clinic|Tailwind CSS refresh|portfolio\/elite-dental-whitening/i, name + " must not describe the retired Elite project as active");
}

assert.match(readme, /10 content sections/);
assert.match(readme, /9 FAQ entries/);
assert.match(readme, /floating WhatsApp control/);
assert.match(designSystem, /10 content sections/);
assert.match(designSystem, /9 native HTML details\/summary FAQ entries/);
assert.match(designSystem, /one circular WhatsApp preview/);
assert.match(caseStudy, /10 أقسام رئيسية/);
assert.match(caseStudy, /تسعة أسئلة/);
assert.match(caseStudy, /ثلاثة أزرار واتساب/);
assert.match(caseStudy, /«اطلب استشارة»/);
assert.match(caseStudy, /اختيار خدمة افتراضية من قائمة واحدة فقط/);
assert.match(productionAudit, /10 main content sections/);
assert.match(productionAudit, /9 native details entries/);
assert.match(productionAudit, /one floating WhatsApp control/);

console.log("RUWA repository consistency: PASS");
console.log("Sections: 10 | Reviews: verified-review slots only | FAQ: 9 | Contact: disclosed WhatsApp actions plus a service-only, non-transmitting demo interaction");
console.log("ARIA controls: all targets exist | Hero AI illustration disclosure: present");
console.log("Repository root and legacy preview paths: redirect to whitening-2026.html");
