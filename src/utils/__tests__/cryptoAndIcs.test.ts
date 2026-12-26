import { describe, expect, it } from 'vitest';
import { decryptBackup, encryptBackup, hashPin, verifyPin } from '../crypto';
import { buildBillReminderIcs, buildEventIcs } from '../icsExport';
import type { BillItem, CalendarEvent } from '../../types/models';

describe('crypto utils', () => {
  it('hashes and verifies a 4-digit PIN with PBKDF2-SHA256', async () => {
    const { hash, salt } = await hashPin('1234');
    expect(hash).not.toBe('1234');
    expect(await verifyPin('1234', hash, salt)).toBe(true);
    expect(await verifyPin('9999', hash, salt)).toBe(false);
  });

  it('encrypts and decrypts backup payloads with AES-256-GCM', async () => {
    const payload = JSON.stringify({ hello: 'flujo', total: 45000 });
    const env = await encryptBackup(payload, 'clave-segura-2026');
    expect(env.format).toBe('flujo-encrypted-v1');

    const restored = await decryptBackup(env, 'clave-segura-2026');
    expect(restored).toBe(payload);

    await expect(decryptBackup(env, 'clave-incorrecta')).rejects.toThrow();
  });
});

describe('icsExport utils', () => {
  it('generates valid RFC 5545 event .ics with VALARM', () => {
    const ev: CalendarEvent = {
      id: 'evt-1',
      profileId: 'p1',
      title: 'Reunión con equipo',
      date: '2026-12-31',
      time: '16:00',
      location: 'Oficina',
      color: '#4F46E5',
      needsConfirmation: false,
      createdAt: '2026-12-25',
      updatedAt: '2026-12-25',
    };
    const ics = buildEventIcs(ev);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('DTSTART:20261231T160000');
    expect(ics).toContain('DTEND:20261231T170000');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('generates valid bill reminder .ics with 24h prior alarm', () => {
    const bill: BillItem = {
      id: 'bill-1',
      profileId: 'p1',
      title: 'Agua',
      categoryId: 'servicios',
      expectedAmount: 68000,
      dueDate: '2026-12-28',
      monthKey: '2026-12',
      status: 'pending',
      recurring: true,
      needsConfirmation: false,
      createdAt: '2026-12-25',
      updatedAt: '2026-12-25',
    };
    const ics = buildBillReminderIcs(bill, '$68.000');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('SUMMARY:Pagar: Agua ($68.000)');
    expect(ics).toContain('TRIGGER:-PT24H');
    expect(ics).toContain('BEGIN:VALARM');
  });
});
