import type { ExpenseKind, FinanceTransaction, Profile } from '../types/models';

const LIKELY_FIXED_EXPENSE_RE =
  /\b(agua|luz|energia|gas|internet|wifi|netflix|gemini|spotify|youtube|icloud|chatgpt|disney|hbo|max|prime|amazon\s+prime|arriendo|alquiler|plan|celular|telefono|administracion|seguro|gimnasio|gym|suscripcion|cuota\s+mensual|acueducto|predial|hipoteca|colegio|pension)\b/;

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Infers safe default expense classification without duplicating records:
 * - Linked bill payments -> 'fixed'
 * - Debt/loan movements -> undefined (tracked in Deudas, never duplicated as variable expense)
 * - Standalone expenses -> 'variable'
 */
export function inferExpenseKind(tx: FinanceTransaction): ExpenseKind | undefined {
  if (tx.type !== 'expense') return undefined;
  if (tx.expenseKind === 'fixed' || tx.expenseKind === 'variable') return tx.expenseKind;
  if (tx.linkedBillId) return 'fixed';
  if (tx.linkedDebtId) return undefined;
  return 'variable';
}

/**
 * Suggests 'fixed' when the user enters a classic utility or monthly subscription name.
 */
export function detectLikelyFixedExpense(title: string): boolean {
  const norm = stripAccents(title);
  if (!norm.trim()) return false;
  return LIKELY_FIXED_EXPENSE_RE.test(norm);
}

export interface MigrationResult {
  profile: Profile;
  profileChanged: boolean;
  transactions: FinanceTransaction[];
  updatedTransactions: FinanceTransaction[];
  changed: boolean;
}

/**
 * Pure, idempotent, zero-data-loss migration executed on profile load and backup import.
 * Preserves every existing ID, amount, date, linked bill/receipt/debt/goal, PIN, and preference.
 */
export function migrateProfileData(
  profile: Profile,
  bundle: { transactions: FinanceTransaction[] }
): MigrationResult {
  let profileChanged = false;
  let nextProfile = profile;

  const currentLayers = profile.calendarLayers ?? { showBills: false, showTasks: false };
  if (currentLayers.showDebts === undefined) {
    nextProfile = {
      ...nextProfile,
      calendarLayers: { ...currentLayers, showDebts: true },
    };
    profileChanged = true;
  }

  if (nextProfile.notifications && nextProfile.notifications.notifyDebtsDue === undefined) {
    nextProfile = {
      ...nextProfile,
      notifications: { ...nextProfile.notifications, notifyDebtsDue: true },
    };
    profileChanged = true;
  }

  const updatedTransactions: FinanceTransaction[] = [];
  const nextTransactions = (bundle.transactions || []).map((tx) => {
    if (tx.type !== 'expense') return tx;
    const inferred = inferExpenseKind(tx);
    if (inferred !== undefined && tx.expenseKind !== inferred) {
      const migratedTx: FinanceTransaction = { ...tx, expenseKind: inferred };
      updatedTransactions.push(migratedTx);
      return migratedTx;
    }
    return tx;
  });

  return {
    profile: nextProfile,
    profileChanged,
    transactions: nextTransactions,
    updatedTransactions,
    changed: profileChanged || updatedTransactions.length > 0,
  };
}
