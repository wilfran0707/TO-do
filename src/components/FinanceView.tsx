import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  CalendarPlus,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  ShoppingBag,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { computeFinanceBalance, computeMonthlyFinanceSummary } from '../engine/financeCalc';
import { summarizeDebtsByDirection } from '../engine/debtsEngine';
import { formatMoney } from '../utils/currency';
import {
  formatDateShortES,
  formatMonthES,
  monthKeyFromISO,
  shiftMonthKey,
  todayISO,
} from '../utils/dates';
import { formatBytes } from '../utils/imageCompression';
import { buildBillReminderIcs, downloadIcsFile } from '../utils/icsExport';
import { parseDecimalInput, sanitizeDecimalInput } from '../utils/numericInput';
import { BottomSheet } from './BottomSheet';
import { DebtsPanel } from './DebtsPanel';
import type {
  BillItem,
  FinanceTransaction,
  PriorityLevel,
  ReceiptMetadata,
  SavingsGoal,
  WishlistItem,
} from '../types/models';

const GOAL_EMOJIS = ['🛡️', '✈️', '💻', '🏡', '🎓', '🐾', '🚗', '💍'];

export const FinanceView: React.FC = () => {
  const {
    activeProfile,
    financeSubTab: subTab,
    setFinanceSubTab: setSubTab,
    transactions,
    bills,
    debts,
    receiptsMeta,
    wishlist,
    goals,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    addBill,
    deleteBill,
    payBill,
    unpayBill,
    generateRecurringBillsForMonth,
    getReceiptBlobUrl,
    deleteReceiptFromVault,
    addWishlistItem,
    markWishlistPurchased,
    deleteWishlistItem,
    addGoal,
    contributeToGoal,
    deleteGoal,
  } = useApp();

  const today = todayISO();
  const [monthKey, setMonthKey] = useState(monthKeyFromISO(today));
  const [balanceScope, setBalanceScope] = useState<'month' | 'all'>('month');
  const [showVault, setShowVault] = useState(false);

  // Vault filters & lightbox
  const [vaultServiceFilter, setVaultServiceFilter] = useState('all');
  const [vaultMonthFilter, setVaultMonthFilter] = useState('all');
  const [lightbox, setLightbox] = useState<{ url: string; meta: ReceiptMetadata } | null>(null);

  // Modals
  const [txModalType, setTxModalType] = useState<'income' | 'expense' | null>(null);
  const [editingTx, setEditingTx] = useState<FinanceTransaction | null>(null);
  const [fTxType, setFTxType] = useState<'income' | 'expense'>('expense');
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [payingBill, setPayingBill] = useState<BillItem | null>(null);
  const [wishModalOpen, setWishModalOpen] = useState(false);
  const [buyingWish, setBuyingWish] = useState<WishlistItem | null>(null);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [contributingGoal, setContributingGoal] = useState<SavingsGoal | null>(null);

  // Form fields
  const [fTitle, setFTitle] = useState('');
  const [fAmount, setFAmount] = useState('');
  const [fDate, setFDate] = useState(today);
  const [fCat, setFCat] = useState('servicios');
  const [fRecurring, setFRecurring] = useState(true);
  const [fPriority, setFPriority] = useState<PriorityLevel>('medium');
  const [fEmoji, setFEmoji] = useState('🛡️');
  const [fReceiptFile, setFReceiptFile] = useState<File | null>(null);
  const [fSaving, setFSaving] = useState(false);

  useEffect(() => {
    return () => {
      if (lightbox?.url) URL.revokeObjectURL(lightbox.url);
    };
  }, [lightbox]);

  const summary = useMemo(
    () => computeMonthlyFinanceSummary(monthKey, transactions, bills, goals),
    [bills, goals, monthKey, transactions]
  );

  const owedToMeSummary = useMemo(
    () => summarizeDebtsByDirection(debts, 'owed_to_me', today),
    [debts, today]
  );

  const iOweSummary = useMemo(
    () => summarizeDebtsByDirection(debts, 'i_owe', today),
    [debts, today]
  );

  const balanceReport = useMemo(
    () =>
      computeFinanceBalance(
        balanceScope,
        monthKey,
        transactions,
        bills,
        activeProfile?.expenseCategories ?? []
      ),
    [activeProfile?.expenseCategories, balanceScope, bills, monthKey, transactions]
  );

  const monthlyBalancePreview = useMemo(
    () =>
      computeFinanceBalance(
        'month',
        monthKey,
        transactions,
        bills,
        activeProfile?.expenseCategories ?? []
      ),
    [activeProfile?.expenseCategories, bills, monthKey, transactions]
  );

  const scopedIncomeTxs = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'income' && (balanceScope === 'all' || t.monthKey === monthKey))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [balanceScope, monthKey, transactions]
  );

  const monthTransactions = useMemo(
    () =>
      transactions
        .filter((t) => t.monthKey === monthKey)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [monthKey, transactions]
  );

  const monthBills = useMemo(
    () =>
      bills
        .filter((b) => b.monthKey === monthKey)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
          return a.dueDate.localeCompare(b.dueDate);
        }),
    [bills, monthKey]
  );

  const vaultServices = useMemo(
    () => Array.from(new Set(receiptsMeta.map((r) => r.serviceName))).sort(),
    [receiptsMeta]
  );
  const vaultMonths = useMemo(
    () => Array.from(new Set(receiptsMeta.map((r) => r.monthKey))).sort().reverse(),
    [receiptsMeta]
  );
  const filteredReceipts = useMemo(
    () =>
      receiptsMeta
        .filter((r) => vaultServiceFilter === 'all' || r.serviceName === vaultServiceFilter)
        .filter((r) => vaultMonthFilter === 'all' || r.monthKey === vaultMonthFilter)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [receiptsMeta, vaultMonthFilter, vaultServiceFilter]
  );

  if (!activeProfile) return null;
  const cur = activeProfile.currency;

  const openReceipt = async (receiptId: string) => {
    const res = await getReceiptBlobUrl(receiptId);
    if (res) {
      if (lightbox?.url) URL.revokeObjectURL(lightbox.url);
      setLightbox(res);
    }
  };

  const closeLightbox = () => {
    if (lightbox?.url) URL.revokeObjectURL(lightbox.url);
    setLightbox(null);
  };

  const openTxModal = (type: 'income' | 'expense') => {
    setFTitle(type === 'income' ? 'Sueldo / Ingreso' : '');
    setFAmount('');
    setFDate(today);
    setFCat(
      type === 'income'
        ? 'ingresos'
        : activeProfile.expenseCategories.find((c) => c.id === 'otros_fin')?.id ??
          activeProfile.expenseCategories[0]?.id ??
          'servicios'
    );
    setTxModalType(type);
  };

  const openEditTxModal = (tx: FinanceTransaction) => {
    setEditingTx(tx);
    setFTitle(tx.title);
    setFAmount(String(tx.amount));
    setFDate(tx.date);
    setFCat(tx.categoryId);
    setFTxType(tx.type === 'income' ? 'income' : 'expense');
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseDecimalInput(fAmount);
    if (!txModalType || !fTitle.trim() || !Number.isFinite(amount) || amount <= 0) return;
    await addTransaction({
      type: txModalType,
      title: fTitle,
      amount,
      date: fDate,
      categoryId: fCat,
    });
    setTxModalType(null);
  };

  const handleUpdateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    const amount = parseDecimalInput(fAmount);
    if (!fTitle.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const isLinked = Boolean(
      editingTx.linkedBillId ||
        editingTx.linkedGoalId ||
        editingTx.linkedWishlistId ||
        editingTx.linkedDebtId
    );
    await updateTransaction(editingTx.id, {
      title: fTitle,
      amount,
      date: fDate,
      categoryId: fCat,
      type: !isLinked ? fTxType : undefined,
    });
    setEditingTx(null);
  };

  const adjustAmountZero = (factor: 0.1 | 10) => {
    const current = parseDecimalInput(fAmount);
    if (!Number.isFinite(current) || current <= 0) return;
    const rounded = Math.round(current * factor * 100) / 100;
    if (rounded > 0) {
      setFAmount(String(rounded));
    }
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseDecimalInput(fAmount);
    if (!fTitle.trim() || !Number.isFinite(amount) || amount < 0) return;
    await addBill({
      title: fTitle,
      categoryId: fCat,
      expectedAmount: amount,
      dueDate: fDate,
      recurring: fRecurring,
    });
    setBillModalOpen(false);
  };

  const openPayModal = (bill: BillItem) => {
    setPayingBill(bill);
    setFAmount(bill.expectedAmount > 0 ? String(bill.expectedAmount) : '');
    setFDate(today);
    setFReceiptFile(null);
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingBill || fSaving) return;
    const amount = parseDecimalInput(fAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    setFSaving(true);
    try {
      await payBill(payingBill.id, {
        amount,
        date: fDate,
        receiptFile: fReceiptFile,
      });
      setPayingBill(null);
      setFReceiptFile(null);
    } finally {
      setFSaving(false);
    }
  };

  const handleSaveWish = async (e: React.FormEvent) => {
    e.preventDefault();
    const price = parseDecimalInput(fAmount);
    if (!fTitle.trim() || !Number.isFinite(price) || price <= 0) return;
    await addWishlistItem({
      title: fTitle,
      estimatedPrice: price,
      priority: fPriority,
      categoryId: fCat,
    });
    setWishModalOpen(false);
  };

  const handleBuyWish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyingWish) return;
    const finalPrice = parseDecimalInput(fAmount);
    if (!Number.isFinite(finalPrice) || finalPrice <= 0) return;
    await markWishlistPurchased(buyingWish.id, finalPrice, fDate);
    setBuyingWish(null);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = parseDecimalInput(fAmount);
    if (!fTitle.trim() || !Number.isFinite(target) || target <= 0) return;
    await addGoal({
      title: fTitle,
      emoji: fEmoji,
      targetAmount: target,
      targetDate: fDate || undefined,
      color: '#15803D',
    });
    setGoalModalOpen(false);
  };

  const handleContributeGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contributingGoal) return;
    const amount = parseDecimalInput(fAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    await contributeToGoal(contributingGoal.id, amount, today);
    setContributingGoal(null);
  };

  const incomeBase = Math.max(summary.totalIncome, summary.totalExpenses + summary.pendingBillsTotal + summary.totalGoalContributions, 1);
  const committedPct = Math.min(
    100,
    Math.round(((summary.totalExpenses + summary.pendingBillsTotal + summary.totalGoalContributions) / incomeBase) * 100)
  );

  return (
    <div className="space-y-4">
      {/* Header + Month Selector */}
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">
            Finanzas Personales
          </p>
          <h1 className="text-2xl font-bold tracking-tight leading-tight">Dinero y Bóveda</h1>
        </div>
        <div className="flex items-center gap-0.5 bg-[var(--card)] border border-app rounded-xl p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
            aria-label="Mes anterior"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-muted"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-[11px] font-semibold px-1 tabular-nums whitespace-nowrap">
            {formatMonthES(monthKey).split(' ')[0].slice(0, 3)} {monthKey.slice(0, 4)}
          </span>
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
            aria-label="Mes siguiente"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-muted"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 7 Scrollable Sub-tabs */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-1 rounded-2xl bg-[var(--surface-elevated)] border border-app">
        {(
          [
            { id: 'resumen', label: 'Resumen' },
            { id: 'balance', label: 'Balance' },
            { id: 'me_deben', label: 'Me deben', count: owedToMeSummary.activeCount },
            { id: 'yo_debo', label: 'Yo debo', count: iOweSummary.activeCount },
            { id: 'pagos', label: 'Pagos' },
            { id: 'deseos', label: 'Deseos' },
            { id: 'metas', label: 'Metas' },
          ] as Array<{ id: typeof subTab; label: string; count?: number }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              setShowVault(false);
            }}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
              subTab === tab.id
                ? 'bg-[var(--card)] shadow-sm text-accent'
                : 'text-muted'
            }`}
          >
            {tab.label}
            {tab.count !== undefined && tab.count > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-accent-soft tabular-nums leading-none">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: RESUMEN */}
      {subTab === 'resumen' && (
        <div className="space-y-4">
          <div className="rounded-3xl p-5 bg-accent shadow-sm space-y-4">
            <div>
              <p className="text-xs opacity-85 font-medium">Saldo realmente libre</p>
              <p
                data-testid="free-balance"
                className="text-3xl font-bold tracking-tight tabular-nums mt-0.5"
              >
                {formatMoney(summary.freeBalance, cur)}
              </p>
              <p className="text-[11px] opacity-80 mt-1 tabular-nums">
                Saldo actual {formatMoney(summary.currentBalance, cur)} − {formatMoney(summary.pendingBillsTotal, cur)} en recibos pendientes
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] opacity-85 tabular-nums">
                <span>Comprometido / gastado</span>
                <span>{committedPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--accent-overlay)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent-bar)] transition-all"
                  style={{ width: `${committedPct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl bg-[var(--accent-overlay)] px-2.5 py-2">
                <span className="block text-[10px] opacity-80">Ingresos</span>
                <span className="block text-xs font-bold tabular-nums truncate">
                  {formatMoney(summary.totalIncome, cur)}
                </span>
              </div>
              <div className="rounded-xl bg-[var(--accent-overlay)] px-2.5 py-2">
                <span className="block text-[10px] opacity-80">Gastos</span>
                <span className="block text-xs font-bold tabular-nums truncate">
                  {formatMoney(summary.totalExpenses, cur)}
                </span>
              </div>
              <div className="rounded-xl bg-[var(--accent-overlay)] px-2.5 py-2">
                <span className="block text-[10px] opacity-80">Metas</span>
                <span className="block text-xs font-bold tabular-nums truncate">
                  {formatMoney(summary.totalGoalContributions, cur)}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => openTxModal('income')}
              className="app-card min-h-[46px] rounded-2xl px-3 flex items-center justify-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
            >
              <TrendingUp className="w-4 h-4" />
              + Ingreso / Sueldo
            </button>
            <button
              type="button"
              onClick={() => openTxModal('expense')}
              className="app-card min-h-[46px] rounded-2xl px-3 flex items-center justify-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300"
            >
              <TrendingDown className="w-4 h-4" />
              + Gasto
            </button>
          </div>

          {/* Quick Balance Preview */}
          <button
            type="button"
            onClick={() => setSubTab('balance')}
            className="app-card w-full rounded-2xl px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:border-[var(--accent)] transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-accent-soft border flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4 text-accent" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold leading-tight">Balance rápido</p>
                <p className="text-[11px] text-subtle mt-0.5 tabular-nums truncate">
                  <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                    +{formatMoney(monthlyBalancePreview.totalPlus, cur)}
                  </span>
                  {' · '}
                  <span className="text-rose-700 dark:text-rose-300 font-semibold">
                    −{formatMoney(monthlyBalancePreview.totalMinusWithPending, cur)}
                  </span>
                </p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-accent inline-flex items-center gap-1 shrink-0">
              Ver balance
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>

          {/* Quick-access tiles: Me deben & Yo debo */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setSubTab('me_deben')}
              className="app-card rounded-2xl px-3.5 py-3 text-left hover:border-emerald-400 transition space-y-1 min-w-0"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Me deben
                </span>
                <span className="text-[10px] text-subtle tabular-nums">
                  {owedToMeSummary.activeCount}
                </span>
              </div>
              <p className="text-sm font-bold tabular-nums truncate">
                {formatMoney(owedToMeSummary.totalActiveAmount, cur)}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('yo_debo')}
              className="app-card rounded-2xl px-3.5 py-3 text-left hover:border-rose-400 transition space-y-1 min-w-0"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  Yo debo
                </span>
                <span className="text-[10px] text-subtle tabular-nums">
                  {iOweSummary.activeCount}
                </span>
              </div>
              <p className="text-sm font-bold tabular-nums truncate">
                {formatMoney(iOweSummary.totalActiveAmount, cur)}
              </p>
            </button>
          </div>

          {/* Movements list */}
          <section className="space-y-2">
            <h2 className="text-xs font-semibold text-muted uppercase tracking-wide">
              Movimientos de {formatMonthES(monthKey)}
            </h2>
            {monthTransactions.length === 0 ? (
              <div className="app-card rounded-2xl p-5 text-center text-xs text-subtle">
                Sin movimientos este mes todavía.
              </div>
            ) : (
              <div className="app-card rounded-2xl divide-y divide-[var(--border)] overflow-hidden">
                {monthTransactions.map((tx) => {
                  const cat = activeProfile.expenseCategories.find((c) => c.id === tx.categoryId);
                  const isIncome = tx.type === 'income';
                  const isGoal = tx.type === 'goal_contribution';
                  return (
                    <div
                      key={tx.id}
                      onClick={() => openEditTxModal(tx)}
                      className="px-2.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer active:bg-[var(--surface-elevated)] transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1 pl-1">
                        <span className="w-9 h-9 rounded-xl bg-[var(--surface-elevated)] flex items-center justify-center text-base shrink-0">
                          {isGoal ? '🎯' : cat?.emoji ?? '💸'}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{tx.title}</p>
                          <p className="text-[11px] text-subtle tabular-nums">
                            {formatDateShortES(tx.date, today)}
                            {tx.needsConfirmation ? ' · Auto' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center shrink-0">
                        <span
                          className={`text-sm font-bold tabular-nums mr-0.5 ${
                            isIncome
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : isGoal
                                ? 'text-sky-700 dark:text-sky-300'
                                : 'text-[var(--text)]'
                          }`}
                        >
                          {isIncome ? '+' : '-'}
                          {formatMoney(tx.amount, cur)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditTxModal(tx);
                          }}
                          aria-label={`Editar movimiento ${tx.title}`}
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-subtle hover:text-[var(--accent)] hover:bg-accent-soft transition"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void deleteTransaction(tx.id);
                          }}
                          aria-label={`Eliminar movimiento ${tx.title}`}
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-subtle hover:text-red-500 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: BALANCE */}
      {subTab === 'balance' && (() => {
        const br = balanceReport;
        const maxBar = Math.max(br.totalPlus, br.totalMinusWithPending, 1);
        const plusWidth = Math.round((br.totalPlus / maxBar) * 100);
        const minusWidth = Math.round((br.totalMinusWithPending / maxBar) * 100);
        const netPrefix = br.netProjectedBalance > 0 ? '+' : br.netProjectedBalance < 0 ? '−' : '';
        const realPrefix = br.netRealBalance > 0 ? '+' : br.netRealBalance < 0 ? '−' : '';
        const statusMeta =
          br.status === 'deficit'
            ? {
                label: 'En déficit',
                badge: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
              }
            : br.status === 'tight'
              ? {
                  label: 'Ajustado',
                  badge: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
                }
              : {
                  label: 'En positivo',
                  badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
                };

        return (
          <div className="space-y-4">
            {/* Scope Toggle */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBalanceScope('month')}
                className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                  balanceScope === 'month'
                    ? 'bg-accent-soft border-[var(--accent)]'
                    : 'border-app text-muted bg-[var(--card)]'
                }`}
              >
                Este mes ({formatMonthES(monthKey).split(' ')[0]})
              </button>
              <button
                type="button"
                onClick={() => setBalanceScope('all')}
                className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                  balanceScope === 'all'
                    ? 'bg-accent-soft border-[var(--accent)]'
                    : 'border-app text-muted bg-[var(--card)]'
                }`}
              >
                Acumulado
              </button>
            </div>

            {/* Balance Neto Card */}
            <div
              data-testid="balance-net-card"
              className="app-card rounded-3xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-muted">
                    {balanceScope === 'month' ? 'Balance proyectado del mes' : 'Balance acumulado'}
                  </p>
                  <p className="text-3xl font-bold tracking-tight tabular-nums mt-0.5">
                    {netPrefix}
                    {formatMoney(Math.abs(br.netProjectedBalance), cur)}
                  </p>
                  <p className="text-[11px] text-subtle mt-1 tabular-nums">
                    Saldo neto sin pendientes: {realPrefix}
                    {formatMoney(Math.abs(br.netRealBalance), cur)}
                    {br.totalPlus > 0 ? ` · ${br.savingsRatePct}% libre` : ''}
                  </p>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${statusMeta.badge}`}>
                  {statusMeta.label}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl p-3 bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30">
                  <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 block">
                    Lo que suma (+)
                  </span>
                  <span className="text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-300 block mt-0.5 truncate">
                    +{formatMoney(br.totalPlus, cur)}
                  </span>
                  <span className="text-[10px] text-emerald-800/75 dark:text-emerald-200/75 tabular-nums">
                    {br.incomeCount} {br.incomeCount === 1 ? 'ingreso' : 'ingresos'}
                  </span>
                </div>
                <div className="rounded-2xl p-3 bg-rose-50 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/30">
                  <span className="text-[11px] font-semibold text-rose-800 dark:text-rose-200 block">
                    Lo que resta (−)
                  </span>
                  <span className="text-base font-bold tabular-nums text-rose-700 dark:text-rose-300 block mt-0.5 truncate">
                    −{formatMoney(br.totalMinusWithPending, cur)}
                  </span>
                  <span className="text-[10px] text-rose-800/75 dark:text-rose-200/75 tabular-nums">
                    {br.expensesCount + br.pendingBillsCount + br.goalsCount} movimientos
                  </span>
                </div>
              </div>

              {/* Visual comparison bar */}
              <div className="space-y-2 pt-0.5">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] tabular-nums">
                    <span className="font-medium text-emerald-700 dark:text-emerald-300">Entradas (+)</span>
                    <span className="font-semibold">{formatMoney(br.totalPlus, cur)}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all"
                      style={{ width: `${br.totalPlus > 0 ? Math.max(4, plusWidth) : 0}%` }}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] tabular-nums">
                    <span className="font-medium text-rose-700 dark:text-rose-300">Salidas y pendientes (−)</span>
                    <span className="font-semibold">{formatMoney(br.totalMinusWithPending, cur)}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-rose-600 dark:bg-rose-400 transition-all"
                      style={{ width: `${br.totalMinusWithPending > 0 ? Math.max(4, minusWidth) : 0}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Breakdown of what subtracts */}
            <section className="app-card rounded-2xl p-4 space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wide text-muted">
                Desglose de lo que resta (−)
              </h2>
              <div className="divide-y divide-[var(--border)]">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">Gastos realizados</p>
                    <p className="text-[11px] text-subtle tabular-nums">
                      {br.expensesCount} {br.expensesCount === 1 ? 'registro pagado' : 'registros pagados'} (incluye recibos ya pagos)
                    </p>
                  </div>
                  <span className="text-sm font-bold tabular-nums text-rose-700 dark:text-rose-300 shrink-0">
                    −{formatMoney(br.expensesPaid, cur)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">Recibos pendientes</p>
                    <p className="text-[11px] text-subtle tabular-nums">
                      {br.pendingBillsCount} {br.pendingBillsCount === 1 ? 'obligación por pagar' : 'obligaciones por pagar'}
                    </p>
                  </div>
                  <span className="text-sm font-bold tabular-nums text-amber-700 dark:text-amber-300 shrink-0">
                    −{formatMoney(br.pendingBills, cur)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">Apartado a metas</p>
                    <p className="text-[11px] text-subtle tabular-nums">
                      {br.goalsCount} {br.goalsCount === 1 ? 'abono' : 'abonos'} reservados para tus objetivos
                    </p>
                  </div>
                  <span className="text-sm font-bold tabular-nums text-sky-700 dark:text-sky-300 shrink-0">
                    −{formatMoney(br.goalContributions, cur)}
                  </span>
                </div>
              </div>
            </section>

            {/* Where money is spent by category */}
            <section className="app-card rounded-2xl p-4 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wide text-muted">
                ¿En qué cosas se gasta?
              </h2>
              {br.expenseBreakdown.length === 0 ? (
                <p className="text-xs text-subtle py-2">
                  Aún no hay gastos registrados en este periodo.
                </p>
              ) : (
                <div className="space-y-3">
                  {br.expenseBreakdown.map((cat) => (
                    <div key={cat.categoryId} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-[var(--surface-elevated)] flex items-center justify-center text-sm shrink-0">
                            {cat.emoji}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{cat.name}</p>
                            <p className="text-[10px] text-subtle tabular-nums">
                              {cat.count} {cat.count === 1 ? 'gasto' : 'gastos'} · {cat.percentOfTotal}%
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-bold tabular-nums text-rose-700 dark:text-rose-300 shrink-0">
                          −{formatMoney(cat.total, cur)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.max(4, cat.percentOfTotal)}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* What adds (+) */}
            <section className="app-card rounded-2xl p-4 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wide text-muted">
                Lo que suma (+)
              </h2>
              {br.incomeBreakdown.length === 0 ? (
                <p className="text-xs text-subtle py-2">
                  Aún no hay ingresos registrados en este periodo.
                </p>
              ) : (
                <div className="space-y-3">
                  {br.incomeBreakdown.map((cat) => (
                    <div key={cat.categoryId} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold flex items-center gap-1.5">
                          <span>{cat.emoji}</span>
                          {cat.name}
                          <span className="text-[10px] font-normal text-subtle tabular-nums">
                            ({cat.count} · {cat.percentOfTotal}%)
                          </span>
                        </span>
                        <span className="text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                          +{formatMoney(cat.total, cur)}
                        </span>
                      </div>
                    </div>
                  ))}

                  <div className="border-t border-app pt-2 space-y-1.5">
                    {scopedIncomeTxs.slice(0, 5).map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium truncate">{tx.title}</p>
                          <p className="text-[10px] text-subtle tabular-nums">
                            {formatDateShortES(tx.date, today)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                            +{formatMoney(tx.amount, cur)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditTxModal(tx)}
                            aria-label={`Editar movimiento ${tx.title}`}
                            className="w-10 h-10 rounded-xl flex items-center justify-center text-subtle hover:text-[var(--accent)] hover:bg-accent-soft transition"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {/* TAB: ME DEBEN */}
      {subTab === 'me_deben' && <DebtsPanel direction="owed_to_me" />}

      {/* TAB: YO DEBO */}
      {subTab === 'yo_debo' && <DebtsPanel direction="i_owe" />}

      {/* TAB 3: PAGOS & BÓVEDA */}
      {subTab === 'pagos' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowVault(false)}
              className={`flex-1 min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                !showVault ? 'bg-accent-soft border-[var(--accent)]' : 'border-app text-muted bg-[var(--card)]'
              }`}
            >
              Recibos ({monthBills.length})
            </button>
            <button
              type="button"
              onClick={() => setShowVault(true)}
              className={`flex-1 min-h-[40px] rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                showVault ? 'bg-accent-soft border-[var(--accent)]' : 'border-app text-muted bg-[var(--card)]'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              Bóveda ({receiptsMeta.length})
            </button>
          </div>

          {!showVault ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFTitle('');
                    setFAmount('');
                    setFDate(today);
                    setFCat('servicios');
                    setFRecurring(true);
                    setBillModalOpen(true);
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-accent text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Nuevo recibo / deuda
                </button>
                <button
                  type="button"
                  onClick={() => void generateRecurringBillsForMonth(monthKey)}
                  title="Copiar recibos recurrentes del mes anterior"
                  className="min-h-[42px] px-3 rounded-xl border border-app bg-[var(--card)] text-xs font-semibold text-muted inline-flex items-center gap-1.5 shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Recurrentes
                </button>
              </div>

              {monthBills.length === 0 ? (
                <div className="app-card rounded-2xl p-5 text-center text-xs text-subtle">
                  No tienes recibos registrados en {formatMonthES(monthKey)}.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {monthBills.map((bill) => {
                    const isPaid = bill.status === 'paid';
                    return (
                      <div key={bill.id} className="app-card rounded-2xl p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  isPaid
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                                }`}
                              >
                                {isPaid ? 'Pagado' : 'Pendiente'}
                              </span>
                              {bill.recurring && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--surface-elevated)] text-subtle">
                                  Recurrente
                                </span>
                              )}
                            </div>
                            <p className="text-sm font-semibold">{bill.title}</p>
                            <p className="text-[11px] text-subtle tabular-nums">
                              {isPaid
                                ? `Pagado el ${formatDateShortES(bill.paidDate ?? bill.dueDate, today)}`
                                : `Vence: ${formatDateShortES(bill.dueDate, today)}`}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-bold tabular-nums">
                              {formatMoney(isPaid ? bill.paidAmount ?? bill.expectedAmount : bill.expectedAmount, cur)}
                            </p>
                            <button
                              type="button"
                              onClick={() => void deleteBill(bill.id)}
                              aria-label={`Eliminar recibo ${bill.title}`}
                              className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-subtle hover:text-red-500 ml-auto"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1 border-t border-app flex-wrap">
                          {!isPaid ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openPayModal(bill)}
                                className="flex-1 min-h-[38px] rounded-xl bg-accent text-xs font-semibold flex items-center justify-center gap-1.5"
                              >
                                <Camera className="w-3.5 h-3.5" />
                                Pagar y subir soporte
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadIcsFile(
                                    `recibo-${bill.title.toLowerCase().replace(/\s+/g, '-')}`,
                                    buildBillReminderIcs(bill, formatMoney(bill.expectedAmount, cur))
                                  )
                                }
                                aria-label={`Agregar recordatorio nativo de ${bill.title}`}
                                className="min-h-[38px] px-2.5 rounded-xl border border-app text-[11px] font-medium text-muted inline-flex items-center gap-1"
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                                Alerta .ics
                              </button>
                            </>
                          ) : (
                            <>
                              {bill.receiptId && (
                                <button
                                  type="button"
                                  onClick={() => void openReceipt(bill.receiptId!)}
                                  className="flex-1 min-h-[38px] rounded-xl bg-accent-soft border text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                                >
                                  <Archive className="w-3.5 h-3.5 text-accent" />
                                  Ver comprobante
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void unpayBill(bill.id)}
                                className="min-h-[38px] px-3 rounded-xl border border-app text-xs font-medium text-muted inline-flex items-center gap-1"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Revertir
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            /* Bóveda de Comprobantes */
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Filtrar por servicio"
                  value={vaultServiceFilter}
                  onChange={(e) => setVaultServiceFilter(e.target.value)}
                  className="min-h-[40px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs font-medium"
                >
                  <option value="all">Todos los servicios</option>
                  {vaultServices.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por mes"
                  value={vaultMonthFilter}
                  onChange={(e) => setVaultMonthFilter(e.target.value)}
                  className="min-h-[40px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs font-medium"
                >
                  <option value="all">Todos los meses</option>
                  {vaultMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthES(m)}
                    </option>
                  ))}
                </select>
              </div>

              {filteredReceipts.length === 0 ? (
                <div className="app-card rounded-2xl p-6 text-center text-xs text-subtle">
                  Aún no hay comprobantes archivados con este filtro.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {filteredReceipts.map((rcp) => (
                    <div
                      key={rcp.id}
                      data-testid="vault-receipt-card"
                      className="app-card rounded-2xl p-3 flex flex-col gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => void openReceipt(rcp.id)}
                        className="text-left flex-1 space-y-1"
                      >
                        <div className="w-10 h-10 rounded-xl bg-accent-soft border flex items-center justify-center">
                          <Archive className="w-5 h-5 text-accent" />
                        </div>
                        <p className="text-xs font-bold leading-snug pt-1 truncate">
                          {rcp.serviceName}
                        </p>
                        <p className="text-[11px] text-subtle">{formatMonthES(rcp.monthKey)}</p>
                        <p className="text-[10px] text-subtle tabular-nums">
                          {formatBytes(rcp.compressedSize)} · {rcp.width}×{rcp.height}
                        </p>
                      </button>
                      <div className="flex items-center justify-between pt-1 border-t border-app">
                        <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                          −
                          {Math.max(
                            0,
                            Math.round((1 - rcp.compressedSize / Math.max(1, rcp.originalSize)) * 100)
                          )}
                          %
                        </span>
                        <button
                          type="button"
                          onClick={() => void deleteReceiptFromVault(rcp.id)}
                          aria-label={`Eliminar comprobante ${rcp.serviceName}`}
                          className="text-subtle hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DESEOS */}
      {subTab === 'deseos' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted">
              No resta de tu saldo hasta que marques <strong className="font-semibold">Ya lo compré</strong>.
            </p>
            <button
              type="button"
              onClick={() => {
                setFTitle('');
                setFAmount('');
                setFPriority('medium');
                setFCat('otros_fin');
                setWishModalOpen(true);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-accent text-xs font-semibold flex items-center gap-1 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Deseo
            </button>
          </div>

          {wishlist.length === 0 ? (
            <div className="app-card rounded-2xl p-6 text-center text-xs text-subtle">
              Tu lista de deseos está vacía.
            </div>
          ) : (
            wishlist.map((item) => {
              const purchased = item.status === 'purchased';
              const affordable = !purchased && summary.freeBalance >= item.estimatedPrice;
              return (
                <div key={item.id} className="app-card rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-500/20 dark:text-fuchsia-200">
                          <Heart className="w-3 h-3" />
                          {purchased
                            ? 'Comprado'
                            : item.priority === 'high'
                              ? 'Prioridad alta'
                              : item.priority === 'medium'
                                ? 'Media'
                                : 'Baja'}
                        </span>
                        {!purchased && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              affordable
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                                : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-700/40 dark:text-zinc-300'
                            }`}
                          >
                            {affordable ? 'Te alcanza este mes' : 'Ahorrar antes'}
                          </span>
                        )}
                      </div>
                      <p className={`text-sm font-semibold ${purchased ? 'line-through text-subtle' : ''}`}>
                        {item.title}
                      </p>
                      {item.notes && <p className="text-xs text-subtle mt-0.5">{item.notes}</p>}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold tabular-nums">
                        {formatMoney(purchased ? item.finalPrice ?? item.estimatedPrice : item.estimatedPrice, cur)}
                      </p>
                      <button
                        type="button"
                        onClick={() => void deleteWishlistItem(item.id)}
                        aria-label={`Eliminar deseo ${item.title}`}
                        className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-subtle hover:text-red-500 ml-auto"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {!purchased && (
                    <button
                      type="button"
                      onClick={() => {
                        setBuyingWish(item);
                        setFAmount(String(item.estimatedPrice));
                        setFDate(today);
                      }}
                      className="w-full min-h-[38px] rounded-xl bg-accent-soft border text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 text-accent" />
                      Ya lo compré
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: METAS */}
      {subTab === 'metas' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted tabular-nums">
              Total apartado:{' '}
              <strong className="font-semibold text-[var(--text)]">
                {formatMoney(summary.totalGoalsSaved, cur)}
              </strong>
            </p>
            <button
              type="button"
              onClick={() => {
                setFTitle('');
                setFAmount('');
                setFDate('');
                setFEmoji('🛡️');
                setGoalModalOpen(true);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-accent text-xs font-semibold flex items-center gap-1 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Meta
            </button>
          </div>

          {goals.length === 0 ? (
            <div className="app-card rounded-2xl p-6 text-center text-xs text-subtle">
              Crea tu primera meta financiera para ver tu progreso visual.
            </div>
          ) : (
            goals.map((g) => {
              const pct = Math.min(100, Math.round((g.savedAmount / Math.max(1, g.targetAmount)) * 100));
              const done = g.savedAmount >= g.targetAmount;
              return (
                <div key={g.id} className="app-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-accent-soft border flex items-center justify-center text-xl shrink-0">
                        {g.emoji}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate">{g.title}</p>
                        {g.targetDate && (
                          <p className="text-[11px] text-subtle tabular-nums">
                            Objetivo: {formatDateShortES(g.targetDate)}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-sm font-bold text-accent tabular-nums">{pct}%</span>
                      <button
                        type="button"
                        onClick={() => void deleteGoal(g.id)}
                        aria-label={`Eliminar meta ${g.title}`}
                        className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-subtle hover:text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="h-2.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-subtle tabular-nums">
                      <span>{formatMoney(g.savedAmount, cur)}</span>
                      <span>{formatMoney(g.targetAmount, cur)}</span>
                    </div>
                  </div>

                  {!done ? (
                    <button
                      type="button"
                      onClick={() => {
                        setContributingGoal(g);
                        setFAmount('');
                      }}
                      className="w-full min-h-[38px] rounded-xl bg-accent-soft border text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Target className="w-3.5 h-3.5 text-accent" />
                      Abonar a esta meta
                    </button>
                  ) : (
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      ¡Meta alcanzada!
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* MODAL: Add Income / Expense */}
      {txModalType && (
        <SheetModal
          title={txModalType === 'income' ? 'Nuevo ingreso / sueldo' : 'Nuevo gasto'}
          onClose={() => setTxModalType(null)}
        >
          <form onSubmit={handleSaveTx} className="space-y-3.5">
            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="Concepto"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder={`Monto (${cur})`}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className="min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
              />
              <select
                value={fCat}
                onChange={(e) => setFCat(e.target.value)}
                className="min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm"
              >
                {activeProfile.expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm">
              Guardar movimiento
            </button>
          </form>
        </SheetModal>
      )}

      {/* MODAL: Edit Existing Movement */}
      {editingTx && (() => {
        const isLinked = Boolean(
          editingTx.linkedBillId || editingTx.linkedGoalId || editingTx.linkedWishlistId
        );
        const parsedPreviewAmt = parseDecimalInput(fAmount);
        const hasValidPreview = Number.isFinite(parsedPreviewAmt) && parsedPreviewAmt > 0;

        return (
          <SheetModal title="Editar movimiento" onClose={() => setEditingTx(null)}>
            <form onSubmit={handleUpdateTx} className="space-y-3.5">
              {!isLinked ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFTxType('income')}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                      fTxType === 'income'
                        ? 'bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-500/20 dark:border-emerald-400/40 dark:text-emerald-200'
                        : 'border-app text-muted'
                    }`}
                  >
                    + Ingreso
                  </button>
                  <button
                    type="button"
                    onClick={() => setFTxType('expense')}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                      fTxType === 'expense'
                        ? 'bg-rose-100 border-rose-300 text-rose-800 dark:bg-rose-500/20 dark:border-rose-400/40 dark:text-rose-200'
                        : 'border-app text-muted'
                    }`}
                  >
                    − Gasto
                  </button>
                </div>
              ) : (
                <p className="text-[11px] px-3 py-2 rounded-xl bg-accent-soft border text-muted leading-snug">
                  {editingTx.linkedBillId
                    ? 'Este gasto está vinculado a un recibo pagado. Si cambias el monto o la fecha, también se actualizará el recibo.'
                    : editingTx.linkedGoalId
                      ? 'Este movimiento es un abono a una meta. Al cambiar el monto se recalculará tu ahorro.'
                      : 'Este gasto proviene de un deseo comprado. Al editarlo se actualizará su precio final.'}
                </p>
              )}

              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Concepto</label>
                <input
                  type="text"
                  required
                  value={fTitle}
                  onChange={(e) => setFTitle(e.target.value)}
                  placeholder="Concepto"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-sm focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-muted">Monto ({cur})</label>
                  {hasValidPreview && (
                    <span
                      data-testid="edit-amount-preview"
                      className="text-xs font-bold text-accent tabular-nums"
                    >
                      {formatMoney(parsedPreviewAmt, cur)}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={fAmount}
                  onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
                  placeholder={`Monto (${cur})`}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base font-bold tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
                {/* 1-tap zero fix helpers */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => adjustAmountZero(0.1)}
                    className="min-h-[40px] rounded-xl border border-app bg-[var(--card)] text-xs font-semibold text-muted hover:border-[var(--accent)] tabular-nums transition"
                  >
                    ÷10 · Quitar un cero
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustAmountZero(10)}
                    className="min-h-[40px] rounded-xl border border-app bg-[var(--card)] text-xs font-semibold text-muted hover:border-[var(--accent)] tabular-nums transition"
                  >
                    ×10 · Agregar un cero
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">Fecha</label>
                  <input
                    type="date"
                    value={fDate}
                    onChange={(e) => setFDate(e.target.value)}
                    className="w-full min-h-[44px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">Categoría</label>
                  <select
                    value={fCat}
                    onChange={(e) => setFCat(e.target.value)}
                    className="w-full min-h-[44px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs"
                  >
                    {activeProfile.expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.emoji} {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-2xl bg-accent font-semibold text-sm"
              >
                Guardar cambios
              </button>
            </form>
          </SheetModal>
        );
      })()}

      {/* MODAL: Add Bill */}
      {billModalOpen && (
        <SheetModal title="Nuevo recibo o deuda" onClose={() => setBillModalOpen(false)}>
          <form onSubmit={handleSaveBill} className="space-y-3.5">
            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="Ej. Agua, Luz, Tarjeta"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder={`Valor estimado (${cur})`}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className="min-h-[44px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs tabular-nums"
              />
              <select
                value={fCat}
                onChange={(e) => setFCat(e.target.value)}
                className="min-h-[44px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs"
              >
                {activeProfile.expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center justify-between text-xs font-medium px-1">
              <span>Repetir cada mes (recurrente)</span>
              <input
                type="checkbox"
                checked={fRecurring}
                onChange={(e) => setFRecurring(e.target.checked)}
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>
            <button type="submit" className="w-full min-h-[48px] rounded-2xl bg-accent font-semibold text-sm">
              Guardar obligación
            </button>
          </form>
        </SheetModal>
      )}

      {/* MODAL: Pay Bill + Compressed Receipt */}
      {payingBill && (
        <SheetModal title={`Pagar: ${payingBill.title}`} onClose={() => setPayingBill(null)}>
          <form onSubmit={handleConfirmPay} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Monto pagado</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={fAmount}
                  onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
                  className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Fecha de pago</label>
                <input
                  type="date"
                  value={fDate}
                  onChange={(e) => setFDate(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-muted mb-1.5">
                Comprobante (foto o galería, se comprime automáticamente)
              </label>
              <label className="w-full min-h-[68px] rounded-2xl border-2 border-dashed border-app bg-[var(--card)] flex flex-col items-center justify-center gap-1 cursor-pointer hover:border-[var(--accent)] transition px-3 py-3">
                <Camera className="w-5 h-5 text-accent" />
                <span className="text-xs font-medium text-muted text-center">
                  {fReceiptFile
                    ? `${fReceiptFile.name} (${formatBytes(fReceiptFile.size)})`
                    : 'Tomar foto o elegir imagen'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => setFReceiptFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                  data-testid="receipt-file-input"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={fSaving}
              className="w-full min-h-[48px] rounded-2xl bg-accent font-semibold text-sm disabled:opacity-60"
            >
              {fSaving ? 'Comprimiendo y guardando…' : 'Confirmar pago'}
            </button>
          </form>
        </SheetModal>
      )}

      {/* MODAL: Add Wishlist */}
      {wishModalOpen && (
        <SheetModal title="Nuevo deseo o compra futura" onClose={() => setWishModalOpen(false)}>
          <form onSubmit={handleSaveWish} className="space-y-3.5">
            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="¿Qué quieres comprar?"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder={`Precio estimado (${cur})`}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <select
              value={fPriority}
              onChange={(e) => setFPriority(e.target.value as PriorityLevel)}
              className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-sm font-medium"
            >
              <option value="high">Prioridad alta</option>
              <option value="medium">Prioridad media</option>
              <option value="low">Prioridad baja</option>
            </select>
            <button type="submit" className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm">
              Guardar deseo
            </button>
          </form>
        </SheetModal>
      )}

      {/* MODAL: Buy Wishlist */}
      {buyingWish && (
        <SheetModal title={`Ya lo compré: ${buyingWish.title}`} onClose={() => setBuyingWish(null)}>
          <form onSubmit={handleBuyWish} className="space-y-3.5">
            <p className="text-xs text-muted">
              Al confirmar se registrará automáticamente como un gasto de este mes.
            </p>
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder="Precio final pagado"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <input
              type="date"
              value={fDate}
              onChange={(e) => setFDate(e.target.value)}
              className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
            />
            <button type="submit" className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm">
              Registrar gasto
            </button>
          </form>
        </SheetModal>
      )}

      {/* MODAL: Add Goal */}
      {goalModalOpen && (
        <SheetModal title="Nueva meta financiera" onClose={() => setGoalModalOpen(false)}>
          <form onSubmit={handleSaveGoal} className="space-y-3.5">
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {GOAL_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setFEmoji(em)}
                  className={`w-11 h-11 rounded-xl border text-lg shrink-0 ${
                    fEmoji === em ? 'bg-accent-soft border-[var(--accent)]' : 'border-app'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="Ej. Fondo de emergencia, Viaje"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder={`Monto objetivo (${cur})`}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Fecha deseada (opcional)
              </label>
              <input
                type="date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
              />
            </div>
            <button type="submit" className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm">
              Crear meta
            </button>
          </form>
        </SheetModal>
      )}

      {/* MODAL: Contribute Goal */}
      {contributingGoal && (
        <SheetModal
          title={`Abonar a: ${contributingGoal.title}`}
          onClose={() => setContributingGoal(null)}
        >
          <form onSubmit={handleContributeGoal} className="space-y-3.5">
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder={`Monto a apartar (${cur})`}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <button type="submit" className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm">
              Confirmar abono
            </button>
          </form>
        </SheetModal>
      )}

      {/* LIGHTBOX: Receipt Preview */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4 animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLightbox();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Comprobante ${lightbox.meta.serviceName}`}
            className="w-full max-w-[440px] bg-zinc-900 text-white rounded-3xl overflow-hidden flex flex-col max-h-[90dvh]"
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{lightbox.meta.serviceName}</p>
                <p className="text-[11px] text-zinc-300 tabular-nums">
                  {formatMonthES(lightbox.meta.monthKey)} · {lightbox.meta.width}×
                  {lightbox.meta.height} · {formatBytes(lightbox.meta.originalSize)} →{' '}
                  {formatBytes(lightbox.meta.compressedSize)}
                </p>
              </div>
              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Cerrar comprobante"
                className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-3 flex items-center justify-center bg-black">
              <img
                src={lightbox.url}
                alt={`Comprobante de ${lightbox.meta.serviceName}`}
                className="max-h-[65dvh] w-auto rounded-xl object-contain"
              />
            </div>
            <div className="p-3 flex gap-2 border-t border-white/10">
              <a
                href={lightbox.url}
                download={`comprobante-${lightbox.meta.serviceName.toLowerCase().replace(/\s+/g, '-')}-${lightbox.meta.monthKey}.jpg`}
                className="flex-1 min-h-[44px] rounded-xl bg-white text-zinc-900 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                Descargar imagen
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const SheetModal: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => (
  <BottomSheet open title={title} onClose={onClose}>
    {children}
  </BottomSheet>
);
