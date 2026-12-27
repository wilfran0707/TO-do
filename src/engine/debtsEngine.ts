import type {
  CurrencyCode,
  DebtDirection,
  DebtRecord,
  DebtStatus,
  PriorityLevel,
} from '../types/models';
import {
  daysInMonthKey,
  diffDaysISO,
  monthKeyFromISO,
  pad2,
  parseLocalISO,
  shiftMonthKey,
} from '../utils/dates';
import { formatMoney } from '../utils/currency';

export interface DebtMetrics {
  paidTotal: number;
  remainingAmount: number;
  progressPct: number;
  status: DebtStatus;
  elapsedDays: number;
  elapsedLabel: string;
  effectiveDueDate?: string;
  daysUntilDue?: number;
  installmentsPaid?: number;
  installmentsRemaining?: number;
}

export interface EnrichedDebt {
  debt: DebtRecord;
  metrics: DebtMetrics;
  personKey: string;
}

export interface DebtPersonGroup {
  key: string;
  displayName: string;
  totalRemaining: number;
  activeCount: number;
  overdueCount: number;
  debts: EnrichedDebt[];
}

export interface DebtsDirectionSummary {
  totalActiveAmount: number;
  activeCount: number;
  overdueCount: number;
  partialCount: number;
  paidCount: number;
  personGroups: DebtPersonGroup[];
}

export type DebtSortOption = 'soonest_due' | 'oldest' | 'largest';

export function normalizePersonKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resolves the effective due date for a debt: explicit `dueDate` wins;
 * otherwise for `i_owe` with monthly `cutoffDay`, returns this month's cutoff
 * (clamped to month length), advancing to next month if a payment was already
 * recorded during the current month.
 */
export function resolveEffectiveDueDate(debt: DebtRecord, todayIso: string): string | undefined {
  if (debt.dueDate) return debt.dueDate;
  if (debt.direction === 'i_owe' && debt.cutoffDay && debt.cutoffDay >= 1 && debt.cutoffDay <= 31) {
    const curMonth = monthKeyFromISO(todayIso);
    const hasPaymentThisMonth = debt.payments.some((p) => monthKeyFromISO(p.date) === curMonth);
    const targetMonth = hasPaymentThisMonth ? shiftMonthKey(curMonth, 1) : curMonth;
    const maxDay = daysInMonthKey(targetMonth);
    return `${targetMonth}-${pad2(Math.min(Math.floor(debt.cutoffDay), maxDay))}`;
  }
  return undefined;
}

/**
 * Computes human-friendly Spanish elapsed time from `sinceDate` to `todayIso`
 * using calendar-accurate years/months/days.
 */
