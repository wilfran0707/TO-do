import type {
  BillItem,
  CalendarEvent,
  CurrencyCode,
  DebtRecord,
  NotificationPrefs,
  Profile,
  TaskItem,
} from '../types/models';
import { addDaysISO, formatTime12h, parseLocalISO, todayISO } from './dates';
import { formatMoney } from './currency';
import { computeDebtMetrics } from '../engine/debtsEngine';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: false,
  eventMinutesBefore: 30,
  notifyBillsDue: true,
  notifyUrgentTasks: true,
  notifyDebtsDue: true,
  ntfyTopic: '',
};

export interface ReminderAlert {
  id: string;
  title: string;
  body: string;
  triggerAt: number; // epoch ms
}

export interface NotificationCapabilities {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  hasServiceWorker: boolean;
  hasPeriodicSync: boolean;
  isIos: boolean;
  isStandalone: boolean;
}

export function getEffectiveNotificationPrefs(profile?: Profile | null): NotificationPrefs {
  return {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...(profile?.notifications ?? {}),
  };
}

export function getNotificationCapabilities(): NotificationCapabilities {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      permission: 'unsupported',
      hasServiceWorker: false,
      hasPeriodicSync: false,
      isIos: false,
      isStandalone: false,
    };
  }
  const hasNotification = 'Notification' in window;
  const hasServiceWorker = 'serviceWorker' in navigator;
  const hasPeriodicSync =
    hasServiceWorker && 'PeriodicSyncManager' in window;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;

  return {
    supported: hasNotification,
    permission: hasNotification ? Notification.permission : 'unsupported',
    hasServiceWorker,
    hasPeriodicSync,
    isIos,
    isStandalone,
  };
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission === 'granted' && 'serviceWorker' in navigator) {
    try {
      const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
        periodicSync?: {
          register: (tag: string, options: { minInterval: number }) => Promise<void>;
        };
      };
      if (reg.periodicSync?.register) {
        await reg.periodicSync.register('flujo-reminders', {
          minInterval: 60 * 60 * 1000,
        });
      }
    } catch {
      // periodicSync may be denied or unsupported on iOS/desktop browsers; fail silently
    }
  }
  return permission;
}

export async function showLocalNotification(
  title: string,
  body: string,
  tag = 'flujo-alert'
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const options: NotificationOptions = {
    body,
    tag,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    data: { url: './' },
  };

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    } catch {
      // Fall back to window Notification below
    }
  }

  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

function localDateTimeEpoch(dateIso: string, hhmm: string): number {
  const dt = parseLocalISO(dateIso);
  const [hStr, mStr] = hhmm.split(':');
  dt.setHours(Number(hStr) || 9, Number(mStr) || 0, 0, 0);
  return dt.getTime();
}

/**
 * Pure helper returning alerts that are due RIGHT NOW (for immediate firing when the app opens or ticks).
 */
