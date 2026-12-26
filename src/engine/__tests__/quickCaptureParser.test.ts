import { describe, expect, it } from 'vitest';
import { parseQuickCapture, splitQuickCaptureText } from '../quickCaptureParser';
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_TASK_CATEGORIES } from '../../data/defaults';

describe('quickCaptureParser', () => {
  const refDate = new Date(2026, 11, 25, 10, 0, 0); // Friday Dec 25, 2026

  it('splits the canonical example into 3 routed items', () => {
    const input = 'comprar comida de las perritas, pagar el agua y reunión el jueves a las 4 pm';
    const items = parseQuickCapture(
      input,
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );

    expect(items).toHaveLength(3);

    expect(items[0].module).toBe('task');
    expect(items[0].categoryId).toBe('mascotas');
    expect(items[0].title.toLowerCase()).toContain('comida de las perritas');

    expect(items[1].module).toBe('bill');
    expect(items[1].categoryId).toBe('servicios');
    expect(items[1].title.toLowerCase()).toContain('pagar el agua');

    expect(items[2].module).toBe('event');
    expect(items[2].time).toBe('16:00');
    expect(items[2].date).toBe('2026-12-31'); // Next Thursday after Fri Dec 25
  });

  it('protects formatted amounts and a.m./p.m. periods when splitting', () => {
    const chunks = splitQuickCaptureText(
      'pagar internet $95.000, cita médica mañana a las 9:30 a.m. y comprar leche'
    );
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toContain('$95.000');
    expect(chunks[1]).toContain('9:30 a.m.');
  });

  it('keeps tight noun pairs like "pagar agua y luz" together', () => {
    const chunks = splitQuickCaptureText('pagar agua y luz');
    expect(chunks).toHaveLength(1);
  });

  it('detects income, wishlist, completed expense, and urgency', () => {
    const items = parseQuickCapture(
      'recibí sueldo $3.200.000; quiero comprar audífonos $180.000; gasté $25 mil en almuerzo; urgente revisar contrato',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );

    expect(items).toHaveLength(4);
    expect(items[0].module).toBe('income');
    expect(items[0].amount).toBe(3_200_000);

    expect(items[1].module).toBe('wishlist');
    expect(items[1].amount).toBe(180_000);

    expect(items[2].module).toBe('expense');
    expect(items[2].amount).toBe(25_000);

    expect(items[3].module).toBe('task');
    expect(items[3].urgency).toBe('high');
  });

  it('classifies incoming payments/repayments as income with Ingresos category and clean titles', () => {
    const [mom] = parseQuickCapture(
      'mi mamá me acaba de pagar los 100.000',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(mom.module).toBe('income');
    expect(mom.amount).toBe(100_000);
    expect(mom.categoryId).toBe('ingresos');
    expect(mom.title).toBe('Mi mamá me acaba de pagar');

    const [owed] = parseQuickCapture(
      'me pagaron algo que me debían 80 mil',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(owed.module).toBe('income');
    expect(owed.amount).toBe(80_000);
    expect(owed.categoryId).toBe('ingresos');

    const uncle = parseQuickCapture(
      'mi tío me debía 50.000 y ya me los pagó',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(uncle).toHaveLength(1);
    expect(uncle[0].module).toBe('income');
    expect(uncle[0].amount).toBe(50_000);
    expect(uncle[0].categoryId).toBe('ingresos');

    const [nequi] = parseQuickCapture(
      'me transfirieron 200.000 por nequi',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(nequi.module).toBe('income');
    expect(nequi.categoryId).toBe('ingresos');

    const [bike] = parseQuickCapture(
      'vendí la bici en 350.000',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(bike.module).toBe('income');
    expect(bike.amount).toBe(350_000);
    expect(bike.categoryId).toBe('ingresos');
  });

  it('distinguishes paid expenses, pending obligations, relative past dates, and Otros fallback', () => {
    const [paidWater] = parseQuickCapture(
      'ya pagué el agua 70.000',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(paidWater.module).toBe('expense');
    expect(paidWater.categoryId).toBe('servicios');
    expect(paidWater.amount).toBe(70_000);

    const [justPaidNet] = parseQuickCapture(
      'acabo de pagar el internet 95.000',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(justPaidNet.module).toBe('expense');
    expect(justPaidNet.categoryId).toBe('servicios');

    const [mustPay] = parseQuickCapture(
      'me toca pagar el agua 70.000',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(mustPay.module).toBe('bill');
    expect(mustPay.categoryId).toBe('servicios');

    const [lunch] = parseQuickCapture(
      'me costó 35.000 el almuerzo',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(lunch.module).toBe('expense');
    expect(lunch.categoryId).toBe('alimentacion');

    const [yesterdayFood] = parseQuickCapture(
      'ayer gasté 40 mil en comida',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(yesterdayFood.module).toBe('expense');
    expect(yesterdayFood.categoryId).toBe('alimentacion');
    expect(yesterdayFood.date).toBe('2026-12-24');

    const [transferOut] = parseQuickCapture(
      'le transferí 50.000 a pedro',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(transferOut.module).toBe('expense');
    expect(transferOut.categoryId).toBe('otros_fin');
  });
});