export function formatElapsedLabel(
  sinceDate: string,
  todayIso: string
): { elapsedDays: number; elapsedLabel: string } {
  const elapsedDays = diffDaysISO(sinceDate, todayIso);
  if (elapsedDays < 0) {
    return { elapsedDays, elapsedLabel: 'Empieza pronto' };
  }
  if (elapsedDays === 0) {
    return { elapsedDays, elapsedLabel: 'Desde hoy' };
  }
  if (elapsedDays === 1) {
    return { elapsedDays, elapsedLabel: 'Hace 1 día' };
  }
  if (elapsedDays < 30) {
    return { elapsedDays, elapsedLabel: `Hace ${elapsedDays} días` };
  }

  const from = parseLocalISO(sinceDate);
  const to = parseLocalISO(todayIso);
  let totalMonths =
    (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  let anchor = new Date(from.getFullYear(), from.getMonth() + totalMonths, from.getDate());
  // Clamp overflow (e.g. Jan 31 + 1m -> Feb 28)
  if (anchor > to) {
    totalMonths -= 1;
    anchor = new Date(from.getFullYear(), from.getMonth() + totalMonths, from.getDate());
    if (anchor.getMonth() !== (from.getMonth() + totalMonths + 1200) % 12) {
      anchor = new Date(from.getFullYear(), from.getMonth() + totalMonths + 1, 0);
    }
  }
  if (totalMonths < 1) {
    return { elapsedDays, elapsedLabel: `Hace ${elapsedDays} días` };
  }

  const remDays = Math.max(
    0,
    Math.round(
      (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
        Date.UTC(anchor.getFullYear(), anchor.getMonth(), anchor.getDate())) /
        86_400_000
    )
  );

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  if (years >= 1) {
    const yLabel = years === 1 ? '1 año' : `${years} años`;
    if (months === 0) return { elapsedDays, elapsedLabel: `Hace ${yLabel}` };
    const mLabel = months === 1 ? '1 mes' : `${months} meses`;
    return { elapsedDays, elapsedLabel: `Hace ${yLabel} y ${mLabel}` };
  }

  const mLabel = months === 1 ? '1 mes' : `${months} meses`;
  if (remDays === 0) {
    return { elapsedDays, elapsedLabel: `Hace ${mLabel}` };
  }
  const dLabel = remDays === 1 ? '1 día' : `${remDays} días`;
  return { elapsedDays, elapsedLabel: `Hace ${mLabel} y ${dLabel}` };
}

export function computeDebtMetrics(debt: DebtRecord, todayIso: string): DebtMetrics {
  const paidTotal =
    Math.round(debt.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) * 100) / 100;
  const remainingAmount = Math.max(0, Math.round((debt.initialAmount - paidTotal) * 100) / 100);
  const progressPct =
    debt.initialAmount > 0 ? Math.min(100, Math.round((paidTotal / debt.initialAmount) * 100)) : 100;

  const effectiveDueDate = resolveEffectiveDueDate(debt, todayIso);
  const daysUntilDue = effectiveDueDate ? diffDaysISO(todayIso, effectiveDueDate) : undefined;

  let status: DebtStatus;
  if (remainingAmount <= 0) {
    status = 'paid';
  } else if (effectiveDueDate !== undefined && effectiveDueDate < todayIso) {
    status = 'overdue';
  } else if (paidTotal > 0) {
    status = 'partial';
  } else {
    status = 'pending';
  }

  const { elapsedDays, elapsedLabel } = formatElapsedLabel(debt.sinceDate, todayIso);

  let installmentsPaid: number | undefined;
  let installmentsRemaining: number | undefined;
  if (debt.totalInstallments && debt.totalInstallments > 0) {
    if (status === 'paid') {
      installmentsPaid = debt.totalInstallments;
      installmentsRemaining = 0;
    } else {
      const rawCount = debt.payments.reduce((sum, p) => sum + (p.installmentsCount ?? 1), 0);
      installmentsPaid = Math.min(debt.totalInstallments, rawCount);
      installmentsRemaining = Math.max(0, debt.totalInstallments - installmentsPaid);
    }
  }

  return {
    paidTotal,
    remainingAmount,
    progressPct,
    status,
    elapsedDays,
    elapsedLabel,
    effectiveDueDate,
    daysUntilDue,
    installmentsPaid,
    installmentsRemaining,
  };
}

export function summarizeDebtsByDirection(
  debts: DebtRecord[],
  direction: DebtDirection,
  todayIso: string
): DebtsDirectionSummary {
  const dirDebts = debts.filter((d) => d.direction === direction);
  let totalActiveAmount = 0;
  let activeCount = 0;
  let overdueCount = 0;
  let partialCount = 0;
  let paidCount = 0;

  const groupMap = new Map<string, DebtPersonGroup>();

  for (const debt of dirDebts) {
    const metrics = computeDebtMetrics(debt, todayIso);
    const personKey = normalizePersonKey(debt.personName) || 'sin-nombre';
    const enriched: EnrichedDebt = { debt, metrics, personKey };

    if (metrics.status === 'paid') {
      paidCount += 1;
      continue;
    }

    activeCount += 1;
    totalActiveAmount = Math.round((totalActiveAmount + metrics.remainingAmount) * 100) / 100;
    if (metrics.status === 'overdue') overdueCount += 1;
    if (metrics.status === 'partial') partialCount += 1;

    const existing = groupMap.get(personKey);
    if (existing) {
      existing.totalRemaining =
        Math.round((existing.totalRemaining + metrics.remainingAmount) * 100) / 100;
      existing.activeCount += 1;
      if (metrics.status === 'overdue') existing.overdueCount += 1;
      existing.debts.push(enriched);
    } else {
      groupMap.set(personKey, {
        key: personKey,
        displayName: debt.personName.trim() || 'Sin nombre',
        totalRemaining: metrics.remainingAmount,
        activeCount: 1,
        overdueCount: metrics.status === 'overdue' ? 1 : 0,
        debts: [enriched],
      });
    }
  }

  const personGroups = Array.from(groupMap.values()).sort(
    (a, b) => b.totalRemaining - a.totalRemaining || a.displayName.localeCompare(b.displayName)
  );

  return {
    totalActiveAmount,
    activeCount,
    overdueCount,
    partialCount,
    paidCount,
    personGroups,
  };
}

