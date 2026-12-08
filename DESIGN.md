---
name: StakeForge
description: Local sports-betting bankroll manager; the category-standard navy dashboard, finished to the Bet-Analytix bar.
colors:
  navy-ground: "#0b1020"
  navy-rail: "#0f1629"
  navy-panel: "#151c30"
  navy-raised: "#1d263f"
  navy-line: "#26304c"
  ink-light: "#e5e9f2"
  slate-mute: "#909ab2"
  action-blue: "#2563eb"
  action-blue-deep: "#1d4ed8"
  action-fg: "#ffffff"
  link-blue: "#7db0ff"
  profit-green: "#34d371"
  loss-red: "#f87171"
  cashout-amber: "#f5be50"
  paper-ground: "#f4f6fa"
  paper-panel: "#ffffff"
  paper-raised: "#ecf0f7"
  paper-line: "#d9dfea"
  ink-dark: "#111827"
  slate-mute-light: "#545f76"
  link-blue-light: "#1d4ed8"
  profit-green-light: "#166534"
  loss-red-light: "#be1e1e"
  cashout-amber-light: "#854d0e"
typography:
  headline:
    fontFamily: "Poppins, system-ui, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.25
  kpi:
    fontFamily: "Poppins, system-ui, Segoe UI, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    fontFeature: "'tnum'"
  title:
    fontFamily: "Poppins, system-ui, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  title-sm:
    fontFamily: "Poppins, system-ui, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.43
  body:
    fontFamily: "Poppins, system-ui, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    fontFeature: "'tnum'"
  caption:
    fontFamily: "Poppins, system-ui, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
  label:
    fontFamily: "Poppins, system-ui, Segoe UI, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    letterSpacing: "0.05em"
rounded:
  md: "6px"
  lg: "8px"
  card: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.action-blue}"
    textColor: "{colors.action-fg}"
    rounded: "{rounded.lg}"
    padding: "0 14px"
    height: "36px"
    typography: "{typography.body}"
  button-primary-hover:
    backgroundColor: "{colors.action-blue-deep}"
  button-secondary:
    backgroundColor: "{colors.navy-panel}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.lg}"
    padding: "0 14px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.navy-raised}"
  button-ghost-hover:
    backgroundColor: "{colors.navy-raised}"
    textColor: "{colors.ink-light}"
  button-danger:
    textColor: "{colors.loss-red}"
    rounded: "{rounded.lg}"
    padding: "0 14px"
    height: "36px"
  button-sm:
    padding: "0 10px"
    height: "32px"
  button-icon:
    size: "32px"
    rounded: "{rounded.lg}"
  input:
    backgroundColor: "{colors.navy-ground}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
  card:
    backgroundColor: "{colors.navy-panel}"
    rounded: "{rounded.card}"
  kpi-card:
    backgroundColor: "{colors.navy-panel}"
    rounded: "{rounded.card}"
    padding: "14px 16px"
  status-badge:
    rounded: "{rounded.full}"
    padding: "2px 10px"
    typography: "{typography.caption}"
  pill:
    backgroundColor: "{colors.navy-raised}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  nav-item:
    textColor: "{colors.ink-light}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "36px"
  nav-item-active:
    textColor: "{colors.link-blue}"
  segmented-option-active:
    backgroundColor: "{colors.action-blue}"
    textColor: "{colors.action-fg}"
    rounded: "{rounded.md}"
    height: "32px"
---

# Design System: StakeForge

## Overview

**Creative North Star: "The Night Ledger"**

StakeForge is the category-standard bankroll dashboard, chosen on purpose and executed seriously: a near-black navy workspace, a fixed left rail, rounded bordered panels, green for profit, red for loss, one blue for actions. The system adds no house quirk. Its distinction is correctness, completeness of states, and speed: every number is tabular, right-aligned, and identical across screens.

Density is high and desktop-first. A bettor enters and settles bets in batches, so rows are compact (bet rows at 10px vertical padding), controls are 32 to 36px tall, and the body size is 14px. Depth comes from tonal layering of four navy steps plus a hairline border, never from shadow at rest. Shadow appears only on things that float above the page: modals, drawers, menus, toasts, and chart tooltips.

Dark is the default theme. Light is a full peer built from the same token names, with semantic hues darkened so status text holds 4.5:1 on its own tinted badge fill.

