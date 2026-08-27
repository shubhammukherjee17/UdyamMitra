# UdyamMitra — Typography
### Material 3 Expressive font system

---

## 1. Font families

M3 Expressive is built around **variable fonts** so weight and optical size can flex smoothly instead of jumping between fixed static cuts. Use this stack:

| Role | Font | Fallback | Why |
|---|---|---|---|
| **UI / body (primary)** | `Google Sans Flex` | `Google Sans Text`, `Roboto Flex`, `Roboto` | Google's own M3 Expressive typeface — variable on weight (100–1000), width, and slant. This is what Google's own Expressive apps (Gmail, Photos, Android 16 system UI) actually ship. |
| **Regional / Indic support** | `Noto Sans` + `Noto Sans Devanagari` | `Arial`, `sans-serif` | MSME owners across India will have Hindi/regional-script labels, names, and business data mixed with English. Noto guarantees no tofu boxes and holds x-height/line-height parity with Google Sans. |
| **Numeric / financial data** | Same as UI font, with `font-variant-numeric: tabular-nums` | — | Balances, GSTIN, invoice numbers, dates must align in columns — never a separate numeric font, just a feature flag. |
| **Code / IDs (optional)** | `Roboto Mono` | `ui-monospace`, `monospace` | Only if you ever display raw IDs, API keys, or reference numbers that benefit from monospace alignment. |

> If `Google Sans Flex` isn't licensed/available for web embedding in your build, the safe open-license substitute is **`Roboto Flex`** — it's the variable font Material 3's own design tooling (Material Theme Builder, `m3.material.io`) uses as the default demo typeface, and it carries the same weight/width/grade axes.

---

## 2. Why a variable font specifically

Static font files (`Regular.ttf`, `Medium.ttf`, `Bold.ttf`) only give you 3–4 fixed stops. M3 Expressive's type roles (§3) rely on subtle weight differences — e.g. Title Medium at 500 vs. the new "Emphasized" Label Large at 700 — and on motion that **animates weight itself** (a button label subtly gaining weight on press/focus, per Expressive's philosophy that typography can move like shape does). A single variable font file gives you every weight from 100–1000 plus optical size adjustment, so:

- No layout shift when weight changes (variable fonts interpolate the same glyph outlines).
- One file to load instead of 4–6, better performance.
- Enables the weight-morph micro-interaction described in §5.

---

## 3. Type scale (M3 Expressive roles → CSS)

Apply via `font-family`, `font-size`, `line-height`, `font-weight`, and `font-variation-settings` (for the variable axes).

| Role | Size / Line-height | Weight | CSS (variable-font syntax) |
|---|---|---|---|
| Display Large | 57px / 64px | 400 | `font-variation-settings: 'wght' 400, 'opsz' 57;` |
| Display Medium | 45px / 52px | 400–500 | `'wght' 450, 'opsz' 45;` |
| Display Small | 36px / 44px | 400–500 | `'wght' 450, 'opsz' 36;` |
| Headline Large | 32px / 40px | 400 | `'wght' 400, 'opsz' 32;` |
| Headline Medium | 28px / 36px | 400 | `'wght' 400, 'opsz' 28;` |
| Headline Small | 24px / 32px | 400 | `'wght' 400, 'opsz' 24;` |
| Title Large | 22px / 28px | 500 | `'wght' 500, 'opsz' 22;` |
| Title Medium | 16px / 24px | 500 | `'wght' 500, 'opsz' 16;` |
| Title Small | 14px / 20px | 500 | `'wght' 500, 'opsz' 14;` |
| **Label Large (Emphasized)** | 14px / 20px | **700** | `'wght' 700, 'opsz' 14;` — button labels, key financial figures |
| Label Medium | 12px / 16px | 500 | `'wght' 500, 'opsz' 12;` |
| Label Small | 11px / 16px | 500 | `'wght' 500, 'opsz' 11;` |
| Body Large | 16px / 24px | 400 | `'wght' 400, 'opsz' 16;` |
| Body Medium | 14px / 20px | 400 | `'wght' 400, 'opsz' 14;` |
| Body Small | 12px / 16px | 400 | `'wght' 400, 'opsz' 12;` |

`opsz` (optical size) is the axis that keeps small text from looking spindly and large display text from looking clunky — set it to roughly match the pixel size, as shown above.

---

## 4. Loading the fonts (web)

### Option A — Google Fonts CDN (fastest to ship)
```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Roboto+Flex:opsz,wght@8..144,100..1000&family=Noto+Sans:wght@400;500;700&family=Noto+Sans+Devanagari:wght@400;500;700&display=swap" rel="stylesheet">
```
*(Substitute `Google+Sans+Flex` in place of `Roboto+Flex` if/when you have access to it through a licensed Google Fonts endpoint — syntax is identical.)*

### Option B — self-hosted (better for privacy/perf control)
```css
@font-face {
  font-family: 'UI Sans';
  src: url('/fonts/RobotoFlex-Variable.woff2') format('woff2-variations');
  font-weight: 100 1000;
  font-stretch: 25% 151%;
  font-style: normal;
  font-display: swap;
}
```

### Root CSS variables
```css
:root {
  --font-ui: 'UI Sans', 'Roboto Flex', 'Noto Sans', 'Noto Sans Devanagari', sans-serif;
  --font-mono: 'Roboto Mono', ui-monospace, monospace;
}

body {
  font-family: var(--font-ui);
  font-feature-settings: 'tnum' 0; /* default off; enable per-element below */
}

.tabular {
  font-variant-numeric: tabular-nums;
}
```

---

## 5. Expressive motion on type (optional, high-impact)

M3 Expressive treats weight as an animatable property, not just a static style. Two places this pays off in UdyamMitra:

- **Button press:** Label Large animates `font-variation-settings` from `'wght' 700` to `'wght' 900` over ~100ms on `:active`, snapping back on release — a "typographic squeeze" that reinforces the shape-morph on the button itself.
- **Dashboard hero number (e.g. credit limit, today's sales):** on load, animate `'wght'` from 300 → 500 alongside the count-up animation, so the number feels like it's "settling in" rather than just appearing.

```css
.btn-label {
  font-variation-settings: 'wght' 700;
  transition: font-variation-settings 100ms cubic-bezier(0.2, 0, 0, 1);
}
.btn-label:active {
  font-variation-settings: 'wght' 900;
}
```

Keep this subtle and only on 1–2 signature elements per screen — overusing weight animation reads as jittery rather than expressive, especially on financial figures where stability builds trust.

---

## 6. Accessibility notes

- Never drop below **12px** for any Label/Body role in a dense financial table — 11px (Label Small) is reserved for true meta/overline text only.
- Respect OS-level text scaling up to 200%; because the type scale is defined in `px`/variable-font terms tied to `rem`, wrap root sizing in `rem` (not fixed `px`) so browser zoom and OS font-scaling both work.
- Maintain a **minimum 1.4x line-height ratio** on all Body roles (already reflected in the table above) for readability with mixed Latin/Devanagari script, which needs slightly more vertical room than Latin alone.
- Don't rely on weight alone to convey meaning (e.g. "bold = overdue") — pair with color token and/or icon, per the accessibility rules in `design.md`.
