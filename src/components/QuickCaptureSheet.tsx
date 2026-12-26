import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  Heart,
  Mic,
  MicOff,
  Pencil,
  Receipt,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  parseQuickCapture,
  pickDefaultCategoryForModule,
} from '../engine/quickCaptureParser';
import type { CaptureTargetModule, ParsedCaptureItem } from '../types/models';
import { formatDateShortES, formatTime12h, todayISO } from '../utils/dates';
import { formatMoney } from '../utils/currency';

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
    label: 'Recibo / Pago',
    short: 'Recibo',
    icon: Receipt,
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  },
  expense: {
    label: 'Gasto hecho',
    short: 'Gasto',
    icon: TrendingDown,
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
  },
  income: {
    label: 'Ingreso / Sueldo',
    short: 'Ingreso',
    icon: TrendingUp,
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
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
  'mi mamá me acaba de pagar 100.000 y gasté 25 mil en almuerzo',
  'comprar comida de las perritas, pagar el agua y reunión el jueves a las 4 pm',
  'ya pagué el internet $95.000, urgente revisar informe y cita médica mañana a las 10 am',
];

interface ItemEditOverride {
  module?: CaptureTargetModule;
  categoryId?: string;
  title?: string;
  amount?: number;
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
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  useEffect(() => {
    if (quickCaptureOpen) {
      window.setTimeout(() => inputRef.current?.focus(), 80);
    } else {
      recognitionRef.current?.stop();
      setListening(false);
    }
  }, [quickCaptureOpen]);

  useEffect(() => {
    if (!quickCaptureOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQuickCaptureOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [quickCaptureOpen, setQuickCaptureOpen]);

  const parsedItems = useMemo<ParsedCaptureItem[]>(() => {
    if (!activeProfile || !text.trim()) return [];
    const base = parseQuickCapture(
      text,
      activeProfile.taskCategories,
      activeProfile.expenseCategories
    );
    return base.map((item, idx) => {
      const ov = overrides[idx];
      if (!ov) return item;
      const nextModule = ov.module ?? item.module;
      const nextCategoryId =
        ov.categoryId ??
        (ov.module && ov.module !== item.module
          ? pickDefaultCategoryForModule(
              nextModule,
              item.rawText,
              activeProfile.taskCategories,
              activeProfile.expenseCategories
            )
          : item.categoryId);
      return {
        ...item,
        module: nextModule,
        categoryId: nextCategoryId,
        title: ov.title !== undefined ? ov.title : item.title,
        amount: ov.amount !== undefined ? ov.amount : item.amount,
      };
    });
  }, [activeProfile, overrides, text]);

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
      await commitParsedCapture(parsedItems);
      setText('');
      setOverrides({});
      setEditingIdx(null);
    } finally {
      setSaving(false);
    }
  };

  if (!quickCaptureOpen || !activeProfile) return null;