export function buildDueReminderAlerts(
  prefs: NotificationPrefs,
  events: CalendarEvent[],
  bills: BillItem[],
  tasks: TaskItem[],
  now: Date,
  currency: CurrencyCode,
  debts: DebtRecord[] = []
): ReminderAlert[] {
  if (!prefs.enabled) return [];
  const today = todayISO(now);
  const tomorrow = addDaysISO(today, 1);
  const nowMs = now.getTime();
  const leadMs = Math.max(5, prefs.eventMinutesBefore || 30) * 60_000;
  const alerts: ReminderAlert[] = [];

  for (const ev of events) {
    if (!ev.time || ev.date !== today) continue;
    const startMs = localDateTimeEpoch(ev.date, ev.time);
    const triggerMs = startMs - leadMs;
    if (nowMs >= triggerMs && nowMs <= startMs + 5 * 60_000) {
      alerts.push({
        id: `evt-${ev.id}-${ev.date}-${ev.time}`,
        title: `Próximo: ${ev.title}`,
        body: `A las ${formatTime12h(ev.time)}${ev.location ? ` · ${ev.location}` : ''}`,
        triggerAt: triggerMs,
      });
    }
  }

  if (prefs.notifyBillsDue) {
    for (const bill of bills) {
      if (bill.status !== 'pending') continue;
      if (bill.dueDate === today) {
        alerts.push({
          id: `bill-today-${bill.id}-${today}`,
          title: `Vence hoy: ${bill.title}`,
          body: `Monto estimado: ${formatMoney(bill.expectedAmount, currency)}`,
          triggerAt: localDateTimeEpoch(today, '09:00'),
        });
      } else if (bill.dueDate === tomorrow) {
        alerts.push({
          id: `bill-tmr-${bill.id}-${today}`,
          title: `Vence mañana: ${bill.title}`,
          body: `Recuerda pagar ${formatMoney(bill.expectedAmount, currency)}`,
          triggerAt: localDateTimeEpoch(today, '09:00'),
        });
      }
    }
  }

  if (prefs.notifyUrgentTasks && now.getHours() >= 8) {
    const urgentToday = tasks.filter(
      (t) => !t.completed && !t.discarded && t.urgency === 'high' && t.scheduledDate <= today
    );
    if (urgentToday.length > 0) {
      alerts.push({
        id: `urgent-${today}-${urgentToday.length}`,
        title:
          urgentToday.length === 1
            ? `Urgente hoy: ${urgentToday[0].title}`
            : `Tienes ${urgentToday.length} tareas urgentes hoy`,
        body:
          urgentToday.length === 1
            ? 'Prioridad: Hoy sí o sí'
            : urgentToday
                .slice(0, 2)
                .map((t) => t.title)
                .join(' · '),
        triggerAt: localDateTimeEpoch(today, '08:00'),
      });
    }
  }

  if (prefs.notifyDebtsDue !== false) {
    const inThreeDays = addDaysISO(today, 3);
    for (const debt of debts) {
      const metrics = computeDebtMetrics(debt, today);
      if (metrics.status === 'paid' || !metrics.effectiveDueDate) continue;
      const due = metrics.effectiveDueDate;
      const formatted = formatMoney(metrics.remainingAmount, currency);
      if (due < today) {
        alerts.push({
          id: `debt-overdue-${debt.id}-${today}`,
          title:
            debt.direction === 'owed_to_me'
              ? `Cobro vencido: ${debt.personName}`
              : `Deuda vencida: ${debt.personName}`,
          body: `Saldo pendiente: ${formatted}`,
          triggerAt: localDateTimeEpoch(today, '09:00'),
        });
      } else if (due === today) {
        alerts.push({
          id: `debt-today-${debt.id}-${today}`,
          title:
            debt.direction === 'owed_to_me'
              ? `Cobrar hoy a ${debt.personName}`
              : `Pagar hoy a ${debt.personName}`,
          body: `Saldo pendiente: ${formatted}`,
          triggerAt: localDateTimeEpoch(today, '09:00'),
        });
      } else if (due === tomorrow) {
        alerts.push({
          id: `debt-tmr-${debt.id}-${today}`,
          title:
            debt.direction === 'owed_to_me'
              ? `Mañana te paga ${debt.personName}`
              : `Mañana vence deuda con ${debt.personName}`,
          body: `Saldo pendiente: ${formatted}`,
          triggerAt: localDateTimeEpoch(today, '09:00'),
        });
      } else if (debt.direction === 'i_owe' && due === inThreeDays) {
        alerts.push({
          id: `debt-3d-${debt.id}-${today}`,
          title: `En 3 días vence deuda con ${debt.personName}`,
          body: `Saldo pendiente: ${formatted}`,
          triggerAt: localDateTimeEpoch(today, '09:00'),
        });
      }
    }
  }

  return alerts;
}

/**
 * Pure helper returning upcoming timestamped alerts for the next 72 hours.
 * Stored in IndexedDB `meta.scheduledAlerts` for SW `periodicsync` and optional ntfy.sh scheduling.
 */
