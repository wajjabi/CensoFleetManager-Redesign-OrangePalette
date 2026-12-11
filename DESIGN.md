# Fleet app design system

The app should look and move like the Fleet website (`wajjabi/fleet-site-v2`, live at https://fleet-concierge.vercel.app). This file translates the site's design into rules for the app. The site's sources are `src/styles/tokens.css`, `globals.css`, `sections.css`, `app-ui.css`, `docs/DESIGN_TOKENS.md` and `docs/ANIMATION_SPEC.md`. The site already draws the app inside its phone mockups (`src/components/product/Screens.tsx`, `.fx-*` classes). Those screens are the closest reference for how the real app should look.

Status: **approved; being applied.** See §12 for decisions.

---

## 1. Character

The site is neo-brutalist: bright, flat and confident, with a lot of personality.

- **Hard edges.** Every surface has a thick black outline and a solid offset shadow with no blur. Nothing is soft or glassy.
- **Flat, saturated colour.** White or cream backgrounds with blocks of orange, yellow, red, purple, blue and green. No gradients except the device glare on the site.
- **Chunky type.** Clash Display, bold, tight tracking for headings. Uppercase, widely tracked labels.
- **Physical interactions.** Buttons sit on their shadow and press *into* it. Elements pop, swing and stamp with a little overshoot.
- **Playful but clear.** A friendly car mascot, slightly rotated stickers and stamps, and plain, direct copy.

The app moves from **dark mode only** (near-black, Inter, soft borders) to **light mode only**, as on the site.

---

## 2. Colour

### Palette (copy exactly)

| Token | Hex | Role |
|---|---|---|
| `--ink` | `#020202` | Text, every border, every shadow |
| `--paper` | `#ffffff` | Default background, cards |
| `--cream` | `#fff6ec` | Tinted screens and sections, open accordion, chat background |
| `--orange` | `#ef6b32` | Brand. Primary buttons, active tab, header on hero screens |
| `--yellow` | `#ffc700` | Highlight. Button hover/press fill, avatar, number plate, "upcoming" |
| `--red` | `#c42f2f` | Strong red blocks, error text |
| `--red-bright` | `#e14141` | "Urgent" fills |
| `--purple` | `#86318d` | Accent blocks (premium, documents) |
| `--blue` | `#69d3fa` | Info fills ("Reminder scheduled", "Booking requested") |
| `--green` | `#5cf1a4` | "Done" fills, sent chat bubbles, checkboxes |
| `--ink-soft` | `#3a3939` | Secondary text |
| `--ink-shadow` | `#4b4a4a` | Shadow under shapes on dark backgrounds |

### Status colours

| Status | Fill (with ink border) | Tinted card background | Text on white |
|---|---|---|---|
| Urgent / overdue | `--red-bright` with **white** text | `#ffe9e4` | `--red` `#c42f2f` |
| Upcoming / soon | `--yellow` with ink text | `#fff6d6` *(new, to match)* | ink (never yellow text) |
| Info / pending | `--blue` with ink text | `#e6f7fe` *(new)* | ink |
| Done / paid | `--green` with ink text | `#e3fdf0` | `#0e7a4a` |

**Contrast fixes compared with the site.** In the app this text is small and read often, so:
- `#e14141` text on white is 4.2:1, below AA. Use `--red` (5.5:1) for red **text**. Keep `#e14141` for fills.
- `#18915a` on white is 4.0:1. Use `#0e7a4a` (5.4:1) for green text.
- Orange on white (3.1:1) and white on orange (3.1:1) fail. Text on orange is always **ink** (6.7:1). Never use orange text except at 24 px and up.
- Yellow is a fill only, never text.

### Mapping onto the app's shadcn variables (`src/index.css`)

```css
:root {
  --background: #ffffff;        /* paper */
  --foreground: #020202;        /* ink */
  --card: #ffffff;
  --card-foreground: #020202;
  --popover: #ffffff;
  --popover-foreground: #020202;
  --primary: #ef6b32;           /* orange */
  --primary-foreground: #020202;
  --secondary: #fff6ec;         /* cream */
  --secondary-foreground: #020202;
  --muted: #fff6ec;
  --muted-foreground: #3a3939;  /* ink-soft */
  --accent: #ffc700;            /* yellow */
  --accent-foreground: #020202;
  --destructive: #c42f2f;
  --border: #020202;
  --input: #020202;
  --ring: #020202;
  --plate: #ffc700;
  --radius: 16px;
}
```
Add the raw palette as Tailwind colours too (`bg-orange`, `bg-yellow`, `bg-cream`, `bg-ink`, `text-ink-soft` and so on) through `@theme inline`.

Remove `color-scheme: dark` and the `dark` variant usage. Capacitor: StatusBar style **Light** (dark text), background `#ffffff` (or `#ef6b32` on orange screens). Native splash background `#ffffff` (it hands off to the animated splash, which starts on white).

---

## 3. Typography

### Fonts
- **Clash Display** (variable 200–700): headings, buttons, labels, numbers, tab bar, anything "UI". Copy `public/fonts/ClashDisplay-Variable.woff2` from the site.
- **Archivo** (variable 100–900): body copy, inputs, helper text. Use `@fontsource-variable/archivo` (the site already depends on it) or copy `Archivo-Variable.woff2`.
- **Number plate:** `"Arial Narrow", Arial, sans-serif`, bold, 0.04–0.06em tracking.
- Remove Inter (`@fontsource-variable/inter`).
- ⚠️ Clash Display comes from Fontshare (Indian Type Foundry). Check that its licence allows bundling it in a store app before release.

The site asks for weight 900 on headings, which renders as 700 (the font's maximum). In the app, use **700** to say so honestly.

### App type scale (fixed sizes; the site's viewport-based `clamp()` sizes are for desktop)

| Role | Font | Size / line height | Weight | Tracking | Notes |
|---|---|---|---|---|---|
| Display (welcome, big moments) | Clash | 40 / 1.05 | 700 | −0.02em | Can use the yellow highlight block (below) |
| Screen title (h1) | Clash | 30 / 1.1 | 700 | −0.02em | Replaces the current 2rem semibold Inter |
| Section heading (h2) | Clash | 22 / 1.15 | 700 | −0.02em | |
| Card title (h3) | Clash | 18 / 1.2 | 700 | −0.01em | Site `.f-card h3` is 22 px |
| Big number (amounts, days) | Clash | 34 / 1 | 700 | −0.03em | `fx-big`, `tabular-nums` |
| Body | Archivo | 16 / 1.4 | 400 | 0 | |
| Body small / meta | Archivo | 14 / 1.35 | 400–500 | 0 | colour `--ink-soft` |
| Button | Clash | 16 / 1.2 | 700 | 0 | |
| Label / eyebrow | Clash | 12 / 1.2 | 700 | 0.12–0.14em | UPPERCASE |
| Pill / stamp | Clash | 11 / 1 | 700 | 0.06–0.1em | UPPERCASE |
| Tab bar label | Clash | 11 / 1 | 600 | 0 | |

Use `font-variant-numeric: tabular-nums` on countdowns, money, codes and timers.

---

## 4. Shape

- **Borders:** `3px solid ink` on cards, buttons, inputs, pills and sheets. Use `2px` on small inner elements: pills inside cards, dots, meters, chat bubbles and plate.
- **Radii:** buttons and inputs **8**, cards **16**, inner cards and tiles **10–12**, stickers and icon tiles **12–14**, pills **999**, avatar **8** (rounded square) or **50%** (badge).
- **Shadows (hard, never blurred):**
  - `--sh-3: 3px 3px 0 ink` for pills, chips, eyebrows and small icon tiles
  - `--sh-4: 4px 4px 0 ink` for list rows, small buttons and accordion items
  - `--sh-6: 6px 6px 0 ink` for primary buttons, hero cards and sheets
  - Inset for inputs: `inset 3px 3px 0 rgba(2,2,2,.1), inset -2px -2px 0 rgba(2,2,2,.05)`
  - On ink backgrounds, shadows and borders become **white**.
- **Double frame card** (`.f-card` + `.f-card-inner`): an outer 3 px card with 11 px padding and a 3 px inner frame (radius 8). Use it for big feature moments only (empty states, the welcome screen, paywall). Normal cards are single-frame.
- **Dividers inside cards:** `2px dashed rgba(2,2,2,.13)`.
- **Rotation as decoration:** the highlight block −2°, stamps and stickers ±3–6°, a featured card −1°. Never rotate text the user must read closely.

### Textures (optional, use sparingly)
- 24 px grid, 1 px lines at 6% ink, radially masked: behind the welcome/hero screen.
- On ink screens: 24 px grid in orange at 30%, masked (like the footer).

---

## 5. Components

Map every app component onto one of these. Tailwind sketches use the tokens above.

### Buttons (`components/ui/button.jsx`, `PrimaryButton` in `flow.jsx`, `TextureButton`)
- Base: Clash 700 16 px, `min-h-12` (48 px, larger than the site's 44 for thumbs), padding `14px 24px`, 3 px ink border, radius 8, `--sh-6`.
- **Press:** `translate(6px,6px)` and shadow → `0 0 0 ink` in **0.12 s ease-out**. Small buttons use `--sh-4` and translate 4 px.
- **Fill wipe:** a `::before` layer scales X 0 → 1 from the left in **0.3 s ease-out**. On touch there is no hover, so trigger it on `:active` / `data-pressed` together with the press. Keep `:hover` for the web build.
- Variants:
  - `primary`: orange fill, ink text, wipe to yellow
  - `secondary`: white fill, wipe to yellow
  - `accent`: yellow fill, wipe to white
  - `inverted` (on ink screens): ink fill, white text, white border and shadow, wipe to red
  - `destructive`: white fill, **red text**, wipe to `#ffe9e4`. *(New. The site has no destructive button.)*
  - `ghost` (back button, section actions): no border or shadow, Clash 600, underline grows from the left on press (0.2 s)
  - `icon`: 44×44 square, radius 8, `--sh-3` (like the site's menu toggle)
- Disabled: opacity 0.55, no press movement.
- Remove `TextureButton` and its gradients. It doesn't fit.

### Cards (`home.jsx` `Cell`, setup cards, booking cards)
- White, 3 px ink border, radius 16, `--sh-6` for hero cells and `--sh-4` for small cells. Padding 16.
- State tint replaces the current gradients: urgent `#ffe9e4`, soon `#fff6d6`, done `#e3fdf0`. The border stays ink. Never use coloured borders.
- Header row: an UPPERCASE label on the left (`fx-label`) and a status pill on the right.
- Big number plus days remaining (see `PenaltyCard` on the site): amount in Clash 34, and `N days` / `remaining` right-aligned, coloured by status.
- **Meter:** 8 px tall, 2 px ink border, pill radius, white track, fill coloured by status. Width animates 0.6 s ease-out.

### Lists (`List`, `Row`, `AddRow` in `parts.jsx`)
- `List`: a white card, 3 px border, radius 16, `--sh-4`, rows divided by `2px solid ink` (or the dashed divider for quieter lists).
- `Row` icon tile: a 40 px rounded square (radius 10), 2 px ink border, filled by status (urgent red-bright with a white icon, soon yellow, done green, neutral cream). Replaces the soft tinted circles.
- Title: Clash 600 16. Meta: Archivo 14 ink-soft. The chevron is ink.
- Pressed row: background cream (no movement inside lists).
- `AddRow`: icon tile with a **dashed** 2 px ink border, no fill. Text in Clash 600.

### Status pills and stamps (`components/ui/badge.jsx`)
- Pill: Clash 700 11 px UPPERCASE, 0.06em, 2 px ink border, pill radius, `padding 4px 10px`. Colours from the status table.
- **Stamp** (completion moments such as "PAID", "BOOKED", "HANDLED"): a pill-shaped badge with an ink border, `--sh-4`, rotated −3°, with a smaller square stamp inside (radius 6, Clash 700 UPPERCASE 0.1em). See `.f-verdict`.

### Section header (`Section` in `parts.jsx`)
- Replace the small grey uppercase title with the **eyebrow pill**: white, 3 px ink border, pill radius, `--sh-3`, Clash 700 12 px, 0.14em, UPPERCASE, padding `4px 12px`.
- Or, for denser screens, a plain Clash 700 12 px 0.12em UPPERCASE label in ink. Pick one per screen, not both.
- The section action becomes a `ghost` button.

### Page header (`PageHeader`)
- Back: a 44 px `icon` button (chevron) with the hard shadow, or a ghost "Back" text. **Proposal:** use the icon button.
- Title: Clash 700 30. Description: Archivo 16 ink-soft.
- Optional highlight on one word of the title: yellow fill, 3 px ink border, radius 12, `--sh-6`, rotated −2°, padding `0 .18em` (`.f-hl`, like "We handle the rest.").

### Inputs (`input.jsx`, `fieldClass`, `selectClass`, `Field`)
- Height 56, white, 3 px ink border, radius 8, **inset shadow**, Archivo 500 16. Placeholder ink at 45%.
- Focus: no glow ring. Instead `outline: 3px solid ink; outline-offset: 3px` (the site's `:focus-visible`), plus a yellow `#fffbea` background tint.
- Error: border stays ink, message below in `--red` Archivo 600 14, field background `#ffe9e4`.
- Label: Clash 700 14 (`.f-claim-label`), ink.
- Registration input: UPPERCASE, 0.06em tracking, Archivo 700 18 (like `.f-claim-input`). It can also be styled as the yellow plate.
- Select chevron icon: ink, 2.4 stroke.

### Code field (`CodeField` in `flow.jsx`)
- Six 48×56 boxes styled as inputs (3 px ink, radius 8, inset shadow), Clash 700 24, tabular numbers.
- The filled box pops (scale 0.6 → 1, 0.25 s ease-back). The active box gets a yellow background.
- Wrong code: the row shakes (x 0 → −8 → 8 → −4 → 4 → 0, 0.4 s) and the boxes tint `#ffe9e4`.

### Chips and segmented choices (membership pickers, category pickers, option lists in `setup.jsx`)
- Chip: white, 3 px ink border, pill radius, `--sh-3`, Clash 700 14, padding `6px 14px`.
- Selected: yellow fill, pressed in by `translate(2px,2px)` with shadow `1px 1px 0 ink` (`.f-chip.is-on`, `.f-compare-tab`).
- Large option cards (setup questions): card style; selected = yellow fill + pressed in + ✓ tile.

### Number plate (`Plate`)
- Yellow (rear) or white (front), 2 px ink border (3 px at large sizes), radius 6, `--sh-3` at large sizes, `"Arial Narrow"` 700, 0.06em tracking.
- UK strip: `#1450a3`, white text, with an ink border on its right edge.

### Bottom tab bar (`app.jsx` tabs)
- White, `border-top: 3px solid ink`, safe-area padding.
- Icon (24 px, 2.4 stroke) over a Clash 600 11 label. Inactive = ink.
- **Active:** the icon sits in an orange pill (radius 999, 2 px ink border, `--sh-3`, `40×28`) that slides between tabs (shared layout animation, 0.3 s ease-back). Label ink, 700. The site only colours the active tab orange; the pill makes it clearer at app size and keeps the shadow language.

### Sheets, dialogs and full-screen editors (`editor.jsx`, `booking.jsx`, `payments.jsx`)
- Bottom sheet: white, 3 px ink border on top and sides, top radius 16, hard shadow above (`0 -6px 0 ink` is too heavy; use just the border). Grab handle: 40×6 ink pill.
- Scrim: `rgba(2,2,2,.45)`, fade 0.25 s.
- Full-screen editor: cream background, white field cards, sticky footer with a full-width primary button above a 3 px ink top border.

### Accordion and expandable rows (settings, FAQ-style help, "more details")
- Same as `.f-faq-item`: white, 3 px border, radius 8, `--sh-4`. Open background turns cream.
- Plus icon in a 28 px yellow circle, 3 px ink border. It rotates 45° when open (0.2 s ease-out).
- Height animates with `grid-template-rows: 0fr → 1fr`, 0.3 s ease-out.

### Toasts and in-app notifications (`notify.js` UI)
- `.fx-notif`: white, 2 px ink border, radius 12, `--sh-4`. A coloured 36 px icon tile on the left, title in Clash 700 15, meta in Archivo 13 ink-soft.
- Enters from the top: pop (scale 0.6 → 1, opacity 0 → 1, 0.45 s ease-back).

### Chat and concierge (if or when it exists in the app)
- Cream background. Bubbles: 2 px ink border, radius 14 with the tail corner at 4. "Me" = green, "Fleet" = white. Each bubble rises (y 12 → 0, 0.4 s ease-back), staggered by 0.35 s.

### Documents grid (car page "Documents")
- Two-column tiles: white, 2 px border, radius 12, `--sh-3`, with a 10 px coloured tab strip across the top (blue, yellow, green, orange or purple in turn) and an ink folder icon. Title in Clash 700 14, meta in Archivo 12.

### Step indicators (sign-up `StepFlow`, setup progress)
- Number discs: 40 px circle, 3 px ink border, `--sh-3`, Clash 700 20. Colours in turn: yellow, blue, green.
- Progress dots (`.f-dot`): 12 px rounded squares, 3 px border, coloured. The active one stretches to 30 px wide (0.25 s ease-out).

### Empty states and big moments
- Mascot (§7) plus a Clash 700 22 headline, an Archivo line and a primary button, inside the double-frame card.

---

## 6. Motion

### Tokens

```css
--ease-out:   cubic-bezier(.2, .8, .2, 1);    /* default: entrances, fills, slides */
--ease-back:  cubic-bezier(.34, 1.56, .64, 1); /* pops with overshoot */
--ease-swing: cubic-bezier(.3, 1.5, .6, 1);    /* swinging ticks and stickers */
```
For `motion/react`: `easeOut = [0.2, 0.8, 0.2, 1]`, `easeBack = [0.34, 1.56, 0.64, 1]`, `easeSwing = [0.3, 1.5, 0.6, 1]`. Replace the single `ease` currently exported from `flow.jsx`.

| Duration | Use |
|---|---|
| **0.12 s** | Button and chip press (translate into the shadow) |
| **0.2 s** | Underline grow, icon rotate (accordion "+"), menu and tab changes |
| **0.25 s** | Fades, scrim, dot width, active tile highlight |
| **0.3 s** | Button fill wipe, accordion height |
| **0.4–0.45 s** | Pops, rises, toasts, milestone marks |
| **0.5 s** | Completion stamp scale |
| **0.6 s** | Reveal (fade and rise), meter fill |

### Animation catalogue for the app

| # | Where | What | Spec | Site source |
|---|---|---|---|---|
| 1 | Every button and chip | Press into the shadow | translate(6/4/2 px) and shadow → 0, 0.12 s ease-out; released the same way | `.f-btn:active` |
| 2 | Primary and secondary buttons | Colour wipe | `::before` scaleX 0 → 1 from the left, 0.3 s ease-out, on press (touch) or hover (web) | `.f-btn::before` |
| 3 | Screen content on enter | Reveal | opacity 0, y 24 → 0, 0.6 s ease-out, staggered `(index % 3) × 80 ms`. Applies to dashboard cells, list sections and setup cards | `.reveal` |
| 4 | Screen-to-screen push (forward) | Slide | the new screen x 24 px → 0 with fade, 0.32 s ease-out; the old one fades out 0.2 s. Back reverses the direction | adapts existing `flow.jsx` |
| 5 | Step flow (sign-up, add vehicle) | Field swap | the old step fades and rises out (y −12), the new one rises in (y 12 → 0), 0.25 s + 0.45 s ease-back | demo board `key` remount |
| 6 | Code boxes, pills and badges appearing | Pop | scale 0.6 → 1 with opacity, 0.25–0.45 s ease-back | `@keyframes pop` |
| 7 | **Mark handled / Paid / Booked** | Stamp | the stamp appears at scale 0.6 → 1 and rotates 0 → −3°, 0.5 s ease-back; two ticks swing in (±24° → 0, 0.42 s ease-swing, 0.1 s delay); the card tint changes to green over 0.3 s; the meter fills to 100% | `.f-arena-verdict`, `.f-verdict-ticks` |
| 8 | Ticket paid (optional delight) | Strike and stamp | the amount gets a strike-through drawn left to right (stroke-dashoffset 1 → 0), then a "PAID" stamp drops from scale 1.6 → 1 | `.ill-ticket` |
| 9 | Meters and progress | Fill | width 0.6 s ease-out; colour 0.3 s | `.fx-meter i` |
| 10 | Active dashboard tile and selected option | Highlight | scale 1.06 with a yellow fill, 0.3 s ease-back | `.fx-action.is-hot` |
| 11 | Tab bar | Active pill slides | `layoutId` shared element, 0.3 s ease-back | new; fits the language |
| 12 | Accordion | Open | height via grid rows 0.3 s ease-out; "+" rotates 45° in 0.2 s | `.f-faq` |
| 13 | Progress dots | Stretch | width 12 → 30 px, 0.25 s ease-out | `.f-dot` |
| 14 | Toast / notification | Drop in | pop 0.45 s ease-back from the top; auto-dismiss fades 0.25 s | `.fx-toast` |
| 15 | Chat bubbles | Rise | y 12 → 0 with fade, 0.4 s ease-back, stagger 0.35 s | `.fx-bubble` |
| 16 | Mascot (welcome and empty states) | Idle float | translateY 0 → −12 px → 0, 5 s ease-in-out, infinite | `.float` |
| 17 | App launch | Splash → app | 4 orange grid lines draw (4 × 220 ms) → the mascot pops (0.4 s ease-back) → an orange disc spreads to fill the screen (0.5 s ease-out) → reveal the app. Every cold start (see §12). The native splash and status bar are white `#ffffff`, the same as the first frame of this animation, so the hand-off is seamless | Preloader |
| 18 | Registration entry (welcome / add car) | Typed plate | Demo plate types one character every 90 ms on the welcome screen; the vehicle card pops in after it | How it works phone |
| 19 | Vehicle card reveal (after adding a car) | Card flip | rotateY 180° → 0, scale 0.6 → 1, 0.9 s ease-back | `.f-claim-inner` |
| 20 | Sticker / icon accents on welcome | Swing in | rotate ±24° → resting angle, 0.42 s ease-swing | hero stickers |
| 21 | Wrong code / invalid field | Shake | x 0, −8, 8, −4, 4, 0 over 0.4 s ease-out | new; fits the language |

Not carried over: Lenis smooth scrolling, GSAP pinned scroll sections, the 3D phone mockups and the pointer-follow card tilt. Those are marketing-page effects. Native scrolling must stay native. Mascot eyes following the pointer could become eyes following **device tilt** later. Optional.

### Rules
- **Never** animate layout on scroll inside the app. Motion responds to taps, state changes and screen entry only.
- Keep any single interaction ≤ 0.6 s (except splash and the card flip, which are one-off moments).
- Pause infinite loops (mascot float) when off-screen or when the app is backgrounded.
- **Reduced motion** (`prefers-reduced-motion`, and Capacitor's accessibility setting): all transitions become instant (`0.001ms`), the splash is skipped, loops stop, the stamp appears in its final state, and reveals show immediately. Copy the site's global rule.
- Haptics (Capacitor Haptics, optional): light impact on button press, success notification on "stamp" moments.

---

## 7. Icons and brand

- **Icons:** keep `lucide-react` for coverage, but set `strokeWidth={2.4}`, round caps and joins, and ink colour, to match the site's own icon set (`Icon.tsx`: 24 px viewBox, 2.4 stroke). Where the site has its own glyph (ticket, calendar, shield, pound, wrench, tyre, drop, folder, chat, warning, plate, parking, bell), port the site's path so the app and site share identical icons.
- **Logo mark:** `FleetMark` (three slanted road bars) in a black circle with a yellow mark (`Brand` / `fx-logo-badge`). Port `FleetMark` and `Brand` from `Mascot.tsx`. This replaces the app's current `Wordmark`.
- **Mascot:** the front-on car character (`Mascot`) for the splash, welcome, empty states, success screens and the account-deleted screen. Ink body, yellow headlights, white face. Has a `face` colour prop.
- **App icon:** check the current `assets/icon-*.png` matches the site's favicon (`public/icon.svg`); update if not.

---

## 8. Layout (mobile)

- Screen padding: 20 px horizontal, plus safe areas.
- Vertical rhythm: 24 px between cards, 36 px between sections, 12 px between a section header and its content.
- Minimum tap target 44×44 (buttons 48 high).
- Remember the hard shadow sticks out 3–6 px right and down. Leave ≥ 6 px of extra right padding in scroll containers and grids so shadows aren't clipped (`overflow` on lists must not cut them).
- Background: white by default. Cream for full-screen editors, chat and "tinted" sections. Orange for the welcome/hero screen with an orange status bar.

---

## 9. Screen-by-screen mapping

| App screen / file | Becomes |
|---|---|
| Welcome (`flow.jsx` `Welcome`) | Orange hero screen with the site's hero headline style ("You drive." / highlighted "We handle the rest." on a rotated yellow block), mascot floating, primary yellow "Join Fleet" and a ghost "Log in" |
| Sign-up / log-in steps (`StepFlow`) | White screen, step dots, Clash title, the input styles above, an orange primary button pinned to the bottom, step swap animation (#5) |
| Code entry (`CodeField`) | Six brutalist boxes, pop on fill, shake on error |
| Home dashboard (`home.jsx`) | Matches the site's `DashboardScreen`: logo badge and avatar top bar, "Welcome back." in Clash, urgent penalty card first (tinted, big amount, days, meter), vehicle row with plate, "Upcoming" list with coloured dots, quick-action grid of bordered tiles |
| Car page (`car.jsx`) | Car header card with a large plate; each category (tickets, legal, payments, servicing, documents) is a section with an eyebrow pill and a bordered list; documents use the coloured-tab grid |
| Item editor (`editor.jsx`) | Cream full-screen form, white field cards, sticky primary button; "Mark handled" triggers the stamp (#7) |
| Setup (`setup.jsx`) | Question cards with chip and option-card answers; progress dots |
| Booking (`booking.jsx`) | Booking card with an info pill → "Booked" green stamp on confirm |
| Payments / checkout (`payments.jsx`, `stripe-card.jsx`) | Card summary with a big amount; the Stripe element styled to match the inputs (Stripe `appearance` API: ink border, radius 8, Archivo font) |
| Settings (`settings.jsx`) | Bordered lists; destructive actions as `destructive` buttons; expandable rows as accordions |
| Tab bar (`app.jsx`) | Section 5 tab bar |

---

## 10. Implementation order (once this is approved)

1. **Foundation:** fonts, tokens and Tailwind theme in `src/index.css`; light mode; status bar and splash colours. *(Changes the whole app at once.)*
2. **Primitives:** `button.jsx`, `input.jsx`, `badge.jsx`, `label.jsx` and the `parts.jsx` components (`PageHeader`, `Section`, `List`, `Row`, `AddRow`, `Plate`, `Field`).
3. **Motion module:** `src/lib/motion.js` with eases, durations and shared variants (reveal, pop, rise, stamp, shake), plus reduced-motion handling.
4. **Brand:** port `FleetMark`, `Brand` and `Mascot`; port the site icon paths.
5. **Screens**, in this order: welcome and sign-up → home → car → editor → setup → booking/payments → settings.
6. **Delight:** splash sequence, completion stamp, vehicle card flip.
7. Remove the unused `TextureButton` and `TextGenerateEffect` and the Inter font.

Each step is checked in the browser before moving on. Nothing is committed or pushed until you approve.

---

## 11. Colour rules in the app (as built)

- **Every main screen opens with a compact colour band** (`Band` / `PageHeader` in `src/components/parts.jsx`): a 3 px bottom border, a faint 24 px grid, a back button, and a 28 px title. Bands use light colours only, so ink text and the status bar stay readable: home, sign-up, checkout and the editor are **orange**; car, scan and setup are **yellow**; account and documents are **blue**; booking and receipts are **green**.
- **No square corners anywhere.** Headers, the tab bar and the editor's save bar are floating rounded cards (radius 22, 3 px outline, `--sh-6` hard shadow), the same as the content cards. Nothing runs edge to edge as a rectangle. The only full-screen colour is the welcome screen, which is the page itself.
- **Function first.** The floating stickers and drifting shape field were tried and removed: they cost space and said nothing. Decoration is limited to colour, borders, shadows and motion. The welcome screen keeps the mascot.
- **Home, top to bottom:** greeting with a one-line description of the page, and one plate with a dropdown (switch car, car details, add a vehicle) → **Set up your car** carousel (unanswered questions; disappears when done) → **Quick actions** → **Next up** (the most urgent item, large) → collapsed rows for **Coming up**, **Money**, **Documents** and **Road legal** (last). There is no account button in the header; Account lives in the tab bar.
- **Important things big, secondary things in dropdowns.** Secondary sections use `Disclosure` (parts.jsx): a card row with an icon, title and a one-line summary of what's inside, opening with a height animation. A section opens by itself only when something inside is overdue or due soon. The car page's groups (tickets, legal, payments, upkeep, tyres, bookings, documents, completed) all work this way.
- **Tab bar:** one sliding pill covers the icon and the label together, and changes colour per tab as it slides: Home orange, Scan notice blue, Account green.
- **Category colours** (`src/lib/theme.js`): tickets red, legal blue, payments purple, upkeep green, other yellow. These colour icon tiles and the dashboard's large tiles.
- **Urgency always wins:** overdue cards are red with white text, cards due within 14 days are yellow, and done cards are green. Urgency in lists is shown as a pill, not as coloured text.
- Shared classes (`f-btn`, `f-card`, `f-press`, `f-chip`, `f-list`, `f-row`, `f-pill`, `f-stamp`, `f-input`, `f-code`, `f-switch`, `f-check`, `f-dots`, `f-meter`, `f-sticker`, `f-glyphs`, `f-stack`) live in `src/index.css`. Use them rather than one-off styles.
- **Minimum sizes:** body text 16 px / 500, meta 14 px / 500 in `--ink-soft`, labels 12 px / 700. Icons are drawn at 2.5 stroke. Never use grey text lighter than `ink/60`.

## 12. Decisions (11 Dec 2026)

1. **Light mode only.** No dark mode for launch.
2. **The splash runs every time the app opens** (cold start), not once per session as on the website. It still skips under reduced motion.
3. **Clash Display licence:** confirmed fine to use in the store builds.
4. **Tab bar active state:** the orange sliding pill (§5), until decided otherwise.
5. Welcome screen copy: open.
