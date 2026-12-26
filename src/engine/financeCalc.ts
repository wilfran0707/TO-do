import type {
  BillItem,
  ExpenseCategory,
  FinanceTransaction,
  SavingsGoal,
} from '../types/models';

export interface MonthlyFinanceSummary {
  monthKey: string;
  totalIncome: number;
  totalExpenses: number;
  totalGoalContributions: number;
  /** Actual cash left after recorded income, expenses, and goal transfers. */
  currentBalance: number;
  /** Pending bills/debts still unpaid in this month. */
  pendingBillsTotal: number;
  paidBillsTotal: number;
  /** Cash really available to spend = currentBalance - pendingBillsTotal. */
  freeBalance: number;
  pendingBillsCount: number;
  paidBillsCount: number;
  totalGoalsSaved: number;
  totalGoalsTarget: number;
}

export interface CategorySpendBreakdown {
  categoryId: string;
  name: string;
  emoji: string;
  color: string;
  total: number;
  count: number;
  percentOfTotal: number;
}

export interface FinanceBalanceReport {
  scope: 'month' | 'all';
  monthKey: string;
  totalPlus: number;
  incomeCount: number;
  expensesPaid: number;
  expensesCount: number;
  goalContributions: number;
  goalsCount: number;
  pendingBills: number;
  pendingBillsCount: number;
  /** expensesPaid + goalContributions (already excludes double-counting paid bills). */
  totalMinusReal: number;
  /** totalMinusReal + pendingBills. */
  totalMinusWithPending: number;
  /** totalPlus - totalMinusReal. */
  netRealBalance: number;
  /** totalPlus - totalMinusWithPending. */
  netProjectedBalance: number;
  savingsRatePct: number;
  status: 'positive' | 'tight' | 'deficit';
  expenseBreakdown: CategorySpendBreakdown[];
  incomeBreakdown: CategorySpendBreakdown[];
}

/**
 * Guarantees zero double-counting: paid bills record ONE linked expense transaction,
 * so only pending bills are subtracted when computing freeBalance from currentBalance.
 */
export function computeMonthlyFinanceSummary(
  monthKey: string,
  transactions: FinanceTransaction[],
  bills: BillItem[],
  goals: SavingsGoal[] = []
): MonthlyFinanceSummary {
  let totalIncome = 0;
  let totalExpenses = 0;
  let totalGoalContributions = 0;

  for (const tx of transactions) {
    if (tx.monthKey !== monthKey) continue;
    if (tx.type === 'income') totalIncome += tx.amount;
    else if (tx.type === 'expense') totalExpenses += tx.amount;
    else if (tx.type === 'goal_contribution') totalGoalContributions += tx.amount;
  }

  let pendingBillsTotal = 0;
  let paidBillsTotal = 0;
  let pendingBillsCount = 0;
  let paidBillsCount = 0;

  for (const bill of bills) {
    if (bill.monthKey !== monthKey) continue;
    if (bill.status === 'pending') {
      pendingBillsTotal += bill.expectedAmount;
      pendingBillsCount += 1;
    } else {
      paidBillsTotal += bill.paidAmount ?? bill.expectedAmount;
      paidBillsCount += 1;
    }
  }

  const currentBalance = totalIncome - totalExpenses - totalGoalContributions;
  const freeBalance = currentBalance - pendingBillsTotal;

  let totalGoalsSaved = 0;
  let totalGoalsTarget = 0;
  for (const g of goals) {
    totalGoalsSaved += g.savedAmount;
    totalGoalsTarget += g.targetAmount;
  }

  return {
    monthKey,
    totalIncome,
    totalExpenses,
    totalGoalContributions,
    currentBalance,
    pendingBillsTotal,
    paidBillsTotal,
    freeBalance,
    pendingBillsCount,
    paidBillsCount,
    totalGoalsSaved,
    totalGoalsTarget,
  };
}

