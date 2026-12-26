---
name: finanzas-boveda-local
description: Financial calculation invariants, recurring bills, wishlist conversion, goal contributions, compressed receipt Blob vault in IndexedDB, and Web Crypto PIN/backup encryption for Flujo.
---

# Finanzas y Bóveda Local — Flujo

Follow these invariants whenever touching `src/engine/financeCalc.ts`, `src/utils/imageCompression.ts`, `src/utils/crypto.ts`, or `src/db/indexedDb.ts`.

## Accounting Invariants (Zero Double-Counting)
- For a given month `YYYY-MM`:
  - `totalIncome` = sum of `transactions` with `type === 'income'` in that month.
  - `totalExpenses` = sum of `transactions` with `type === 'expense'` in that month (this includes expenses created when bills are paid or wishlist items are bought).
  - `totalGoalContributions` = sum of `transactions` with `type === 'goal_contribution'` in that month.
  - `currentBalance` = `totalIncome - totalExpenses - totalGoalContributions`.
  - `pendingBillsTotal` = sum of `bills` in that month with `status === 'pending'`.
  - `freeBalance` = `currentBalance - pendingBillsTotal`.
- `computeFinanceBalance(scope, monthKey, transactions, bills, expenseCategories)` provides the Balance report for `'month'` or `'all'` scope: `totalPlus` (`income`), `expensesPaid` (`expense`, including paid bills once), `goalContributions`, `pendingBills`, `totalMinusReal`, `totalMinusWithPending`, `netRealBalance`, `netProjectedBalance`, `savingsRatePct`, `status` (`positive` | `tight` | `deficit`), plus sorted `expenseBreakdown` and `incomeBreakdown` by category.
- Paying a bill (`payBill`) atomically marks `bill.status = 'paid'`, stores `bill.paidAmount` / `bill.paidDate` / `bill.receiptId`, and creates ONE linked `expense` transaction (`linkedBillId`). Reverting (`unpayBill`) deletes that linked transaction and resets the bill to `'pending'`.
- Wishlist items NEVER subtract from balances until `"Ya lo compré"` is tapped, which marks the item `'purchased'` and logs one `expense` transaction.

## Receipt Compression & Vault Schema
- Compress receipt images client-side before storing in IndexedDB:
  - Decode via `createImageBitmap` (fallback to `HTMLImageElement`).
  - Scale proportionally so `max(width, height) <= 1400`.
  - Encode as `image/webp` at quality `0.78`; if browser produces `image/png` (unsupported WebP encoder), fall back to `image/jpeg` at quality `0.78`.
  - Persist `{ id, profileId, serviceName, monthKey, mimeType, width, height, originalSize, compressedSize, createdAt, blob }` in the `receipts` store indexed by `profileId`.
  - Always revoke object URLs created with `URL.createObjectURL` on unmount/close.

## Web Crypto Security & Backup Format
- 4-digit PINs: hash with `PBKDF2-SHA256` (100,000 iterations) and a random 16-byte per-profile salt. Store only `pinHash` and `pinSalt` (Base64) — never store plaintext PINs.
- Encrypted backup (`.flujo.json`): wrap serialized JSON in `{ format: 'flujo-encrypted-v1', salt, iv, ciphertext }` encrypted with `AES-256-GCM` using a key derived via `PBKDF2-SHA256` (100,000 iterations) from the user passphrase.
- Call `navigator.storage.persist?.()` on startup when supported and surface `navigator.storage.estimate?.()` inside Settings.