**Key Characteristics:**
- Four-step navy tonal ladder (ground, rail, panel, raised) separated by one hairline line color.
- One action blue; profit and loss are the only other loud colors.
- Poppins at three weights (400, 500, 600), tabular numerals everywhere.
- 12px radius on surfaces, 8px on controls, full round on status pills.
- Right drawers for secondary tools, centered modals for entry and confirmation.
- Short motion (150 to 200ms) on overlays only; numbers and charts never animate.

## Colors

A restrained navy neutral ladder carrying three semantic hues and one action blue; color means money state or interactivity, never decoration.

### Primary
- **Action Blue** (`action-blue`): the primary button ("Adicionar aposta"), the active segment of a Segmented control, the logo tile, checkbox accent, text selection (at 40%), and the selected-row tint (at 10%). Identical in both themes.
- **Action Blue Deep** (`action-blue-deep`): primary button hover only.
- **Link Blue** (`link-blue` / `link-blue-light`): active nav item text (on an action-blue 15% tint), focus ring, caret, Pending status badge, and informational chart series. It is the readable blue for text on navy, where Action Blue would be too dark.

### Semantic
- **Profit Green** (`profit-green` / `profit-green-light`): positive profit values, Won and Half-won badges, success toast border, and the equity area chart when cumulative profit is at or above zero.
- **Loss Red** (`loss-red` / `loss-red-light`): negative values, Lost and Half-lost badges, error text, invalid field border, danger buttons and menu items, required-field asterisk. The equity chart switches to red when cumulative profit is negative.
- **Cashout Amber** (`cashout-amber` / `cashout-amber-light`): Cashout status and break-even cashout series only.

### Neutral
- **Navy Ground** (`navy-ground` / `paper-ground`): page background and the inset fill of inputs and Segmented tracks.
- **Navy Rail** (`navy-rail`, light uses `paper-panel`): sidebar and mobile top bar.
- **Navy Panel** (`navy-panel` / `paper-panel`): cards, KPI tiles, tables, modals, drawers, menus, toasts.
- **Navy Raised** (`navy-raised` / `paper-raised`): hover fill, pills, Void badge, month group headers, skeleton base, disabled field fill.
- **Navy Line** (`navy-line` / `paper-line`): every border and divider; table and list rows use it at 60%.
- **Ink** (`ink-light` / `ink-dark`): primary text. Inactive nav items use it at 85%.
- **Slate Mute** (`slate-mute` / `slate-mute-light`): secondary text, field labels, uppercase data labels, axis ticks, value captions under numbers.

Entity colors (bookmakers, categories) are user data chosen from an eight-swatch preset list in Configuration; they appear only as the 8px dot inside a Pill and are not system tokens.

### Named Rules
**The Money-Only Hue Rule.** Green and red mean profit and loss, nothing else. Never use them for decoration, branding, or generic success of a UI action other than the toast border.

**The Sign-and-Word Rule.** Color never carries money state alone: profit carries a `+` or `−` sign, status carries its word in the badge.

**The Tinted-Badge Contrast Rule.** Semantic text must hold 4.5:1 on its own 10% tint. That is why light-theme semantics are deep (`profit-green-light`, `cashout-amber-light`) rather than the dark-theme values.

## Typography

**Display Font:** none; the system has no display tier.
**Body Font:** Poppins (with system-ui, Segoe UI, sans-serif), bundled locally via @fontsource at 400, 500, 600.

**Character:** a single geometric sans at three weights. Hierarchy comes from size steps and weight, not from a second family. Body and all numbers run with tabular figures (`tnum`) so columns align.

### Hierarchy
- **Headline** (600, 20px, 1.25): page title in PageHeader, one per screen.
- **KPI** (600, 18px mobile, 20px sm, 24px xl, 1.25, tabular): the value in a KPI tile, tinted by sign.
- **Title** (600, 16px): modal and drawer titles, empty-state titles.
- **Title Small** (600, 14px): card and table captions ("Lucro acumulado", month group names).
- **Body** (400 or 500, 14px, 20px line): everything else, including row values. Row titles use 500.
- **Caption** (400, 12px): timestamps, hints, field labels (500), badge text (500), descriptions.
- **Label** (500, 11px, 0.05em tracking, uppercase): KPI tile labels, sidebar section headers, menu group labels, calendar weekday heads. Data labels only.

### Named Rules
**The Tabular Rule.** Every figure is tabular and right-aligned in its column, with `whitespace: nowrap`. Money, odds, counts, and percentages never use proportional digits.

**The Three Weights Rule.** Only 400, 500, and 600 ship. Do not request 300 or 700; they are not bundled and would fall back.

