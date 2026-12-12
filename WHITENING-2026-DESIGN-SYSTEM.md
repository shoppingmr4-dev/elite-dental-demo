# Apex Studio — RUWA Dental Whitening Design and Implementation System

**Project:** fictional RUWA dental-whitening portfolio concept  
**Current source of truth:** whitening-2026.html  
**Working branch:** feature/elite-whitening-world-class-2026  
**Pull request:** #9 (draft; not merged)  
**Locale:** ar-SA · RTL  
**Status:** portfolio preview only; not a live clinic website

## 1. Purpose and source-of-truth rules

This document describes the current implementation, not a proposed or historical design.

There is one maintained RUWA implementation: **whitening-2026.html**. The files **whitening-preview.html** and **preview/ruwa/index.html** are compatibility redirect pages and must not contain a second copy of the landing page.

The root **index.html** is a minimal redirect to **whitening-2026.html**. It contains no second website implementation, legacy branding, or build dependencies.

RUWA is a fictional portfolio identity. No real clinic, dentist, employee, qualification, patient, review, rating, treatment result, price, address, opening time, phone number, or booking service is represented.

## 2. Brand and visual direction

**Direction:** Modern Clinical Editorial — contemporary, clear, calm, responsive, and service-focused.

| Token | Value | Role |
|---|---|---|
| Canvas | #F4F7FA | Main background |
| Paper | #FFFFFF | Content surfaces |
| Ink | #142D38 | Primary text |
| Ink 2 | #304A54 | Secondary text |
| Muted | #5C6D72 | Supporting text |
| Line | #DCE5EA | Borders and dividers |
| Teal | #187A80 | Primary action and key accent |
| Deep teal | #115A60 | Hover and emphasis |
| Coral | #B85D4A | Small editorial detail |
| Pale blue | #EAF3F8 | Quiet background tint |
| WhatsApp green | #25D366 | Icon recognition only; not the button background |

Do not add decorative trust badges, ratings, clinic logos, or medical credentials. Do not imitate proprietary artwork or copy another brand's page.

## 3. Typography and layout

- Arabic headings, navigation, interface, buttons, and body: locally hosted IBM Plex Sans Arabic, shared consistently across the full page.
- Preserve the existing typographic hierarchy, sizes, line heights, and weights; change the family, not the layout.
- Latin RUWA wordmark: locally hosted Cormorant Garamond, italic 500.
- Arabic copy remains natural, concise, and localized for a Saudi Arabic audience.
- Page direction is RTL; layout, icon placement, navigation, and focus order must remain correct for Arabic reading.
- Keep the first screen clear: one service proposition, supporting explanation, primary action, secondary contact option, and approved image.
- Maintain responsive behavior rather than using fixed desktop-only dimensions.
- Respect prefers-reduced-motion and preserve visible keyboard focus.

## 4. Approved Hero portrait — protected

- Asset: assets/ruwa-hero-90-768.webp
- Approved Git blob SHA: 170e1f3df855525aa96f75eface14dd0b7c1c674
- File size: 23,890 bytes
- Intrinsic size: 768 × 1152
- HTML class: hero-portrait
- Current presentation: contained image, bottom-centered focal position, eager loading, and high fetch priority.

Keep the Hero focused on the patient benefit and whitening choice. Place the fictional-portfolio disclosure in the footer; page metadata should describe the whitening information without labelling the page as a demo. The Hero portrait caption is patient-facing copy. Keep the AI-image and fictional-project disclosure in the footer.

The current page alt text describes an illustrative dentist portrait. The footer discloses that the visual is AI-generated and does not represent a real clinician. Never assign a real name, credential, clinic affiliation, patient identity, or testimonial to this image.

The approved file, its HTML element, figure placement, dimensions, focal position, framing, transform, and loading priority are protected. The source image's earlier documentation was inconsistent; the old Pexels-based preview has been retired. Do not add an external stock-photo credit to this image.

## 5. Current page architecture — exactly 10 content sections

