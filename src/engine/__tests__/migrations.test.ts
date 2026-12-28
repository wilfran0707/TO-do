import { describe, expect, it } from 'vitest';
import {
  detectLikelyFixedExpense,
  inferExpenseKind,
  migrateProfileData,
} from '../migrations';
import { computeMonthlyFinanceSummary } from '../financeCalc';
import { createDefaultProfile } from '../../data/defaults';
import type { BillItem, FinanceTransaction, Profile } from '../../types/models';

describe('migrations (zero data loss)', () => {
  it('infers fixed vs variable expenses cleanly while keeping loans separate', () => {
    const billTx: FinanceTransaction = {
      id: 't1',
      profileId: 'p1',
      type: 'expense',
      title: 'Pago recibo: Internet',
      amount: 95_000,
      date: '2026-12-05',
      monthKey: '2026-12',
      categoryId: 'servicios',
      linkedBillId: 'b1',
      needsConfirmation: false,
      createdAt: '2026-12-05',
    };
    const looseTx: FinanceTransaction = {
      id: 't2',
      profileId: 'p1',
      type: 'expense',
      title: 'Ropa',
      amount: 120_000,
      date: '2026-12-08',
      monthKey: '2026-12',
      categoryId: 'otros_fin',
      needsConfirmation: false,
      createdAt: '2026-12-08',
    };
    const loanTx: FinanceTransaction = {
      id: 't3',
      profileId: 'p1',
      type: 'expense',
      title: 'Préstamo a María',
      amount: 50_000,
      date: '2026-12-09',
      monthKey: '2026-12',
      categoryId: 'deudas',
      linkedDebtId: 'd1',
      needsConfirmation: false,
      createdAt: '2026-12-09',
    };

    expect(inferExpenseKind(billTx)).toBe('fixed');
    expect(inferExpenseKind(looseTx)).toBe('variable');
    expect(inferExpenseKind(loanTx)).toBeUndefined();
  });

  it('migrates legacy data idempotently without duplicating records or altering freeBalance', () => {
    const legacyProfile: Profile = {
      ...createDefaultProfile({
        name: 'Ana',
        avatarEmoji: '🙂',
        accent: 'rosado',
        themeMode: 'light',
        startScreen: 'finance',
        currency: 'COP',
      }),
      calendarLayers: { showBills: true, showTasks: false },
      notifications: {
        enabled: true,
        eventMinutesBefore: 30,
        notifyBillsDue: true,
        notifyUrgentTasks: true,
      },
    };

    const legacyTxs: FinanceTransaction[] = [
      {
        id: 'inc-1',
        profileId: legacyProfile.id,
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
        id: 'exp-bill',
        profileId: legacyProfile.id,
        type: 'expense',
        title: 'Pago recibo: Gas',
        amount: 45_000,
        date: '2026-12-04',
        monthKey: '2026-12',
        categoryId: 'servicios',
        linkedBillId: 'b-gas',
        needsConfirmation: false,
        createdAt: '2026-12-04',
      },
      {
        id: 'exp-var',
        profileId: legacyProfile.id,
        type: 'expense',
        title: 'Salidas y antojos',
        amount: 80_000,
        date: '2026-12-06',
        monthKey: '2026-12',
        categoryId: 'alimentacion',
        needsConfirmation: false,
        createdAt: '2026-12-06',
      },
    ];

    const bills: BillItem[] = [
      {
        id: 'b-agua',
        profileId: legacyProfile.id,
        title: 'Agua',
        categoryId: 'servicios',
        expectedAmount: 65_000,
        dueDate: '2026-12-28',
        monthKey: '2026-12',
        status: 'pending',
        recurring: true,
        needsConfirmation: false,
        createdAt: '2026-12-01',
        updatedAt: '2026-12-01',
      },
    ];

    const before = computeMonthlyFinanceSummary('2026-12', legacyTxs, bills, []);
    const firstRun = migrateProfileData(legacyProfile, { transactions: legacyTxs });
    const after = computeMonthlyFinanceSummary('2026-12', firstRun.transactions, bills, []);

    expect(firstRun.changed).toBe(true);
    expect(firstRun.profileChanged).toBe(true);
    expect(firstRun.profile.calendarLayers.showDebts).toBe(true);
    expect(firstRun.profile.notifications?.notifyDebtsDue).toBe(true);
    expect(firstRun.transactions).toHaveLength(legacyTxs.length);
    expect(firstRun.updatedTransactions.map((t) => [t.id, t.expenseKind])).toEqual([
      ['exp-bill', 'fixed'],
      ['exp-var', 'variable'],
    ]);
    expect(after.freeBalance).toBe(before.freeBalance);

    // Second run must be a strict no-op
    const secondRun = migrateProfileData(firstRun.profile, {
      transactions: firstRun.transactions,
    });
    expect(secondRun.changed).toBe(false);
    expect(secondRun.updatedTransactions).toHaveLength(0);
  });

  it('detects classic recurring services and subscriptions for smart default', () => {
    expect(detectLikelyFixedExpense('Netflix mensual')).toBe(true);
    expect(detectLikelyFixedExpense('Gemini Pro')).toBe(true);
    expect(detectLikelyFixedExpense('Recibo del agua')).toBe(true);
    expect(detectLikelyFixedExpense('Plan celular')).toBe(true);
    expect(detectLikelyFixedExpense('Camisa nueva')).toBe(false);
    expect(detectLikelyFixedExpense('Helado con amigos')).toBe(false);
  });
});
