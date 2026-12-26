# Flujo — Tareas, Finanzas y Agenda

PWA *offline-first* y *mobile-first* diseñada para correr 100 % estática en **GitHub Pages**, sin servidor ni base de datos externa.

**URL de GitHub Pages:** https://wilfran0707.github.io/TO-do/

## Qué incluye
- **Bandeja Rápida:** escribe en lenguaje natural y el asistente separa y organiza tus pendientes, gastos, ingresos recibidos, recibos, deseos y eventos (con vista previa editable en vivo, dictado por voz cuando el navegador lo soporta y bandeja *Por confirmar*).
- **Organización:** vista *Hoy*, filtros por urgencia y categorías propias, arrastre automático y triage para tareas con ≥ 5 días pendientes.
- **Finanzas y Bóveda de Comprobantes:**
  - *Resumen* (*Saldo realmente libre* vs *Saldo actual*) y edición de cualquier movimiento (con botones `÷10` / `×10`).
  - *Balance* mensual y acumulado (*Lo que suma `+`*, *Lo que resta `−`* y desglose por categoría).
  - *Pagos* recurrentes con compresión automática de fotos en el navegador y archivo local en IndexedDB.
  - *Deseos* y *Metas* financieras.
- **Calendario y Agenda:** vista mensual con capas opcionales (vencimientos de recibos y tareas con fecha) y exportación `.ics` con alertas nativas.
- **Multiperfil local:** perfiles aislados en IndexedDB, 7 paletas en modo claro/oscuro/sistema (incluyendo *Rosado* y *Negro y gris*), PIN opcional de 4 dígitos (PBKDF2-SHA256) y respaldos `.flujo.json` (opcionalmente cifrados con AES-256-GCM).

## Instalar en celular
- **iPhone (Safari):** abre la URL → **Compartir** → **Agregar a pantalla de inicio**.
- **Android (Chrome):** abre la URL → menú **⋮** → **Instalar app**.

## Desarrollo local
```bash
npm install
npm run dev
```

## Verificación y build
```bash
npm run typecheck
npm test
npm run build
```

## Despliegue en GitHub Pages
El workflow [.github/workflows/deploy.yml](.github/workflows/deploy.yml) ejecuta `typecheck`, `test`, `build` y publica `./dist` automáticamente en cada push a `main`.
En GitHub solo debes activar **Settings → Pages → Build and deployment → Source: GitHub Actions**.