## Layout

App shell: a sticky full-height left rail at 232px (collapsible to 64px icons-only, state stored locally) from the `lg` breakpoint (1024px). Below `lg` the rail becomes a 56px sticky top bar with a menu button opening a 260px slide-over (max 85vw). The rail groups navigation under "Gestão" and "Ferramentas" with Settings pinned to the bottom.

Content sits in `main` with 16px side padding on mobile, 24px at `sm`, 28px at `lg`, and 20 to 24px top padding, centered at a 1500px maximum width.

Screen rhythm, as built on the bankroll screen: PageHeader (title + subtitle left, wrapped action buttons right, 20px below), a toolbar row of secondary buttons, a row of four KPI tiles, a full-width chart card (240px plot), then the bet list grouped by month with the month total right-aligned in the group header. Gaps between blocks are 12 to 16px; inline control gaps are 8px.

Responsive: KPI tiles go from four across to two at 390px; bet rows wrap metadata above and number columns below; tables scroll horizontally inside their card rather than collapsing. Overlays are inset 12px from the viewport on mobile.

**The Rail-and-Panel Rule.** Navigation lives only in the left rail. Page-level actions live in the PageHeader's right cluster, with exactly one primary blue button per screen at its far right.

## Elevation & Depth

Flat at rest. Depth is tonal: ground, then rail, then panel, then raised, each separated by a 1px line border. Cards never carry a shadow. One shadow token exists for floating layers, and overlays dim the page with black at 50% (drawers) or 60% (modals and mobile nav).

### Shadow Vocabulary
- **Pop** (`box-shadow: 0 12px 32px -8px rgb(0 0 0 / 0.45), 0 2px 6px rgb(0 0 0 / 0.25)`): modals, drawers, dropdown menus, toasts, chart tooltips, mobile nav panel.

### Named Rules
**The Float-Only Shadow Rule.** A shadow means "this is above the page and will go away." Anything in the document flow is flat with a border.

## Shapes

Soft, consistent rounding by role. Surfaces (cards, KPI tiles, tables, modals, empty and error states) use the 12px card radius. Controls (buttons, inputs, selects, menus, toasts, nav items, Segmented track) use 8px. Inner pieces (menu items, Segmented options, skeleton blocks, focus outline) use 6px. Status badges, pills, and entity dots are fully round. Borders are always 1px; the only dashed border is the empty-state frame. Drawers are full-height with a left border and no radius.

## Components

### Buttons
Compact and quiet; only one is loud.
- **Shape:** gently rounded (8px), height 36px (`md`), 32px (`sm`, 12px text), or 32px square (`icon`). Weight 500, 8px icon gap.
- **Primary:** Action Blue fill with white text; hover deepens to Action Blue Deep. One per screen region.
- **Secondary (default):** panel fill, line border, ink text; hover to raised fill. Used for toolbars (Estatísticas, Filtros, Calendário, Bankroll, Ferramentas).
- **Ghost:** transparent with transparent border; hover to raised. Used for icon buttons, close buttons, CSV export.
- **Danger:** loss-red text with a loss-red border at 50%; hover adds a 10% red tint. Used in Confirm dialogs.
- **States:** color transitions at 150ms; disabled and loading at 50% opacity with not-allowed cursor; loading sets `aria-busy`.

### Status Badges and Pills
- **Status badge:** full round, 1px border at 40% of the hue, 10% hue fill (5% for half outcomes), 12px medium text. Pending is link blue, Won and Half-won green, Lost and Half-lost red, Cashout amber, Void neutral (raised fill, line border, mute text).
- **Pill:** full round, raised fill, line border, 12px ink text, optional 8px entity color dot. Carries bookmaker, category, tipster, bet type, "Ao vivo", "Grátis".

### Cards / Containers
- **Corner Style:** 12px.
- **Background:** panel, with a 1px line border.
- **Shadow Strategy:** none (see Elevation).
- **Internal Padding:** 16px for chart and content cards; KPI tiles 16px by 14px; table header rows 16px by 10px; cells 16px by 8px.
- **KPI tile:** uppercase 11px mute label, then the value at the KPI size, tinted green or red by sign when it is a money result, then a 12px mute sub-line (for example "3 pendentes", "Apostado: …").

