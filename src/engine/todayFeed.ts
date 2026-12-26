import type { BillItem, CalendarEvent, TaskItem } from '../types/models';
import { diffDaysISO } from '../utils/dates';
import { partitionTasksForToday, type AnnotatedTask } from './carryover';

export interface TodayBillEntry {
  bill: BillItem;
  daysOverdue: number;
  statusLabel: string;
}

export interface UpcomingUnifiedItem {
  kind: 'task' | 'bill' | 'event';
  id: string;
  title: string;
  date: string;
  time?: string;
  amount?: number;
  categoryId?: string;
  task?: TaskItem;
  bill?: BillItem;
  event?: CalendarEvent;
}

export interface UnifiedTodayFeed {
  todayTasks: AnnotatedTask[];
  todayBills: TodayBillEntry[];
  todayEvents: CalendarEvent[];
  upcomingAll: UpcomingUnifiedItem[];
  completedToday: TaskItem[];
  totalTodayCount: number;
}

/**
 * Unifies everything programmed for today (tasks, pending bills due today/overdue,
 * and today's calendar events) into one daily view. Anything scheduled for a future
 * date stays in `upcomingAll` and automatically appears in `Hoy` when its day arrives.
 */
export function buildUnifiedTodayFeed(
  tasks: TaskItem[],
  bills: BillItem[],
  events: CalendarEvent[],
  todayIso: string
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

  const upcomingTasks: UpcomingUnifiedItem[] = partitioned.upcoming.map((task) => ({
    kind: 'task',
    id: task.id,
    title: task.title,
    date: task.scheduledDate,
    categoryId: task.categoryId,
    task,
  }));

  const upcomingAll = [...upcomingTasks, ...upcomingBills, ...upcomingEvents].sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    return (a.time || '99:99').localeCompare(b.time || '99:99');
  });

  return {
    todayTasks: partitioned.todayActive,
    todayBills,
    todayEvents,
    upcomingAll,
    completedToday: partitioned.completedToday,
    totalTodayCount: partitioned.todayActive.length + todayBills.length + todayEvents.length,
  };
}
