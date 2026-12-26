---
name: qa-offline-multiperfil
description: Mobile-first Playwright QA checklist for Flujo — onboarding, Bandeja Rápida NLP routing, carryover triage, receipt compression vault, calendar layers & .ics export, two-profile isolation with PIN lock, and cold offline reload.
---

# QA Offline Multiperfil — Flujo

Run this verification suite against the built preview bundle (`npx vite preview --port 4173 --strictPort`) at mobile viewport `390×844` using Python Playwright.

## Mandatory Scenarios
1. **Onboarding (Profile 1)**: Create first profile with 4-digit PIN `1234` and sample data enabled; verify initial dashboard loads with zero console/page errors.
2. **Bandeja Rápida + Por confirmar**: Submit `"comprar comida de las perritas, pagar el agua y reunión el jueves a las 4 pm"`; assert 3 routed items appear with `Por confirmar` count incremented; test 1-tap confirm and 1-tap re-route.
3. **Organización & Carryover Triage**: Verify overdue sample task displays age badge (`>= 5 días`) and inline triage buttons (`Hacer hoy`, `Mañana`, `Próx. semana`, `Descartar`); test urgency & category filter chips and completing a task.
4. **Finanzas & Receipt Vault**: Verify `Saldo actual` vs `Saldo realmente libre`; pay a pending bill uploading a synthetic `2000×1500` PNG/JPEG receipt; assert `compressedSize < originalSize`, width `<= 1400`, receipt visible in **Bóveda de Comprobantes** with lightbox preview; test Wishlist `"Ya lo compré"` conversion and Goal contribution.
5. **Calendario, Layers & `.ics`**: Toggle both overlay switches (`Vencimientos de recibos` and `Tareas con fecha`); download an `.ics` file and verify it contains `BEGIN:VCALENDAR`, `BEGIN:VEVENT`, and `BEGIN:VALARM`.
6. **Multi-Profile Isolation & PIN Lock**: Create Profile 2 (dark mode, `terracota` accent, no sample data); verify Profile 1 tasks/finances do NOT leak into Profile 2; switch back to Profile 1; verify wrong PIN `9999` is rejected and right PIN `1234` unlocks intact Profile 1 state.
7. **Offline-First Cold Reload**: Wait for active Service Worker controller, switch context offline (`set_offline(True)`), reload the page, unlock PIN `1234`, and verify IndexedDB data renders cleanly with zero runtime errors.

## Visual Inspection
Capture screenshots at `390×844` for onboarding, tasks (light), quick capture live preview, finance vault, calendar, and Profile 2 (dark) and inspect every screenshot for clipping, overlap, horizontal scroll, or low contrast.
