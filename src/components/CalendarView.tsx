import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  HandCoins,
  Landmark,
  MapPin,
  Plus,
  Receipt,
  Trash2,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { useApp } from '../state/AppContext';
import { computeDebtMetrics } from '../engine/debtsEngine';
import {
  WEEKDAYS_SHORT_ES,
  formatDateFullES,
  formatMonthES,
  formatTime12h,
  getMonthCalendarGrid,
  monthKeyFromISO,
  shiftMonthKey,
  todayISO,
} from '../utils/dates';
import { formatMoney } from '../utils/currency';
import {
  buildBillReminderIcs,
  buildDebtReminderIcs,
  buildEventIcs,
  downloadIcsFile,
} from '../utils/icsExport';

export const CalendarView: React.FC = () => {
  const {
    activeProfile,
    events,
    bills,
    tasks,
    debts,
    addEvent,
    deleteEvent,
    toggleCalendarLayer,
    openFinanceSection,
  } = useApp();

  const today = todayISO();
  const [monthKey, setMonthKey] = useState(monthKeyFromISO(today));
  const [selectedDate, setSelectedDate] = useState(today);
  const [showAddModal, setShowAddModal] = useState(false);

  // Add Event form state
  const [eTitle, setETitle] = useState('');
  const [eDate, setEDate] = useState(today);
  const [eTime, setETime] = useState('10:00');
  const [eLocation, setELocation] = useState('');
  const [eNotes, setENotes] = useState('');

  const cells = useMemo(() => getMonthCalendarGrid(monthKey), [monthKey]);

  const showBills = activeProfile?.calendarLayers.showBills ?? false;
  const showTasks = activeProfile?.calendarLayers.showTasks ?? false;
  const showDebts = activeProfile?.calendarLayers.showDebts ?? true;

  const datedDebts = useMemo(
    () =>
      debts
        .map((debt) => ({ debt, metrics: computeDebtMetrics(debt, today) }))
        .filter(({ metrics }) => metrics.status !== 'paid' && Boolean(metrics.effectiveDueDate)),
    [debts, today]
  );

  // Index dots by ISO date
  const dotsByDate = useMemo(() => {
    const map = new Map<
      string,
      { hasEvent: boolean; hasBill: boolean; hasTask: boolean; hasDebt: boolean }
    >();
    const touch = (iso: string) => {
      if (!map.has(iso))
        map.set(iso, { hasEvent: false, hasBill: false, hasTask: false, hasDebt: false });
      return map.get(iso)!;
    };
    for (const ev of events) touch(ev.date).hasEvent = true;
    if (showBills) {
      for (const b of bills) {
        if (b.status === 'pending') touch(b.dueDate).hasBill = true;
      }
    }
    if (showTasks) {
      for (const t of tasks) {
        if (!t.completed && !t.discarded) touch(t.scheduledDate).hasTask = true;
      }
    }
    if (showDebts) {
      for (const { metrics } of datedDebts) {
        if (metrics.effectiveDueDate) touch(metrics.effectiveDueDate).hasDebt = true;
      }
    }
    return map;
  }, [bills, datedDebts, events, showBills, showDebts, showTasks, tasks]);

  const selectedEvents = useMemo(
    () =>
      events
        .filter((e) => e.date === selectedDate)
        .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99')),
    [events, selectedDate]
  );

  const selectedBills = useMemo(
    () => (showBills ? bills.filter((b) => b.dueDate === selectedDate) : []),
    [bills, selectedDate, showBills]
  );

  const selectedTasks = useMemo(
    () =>
      showTasks
        ? tasks.filter((t) => !t.discarded && t.scheduledDate === selectedDate)
        : [],
    [selectedDate, showTasks, tasks]
  );

  const selectedDebts = useMemo(
    () =>
      showDebts
        ? datedDebts.filter(({ metrics }) => metrics.effectiveDueDate === selectedDate)
        : [],
    [datedDebts, selectedDate, showDebts]
  );

  if (!activeProfile) return null;

  const openAddEvent = () => {
    setETitle('');
    setEDate(selectedDate);
    setETime('10:00');
    setELocation('');
    setENotes('');
    setShowAddModal(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eTitle.trim()) return;
    await addEvent({
      title: eTitle,
      date: eDate,
      time: eTime || undefined,
      location: eLocation || undefined,
      notes: eNotes || undefined,
      color: '#4F46E5',
    });
    setSelectedDate(eDate);
    setMonthKey(monthKeyFromISO(eDate));
    setShowAddModal(false);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">
            Calendario y Agenda
          </p>
          <h1 className="text-2xl font-bold tracking-tight leading-tight">
            {formatMonthES(monthKey)}
          </h1>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
            aria-label="Mes anterior"
            className="w-10 h-10 rounded-xl border border-app bg-[var(--card)] flex items-center justify-center text-muted"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
            aria-label="Mes siguiente"
            className="w-10 h-10 rounded-xl border border-app bg-[var(--card)] flex items-center justify-center text-muted"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={openAddEvent}
            aria-label="Nuevo evento"
            className="w-10 h-10 rounded-xl bg-accent flex items-center justify-center shadow-sm"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Optional Layer Toggles */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          role="switch"
          aria-checked={showBills}
          onClick={() => void toggleCalendarLayer('showBills')}
          className={`min-h-[36px] px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition ${
            showBills
              ? 'bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-500/20 dark:border-amber-400/40 dark:text-amber-200'
              : 'border-app bg-[var(--card)] text-muted'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-amber-500" />
          Gastos fijos
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={showTasks}
          onClick={() => void toggleCalendarLayer('showTasks')}
          className={`min-h-[36px] px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition ${
            showTasks
              ? 'bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-500/20 dark:border-emerald-400/40 dark:text-emerald-200'
              : 'border-app bg-[var(--card)] text-muted'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          Tareas
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={showDebts}
          onClick={() => void toggleCalendarLayer('showDebts')}
          className={`min-h-[36px] px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition ${
            showDebts
              ? 'bg-rose-100 border-rose-300 text-rose-800 dark:bg-rose-500/20 dark:border-rose-400/40 dark:text-rose-200'
              : 'border-app bg-[var(--card)] text-muted'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-rose-500" />
          Deudas
        </button>
      </div>

      {/* Monthly Grid */}
      <div className="app-card rounded-3xl p-3">
        <div className="grid grid-cols-7 mb-1.5">
          {WEEKDAYS_SHORT_ES.map((wd) => (
            <span
              key={wd}
              className="text-center text-[10px] font-semibold text-subtle uppercase py-1"
            >
              {wd}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1">
          {cells.map((cell) => {
            const isSelected = cell.iso === selectedDate;
            const isToday = cell.iso === today;
            const dots = dotsByDate.get(cell.iso);
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelectedDate(cell.iso)}
                className={`h-11 rounded-xl flex flex-col items-center justify-center gap-0.5 transition ${
                  isSelected
                    ? 'bg-accent font-bold'
                    : isToday
                      ? 'bg-accent-soft border font-bold'
                      : cell.inCurrentMonth
                        ? 'hover:bg-[var(--surface-elevated)]'
                        : 'opacity-35'
                }`}
              >
                <span className="text-xs tabular-nums leading-none">{cell.day}</span>
                <span className="flex items-center gap-0.5 h-1.5">
                  {dots?.hasEvent && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-white' : 'bg-[var(--accent)]'
                      }`}
                    />
                  )}
                  {dots?.hasBill && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-amber-200' : 'bg-amber-500'
                      }`}
                    />
                  )}
                  {dots?.hasTask && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-emerald-200' : 'bg-emerald-500'
                      }`}
                    />
                  )}
                  {dots?.hasDebt && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-rose-200' : 'bg-rose-500'
                      }`}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Agenda */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">{formatDateFullES(selectedDate)}</h2>
          <button
            type="button"
            onClick={openAddEvent}
            className="text-xs font-semibold text-accent"
          >
            + Evento
          </button>
        </div>

        {selectedEvents.length === 0 &&
        selectedBills.length === 0 &&
        selectedTasks.length === 0 &&
        selectedDebts.length === 0 ? (
          <div className="app-card rounded-2xl p-5 text-center text-xs text-subtle">
            Sin compromisos para este día.
          </div>
        ) : (
          <div className="space-y-2">
            {selectedEvents.map((ev) => (
              <div key={ev.id} className="app-card rounded-2xl p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" />
                      <span className="text-[11px] font-semibold text-accent">Evento</span>
                      {ev.needsConfirmation && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft border">
                          Auto
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold">{ev.title}</p>
                    <div className="flex items-center gap-3 text-[11px] text-subtle mt-1 flex-wrap">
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
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        downloadIcsFile(
                          `evento-${ev.title.toLowerCase().replace(/\s+/g, '-')}`,
                          buildEventIcs(ev)
                        )
                      }
                      aria-label={`Exportar recordatorio .ics de ${ev.title}`}
                      className="min-h-[40px] px-2.5 rounded-xl border border-app text-xs font-medium text-muted inline-flex items-center gap-1"
                    >
                      <CalendarPlus className="w-4 h-4" />
                      .ics
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteEvent(ev.id)}
                      aria-label={`Eliminar evento ${ev.title}`}
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-subtle hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {selectedBills.map((bill) => (
              <div
                key={`layer-bill-${bill.id}`}
                data-testid="calendar-bill-layer-item"
                className="app-card rounded-2xl p-3 flex items-center justify-between gap-2 border-amber-300/70 dark:border-amber-400/40"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200 flex items-center justify-center shrink-0">
                    <Receipt className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{bill.title}</p>
                    <p className="text-[11px] text-subtle tabular-nums">
                      Gasto fijo · {bill.status === 'paid' ? 'Pagado' : 'Pendiente'} ·{' '}
                      {formatMoney(
                        bill.status === 'paid'
                          ? bill.paidAmount ?? bill.expectedAmount
                          : bill.expectedAmount,
                        activeProfile.currency
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadIcsFile(
                      `recibo-${bill.title.toLowerCase().replace(/\s+/g, '-')}`,
                      buildBillReminderIcs(bill, formatMoney(bill.expectedAmount, activeProfile.currency))
                    )
                  }
                  aria-label={`Exportar recordatorio de recibo ${bill.title}`}
                  className="text-[11px] font-medium text-amber-700 dark:text-amber-300 shrink-0 px-2 py-1"
                >
                  .ics
                </button>
              </div>
            ))}

            {selectedTasks.map((task) => (
              <div
                key={`layer-task-${task.id}`}
                data-testid="calendar-task-layer-item"
                className="app-card rounded-2xl p-3 flex items-center gap-2.5 border-emerald-300/70 dark:border-emerald-400/40"
              >
                <span className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200 flex items-center justify-center shrink-0">
                  <CheckSquare className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className={`text-xs font-semibold truncate ${task.completed ? 'line-through text-subtle' : ''}`}>
                    {task.title}
                  </p>
                  <p className="text-[11px] text-subtle">Tarea programada</p>
                </div>
              </div>
            ))}

            {selectedDebts.map(({ debt, metrics }) => {
              const isOwedToMe = debt.direction === 'owed_to_me';
              const formatted = formatMoney(metrics.remainingAmount, activeProfile.currency);
              return (
                <div
                  key={`layer-debt-${debt.id}`}
                  data-testid="calendar-debt-layer-item"
                  className={`app-card rounded-2xl p-3 flex items-center justify-between gap-2 ${
                    isOwedToMe
                      ? 'border-teal-300/70 dark:border-teal-400/40'
                      : 'border-rose-300/70 dark:border-rose-400/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      openFinanceSection('deudas', {
                        debt: isOwedToMe ? 'owed_to_me' : 'i_owe',
                      })
                    }
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                  >
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isOwedToMe
                          ? 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200'
                      }`}
                    >
                      {isOwedToMe ? (
                        <HandCoins className="w-4 h-4" />
                      ) : (
                        <Landmark className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">
                        {isOwedToMe ? `Cobrar a ${debt.personName}` : `Pagar a ${debt.personName}`}
                      </p>
                      <p className="text-[11px] text-subtle tabular-nums truncate">
                        {isOwedToMe ? 'Me deben' : 'Yo debo'} · {formatted}
                        {debt.reason ? ` · ${debt.reason}` : ''}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadIcsFile(
                        `deuda-${debt.personName.toLowerCase().replace(/\s+/g, '-')}`,
                        buildDebtReminderIcs(debt, formatted, metrics.effectiveDueDate!)
                      )
                    }
                    aria-label={`Exportar recordatorio de deuda ${debt.personName}`}
                    className="text-[11px] font-medium text-rose-700 dark:text-rose-300 shrink-0 px-2 py-1"
                  >
                    .ics
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add Event Modal */}
      <BottomSheet
        open={showAddModal}
        title="Nuevo evento o cita"
        onClose={() => setShowAddModal(false)}
        footer={
          <button
            type="submit"
            form="calendar-event-form"
            className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm"
          >
            Guardar en agenda
          </button>
        }
      >
        <form id="calendar-event-form" onSubmit={handleSaveEvent} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Evento o cita</label>
            <input
              type="text"
              required
              value={eTitle}
              onChange={(e) => setETitle(e.target.value)}
              placeholder="Ej. Reunión de equipo, Cita médica"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">Fecha</label>
              <input
                type="date"
                value={eDate}
                onChange={(e) => setEDate(e.target.value)}
                className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">Hora</label>
              <input
                type="time"
                value={eTime}
                onChange={(e) => setETime(e.target.value)}
                className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Lugar (opcional)</label>
            <input
              type="text"
              value={eLocation}
              onChange={(e) => setELocation(e.target.value)}
              placeholder="Lugar o enlace"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
};