export interface DebtFilterOptions {
  search: string;
  statusFilter: 'all' | DebtStatus;
  priorityFilter?: 'all' | PriorityLevel;
  personKeyFilter?: string | null;
  sortBy: DebtSortOption;
}

export function filterAndSortDebts(
  items: EnrichedDebt[],
  opts: DebtFilterOptions
): EnrichedDebt[] {
  const searchNorm = normalizePersonKey(opts.search || '');
  const filtered = items.filter(({ debt, metrics, personKey }) => {
    if (opts.personKeyFilter && personKey !== opts.personKeyFilter) return false;
    if (opts.statusFilter !== 'all' && metrics.status !== opts.statusFilter) return false;
    if (
      opts.priorityFilter &&
      opts.priorityFilter !== 'all' &&
      (debt.priority ?? 'medium') !== opts.priorityFilter
    ) {
      return false;
    }
    if (searchNorm) {
      const nameNorm = normalizePersonKey(debt.personName);
      const reasonNorm = normalizePersonKey(debt.reason ?? '');
      if (!nameNorm.includes(searchNorm) && !reasonNorm.includes(searchNorm)) {
        return false;
      }
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    const aPaid = a.metrics.status === 'paid' ? 1 : 0;
    const bPaid = b.metrics.status === 'paid' ? 1 : 0;
    if (aPaid !== bPaid) return aPaid - bPaid;

    if (opts.sortBy === 'soonest_due') {
      const aDue = a.metrics.effectiveDueDate ?? '9999-12-31';
      const bDue = b.metrics.effectiveDueDate ?? '9999-12-31';
      if (aDue !== bDue) return aDue.localeCompare(bDue);
      return a.debt.sinceDate.localeCompare(b.debt.sinceDate);
    }

    if (opts.sortBy === 'largest') {
      const aAmt = aPaid ? a.debt.initialAmount : a.metrics.remainingAmount;
      const bAmt = bPaid ? b.debt.initialAmount : b.metrics.remainingAmount;
      if (bAmt !== aAmt) return bAmt - aAmt;
      return a.debt.sinceDate.localeCompare(b.debt.sinceDate);
    }

    // oldest
    const bySince = a.debt.sinceDate.localeCompare(b.debt.sinceDate);
    if (bySince !== 0) return bySince;
    return b.metrics.remainingAmount - a.metrics.remainingAmount;
  });
}

export function sanitizeWhatsAppPhone(phone?: string, currency?: CurrencyCode): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 && digits.startsWith('3') && currency === 'COP') {
    return `57${digits}`;
  }
  return digits;
}

/**
 * Generates a manual WhatsApp deep-link (`wa.me`) with a pre-filled polite reminder
 * (`owed_to_me`) or payment notice (`i_owe`). Never sends automatically.
 */
export function buildWhatsAppDebtUrl(
  debt: DebtRecord,
  metrics: DebtMetrics,
  currency: CurrencyCode,
  latestPaymentAmount?: number
): string {
  const phoneDigits = sanitizeWhatsAppPhone(debt.whatsappPhone, currency);
  const name = debt.personName.trim() || 'hola';
  const reasonPart = debt.reason?.trim() ? ` (${debt.reason.trim()})` : '';
  let message: string;

  if (debt.direction === 'owed_to_me') {
    message = `Hola ${name}, espero que estés muy bien 😊 Te escribo un recordatorio amable del saldo pendiente de ${formatMoney(metrics.remainingAmount, currency)}${reasonPart}. ¡Quedo atento, gracias!`;
  } else {
    const sortedPayments = [...debt.payments].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
    const paidAmt = latestPaymentAmount ?? sortedPayments[0]?.amount;

    if (paidAmt && paidAmt > 0) {
      if (metrics.remainingAmount <= 0) {
        message = `Hola ${name}, te aviso que acabo de pagar ${formatMoney(paidAmt, currency)}${reasonPart}. Con esto queda saldada la deuda. ¡Muchas gracias!`;
      } else {
        message = `Hola ${name}, te aviso que acabo de abonar ${formatMoney(paidAmt, currency)}${reasonPart}. Queda un saldo pendiente de ${formatMoney(metrics.remainingAmount, currency)}. ¡Gracias!`;
      }
    } else {
      message = `Hola ${name}, te escribo para coordinar el pago pendiente de ${formatMoney(metrics.remainingAmount, currency)}${reasonPart}. ¡Quedo atento!`;
    }
  }

  const encoded = encodeURIComponent(message);
  return phoneDigits ? `https://wa.me/${phoneDigits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
