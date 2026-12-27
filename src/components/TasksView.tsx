import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  HandCoins,
  Landmark,
  MapPin,
  Pencil,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { buildUnifiedTodayFeed } from '../engine/todayFeed';
import {
  formatDateFullES,
  formatDateShortES,
  formatTime12h,
  todayISO,
} from '../utils/dates';
import { formatMoney } from '../utils/currency';
import { formatBytes } from '../utils/imageCompression';
import { parseDecimalInput, sanitizeDecimalInput } from '../utils/numericInput';
import type { BillItem, TaskItem, UrgencyLevel } from '../types/models';
import { BottomSheet } from './BottomSheet';

export const TasksView: React.FC = () => {
  const {
    activeProfile,
    tasks,
    bills,
    events,
    debts,
    addTask,
    updateTask,
    toggleTaskComplete,
    triageTask,
    deleteTask,
    payBill,
    unconfirmedItems,
    setReviewOpen,
    setActiveTab,
    openFinanceSubTab,
  } = useApp();

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<'all' | 'high'>('all');
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  // Quick pay-bill sheet right inside Hoy
  const [payingBill, setPayingBill] = useState<BillItem | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [payReceiptFile, setPayReceiptFile] = useState<File | null>(null);
  const [paySaving, setPaySaving] = useState(false);

  // Add / edit task form state
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [catId, setCatId] = useState(activeProfile?.taskCategories[0]?.id ?? 'personal');
  const [urgency, setUrgency] = useState<UrgencyLevel>('high');
  const [scheduledDate, setScheduledDate] = useState(todayISO());

  const today = todayISO();
  const feed = useMemo(
    () => buildUnifiedTodayFeed(tasks, bills, events, today, debts),
    [bills, debts, events, tasks, today]
  );

  if (!activeProfile) return null;
  const cur = activeProfile.currency;

  const filteredTasks = feed.todayTasks.filter((item) => {
    if (categoryFilter !== 'all' && item.task.categoryId !== categoryFilter) return false;
    if (urgencyFilter === 'high' && item.task.urgency !== 'high') return false;
    return true;
  });

  // Bills due today/overdue, debts due/overdue, and today's events are ALWAYS "Hoy sí o sí"
  const visibleBills = categoryFilter === 'all' ? feed.todayBills : [];
  const visibleDebts = categoryFilter === 'all' ? feed.todayDebts : [];
  const visibleEvents = categoryFilter === 'all' ? feed.todayEvents : [];
  const hasVisibleTodayItems =
    filteredTasks.length > 0 ||
    visibleBills.length > 0 ||
    visibleDebts.length > 0 ||
    visibleEvents.length > 0;

  const unconfirmedTodayCount = unconfirmedItems.length;

  const openAddSheet = () => {
    setEditingTask(null);
    setCatId(activeProfile.taskCategories[0]?.id ?? 'personal');
    setScheduledDate(today);
    setUrgency('high'); // Things scheduled for today default to "Hoy sí o sí"
    setTitle('');
    setNotes('');
    setShowAddSheet(true);
  };

  const openEditSheet = (task: TaskItem) => {
    setEditingTask(task);
    setTitle(task.title);
    setNotes(task.notes ?? '');
    setCatId(task.categoryId);
    setUrgency(task.urgency);
    setScheduledDate(task.scheduledDate);
    setShowAddSheet(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (editingTask) {
      await updateTask({
        ...editingTask,
        title: title.trim(),
        notes: notes.trim() || undefined,
        categoryId: catId,
        urgency,
        scheduledDate,
      });
    } else {
      await addTask({
        title,
        notes,
        categoryId: catId,
        urgency,
        scheduledDate,
      });
    }
    setShowAddSheet(false);
    setEditingTask(null);
  };

  const openPayBillModal = (bill: BillItem) => {
    setPayingBill(bill);
    setPayAmount(bill.expectedAmount > 0 ? String(bill.expectedAmount) : '');
    setPayDate(today);
    setPayReceiptFile(null);
  };

  const handleConfirmPayBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingBill || paySaving) return;
    const amount = parseDecimalInput(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    setPaySaving(true);
    try {
      await payBill(payingBill.id, {
        amount,
        date: payDate,
        receiptFile: payReceiptFile,
      });
      setPayingBill(null);
      setPayReceiptFile(null);
    } finally {
      setPaySaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">
            Organización
          </p>
          <h1 className="text-2xl font-bold tracking-tight leading-tight">Hoy</h1>
          <p className="text-xs text-muted mt-0.5">{formatDateFullES(today)}</p>
        </div>
        <button
          type="button"
          onClick={openAddSheet}
          className="min-h-[44px] px-4 rounded-xl bg-accent text-xs font-semibold flex items-center gap-1.5 shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nueva tarea
        </button>
      </div>

      {/* Unconfirmed notice strip */}
      {unconfirmedTodayCount > 0 && (
        <button
          type="button"
          onClick={() => setReviewOpen(true)}
          className="w-full min-h-[44px] rounded-2xl bg-accent-soft border px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
        >
          <span className="flex items-center gap-2 text-xs font-semibold">
            <Sparkles className="w-4 h-4 text-accent shrink-0" />
            {unconfirmedTodayCount}{' '}
            {unconfirmedTodayCount === 1
              ? 'elemento auto-organizado'
              : 'elementos auto-organizados'}{' '}
            por confirmar
          </span>
          <span className="text-[11px] font-bold text-accent shrink-0">Revisar</span>
        </button>
      )}

      {/* Filter pills */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setUrgencyFilter((prev) => (prev === 'high' ? 'all' : 'high'))}
          className={`min-h-[38px] px-3.5 rounded-full border text-xs font-medium shrink-0 inline-flex items-center gap-1 transition ${
            urgencyFilter === 'high'
              ? 'bg-red-100 border-red-300 text-red-800 dark:bg-red-500/20 dark:border-red-400/40 dark:text-red-200'
              : 'border-app text-muted bg-[var(--card)]'
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          Hoy sí o sí
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`min-h-[38px] px-3.5 rounded-full border text-xs font-medium shrink-0 transition ${
            categoryFilter === 'all'
              ? 'bg-accent-soft border-[var(--accent)] font-semibold'
              : 'border-app text-muted bg-[var(--card)]'
          }`}
        >
          Todas
        </button>
        {activeProfile.taskCategories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategoryFilter((prev) => (prev === cat.id ? 'all' : cat.id))}
            className={`min-h-[38px] px-3.5 rounded-full border text-xs font-medium shrink-0 inline-flex items-center gap-1 transition ${
              categoryFilter === cat.id
                ? 'bg-accent-soft border-[var(--accent)] font-semibold'
                : 'border-app text-muted bg-[var(--card)]'
            }`}
          >
            <span>{cat.emoji}</span>
            {cat.name}
          </button>
        ))}
      </div>

      {/* Unified Today Feed: Bills due today/overdue + Today events + Today tasks */}
      <section className="space-y-2.5" aria-label="Todo para hoy">
        {!hasVisibleTodayItems ? (
          <div className="app-card rounded-2xl p-6 text-center">
            <p className="text-2xl mb-1.5">🌤️</p>
            <p className="text-sm font-semibold">Día despejado</p>
            <p className="text-xs text-subtle mt-1">
              No hay tareas, recibos ni citas para hoy con este filtro.
            </p>
          </div>
        ) : (
          <>
            {/* Due / overdue bills for today */}
            {visibleBills.map(({ bill, daysOverdue, statusLabel }) => (
              <div
                key={`today-bill-${bill.id}`}
                data-testid="today-bill-card"
                className={`app-card rounded-2xl p-3.5 border-amber-400/70 dark:border-amber-400/50`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                        <Receipt className="w-3 h-3" />
                        Recibo
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                          daysOverdue > 0
                            ? 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200'
                            : 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200'
                        }`}
                      >
                        {daysOverdue > 0 ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : (
                          <Flame className="w-3 h-3" />
                        )}
                        {daysOverdue > 0 ? statusLabel : 'Hoy sí o sí'}
                      </span>
                      {bill.needsConfirmation && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft border">
                          Auto
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold leading-snug">{bill.title}</p>
                    <p className="text-xs text-subtle mt-0.5 tabular-nums">
                      {statusLabel}
                      {bill.expectedAmount > 0
                        ? ` · ${formatMoney(bill.expectedAmount, cur)}`
                        : ' · Sin monto estimado'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openPayBillModal(bill)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-accent text-xs font-semibold shrink-0 flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Pagar
                  </button>
                </div>
              </div>
            ))}

            {/* Due / overdue debts for today */}
            {visibleDebts.map(({ debt, metrics, statusLabel }) => {
              const isOwedToMe = debt.direction === 'owed_to_me';
              const isOverdue = metrics.status === 'overdue';
              return (
                <div
                  key={`today-debt-${debt.id}`}
                  data-testid="today-debt-card"
                  className={`app-card rounded-2xl p-3.5 ${
                    isOwedToMe
                      ? 'border-teal-400/70 dark:border-teal-400/50'
                      : 'border-rose-400/70 dark:border-rose-400/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            isOwedToMe
                              ? 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200'
                              : 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-200'
                          }`}
                        >
                          {isOwedToMe ? (
                            <HandCoins className="w-3 h-3" />
                          ) : (
                            <Landmark className="w-3 h-3" />
                          )}
                          {isOwedToMe ? 'Me deben' : 'Yo debo'}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200">
                          {isOverdue ? (
                            <AlertTriangle className="w-3 h-3" />
                          ) : (
                            <Flame className="w-3 h-3" />
                          )}
                          {isOverdue ? statusLabel : 'Hoy sí o sí'}
                        </span>
                      </div>
                      <p className="text-sm font-semibold leading-snug">
                        {isOwedToMe ? `Cobrar a ${debt.personName}` : `Pagar a ${debt.personName}`}
                      </p>
                      <p className="text-xs text-subtle mt-0.5 tabular-nums">
                        {statusLabel} · {formatMoney(metrics.remainingAmount, cur)}
                        {debt.reason ? ` · ${debt.reason}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openFinanceSubTab(isOwedToMe ? 'me_deben' : 'yo_debo')}
                      className="min-h-[40px] px-3 rounded-xl border border-app text-xs font-semibold text-accent shrink-0"
                    >
                      Ver
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Today's calendar events */}
            {visibleEvents.map((ev) => (
              <div
                key={`today-evt-${ev.id}`}
                data-testid="today-event-card"
                className="app-card rounded-2xl p-3.5 border-sky-400/60 dark:border-sky-400/40"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200">
                        <Calendar className="w-3 h-3" />
                        Cita / Evento
                      </span>
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200">
                        <Flame className="w-3 h-3" />
                        Hoy sí o sí
                      </span>
                      {ev.needsConfirmation && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft border">
                          Auto
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold leading-snug">{ev.title}</p>
                    <div className="flex items-center gap-3 text-xs text-subtle mt-0.5 flex-wrap">
                      {ev.time && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {formatTime12h(ev.time)}
                        </span>
                      )}
                      {ev.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {ev.location}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('calendar')}
                    className="min-h-[40px] px-3 rounded-xl border border-app text-xs font-semibold text-muted shrink-0"
                  >
                    Agenda
                  </button>
                </div>
              </div>
            ))}

            {/* Today's tasks */}
            {filteredTasks.map(({ task, carryLabel, needsTriage }) => {
              const cat = activeProfile.taskCategories.find((c) => c.id === task.categoryId);
              return (
                <div
                  key={task.id}
                  data-testid="task-card"
                  className={`app-card rounded-2xl p-3 transition ${
                    needsTriage ? 'border-amber-400/70 dark:border-amber-400/50' : ''
                  }`}
                >
                  <div className="flex items-start gap-1.5">
                    <button
                      type="button"
                      onClick={() => void toggleTaskComplete(task.id)}
                      aria-label={`Marcar como completada: ${task.title}`}
                      className="w-10 h-10 -ml-1 -mt-1 rounded-xl flex items-center justify-center shrink-0 hover:bg-[var(--surface-elevated)] transition"
                    >
                      <span className="w-6 h-6 rounded-full border-2 border-[var(--border)] flex items-center justify-center">
                        {task.completed && <Check className="w-3.5 h-3.5 text-accent" />}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditSheet(task)}
                      className="min-w-0 flex-1 text-left py-0.5"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        {cat && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--surface-elevated)] text-muted">
                            {cat.emoji} {cat.name}
                          </span>
                        )}
                        {task.urgency === 'high' && (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200">
                            <Flame className="w-3 h-3" />
                            Hoy sí o sí
                          </span>
                        )}
                        {task.needsConfirmation && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft border">
                            Auto
                          </span>
                        )}
                        {carryLabel && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                              needsTriage
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                                : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-700/50 dark:text-zinc-200'
                            }`}
                          >
                            {needsTriage ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : (
                              <CalendarClock className="w-3 h-3" />
                            )}
                            {carryLabel}
                          </span>
                        )}
                      </div>

                      <p className="text-sm font-semibold leading-snug">{task.title}</p>
                      {task.notes && <p className="text-xs text-subtle mt-1">{task.notes}</p>}
                    </button>

                    <div className="flex items-center shrink-0 -mr-1 -mt-1">
                      <button
                        type="button"
                        onClick={() => openEditSheet(task)}
                        aria-label={`Editar tarea ${task.title}`}
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-subtle hover:text-[var(--accent)] hover:bg-accent-soft transition"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteTask(task.id)}
                        aria-label={`Eliminar tarea ${task.title}`}
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-subtle hover:text-red-500 transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Smart overdue triage bar (>= 5 days carried over) */}
                  {needsTriage && (
                    <div className="mt-3 pt-2.5 border-t border-app flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 w-full mb-0.5">
                        Lleva varios días pendiente. ¿Qué hacemos?
                      </span>
                      <button
                        type="button"
                        onClick={() => void triageTask(task.id, 'today')}
                        className="min-h-[40px] px-3 rounded-xl bg-accent-soft border text-xs font-semibold"
                      >
                        Hacer hoy
                      </button>
                      <button
                        type="button"
                        onClick={() => void triageTask(task.id, 'tomorrow')}
                        className="min-h-[40px] px-3 rounded-xl border border-app text-xs font-medium text-muted"
                      >
                        Mañana
                      </button>
                      <button
                        type="button"
                        onClick={() => void triageTask(task.id, 'next_week')}
                        className="min-h-[40px] px-3 rounded-xl border border-app text-xs font-medium text-muted"
                      >
                        Próx. semana
                      </button>
                      <button
                        type="button"
                        onClick={() => void triageTask(task.id, 'discard')}
                        className="min-h-[40px] px-3 rounded-xl border border-red-200 dark:border-red-500/30 text-xs font-medium text-red-600 dark:text-red-300"
                      >
                        Descartar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </section>

      {/* Collapsible Unified Upcoming (tasks + future bills + future events) */}
      {feed.upcomingAll.length > 0 && (
        <section className="app-card rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowUpcoming((p) => !p)}
            className="w-full min-h-[50px] px-4 py-3 flex items-center justify-between text-xs font-semibold text-muted"
          >
            <span className="tabular-nums">Próximas ({feed.upcomingAll.length})</span>
            {showUpcoming ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {showUpcoming && (
            <div className="border-t border-app">
              <p className="px-4 py-2 text-[11px] text-subtle bg-[var(--surface-elevated)]/60">
                Programado para otros días · aparecerá en <strong>Hoy</strong> cuando llegue su fecha.
              </p>
              <div className="divide-y divide-[var(--border)]">
                {feed.upcomingAll.map((item) => {
                  const badge =
                    item.kind === 'bill'
                      ? {
                          label: 'Recibo',
                          cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
                        }
                      : item.kind === 'debt'
                        ? {
                            label: item.debtDirection === 'owed_to_me' ? 'Me deben' : 'Yo debo',
                            cls:
                              item.debtDirection === 'owed_to_me'
                                ? 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200'
                                : 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-200',
                          }
                        : item.kind === 'event'
                          ? {
                              label: 'Evento',
                              cls: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200',
                            }
                          : {
                              label: 'Tarea',
                              cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200',
                            };

                  return (
                    <div
                      key={`${item.kind}-${item.id}`}
                      data-testid="upcoming-item"
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (item.kind === 'task' && item.task) openEditSheet(item.task);
                          else if (item.kind === 'bill') setActiveTab('finance');
                          else if (item.kind === 'debt')
                            openFinanceSubTab(
                              item.debtDirection === 'owed_to_me' ? 'me_deben' : 'yo_debo'
                            );
                          else setActiveTab('calendar');
                        }}
                        className="min-w-0 flex-1 text-left py-0.5"
                      >
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="text-[11px] font-semibold text-accent tabular-nums">
                            {formatDateShortES(item.date, today)}
                            {item.time ? ` · ${formatTime12h(item.time)}` : ''}
                          </span>
                        </div>
                        <p className="text-sm font-medium truncate">{item.title}</p>
                        {(item.kind === 'bill' || item.kind === 'debt') &&
                          item.amount !== undefined &&
                          item.amount > 0 && (
                            <p className="text-[11px] text-subtle tabular-nums">
                              {formatMoney(item.amount, cur)}
                            </p>
                          )}
                      </button>

                      {item.kind === 'task' && item.task ? (
                        <button
                          type="button"
                          onClick={() => void toggleTaskComplete(item.task!.id)}
                          aria-label={`Completar ${item.title}`}
                          className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 hover:bg-[var(--surface-elevated)]"
                        >
                          <span className="w-6 h-6 rounded-full border border-app flex items-center justify-center">
                            <Check className="w-3.5 h-3.5 text-subtle" />
                          </span>
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Collapsible Completed Today */}
      {feed.completedToday.length > 0 && (
        <section className="app-card rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowCompleted((p) => !p)}
            className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between text-xs font-semibold text-muted"
          >
            <span className="tabular-nums">
              Completadas hoy ({feed.completedToday.length})
            </span>
            {showCompleted ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {showCompleted && (
            <div className="border-t border-app divide-y divide-[var(--border)]">
              {feed.completedToday.map((task) => (
                <div key={task.id} className="px-3 py-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleTaskComplete(task.id)}
                    aria-label={`Desmarcar ${task.title}`}
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  >
                    <span className="w-6 h-6 rounded-full bg-accent flex items-center justify-center">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  </button>
                  <p className="text-sm text-subtle line-through truncate">{task.title}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Add / Edit Task Sheet */}
      <BottomSheet
        open={showAddSheet}
        title={editingTask ? 'Editar tarea' : 'Nueva tarea'}
        onClose={() => {
          setShowAddSheet(false);
          setEditingTask(null);
        }}
        footer={
          <button
            type="submit"
            form="task-editor-form"
            className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm"
          >
            {editingTask ? 'Guardar cambios' : 'Guardar tarea'}
          </button>
        }
      >
        <form id="task-editor-form" onSubmit={handleSaveTask} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Tarea</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="¿Qué necesitas hacer?"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Notas (opcional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detalles extra…"
              className="w-full px-3.5 py-2.5 rounded-xl border border-app bg-[var(--card)] text-base resize-none focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">Categoría</label>
              <select
                value={catId}
                onChange={(e) => setCatId(e.target.value)}
                className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm font-medium"
              >
                {activeProfile.taskCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">Fecha</label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm font-medium tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setUrgency('normal')}
              className={`min-h-[46px] rounded-xl border text-xs font-semibold ${
                urgency === 'normal' ? 'bg-accent-soft border-[var(--accent)]' : 'border-app text-muted'
              }`}
            >
              Puede esperar
            </button>
            <button
              type="button"
              onClick={() => setUrgency('high')}
              className={`min-h-[46px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 ${
                urgency === 'high'
                  ? 'bg-red-100 border-red-300 text-red-800 dark:bg-red-500/20 dark:text-red-200'
                  : 'border-app text-muted'
              }`}
            >
              <Flame className="w-4 h-4" />
              Hoy sí o sí
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Quick Pay Bill Sheet directly inside Hoy */}
      <BottomSheet
        open={Boolean(payingBill)}
        title={payingBill ? `Pagar: ${payingBill.title}` : 'Pagar recibo'}
        onClose={() => setPayingBill(null)}
        footer={
          <button
            type="submit"
            form="hoy-pay-bill-form"
            disabled={paySaving}
            className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm disabled:opacity-60"
          >
            {paySaving ? 'Comprimiendo y guardando…' : 'Confirmar pago'}
          </button>
        }
      >
        <form id="hoy-pay-bill-form" onSubmit={handleConfirmPayBill} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">Monto pagado</label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(sanitizeDecimalInput(e.target.value))}
                placeholder={`Monto (${cur})`}
                className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">Fecha de pago</label>
              <input
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted mb-1.5">
              Comprobante (opcional, se comprime solo)
            </label>
            <label className="w-full min-h-[68px] rounded-2xl border-2 border-dashed border-app bg-[var(--card)] flex flex-col items-center justify-center gap-1 cursor-pointer hover:border-[var(--accent)] transition px-3 py-3">
              <Camera className="w-5 h-5 text-accent" />
              <span className="text-xs font-medium text-muted text-center">
                {payReceiptFile
                  ? `${payReceiptFile.name} (${formatBytes(payReceiptFile.size)})`
                  : 'Tomar foto o elegir imagen'}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => setPayReceiptFile(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
};
