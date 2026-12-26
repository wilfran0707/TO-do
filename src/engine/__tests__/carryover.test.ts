import { describe, expect, it } from 'vitest';
import { annotateTaskCarryover, partitionTasksForToday } from '../carryover';
import type { TaskItem } from '../../types/models';

function mkTask(overrides: Partial<TaskItem>): TaskItem {
  return {
    id: overrides.id ?? 't1',
    profileId: 'p1',
    title: overrides.title ?? 'Tarea',
    categoryId: 'hogar',
    urgency: overrides.urgency ?? 'normal',
    scheduledDate: overrides.scheduledDate ?? '2026-12-25',
    completed: overrides.completed ?? false,
    completedAt: overrides.completedAt,
    discarded: overrides.discarded ?? false,
    needsConfirmation: false,
    createdAt: overrides.createdAt ?? '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
  };
}

describe('carryover engine', () => {
  const today = '2026-12-25';

  it('labels tasks carried over 1 day as "Arrastrada de ayer"', () => {
    const res = annotateTaskCarryover(mkTask({ scheduledDate: '2026-12-24' }), today);
    expect(res.daysCarriedOver).toBe(1);
    expect(res.carryLabel).toBe('Arrastrada de ayer');
    expect(res.needsTriage).toBe(false);
  });

  it('flags tasks carried over >= 5 days for smart triage', () => {
    const res = annotateTaskCarryover(mkTask({ scheduledDate: '2026-12-19' }), today);
    expect(res.daysCarriedOver).toBe(6);
    expect(res.carryLabel).toBe('Pendiente hace 6 días');
    expect(res.needsTriage).toBe(true);
  });

  it('partitions today active, upcoming, completed today, and ignores discarded', () => {
    const tasks = [
      mkTask({ id: 'old', scheduledDate: '2026-12-18' }),
      mkTask({ id: 'urgent', scheduledDate: today, urgency: 'high' }),
      mkTask({ id: 'future', scheduledDate: '2026-12-28' }),
      mkTask({ id: 'doneToday', scheduledDate: today, completed: true, completedAt: '2026-12-25T12:00:00.000Z' }),
      mkTask({ id: 'doneOld', scheduledDate: '2026-12-20', completed: true, completedAt: '2026-12-20T12:00:00.000Z' }),
      mkTask({ id: 'drop', scheduledDate: '2026-12-10', discarded: true }),
    ];

    const part = partitionTasksForToday(tasks, today);
    expect(part.todayActive.map((a) => a.task.id)).toEqual(['urgent', 'old']);
    expect(part.upcoming.map((t) => t.id)).toEqual(['future']);
    expect(part.completedToday.map((t) => t.id)).toEqual(['doneToday']);
  });
});
