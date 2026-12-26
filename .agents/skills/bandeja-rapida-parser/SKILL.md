---
name: bandeja-rapida-parser
description: Natural-language Spanish parser contract for Flujo's Bandeja Rápida — safe splitting, money/date/time/urgency extraction, module routing, custom keyword categories, and Por confirmar review state.
---

# Bandeja Rápida Parser — Flujo

Use this contract when editing or testing `src/engine/quickCaptureParser.ts` or `QuickCaptureSheet.tsx`.

## Splitting Grammar
1. Split multi-item phrases on newlines (`\n`), semicolons (`;`), sentence breaks (`. ` ignoring thousands separators like `45.000`, decimals like `12.50`, and `a.m.`/`p.m.`), commas (`, ` ignoring `1,500`), and Spanish connectors (` y `, ` e `, ` además `, ` también `).
2. Avoid breaking short noun pairs such as `"agua y luz"` AND keep repayment continuations together (`"mi tío me debía 50.000 y ya me los pagó"`, or object-pronoun continuations starting with `(?:ya )?me (?:lo|la|los|las) `).
3. Preserve exact amounts and times inside each chunk, and discard empty or punctuation-only fragments.
4. Example contract: `"comprar comida de las perritas, pagar el agua y reunión el jueves a las 4 pm"` MUST split into 3 distinct items:
   - `"Comprar comida de las perritas"` → `task` (category: Mascotas) or user-overridable
   - `"Pagar el agua"` → `bill` (expense category: Servicios)
   - `"Reunión"` → `event` (next Thursday, `16:00`)

## Extractors (Local Timezone Only)
- **Amount**: detect `$`, `COP`, `USD`, `MXN`, `EUR`, `k`/`mil`, and dot/comma thousands separators (e.g. `$45.000`, `45000`, `12,50`, `20 mil`). Remove attached preceding articles/prepositions (`los 100.000`, `por $45.000`, `de 50 mil`) and trailing stop-words (`los|las|el|la|un|una|unos|unas|por|de|en|a|con`) when cleaning the title.
- **Date**: support `anteayer`, `ayer`, `hoy`, `mañana`, `pasado mañana`, `en N días` / `dentro de N días`, Spanish weekdays (`lunes`..`domingo`), `DD/MM`, `DD/MM/YYYY`, and `"15 de enero"`. Always construct dates with `new Date(year, month - 1, day)` — never `new Date('YYYY-MM-DD')`.
- **Time**: support 12-hour (`4 pm`, `4:30 a.m.`, `9 de la mañana`, `8 de la noche`) and 24-hour (`16:00`, `08:30`) normalized to `HH:mm`.
- **Urgency**: detect `urgente`, `hoy sí o sí`, `hoy si o si`, `importante`, `prioridad`, `asap` → `'high'`.

## Routing, Directionality & Category Fallbacks
- Route order (direction-aware and tense-aware):
  1. **Income (`income`)** — unless guarded by an outgoing obligation (`me toca pagar`, `tengo que pagar`) or outgoing charge (`me costó`, `me cobraron`, `me debitaron`): explicit income nouns/verbs (`sueldo`, `nómina`, `quincena`, `cobré`, `recibí`, `reembolso`, `propina`, `vendí`, `gané`, `ingreso`) OR incoming `me`/`nos` + transfer/payment verb with optional adverbs/pronouns/auxiliaries (`me acaba de pagar`, `me pagó`, `me pagaron`, `ya me los pagó`, `me transfirió`, `me consignaron`, `me devolvió`, `me dio`, `me abonó`, `me depositó`, `me saldó`, etc.).
  2. **Wishlist (`wishlist`)**: `quiero comprar`, `me gustaría comprar`, `me gustaría tener`, `deseo comprar`, `algún día`, `para comprar después/luego`, `lista de deseos`.
  3. **Event (`event`)**: explicit time or `reunión`, `cita`, `entrega`, `llamada`, `cumpleaños`, `entrevista`, `consulta`, `clase`, `evento`, `cena con`.
  4. **Completed outgoing expense (`expense`)** (checked BEFORE pending bills): `me costó`, `me cobraron`, `me gasté`, `me debitaron`, `acabo de pagar/comprar`, `ya pagué`, `pagué`, `gasté`, `compré`, `transferí`, `consigné`, `le pagué/transferí/di/presté`, `almorcé`, `cené`, `tanqueé`.
  5. **Bill/obligation (`bill`)**: `me toca pagar`, `tengo que pagar`, infinitive `pagar`, `recibo`, `factura`, `arriendo`, `alquiler`, `deuda`, `cuota`, `tarjeta de crédito`, `servicios`, `le debo`, `debo a/el/la/un/una/$`.
  6. **Standalone amount** without `"comprar"` chore → `expense`.
  7. Default action → `task`.
- **Category fallbacks** (`pickDefaultCategoryForModule`): `income` → `ingresos` (never `servicios`); `bill` → `servicios`; `expense`/`wishlist` → `otros_fin` (`Otros`); `task`/`event` → `personal`.
- Every record created from Bandeja Rápida MUST carry `needsConfirmation: true` so it appears in **"Por confirmar"** until confirmed or moved with 1 tap.
