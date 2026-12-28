import type {
  AccentPalette,
  BillItem,
  CalendarEvent,
  CategoryDef,
  CurrencyCode,
  DebtRecord,
  FinanceTransaction,
  Profile,
  ReceiptRecord,
  SavingsGoal,
  StartScreen,
  TaskItem,
  ThemeMode,
  WishlistItem,
} from '../types/models';
import { addDaysISO, monthKeyFromISO } from '../utils/dates';

export interface PaletteMeta {
  id: AccentPalette;
  label: string;
  shortLabel?: string;
  swatch: string;
  darkSwatch: string;
  dualSwatch?: string;
}

export const ACCENT_PALETTES: PaletteMeta[] = [
  { id: 'indigo', label: 'Índigo', swatch: '#4F46E5', darkSwatch: '#818CF8' },
  { id: 'terracota', label: 'Terracota', swatch: '#C2410C', darkSwatch: '#FB923C' },
  { id: 'bosque', label: 'Bosque', swatch: '#15803D', darkSwatch: '#4ADE80' },
  { id: 'oceano', label: 'Océano', swatch: '#0369A1', darkSwatch: '#38BDF8' },
  { id: 'ciruela', label: 'Ciruela', swatch: '#86198F', darkSwatch: '#E879F9' },
  { id: 'rosado', label: 'Rosado', swatch: '#DB2777', darkSwatch: '#F472B6' },
  {
    id: 'grafito',
    label: 'Negro y gris',
    shortLabel: 'Negro/Gris',
    swatch: '#18181B',
    darkSwatch: '#D4D4D8',
    dualSwatch: 'linear-gradient(135deg, #18181B 50%, #71717A 50%)',
  },
];

export const AVATAR_OPTIONS = ['🙂', '👩🏻', '👨🏻', '🐾', '🌿', '🚀', '✨', '🎧', '☕', '🏡'];

export const DEFAULT_TASK_CATEGORIES: CategoryDef[] = [
  {
    id: 'mascotas',
    name: 'Mascotas',
    emoji: '🐾',
    color: '#D97706',
    keywords: ['perra', 'perrita', 'perritas', 'perro', 'gato', 'gata', 'mascota', 'mascotas', 'concentrado', 'croquetas', 'veterinario', 'paseo', 'arena'],
  },
  {
    id: 'hogar',
    name: 'Hogar',
    emoji: '🏡',
    color: '#0D9488',
    keywords: ['casa', 'hogar', 'mercado', 'lavar', 'limpiar', 'cocina', 'aseo', 'basura', 'ropa', 'reparar', 'bombillo'],
  },
  {
    id: 'trabajo',
    name: 'Trabajo',
    emoji: '💼',
    color: '#4F46E5',
    keywords: ['trabajo', 'oficina', 'informe', 'cliente', 'correo', 'jefe', 'proyecto', 'reunion', 'reunión', 'entrega', 'presentacion'],
  },
  {
    id: 'estudio',
    name: 'Estudio',
    emoji: '📚',
    color: '#7C3AED',
    keywords: ['estudio', 'estudiar', 'clase', 'universidad', 'curso', 'tarea', 'libro', 'leer', 'examen', 'repasar'],
  },
  {
    id: 'personal',
    name: 'Personal',
    emoji: '✨',
    color: '#E11D48',
    keywords: ['personal', 'gimnasio', 'ejercicio', 'medico', 'médico', 'cita', 'familia', 'amigo', 'llamar', 'tramite'],
  },
];

