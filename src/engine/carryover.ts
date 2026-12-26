import type { TaskItem } from '../types/models';
import { diffDaysISO } from '../utils/dates';

export const OVERDUE_TRIAGE_THRESHOLD_DAYS = 5;

export interface AnnotatedTask {
  task: TaskItem;
  daysCarriedOver: number;
  carryLabel?: string;
  needsTriage: boolean;
}

export function annotateTaskCarryover(task: TaskItem, todayIso: string): AnnotatedTask {
  if (task.completed || task.discarded) {
    return { task, daysCarriedOver: 0, needsTriage: false };
  }
  const diff = diffDaysISO(task.scheduledDate, todayIso);
  if (diff <= 0) {
    return { task, daysCarriedOver: 0, needsTriage: false };
  }
  const carryLabel =
    diff === 1 ? 'Arrastrada de ayer' : `Pendiente hace ${diff} días`;
  return {
    task,
    daysCarriedOver: diff,
    carryLabel,
    needsTriage: diff >= OVERDUE_TRIAGE_THRESHOLD_DAYS,
  };
}

export interface PartitionedTasks {
  todayActive: AnnotatedTask[];
  upcoming: TaskItem[];
  completedToday: TaskItem[];
}

export function sortTodayTasks(items: AnnotatedTask[]): AnnotatedTask[] {
  return [...items].sort((a, b) => {
    // High urgency first
    if (a.task.urgency !== b.task.urgency) {
      return a.task.urgency === 'high' ? -1 : 1;
    }
    // Tasks needing triage next
    if (a.needsTriage !== b.needsTriage) {
      return a.needsTriage ? -1 : 1;
    }
    // Older carried-over tasks first
    if (a.daysCarriedOver !== b.daysCarriedOver) {
      return b.daysCarriedOver - a.daysCarriedOver;
    }
    return b.task.createdAt.localeCompare(a.task.createdAt);
  });
}

export function partitionTasksForToday(
  tasks: TaskItem[],
  todayIso: string
): PartitionedTasks {
  const todayActive: AnnotatedTask[] = [];
  const upcoming: TaskItem[] = [];
  const completedToday: TaskItem[] = [];

  for (const task of tasks) {
    if (task.discarded) continue;

    if (task.completed) {
      const doneDate = task.completedAt ? task.completedAt.slice(0, 10) : task.scheduledDate;
      if (doneDate === todayIso) {
        completedToday.push(task);
      }
      continue;
    }

    if (task.scheduledDate <= todayIso) {
      todayActive.push(annotateTaskCarryover(task, todayIso));
    } else {
      upcoming.push(task);
    }
  }

  upcoming.sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  completedToday.sort((a, b) =>
    (b.completedAt || '').localeCompare(a.completedAt || '')
  );

  return {
    todayActive: sortTodayTasks(todayActive),
    upcoming,
    completedToday,
  };
}