Header and announcement strip:
- RUWA wordmark and Arabic descriptor.
- Eight navigation links to the visitor journey, including assessment, dentist selection, patient reviews, and location information.
- Header CTA: «اتصل بنا» with a phone icon; opens the disclosed contact-unavailable dialog because no real phone number is configured.
- Mobile menu with aria-expanded state and keyboard behavior.

Content sections in actual DOM order:

| DOM order | ID | Section | Current role |
|---:|---|---|---|
| 01 | top | Hero | Explain the whitening subject and guide the visitor to the options section with an internal CTA |
| 02 | causes | Causes of discoloration | Explain surface staining and deeper colour changes |
| 03 | options | Whitening options | Explain general options without claiming they are RUWA clinic services |
| 04 | journey | Assessment and treatment journey | Combine oral-health assessment, option discussion, agreed procedure, and aftercare into four ordered steps |
| 05 | suitability | Suitability, safety, and realistic expectations | Combine health/timing factors with result variation, potential effects, restoration limits, and aftercare |
| 06 | team | Dentist selection | Three cards explaining professional licensing, relevant whitening experience, and clear treatment planning; no invented doctor identities or credentials |
| 07 | reviews | Patient reviews | Three clearly labelled slots reserved for genuine, verified and permissioned patient feedback; no invented testimonials, quotations, star icons, or scores |
| 08 | visit | Location and access | A Riyadh-inspired abstract visual explicitly labelled as inspiration only; no clinic, branch, address, map destination, or directions link exists |
| 09 | consultation | Appointment request | A service-only demo interaction with a visible point-of-use disclosure; it collects no personal information and creates no appointment |
| 10 | faq | Frequently asked questions | Answer nine focused questions about session count, expected result variation, result longevity, sensitivity, restorations, enamel safety, surface versus intrinsic discoloration, unsafe DIY whitening trends, and what to discuss with a dentist |

The assessment content now lives inside the first two steps of the four-step treatment journey. Suitability and safety remain together with a nested realistic-expectations panel, preserving its four patient-information cards. The patient-reviews section contains three clearly labelled spaces for genuine patient experiences covering plan clarity, patient comfort, and aftercare. No quote or rating is invented or represented as an actual patient review; each published review must be verified and approved by its author. The location section introduces Riyadh and provides a city-wide Google Maps search without inventing a branch address. The footer is the only visible location for the fictional-portfolio disclosure and the AI-image disclosure. The dentist-selection section contains three cards about professional licensing, whitening experience, and treatment-plan clarity. It does not assign invented names, identities, licences, or credentials to the illustrated people; the footer discloses that the imagery is AI-generated.

## 6. FAQ source of truth

There are **9 native HTML details/summary FAQ entries** in the current page. They cover session count, result longevity, surface versus internal discoloration, cautions about DIY whitening mixtures, temporary sensitivity, restoration limits, and what health information to share with the dentist before whitening. The tests assert this exact count and the presence of authoritative clinical references.

Do not add duplicate questions simply to increase page length. Keep FAQ answers concise, evidence-based, non-diagnostic, and clinically reviewed before any real-clinic launch.

## 7. Contact behavior — exact current state

The Hero and header retain their contact actions. The three top-of-page buttons open a contact dialog explaining that no phone number or WhatsApp account is connected yet:

- Header: «اتصل بنا» with a phone icon; opens the contact-unavailable dialog.
- Hero primary: «تواصل عبر واتساب» with the WhatsApp icon; opens the contact-unavailable dialog.
- Hero secondary: «اتصل بنا» with a phone icon; opens the contact-unavailable dialog.
- Final section: WhatsApp and phone contact buttons route to the shared contact-unavailable dialog.
- Floating control: one circular WhatsApp preview appears after the Hero WhatsApp button leaves the viewport.

