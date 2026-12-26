const MONTHS_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const WEEKDAYS_ES = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];

const WEEKDAYS_SHORT_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export { WEEKDAYS_SHORT_ES };

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatISO(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayISO(reference: Date = new Date()): string {
  return formatISO(reference);
}

/** Always parses YYYY-MM-DD in local timezone to avoid UTC off-by-one shifts. */
export function parseLocalISO(iso: string): Date {
  const [yStr, mStr, dStr] = iso.slice(0, 10).split('-');
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 1;
  const d = Number(dStr) || 1;
  return new Date(y, m - 1, d);
}

export function addDaysISO(iso: string, days: number): string {
  const dt = parseLocalISO(iso);
  dt.setDate(dt.getDate() + days);
  return formatISO(dt);
}

/** Returns (toIso - fromIso) in whole local calendar days. */
export function diffDaysISO(fromIso: string, toIso: string): number {
  const a = parseLocalISO(fromIso);
  const b = parseLocalISO(toIso);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

export function monthKeyFromISO(iso: string): string {
  return iso.slice(0, 7);
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const dt = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`;
}

export function daysInMonthKey(monthKey: string): number {
  const [yStr, mStr] = monthKey.split('-');
  return new Date(Number(yStr), Number(mStr), 0).getDate();
}

export function clampDateToMonth(iso: string, targetMonthKey: string): string {
  const day = Number(iso.slice(8, 10)) || 1;
  const maxDay = daysInMonthKey(targetMonthKey);
  return `${targetMonthKey}-${pad2(Math.min(day, maxDay))}`;
}

export function formatMonthES(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const label = MONTHS_ES[mIdx];
  return `${label.charAt(0).toUpperCase()}${label.slice(1)} ${yStr}`;
}

export function formatMonthNameOnlyES(monthKey: string): string {
  const [, mStr] = monthKey.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const label = MONTHS_ES[mIdx];
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
}

export function formatDateShortES(iso: string, referenceToday?: string): string {
  if (referenceToday) {
    const diff = diffDaysISO(referenceToday, iso);
    if (diff === 0) return 'Hoy';
    if (diff === 1) return 'Mañana';
    if (diff === -1) return 'Ayer';
  }
  const dt = parseLocalISO(iso);
  return `${dt.getDate()} ${MONTHS_SHORT_ES[dt.getMonth()]}`;
}

export function formatDateFullES(iso: string): string {
  const dt = parseLocalISO(iso);
  const wd = WEEKDAYS_ES[dt.getDay()];
  const wdCap = `${wd.charAt(0).toUpperCase()}${wd.slice(1)}`;
  return `${wdCap}, ${dt.getDate()} de ${MONTHS_ES[dt.getMonth()]}`;
}

export function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'p. m.' : 'a. m.';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad2(m)} ${suffix}`;
}

export interface CalendarGridCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

/** Builds a Monday-first calendar grid (35 or 42 cells) for a YYYY-MM monthKey. */
export function getMonthCalendarGrid(monthKey: string): CalendarGridCell[] {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const firstOfMonth = new Date(year, monthIdx, 1);
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const totalDays = new Date(year, monthIdx + 1, 0).getDate();
  const totalCells = Math.ceil((startOffset + totalDays) / 7) * 7;

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(year, monthIdx, 1 - startOffset + i);
    cells.push({
      iso: formatISO(dt),
      day: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIdx,
    });
  }
  return cells;
}

export function getNextMondayISO(fromIso: string): string {
  const dt = parseLocalISO(fromIso);
  const day = dt.getDay(); // Sun=0, Mon=1..Sat=6
  const delta = day === 0 ? 1 : 8 - day;
  dt.setDate(dt.getDate() + delta);
  return formatISO(dt);
}
