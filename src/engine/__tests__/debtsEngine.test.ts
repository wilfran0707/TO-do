import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppDebtUrl,
  computeDebtMetrics,
  filterAndSortDebts,
  formatElapsedLabel,
  normalizePersonKey,
  resolveEffectiveDueDate,
  summarizeDebtsByDirection,
} from '../debtsEngine';
import type { DebtRecord } from '../../types/models';

const baseDebt = (overrides: Partial<DebtRecord>): DebtRecord => ({
  id: 'd1',
  profileId: 'p1',
  direction: 'owed_to_me',
  personName: 'María',
  initialAmount: 100_000,
  sinceDate: '2026-12-20',
  payments: [],
  affectBalanceOnCreate: false,
  needsConfirmation: false,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  ...overrides,
});

describe('debtsEngine', () => {
  it('computes elapsed days, months, and years accurately', () => {
    expect(formatElapsedLabel('2026-12-25', '2026-12-25').elapsedLabel).toBe('Desde hoy');
    expect(formatElapsedLabel('2026-12-24', '2026-12-25').elapsedLabel).toBe('Hace 1 día');
    expect(formatElapsedLabel('2026-12-20', '2026-12-25').elapsedLabel).toBe('Hace 5 días');
    expect(formatElapsedLabel('2026-10-25', '2026-12-25').elapsedLabel).toBe('Hace 2 meses');
    expect(formatElapsedLabel('2026-11-20', '2026-12-25').elapsedLabel).toBe('Hace 1 mes y 5 días');
    expect(formatElapsedLabel('2025-10-25', '2026-12-25').elapsedLabel).toBe('Hace 1 año y 2 meses');
  });

  it('computes pending, partial, overdue, and paid statuses with remaining balance and installments', () => {
    const pending = baseDebt({ dueDate: '2026-12-30' });
    expect(computeDebtMetrics(pending, '2026-12-25')).toMatchObject({
      status: 'pending',
      paidTotal: 0,
      remainingAmount: 100_000,
      progressPct: 0,
    });

    const partial = baseDebt({
      dueDate: '2026-12-30',
      payments: [{ id: 'p1', amount: 40_000, date: '2026-12-22', createdAt: '2026-12-22T10:00:00Z' }],
    });
    expect(computeDebtMetrics(partial, '2026-12-25')).toMatchObject({
      status: 'partial',
      paidTotal: 40_000,
      remainingAmount: 60_000,
      progressPct: 40,
    });

    const overdue = baseDebt({
      dueDate: '2026-12-20',
      payments: [{ id: 'p1', amount: 25_000, date: '2026-12-19', createdAt: '2026-12-19T10:00:00Z' }],
    });
    expect(computeDebtMetrics(overdue, '2026-12-25').status).toBe('overdue');

    const paid = baseDebt({
      direction: 'i_owe',
      totalInstallments: 4,
      payments: [
        { id: 'p1', amount: 50_000, date: '2026-12-21', installmentsCount: 2, createdAt: '2026-12-21T10:00:00Z' },
        { id: 'p2', amount: 50_000, date: '2026-12-24', installmentsCount: 2, createdAt: '2026-12-24T10:00:00Z' },
      ],
    });
    expect(computeDebtMetrics(paid, '2026-12-25')).toMatchObject({
      status: 'paid',
      remainingAmount: 0,
      progressPct: 100,
      installmentsPaid: 4,
      installmentsRemaining: 0,
    });
  });

  it('resolves monthly cutoffDay and advances to next month once a payment exists this month', () => {
    const unpaidCutoff = baseDebt({
      direction: 'i_owe',
      cutoffDay: 15,
      sinceDate: '2026-11-15',
      payments: [],
    });
    expect(resolveEffectiveDueDate(unpaidCutoff, '2026-12-10')).toBe('2026-12-15');

    const paidThisMonthCutoff = baseDebt({
      direction: 'i_owe',
      cutoffDay: 15,
      sinceDate: '2026-11-15',
      payments: [{ id: 'p1', amount: 20_000, date: '2026-12-10', createdAt: '2026-12-10T10:00:00Z' }],
    });
    expect(resolveEffectiveDueDate(paidThisMonthCutoff, '2026-12-20')).toBe('2027-01-15');
  });

  it('groups active debts by person case/accent-insensitively and sums remaining totals', () => {
    const debts: DebtRecord[] = [
      baseDebt({ id: 'd1', personName: 'María', initialAmount: 50_000 }),
      baseDebt({
        id: 'd2',
        personName: 'maria ',
        initialAmount: 40_000,
        payments: [{ id: 'p1', amount: 10_000, date: '2026-12-22', createdAt: '2026-12-22T10:00:00Z' }],
      }),
      baseDebt({ id: 'd3', personName: 'Juan', initialAmount: 20_000 }),
      baseDebt({
        id: 'd4',
        personName: 'María',
        initialAmount: 30_000,
        payments: [{ id: 'p2', amount: 30_000, date: '2026-12-23', createdAt: '2026-12-23T10:00:00Z' }],
      }),
    ];

    const summary = summarizeDebtsByDirection(debts, 'owed_to_me', '2026-12-25');
    expect(summary.totalActiveAmount).toBe(100_000);
    expect(summary.activeCount).toBe(3);
    expect(summary.paidCount).toBe(1);
    expect(summary.personGroups).toHaveLength(2);
    expect(summary.personGroups[0].displayName).toBe('María');
    expect(summary.personGroups[0].totalRemaining).toBe(80_000);
    expect(summary.personGroups[0].activeCount).toBe(2);
  });

  it('filters by search/status/priority and sorts by soonest_due, oldest, and largest', () => {
    const list: DebtRecord[] = [
      baseDebt({ id: 'a', direction: 'i_owe', personName: 'Banco', reason: 'Tarjeta', initialAmount: 500_000, sinceDate: '2026-12-10', dueDate: '2027-01-10', priority: 'high' }),
      baseDebt({ id: 'b', direction: 'i_owe', personName: 'Carlos', reason: 'Almuerzo', initialAmount: 80_000, sinceDate: '2026-12-01', dueDate: '2026-12-27', priority: 'low' }),
      baseDebt({ id: 'c', direction: 'i_owe', personName: 'Tienda', reason: 'Fiado', initialAmount: 120_000, sinceDate: '2026-12-15', priority: 'medium' }),
    ];
    const enriched = list.map((debt) => ({
      debt,
      metrics: computeDebtMetrics(debt, '2026-12-25'),
      personKey: normalizePersonKey(debt.personName),
    }));

    expect(
      filterAndSortDebts(enriched, { search: '', statusFilter: 'all', sortBy: 'soonest_due' }).map((i) => i.debt.id)
    ).toEqual(['b', 'a', 'c']);
    expect(
      filterAndSortDebts(enriched, { search: '', statusFilter: 'all', sortBy: 'oldest' }).map((i) => i.debt.id)
    ).toEqual(['b', 'a', 'c']);
    expect(
      filterAndSortDebts(enriched, { search: '', statusFilter: 'all', sortBy: 'largest' }).map((i) => i.debt.id)
    ).toEqual(['a', 'c', 'b']);
    expect(
      filterAndSortDebts(enriched, { search: 'almuerzo', statusFilter: 'all', sortBy: 'oldest' }).map((i) => i.debt.id)
    ).toEqual(['b']);
    expect(
      filterAndSortDebts(enriched, { search: '', statusFilter: 'all', priorityFilter: 'high', sortBy: 'oldest' }).map((i) => i.debt.id)
    ).toEqual(['a']);
  });

  it('builds valid WhatsApp links with pre-filled messages for owed_to_me and i_owe', () => {
    const owed = baseDebt({ personName: 'María', whatsappPhone: '300 123 4567', initialAmount: 50_000, reason: 'Un pedido' });
    const owedUrl = buildWhatsAppDebtUrl(owed, computeDebtMetrics(owed, '2026-12-25'), 'COP');
    expect(owedUrl.startsWith('https://wa.me/573001234567?text=')).toBe(true);
    expect(decodeURIComponent(owedUrl)).toContain('María');
    expect(decodeURIComponent(owedUrl)).toContain('50.000');
    expect(decodeURIComponent(owedUrl)).toContain('Un pedido');

    const iOwe = baseDebt({
      direction: 'i_owe',
      personName: 'Carlos',
      initialAmount: 80_000,
      payments: [{ id: 'p1', amount: 30_000, date: '2026-12-25', createdAt: '2026-12-25T10:00:00Z' }],
    });
    const iOweUrl = buildWhatsAppDebtUrl(iOwe, computeDebtMetrics(iOwe, '2026-12-25'), 'COP', 30_000);
    expect(iOweUrl.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(iOweUrl)).toContain('30.000');
    expect(decodeURIComponent(iOweUrl)).toContain('50.000');
  });
});