export const DEFAULT_EXPENSE_CATEGORIES: CategoryDef[] = [
  {
    id: 'servicios',
    name: 'Servicios',
    emoji: '💧',
    color: '#0284C7',
    keywords: ['agua', 'luz', 'energia', 'energía', 'gas', 'internet', 'wifi', 'celular', 'plan', 'telefono', 'recibo', 'factura', 'acueducto'],
  },
  {
    id: 'vivienda',
    name: 'Vivienda',
    emoji: '🏠',
    color: '#0D9488',
    keywords: ['arriendo', 'alquiler', 'administracion', 'administración', 'hipoteca', 'predial', 'hogar', 'casa'],
  },
  {
    id: 'alimentacion',
    name: 'Alimentación',
    emoji: '🛒',
    color: '#16A34A',
    keywords: ['mercado', 'comida', 'supermercado', 'almuerzo', 'cena', 'desayuno', 'cafe', 'café', 'restaurante', 'domicilio'],
  },
  {
    id: 'mascotas_fin',
    name: 'Mascotas',
    emoji: '🐾',
    color: '#D97706',
    keywords: ['perrita', 'perritas', 'perro', 'gato', 'mascota', 'concentrado', 'veterinario', 'vacuna'],
  },
  {
    id: 'deudas',
    name: 'Deudas',
    emoji: '💳',
    color: '#DC2626',
    keywords: ['deuda', 'tarjeta', 'cuota', 'prestamo', 'préstamo', 'banco', 'credito', 'crédito', 'debo'],
  },
  {
    id: 'ingresos',
    name: 'Ingresos',
    emoji: '💰',
    color: '#15803D',
    keywords: ['sueldo', 'salario', 'nomina', 'nómina', 'quincena', 'ingreso', 'honorarios', 'venta', 'extra'],
  },
  {
    id: 'otros_fin',
    name: 'Otros',
    emoji: '📦',
    color: '#64748B',
    keywords: ['transporte', 'uber', 'taxi', 'ropa', 'regalo', 'cine', 'salud', 'farmacia', 'suscripcion', 'netflix'],
  },
];

function genId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface CreateProfileParams {
  name: string;
  avatarEmoji: string;
  accent: AccentPalette;
  themeMode: ThemeMode;
  startScreen: StartScreen;
  currency: CurrencyCode;
  pinHash?: string;
  pinSalt?: string;
}

export function createDefaultProfile(params: CreateProfileParams): Profile {
  return {
    id: genId('prof'),
    name: params.name.trim() || 'Mi perfil',
    avatarEmoji: params.avatarEmoji || '🙂',
    accent: params.accent,
    themeMode: params.themeMode,
    startScreen: params.startScreen,
    currency: params.currency,
    pinHash: params.pinHash,
    pinSalt: params.pinSalt,
    taskCategories: DEFAULT_TASK_CATEGORIES.map((c) => ({ ...c, keywords: [...c.keywords] })),
    expenseCategories: DEFAULT_EXPENSE_CATEGORIES.map((c) => ({ ...c, keywords: [...c.keywords] })),
    calendarLayers: { showBills: false, showTasks: false, showDebts: true },
    createdAt: new Date().toISOString(),
  };
}

export interface SampleDataBundle {
  tasks: TaskItem[];
  transactions: FinanceTransaction[];
  bills: BillItem[];
  receipts: ReceiptRecord[];
  wishlist: WishlistItem[];
  goals: SavingsGoal[];
  events: CalendarEvent[];
  debts: DebtRecord[];
}

function createSampleReceiptBlob(serviceName: string, amountText: string, dateIso: string): ReceiptRecord | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(48, 48, 624, 864);

    ctx.fillStyle = '#4F46E5';
    ctx.fillRect(48, 48, 624, 128);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 42px system-ui, sans-serif';
    ctx.fillText('COMPROBANTE DE PAGO', 90, 126);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(serviceName, 90, 260);

    ctx.fillStyle = '#475569';
    ctx.font = '26px system-ui, sans-serif';
    ctx.fillText(`Fecha: ${dateIso}`, 90, 320);
    ctx.fillText('Estado: APROBADO ✓', 90, 370);
    ctx.fillText('Referencia: FLJ-2026-08421', 90, 420);

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(90, 470);
    ctx.lineTo(630, 470);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillText('Valor total pagado', 90, 540);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText(amountText, 90, 620);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('Archivado localmente en Bóveda Flujo', 90, 840);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const body = dataUrl.split(',')[1] || '';
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: 'image/jpeg' });

    return {
      id: genId('rcp'),
      profileId: '',
      serviceName,
      monthKey: monthKeyFromISO(dateIso),
      mimeType: 'image/jpeg',
      width: 720,
      height: 960,
      originalSize: blob.size * 3,
      compressedSize: blob.size,
      createdAt: new Date().toISOString(),
      blob,
    };
  } catch {
    return null;
  }
}