The central JavaScript configuration keeps WHATSAPP_NUMBER and PHONE_NUMBER empty. The Hero WhatsApp button, final-section WhatsApp button, and floating WhatsApp control open the accessible contact dialog, which states that no real WhatsApp account is connected. The Hero secondary CTA and header CTA lead to the appointment form. The service-only demo interaction displays a demonstration status; it has no personal-information fields or action endpoint and does not transmit or store data. The floating control leaves the keyboard tab order while hidden. The dialog supports close controls, Escape, backdrop click, focus placement/restoration, and temporary background scroll lock.

The Hero secondary and header actions are internal links to the appointment form, not live contact channels. Three WhatsApp buttons route to the shared contact-unavailable dialog until a verified account is configured. Every aria-controls reference must resolve to an existing ID. The single HTML form is a service-only front-end demonstration: it contains no name, phone, or free-text personal-information fields; no lead endpoint, appointment inventory, booking confirmation, data collection, or real clinic contact channel is connected. A visible notice precedes the selector and states that no data is sent or stored and no appointment is created. Do not describe the preview form as a completed booking or live conversion.

## 8. Clinical and trust-content boundaries

The copy is general educational information, not diagnosis or individualized clinical advice. It describes possible options and limitations without guaranteeing outcomes.

Before adaptation for a real clinic:
- A licensed dentist in the intended jurisdiction must review all medical claims and safety wording.
- Verify which treatments the clinic actually offers.
- Verify all professional identities, roles, qualifications, and licences before publishing them.
- Use only genuine, authorized testimonials or results if local rules permit them.
- Do not fabricate ratings, review counts, before/after photos, clinical outcomes, equipment, facilities, discounts, or prices.
- Do not ask visitors to send dental photographs or sensitive health details through an ordinary marketing chat.

Verified doctor identities and professional credentials, genuine reviews, clinic photographs, pricing, precise maps, and opening hours must be supplied before presenting them as clinic facts. The current patient-reviews panel reserves space for authentic feedback but contains no fabricated patient statements or star ratings. Reviews may be published only after verification and explicit permission.

## 9. Engineering constraints

- Standalone static HTML/CSS/JavaScript page.
- Keep GitHub Pages compatibility; do not require a server runtime or database.
- Keep all current work on the RUWA feature branch.
- Do not modify main, the legacy root index, deployment configuration, or the approved Hero asset without explicit project approval.
- Do not introduce a framework or heavy third-party script unless a measured requirement justifies it.
- Avoid analytics or advertising scripts that would transmit health-related information.
- Do not add local-business structured data until real business facts and a production domain are verified.

## 10. Quality and verification

The dedicated workflow is .github/workflows/whitening-2026-browser-qa.yml. It verifies:
- Approved Hero image Git blob SHA.
- Full-page responsive rendering and section captures.
- Hero content visibility before scrolling.
- Playwright interaction checks across mobile, tablet, laptop, and desktop widths.
- Internal navigation, mobile menu, floating header, FAQ open/close, contact actions, modal focus behavior, and no horizontal overflow.
- The public immutable preview in Chromium.

The latest successful browser QA run at this audit was [GitHub Actions run 45506899194](https://github.com/shoppingmr4-dev/elite-dental-demo/actions/runs/45506899194) on application commit `9a3b47ec9e321b8994bc5af27f07234046a38873`. All configured steps passed: the protected Hero image check, repository consistency, dependency audit, full-page visual capture at nine viewport widths, Hero fold checks, Playwright interaction checks at nine widths, and public-preview Chromium checks at 1024px, 1280px, and 1440px. The public-preview test also verified accurate educational Open Graph/Twitter metadata and confirmed that the immutable WebP social-preview image resolves successfully with HTTP 200. Evidence is preserved in [artifact 14971429866](https://github.com/shoppingmr4-dev/elite-dental-demo/actions/runs/45506899194/artifacts/14971429866). The workflow does not execute Lighthouse; no Lighthouse score or Core Web Vitals result is asserted.

## 11. Redirect and deployment behavior

- Canonical maintained page: whitening-2026.html
- Legacy alias: whitening-preview.html → whitening-2026.html
- Public path alias: preview/ruwa/index.html → ../../whitening-2026.html

GitHub Pages deploys from main only. The working branch and draft PR are not a production deployment.
