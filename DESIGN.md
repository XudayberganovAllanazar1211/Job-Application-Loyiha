---
name: FinJob
description: Jobs and services platform for Uzbekistan, set like a quiet broadsheet.
colors:
  paper: "#f5f1e8"
  paper-raised: "#fffdf8"
  ink: "#1d1c18"
  text: "#3a3830"
  muted: "#6b675c"
  faint: "#9a9486"
  hairline: "#e3dccd"
  surface-muted: "#f1ece2"
  forest-green: "#1f5c45"
  forest-green-deep: "#174634"
  forest-ink: "#173b2c"
  forest-soft: "#edf3ee"
  forest-border: "#c8dccf"
  danger: "#b42318"
  success: "#2f7d4f"
  warn: "#c27a12"
  match-gold: "#f6d77a"
  dark-paper: "#14130f"
  dark-paper-raised: "#1c1a16"
  dark-ink: "#f3eee4"
  dark-hairline: "#333028"
  dark-forest-green: "#7fb89a"
  dark-forest-green-hover: "#9fcdb4"
typography:
  display:
    fontFamily: "Fraunces, Georgia, 'Times New Roman', serif"
    fontSize: "clamp(36px, 4vw, 58px)"
    fontWeight: 500
    lineHeight: 1.07
    letterSpacing: "-0.025em"
    fontVariation: "'opsz' 96"
  headline:
    fontFamily: "Fraunces, Georgia, 'Times New Roman', serif"
    fontSize: "clamp(30px, 3.4vw, 44px)"
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: "-0.025em"
    fontVariation: "'opsz' 96"
  section:
    fontFamily: "Fraunces, Georgia, 'Times New Roman', serif"
    fontSize: "21px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Fraunces, Georgia, 'Times New Roman', serif"
    fontSize: "16.5px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  stat:
    fontFamily: "Fraunces, Georgia, 'Times New Roman', serif"
    fontSize: "34px"
    fontWeight: 500
    fontFeature: "'tnum', 'lnum'"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  small:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.06em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  pill: "999px"
spacing:
  gutter: "clamp(16px, 3vw, 32px)"
  card: "20px"
  stack: "14px"
  section: "26px"
  container: "1280px"
components:
  button-primary:
    backgroundColor: "{colors.forest-green}"
    textColor: "{colors.paper-raised}"
    rounded: "{rounded.sm}"
    padding: "11px 15px"
  button-primary-hover:
    backgroundColor: "{colors.forest-green-deep}"
  button-secondary:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "11px 15px"
  button-secondary-hover:
    backgroundColor: "{colors.paper}"
  input:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "13px 14px"
  card:
    backgroundColor: "{colors.paper-raised}"
    rounded: "{rounded.lg}"
    padding: "20px"
  chip:
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
    padding: "7px 10px"
  chip-filter-active:
    backgroundColor: "{colors.forest-green}"
    textColor: "{colors.paper-raised}"
    rounded: "{rounded.pill}"
    padding: "7px 13px"
  masthead:
    height: "64px"
    width: "{spacing.container}"
  job-card:
    backgroundColor: "{colors.paper-raised}"
    rounded: "{rounded.lg}"
---

# Design System: FinJob

## Overview

**Creative North Star: "The Quiet Broadsheet"**

FinJob reads like a well-made local newspaper: warm paper, serif headlines, ordered columns of postings, and one deep green that marks what matters. It is a marketplace where people trust each other with money and work, so the page stays calm and legible. Nothing shouts and nothing sparkles. The postings and the people behind them are the content; the chrome is the margin around them.

The structure is editorial. A thin masthead runs across the top, the work sits in a centred column up to 1280px wide, and each page opens with a large serif title over a hairline rule, like a section front. Surfaces are flat paper with hairline borders and the faintest ambient shadow. Colour is rare: Forest Green carries actions, active states and protected money; everything else is ink on paper.

This system rejects gradients and glows, cold blue fintech and SaaS looks, heavy drop shadows, dark-first neon, and emojis. Light paper is the default; dark mode is a faithful night edition of the same paper, not a different product.

