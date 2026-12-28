import { describe, expect, it } from 'vitest';
import {
  classifyTransactionBadge,
  computeFinanceBalance,
  computeMonthlyFinanceSummary,
} from '../financeCalc';
import { DEFAULT_EXPENSE_CATEGORIES } from '../../data/defaults';
import type { BillItem, FinanceTransaction, SavingsGoal } from '../../types/models';

describe('financeCalc', () => {
  it('computes currentBalance and freeBalance with zero double-counting of paid bills', () => {
    const month = '2026-12';
    const txs: FinanceTransaction[] = [
      {
        id: 'tx1',
        profileId: 'p1',
        type: 'income',
        title: 'Sueldo',
        amount: 3_000_000,
        date: '2026-12-01',
        monthKey: month,
        categoryId: 'ingresos',
        needsConfirmation: false,
        createdAt: '2026-12-01',
      },
      {
        id: 'tx2',
        profileId: 'p1',
        type: 'expense',
        title: 'Pago recibo: Internet',
        amount: 100_000,
        date: '2026-12-05',
        monthKey: month,
        categoryId: 'servicios',
        linkedBillId: 'bPaid',
        needsConfirmation: false,
        createdAt: '2026-12-05',
      },
      {
        id: 'tx3',
        profileId: 'p1',
        type: 'goal_contribution',
        title: 'Abono meta',
        amount: 200_000,
        date: '2026-12-06',
        monthKey: month,
        categoryId: 'otros_fin',
        linkedGoalId: 'g1',
        needsConfirmation: false,
        createdAt: '2026-12-06',
      },
    ];

    const bills: BillItem[] = [
      {
        id: 'bPaid',
        profileId: 'p1',
        title: 'Internet',
        categoryId: 'servicios',
        expectedAmount: 100_000,
        paidAmount: 100_000,
        dueDate: '2026-12-05',
        monthKey: month,
        status: 'paid',
        recurring: true,
        linkedTransactionId: 'tx2',
        needsConfirmation: false,
        createdAt: '2026-12-01',
        updatedAt: '2026-12-05',
      },
      {
        id: 'bPending',
        profileId: 'p1',
        title: 'Agua',
        categoryId: 'servicios',
        expectedAmount: 80_000,
        dueDate: '2026-12-28',
        monthKey: month,
        status: 'pending',
        recurring: true,
        needsConfirmation: false,
        createdAt: '2026-12-01',
        updatedAt: '2026-12-01',
      },
    ];

    const goals: SavingsGoal[] = [
      {
        id: 'g1',
        profileId: 'p1',
        title: 'Viaje',
        emoji: '✈️',
        targetAmount: 1_000_000,
        savedAmount: 200_000,
        color: '#0369A1',
        createdAt: '2026-12-01',
        updatedAt: '2026-12-06',
      },
    ];

    const s = computeMonthlyFinanceSummary(month, txs, bills, goals);
    expect(s.totalIncome).toBe(3_000_000);
    expect(s.totalExpenses).toBe(100_000);
    expect(s.totalGoalContributions).toBe(200_000);
    // Paid bill is only counted once (via tx2)
    expect(s.currentBalance).toBe(2_700_000);
    expect(s.pendingBillsTotal).toBe(80_000);
    expect(s.freeBalance).toBe(2_620_000);
    expect(s.paidBillsCount).toBe(1);
    expect(s.pendingBillsCount).toBe(1);
  });

  it('computes month vs accumulated balance with category breakdown and no double-counting', () => {
    const txs: FinanceTransaction[] = [
      {
        id: 'inc-nov',
        profileId: 'p1',
        type: 'income',
        title: 'Sueldo Nov',
        amount: 2_000_000,
        date: '2026-11-01',
        monthKey: '2026-11',
        categoryId: 'ingresos',
        needsConfirmation: false,
        createdAt: '2026-11-01',
      },
      {
        id: 'exp-nov',
        profileId: 'p1',
        type: 'expense',
        title: 'Mercado Nov',
        amount: 500_000,
        date: '2026-11-05',
        monthKey: '2026-11',
        categoryId: 'alimentacion',
        needsConfirmation: false,
        createdAt: '2026-11-05',
      },
      {
        id: 'inc-dec',
        profileId: 'p1',
        type: 'income',
        title: 'Sueldo Dic',
        amount: 1_000_000,
        date: '2026-12-01',
        monthKey: '2026-12',
        categoryId: 'ingresos',
        needsConfirmation: false,
        createdAt: '2026-12-01',
      },
      {
        id: 'exp-dec-1',
        profileId: 'p1',
        type: 'expense',
        title: 'Pago recibo: Internet',
        amount: 100_000,
        date: '2026-12-02',
        monthKey: '2026-12',
        categoryId: 'servicios',
        linkedBillId: 'bill-paid',
        needsConfirmation: false,
        createdAt: '2026-12-02',
      },
      {
        id: 'exp-dec-2',
        profileId: 'p1',
        type: 'expense',
        title: 'Mercado Dic',
        amount: 300_000,
        date: '2026-12-04',
        monthKey: '2026-12',
        categoryId: 'alimentacion',
        needsConfirmation: false,
        createdAt: '2026-12-04',
      },
      {
        id: 'goal-dec',
        profileId: 'p1',
        type: 'goal_contribution',
        title: 'Abono meta',
        amount: 150_000,
        date: '2026-12-06',
        monthKey: '2026-12',
        categoryId: 'otros_fin',
        linkedGoalId: 'g1',
        needsConfirmation: false,
        createdAt: '2026-12-06',
      },
    ];

    const bills: BillItem[] = [
      {
        id: 'bill-paid',
        profileId: 'p1',
        title: 'Internet',
        categoryId: 'servicios',
        expectedAmount: 100_000,
        paidAmount: 100_000,
        dueDate: '2026-12-02',
        monthKey: '2026-12',
        status: 'paid',
        recurring: true,
        linkedTransactionId: 'exp-dec-1',
        needsConfirmation: false,
        createdAt: '2026-12-01',
        updatedAt: '2026-12-02',
      },
      {
        id: 'bill-pending',
        profileId: 'p1',
        title: 'Arriendo',
        categoryId: 'vivienda',
        expectedAmount: 250_000,
        dueDate: '2026-12-28',
        monthKey: '2026-12',
        status: 'pending',
        recurring: true,
        needsConfirmation: false,
        createdAt: '2026-12-01',
        updatedAt: '2026-12-01',
      },
    ];

    const monthRep = computeFinanceBalance(
      'month',
      '2026-12',
      txs,
      bills,
      DEFAULT_EXPENSE_CATEGORIES
    );
    expect(monthRep.totalPlus).toBe(1_000_000);
    expect(monthRep.expensesPaid).toBe(400_000);
    expect(monthRep.goalContributions).toBe(150_000);
    expect(monthRep.pendingBills).toBe(250_000);
    expect(monthRep.totalMinusReal).toBe(550_000);
    expect(monthRep.totalMinusWithPending).toBe(800_000);
    expect(monthRep.netRealBalance).toBe(450_000);
    expect(monthRep.netProjectedBalance).toBe(200_000);
    expect(monthRep.savingsRatePct).toBe(20);
    expect(monthRep.status).toBe('positive');
    expect(monthRep.expenseBreakdown.map((c) => [c.categoryId, c.total, c.percentOfTotal])).toEqual([
      ['alimentacion', 300_000, 75],
      ['servicios', 100_000, 25],
    ]);

    const allRep = computeFinanceBalance(
      'all',
      '2026-12',
      txs,
      bills,
      DEFAULT_EXPENSE_CATEGORIES
    );
    expect(allRep.totalPlus).toBe(3_000_000);
    expect(allRep.expensesPaid).toBe(900_000);
    expect(allRep.netProjectedBalance).toBe(1_700_000);
    expect(allRep.expenseBreakdown[0].categoryId).toBe('alimentacion');
    expect(allRep.expenseBreakdown[0].total).toBe(800_000);
  });

  it('flags deficit and tight statuses accurately', () => {
    const deficitRep = computeFinanceBalance(
      'month',
      '2026-12',
      [
        {
          id: 'inc-1',
          profileId: 'p1',
          type: 'income',
          title: 'Ingreso',
          amount: 500_000,
          date: '2026-12-01',
          monthKey: '2026-12',
          categoryId: 'ingresos',
          needsConfirmation: false,
          createdAt: '2026-12-01',
        },
        {
          id: 'exp-1',
          profileId: 'p1',
          type: 'expense',
          title: 'Compra grande',
          amount: 700_000,
          date: '2026-12-02',
          monthKey: '2026-12',
          categoryId: 'otros_fin',
          needsConfirmation: false,
          createdAt: '2026-12-02',
        },
      ],
      [],
      DEFAULT_EXPENSE_CATEGORIES
    );
    expect(deficitRep.netProjectedBalance).toBe(-200_000);
    expect(deficitRep.status).toBe('deficit');

    const tightRep = computeFinanceBalance(
      'month',
      '2026-12',
      [
        {
          id: 'inc-2',
          profileId: 'p1',
          type: 'income',
          title: 'Ingreso',
          amount: 1_000_000,
          date: '2026-12-01',
          monthKey: '2026-12',
          categoryId: 'ingresos',
          needsConfirmation: false,
          createdAt: '2026-12-01',
        },
        {
          id: 'exp-2',
          profileId: 'p1',
          type: 'expense',
          title: 'Gasto',
          amount: 900_000,
          date: '2026-12-02',
          monthKey: '2026-12',
          categoryId: 'otros_fin',
          needsConfirmation: false,
          createdAt: '2026-12-02',
        },
      ],
      [],
      DEFAULT_EXPENSE_CATEGORIES
    );
    expect(tightRep.netProjectedBalance).toBe(100_000);
    expect(tightRep.status).toBe('tight');
  });

  it('separates fixed expenses, variable expenses, loans granted, debt payments, and income sources', () => {
    const txs: FinanceTransaction[] = [
      {
        id: 'i-salary',
        profileId: 'p1',
        type: 'income',
        title: 'Sueldo',
        amount: 2_000_000,
        date: '2026-12-01',
        monthKey: '2026-12',
        categoryId: 'ingresos',
        needsConfirmation: false,
        createdAt: '2026-12-01',
      },
      {
        id: 'i-repay',
        profileId: 'p1',
        type: 'income',
        title: 'Abono de Sofía',
        amount: 50_000,
        date: '2026-12-05',
        monthKey: '2026-12',
        categoryId: 'ingresos',
        linkedDebtId: 'd1',
        linkedDebtPaymentId: 'dp1',
        needsConfirmation: false,
        createdAt: '2026-12-05',
      },
      {
        id: 'i-loan',
        profileId: 'p1',
        type: 'income',
        title: 'Préstamo recibido: Banco',
        amount: 300_000,
        date: '2026-12-06',
        monthKey: '2026-12',
        categoryId: 'ingresos',
        linkedDebtId: 'd2',
        needsConfirmation: false,
        createdAt: '2026-12-06',
      },
      {
        id: 'e-fixed',
        profileId: 'p1',
        type: 'expense',
        expenseKind: 'fixed',
        title: 'Pago gasto fijo: Internet',
        amount: 100_000,
        date: '2026-12-04',
        monthKey: '2026-12',
        categoryId: 'servicios',
        linkedBillId: 'b1',
        needsConfirmation: false,
        createdAt: '2026-12-04',
      },
      {
        id: 'e-var',
        profileId: 'p1',
        type: 'expense',
        expenseKind: 'variable',
        title: 'Ropa',
        amount: 80_000,
        date: '2026-12-08',
        monthKey: '2026-12',
        categoryId: 'otros_fin',
        needsConfirmation: false,
        createdAt: '2026-12-08',
      },
      {
        id: 'e-loan',
        profileId: 'p1',
        type: 'expense',
        title: 'Préstamo a Hernán',
        amount: 120_000,
        date: '2026-12-09',
        monthKey: '2026-12',
        categoryId: 'deudas',
        linkedDebtId: 'd3',
        needsConfirmation: false,
        createdAt: '2026-12-09',
      },
      {
        id: 'e-debt-pay',
        profileId: 'p1',
        type: 'expense',
        title: 'Abono a Carlos',
        amount: 40_000,
        date: '2026-12-10',
        monthKey: '2026-12',
        categoryId: 'deudas',
        linkedDebtId: 'd4',
        linkedDebtPaymentId: 'dp2',
        needsConfirmation: false,
        createdAt: '2026-12-10',
      },
    ];

    const rep = computeFinanceBalance('month', '2026-12', txs, [], DEFAULT_EXPENSE_CATEGORIES);
    expect(rep.fixedExpensesPaid).toBe(100_000);
    expect(rep.variableExpensesPaid).toBe(80_000);
    expect(rep.realExpensesPaid).toBe(180_000);
    expect(rep.loansGrantedTotal).toBe(120_000);
    expect(rep.debtPaymentsOutTotal).toBe(40_000);
    expect(rep.realExpenseBreakdown.map((c) => c.categoryId)).toEqual(['servicios', 'otros_fin']);
    expect(rep.incomeSources.regularIncomeTotal).toBe(2_000_000);
    expect(rep.incomeSources.debtRepaymentsInTotal).toBe(50_000);
    expect(rep.incomeSources.loansReceivedTotal).toBe(300_000);

    expect(classifyTransactionBadge(txs[1]).label).toBe('Abono recibido');
    expect(classifyTransactionBadge(txs[2]).label).toBe('Préstamo recibido');
    expect(classifyTransactionBadge(txs[5]).label).toBe('Préstamo otorgado');
    expect(classifyTransactionBadge(txs[6]).label).toBe('Abono a deuda');
  });
});