  const today = todayISO();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end justify-center animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) setQuickCaptureOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bandeja Rápida"
        className="app-surface w-full max-w-[480px] rounded-t-3xl border-t border-app shadow-2xl max-h-[90dvh] flex flex-col animate-sheet-up safe-bottom"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-app">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-accent-soft border flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-accent" />
            </span>
            <div>
              <h2 className="text-base font-bold leading-tight">Bandeja Rápida</h2>
              <p className="text-[11px] text-subtle">
                Escribe natural. Separo y organizo por ti.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setQuickCaptureOpen(false)}
            aria-label="Cerrar Bandeja Rápida"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-muted hover:bg-[var(--surface-elevated)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div className="relative">
            <textarea
              ref={inputRef}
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
              className="w-full rounded-2xl border border-app bg-[var(--card)] p-3.5 pr-12 text-sm leading-relaxed resize-none focus:outline-none focus:border-[var(--accent)]"
            />
            {speechSupported && (
              <button
                type="button"
                onClick={toggleVoice}
                aria-label={listening ? 'Detener dictado' : 'Dictar por voz'}
                className={`absolute right-2.5 bottom-3 w-9 h-9 rounded-xl flex items-center justify-center transition ${
                  listening
                    ? 'bg-red-500 text-white animate-pulse'
                    : 'bg-[var(--surface-elevated)] text-muted'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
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
                    className="app-card text-left px-3.5 py-2.5 rounded-xl text-xs text-muted hover:border-[var(--accent)] transition"
                  >
                    “{ex}”
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Real-time parsed preview */}
          {parsedItems.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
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
                  item.module === 'wishlist';

                return (
                  <div
                    key={`${item.id}-${idx}`}
                    data-testid="parsed-preview-item"
                    className="app-card rounded-2xl p-3 space-y-2.5"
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
                          {item.urgency === 'high' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300">
                              Hoy sí o sí
                            </span>
                          )}
                          <span className="text-[10px] text-subtle">{item.reason}</span>
                        </div>

                        {!isEditing ? (
                          <>
                            <p className="text-sm font-semibold leading-snug">{item.title}</p>
                            <p className="text-[11px] text-subtle mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                              <span>{formatDateShortES(item.date, today)}</span>
                              {item.time && <span>· {formatTime12h(item.time)}</span>}
                              {item.amount !== undefined && (
                                <span>· {formatMoney(item.amount, activeProfile.currency)}</span>
                              )}
                              {item.module !== 'event' && cat && (
                                <span>
                                  · {cat.emoji} {cat.name}
                                </span>
                              )}
                            </p>
                          </>
                        ) : (
                          <div className="space-y-2 pt-1">
                            <input
                              type="text"
                              value={item.title}
                              onChange={(e) =>
                                setOverrides((prev) => ({
                                  ...prev,
                                  [idx]: { ...prev[idx], title: e.target.value },
                                }))
                              }
                              aria-label="Editar título"
                              className="w-full min-h-[38px] px-2.5 rounded-xl border border-app bg-transparent text-xs font-medium focus:outline-none focus:border-[var(--accent)]"
                            />
                            {supportsAmount && (
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.amount ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setOverrides((prev) => ({
                                    ...prev,
                                    [idx]: {
                                      ...prev[idx],
                                      amount: raw === '' ? undefined : Number(raw),
                                    },
                                  }));
                                }}
                                placeholder={`Monto (${activeProfile.currency})`}
                                aria-label="Editar monto"
                                className="w-full min-h-[38px] px-2.5 rounded-xl border border-app bg-transparent text-xs tabular-nums focus:outline-none focus:border-[var(--accent)]"
                              />
                            )}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setEditingIdx((prev) => (prev === idx ? null : idx))}
                        aria-label={isEditing ? 'Listo de editar' : `Editar ${item.title}`}
                        className={`min-h-[30px] px-2 rounded-lg border text-[10px] font-semibold inline-flex items-center gap-1 shrink-0 transition ${
                          isEditing
                            ? 'bg-accent-soft border-[var(--accent)] text-accent'
                            : 'border-app text-subtle'
                        }`}
                      >
                        <Pencil className="w-3 h-3" />
                        {isEditing ? 'Listo' : 'Editar'}
                      </button>
                    </div>

                    {/* Inline category selector for non-event modules */}
                    {item.module !== 'event' && categoryList.length > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-semibold text-subtle shrink-0">
                          Categoría:
                        </span>
                        <select
                          aria-label={`Categoría para ${item.title}`}
                          value={item.categoryId}
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [idx]: { ...prev[idx], categoryId: e.target.value },
                            }))
                          }
                          className="flex-1 min-h-[32px] px-2 rounded-lg border border-app bg-[var(--surface)] text-[11px] font-medium focus:outline-none focus:border-[var(--accent)]"
                        >
                          {categoryList.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.emoji} {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* 1-tap module override */}
                    <div className="grid grid-cols-6 gap-1 pt-0.5">
                      {(['task', 'bill', 'expense', 'income', 'wishlist', 'event'] as CaptureTargetModule[]).map(
                        (mod) => (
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
                            className={`px-1 py-1.5 rounded-lg text-[10px] font-medium text-center border transition truncate ${
                              item.module === mod
                                ? 'bg-accent-soft border-[var(--accent)] font-semibold'
                                : 'border-app text-subtle'
                            }`}
                          >
                            {MODULE_META[mod].short}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="px-5 pt-3 pb-4 border-t border-app flex gap-2">
          <button
            type="button"
            disabled={parsedItems.length === 0 || saving}
            onClick={() => void handleSave()}
            className="w-full min-h-[48px] rounded-2xl bg-accent font-semibold text-sm shadow-sm disabled:opacity-45 active:scale-[0.99] transition"
          >
            {saving
              ? 'Guardando…'
              : parsedItems.length <= 1
                ? 'Guardar y organizar'
                : `Guardar ${parsedItems.length} elementos`}
          </button>
        </div>
      </div>
    </div>
  );
};