function buildCategoryBreakdown(
  txs: FinanceTransaction[],
  grandTotal: number,
  categories: ExpenseCategory[],
  fallbackLabel: string,
  fallbackEmoji: string,
  fallbackColor: string
): CategorySpendBreakdown[] {
  const byCat = new Map<string, { total: number; count: number }>();
  for (const tx of txs) {
    const prev = byCat.get(tx.categoryId) ?? { total: 0, count: 0 };
    byCat.set(tx.categoryId, {
      total: prev.total + tx.amount,
      count: prev.count + 1,
    });
  }

  const rows: CategorySpendBreakdown[] = [];
  for (const [categoryId, agg] of byCat.entries()) {
    const cat = categories.find((c) => c.id === categoryId);
    rows.push({
      categoryId,
      name: cat?.name ?? fallbackLabel,
      emoji: cat?.emoji ?? fallbackEmoji,
      color: cat?.color ?? fallbackColor,
      total: agg.total,
      count: agg.count,
      percentOfTotal: grandTotal > 0 ? Math.round((agg.total / grandTotal) * 100) : 0,
    });
  }

  return rows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

/**
 * Full Balance breakdown for either the active month ('month') or accumulated history ('all').
 * Keeps paid bills strictly counted once via their linked expense transaction.
 */
export function computeFinanceBalance(
  scope: 'month' | 'all',
  monthKey: string,
  transactions: FinanceTransaction[],
  bills: BillItem[],
  expenseCategories: ExpenseCategory[]
): FinanceBalanceReport {
  const scopedTxs =
    scope === 'month' ? transactions.filter((t) => t.monthKey === monthKey) : transactions;
  const scopedBills =
    scope === 'month' ? bills.filter((b) => b.monthKey === monthKey) : bills;

  const incomeTxs: FinanceTransaction[] = [];
  const expenseTxs: FinanceTransaction[] = [];
  let totalPlus = 0;
  let expensesPaid = 0;
  let goalContributions = 0;
  let goalsCount = 0;

  for (const tx of scopedTxs) {
    if (tx.type === 'income') {
      totalPlus += tx.amount;
      incomeTxs.push(tx);
    } else if (tx.type === 'expense') {
      expensesPaid += tx.amount;
      expenseTxs.push(tx);
    } else if (tx.type === 'goal_contribution') {
      goalContributions += tx.amount;
      goalsCount += 1;
    }
  }

  let pendingBills = 0;
  let pendingBillsCount = 0;
  for (const bill of scopedBills) {
    if (bill.status === 'pending') {
      pendingBills += bill.expectedAmount;
      pendingBillsCount += 1;
    }
  }

  const totalMinusReal = expensesPaid + goalContributions;
  const totalMinusWithPending = totalMinusReal + pendingBills;
  const netRealBalance = totalPlus - totalMinusReal;
  const netProjectedBalance = totalPlus - totalMinusWithPending;

  const savingsRatePct =
    totalPlus > 0 ? Math.round((netProjectedBalance / totalPlus) * 100) : 0;

  let status: FinanceBalanceReport['status'] = 'positive';
  if (netProjectedBalance < 0) {
    status = 'deficit';
  } else if (totalPlus > 0 && netProjectedBalance / totalPlus < 0.15) {
    status = 'tight';
  }

  return {
    scope,
    monthKey,
    totalPlus,
    incomeCount: incomeTxs.length,
    expensesPaid,
    expensesCount: expenseTxs.length,
    goalContributions,
    goalsCount,
    pendingBills,
    pendingBillsCount,
    totalMinusReal,
    totalMinusWithPending,
    netRealBalance,
    netProjectedBalance,
    savingsRatePct,
    status,
    expenseBreakdown: buildCategoryBreakdown(
      expenseTxs,
      expensesPaid,
      expenseCategories,
      'Otros',
      '📦',
      '#64748B'
    ),
    incomeBreakdown: buildCategoryBreakdown(
      incomeTxs,
      totalPlus,
      expenseCategories,
      'Ingresos',
      '💰',
      '#15803D'
    ),
  };
}
