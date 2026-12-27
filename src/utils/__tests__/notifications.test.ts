import { describe, expect, it } from 'vitest';
import {
  buildDueReminderAlerts,
  buildUpcomingScheduledAlerts,
  sanitizeNtfyTopic,
} from '../notifications';
import type {
  BillItem,
  CalendarEvent,
  DebtRecord,
  NotificationPrefs,
  TaskItem,
} from '../../types/models';

describe('notifications engine', () => {
  const prefs: NotificationPrefs = {
    enabled: true,
    eventMinutesBefore: 30,
    notifyBillsDue: true,
    notifyUrgentTasks: true,
  };

  it('returns due alerts for imminent events, bills due today/tomorrow, and urgent tasks', () => {
    const now = new Date(2026, 11, 25, 15, 40, 0); // Dec 25, 2026 3:40 PM
    const events: CalendarEvent[] = [
      {
        id: 'e1',
        profileId: 'p1',
        title: 'Cita médica',
        date: '2026-12-25',
        time: '16:00',
        location: 'Clínica',
        color: '#4F46E5',
        needsConfirmation: false,
        createdAt: '2026-12-25',
        updatedAt: '2026-12-25',
      },
    ];
    const bills: BillItem[] = [
      {
        id: 'b1',
        profileId: 'p1',
        title: 'Agua',
        categoryId: 'servicios',
        expectedAmount: 68000,
        dueDate: '2026-12-26',
        monthKey: '2026-12',
        status: 'pending',
        recurring: true,
        needsConfirmation: false,
        createdAt: '2026-12-25',
        updatedAt: '2026-12-25',
      },
    ];
    const tasks: TaskItem[] = [
      {
        id: 't1',
        profileId: 'p1',
        title: 'Enviar informe',
        categoryId: 'trabajo',
        urgency: 'high',
        scheduledDate: '2026-12-25',
        completed: false,
        needsConfirmation: false,
        createdAt: '2026-12-25',
        updatedAt: '2026-12-25',
      },
    ];

    const due = buildDueReminderAlerts(prefs, events, bills, tasks, now, 'COP');
    expect(due.some((a) => a.title.includes('Cita médica'))).toBe(true);
    expect(due.some((a) => a.title.includes('Vence mañana: Agua'))).toBe(true);
    expect(due.some((a) => a.title.includes('Enviar informe'))).toBe(true);
  });

  it('returns empty alerts when disabled', () => {
    const due = buildDueReminderAlerts(
      { ...prefs, enabled: false },
      [],
      [],
      [],
      new Date(2026, 11, 25, 10, 0, 0),
      'COP'
    );
    expect(due).toEqual([]);
  });

  it('builds upcoming scheduled alerts within the next 72h sorted chronologically', () => {
    const now = new Date(2026, 11, 25, 10, 0, 0);
    const events: CalendarEvent[] = [
      {
        id: 'e-soon',
        profileId: 'p1',
        title: 'Llamada',
        date: '2026-12-25',
        time: '14:00',
        color: '#4F46E5',
        needsConfirmation: false,
        createdAt: '2026-12-25',
        updatedAt: '2026-12-25',
      },
      {
        id: 'e-far',
        profileId: 'p1',
        title: 'Muy lejana',
        date: '2027-01-10',
        time: '10:00',
        color: '#4F46E5',
        needsConfirmation: false,
        createdAt: '2026-12-25',
        updatedAt: '2026-12-25',
      },
    ];
    const bills: BillItem[] = [
      {
        id: 'b1',
        profileId: 'p1',
        title: 'Luz',
        categoryId: 'servicios',
        expectedAmount: 100000,
        dueDate: '2026-12-27',
        monthKey: '2026-12',
        status: 'pending',
        recurring: true,
        needsConfirmation: false,
        createdAt: '2026-12-25',
        updatedAt: '2026-12-25',
      },
    ];

    const sched = buildUpcomingScheduledAlerts(prefs, events, bills, [], now, 'COP');
    expect(sched.length).toBeGreaterThanOrEqual(2);
    expect(sched[0].title).toContain('Llamada');
    expect(sched.some((a) => a.title.includes('Muy lejana'))).toBe(false);
    expect(sched[0].triggerAt).toBeLessThanOrEqual(sched[1].triggerAt);
  });

  it('sanitizes ntfy topic names safely', () => {
    expect(sanitizeNtfyTopic(' flujo-ana@99! ')).toBe('flujo-ana99');
  });

  it('builds preventive reminders for debts (3 days before for i_owe, 1 day before, today, overdue)', () => {
    const now = new Date(2026, 11, 25, 10, 0, 0);
    const debts: DebtRecord[] = [
      {
        id: 'd-3d',
        profileId: 'p1',
        direction: 'i_owe',
        personName: 'Banco',
        initialAmount: 150_000,
        sinceDate: '2026-12-01',
        dueDate: '2026-12-28',
        payments: [],
        affectBalanceOnCreate: false,
        needsConfirmation: false,
        createdAt: '2026-12-01',
        updatedAt: '2026-12-01',
      },
      {
        id: 'd-tmr',
        profileId: 'p1',
        direction: 'owed_to_me',
        personName: 'María',
        initialAmount: 50_000,
        sinceDate: '2026-12-20',
        dueDate: '2026-12-26',
        payments: [],
        affectBalanceOnCreate: false,
        needsConfirmation: false,
        createdAt: '2026-12-20',
        updatedAt: '2026-12-20',
      },
    ];

    const due = buildDueReminderAlerts(prefs, [], [], [], now, 'COP', debts);
    expect(due.some((a) => a.title.includes('En 3 días vence deuda con Banco'))).toBe(true);
    expect(due.some((a) => a.title.includes('Mañana te paga María'))).toBe(true);

    const sched = buildUpcomingScheduledAlerts(prefs, [], [], [], now, 'COP', debts);
    expect(sched.some((a) => a.title.includes('Cobrar hoy a María'))).toBe(true);
    expect(sched.some((a) => a.title.includes('Pagar hoy a Banco'))).toBe(true);
  });
});
