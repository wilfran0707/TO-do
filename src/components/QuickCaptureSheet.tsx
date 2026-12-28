import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  HandCoins,
  Heart,
  Landmark,
  Mic,
  MicOff,
  Pencil,
  Receipt,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  parseQuickCapture,
  pickDefaultCategoryForModule,
} from '../engine/quickCaptureParser';
import type { CaptureTargetModule, ParsedCaptureItem } from '../types/models';
import { formatDateShortES, formatTime12h, todayISO } from '../utils/dates';
import { formatMoney } from '../utils/currency';
import { parseDecimalInput, sanitizeDecimalInput } from '../utils/numericInput';
import { BottomSheet } from './BottomSheet';

export const MODULE_META: Record<
  CaptureTargetModule,
  { label: string; short: string; icon: React.ComponentType<{ className?: string }>; badgeClass: string }
> = {
  task: {
    label: 'Tarea',
    short: 'Tarea',
    icon: CheckSquare,
    badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200',
  },
  bill: {
    label: 'Gasto fijo',
    short: 'G. fijo',
    icon: Receipt,
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  },
  expense: {
    label: 'Gasto variable',
    short: 'G. variable',
    icon: TrendingDown,
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
  },
  income: {
    label: 'Ingreso / Sueldo',
    short: 'Ingreso',
    icon: TrendingUp,
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
  },
  owed_to_me: {
    label: 'Me deben',
    short: 'Me deben',
    icon: HandCoins,
    badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200',
  },
  i_owe: {
    label: 'Yo debo',
    short: 'Yo debo',
    icon: Landmark,
    badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-200',
  },
  wishlist: {
    label: 'Deseo / Compra',
    short: 'Deseo',
    icon: Heart,
    badgeClass: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-500/20 dark:text-fuchsia-200',
  },
  event: {
    label: 'Evento / Cita',
    short: 'Evento',
    icon: Calendar,
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200',
  },
};

const QUICK_EXAMPLES = [
  'María me debe 50.000 desde hoy por un pedido',
  'Le debo 80.000 a Carlos desde hoy por el almuerzo',
  'comprar comida de las perritas, pagar el agua y reunión el jueves a las 4 pm',
];