### Inputs / Fields
- **Style:** 36px tall, 8px radius, line border, ground fill (inset against the panel), 14px text, placeholder in mute at 80%. Select reserves 32px on the right; textarea is at least 72px.
- **Hover:** border shifts to mute at 60%.
- **Focus:** the global ring, a 2px link-blue outline offset 2px with 6px radius.
- **Error:** border turns loss red; a 12px red message with an alert icon replaces the hint and is announced (`role="alert"`). Labels are 12px medium mute above the control, 6px gap, red asterisk when required.
- **Disabled:** 60% opacity, raised fill.

### Navigation
- **Rail item:** 36px tall, 8px radius, 17px icon, 14px text at 85% ink. Hover fills raised and goes full ink. Active is an action-blue 15% tint with link-blue medium text.
- **Section header:** 11px uppercase mute label with 16px top space; collapsed rail replaces it with a 1px divider.
- **Configuration group:** a disclosure row with a rotating chevron; children indent to 36px.
- **Mobile:** top bar with menu button and logo; slide-over panel with the same nav, dimmed backdrop.

### Overlays
- **Modal:** centered by auto margins (not translate), max 512px (768px wide variant), 12px radius, panel fill, Pop shadow, pop-in 180ms. Header 20px side padding with title, optional 12px description, and a ghost close button; body scrolls; footer right-aligns buttons over a top border.
- **Drawer:** right edge, full height, max 448px by default, left border, Pop shadow, slide-in 200ms. Same header, body, and footer anatomy as the modal. Used for Statistics, Filters, Calendar, calculators, and examples.
- **Menu:** min 200px, 8px radius, 4px inner padding, Pop shadow; items 6px radius with raised highlight; danger items in loss red; 11px uppercase group labels; 1px line separators.
- **Toast:** bottom-right stack (max 4), 380px max, panel fill, 8px radius, border in green at 50% (success) or red at 60% (error) with matching icon. Success clears at 3.5s, error at 6s.
- **Confirm:** a modal with Cancel plus a danger action; destructive bulk actions may require typing a word to unlock.

### Data Display
- **Bet row:** a list row, not a table: meta line (timestamp plus pills), 500-weight event title, sport and competition caption, then right-aligned number cells (odds, stake, return, profit), each value over an 11px mute caption, then the status badge and a kebab menu. Rows divide with line at 60%; selected rows tint action blue at 10%.
- **DataTable:** inside a card; 12px mute sortable headers with an arrow glyph (faint when inactive); numeric columns right-aligned; row hover raised at 50%; optional CSV export ghost button in the caption bar.
- **Segmented control:** ground track with line border and 2px inset; options 32px tall, 6px radius; active option is Action Blue with white text, others mute until hover.
- **Charts (Recharts):** horizontal grid lines only, line color at 70%; 11px mute ticks; no tick marks. Equity area: 2px stroke in profit or loss color, vertical gradient fill from 32% to 2% opacity, a muted zero reference line in profit mode, dashed mute cursor, tooltip in a panel card with Pop shadow. Animation is off.
- **Skeleton:** 6px radius, raised-to-line shimmer at 1.6s linear; shown in place of every loading block.
- **Empty state:** dashed line border, 12px radius, centered icon, 16px semibold title, 14px mute text capped at 52ch, optional action. Error state matches with a red 40% border, 5% red fill, and a retry button.

## Do's and Don'ts

### Do:
- **Do** build every surface from the four navy steps and the line color; read token names (`bg`, `rail`, `panel`, `raised`, `line`) so light theme follows for free.
- **Do** keep exactly one primary blue button per screen, at the right of the PageHeader.
- **Do** render every figure tabular, right-aligned, and signed when it is a result (`+R$ 25,00`, `−R$ 100,00`).
- **Do** pair every green or red value with a sign or a status word.
- **Do** put secondary tools in a right drawer and entry or confirmation in a centered modal.
- **Do** give every data block a skeleton, an empty state, and an error state with retry.
- **Do** keep overlay motion at 150 to 200ms with the cubic-bezier(0.16, 1, 0.3, 1) ease, and honor reduced motion.

### Don't:
- **Don't** put a shadow on a card, tile, or anything in document flow; Pop is for floating layers only.
- **Don't** use green or red for anything other than money state and its statuses.
- **Don't** animate numbers or chart series; values change in place.
- **Don't** introduce a second font family or weights outside 400, 500, 600.
- **Don't** use the uppercase 11px label as an eyebrow above a heading; it labels data (KPI names, nav groups, menu groups, weekday heads) and nothing else.
- **Don't** use Action Blue for text on navy; use Link Blue, which is the legible blue for text and focus.
