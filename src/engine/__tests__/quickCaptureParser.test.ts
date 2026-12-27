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

  it('parses bare day-of-month dates, fin de mes, and sets today/dated items to Hoy sí o sí', () => {
    const [waterToday] = parseQuickCapture(
      'pagar el agua hoy $68.000',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(waterToday.module).toBe('bill');
    expect(waterToday.date).toBe('2026-12-25');
    expect(waterToday.urgency).toBe('high');
    expect(waterToday.amount).toBe(68_000);
    expect(waterToday.title).toBe('Pagar el agua');

    const [light28] = parseQuickCapture(
      'pagar la luz el 28 $120.000',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(light28.module).toBe('bill');
    expect(light28.date).toBe('2026-12-28');
    expect(light28.urgency).toBe('high');
    expect(light28.amount).toBe(120_000);
    expect(light28.title).toBe('Pagar la luz');

    const [rentEom] = parseQuickCapture(
      'pagar arriendo fin de mes $900.000',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(rentEom.module).toBe('bill');
    expect(rentEom.date).toBe('2026-12-31');

    const [milkToday] = parseQuickCapture(
      'comprar leche hoy',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(milkToday.module).toBe('task');
    expect(milkToday.date).toBe('2026-12-25');
    expect(milkToday.urgency).toBe('high');
    expect(milkToday.title).toBe('Comprar leche');

    const [canWait] = parseQuickCapture(
      'ordenar closet puede esperar',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(canWait.module).toBe('task');
    expect(canWait.urgency).toBe('normal');
  });

  it('routes "Me deben" and "Yo debo" phrases with person, amount, dates, and reason', () => {
    const [maria] = parseQuickCapture(
      'María me debe 50.000 desde hoy por un pedido',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(maria.module).toBe('owed_to_me');
    expect(maria.amount).toBe(50_000);
    expect(maria.debtMeta?.personName).toBe('María');
    expect(maria.debtMeta?.sinceDate).toBe('2026-12-25');
    expect(maria.debtMeta?.reason).toBe('Un pedido');

    const [carlos] = parseQuickCapture(
      'Le debo 80.000 a Carlos desde hoy por el almuerzo',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(carlos.module).toBe('i_owe');
    expect(carlos.amount).toBe(80_000);
    expect(carlos.debtMeta?.personName).toBe('Carlos');
    expect(carlos.debtMeta?.sinceDate).toBe('2026-12-25');
    expect(carlos.debtMeta?.reason).toBe('El almuerzo');

    const [cuota] = parseQuickCapture(
      'Pagar 150.000 de la cuota el 5',
      DEFAULT_TASK_CATEGORIES,
      DEFAULT_EXPENSE_CATEGORIES,
      refDate
    );
    expect(cuota.module).toBe('i_owe');
    expect(cuota.amount).toBe(150_000);
    expect(cuota.debtMeta?.dueDate).toBe('2027-01-05');
  });
});