interface ItemEditOverride {
  module?: CaptureTargetModule;
  categoryId?: string;
  title?: string;
  amountText?: string;
  date?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const QuickCaptureSheet: React.FC = () => {
  const { activeProfile, quickCaptureOpen, setQuickCaptureOpen, commitParsedCapture } = useApp();
  const [text, setText] = useState('');
  const [overrides, setOverrides] = useState<Record<number, ItemEditOverride>>({});
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  useEffect(() => {
    if (!quickCaptureOpen) {
      recognitionRef.current?.stop();
      setListening(false);
    }
  }, [quickCaptureOpen]);

  // Split base parsing from overrides so editing a field NEVER re-runs NLP or regenerates keys/IDs!
  const baseParsedItems = useMemo<ParsedCaptureItem[]>(() => {
    if (!activeProfile || !text.trim()) return [];
    return parseQuickCapture(
      text,
      activeProfile.taskCategories,
      activeProfile.expenseCategories
    );
  }, [activeProfile, text]);

  const parsedItems = useMemo<Array<ParsedCaptureItem & { amountText: string }>>(() => {
    if (!activeProfile) return [];
    return baseParsedItems.map((item, idx) => {
      const ov = overrides[idx];
      const nextModule = ov?.module ?? item.module;
      const nextCategoryId =
        ov?.categoryId ??
        (ov?.module && ov.module !== item.module
          ? pickDefaultCategoryForModule(
              nextModule,
              item.rawText,
              activeProfile.taskCategories,
              activeProfile.expenseCategories
            )
          : item.categoryId);
      const amountText =
        ov?.amountText !== undefined
          ? ov.amountText
          : item.amount !== undefined
            ? String(item.amount)
            : '';
      const parsedAmount = amountText.trim() ? parseDecimalInput(amountText) : undefined;
      return {
        ...item,
        module: nextModule,
        categoryId: nextCategoryId,
        title: ov?.title !== undefined ? ov.title : item.title,
        date: ov?.date !== undefined ? ov.date : item.date,
        amount:
          parsedAmount !== undefined && Number.isFinite(parsedAmount) && parsedAmount >= 0
            ? parsedAmount
            : undefined,
        amountText,
      };
    });
  }, [activeProfile, baseParsedItems, overrides]);

  const toggleVoice = () => {
    if (!speechSupported) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = 'es-CO';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (ev) => {
      const chunks: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        chunks.push(ev.results[i][0].transcript);
      }
      const spoken = chunks.join(' ').trim();
      if (spoken) {
        setText((prev) => (prev.trim() ? `${prev.trim()}, ${spoken}` : spoken));
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSave = async () => {
    if (parsedItems.length === 0 || saving) return;
    setSaving(true);
    try {
      await commitParsedCapture(
        parsedItems.map(({ amountText: _at, ...rest }) => rest)
      );
      setText('');
      setOverrides({});
      setEditingIdx(null);
    } finally {
      setSaving(false);
    }
  };

  if (!activeProfile) return null;

  const today = todayISO();

  return (
    <BottomSheet
      open={quickCaptureOpen}
      title="Bandeja Rápida"
      subtitle="Escribe natural. Separo y organizo por ti."
      icon={
        <span className="w-9 h-9 rounded-xl bg-accent-soft border flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-accent" />
        </span>
      }
      onClose={() => setQuickCaptureOpen(false)}
      footer={
        <button
          type="button"
          disabled={parsedItems.length === 0 || saving}
          onClick={() => void handleSave()}
          className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm shadow-sm disabled:opacity-45 active:scale-[0.99] transition"
        >
          {saving
            ? 'Guardando…'
            : parsedItems.length <= 1
              ? 'Guardar y organizar'
              : `Guardar ${parsedItems.length} elementos`}
        </button>
      }
    >
      <div className="space-y-4">
        <div className="relative">
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setOverrides({});
              setEditingIdx(null);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              }
            }}
            rows={3}
            placeholder="Ej: comprar comida de las perritas, pagar el agua y reunión el jueves a las 4 pm"
            className="w-full rounded-2xl border border-app bg-[var(--card)] p-3.5 pr-14 text-base leading-relaxed resize-none focus:outline-none focus:border-[var(--accent)]"
          />
          {speechSupported && (
            <button
              type="button"
              onClick={toggleVoice}
              aria-label={listening ? 'Detener dictado' : 'Dictar por voz'}
              className={`absolute right-2.5 bottom-3 w-11 h-11 rounded-xl flex items-center justify-center transition ${
                listening
                  ? 'bg-red-500 text-white animate-pulse'
                  : 'bg-[var(--surface-elevated)] text-muted'
              }`}
            >
              {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
          )}
        </div>

        {/* Example chips when empty */}
        {!text.trim() && (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-subtle uppercase tracking-wide">
              Prueba un ejemplo
            </p>
            <div className="flex flex-col gap-2">
              {QUICK_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setText(ex)}
                  className="app-card text-left px-3.5 py-3 min-h-[44px] rounded-xl text-xs text-muted hover:border-[var(--accent)] transition"
                >
                  “{ex}”
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Real-time parsed preview with STABLE keys so inputs never unmount or close the keyboard */}
        {parsedItems.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted">
                Vista previa inteligente ({parsedItems.length})
              </span>
              <span className="text-[11px] text-subtle">
                Entra como <strong className="font-medium">Por confirmar</strong>
              </span>
            </div>

            {parsedItems.map((item, idx) => {
              const meta = MODULE_META[item.module];
              const Icon = meta.icon;
              const categoryList =
                item.module === 'task'
                  ? activeProfile.taskCategories
                  : activeProfile.expenseCategories;
              const cat = categoryList.find((c) => c.id === item.categoryId);
              const isEditing = editingIdx === idx;
              const supportsAmount =
                item.module === 'income' ||
                item.module === 'expense' ||
                item.module === 'bill' ||
                item.module === 'owed_to_me' ||
                item.module === 'i_owe' ||
                item.module === 'wishlist';
              const isDebtModule = item.module === 'owed_to_me' || item.module === 'i_owe';

              return (
                <div
                  key={idx}
                  data-testid="parsed-preview-item"
                  className="app-card rounded-2xl p-3.5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${meta.badgeClass}`}
                        >
                          <Icon className="w-3 h-3" />
                          {meta.label}
                        </span>
                        {(item.module === 'task' || item.module === 'bill' || item.module === 'event') &&
                          item.date <= today &&
                          (item.urgency === 'high' || item.module === 'bill' || item.module === 'event') && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300">
                              Hoy sí o sí
                            </span>
                          )}
                      </div>
                      <p className="text-[10px] text-subtle mb-1">{item.reason}</p>

                      {!isEditing ? (
                        <>
                          <p className="text-sm font-semibold leading-snug">{item.title}</p>
                          <p className="text-xs text-subtle mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                            <span className="font-medium text-accent">
                              {item.module === 'task' || item.module === 'bill' || item.module === 'event'
                                ? item.date <= today
                                  ? 'Sale hoy'
                                  : `Saldrá el ${formatDateShortES(item.date, today)}`
                                : formatDateShortES(item.date, today)}
                            </span>
                            {item.time && <span>· {formatTime12h(item.time)}</span>}
                            {item.amount !== undefined && (
                              <span>· {formatMoney(item.amount, activeProfile.currency)}</span>
                            )}
                            {item.module !== 'event' && !isDebtModule && cat && (
                              <span>
                                · {cat.emoji} {cat.name}
                              </span>
                            )}
                            {isDebtModule && item.debtMeta?.personName && (
                              <span>· 👤 {item.debtMeta.personName}</span>
                            )}
                          </p>
                        </>
                      ) : (
                        <div className="space-y-2.5 pt-1">
                          <div>
                            <label className="block text-[11px] font-semibold text-muted mb-1">
                              Título
                            </label>
                            <input
                              type="text"
                              value={item.title}
                              onChange={(e) => {
                                const val = e.target.value;
                                setOverrides((prev) => ({
                                  ...prev,
                                  [idx]: { ...prev[idx], title: val },
                                }));
                              }}
                              aria-label="Editar título"
                              className="w-full min-h-[44px] px-3 rounded-xl border border-app bg-transparent text-base font-medium focus:outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-muted mb-1">
                              Fecha
                            </label>
                            <input
                              type="date"
                              value={item.date}
                              onChange={(e) => {
                                const val = e.target.value;
                                setOverrides((prev) => ({
                                  ...prev,
                                  [idx]: { ...prev[idx], date: val },
                                }));
                              }}
                              aria-label="Editar fecha"
                              className="w-full min-h-[44px] px-3 rounded-xl border border-app bg-transparent text-base tabular-nums focus:outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                          {supportsAmount && (
                            <div>
                              <label className="block text-[11px] font-semibold text-muted mb-1">
                                Monto ({activeProfile.currency})
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={item.amountText}
                                onChange={(e) => {
                                  const cleaned = sanitizeDecimalInput(e.target.value);
                                  setOverrides((prev) => ({
                                    ...prev,
                                    [idx]: { ...prev[idx], amountText: cleaned },
                                  }));
                                }}
                                placeholder={`Monto (${activeProfile.currency})`}
                                aria-label="Editar monto"
                                className="w-full min-h-[44px] px-3 rounded-xl border border-app bg-transparent text-base tabular-nums focus:outline-none focus:border-[var(--accent)]"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setEditingIdx((prev) => (prev === idx ? null : idx))}
                      aria-label={isEditing ? 'Listo de editar' : `Editar ${item.title}`}
                      className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition ${
                        isEditing
                          ? 'bg-accent-soft border-[var(--accent)] text-accent'
                          : 'border-app text-muted'
                      }`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      {isEditing ? 'Listo' : 'Editar'}
                    </button>
                  </div>

                  {/* Inline category selector for non-event/non-debt modules */}
                  {item.module !== 'event' && !isDebtModule && categoryList.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-subtle shrink-0">
                        Categoría:
                      </span>
                      <select
                        aria-label={`Categoría para ${item.title}`}
                        value={item.categoryId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setOverrides((prev) => ({
                            ...prev,
                            [idx]: { ...prev[idx], categoryId: val },
                          }));
                        }}
                        className="flex-1 min-h-[40px] px-2.5 rounded-xl border border-app bg-[var(--surface)] text-xs font-medium focus:outline-none focus:border-[var(--accent)]"
                      >
                        {categoryList.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.emoji} {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Spacious 4-column mobile-friendly module selector (2 rows of 4) */}
                  <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                    {(
                      [
                        'task',
                        'bill',
                        'expense',
                        'income',
                        'owed_to_me',
                        'i_owe',
                        'wishlist',
                        'event',
                      ] as CaptureTargetModule[]
                    ).map((mod) => (
                      <button
                        key={mod}
                        type="button"
                        onClick={() =>
                          setOverrides((prev) => ({
                            ...prev,
                            [idx]: {
                              ...prev[idx],
                              module: mod,
                              categoryId: undefined,
                            },
                          }))
                        }
                        className={`min-h-[40px] px-1 rounded-xl text-[11px] font-medium text-center border transition truncate ${
                          item.module === mod
                            ? 'bg-accent-soft border-[var(--accent)] font-semibold'
                            : 'border-app text-muted'
                        }`}
                      >
                        {MODULE_META[mod].short}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
