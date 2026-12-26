---
name: ui-pwa-fluidity
description: Mobile-first PWA UI/UX rules for Flujo — 390–480px layout, safe-area insets, docked Bandeja Rápida bar, 5 WCAG-AA palettes in light/dark mode, tabular numerals, reduced motion, and relative-path offline Service Worker.
---

# UI & PWA Fluidity — Flujo

Apply these rules whenever creating or editing UI components, styles, icons, manifest, or Service Worker files.

## Layout & Thumb-Zone Ergonomics
- Design mobile-first for `390×844` up to `480px` centered inside a subtle desktop frame (`max-w-[480px] mx-auto min-h-[100dvh]`). Never rely on hover-only actions.
- Respect iOS/Android safe areas using `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` on sticky headers, bottom sheets, docked quick capture bar, and bottom navigation.
- Primary navigation has exactly 3 tabs at the bottom: **Organización**, **Finanzas**, **Calendario**.
- Dock the universal **Bandeja Rápida** trigger pill directly above the bottom nav bar so it is always reachable with one thumb in every view.
- Keep tap targets at least `44×44px` (`min-h-[44px]`). Prevent horizontal overflow at `390px`.

## Visual Tokens & Accessibility
- Support 7 curated WCAG-AA accent palettes (`indigo`, `terracota`, `bosque`, `oceano`, `ciruela`, `rosado`, `grafito`) controlled via `data-accent` on `<html>`, each defined for both light and dark (`.dark` class) modes, with `--accent-overlay` and `--accent-bar` tokens for hero cards.
- Apply `font-variant-numeric: tabular-nums` (`tabular-nums`) to all currency amounts, dates, counters, and KPI percentages.
- Respect `prefers-reduced-motion: reduce` by disabling decorative animations and shortening transitions.
- Provide `aria-label` on icon-only buttons, explicit `role="dialog"` / `aria-modal="true"` on sheets/modals, and Escape-to-close keyboard support.

## GitHub Pages PWA & Offline Contract
- All URLs in `index.html`, `manifest.webmanifest`, and `sw.js` MUST be relative (`./...`), matching `base: './'` in `vite.config.ts`, so deployments under `https://<user>.github.io/<repo>/` work with zero 404s.
- Keep `sw.js` generated at build time (`writeBundle` hook) with a timestamped cache name, precaching every emitted asset in `dist/` (HTML, JS, CSS, manifest, icons). Use cache-first for static same-origin assets and network-first with `./index.html` fallback for navigation requests.