**Key Characteristics:**
- Warm paper ground with raised paper cards and hairline borders
- Fraunces serif for headlines, titles and numbers; Inter for everything people read and operate
- One accent, Forest Green, used sparingly and always with meaning
- Flat, solid fills; depth from hairlines and tone, never from glow
- A masthead and a centred editorial column instead of an app sidebar
- Uzbek-first copy that must survive Russian and English lengths

## Colors

Ink on warm paper with a single forest-green accent; status colours appear only on status.

### Primary
- **Forest Green** (#1f5c45): primary buttons, active nav underline, active filter chips, links, focus rings, unread badges, the brand mark and "mine" chat bubbles. In dark mode it lightens to #7fb89a with #9fcdb4 on hover, and text on it switches to Forest Ink.
- **Forest Green Deep** (#174634): hover and pressed state of every green fill.
- **Forest Ink** (#173b2c): text on Forest Soft tints, and the solid deep-green panel behind the sign-in hero.
- **Forest Soft** (#edf3ee) with **Forest Border** (#c8dccf): tinted panels for money and identity (wallet card, admin finance, appeals hero), active nav background, my chat messages, active-filter chips.

### Neutral
- **Paper** (#f5f1e8): the page ground everywhere. Dark: #14130f.
- **Raised Paper** (#fffdf8): cards, panels, inputs, menus, sidebar. Dark: #1c1a16.
- **Ink** (#1d1c18): headings and primary text. Dark: #f3eee4.
- **Text** (#3a3830): long-form body copy such as FAQ answers.
- **Muted** (#6b675c): subtitles, meta lines, inactive nav. Dark: #a39d8e.
- **Faint** (#9a9486): placeholders and empty-state text.
- **Hairline** (#e3dccd): every border and divider. Dark: #333028.
- **Muted Surface** (#f1ece2): neutral chips and quiet fills.

### Status
- **Danger** (#b42318): destructive buttons and log-out, shown outlined in navigation so it does not outshout the menu.
- **Success** (#2f7d4f) and **Warn** (#c27a12): confirm and caution buttons only.
- **Match Gold** (#f6d77a on #3d2e05): the "matches your skills" badge and saved-star, the only warm accent besides green.
- Job status badges use pale tints: accepted #e3efe7 / #1f5c45, waiting on payment or finish #fbeed5 / #8a5a12, finished #e9e5dc / #57534a.

### Named Rules
**The One Ink Rule.** Forest Green is the only accent. If a second colour is needed, it must be a status, and it must sit on a pale tint, not a solid block.

**The Money Is Green Rule.** Surfaces that hold or show the user's money (wallet, protected payments, finance) use the Forest Soft tint, so money always reads as safe and settled.

## Typography

**Display font:** Fraunces (with Georgia, Times New Roman), set with optical size 96 and slightly tightened tracking. It gives headlines a printed, trustworthy voice.
**Body font:** Inter (with system-ui), for everything people read in detail, fill in or tap.

### Hierarchy
- **Display** (Fraunces 500, clamp(36px, 4vw, 58px), line-height about 1.07, -0.025em): landing hero and sign-in hero titles only.
- **Headline** (Fraunces 500, clamp(30px, 3.4vw, 44px), 1.05, -0.025em): the page title at the top of every app page, over a hairline rule.
- **Section** (Fraunces 600, 21px, 1.2, -0.02em): section headings inside a page, FAQ groups, card headings (card h2/h3 run 18px).
- **Title** (Fraunces 600, 16.5px, 1.3): job card titles, clamped to two lines.
- **Stat** (Fraunces 500, 34px, tabular lining numerals): figures in the summary strip and anywhere numbers are compared.
- **Body** (Inter 400, 15px, line-height 1.6 to 1.8, max about 68ch): subtitles, hero text, long answers.
- **Small** (Inter 400 to 600, 12 to 13px): meta lines, chips, footers, card descriptions.
- **Label** (Inter 600, 11px, uppercase, 0.06em tracking): labels that name a figure, such as a stat or a reference id. Never a decorative eyebrow above a heading.

### Named Rules
**The Serif Speaks, The Sans Works Rule.** Fraunces is for names, titles and numbers people glance at. Inter is for anything people read closely, type into or press. Buttons, inputs, chips and nav are always Inter.

**The Three Languages Rule.** Every heading must survive the longest of its Uzbek, Russian and English strings: no fixed widths on text, titles clamp rather than overflow, and nav labels may collapse to icons.

## Layout

- **Container:** 1280px max, centred, with a fluid gutter of clamp(16px, 3vw, 32px).
- **Masthead:** sticky, 64px tall (58px under 900px), translucent paper with a 12px blur and a hairline bottom border. Under 900px the nav and the post-a-job button move into the mobile menu.
- **Page header:** 34px top padding, 22px bottom, hairline rule, then 26px to the content (22 / 16 / 18px on narrow screens).
- **Dashboard workspace:** two columns, minmax(0, 1.55fr) and minmax(320px, 1fr), 20px gap; the side column is sticky 84px from the top. Single column under 900px.
- **Job grid:** auto-fit columns of at least 265px with a 14px gap, or the list layout with a 180px thumbnail.
- **Messenger:** conversation list of 280 to 340px beside the thread, filling the viewport under the masthead.
- **Rhythm:** 14px between form fields and grid items, 20px card padding (16px under 460px), 48px before the footer.
- **Breakpoints in use:** 1100px (tighter masthead), 900px (single column, mobile menu), 700px (stacked stat strip, full-width menus, horizontally scrolling filter chips), 460px (smallest cards).

## Elevation & Depth

Depth comes from tone and hairlines. Cards are Raised Paper on Paper, edged with a 1px hairline, and carry only a whisper of shadow. Elevation rises only for things that float over content.

**Shadow Vocabulary:**
- `0 1px 2px rgba(45,38,24,.05), 0 4px 14px rgba(45,38,24,.04)` (soft): every card, panel, stat strip and messenger frame. Dark: `0 1px 2px rgba(0,0,0,.25)`.
- `0 6px 20px rgba(45,38,24,.08)` with a 1px lift: job card hover.
- `0 1px 2px rgba(45,38,24,.05), 0 18px 40px rgba(45,38,24,.07)`: the sign-in card.
- `0 1px 2px rgba(45,38,24,.06), 0 18px 44px rgba(45,38,24,.14)`: menus and popovers that float over the page. Dark: `0 18px 44px rgba(0,0,0,.45)`.
- `0 0 0 3px rgba(31,92,69,.12)`: input focus halo.

### Named Rules
**The Paper Stack Rule.** If removing the shadow makes the element disappear, the element needs a hairline, not a bigger shadow. Strong shadows are reserved for things that float: menus, popovers, the sign-in card.

## Shapes

Gently rounded, never bubbly. Three radii carry the whole system: 8px for controls (buttons, inputs, nav links, notices), 12px for compact containers (stat cards, leaderboard rows, menus, empty states), and 16px for cards, panels, the messenger and job cards. Pills (999px) are for chips, badges, filters and counters; circles are for avatars and icon buttons. Chat bubbles use 14px. Every container edge is a 1px hairline. Active states in navigation use a 3px inset Forest Green bar or a 2px underline rather than a filled block.

## Components

### Buttons
Solid and quiet. 8px radius, Inter 600, padding 11px 15px, no gradient, no lift on hover.
- **Primary:** Forest Green fill, white text; hover Forest Green Deep. In dark mode the fill is #7fb89a with Forest Ink text.
- **Secondary:** Raised Paper with a hairline border and Ink text; hover drops to Paper with a darker border (#d3cbb9).
- **Danger / Success / Warn:** solid #b42318, #2f7d4f, #c27a12, used only for those actions. In navigation, danger is outlined (transparent, #e8c4bf border, hover #fbeeec).
- **Focus:** 2px Forest Green outline, 2px offset. **Disabled:** 55% opacity, not-allowed cursor.

### Inputs
Raised Paper, hairline border, 8px radius, 13px 14px padding, placeholder in Faint. Focus turns the border Forest Green with a 3px green halo at 12%. Disabled inputs sit on Paper with Muted text. Dark inputs use #181612.

### Chips and badges
- **Neutral chip:** transparent with a hairline border, pill, Inter 500 at 12px.
- **Filter chip:** Raised Paper pill; hover outlines and colours it Forest Green; active is a solid Forest Green pill with white text.
- **Active-filter chip:** Forest Soft pill with a removable cross.
- **Status badge:** pale status tint with dark status text and a 6px dot.
- **Counter badge:** 18px Forest Green pill with white 10px bold numerals.

### Cards
Raised Paper, 1px hairline, 16px radius, 20px padding, soft shadow. Tinted variants (Forest Soft) mark money and identity panels.

### Navigation
- **Masthead links:** Muted Inter 14px, Ink on hover; the active link turns Ink 600 with a 2px Forest Green underline sitting on the masthead's bottom rule.
- **Account menu:** 270px Raised Paper popover, 12px radius, floating shadow; a header with avatar and name, grouped items with Muted stroke icons, legal links, and an outlined danger log-out.
- **Footer:** hairline-topped strip with the serif wordmark and Muted legal links.

### Icons
A small hand-drawn stroke set in `src/components/Icon.jsx`: 24px viewBox, 2px round strokes, drawn in currentColor so they follow text, hover and dark mode. Shown at 18px by default.

### Job card (signature)
The posting as a classified ad. Raised Paper, 16px radius, hairline. A 16:10 photo (or a pale green placeholder holding the first letter in a large Fraunces initial) carries pill badges top-left and a round save button top-right. Below: green tag pills, a two-line Fraunces title, a two-line Muted description, a meta line, then a footer with the price in bold Ink and a compact primary button. Hover lifts 1px and tints the border toward green; selected gets a solid Forest Green border with a soft green ring. In the list layout the photo becomes a 180px thumbnail and the price column sits right behind a hairline.

### Messenger
A single framed panel: conversation list beside a thread on a slightly darker paper (#f1ece1). My messages are Forest Soft with Forest Ink text; theirs are Raised Paper.

## Do's and Don'ts

### Do:
- **Do** set every page on Paper (#f5f1e8) and every card on Raised Paper (#fffdf8) with a 1px Hairline (#e3dccd) border.
- **Do** use Forest Green (#1f5c45) for the single most important action in a view, and for active, focus and link states.
- **Do** open app pages with a Fraunces headline over a hairline rule, and keep body copy in Inter at 15px within about 68ch.
- **Do** use the three radii (8, 12, 16px) and pills only for chips and badges.
- **Do** use the stroke icons from `Icon.jsx` in currentColor for every symbol.
- **Do** keep dark mode the same paper-and-green system through the CSS variables (`--paper`, `--paper-raised`, `--ink`, `--accent`, `--hairline`).
- **Do** show money on Forest Soft panels with tabular numerals.
- **Do** honour `prefers-reduced-motion` and keep motion to quick colour, border and 1px lift transitions (about 0.15s).

### Don't:
- **Don't** use emojis anywhere in the interface, in copy or as icons; use the stroke icon set or plain words.
- **Don't** use gradients or glows on buttons, brand marks, avatars or panels; fills are solid.
- **Don't** introduce cold fintech blue or a blue-and-white banking or SaaS look.
- **Don't** use heavy drop shadows; cards keep the soft shadow and only floating menus get more.
- **Don't** design dark-first or add neon accents; light paper is the default edition.
- **Don't** add a second accent colour for decoration; extra colours are for status only, on pale tints.
- **Don't** set buttons, inputs, chips or navigation in Fraunces.
- **Don't** put eyebrow or kicker labels above headings, or number cards (01, 02) unless the order is a real sequence of steps.
