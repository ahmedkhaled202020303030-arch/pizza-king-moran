# CALVON Arctic Blue — Design System

Original CALVON visual system inspired by clarity and information-density principles in VoltAgent/awesome-design-md; not a copy of another brand.

## Identity
Modern enterprise operations software; Arabic-first RTL; IBM Plex Sans Arabic with system fallback. Signature palette is Arctic Blue, midnight navy, ice blue and cool silver. Both dark and light themes are switchable and remembered locally.

## Palette
- Midnight canvas #081220; deep surface #152032; elevated surface #1E3A57.
- Primary blue #4D9DFF; ice blue #A8D8FF; snow #F2F7FF.
- Light canvas #EAF1F8; light surface #FFFFFF; light text #17283D.
- Muted #8495A9; success #28A879; warning #E5A33B; danger #D65B66.

## Components
Blue primary actions with white text; slate secondary actions; red destructive actions. Cards use 12–16px radii and subtle cool borders. Inputs use recessed navy in dark mode and near-white in light mode, with blue focus rings. Keep operational cards compact, money and timestamps aligned, and status labels explicit. Navigation is RTL with a restrained blue active state. Maps retain neutral geography and semantic status colors.

## Theme behavior
Default dark on first visit. Header toggle switches dark/light and persists preference in localStorage, scoped per application. Light mode must preserve contrast in forms, tables, dialogs, menus, charts and login screens. Respect reduced motion and mobile safe areas.

## Principles
Use blue selectively for actions, focus, selection and key metrics. Keep dashboard hierarchy clear and operational lists dense. Preserve CALVON identity and all existing business logic. Do not retain gold/orange as primary accents, make every border blue, or alter permissions, queries, workflows or calculations during visual updates. Test login, role navigation, mobile layout, forms, maps and both themes.