export function buildUpcomingScheduledAlerts(
  prefs: NotificationPrefs,
  events: CalendarEvent[],
  bills: BillItem[],
  tasks: TaskItem[],
  now: Date,
  currency: CurrencyCode,
  debts: DebtRecord[] = []
): ReminderAlert[] {
  if (!prefs.enabled) return [];
  const nowMs = now.getTime();
  const horizonMs = nowMs + 72 * 60 * 60 * 1000;
  const leadMs = Math.max(5, prefs.eventMinutesBefore || 30) * 60_000;
  const alerts: ReminderAlert[] = [];

  for (const ev of events) {
    const timeStr = ev.time || '09:00';
    const startMs = localDateTimeEpoch(ev.date, timeStr);
    const triggerMs = ev.time ? startMs - leadMs : startMs;
    if (triggerMs > nowMs && triggerMs <= horizonMs) {
      alerts.push({
        id: `sched-evt-${ev.id}-${ev.date}-${timeStr}`,
        title: ev.time ? `En ${prefs.eventMinutesBefore} min: ${ev.title}` : `Hoy: ${ev.title}`,
        body: ev.time
          ? `${formatTime12h(ev.time)}${ev.location ? ` · ${ev.location}` : ''}`
          : ev.location || 'Compromiso agendado en Flujo',
        triggerAt: triggerMs,
      });
    }
  }

  if (prefs.notifyBillsDue) {
    for (const bill of bills) {
      if (bill.status !== 'pending') continue;
      const dueMorningMs = localDateTimeEpoch(bill.dueDate, '09:00');
      if (dueMorningMs > nowMs && dueMorningMs <= horizonMs) {
        alerts.push({
          id: `sched-bill-${bill.id}-${bill.dueDate}`,
          title: `Vence hoy: ${bill.title}`,
          body: `Monto estimado: ${formatMoney(bill.expectedAmount, currency)}`,
          triggerAt: dueMorningMs,
        });
      }
      const prevDay = addDaysISO(bill.dueDate, -1);
      const prevMorningMs = localDateTimeEpoch(prevDay, '09:00');
      if (prevMorningMs > nowMs && prevMorningMs <= horizonMs) {
        alerts.push({
          id: `sched-bill-prev-${bill.id}-${prevDay}`,
          title: `Vence mañana: ${bill.title}`,
          body: `Recuerda pagar ${formatMoney(bill.expectedAmount, currency)}`,
          triggerAt: prevMorningMs,
        });
      }
    }
  }

  if (prefs.notifyUrgentTasks) {
    for (const task of tasks) {
      if (task.completed || task.discarded || task.urgency !== 'high') continue;
      const taskMs = localDateTimeEpoch(task.scheduledDate, '09:00');
      if (taskMs > nowMs && taskMs <= horizonMs) {
        alerts.push({
          id: `sched-task-${task.id}-${task.scheduledDate}`,
          title: `Tarea urgente: ${task.title}`,
          body: 'Marcada como Hoy sí o sí en Flujo',
          triggerAt: taskMs,
        });
      }
    }
  }

  if (prefs.notifyDebtsDue !== false) {
    const today = todayISO(now);
    for (const debt of debts) {
      const metrics = computeDebtMetrics(debt, today);
      if (metrics.status === 'paid' || !metrics.effectiveDueDate) continue;
      const due = metrics.effectiveDueDate;
      const formatted = formatMoney(metrics.remainingAmount, currency);

      const dueMorningMs = localDateTimeEpoch(due, '09:00');
      if (dueMorningMs > nowMs && dueMorningMs <= horizonMs) {
        alerts.push({
          id: `sched-debt-${debt.id}-${due}`,
          title:
            debt.direction === 'owed_to_me'
              ? `Cobrar hoy a ${debt.personName}`
              : `Pagar hoy a ${debt.personName}`,
          body: `Saldo pendiente: ${formatted}`,
          triggerAt: dueMorningMs,
        });
      }

      const prevDay = addDaysISO(due, -1);
      const prevMorningMs = localDateTimeEpoch(prevDay, '09:00');
      if (prevMorningMs > nowMs && prevMorningMs <= horizonMs) {
        alerts.push({
          id: `sched-debt-prev-${debt.id}-${prevDay}`,
          title:
            debt.direction === 'owed_to_me'
              ? `Mañana te paga ${debt.personName}`
              : `Mañana vence deuda con ${debt.personName}`,
          body: `Saldo pendiente: ${formatted}`,
          triggerAt: prevMorningMs,
        });
      }

      if (debt.direction === 'i_owe') {
        const threeDaysBefore = addDaysISO(due, -3);
        const threeDaysMs = localDateTimeEpoch(threeDaysBefore, '09:00');
        if (threeDaysMs > nowMs && threeDaysMs <= horizonMs) {
          alerts.push({
            id: `sched-debt-3d-${debt.id}-${threeDaysBefore}`,
            title: `En 3 días vence deuda con ${debt.personName}`,
            body: `Saldo pendiente: ${formatted}`,
            triggerAt: threeDaysMs,
          });
        }
      }
    }
  }

  return alerts.sort((a, b) => a.triggerAt - b.triggerAt);
}

export function sanitizeNtfyTopic(topic: string): string {
  return topic.trim().replace(/[^a-zA-Z0-9_-]/g, '');
}

/**
 * Sends or schedules a real closed-app push notification via ntfy.sh (free, no custom server needed).
 * Users simply subscribe to the same private topic in the ntfy app on iPhone or Android.
 */
export async function sendNtfyPush(
  topic: string,
  payload: { title: string; body: string; atUnixSeconds?: number; clickUrl?: string }
): Promise<{ ok: boolean; error?: string }> {
  const cleanTopic = sanitizeNtfyTopic(topic);
  if (!cleanTopic) {
    return { ok: false, error: 'Canal ntfy inválido.' };
  }

  try {
    const headers: Record<string, string> = {
      Title: payload.title.slice(0, 100),
      Priority: 'default',
      Tags: 'bell',
    };
    if (payload.atUnixSeconds && payload.atUnixSeconds > Math.floor(Date.now() / 1000) + 10) {
      headers.At = String(Math.floor(payload.atUnixSeconds));
    }
    if (payload.clickUrl) {
      headers.Click = payload.clickUrl;
    }

    const res = await fetch(`https://ntfy.sh/${encodeURIComponent(cleanTopic)}`, {
      method: 'POST',
      headers,
      body: payload.body,
    });
    if (!res.ok) {
      return { ok: false, error: `ntfy respondió con estado ${res.status}` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'No se pudo conectar con ntfy.sh (revisa tu internet).' };
  }
}
