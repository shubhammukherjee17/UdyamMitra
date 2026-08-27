# UdyamMitra — Design System
### Material 3 Expressive · FinTech SaaS for MSMEs

---

## 1. Overview

**Product:** UdyamMitra — a fintech SaaS platform helping India's MSMEs (Micro, Small & Medium Enterprises) access credit, manage compliance, and get financial visibility (Udyam registration, GST/financial data, lending marketplace–style experience).

**Design language:** [Material Design 3 Expressive](https://m3.material.io/blog/building-with-m3-expressive) — the 2024/2025 evolution of M3 that layers bolder shape, richer motion, and more expressive color/typography on top of M3's systematic foundations (dynamic color, tonal elevation, accessibility-first contrast).

**Design principles for UdyamMitra:**
1. **Trust through clarity** — money and compliance data must never feel ambiguous. High-contrast text, unambiguous status colors, generous whitespace.
2. **Expressive, not decorative** — bold shape and motion are used functionally (to guide attention to balances, deadlines, approvals) not just for flair.
3. **Accessible by default** — WCAG 2.1 AA minimum everywhere; this is non-negotiable for a financial product serving semi-urban and rural MSME owners on varied devices.
4. **Regional readability** — type scale and line-height must hold up for Latin + Devanagari/Indic script pairing (Noto Sans fallback stack).

---

## 2. Color System

M3 Expressive still runs on the **HCT (Hue, Chroma, Tone) color system** with dynamic tonal palettes generated from a seed color, but Expressive pushes chroma higher for key accents to feel more vivid and alive — a deliberate choice here to make UdyamMitra feel modern and energetic rather than like a legacy government/banking portal.

### 2.1 Seed color

> **Revision note:** the live product already uses a bright green as its brand accent (dark surfaces + green active states, per the current nav drawer). Rather than replace that recognition, this system promotes it to the **primary seed** and re-tunes it to an accessible, higher-fidelity M3 tone — the rest of the palette is built around it.

| Role | Hex | HCT (approx) | Rationale |
|---|---|---|---|
| **Primary seed** | `#33D17A` (Udyam Green) | H 152° / C 65 / T 68 | Existing brand color, retuned for AA contrast on both dark and light surfaces. Reads as "growth / cash-in / go" — apt for an MSME finance & billing tool. Used at higher chroma per Expressive guidance. |
| **Secondary seed** | `#0B5FFF` (Udyam Blue) | H 258° / C 60 / T 50 | Demoted to secondary: trust/stability accent for informational states, links, and secondary CTAs — still core to the fintech feel, now supporting rather than competing with the brand green. |
| **Tertiary seed** | `#FF8A34` (Udyam Saffron) | H 55° / C 75 / T 65 | A warm accent nodding to the Indian MSME/entrepreneurial identity; used sparingly for highlights, badges, celebratory moments (loan approved, milestone reached). |
| **Neutral seed** | `#33D17A` at low chroma | — | Derived neutral & neutral-variant palettes for surfaces, per M3 dynamic color generation. Because the product is dark-first, tune neutrals so `surface` sits near `#111310` in dark rather than pure black — matches current product and keeps tonal elevation visible. |

> Generate full tonal palettes (0–100 in steps of 5–10) for each seed using the M3 HCT algorithm (or the Material Theme Builder). Below are the fixed light/dark role mappings.

### 2.2 Light scheme (role tokens)

| Token | Hex | Usage |
|---|---|---|
| `primary` | `#146C43` | Primary buttons, active nav, key actions (New Transaction, Submit) — darkened from the raw brand green for AA contrast on light surfaces |
| `on-primary` | `#FFFFFF` | Text/icons on primary |
| `primary-container` | `#B7F3CC` | Filled cards for primary emphasis (e.g., "Eligible credit limit," active nav pill) |
| `on-primary-container` | `#00210E` | Text on primary-container |
| `secondary` | `#0B5FFF` | Informational actions, links, secondary CTAs |
| `on-secondary` | `#FFFFFF` | |
| `secondary-container` | `#D9E5FF` | Info/insight cards |
| `on-secondary-container` | `#001A43` | |
| `tertiary` | `#FF8A34` | Highlights, celebratory states, promo banners |
| `on-tertiary` | `#3A1E00` | |
| `tertiary-container` | `#FFDCB8` | Badge backgrounds, tips/nudges |
| `on-tertiary-container` | `#301700` | |
| `error` | `#BA1A1A` | Overdue payments, rejected KYC, validation errors |
| `on-error` | `#FFFFFF` | |
| `error-container` | `#FFDAD6` | Error banners/cards |
| `on-error-container` | `#410002` | |
| `surface` | `#FBFAFF` | App background |
| `on-surface` | `#1A1B21` | Primary text |
| `surface-variant` | `#E1E2EC` | Input fields, dividunderstated surfaces |
| `on-surface-variant` | `#44464F` | Secondary text, labels |
| `outline` | `#75777F` | Borders, dividers |
| `outline-variant` | `#C5C6D0` | Subtle dividers |
| `inverse-surface` | `#2F3036` | Snackbars, tooltips |
| `inverse-on-surface` | `#F1F0F7` | |
| `scrim/shadow` | `#000000` | Overlays |

### 2.3 Dark scheme (role tokens)

| Token | Hex | Usage |
|---|---|---|
| `primary` | `#54D68C` | Active nav icon/label, key CTA fills — this is the current brand green, retuned for AA on dark surface |
| `on-primary` | `#062E1B` | Text on filled primary buttons (e.g., "New Transaction") |
| `primary-container` | `rgba(84,214,140,0.16)` tonal wash over `surface` | Active nav-item pill background — replaces the old flat left-border indicator |
| `on-primary-container` | `#EAF6EF` | Text/icon on the active nav pill |
| `secondary` | `#AEC6FF` | Informational accents, links |
| `on-secondary` | `#00306E` | |
| `secondary-container` | `#00468D` | Info/insight cards |
| `on-secondary-container` | `#D9E5FF` | |
| `tertiary` | `#FFB871` | |
| `on-tertiary` | `#502400` | |
| `tertiary-container` | `#723600` | |
| `on-tertiary-container` | `#FFDCB8` | |
| `error` | `#FFB4AB` | |
| `error-container` | `#93000A` | |
| `surface` | `#111310` | Matches the product's existing near-black brand surface rather than pure M3 default |
| `on-surface` | `#EAEAE6` | Primary text/icons |
| `surface-variant` | `#2A2D28` | Nav rail/drawer container, input fields |
| `on-surface-variant` | `#9A9C97` | Inactive nav icons/labels, secondary text |
| `outline` | `rgba(255,255,255,0.08)` | Dividers (e.g., above Settings/Support/Logout group) |

### 2.4 Semantic finance tokens (custom, extends M3)

Fintech products need dedicated semantic colors beyond the base M3 roles — declare these as custom design tokens layered on the M3 scheme, still tonally-derived so they hold contrast in both themes:

| Token | Light | Dark | Usage |
|---|---|---|---|
| `finance-positive` | `#00A389` (= secondary) | `#5FDBBF` | Credit, inflow, positive delta |
| `finance-negative` | `#BA1A1A` (= error) | `#FFB4AB` | Debit, outflow, negative delta |
| `finance-pending` | `#8F5F00` on `#FFE29A` | `#FFDF8F` on `#5C4200` | Under-review, pending KYC/loan status |
| `finance-neutral-data` | `on-surface-variant` | `on-surface-variant` | Neutral numeric data, timestamps |

### 2.5 Color usage rules

- Never use `error` for anything other than destructive/failure states — reserve visual alarm for genuine problems (compliance/financial products lose trust fast if over-alerted).
- Tonal containers (e.g. `primary-container`) are the default for cards/surfaces carrying emphasis — avoid flat saturated primary as a large background; reserve full-saturation `primary` for small, actionable elements (buttons, FAB, active states).
- Support **dynamic color** (Android 12+ Material You) where the platform allows it, falling back to the fixed brand palette above on web/iOS.

---

## 3. Typography

M3 Expressive introduces more dramatic scale contrast and new emphasized styles. Use a **variable font** for fluid weight/optical-size transitions.

### 3.1 Type family

- **Primary:** `Google Sans Flex` (or `Google Sans Text` if Flex unavailable) — matches native M3 Expressive apps.
- **Fallback / Indic support:** `Noto Sans`, `Noto Sans Devanagari` — ensures Hindi/regional-language labels render consistently for MSME users.
- **Numeric/tabular data (balances, IDs, GSTIN):** Use `tabular-nums` feature on all financial figures so digits align in tables/statements.

### 3.2 Type scale (M3 Expressive roles)

| Role | Size / Line-height | Weight | Usage |
|---|---|---|---|
| Display Large | 57 / 64 | 400 (Regular), variable up to 500 | Hero/marketing headlines only |
| Display Medium | 45 / 52 | 400–500 | Dashboard hero numbers (e.g., "₹5,00,000 Eligible") |
| Display Small | 36 / 44 | 400–500 | Section splash headers |
| Headline Large | 32 / 40 | 400 | Page titles |
| Headline Medium | 28 / 36 | 400 | Modal/section titles |
| Headline Small | 24 / 32 | 400 | Card group titles |
| Title Large | 22 / 28 | 500 (Medium) | Card titles, list section headers |
| Title Medium | 16 / 24 | 500 | Emphasized in-content headers |
| Title Small | 14 / 20 | 500 | Dense list titles |
| **Label Large (Emphasized)** | 14 / 20 | 700 (Bold) — *Expressive addition* | Button labels, key CTAs |
| Body Large | 16 / 24 | 400 | Primary reading text |
| Body Medium | 14 / 20 | 400 | Secondary text, helper copy |
| Body Small | 12 / 16 | 400 | Fine print, T&Cs |
| Label Medium | 12 / 16 | 500 | Form field labels, chip text |
| Label Small | 11 / 16 | 500 | Overline/meta text |

> M3 Expressive's key typography shift: an **"Emphasized" weight axis** on Label/Title roles used for primary CTAs and key numbers — apply Bold (700) to Label Large specifically for button text and critical financial figures to create stronger visual hierarchy without introducing new sizes.

---

## 4. Shape System

M3 Expressive expands the shape scale with **more rounded, larger-radius default shapes** and introduces **morphing shapes** for interactive states.

| Token | Radius | Usage |
|---|---|---|
| `shape.none` | 0 | Full-bleed images, edge-to-edge tables |
| `shape.extra-small` | 4dp | Chips (dense), tooltips |
| `shape.small` | 8dp | Input fields, small cards |
| `shape.medium` | 16dp | Standard cards (loan cards, transaction cards) |
| `shape.large` | 24dp | Prominent cards, bottom sheets |
| `shape.extra-large` | 28–32dp | Hero cards, dialogs |
| `shape.full` | 999dp (pill) | Buttons, FAB, badges, avatars |

**Expressive shape behavior:**
- Buttons and FABs use **shape-morphing on press** — e.g., a squircle button subtly tightens its corner radius on press/release (per M3 Expressive's "shape as motion" pattern) to give tactile feedback.
- Key dashboard cards (credit limit, loan status) use **large asymmetric radius** (e.g., 28dp top-left/bottom-right, 12dp on the other two corners) as a signature expressive touch — reserve this for 1–2 hero surfaces per screen, not universally, to keep the dense financial UI legible.

---

## 5. Elevation & Surfaces

Use M3's **tonal elevation** (surface tint overlays) rather than heavy drop shadows — critical for a data-dense fintech UI where shadow noise reduces scanability.

| Level | Elevation | Usage |
|---|---|---|
| 0 | Surface | Base background |
| 1 | +2dp tonal tint | Resting cards (transaction list items) |
| 2 | +4dp tonal tint | Raised cards (loan offer cards) |
| 3 | +8dp tonal tint | Nav rail, app bar on scroll |
| 4 | +12dp tonal tint | Dialogs, bottom sheets |
| 5 | +16dp tonal tint | Modal/FAB menu, highest z-index overlays |

---

## 6. Motion

M3 Expressive's defining shift is **springy, physical motion** replacing purely duration/easing-curve based motion.

### 6.1 Motion physics tokens

| Token | Spring spec (stiffness / damping) | Usage |
|---|---|---|
| `motion.spatial.fast` | High stiffness, medium damping (~snappy, ~200ms feel) | Icon toggles, chip selection |
| `motion.spatial.default` | Medium stiffness (~300–350ms feel) | Card expand/collapse, navigation transitions |
| `motion.spatial.slow` | Lower stiffness (~450–500ms feel) | Full-screen transitions, onboarding |
| `motion.effects.fast` | Standard decelerate, ~150ms | Opacity/color fades, ripple |
| `motion.effects.default` | Standard, ~200–250ms | Snackbar in/out, tooltip |

### 6.2 Where to apply expressive motion in UdyamMitra

- **Credit-limit reveal:** number counts up with a spring-eased "pop" when the dashboard loads (financial delight without gimmick).
- **Loan status stepper:** step transitions morph shape + tonal color together (pending → tonal amber, approved → tonal green) with a spatial spring, not a hard cut.
- **FAB → sheet transition** for "Apply Now" / "Upload Document": FAB expands into a bottom sheet via container-transform, per M3 Expressive's shared-element pattern.
- Avoid excessive bounce on anything showing money — cap overshoot on spring curves for financial figures to ~2–4% to keep the feel confident rather than "gamey."

---

## 7. Components

Use standard **M3 components** with the tonal/shape/motion treatments above. Key components for UdyamMitra:

### 7.1 Navigation
- **Mobile:** Bottom Navigation Bar (3–5 destinations: Home, Loans, Documents, Profile) with pill-shaped active indicator (M3 Expressive style — filled pill behind icon+label, not just icon tint).
- **Desktop/tablet:** Navigation Rail (collapsed) expanding to Navigation Drawer.
- Active state uses `secondary-container` pill behind the icon, per M3 spec.

### 7.2 Buttons
- **Filled button** (`shape.full`, `primary`) — primary actions: "Apply for Loan," "Submit Application."
- **Tonal button** (`primary-container`) — secondary actions: "View Details," "Save Draft."
- **Outlined button** — tertiary/cancel actions.
- **Text button** — inline, low-emphasis actions.
- **FAB** (`shape.large`, `tertiary` or `primary` container) — "New Application" on list screens.
- All button labels use **Label Large Emphasized (Bold)**.

### 7.3 Cards
- **Elevated card** (`shape.medium`, elevation 2) — loan offers, document status.
- **Filled tonal card** (`secondary-container` / `tertiary-container`) — status/insight cards ("You're eligible for ₹X," "GST filing due in 5 days").
- Hero/dashboard summary card uses the expressive **asymmetric large-radius** treatment described in §4.

### 7.4 Data display
- **Data tables** for transaction/ledger views: use `surface-variant` row striping sparingly, `on-surface-variant` for metadata, tabular-nums for all monetary columns, right-aligned.
- **Charts** (cash flow, repayment schedule): primary/secondary/tertiary hues in that order for multi-series; never use `error` red in a chart unless representing an actual negative/overdue value.

### 7.5 Forms & inputs
- **Outlined text fields** (`shape.small`) as default; filled variant reserved for search bars.
- Inline validation uses `error`/`finance-pending` tokens with icon + message, never color alone (accessibility).
- Multi-step KYC/Udyam-registration flows use a **stepper component** with M3 Expressive's morphing step indicator (circle → filled pill on completion).

### 7.6 Feedback
- **Snackbar** for transient confirmations ("Document uploaded").
- **Banner** (persistent, dismissible) for account-level alerts ("Complete your KYC to unlock higher credit limit").
- **Dialogs** for destructive/high-stakes confirmations (loan submission, e-sign consent).

---

## 8. Iconography

- **Icon set:** Material Symbols (Rounded variant — matches Expressive's softer, friendlier geometry better than Sharp/Outlined for a trust-building consumer fintech product).
- Weight: 400 default, 500–600 for active/selected nav states (using the variable Material Symbols font axes: weight, fill, grade, optical size).
- Filled icon variant (`fill=1`) for selected/active states; outlined (`fill=0`) for default/inactive.

---

## 9. Accessibility

- Minimum contrast: 4.5:1 body text, 3:1 large text/icons — validate every token pair above with a contrast checker before shipping.
- Minimum touch target: 48×48dp for all interactive elements, including table row actions.
- Never encode financial status (positive/negative/pending) by color alone — always pair with icon and/or text label ("↑ Credited," "↓ Overdue").
- Support system-level font scaling up to 200% without breaking financial data tables (allow horizontal scroll/reflow rather than truncation of monetary values).
- Respect `prefers-reduced-motion` — disable spring/bounce motion and container-transforms, substitute simple cross-fades.

---

## 10. Layout & Grid — all screen sizes

M3 defines responsiveness via **window size classes** (a breakpoint system based on available width, not device type — the same phone can be "compact" in portrait and "medium" in landscape, and a folded/unfolded device moves between classes live). Design and build against these classes, not against named devices.

### 10.1 Window size classes

| Class | Width range | Typical devices | Columns | Margins | Gutters | Max content width |
|---|---|---|---|---|---|---|
| **Compact** | 0–599dp | Phones (portrait) | 4 | 16dp | 8dp | Full width |
| **Medium** | 600–839dp | Phones (landscape), small tablets (portrait), foldables (unfolded, portrait) | 8 | 24dp | 12dp | Full width |
| **Expanded** | 840–1199dp | Tablets (landscape), foldables (unfolded, landscape), small laptops | 12 | 24dp | 16dp | Full width, content may cap at ~960px in single-pane views |
| **Large** | 1200–1599dp | Laptops, standard desktop monitors | 12 | 24–32dp | 24dp | 1280px |
| **Extra-large** | 1600dp+ | Large/ultra-wide monitors, TVs, wall displays | 12 (content), extra columns as margin | 32dp+ | 24dp | 1440–1600px content, remainder becomes generous side margin — never stretch cards/tables full-bleed on ultra-wide |

Base spacing unit stays **4dp** at every class; only margins/gutters/column count scale — use the 4/8/12/16/24/32/48/64 spacing scale throughout.

### 10.2 Navigation pattern per class

Navigation is the component most affected by screen size — apply this mapping everywhere (not just the drawer redesigned in §12):

| Class | Navigation component | Notes |
|---|---|---|
| Compact | **Bottom Navigation Bar** (3–5 destinations) | Primary nav for phones; deeper items (Reports, AI Insights, Margin Calculator, Tax Assistant) move into a "More" sheet or the Home screen's own entry points rather than crowding the bar |
| Medium | **Navigation Rail** (collapsed, icon + optional label) | Docked left edge; frees vertical space in landscape/small-tablet portrait |
| Expanded | **Navigation Rail** (can show labels) or **Navigation Drawer** (standard, docked) | Enough width to show the full drawer from §12 permanently docked, or a rail if content needs more horizontal room |
| Large | **Navigation Drawer** (standard, always visible) | The full drawer mockup in §12 is designed for this class — persistent, non-modal |
| Extra-large | **Navigation Drawer** (standard) + secondary content pane | Enough room for drawer + list + detail (e.g. transaction list and transaction detail side-by-side) — use a two-pane / list-detail layout instead of stretching a single pane |

### 10.3 Layout pattern per class

- **Compact:** single-column, full-width cards, stacked content, bottom sheet for secondary actions/forms.
- **Medium:** still largely single-column but with room for 2-up card grids (e.g. two summary metric cards side by side) and a persistent nav rail.
- **Expanded:** list-detail pattern becomes viable (e.g. Parties list + selected party detail pane); dashboard cards in a 2–3 column grid.
- **Large:** full list-detail and multi-pane dashboards; 3–4 column card grids; data tables get full column sets instead of collapsing columns.
- **Extra-large:** don't just add more columns of the same cards — add a secondary pane (filters, detail, insights) or cap content width and increase margins. A ledger table should top out at a comfortable reading/scanning width even on a 32" monitor.

### 10.4 Practical CSS breakpoints

```css
/* Compact — default, mobile-first */
.grid { grid-template-columns: repeat(4, 1fr); gap: 8px; padding-inline: 16px; }

/* Medium */
@media (min-width: 600px) {
  .grid { grid-template-columns: repeat(8, 1fr); gap: 12px; padding-inline: 24px; }
}

/* Expanded */
@media (min-width: 840px) {
  .grid { grid-template-columns: repeat(12, 1fr); gap: 16px; padding-inline: 24px; }
}

/* Large */
@media (min-width: 1200px) {
  .grid { gap: 24px; padding-inline: 32px; max-width: 1280px; margin-inline: auto; }
}

/* Extra-large */
@media (min-width: 1600px) {
  .grid { max-width: 1440px; }
}
```

### 10.5 Orientation & foldables

- Treat orientation change as a **live reclassification** between size classes, not a special case — a compact phone in landscape is simply "medium" and should pick up the medium column/nav rules automatically via the same breakpoints above.
- For foldable devices, respect the hardware fold/hinge as a safe-area inset (avoid placing critical actions, the FAB, or table columns directly under the hinge) where the platform exposes that information (e.g. `env()` posture APIs on web, `WindowLayoutInfo` on Android).

### 10.6 Density, input, and platform notes

- **Touch vs. pointer:** compact/medium classes assume touch-first (48dp minimum targets, bottom sheets over hover menus). Large/extra-large classes should also support mouse/trackpad conventions — hover states on rows, right-click context menus where useful — without shrinking targets below 40px, since laptop touchscreens and tablets in that class still exist.
- **Density toggle:** offer a "Comfortable / Compact" density setting at Large and Extra-large classes only (accountants/power users on desktop monitors often want denser tables); keep Compact/Medium at comfortable density by default since MSME owners frequently use lower-end phones with smaller screens.
- **Print/export:** financial documents (invoices, GST reports) generated from any screen size should render from a fixed print-optimized layout (A4/Letter), not a scaled-down version of the on-screen responsive grid.

---

## 11. Dark mode & theming notes

- Ship both light and dark schemes at launch (financial apps see heavy usage in low-light/evening hours by small-business owners reviewing accounts after business hours).
- Where the platform supports Material You dynamic color (Android), allow user wallpaper-derived theming as an *opt-in* setting, defaulting to the fixed UdyamMitra brand palette for brand consistency in a financial trust context.

---

## 12. Component redesign — Navigation Drawer (current → M3 Expressive)

This maps the current sidebar (Home, Sales, Purchases, Orders, Expenses, Parties, Items, Reports, AI Insights, Margin Calculator, Tax Assistant, New Transaction, Settings, Support, Logout) onto the M3 Expressive **Navigation Drawer** component. See the rendered mockup above for the visual result.

| Element | Current implementation | M3 Expressive redesign |
|---|---|---|
| Active item ("Home") | Thin green left-border bar + green icon + bold white label | Full-width **pill-shaped tonal indicator** (`shape.full`) behind icon + label, filled with `primary-container` (16% green tonal wash) — the M3-standard active-state treatment, no border accents |
| Inactive items | Flat gray icon + gray label, no container | Same, using `on-surface-variant` for both icon and label — untouched until hover/focus, which gets a faint `surface-variant` pill |
| Item spacing/shape | Square-ish rows, small internal padding | 52dp-minimum touch target, `shape.full` corner radius on the row container (not just the active one) so hover/focus states morph consistently |
| "New Transaction" button | Dark pill outline button, thin border, green "+" | **Filled button** (`shape.full`, `primary` fill, `on-primary` text) — full-strength brand green fill with a dark green label for contrast, matching M3's filled-button emphasis for the single most important action in the drawer |
| Section grouping | No visual separation before Settings/Support/Logout | `outline` hairline divider (8% white) above the utility group, per M3 list-grouping convention |
| Logout row | Avatar circle "N" in black, plain text | Avatar becomes a small `tertiary-container`-tinted circle (keeps the identity marker but ties it into the token system) with label in `on-surface-variant` |
| Icons | Mixed-weight custom outline icons | Standardize on **Material Symbols Rounded**, filled (`fill=1`) for the active item, outlined (`fill=0`) for all others, per §8 |
| Motion (not visible in a static mockup) | None | Active-pill background and icon fill **morph in** with `motion.spatial.fast` on selection; the whole drawer uses `container-transform` when expanding from a collapsed rail on desktop breakpoints |

Apply the same filled/tonal/outlined button hierarchy from §7.2 everywhere else in the product: every primary action per screen (Submit, Save, Apply) should be the *only* filled button in view, with tonal/outlined buttons for secondary and cancel actions — this is the single biggest lever for making the rest of the app read as consistently M3 Expressive.

## 13. Implementation notes

- Build tokens in **Material Theme Builder** or `@material/material-color-utilities` from the four seed colors in §2.1, then override the semantic finance tokens in §2.4 manually (they are product-specific, not auto-derived).
- For web: implement as CSS custom properties (`--md-sys-color-primary`, etc.) following the M3 token naming convention so the system stays swappable/themeable.
- For Flutter: use `ColorScheme.fromSeed()` per seed, merged via `ColorScheme.copyWith()` for the multi-seed setup, with `useMaterial3: true` and custom `ThemeExtension`s for the finance tokens.
