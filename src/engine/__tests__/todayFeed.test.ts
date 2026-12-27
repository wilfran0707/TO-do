import { describe, expect, it } from 'vitest';
import { buildUnifiedTodayFeed } from '../todayFeed';
import type { BillItem, CalendarEvent, DebtRecord, TaskItem } from '../../types/models';

describe('buildUnifiedTodayFeed', () => {
  const tasks: TaskItem[] = [
    {
      id: 't-today',
      profileId: 'p1',
      title: 'Comprar leche',
      categoryId: 'hogar',
      urgency: 'high',
      scheduledDate: '2026-12-25',
      completed: false,
      needsConfirmation: false,
      createdAt: '2026-12-25T08:00:00.000Z',
      updatedAt: '2026-12-25T08:00:00.000Z',
    },
    {
      id: 't-future',
      profileId: 'p1',
      title: 'Lavar carro',
      categoryId: 'hogar',
      urgency: 'high',
      scheduledDate: '2026-12-28',
      completed: false,
      needsConfirmation: false,
      createdAt: '2026-12-25T08:00:00.000Z',
      updatedAt: '2026-12-25T08:00:00.000Z',
    },
  ];

  const bills: BillItem[] = [
    {
      id: 'b-today',
      profileId: 'p1',
      title: 'Agua',
      categoryId: 'servicios',
      expectedAmount: 68000,
      dueDate: '2026-12-25',
      monthKey: '2026-12',
      status: 'pending',
      recurring: true,
      needsConfirmation: false,
      createdAt: '2026-12-25',
      updatedAt: '2026-12-25',
    },
    {
      id: 'b-overdue',
      profileId: 'p1',
      title: 'Gas',
      categoryId: 'servicios',
      expectedAmount: 42000,
      dueDate: '2026-12-23',
      monthKey: '2026-12',
      status: 'pending',
      recurring: true,
      needsConfirmation: false,
      createdAt: '2026-12-23',
      updatedAt: '2026-12-23',
    },
    {
      id: 'b-paid',
      profileId: 'p1',
      title: 'Internet',
      categoryId: 'servicios',
      expectedAmount: 95000,
      dueDate: '2026-12-25',
      monthKey: '2026-12',
      status: 'paid',
      recurring: true,
      needsConfirmation: false,
      createdAt: '2026-12-20',
      updatedAt: '2026-12-25',
    },
    {
      id: 'b-future',
      profileId: 'p1',
      title: 'Luz',
      categoryId: 'servicios',
      expectedAmount: 120000,
      dueDate: '2026-12-28',
      monthKey: '2026-12',
      status: 'pending',
      recurring: true,
      needsConfirmation: false,
      createdAt: '2026-12-25',
      updatedAt: '2026-12-25',
    },
  ];

  const events: CalendarEvent[] = [
    {
      id: 'e-today',
      profileId: 'p1',
      title: 'Reunión equipo',
      date: '2026-12-25',
      time: '17:00',
      color: '#4F46E5',
      needsConfirmation: false,
      createdAt: '2026-12-25',
      updatedAt: '2026-12-25',
    },
    {
      id: 'e-future',
      profileId: 'p1',
      title: 'Control médico',
      date: '2026-12-28',
      time: '10:00',
      color: '#4F46E5',
      needsConfirmation: false,
      createdAt: '2026-12-25',
      updatedAt: '2026-12-25',
    },
  ];

  it('shows today tasks, pending due/overdue bills, and today events while hiding paid bills and future items', () => {
    const feed = buildUnifiedTodayFeed(tasks, bills, events, '2026-12-25');

    expect(feed.todayTasks.map((t) => t.task.id)).toEqual(['t-today']);
    expect(feed.todayBills.map((b) => b.bill.id)).toEqual(['b-overdue', 'b-today']);
    expect(feed.todayBills[0].statusLabel).toBe('Vencido hace 2 días');
    expect(feed.todayBills[1].statusLabel).toBe('Vence hoy');
    expect(feed.todayEvents.map((e) => e.id)).toEqual(['e-today']);
    expect(feed.upcomingAll.map((u) => u.id)).toEqual(['e-future', 't-future', 'b-future']);
    expect(feed.totalTodayCount).toBe(4);
  });

  it('automatically moves future items into Hoy when their scheduled date arrives', () => {
    const feedDec28 = buildUnifiedTodayFeed(tasks, bills, events, '2026-12-28');

    expect(feedDec28.todayTasks.map((t) => t.task.id)).toContain('t-future');
    expect(feedDec28.todayBills.map((b) => b.bill.id)).toContain('b-future');
    expect(feedDec28.todayBills.find((b) => b.bill.id === 'b-future')?.statusLabel).toBe(
      'Vence hoy'
    );
    expect(feedDec28.todayEvents.map((e) => e.id)).toEqual(['e-future']);
    expect(feedDec28.upcomingAll).toHaveLength(0);
  });

  it('surfaces active debts due today/overdue in Hoy and future debts in upcomingAll', () => {
    const debts: DebtRecord[] = [
      {
        id: 'd-today',
        profileId: 'p1',
        direction: 'i_owe',
        personName: 'Carlos',
        initialAmount: 80_000,
        sinceDate: '2026-12-20',
        dueDate: '2026-12-25',
        payments: [],
        affectBalanceOnCreate: false,
        needsConfirmation: false,
        createdAt: '2026-12-20',
        updatedAt: '2026-12-20',
      },
      {
        id: 'd-future',
        profileId: 'p1',
        direction: 'owed_to_me',
        personName: 'María',
        initialAmount: 50_000,
        sinceDate: '2026-12-25',
        dueDate: '2026-12-30',
        payments: [],
        affectBalanceOnCreate: false,
        needsConfirmation: false,
        createdAt: '2026-12-25',
        updatedAt: '2026-12-25',
      },
      {
        id: 'd-paid',
        profileId: 'p1',
        direction: 'i_owe',
        personName: 'Banco',
        initialAmount: 100_000,
        sinceDate: '2026-12-01',
        dueDate: '2026-12-25',
        payments: [{ id: 'p1', amount: 100_000, date: '2026-12-24', createdAt: '2026-12-24' }],
        affectBalanceOnCreate: false,
        needsConfirmation: false,
        createdAt: '2026-12-01',
        updatedAt: '2026-12-24',
      },
    ];

    const feed = buildUnifiedTodayFeed(tasks, bills, events, '2026-12-25', debts);
    expect(feed.todayDebts.map((d) => d.debt.id)).toEqual(['d-today']);
    expect(feed.upcomingAll.some((u) => u.kind === 'debt' && u.id === 'd-future')).toBe(true);
    expect(feed.totalTodayCount).toBe(5);
  });
});