export function generateSampleDataForProfile(
  profileId: string,
  todayIso: string,
  currency: CurrencyCode
): SampleDataBundle {
  const now = new Date().toISOString();
  const monthKey = monthKeyFromISO(todayIso);
  const scale = currency === 'COP' ? 1 : currency === 'MXN' ? 0.005 : 0.00025;
  const roundAmt = (cop: number) =>
    currency === 'COP' ? Math.round(cop / 1000) * 1000 : Math.max(5, Math.round(cop * scale));

  const salaryAmt = roundAmt(3_200_000);
  const marketAmt = roundAmt(285_000);
  const energyAmt = roundAmt(135_000);
  const waterAmt = roundAmt(68_000);
  const internetAmt = roundAmt(95_000);
  const rentAmt = roundAmt(980_000);
  const goalSavedAmt = roundAmt(850_000);
  const goalTargetAmt = roundAmt(2_500_000);

  const paidBillId = genId('bill');
  const paidTxId = genId('tx');
  const paidDate = addDaysISO(todayIso, -2);
  const sampleReceipt = createSampleReceiptBlob(
    'Internet Hogar',
    `$ ${internetAmt.toLocaleString('es-CO')}`,
    paidDate
  );
  if (sampleReceipt) {
    sampleReceipt.profileId = profileId;
    sampleReceipt.linkedBillId = paidBillId;
    sampleReceipt.linkedTransactionId = paidTxId;
  }

  const tasks: TaskItem[] = [
    {
      id: genId('task'),
      profileId,
      title: 'Sacar turno de vacuna para las perritas',
      categoryId: 'mascotas',
      urgency: 'normal',
      scheduledDate: addDaysISO(todayIso, -6), // Triggers >= 5 days triage!
      completed: false,
      needsConfirmation: false,
      createdAt: addDaysISO(todayIso, -6) + 'T09:00:00.000Z',
      updatedAt: now,
    },
    {
      id: genId('task'),
      profileId,
      title: 'Llamar al técnico de la lavadora',
      categoryId: 'hogar',
      urgency: 'normal',
      scheduledDate: addDaysISO(todayIso, -1), // Carried over from yesterday
      completed: false,
      needsConfirmation: false,
      createdAt: addDaysISO(todayIso, -1) + 'T14:00:00.000Z',
      updatedAt: now,
    },
    {
      id: genId('task'),
      profileId,
      title: 'Enviar resumen mensual del proyecto',
      categoryId: 'trabajo',
      urgency: 'high',
      scheduledDate: todayIso,
      completed: false,
      needsConfirmation: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: genId('task'),
      profileId,
      title: 'Ordenar escritorio y papeles',
      categoryId: 'personal',
      urgency: 'normal',
      scheduledDate: addDaysISO(todayIso, 2),
      completed: false,
      needsConfirmation: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const transactions: FinanceTransaction[] = [
    {
      id: genId('tx'),
      profileId,
      type: 'income',
      title: 'Sueldo del mes',
      amount: salaryAmt,
      date: `${monthKey}-01`,
      monthKey,
      categoryId: 'ingresos',
      needsConfirmation: false,
      createdAt: now,
    },
    {
      id: genId('tx'),
      profileId,
      type: 'expense',
      expenseKind: 'variable',
      title: 'Mercado semanal',
      amount: marketAmt,
      date: addDaysISO(todayIso, -3),
      monthKey,
      categoryId: 'alimentacion',
      needsConfirmation: false,
      createdAt: now,
    },
    {
      id: paidTxId,
      profileId,
      type: 'expense',
      expenseKind: 'fixed',
      title: 'Pago gasto fijo: Internet Hogar',
      amount: internetAmt,
      date: paidDate,
      monthKey,
      categoryId: 'servicios',
      linkedBillId: paidBillId,
      receiptId: sampleReceipt?.id,
      needsConfirmation: false,
      createdAt: now,
    },
  ];

  const bills: BillItem[] = [
    {
      id: genId('bill'),
      profileId,
      title: 'Agua',
      categoryId: 'servicios',
      expectedAmount: waterAmt,
      dueDate: addDaysISO(todayIso, 3),
      monthKey,
      status: 'pending',
      recurring: true,
      needsConfirmation: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: genId('bill'),
      profileId,
      title: 'Energía eléctrica',
      categoryId: 'servicios',
      expectedAmount: energyAmt,
      dueDate: addDaysISO(todayIso, 5),
      monthKey,
      status: 'pending',
      recurring: true,
      needsConfirmation: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: genId('bill'),
      profileId,
      title: 'Arriendo',
      categoryId: 'vivienda',
      expectedAmount: rentAmt,
      dueDate: addDaysISO(todayIso, 6),
      monthKey,
      status: 'pending',
      recurring: true,
      needsConfirmation: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: paidBillId,
      profileId,
      title: 'Internet Hogar',
      categoryId: 'servicios',
      expectedAmount: internetAmt,
      dueDate: addDaysISO(todayIso, -2),
      monthKey,
      status: 'paid',
      recurring: true,
      paidAmount: internetAmt,
      paidDate,
      linkedTransactionId: paidTxId,
      receiptId: sampleReceipt?.id,
      needsConfirmation: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const wishlist: WishlistItem[] = [
    {
      id: genId('wish'),
      profileId,
      title: 'Freidora de aire digital',
      estimatedPrice: roundAmt(290_000),
      priority: 'medium',
      categoryId: 'vivienda',
      status: 'wanted',
      notes: 'Esperar descuento de fin de mes',
      needsConfirmation: false,
      createdAt: now,
    },
    {
      id: genId('wish'),
      profileId,
      title: 'Cama ortopédica para las perritas',
      estimatedPrice: roundAmt(160_000),
      priority: 'high',
      categoryId: 'mascotas_fin',
      status: 'wanted',
      needsConfirmation: false,
      createdAt: now,
    },
  ];

  const goals: SavingsGoal[] = [
    {
      id: genId('goal'),
      profileId,
      title: 'Fondo de emergencia',
      emoji: '🛡️',
      targetAmount: goalTargetAmt,
      savedAmount: goalSavedAmt,
      targetDate: addDaysISO(todayIso, 180),
      color: '#15803D',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: genId('goal'),
      profileId,
      title: 'Viaje de descanso',
      emoji: '✈️',
      targetAmount: roundAmt(1_800_000),
      savedAmount: roundAmt(420_000),
      targetDate: addDaysISO(todayIso, 150),
      color: '#0369A1',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const events: CalendarEvent[] = [
    {
      id: genId('evt'),
      profileId,
      title: 'Control odontológico',
      date: todayIso,
      time: '15:30',
      location: 'Clínica Central',
      color: '#4F46E5',
      needsConfirmation: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: genId('evt'),
      profileId,
      title: 'Cena familiar',
      date: addDaysISO(todayIso, 2),
      time: '20:00',
      location: 'Casa de mamá',
      color: '#C2410C',
      needsConfirmation: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const debts: DebtRecord[] = [
    {
      id: genId('debt'),
      profileId,
      direction: 'owed_to_me',
      personName: 'Sofía',
      initialAmount: roundAmt(80_000),
      sinceDate: addDaysISO(todayIso, -6),
      dueDate: addDaysISO(todayIso, 4),
      reason: 'Pedido compartido',
      payments: [
        {
          id: genId('dpay'),
          amount: roundAmt(30_000),
          date: addDaysISO(todayIso, -2),
          note: 'Primer abono',
          createdAt: now,
        },
      ],
      affectBalanceOnCreate: false,
      needsConfirmation: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: genId('debt'),
      profileId,
      direction: 'i_owe',
      personName: 'Tienda del barrio',
      initialAmount: roundAmt(120_000),
      sinceDate: addDaysISO(todayIso, -12),
      dueDate: addDaysISO(todayIso, 2),
      reason: 'Compra a plazos',
      priority: 'medium',
      totalInstallments: 3,
      payments: [
        {
          id: genId('dpay'),
          amount: roundAmt(40_000),
          date: addDaysISO(todayIso, -5),
          note: 'Cuota 1',
          installmentsCount: 1,
          createdAt: now,
        },
      ],
      affectBalanceOnCreate: false,
      needsConfirmation: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    tasks,
    transactions,
    bills,
    receipts: sampleReceipt ? [sampleReceipt] : [],
    wishlist,
    goals,
    events,
    debts,
  };
}
