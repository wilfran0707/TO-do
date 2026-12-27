import type { BillItem, CalendarEvent, DebtRecord } from '../types/models';
import { addDaysISO, pad2 } from './dates';

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toIcsDate(iso: string): string {
  return iso.slice(0, 10).replace(/-/g, '');
}

function toIcsLocalDateTime(iso: string, hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  return `${toIcsDate(iso)}T${pad2(Number(hStr) || 9)}${pad2(Number(mStr) || 0)}00`;
}

function stampNowUtc(): string {
  const now = new Date();
  return (
    `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}` +
    `T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`
  );
}

function addMinutes(iso: string, hhmm: string, minutes: number): { date: string; time: string } {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const [h, min] = hhmm.split(':').map(Number);
  const dt = new Date(y, m - 1, d, h || 0, (min || 0) + minutes);
  return {
    date: `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`,
    time: `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`,
  };
}

export function buildEventIcs(event: CalendarEvent): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Flujo PWA//Agenda//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${event.id}@flujo.local`,
    `DTSTAMP:${stampNowUtc()}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
  ];

  if (event.time) {
    const end = addMinutes(event.date, event.time, 60);
    lines.push(`DTSTART:${toIcsLocalDateTime(event.date, event.time)}`);
    lines.push(`DTEND:${toIcsLocalDateTime(end.date, end.time)}`);
  } else {
    lines.push(`DTSTART;VALUE=DATE:${toIcsDate(event.date)}`);
    lines.push(`DTEND;VALUE=DATE:${toIcsDate(addDaysISO(event.date, 1))}`);
  }

  if (event.location) {
    lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  }
  if (event.notes) {
    lines.push(`DESCRIPTION:${escapeIcsText(event.notes)}`);
  }

  lines.push(
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Recordatorio: ${event.title}`)}`,
    event.time ? 'TRIGGER:-PT30M' : 'TRIGGER:-PT15H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  );

  return lines.join('\r\n');
}

export function buildBillReminderIcs(bill: BillItem, formattedAmount: string): string {
  const title = `Pagar: ${bill.title} (${formattedAmount})`;
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Flujo PWA//Recibos//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:bill-${bill.id}@flujo.local`,
    `DTSTAMP:${stampNowUtc()}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DTSTART:${toIcsLocalDateTime(bill.dueDate, '09:00')}`,
    `DTEND:${toIcsLocalDateTime(bill.dueDate, '09:30')}`,
    `DESCRIPTION:${escapeIcsText(bill.notes || 'Vencimiento registrado en Flujo')}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Vence pronto: ${bill.title}`)}`,
    'TRIGGER:-PT24H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.join('\r\n');
}

export function buildDebtReminderIcs(
  debt: DebtRecord,
  formattedRemaining: string,
  dueDate: string
): string {
  const title =
    debt.direction === 'owed_to_me'
      ? `Cobrar a ${debt.personName} (${formattedRemaining})`
      : `Pagar deuda a ${debt.personName} (${formattedRemaining})`;
  const description = debt.reason
    ? `${debt.reason} · Seguimiento en Flujo`
    : 'Recordatorio de deuda registrado en Flujo';

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Flujo PWA//Deudas//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:debt-${debt.id}@flujo.local`,
    `DTSTAMP:${stampNowUtc()}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DTSTART:${toIcsLocalDateTime(dueDate, '09:00')}`,
    `DTEND:${toIcsLocalDateTime(dueDate, '09:30')}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(title)}`,
    'TRIGGER:-PT24H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.join('\r\n');
}

export function downloadIcsFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
