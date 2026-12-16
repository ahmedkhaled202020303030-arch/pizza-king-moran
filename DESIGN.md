# CALVON OPERATIONS — DESIGN.md

> Product design system for CALVON OPERATIONS. This is an original CALVON adaptation, not a copy of any third-party brand.
> Inspiration references: VoltAgent/awesome-design-md — Lamborghini (true-black + gold luxury language) and Retool (dense, structured internal-tool layouts). Public analyses: https://getdesign.md/lamborghini/design-md and https://getdesign.md/retool/design-md. The referenced collection is MIT-licensed; individual brand analyses remain independent third-party work and are not endorsements.

## 1. Product character
CALVON is a premium operations platform, not a marketing landing page. The interface should feel quiet, precise, luxurious, and operationally fast. Use a black, graphite, and smoke-gray foundation with luminous gold as the signature accent. Preserve clear Arabic RTL hierarchy and prioritize readable data density over decoration.

## 2. Color tokens
- canvas: #08090B — app background
- canvas-raised: #101215 — deep section surface
- surface: #17191D — primary cards and panels
- surface-raised: #1D2025 — elevated cards, menus, dialogs
- surface-inset: #0D0F12 — fields and recessed regions
- gold: #D6B15B — primary brand accent
- gold-bright: #F2D58D — focus, selected, high-emphasis details
- gold-deep: #8C6A2E — pressed and subtle gold borders
- text-primary: #F5F2EA — main copy
- text-secondary: #C0BDB5 — supporting copy
- text-muted: #898B90 — metadata and timestamps
- line: rgba(214,177,91,.18) — subtle warm dividers
- line-strong: rgba(214,177,91,.38) — active outlines
- success: #27B879; warning: #E6A52F; danger: #D85A5A; info: #75A9D6

Gold is reserved for primary actions, selected navigation, key totals, focus rings, and important status indicators. Do not turn every icon or border gold.

## 3. Typography
- Arabic UI: IBM Plex Sans Arabic, with system sans-serif fallback.
- Latin/data: Inter or system sans-serif; use tabular numerals for money, IDs, and timestamps where available.
- Page title: 22–28px, weight 700.
- Section title: 16–19px, weight 700.
- Card title: 13–15px, weight 700.
- Body: 13–14px, line-height 1.65.
- Labels and metadata: 11–12px, line-height 1.45.
- Keep Arabic sentence case. Do not force uppercase styling on Arabic labels.

## 4. Surfaces and depth
- Use a restrained smoke atmosphere: soft radial gray glows behind the app shell and selected hero/dashboard regions; never place noisy textures behind dense text.
- Cards use graphite surfaces, a subtle 1px border, and soft black shadow. Distinguish hierarchy through surface tone before adding borders.
- Standard radius: 12px; compact data cards: 9px; dialogs: 16px.
- Avoid bright white panels, heavy gradients, thick gold outlines, and excessive glass blur.

## 5. Components
### Buttons
- Primary: restrained gold gradient (#E5C477 → #B98B3E), dark text, 40–46px high, 9–12px radius.
- Secondary: graphite surface, light text, subtle line border.
- Destructive: muted red; never gold.
- Compact actions: 30–36px high with clear touch target spacing.
- Provide visible hover, focus-visible, active, disabled, and loading states.

### Inputs
- Dark inset surface, readable light text, muted placeholder, subtle gray/gold border.
- Gold focus border and a soft focus ring. Keep labels visible above fields.
- Preserve native select, date, and file-input usability on Android.

### Cards and data tables
- Dashboard KPI cards may be larger; operational lists and order cards stay compact.
- Align monetary values and timestamps consistently; use tabular numerals.
- Tables should retain strong row separation, sticky headers only when helpful, and horizontal overflow on narrow screens rather than crushing values.
- Empty, loading, error, and stale-data states must be explicit.

### Navigation
- RTL-first. Active item uses a narrow gold marker and restrained tinted surface.
- Keep labels readable and controls reachable on small screens.
- Do not hide essential actions inside hover-only interactions.

### Maps and live status
- Keep the map itself visually neutral for geographic readability.
- Use distinct semantic marker colors for available, busy, unavailable, and stale; gold remains the brand accent, not a substitute for status meaning.
- Show last-update time and GPS accuracy. Distinguish a live location from an old cached position.

## 6. Layout and responsive rules
- Desktop: use a structured operations workspace with clear section grouping and efficient multi-column cards.
- Tablet: reduce columns without shrinking text below 12px.
- Mobile: one-column forms, compact two-column operational cards only when content remains legible, minimum 40px primary touch targets.
- Respect safe-area insets and Android standalone display.
- Keep dashboard spacious; keep repetitive lists dense.

## 7. Accessibility and interaction
- Maintain readable contrast, visible keyboard focus, and semantic button labels.
- Do not use color alone to communicate order or rep state; include text labels.
- Respect reduced-motion preferences. Use motion only for meaningful feedback (e.g. live GPS pulse).
- Avoid layout shifts when loading or updating realtime data.

## 8. Do / Don't
- DO use black, graphite, smoke-gray, and selective gold.
- DO use consistent spacing, compact cards, clear totals, and strong Arabic typography.
- DO preserve CALVON's own wordmark and visual identity.
- DON'T copy Lamborghini logos, proprietary fonts, vehicle imagery, or marketing layouts.
- DON'T copy Retool's bone/light palette or replace CALVON's gold with blue.
- DON'T use navy as a dominant surface, oversized decorative gradients, or gold on every element.
- DON'T trade readability or touch usability for density.

## 9. Implementation guidance
Apply these tokens to both management and delivery modes. Keep business logic, permissions, database queries, and map behavior unchanged during visual-only changes. Test login, role-based navigation, forms, order cards, dialogs, map markers, and PWA/mobile layout after UI changes.
