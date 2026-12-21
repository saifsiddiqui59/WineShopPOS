# SAKSH unified design system (DEV)

Principles: conversation first, progressive disclosure, original shop engine, visible safety/approval state. This is an original visual synthesis, not a copy of any brand's assets or design file.

- Linear influence: neutral low-contrast sidebar, compact conversation list, quiet navigation and restrained violet accent.
- Claude influence: generous reading width, flat assistant turns, subtle user bubbles, editable responses.
- ChatGPT/Cursor influence: blank initial canvas with one greeting and one command composer. No feature cards, dashboards, help paragraphs or provider diagnostics on the home screen. Operations open on request or via the searchable workspace menu; return to chat without destroying the shared cart.
- Stripe influence: financial surfaces, tabular numbers, restrained metric styling and semantic status colors.
- Shopify influence: clear, high-contrast checkout action and existing cashier-safe catalog/cart workflow.
- Light/dark uses the existing theme preference. No external font service or paid assets.
- All SAKSH layouts scoped to the DEV owner workspace; normal DEV owner screens receive only token/surface polish. Existing normal POS layout, permissions, transaction logic, approval and data handling remain unchanged. Alerts and subscription warnings stay visible.

Home and restored conversation default to chat, not billing. Scanner events in home open the billing workspace; inventory scans remain stock lookups. Bill drafts do not open the full POS until reviewed and applied. A retained active cart exposes a Resume bill control. Voice, AI tests and history options live in Settings.

Active chats use a top-aligned scrollable transcript and bottom composer; only empty chats are centered. Ordinary phrasing is normalized locally first. Unmatched requests automatically use the configured intent model, with a compact privacy notice. Approved read-only commands can open the existing workspace; transaction proposals still require review. No new model endpoints or paid fallback.

Optional magnetic-ink-inspired background: independently drawn SVG field contours with slow CSS motion, no external assets or API, idle home only, respects reduced motion and device-local off switch. Not the licensed getdesign.md Pro component.

Personalized welcome uses the current authenticated shop name (profile or access context); four lightweight suggested prompts use existing local commands. The previous translated SVG pattern is replaced with original, responsive canvas ink pools with independently changing contours and pointer influence; animation is capped at 24 fps, stops when hidden or unmounted, respects reduced motion, and is not the licensed Magnet Ink source.
