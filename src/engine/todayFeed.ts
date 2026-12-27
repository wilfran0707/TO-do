import type { BillItem, CalendarEvent, DebtDirection, DebtRecord, TaskItem } from '../types/models';
import { diffDaysISO } from '../utils/dates';
import { partitionTasksForToday, type AnnotatedTask } from './carryover';
import { computeDebtMetrics, type DebtMetrics } from './debtsEngine';

export interface TodayBillEntry {
  bill: BillItem;
  daysOverdue: number;
  statusLabel: string;
}

export interface TodayDebtEntry {
  debt: DebtRecord;
  metrics: DebtMetrics;
  statusLabel: string;
}

export interface UpcomingUnifiedItem {
  kind: 'task' | 'bill' | 'event' | 'debt';
  id: string;
  title: string;
  date: string;
  time?: string;
  amount?: number;
  categoryId?: string;
  task?: TaskItem;
  bill?: BillItem;
  event?: CalendarEvent;
  debt?: DebtRecord;
  debtDirection?: DebtDirection;
}

export interface UnifiedTodayFeed {
  todayTasks: AnnotatedTask[];
  todayBills: TodayBillEntry[];
  todayEvents: CalendarEvent[];
  todayDebts: TodayDebtEntry[];
  upcomingAll: UpcomingUnifiedItem[];
  completedToday: TaskItem[];
  totalTodayCount: number;
}

/**
 * Unifies everything programmed for today (tasks, pending bills due today/overdue,
 * today's calendar events, and active debts with due/cutoff date today or overdue)
 * into one daily view. Future items stay in `upcomingAll` until their day arrives.
 */
export function buildUnifiedTodayFeed(
  tasks: TaskItem[],
  bills: BillItem[],
  events: CalendarEvent[],
  todayIso: string,
  debts: DebtRecord[] = []
): UnifiedTodayFeed {
  const partitioned = partitionTasksForToday(tasks, todayIso);

  const todayBills: TodayBillEntry[] = [];
  const upcomingBills: UpcomingUnifiedItem[] = [];

  for (const bill of bills) {
    if (bill.status !== 'pending') continue;
    if (bill.dueDate <= todayIso) {
      const daysOverdue = Math.max(0, diffDaysISO(bill.dueDate, todayIso));
      const statusLabel =
        daysOverdue === 0
          ? 'Vence hoy'
          : daysOverdue === 1
            ? 'Vencido hace 1 día'
            : `Vencido hace ${daysOverdue} días`;
      todayBills.push({ bill, daysOverdue, statusLabel });
    } else {
      upcomingBills.push({
        kind: 'bill',
        id: bill.id,
        title: bill.title,
        date: bill.dueDate,
        amount: bill.expectedAmount,
        categoryId: bill.categoryId,
        bill,
      });
    }
  }

  todayBills.sort((a, b) => b.daysOverdue - a.daysOverdue || a.bill.title.localeCompare(b.bill.title));

  const todayEvents: CalendarEvent[] = [];
  const upcomingEvents: UpcomingUnifiedItem[] = [];

  for (const ev of events) {
    if (ev.date === todayIso) {
      todayEvents.push(ev);
    } else if (ev.date > todayIso) {
      upcomingEvents.push({
        kind: 'event',
        id: ev.id,
        title: ev.title,
        date: ev.date,
        time: ev.time,
        event: ev,
      });
    }
  }

  todayEvents.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));

  const todayDebts: TodayDebtEntry[] = [];
  const upcomingDebts: UpcomingUnifiedItem[] = [];

  for (const debt of debts) {
    const metrics = computeDebtMetrics(debt, todayIso);
    if (metrics.status === 'paid' || !metrics.effectiveDueDate) continue;
    if (metrics.effectiveDueDate <= todayIso) {
      const daysOverdue = Math.max(0, diffDaysISO(metrics.effectiveDueDate, todayIso));
      const statusLabel =
        daysOverdue === 0
          ? debt.direction === 'owed_to_me'
            ? 'Cobrar hoy'
            : 'Vence hoy'
          : daysOverdue === 1
            ? 'Vencida hace 1 día'
            : `Vencida hace ${daysOverdue} días`;
      todayDebts.push({ debt, metrics, statusLabel });
    } else {
      upcomingDebts.push({
        kind: 'debt',
        id: debt.id,
        title:
          debt.direction === 'owed_to_me'
            ? `Cobrar a ${debt.personName}`
            : `Pagar a ${debt.personName}`,
        date: metrics.effectiveDueDate,
        amount: metrics.remainingAmount,
        debt,
        debtDirection: debt.direction,
      });
    }
  }

  todayDebts.sort((a, b) => {
    const aDue = a.metrics.effectiveDueDate ?? '';
    const bDue = b.metrics.effectiveDueDate ?? '';
    if (aDue !== bDue) return aDue.localeCompare(bDue);
    return b.metrics.remainingAmount - a.metrics.remainingAmount;
  });

  const upcomingTasks: UpcomingUnifiedItem[] = partitioned.upcoming.map((task) => ({
    kind: 'task',
    id: task.id,
    title: task.title,
    date: task.scheduledDate,
    categoryId: task.categoryId,
    task,
  }));

  const upcomingAll = [...upcomingTasks, ...upcomingBills, ...upcomingEvents, ...upcomingDebts].sort(
    (a, b) => {
      const byDate = a.date.localeCompare(b.date);
      if (byDate !== 0) return byDate;
      return (a.time || '99:99').localeCompare(b.time || '99:99');
    }
  );

  return {
    todayTasks: partitioned.todayActive,
    todayBills,
    todayEvents,
    todayDebts,
    upcomingAll,
    completedToday: partitioned.completedToday,
    totalTodayCount:
      partitioned.todayActive.length +
      todayBills.length +
      todayEvents.length +
      todayDebts.length,
  };
}
