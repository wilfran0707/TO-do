import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  BillItem,
  CalendarEvent,
  CaptureTargetModule,
  DebtDirection,
  DebtPayment,
  DebtRecord,
  ExpenseKind,
  FinanceSubTab,
  FinanceTransaction,
  GastosSubTab,
  MainTab,
  MetasSubTab,
  NotificationPrefs,
  ParsedCaptureItem,
  PriorityLevel,
  Profile,
  ReceiptMetadata,
  ReceiptRecord,
  SavingsGoal,
  SettingsSection,
  TaskItem,
  TransactionType,
  UnconfirmedItemRef,
  UrgencyLevel,
  WishlistItem,
} from '../types/models';
import { computeDebtMetrics } from '../engine/debtsEngine';
import { migrateProfileData } from '../engine/migrations';
import {
  buildDueReminderAlerts,
  buildUpcomingScheduledAlerts,
  getEffectiveNotificationPrefs,
  getNotificationCapabilities,
  requestNotificationPermission,
  sanitizeNtfyTopic,
  sendNtfyPush,
  showLocalNotification,
} from '../utils/notifications';
import {
  deleteProfileCascade,
  deleteRecord,
  getMeta,
  getReceiptRecord,
  listProfiles,
  loadProfileBundle,
  putManyRecords,
  putProfile,
  putRecord,
  requestPersistentStorage,
  setMeta,
} from '../db/indexedDb';
import {
  createDefaultProfile,
  generateSampleDataForProfile,
  type CreateProfileParams,
} from '../data/defaults';
import {
  addDaysISO,
  clampDateToMonth,
  monthKeyFromISO,
  shiftMonthKey,
  todayISO,
} from '../utils/dates';
import { compressReceiptImage } from '../utils/imageCompression';
import { hashPin, verifyPin } from '../utils/crypto';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'neutral' | 'success' | 'warning';
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AppContextValue {
  booting: boolean;
  profiles: Profile[];
  activeProfile: Profile | null;
  lockedProfile: Profile | null;
  isLocked: boolean;
  isOnline: boolean;
  canInstallPwa: boolean;
  installPwa: () => Promise<void>;

  activeTab: MainTab;
  setActiveTab: (tab: MainTab) => void;
  financeSubTab: FinanceSubTab;
  setFinanceSubTab: (tab: FinanceSubTab) => void;
  gastosSubTab: GastosSubTab;
  setGastosSubTab: (tab: GastosSubTab) => void;
  debtsSubTab: DebtDirection;
  setDebtsSubTab: (tab: DebtDirection) => void;
  metasSubTab: MetasSubTab;
  setMetasSubTab: (tab: MetasSubTab) => void;
  openFinanceSection: (
    tab: FinanceSubTab,
    opts?: { gastos?: GastosSubTab; debt?: DebtDirection; metas?: MetasSubTab }
  ) => void;
  quickCaptureOpen: boolean;
  setQuickCaptureOpen: (open: boolean) => void;
  reviewOpen: boolean;
  setReviewOpen: (open: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  settingsSection: SettingsSection;
  setSettingsSection: (section: SettingsSection) => void;
  openSettings: (section?: SettingsSection) => void;

  // Notifications
  notificationPermission: NotificationPermission | 'unsupported';
  enableNotifications: () => Promise<boolean>;
  sendTestNotification: () => Promise<boolean>;
  updateNotificationPrefs: (patch: Partial<NotificationPrefs>) => Promise<void>;
  sendTestNtfyPush: (topicOverride?: string) => Promise<void>;
  scheduleNtfyForUpcoming: (topicOverride?: string) => Promise<number>;

  tasks: TaskItem[];
  transactions: FinanceTransaction[];
  bills: BillItem[];
  receiptsMeta: ReceiptMetadata[];
  wishlist: WishlistItem[];
  goals: SavingsGoal[];
  events: CalendarEvent[];
  debts: DebtRecord[];
  unconfirmedItems: UnconfirmedItemRef[];

  toasts: ToastMessage[];
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;

  // Profile & security
  createProfile: (
    params: Omit<CreateProfileParams, 'pinHash' | 'pinSalt'> & { pin?: string },
    withSampleData: boolean
  ) => Promise<void>;
  requestSwitchProfile: (profileId: string) => Promise<void>;
  unlockWithPin: (pin: string) => Promise<boolean>;
  cancelPinSwitch: () => void;
  lockCurrentProfile: () => void;
  updateProfile: (patch: Partial<Omit<Profile, 'id' | 'createdAt'>>) => Promise<void>;
  setProfilePin: (newPin: string | null) => Promise<void>;
  deleteProfile: (profileId: string) => Promise<void>;
  refreshAfterImport: (profileId: string) => Promise<void>;

  // Quick capture & review
  commitParsedCapture: (items: ParsedCaptureItem[]) => Promise<void>;
  confirmUnconfirmedItem: (ref: UnconfirmedItemRef) => Promise<void>;
  confirmAllUnconfirmed: () => Promise<void>;
  deleteUnconfirmedItem: (ref: UnconfirmedItemRef) => Promise<void>;
  rerouteUnconfirmedItem: (ref: UnconfirmedItemRef, target: CaptureTargetModule) => Promise<void>;

  // Tasks
  addTask: (data: {
    title: string;
    categoryId: string;
    urgency: UrgencyLevel;
    scheduledDate: string;
    notes?: string;
  }) => Promise<void>;
  updateTask: (task: TaskItem) => Promise<void>;
  toggleTaskComplete: (taskId: string) => Promise<void>;
  triageTask: (taskId: string, action: 'today' | 'tomorrow' | 'next_week' | 'discard') => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;

  // Finance
  addTransaction: (data: {
    type: Exclude<TransactionType, 'goal_contribution'>;
    expenseKind?: ExpenseKind;
    title: string;
    amount: number;
    date: string;
    categoryId: string;
  }) => Promise<void>;
  updateTransaction: (
    txId: string,
    patch: {
      title: string;
      amount: number;
      date: string;
      categoryId: string;
      type?: Exclude<TransactionType, 'goal_contribution'>;
    }
  ) => Promise<void>;
  deleteTransaction: (txId: string) => Promise<void>;
  addBill: (data: {
    title: string;
    categoryId: string;
    expectedAmount: number;
    dueDate: string;
    recurring: boolean;
    notes?: string;
    alreadyPaid?: boolean;
  }) => Promise<void>;
  deleteBill: (billId: string) => Promise<void>;
  payBill: (
    billId: string,
    opts: { amount: number; date: string; receiptFile?: File | Blob | null }
  ) => Promise<void>;
  unpayBill: (billId: string) => Promise<void>;
  generateRecurringBillsForMonth: (targetMonthKey: string) => Promise<number>;
  getReceiptBlobUrl: (receiptId: string) => Promise<{ url: string; meta: ReceiptMetadata } | null>;
  deleteReceiptFromVault: (receiptId: string) => Promise<void>;

  // Wishlist
  addWishlistItem: (data: {
    title: string;
    estimatedPrice: number;
    priority: PriorityLevel;
    categoryId: string;
    notes?: string;
  }) => Promise<void>;
  markWishlistPurchased: (
    id: string,
    finalPrice: number,
    date?: string,
    registerAsExpense?: boolean
  ) => Promise<void>;
  deleteWishlistItem: (id: string) => Promise<void>;

  // Goals
  addGoal: (data: {
    title: string;
    emoji: string;
    targetAmount: number;
    savedAmount?: number;
    targetDate?: string;
    color: string;
  }) => Promise<void>;
  contributeToGoal: (goalId: string, amount: number, date?: string) => Promise<void>;
  deleteGoal: (goalId: string) => Promise<void>;

  // Debts (Me deben / Yo debo)
  addDebt: (data: {
    direction: DebtDirection;
    personName: string;
    whatsappPhone?: string;
    initialAmount: number;
    sinceDate: string;
    dueDate?: string;
    cutoffDay?: number;
    reason?: string;
    priority?: PriorityLevel;
    totalInstallments?: number;
    affectBalanceOnCreate: boolean;
  }) => Promise<void>;
  updateDebt: (
    debtId: string,
    patch: Partial<
      Pick<
        DebtRecord,
        | 'personName'
        | 'whatsappPhone'
        | 'initialAmount'
        | 'sinceDate'
        | 'dueDate'
        | 'cutoffDay'
        | 'reason'
        | 'priority'
        | 'totalInstallments'
        | 'needsConfirmation'
      >
    >
  ) => Promise<void>;
  addDebtPayment: (
    debtId: string,
    opts: {
      amount: number;
      date: string;
      note?: string;
      registerInFinance: boolean;
      installmentsCount?: number;
    }
  ) => Promise<DebtRecord | null>;
  markDebtPaid: (
    debtId: string,
    opts: { date: string; note?: string; registerInFinance: boolean }
  ) => Promise<DebtRecord | null>;
  deleteDebtPayment: (debtId: string, paymentId: string) => Promise<void>;
  deleteDebt: (debtId: string) => Promise<void>;

  // Calendar
  addEvent: (data: {
    title: string;
    date: string;
    time?: string;
    location?: string;
    notes?: string;
    color: string;
  }) => Promise<void>;
  updateEvent: (event: CalendarEvent) => Promise<void>;
  deleteEvent: (eventId: string) => Promise<void>;
  toggleCalendarLayer: (layer: 'showBills' | 'showTasks' | 'showDebts') => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function makeId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getStartTab(profile: Profile): MainTab {
  if (profile.startScreen === 'finance') return 'finance';
  if (profile.startScreen === 'calendar') return 'calendar';
  return 'tasks';
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [booting, setBooting] = useState(true);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeProfile, setActiveProfile] = useState<Profile | null>(null);
  const [lockedProfile, setLockedProfile] = useState<Profile | null>(null);
  const [pendingSwitchMode, setPendingSwitchMode] = useState(false);

  const [activeTab, setActiveTab] = useState<MainTab>('tasks');
  const [financeSubTab, setFinanceSubTab] = useState<FinanceSubTab>('resumen');
  const [gastosSubTab, setGastosSubTab] = useState<GastosSubTab>('fijos');
  const [debtsSubTab, setDebtsSubTab] = useState<DebtDirection>('owed_to_me');
  const [metasSubTab, setMetasSubTab] = useState<MetasSubTab>('metas');
  const openFinanceSection = useCallback(
    (
      tab: FinanceSubTab,
      opts?: { gastos?: GastosSubTab; debt?: DebtDirection; metas?: MetasSubTab }
    ) => {
      if (opts?.gastos) setGastosSubTab(opts.gastos);
      if (opts?.debt) setDebtsSubTab(opts.debt);
      if (opts?.metas) setMetasSubTab(opts.metas);
      setFinanceSubTab(tab);
      setActiveTab('finance');
    },
    []
  );
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('perfiles');
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getNotificationCapabilities().permission);

  const openSettings = useCallback((section: SettingsSection = 'perfiles') => {
    setSettingsSection(section);
    setSettingsOpen(true);
  }, []);

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [bills, setBills] = useState<BillItem[]>([]);
  const [receiptsMeta, setReceiptsMeta] = useState<ReceiptMetadata[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [debts, setDebts] = useState<DebtRecord[]>([]);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimers = useRef<Map<string, number>>(new Map());

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'neutral') => {
    // Clear existing timers so only one clean toast is shown at a time
    for (const timer of toastTimers.current.values()) {
      window.clearTimeout(timer);
    }
    toastTimers.current.clear();

    const id = makeId('tst');
    setToasts([{ id, text, tone }]);
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      toastTimers.current.delete(id);
    }, 2200);
    toastTimers.current.set(id, timer);
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimers.current.get(id);
    if (timer) window.clearTimeout(timer);
    toastTimers.current.delete(id);
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadIntoState = useCallback(async (profile: Profile) => {
    const bundle = await loadProfileBundle(profile.id);
    const migrated = migrateProfileData(profile, bundle);
    if (migrated.changed) {
      const writes: Promise<unknown>[] = [];
      if (migrated.profileChanged) writes.push(putProfile(migrated.profile));
      if (migrated.updatedTransactions.length > 0) {
        writes.push(putManyRecords('transactions', migrated.updatedTransactions));
      }
      await Promise.all(writes);
      if (migrated.profileChanged) {
        setProfiles((prev) =>
          prev.map((p) => (p.id === migrated.profile.id ? migrated.profile : p))
        );
      }
    }

    setTasks(bundle.tasks);
    setTransactions(migrated.transactions);
    setBills(bundle.bills);
    setReceiptsMeta(bundle.receiptsMeta);
    setWishlist(bundle.wishlist);
    setGoals(bundle.goals);
    setEvents(bundle.events);
    setDebts(bundle.debts ?? []);
    setActiveProfile(migrated.profile);
    setActiveTab(getStartTab(migrated.profile));
    if (migrated.profile.startScreen === 'inbox') {
      setQuickCaptureOpen(true);
    }
    await setMeta('activeProfileId', migrated.profile.id);
  }, []);

  const clearEntityState = useCallback(() => {
    setTasks([]);
    setTransactions([]);
    setBills([]);
    setReceiptsMeta([]);
    setWishlist([]);
    setGoals([]);
    setEvents([]);
    setDebts([]);
  }, []);

  // Boot app from IndexedDB
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        requestPersistentStorage();
        const storedProfiles = await listProfiles();
        if (!alive) return;
        setProfiles(storedProfiles);

        if (storedProfiles.length > 0) {
          const lastId = await getMeta<string>('activeProfileId');
          const chosen =
            storedProfiles.find((p) => p.id === lastId) ?? storedProfiles[0];
          if (chosen.pinHash && chosen.pinSalt) {
            setActiveProfile(chosen);
            setLockedProfile(chosen);
            setPendingSwitchMode(false);
          } else {
            await loadIntoState(chosen);
          }
        }
      } catch (err) {
        console.error('Boot error:', err);
      } finally {
        if (alive) setBooting(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [loadIntoState]);

  // Apply theme & accent palette dynamically
  useEffect(() => {
    const themeTarget = lockedProfile ?? activeProfile;
    const root = document.documentElement;
    const accent = themeTarget?.accent ?? 'indigo';
    const mode = themeTarget?.themeMode ?? 'light';
    root.setAttribute('data-accent', accent);

    const applyDark = () => {
      const prefersDark =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldBeDark = mode === 'dark' || (mode === 'system' && prefersDark);
      root.classList.toggle('dark', shouldBeDark);
    };

    applyDark();
    if (mode === 'system' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', applyDark);
      return () => mq.removeEventListener('change', applyDark);
    }
  }, [activeProfile, lockedProfile]);

  // Online/offline listeners & PWA install prompt
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const installPwa = useCallback(async () => {
    if (!installPromptEvent) return;
    await installPromptEvent.prompt();
    const res = await installPromptEvent.userChoice;
    if (res.outcome === 'accepted') {
      setInstallPromptEvent(null);
      showToast('Flujo se está instalando en tu dispositivo.', 'success');
    }
  }, [installPromptEvent, showToast]);

  // Profile & Security actions
  const createProfile = useCallback(
    async (
      params: Omit<CreateProfileParams, 'pinHash' | 'pinSalt'> & { pin?: string },
      withSampleData: boolean
    ) => {
      let pinHash: string | undefined;
      let pinSalt: string | undefined;
      if (params.pin && /^\d{4}$/.test(params.pin)) {
        const hashed = await hashPin(params.pin);
        pinHash = hashed.hash;
        pinSalt = hashed.salt;
      }

      const newProfile = createDefaultProfile({
        name: params.name,
        avatarEmoji: params.avatarEmoji,
        accent: params.accent,
        themeMode: params.themeMode,
        startScreen: params.startScreen,
        currency: params.currency,
        pinHash,
        pinSalt,
      });

      await putProfile(newProfile);

      if (withSampleData) {
        const sample = generateSampleDataForProfile(
          newProfile.id,
          todayISO(),
          newProfile.currency
        );
        await Promise.all([
          putManyRecords('tasks', sample.tasks),
          putManyRecords('transactions', sample.transactions),
          putManyRecords('bills', sample.bills),
          putManyRecords('receipts', sample.receipts),
          putManyRecords('wishlist', sample.wishlist),
          putManyRecords('goals', sample.goals),
          putManyRecords('events', sample.events),
          putManyRecords('debts', sample.debts),
        ]);
      }

      setProfiles((prev) => [...prev, newProfile]);
      setLockedProfile(null);
      setPendingSwitchMode(false);
      setSettingsOpen(false);
      await loadIntoState(newProfile);
      showToast(`Espacio de ${newProfile.name} listo`, 'success');
    },
    [loadIntoState, showToast]
  );

  const requestSwitchProfile = useCallback(
    async (profileId: string) => {
      const target = profiles.find((p) => p.id === profileId);
      if (!target) return;

      if (target.id === activeProfile?.id && !lockedProfile) {
        setSettingsOpen(false);
        return;
      }

      if (target.pinHash && target.pinSalt) {
        setLockedProfile(target);
        setPendingSwitchMode(true);
        setSettingsOpen(false);
      } else {
        setLockedProfile(null);
        setPendingSwitchMode(false);
        setSettingsOpen(false);
        await loadIntoState(target);
        showToast(`Perfil activo: ${target.name}`);
      }
    },
    [activeProfile?.id, loadIntoState, lockedProfile, profiles, showToast]
  );

  const unlockWithPin = useCallback(
    async (pin: string): Promise<boolean> => {
      const target = lockedProfile;
      if (!target || !target.pinHash || !target.pinSalt) return true;
      const ok = await verifyPin(pin, target.pinHash, target.pinSalt);
      if (!ok) return false;

      setLockedProfile(null);
      setPendingSwitchMode(false);
      await loadIntoState(target);
      return true;
    },
    [loadIntoState, lockedProfile]
  );

  const cancelPinSwitch = useCallback(() => {
    if (pendingSwitchMode && activeProfile) {
      setLockedProfile(null);
      setPendingSwitchMode(false);
    }
  }, [activeProfile, pendingSwitchMode]);

  const lockCurrentProfile = useCallback(() => {
    if (!activeProfile?.pinHash) return;
    setSettingsOpen(false);
    setQuickCaptureOpen(false);
    setReviewOpen(false);
    setLockedProfile(activeProfile);
    setPendingSwitchMode(false);
  }, [activeProfile]);

  const updateProfile = useCallback(
    async (patch: Partial<Omit<Profile, 'id' | 'createdAt'>>) => {
      if (!activeProfile) return;
      const updated: Profile = { ...activeProfile, ...patch };
      await putProfile(updated);
      setActiveProfile(updated);
      setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    },
    [activeProfile]
  );

  // Sync scheduled alerts to IndexedDB meta so Service Worker periodicsync can read them offline
  useEffect(() => {
    if (!activeProfile || lockedProfile) return;
    const prefs = getEffectiveNotificationPrefs(activeProfile);
    if (!prefs.enabled) {
      void setMeta('scheduledAlerts', []);
      return;
    }
    const alerts = buildUpcomingScheduledAlerts(
      prefs,
      events,
      bills,
      tasks,
      new Date(),
      activeProfile.currency,
      debts
    );
    void setMeta('scheduledAlerts', alerts);
  }, [activeProfile, bills, debts, events, lockedProfile, tasks]);

  // Fire due notifications on startup, every 60s, and when returning to the app
  useEffect(() => {
    if (!activeProfile || lockedProfile) return;
    const prefs = getEffectiveNotificationPrefs(activeProfile);
    if (!prefs.enabled) return;

    let cancelled = false;
    const checkDue = async () => {
      if (cancelled) return;
      const cap = getNotificationCapabilities();
      setNotificationPermission(cap.permission);
      if (cap.permission !== 'granted') return;

      const due = buildDueReminderAlerts(
        prefs,
        events,
        bills,
        tasks,
        new Date(),
        activeProfile.currency,
        debts
      );
      if (due.length === 0) return;

      const sentList = (await getMeta<string[]>('sentNotificationIds')) ?? [];
      const sentSet = new Set(Array.isArray(sentList) ? sentList : []);
      let changed = false;

      for (const alert of due) {
        if (sentSet.has(alert.id)) continue;
        const ok = await showLocalNotification(alert.title, alert.body, alert.id);
        if (ok) {
          sentSet.add(alert.id);
          changed = true;
        }
      }

      if (changed) {
        await setMeta('sentNotificationIds', Array.from(sentSet).slice(-120));
      }
    };

    void checkDue();
    const interval = window.setInterval(() => void checkDue(), 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void checkDue();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [activeProfile, bills, debts, events, lockedProfile, tasks]);

  const updateNotificationPrefs = useCallback(
    async (patch: Partial<NotificationPrefs>) => {
      if (!activeProfile) return;
      const next = { ...getEffectiveNotificationPrefs(activeProfile), ...patch };
      if (next.ntfyTopic !== undefined) {
        next.ntfyTopic = sanitizeNtfyTopic(next.ntfyTopic);
      }
      await updateProfile({ notifications: next });
    },
    [activeProfile, updateProfile]
  );

  const enableNotifications = useCallback(async (): Promise<boolean> => {
    const perm = await requestNotificationPermission();
    setNotificationPermission(perm);
    if (perm === 'granted') {
      await updateNotificationPrefs({ enabled: true });
      showToast('Notificaciones activadas en este dispositivo', 'success');
      return true;
    }
    if (perm === 'denied') {
      showToast('Permiso bloqueado. Actívalo en los ajustes del navegador.', 'warning');
    } else if (perm === 'unsupported') {
      showToast('Este navegador requiere instalar la app o usar ntfy.', 'warning');
    }
    return false;
  }, [showToast, updateNotificationPrefs]);

  const sendTestNotification = useCallback(async (): Promise<boolean> => {
    let perm = getNotificationCapabilities().permission;
    if (perm === 'default') {
      perm = await requestNotificationPermission();
      setNotificationPermission(perm);
    }
    if (perm !== 'granted') {
      showToast('Primero activa el permiso de notificaciones.', 'warning');
      return false;
    }
    const ok = await showLocalNotification(
      'Flujo · Prueba de notificación',
      '¡Listo! Tus recordatorios están funcionando en este dispositivo.',
      `flujo-test-${Date.now()}`
    );
    if (ok) showToast('Notificación de prueba enviada', 'success');
    else showToast('No se pudo mostrar la notificación.', 'warning');
    return ok;
  }, [showToast]);

  const sendTestNtfyPush = useCallback(
    async (topicOverride?: string) => {
      const topic = sanitizeNtfyTopic(
        topicOverride ?? getEffectiveNotificationPrefs(activeProfile).ntfyTopic ?? ''
      );
      if (!topic) {
        showToast('Escribe primero un nombre de canal privado.', 'warning');
        return;
      }
      const res = await sendNtfyPush(topic, {
        title: 'Flujo · Push con app cerrada',
        body: '¡Conexión exitosa! Recibirás alertas aunque Flujo esté cerrada.',
        clickUrl: window.location.href,
      });
      if (res.ok) {
        showToast('Push de prueba enviado a tu canal ntfy', 'success');
      } else {
        showToast(res.error || 'No se pudo enviar la prueba push', 'warning');
      }
    },
    [activeProfile, showToast]
  );

  const scheduleNtfyForUpcoming = useCallback(
    async (topicOverride?: string): Promise<number> => {
      if (!activeProfile) return 0;
      const prefs = getEffectiveNotificationPrefs(activeProfile);
      const topic = sanitizeNtfyTopic(topicOverride ?? prefs.ntfyTopic ?? '');
      if (!topic) {
        showToast('Escribe primero un canal privado de ntfy.', 'warning');
        return 0;
      }
      const upcoming = buildUpcomingScheduledAlerts(
        { ...prefs, enabled: true },
        events,
        bills,
        tasks,
        new Date(),
        activeProfile.currency,
        debts
      );
      if (upcoming.length === 0) {
        showToast('No hay eventos, recibos, deudas o tareas urgentes en las próximas 72 h.');
        return 0;
      }

      let sent = 0;
      const clickUrl = window.location.href;
      for (const alert of upcoming.slice(0, 12)) {
        const res = await sendNtfyPush(topic, {
          title: alert.title,
          body: alert.body,
          atUnixSeconds: Math.floor(alert.triggerAt / 1000),
          clickUrl,
        });
        if (res.ok) sent += 1;
      }

      if (sent > 0) {
        showToast(
          `${sent} ${sent === 1 ? 'alerta programada' : 'alertas programadas'} con app cerrada`,
          'success'
        );
      } else {
        showToast('No se pudieron programar alertas en ntfy.sh.', 'warning');
      }
      return sent;
    },
    [activeProfile, bills, debts, events, showToast, tasks]
  );

  const setProfilePin = useCallback(
    async (newPin: string | null) => {
      if (!activeProfile) return;
      if (newPin === null) {
        await updateProfile({ pinHash: undefined, pinSalt: undefined });
        showToast('PIN de acceso eliminado');
        return;
      }
      if (!/^\d{4}$/.test(newPin)) return;
      const { hash, salt } = await hashPin(newPin);
      await updateProfile({ pinHash: hash, pinSalt: salt });
      showToast('PIN de 4 dígitos actualizado', 'success');
    },
    [activeProfile, showToast, updateProfile]
  );

  const deleteProfile = useCallback(
    async (profileId: string) => {
      await deleteProfileCascade(profileId);
      const remaining = profiles.filter((p) => p.id !== profileId);
      setProfiles(remaining);
      setSettingsOpen(false);

      if (remaining.length === 0) {
        clearEntityState();
        setActiveProfile(null);
        setLockedProfile(null);
        showToast('Perfil eliminado');
        return;
      }

      if (activeProfile?.id === profileId) {
        const next = remaining[0];
        if (next.pinHash && next.pinSalt) {
          clearEntityState();
          setActiveProfile(next);
          setLockedProfile(next);
          setPendingSwitchMode(false);
        } else {
          await loadIntoState(next);
        }
      }
      showToast('Perfil eliminado');
    },
    [activeProfile?.id, clearEntityState, loadIntoState, profiles, showToast]
  );

  const refreshAfterImport = useCallback(
    async (profileId: string) => {
      const updatedProfiles = await listProfiles();
      setProfiles(updatedProfiles);
      const imported = updatedProfiles.find((p) => p.id === profileId);
      if (imported) {
        setLockedProfile(null);
        setPendingSwitchMode(false);
        await loadIntoState(imported);
        showToast(`Respaldo de ${imported.name} restaurado`, 'success');
      }
    },
    [loadIntoState, showToast]
  );

  // Quick capture commit
  const commitParsedCapture = useCallback(
    async (items: ParsedCaptureItem[]) => {
      if (!activeProfile || items.length === 0) return;
      const now = new Date().toISOString();
      const pid = activeProfile.id;

      const newTasks: TaskItem[] = [];
      const newBills: BillItem[] = [];
      const newTxs: FinanceTransaction[] = [];
      const newWishes: WishlistItem[] = [];
      const newEvents: CalendarEvent[] = [];
      const newDebts: DebtRecord[] = [];

      const fallbackTaskCat = activeProfile.taskCategories[0]?.id ?? 'personal';
      const fallbackExpCat = activeProfile.expenseCategories[0]?.id ?? 'servicios';

      for (const item of items) {
        const safeTaskCat = activeProfile.taskCategories.some((c) => c.id === item.categoryId)
          ? item.categoryId
          : fallbackTaskCat;
        const safeExpCat = activeProfile.expenseCategories.some((c) => c.id === item.categoryId)
          ? item.categoryId
          : fallbackExpCat;

        if (item.module === 'task') {
          newTasks.push({
            id: makeId('task'),
            profileId: pid,
            title: item.title,
            categoryId: safeTaskCat,
            urgency: item.urgency,
            scheduledDate: item.date,
            completed: false,
            needsConfirmation: true,
            sourceText: item.rawText,
            createdAt: now,
            updatedAt: now,
          });
        } else if (item.module === 'bill') {
          newBills.push({
            id: makeId('bill'),
            profileId: pid,
            title: item.title,
            categoryId: safeExpCat,
            expectedAmount: item.amount ?? 0,
            dueDate: item.date,
            monthKey: monthKeyFromISO(item.date),
            status: 'pending',
            recurring: false,
            needsConfirmation: true,
            sourceText: item.rawText,
            createdAt: now,
            updatedAt: now,
          });
        } else if (item.module === 'expense' || item.module === 'income') {
          newTxs.push({
            id: makeId('tx'),
            profileId: pid,
            type: item.module,
            expenseKind: item.module === 'expense' ? 'variable' : undefined,
            title: item.title,
            amount: item.amount ?? 0,
            date: item.date,
            monthKey: monthKeyFromISO(item.date),
            categoryId: item.module === 'income' ? 'ingresos' : safeExpCat,
            needsConfirmation: true,
            sourceText: item.rawText,
            createdAt: now,
          });
        } else if (item.module === 'wishlist') {
          newWishes.push({
            id: makeId('wish'),
            profileId: pid,
            title: item.title,
            estimatedPrice: item.amount ?? 0,
            priority: item.urgency === 'high' ? 'high' : 'medium',
            categoryId: safeExpCat,
            status: 'wanted',
            needsConfirmation: true,
            sourceText: item.rawText,
            createdAt: now,
          });
        } else if (item.module === 'owed_to_me' || item.module === 'i_owe') {
          const personName =
            item.debtMeta?.personName?.trim() ||
            item.title.split('·')[0].trim() ||
            'Persona';
          const reason = item.debtMeta?.reason?.trim() || undefined;
          const sinceDate = item.debtMeta?.sinceDate || item.date || todayISO();
          const dueDate = item.debtMeta?.dueDate || (item.date && item.date !== sinceDate ? item.date : undefined);
          const explicitUrgentCue =
            /\b(urgente|hoy\s+s[ií]\s+o\s+s[ií]|prioridad|importante|asap|impostergable|ahora\s+mismo|inmediato)\b/i.test(
              item.rawText
            );
          const isDueTodayOrPast = Boolean(dueDate && dueDate <= todayISO());
          newDebts.push({
            id: makeId('debt'),
            profileId: pid,
            direction: item.module,
            personName,
            initialAmount: item.amount ?? 0,
            sinceDate,
            dueDate,
            reason,
            priority:
              item.module === 'i_owe'
                ? explicitUrgentCue || isDueTodayOrPast
                  ? 'high'
                  : 'medium'
                : undefined,
            payments: [],
            affectBalanceOnCreate: false,
            needsConfirmation: true,
            sourceText: item.rawText,
            createdAt: now,
            updatedAt: now,
          });
        } else if (item.module === 'event') {
          newEvents.push({
            id: makeId('evt'),
            profileId: pid,
            title: item.title,
            date: item.date,
            time: item.time,
            color:
              activeProfile.accent === 'terracota'
                ? '#C2410C'
                : activeProfile.accent === 'bosque'
                  ? '#15803D'
                  : activeProfile.accent === 'oceano'
                    ? '#0369A1'
                    : activeProfile.accent === 'ciruela'
                      ? '#86198F'
                      : activeProfile.accent === 'rosado'
                        ? '#DB2777'
                        : activeProfile.accent === 'grafito'
                          ? '#27272A'
                          : '#4F46E5',
            needsConfirmation: true,
            sourceText: item.rawText,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      await Promise.all([
        putManyRecords('tasks', newTasks),
        putManyRecords('bills', newBills),
        putManyRecords('transactions', newTxs),
        putManyRecords('wishlist', newWishes),
        putManyRecords('events', newEvents),
        putManyRecords('debts', newDebts),
      ]);

      if (newTasks.length) setTasks((prev) => [...newTasks, ...prev]);
      if (newBills.length) setBills((prev) => [...newBills, ...prev]);
      if (newTxs.length) setTransactions((prev) => [...newTxs, ...prev]);
      if (newWishes.length) setWishlist((prev) => [...newWishes, ...prev]);
      if (newEvents.length) setEvents((prev) => [...newEvents, ...prev]);
      if (newDebts.length) setDebts((prev) => [...newDebts, ...prev]);

      // Non-blocking ntfy scheduling for captured events/bills/debts
      const prefs = getEffectiveNotificationPrefs(activeProfile);
      if (prefs.ntfyTopic && (newEvents.length > 0 || newBills.length > 0 || newDebts.length > 0)) {
        const alerts = buildUpcomingScheduledAlerts(
          { ...prefs, enabled: true },
          newEvents,
          newBills,
          [],
          new Date(),
          activeProfile.currency,
          newDebts
        );
        for (const alert of alerts.slice(0, 6)) {
          void sendNtfyPush(prefs.ntfyTopic, {
            title: alert.title,
            body: alert.body,
            atUnixSeconds: Math.floor(alert.triggerAt / 1000),
            clickUrl: window.location.href,
          });
        }
      }

      setQuickCaptureOpen(false);
      showToast(
        items.length === 1
          ? '1 elemento organizado (Por confirmar)'
          : `${items.length} elementos organizados (Por confirmar)`,
        'success'
      );
    },
    [activeProfile, showToast]
  );

  // Unconfirmed items aggregate
  const unconfirmedItems = useMemo<UnconfirmedItemRef[]>(() => {
    const out: UnconfirmedItemRef[] = [];
    for (const t of tasks) {
      if (t.needsConfirmation && !t.discarded) {
        out.push({
          id: t.id,
          module: 'task',
          title: t.title,
          subtitle: 'Organización · Tarea',
          date: t.scheduledDate,
          categoryId: t.categoryId,
          rawText: t.sourceText,
        });
      }
    }
    for (const b of bills) {
      if (b.needsConfirmation) {
        out.push({
          id: b.id,
          module: 'bill',
          title: b.title,
          subtitle: 'Finanzas · Gasto fijo',
          date: b.dueDate,
          amount: b.expectedAmount,
          categoryId: b.categoryId,
          rawText: b.sourceText,
        });
      }
    }
    for (const tx of transactions) {
      if (tx.needsConfirmation && (tx.type === 'income' || tx.type === 'expense')) {
        out.push({
          id: tx.id,
          module: tx.type,
          title: tx.title,
          subtitle: tx.type === 'income' ? 'Finanzas · Ingreso' : 'Finanzas · Gasto variable',
          date: tx.date,
          amount: tx.amount,
          categoryId: tx.categoryId,
          rawText: tx.sourceText,
        });
      }
    }
    for (const w of wishlist) {
      if (w.needsConfirmation) {
        out.push({
          id: w.id,
          module: 'wishlist',
          title: w.title,
          subtitle: 'Finanzas · Lista de deseos',
          date: w.createdAt.slice(0, 10),
          amount: w.estimatedPrice,
          categoryId: w.categoryId,
          rawText: w.sourceText,
        });
      }
    }
    for (const e of events) {
      if (e.needsConfirmation) {
        out.push({
          id: e.id,
          module: 'event',
          title: e.title,
          subtitle: 'Calendario · Evento',
          date: e.date,
          time: e.time,
          rawText: e.sourceText,
        });
      }
    }
    for (const d of debts) {
      if (d.needsConfirmation) {
        out.push({
          id: d.id,
          module: d.direction,
          title: d.reason ? `${d.personName} · ${d.reason}` : d.personName,
          subtitle: d.direction === 'owed_to_me' ? 'Finanzas · Me deben' : 'Finanzas · Yo debo',
          date: d.dueDate ?? d.sinceDate,
          amount: d.initialAmount,
          rawText: d.sourceText,
        });
      }
    }
    return out;
  }, [bills, debts, events, tasks, transactions, wishlist]);

  const confirmUnconfirmedItem = useCallback(async (ref: UnconfirmedItemRef) => {
    if (ref.module === 'task') {
      const target = tasks.find((t) => t.id === ref.id);
      if (!target) return;
      const updated = { ...target, needsConfirmation: false, updatedAt: new Date().toISOString() };
      await putRecord('tasks', updated);
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } else if (ref.module === 'bill') {
      const target = bills.find((b) => b.id === ref.id);
      if (!target) return;
      const updated = { ...target, needsConfirmation: false, updatedAt: new Date().toISOString() };
      await putRecord('bills', updated);
      setBills((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    } else if (ref.module === 'expense' || ref.module === 'income') {
      const target = transactions.find((t) => t.id === ref.id);
      if (!target) return;
      const updated = { ...target, needsConfirmation: false };
      await putRecord('transactions', updated);
      setTransactions((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } else if (ref.module === 'wishlist') {
      const target = wishlist.find((w) => w.id === ref.id);
      if (!target) return;
      const updated = { ...target, needsConfirmation: false };
      await putRecord('wishlist', updated);
      setWishlist((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
    } else if (ref.module === 'event') {
      const target = events.find((e) => e.id === ref.id);
      if (!target) return;
      const updated = { ...target, needsConfirmation: false, updatedAt: new Date().toISOString() };
      await putRecord('events', updated);
      setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    } else if (ref.module === 'owed_to_me' || ref.module === 'i_owe') {
      const target = debts.find((d) => d.id === ref.id);
      if (!target) return;
      const updated = { ...target, needsConfirmation: false, updatedAt: new Date().toISOString() };
      await putRecord('debts', updated);
      setDebts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    }
  }, [bills, debts, events, tasks, transactions, wishlist]);

  const confirmAllUnconfirmed = useCallback(async () => {
    const now = new Date().toISOString();
    const tUp = tasks.filter((t) => t.needsConfirmation).map((t) => ({ ...t, needsConfirmation: false, updatedAt: now }));
    const bUp = bills.filter((b) => b.needsConfirmation).map((b) => ({ ...b, needsConfirmation: false, updatedAt: now }));
    const txUp = transactions.filter((t) => t.needsConfirmation).map((t) => ({ ...t, needsConfirmation: false }));
    const wUp = wishlist.filter((w) => w.needsConfirmation).map((w) => ({ ...w, needsConfirmation: false }));
    const eUp = events.filter((e) => e.needsConfirmation).map((e) => ({ ...e, needsConfirmation: false, updatedAt: now }));
    const dUp = debts.filter((d) => d.needsConfirmation).map((d) => ({ ...d, needsConfirmation: false, updatedAt: now }));

    await Promise.all([
      putManyRecords('tasks', tUp),
      putManyRecords('bills', bUp),
      putManyRecords('transactions', txUp),
      putManyRecords('wishlist', wUp),
      putManyRecords('events', eUp),
      putManyRecords('debts', dUp),
    ]);

    setTasks((prev) => prev.map((t) => ({ ...t, needsConfirmation: false })));
    setBills((prev) => prev.map((b) => ({ ...b, needsConfirmation: false })));
    setTransactions((prev) => prev.map((t) => ({ ...t, needsConfirmation: false })));
    setWishlist((prev) => prev.map((w) => ({ ...w, needsConfirmation: false })));
    setEvents((prev) => prev.map((e) => ({ ...e, needsConfirmation: false })));
    setDebts((prev) => prev.map((d) => ({ ...d, needsConfirmation: false })));
    setReviewOpen(false);
    showToast('Todo confirmado', 'success');
  }, [bills, debts, events, showToast, tasks, transactions, wishlist]);

  const deleteUnconfirmedItem = useCallback(async (ref: UnconfirmedItemRef) => {
    if (ref.module === 'task') {
      await deleteRecord('tasks', ref.id);
      setTasks((prev) => prev.filter((t) => t.id !== ref.id));
    } else if (ref.module === 'bill') {
      await deleteRecord('bills', ref.id);
      setBills((prev) => prev.filter((b) => b.id !== ref.id));
    } else if (ref.module === 'expense' || ref.module === 'income') {
      await deleteRecord('transactions', ref.id);
      setTransactions((prev) => prev.filter((t) => t.id !== ref.id));
    } else if (ref.module === 'wishlist') {
      await deleteRecord('wishlist', ref.id);
      setWishlist((prev) => prev.filter((w) => w.id !== ref.id));
    } else if (ref.module === 'event') {
      await deleteRecord('events', ref.id);
      setEvents((prev) => prev.filter((e) => e.id !== ref.id));
    } else if (ref.module === 'owed_to_me' || ref.module === 'i_owe') {
      await deleteRecord('debts', ref.id);
      setDebts((prev) => prev.filter((d) => d.id !== ref.id));
    }
  }, []);

  const rerouteUnconfirmedItem = useCallback(
    async (ref: UnconfirmedItemRef, target: CaptureTargetModule) => {
      if (!activeProfile || ref.module === target) return;
      await deleteUnconfirmedItem(ref);
      const parsed: ParsedCaptureItem = {
        id: makeId('rr'),
        rawText: ref.rawText ?? ref.title,
        title: ref.title,
        module: target,
        categoryId:
          target === 'task'
            ? activeProfile.taskCategories[0]?.id ?? 'personal'
            : activeProfile.expenseCategories[0]?.id ?? 'servicios',
        amount: ref.amount,
        date: ref.date || todayISO(),
        time: ref.time,
        urgency: 'normal',
        confidence: 'alta',
        reason: 'Movido manualmente',
      };
      await commitParsedCapture([parsed]);
    },
    [activeProfile, commitParsedCapture, deleteUnconfirmedItem]
  );

  // Task CRUD
  const addTask = useCallback(
    async (data: {
      title: string;
      categoryId: string;
      urgency: UrgencyLevel;
      scheduledDate: string;
      notes?: string;
    }) => {
      if (!activeProfile) return;
      const now = new Date().toISOString();
      const task: TaskItem = {
        id: makeId('task'),
        profileId: activeProfile.id,
        title: data.title.trim(),
        categoryId: data.categoryId,
        urgency: data.urgency,
        scheduledDate: data.scheduledDate,
        completed: false,
        notes: data.notes?.trim() || undefined,
        needsConfirmation: false,
        createdAt: now,
        updatedAt: now,
      };
      await putRecord('tasks', task);
      setTasks((prev) => [task, ...prev]);
      showToast('Tarea agregada', 'success');
    },
    [activeProfile, showToast]
  );

  const updateTask = useCallback(async (task: TaskItem) => {
    const updated = { ...task, updatedAt: new Date().toISOString() };
    await putRecord('tasks', updated);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }, []);

  const toggleTaskComplete = useCallback(
    async (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;
      const nextDone = !target.completed;
      const updated: TaskItem = {
        ...target,
        completed: nextDone,
        completedAt: nextDone ? `${todayISO()}T${new Date().toISOString().slice(11)}` : undefined,
        needsConfirmation: nextDone ? false : target.needsConfirmation,
        updatedAt: new Date().toISOString(),
      };
      await putRecord('tasks', updated);
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      if (nextDone) showToast('¡Tarea completada!', 'success');
    },
    [showToast, tasks]
  );

  const triageTask = useCallback(
    async (taskId: string, action: 'today' | 'tomorrow' | 'next_week' | 'discard') => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;
      const today = todayISO();
      let updated: TaskItem;
      if (action === 'today') {
        updated = { ...target, scheduledDate: today, updatedAt: new Date().toISOString() };
        showToast('Reprogramada para hoy');
      } else if (action === 'tomorrow') {
        updated = {
          ...target,
          scheduledDate: addDaysISO(today, 1),
          updatedAt: new Date().toISOString(),
        };
        showToast('Movida para mañana');
      } else if (action === 'next_week') {
        updated = {
          ...target,
          scheduledDate: addDaysISO(today, 7),
          updatedAt: new Date().toISOString(),
        };
        showToast('Movida a la próxima semana');
      } else {
        updated = { ...target, discarded: true, updatedAt: new Date().toISOString() };
        showToast('Tarea descartada');
      }
      await putRecord('tasks', updated);
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    },
    [showToast, tasks]
  );

  const deleteTask = useCallback(async (taskId: string) => {
    await deleteRecord('tasks', taskId);
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  }, []);

  // Finance CRUD
  const addTransaction = useCallback(
    async (data: {
      type: Exclude<TransactionType, 'goal_contribution'>;
      expenseKind?: ExpenseKind;
      title: string;
      amount: number;
      date: string;
      categoryId: string;
    }) => {
      if (!activeProfile) return;
      const tx: FinanceTransaction = {
        id: makeId('tx'),
        profileId: activeProfile.id,
        type: data.type,
        expenseKind:
          data.type === 'expense' ? data.expenseKind ?? 'variable' : undefined,
        title: data.title.trim(),
        amount: data.amount,
        date: data.date,
        monthKey: monthKeyFromISO(data.date),
        categoryId: data.categoryId,
        needsConfirmation: false,
        createdAt: new Date().toISOString(),
      };
      await putRecord('transactions', tx);
      setTransactions((prev) => [tx, ...prev]);
      showToast(
        data.type === 'income'
          ? 'Ingreso registrado'
          : tx.expenseKind === 'fixed'
            ? 'Gasto fijo registrado'
            : 'Gasto variable registrado',
        'success'
      );
    },
    [activeProfile, showToast]
  );

  const updateTransaction = useCallback(
    async (
      txId: string,
      patch: {
        title: string;
        amount: number;
        date: string;
        categoryId: string;
        type?: Exclude<TransactionType, 'goal_contribution'>;
      }
    ) => {
      const target = transactions.find((t) => t.id === txId);
      if (!target) return;

      const isLinked = Boolean(
        target.linkedBillId ||
          target.linkedGoalId ||
          target.linkedWishlistId ||
          target.linkedDebtId
      );
      const nextType: TransactionType =
        !isLinked && patch.type ? patch.type : target.type;
      const nextMonthKey = target.linkedBillId
        ? target.monthKey
        : monthKeyFromISO(patch.date);
      const updatedTx: FinanceTransaction = {
        ...target,
        type: nextType,
        title: patch.title.trim() || target.title,
        amount: patch.amount,
        date: patch.date,
        monthKey: nextMonthKey,
        categoryId: patch.categoryId,
        needsConfirmation: false,
      };

      const writes: Promise<unknown>[] = [putRecord('transactions', updatedTx)];

      // Keep linked bill paid amount/date synced
      if (target.linkedBillId) {
        const bill = bills.find((b) => b.id === target.linkedBillId);
        if (bill) {
          const updatedBill: BillItem = {
            ...bill,
            paidAmount: patch.amount,
            paidDate: patch.date,
            updatedAt: new Date().toISOString(),
          };
          writes.push(putRecord('bills', updatedBill));
          setBills((prev) => prev.map((b) => (b.id === updatedBill.id ? updatedBill : b)));
        }
      }

      // Keep linked goal savedAmount synced by exact delta
      if (target.linkedGoalId) {
        const goal = goals.find((g) => g.id === target.linkedGoalId);
        if (goal) {
          const delta = patch.amount - target.amount;
          const updatedGoal: SavingsGoal = {
            ...goal,
            savedAmount: Math.max(0, goal.savedAmount + delta),
            updatedAt: new Date().toISOString(),
          };
          writes.push(putRecord('goals', updatedGoal));
          setGoals((prev) => prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g)));
        }
      }

      // Keep linked wishlist finalPrice/purchasedDate synced
      if (target.linkedWishlistId) {
        const wish = wishlist.find((w) => w.id === target.linkedWishlistId);
        if (wish) {
          const updatedWish: WishlistItem = {
            ...wish,
            finalPrice: patch.amount,
            purchasedDate: patch.date,
          };
          writes.push(putRecord('wishlist', updatedWish));
          setWishlist((prev) => prev.map((w) => (w.id === updatedWish.id ? updatedWish : w)));
        }
      }

      // Keep linked debt payment synced when edited from Finance movements
      if (target.linkedDebtId && target.linkedDebtPaymentId) {
        const debt = debts.find((d) => d.id === target.linkedDebtId);
        if (debt) {
          const updatedDebt: DebtRecord = {
            ...debt,
            payments: debt.payments.map((p) =>
              p.id === target.linkedDebtPaymentId
                ? { ...p, amount: patch.amount, date: patch.date }
                : p
            ),
            updatedAt: new Date().toISOString(),
          };
          writes.push(putRecord('debts', updatedDebt));
          setDebts((prev) => prev.map((d) => (d.id === updatedDebt.id ? updatedDebt : d)));
        }
      }

      await Promise.all(writes);
      setTransactions((prev) => prev.map((t) => (t.id === updatedTx.id ? updatedTx : t)));
      showToast('Movimiento actualizado', 'success');
    },
    [bills, debts, goals, showToast, transactions, wishlist]
  );

  const deleteTransaction = useCallback(
    async (txId: string) => {
      const target = transactions.find((t) => t.id === txId);
      if (!target) return;

      // If linked to a bill, revert bill to pending cleanly
      if (target.linkedBillId) {
        const bill = bills.find((b) => b.id === target.linkedBillId);
        if (bill) {
          const reverted: BillItem = {
            ...bill,
            status: 'pending',
            paidAmount: undefined,
            paidDate: undefined,
            linkedTransactionId: undefined,
            updatedAt: new Date().toISOString(),
          };
          await putRecord('bills', reverted);
          setBills((prev) => prev.map((b) => (b.id === reverted.id ? reverted : b)));
        }
      }
      // If linked to a goal contribution, subtract from savedAmount
      if (target.linkedGoalId) {
        const goal = goals.find((g) => g.id === target.linkedGoalId);
        if (goal) {
          const updatedGoal: SavingsGoal = {
            ...goal,
            savedAmount: Math.max(0, goal.savedAmount - target.amount),
            updatedAt: new Date().toISOString(),
          };
          await putRecord('goals', updatedGoal);
          setGoals((prev) => prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g)));
        }
      }
      // If linked to a debt payment or initial loan transaction, unlink cleanly without deleting the debt
      if (target.linkedDebtId) {
        const debt = debts.find((d) => d.id === target.linkedDebtId);
        if (debt) {
          const updatedDebt: DebtRecord = {
            ...debt,
            initialTransactionId:
              debt.initialTransactionId === txId ? undefined : debt.initialTransactionId,
            payments: target.linkedDebtPaymentId
              ? debt.payments.map((p) =>
                  p.id === target.linkedDebtPaymentId
                    ? { ...p, linkedTransactionId: undefined }
                    : p
                )
              : debt.payments,
            updatedAt: new Date().toISOString(),
          };
          await putRecord('debts', updatedDebt);
          setDebts((prev) => prev.map((d) => (d.id === updatedDebt.id ? updatedDebt : d)));
        }
      }

      await deleteRecord('transactions', txId);
      setTransactions((prev) => prev.filter((t) => t.id !== txId));
      showToast('Movimiento eliminado');
    },
    [bills, debts, goals, showToast, transactions]
  );

  const addBill = useCallback(
    async (data: {
      title: string;
      categoryId: string;
      expectedAmount: number;
      dueDate: string;
      recurring: boolean;
      notes?: string;
      alreadyPaid?: boolean;
    }) => {
      if (!activeProfile) return;
      const now = new Date().toISOString();
      const billId = makeId('bill');
      const shouldCreatePaidTx = Boolean(data.alreadyPaid && data.expectedAmount > 0);
      const txId = shouldCreatePaidTx ? makeId('tx') : undefined;

      const bill: BillItem = {
        id: billId,
        profileId: activeProfile.id,
        title: data.title.trim(),
        categoryId: data.categoryId,
        expectedAmount: data.expectedAmount,
        dueDate: data.dueDate,
        monthKey: monthKeyFromISO(data.dueDate),
        status: shouldCreatePaidTx ? 'paid' : 'pending',
        recurring: data.recurring,
        paidAmount: shouldCreatePaidTx ? data.expectedAmount : undefined,
        paidDate: shouldCreatePaidTx ? data.dueDate : undefined,
        linkedTransactionId: txId,
        notes: data.notes?.trim() || undefined,
        needsConfirmation: false,
        createdAt: now,
        updatedAt: now,
      };

      const writes: Promise<unknown>[] = [putRecord('bills', bill)];
      let createdTx: FinanceTransaction | undefined;
      if (shouldCreatePaidTx && txId) {
        createdTx = {
          id: txId,
          profileId: activeProfile.id,
          type: 'expense',
          expenseKind: 'fixed',
          title: `Pago gasto fijo: ${bill.title}`,
          amount: data.expectedAmount,
          date: data.dueDate,
          monthKey: bill.monthKey,
          categoryId: bill.categoryId,
          linkedBillId: bill.id,
          needsConfirmation: false,
          createdAt: now,
        };
        writes.push(putRecord('transactions', createdTx));
      }

      await Promise.all(writes);
      setBills((prev) => [bill, ...prev]);
      if (createdTx) setTransactions((prev) => [createdTx!, ...prev]);
      showToast(
        shouldCreatePaidTx ? 'Gasto fijo registrado como pagado' : 'Gasto fijo programado',
        'success'
      );

      if (!shouldCreatePaidTx) {
        const prefs = getEffectiveNotificationPrefs(activeProfile);
        if (prefs.ntfyTopic) {
          const billAlerts = buildUpcomingScheduledAlerts(
            { ...prefs, enabled: true, notifyBillsDue: true },
            [],
            [bill],
            [],
            new Date(),
            activeProfile.currency
          );
          for (const alert of billAlerts) {
            void sendNtfyPush(prefs.ntfyTopic, {
              title: alert.title,
              body: alert.body,
              atUnixSeconds: Math.floor(alert.triggerAt / 1000),
              clickUrl: window.location.href,
            });
          }
        }
      }
    },
    [activeProfile, showToast]
  );

  const deleteBill = useCallback(
    async (billId: string) => {
      const target = bills.find((b) => b.id === billId);
      await deleteRecord('bills', billId);
      setBills((prev) => prev.filter((b) => b.id !== billId));
      if (target?.linkedTransactionId) {
        await deleteRecord('transactions', target.linkedTransactionId);
        setTransactions((prev) => prev.filter((t) => t.id !== target.linkedTransactionId));
      }
      showToast('Gasto fijo eliminado');
    },
    [bills, showToast]
  );

  const payBill = useCallback(
    async (
      billId: string,
      opts: { amount: number; date: string; receiptFile?: File | Blob | null }
    ) => {
      if (!activeProfile) return;
      const bill = bills.find((b) => b.id === billId);
      if (!bill) return;

      const now = new Date().toISOString();
      const txId = makeId('tx');
      let receiptRecord: ReceiptRecord | undefined;

      if (opts.receiptFile) {
        const compressed = await compressReceiptImage(opts.receiptFile);
        receiptRecord = {
          id: makeId('rcp'),
          profileId: activeProfile.id,
          serviceName: bill.title,
          monthKey: monthKeyFromISO(opts.date),
          mimeType: compressed.mimeType,
          width: compressed.width,
          height: compressed.height,
          originalSize: compressed.originalSize,
          compressedSize: compressed.compressedSize,
          linkedBillId: bill.id,
          linkedTransactionId: txId,
          createdAt: now,
          blob: compressed.blob,
        };
        await putRecord('receipts', receiptRecord);
        const { blob: _b, ...meta } = receiptRecord;
        setReceiptsMeta((prev) => [meta, ...prev]);
      }

      const tx: FinanceTransaction = {
        id: txId,
        profileId: activeProfile.id,
        type: 'expense',
        expenseKind: 'fixed',
        title: `Pago gasto fijo: ${bill.title}`,
        amount: opts.amount,
        date: opts.date,
        monthKey: bill.monthKey,
        categoryId: bill.categoryId,
        linkedBillId: bill.id,
        receiptId: receiptRecord?.id,
        needsConfirmation: false,
        createdAt: now,
      };

      const updatedBill: BillItem = {
        ...bill,
        status: 'paid',
        paidAmount: opts.amount,
        paidDate: opts.date,
        linkedTransactionId: txId,
        receiptId: receiptRecord?.id ?? bill.receiptId,
        needsConfirmation: false,
        updatedAt: now,
      };

      await Promise.all([putRecord('transactions', tx), putRecord('bills', updatedBill)]);
      setTransactions((prev) => [tx, ...prev]);
      setBills((prev) => prev.map((b) => (b.id === updatedBill.id ? updatedBill : b)));

      showToast(
        receiptRecord
          ? `Pagado y comprobante guardado`
          : `${bill.title} marcado como pagado`,
        'success'
      );
    },
    [activeProfile, bills, showToast]
  );

  const unpayBill = useCallback(
    async (billId: string) => {
      const bill = bills.find((b) => b.id === billId);
      if (!bill) return;
      const reverted: BillItem = {
        ...bill,
        status: 'pending',
        paidAmount: undefined,
        paidDate: undefined,
        linkedTransactionId: undefined,
        updatedAt: new Date().toISOString(),
      };
      await putRecord('bills', reverted);
      setBills((prev) => prev.map((b) => (b.id === reverted.id ? reverted : b)));
      if (bill.linkedTransactionId) {
        await deleteRecord('transactions', bill.linkedTransactionId);
        setTransactions((prev) => prev.filter((t) => t.id !== bill.linkedTransactionId));
      }
      showToast('Pago revertido a pendiente');
    },
    [bills, showToast]
  );

  const generateRecurringBillsForMonth = useCallback(
    async (targetMonthKey: string): Promise<number> => {
      if (!activeProfile) return 0;
      const prevMonthKey = shiftMonthKey(targetMonthKey, -1);
      const existingTitles = new Set(
        bills
          .filter((b) => b.monthKey === targetMonthKey)
          .map((b) => b.title.trim().toLowerCase())
      );

      // Look in previous month first, otherwise any recurring bill from earlier months
      const recurringTemplates = new Map<string, BillItem>();
      const sortedBills = [...bills].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
      for (const b of sortedBills) {
        if (b.recurring && b.monthKey <= prevMonthKey) {
          recurringTemplates.set(b.title.trim().toLowerCase(), b);
        }
      }

      const now = new Date().toISOString();
      const toCreate: BillItem[] = [];
      for (const [key, tpl] of recurringTemplates.entries()) {
        if (existingTitles.has(key)) continue;
        toCreate.push({
          id: makeId('bill'),
          profileId: activeProfile.id,
          title: tpl.title,
          categoryId: tpl.categoryId,
          expectedAmount: tpl.expectedAmount,
          dueDate: clampDateToMonth(tpl.dueDate, targetMonthKey),
          monthKey: targetMonthKey,
          status: 'pending',
          recurring: true,
          notes: tpl.notes,
          needsConfirmation: false,
          createdAt: now,
          updatedAt: now,
        });
      }

      if (toCreate.length > 0) {
        await putManyRecords('bills', toCreate);
        setBills((prev) => [...toCreate, ...prev]);
        showToast(`${toCreate.length} gastos fijos recurrentes creados`, 'success');
      } else {
        showToast('No hay gastos fijos recurrentes nuevos para generar');
      }
      return toCreate.length;
    },
    [activeProfile, bills, showToast]
  );

  const getReceiptBlobUrl = useCallback(
    async (receiptId: string): Promise<{ url: string; meta: ReceiptMetadata } | null> => {
      const rec = await getReceiptRecord(receiptId);
      if (!rec) return null;
      const { blob, ...meta } = rec;
      const url = URL.createObjectURL(blob);
      return { url, meta };
    },
    []
  );

  const deleteReceiptFromVault = useCallback(
    async (receiptId: string) => {
      await deleteRecord('receipts', receiptId);
      setReceiptsMeta((prev) => prev.filter((r) => r.id !== receiptId));
      const linkedBills = bills.filter((b) => b.receiptId === receiptId);
      for (const b of linkedBills) {
        const updated = { ...b, receiptId: undefined, updatedAt: new Date().toISOString() };
        await putRecord('bills', updated);
      }
      setBills((prev) =>
        prev.map((b) => (b.receiptId === receiptId ? { ...b, receiptId: undefined } : b))
      );
      showToast('Comprobante eliminado');
    },
    [bills, showToast]
  );

  // Wishlist CRUD
  const addWishlistItem = useCallback(
    async (data: {
      title: string;
      estimatedPrice: number;
      priority: PriorityLevel;
      categoryId: string;
      notes?: string;
    }) => {
      if (!activeProfile) return;
      const item: WishlistItem = {
        id: makeId('wish'),
        profileId: activeProfile.id,
        title: data.title.trim(),
        estimatedPrice: data.estimatedPrice,
        priority: data.priority,
        categoryId: data.categoryId,
        status: 'wanted',
        notes: data.notes?.trim() || undefined,
        needsConfirmation: false,
        createdAt: new Date().toISOString(),
      };
      await putRecord('wishlist', item);
      setWishlist((prev) => [item, ...prev]);
      showToast('Agregado a tu lista de deseos', 'success');
    },
    [activeProfile, showToast]
  );

  const markWishlistPurchased = useCallback(
    async (
      id: string,
      finalPrice: number,
      date?: string,
      registerAsExpense: boolean = true
    ) => {
      if (!activeProfile) return;
      const item = wishlist.find((w) => w.id === id);
      if (!item) return;

      const buyDate = date ?? todayISO();
      const txId = registerAsExpense ? makeId('tx') : undefined;
      const tx: FinanceTransaction | undefined = registerAsExpense && txId
        ? {
            id: txId,
            profileId: activeProfile.id,
            type: 'expense',
            expenseKind: 'variable',
            title: `Compra: ${item.title}`,
            amount: finalPrice,
            date: buyDate,
            monthKey: monthKeyFromISO(buyDate),
            categoryId: item.categoryId,
            linkedWishlistId: item.id,
            needsConfirmation: false,
            createdAt: new Date().toISOString(),
          }
        : undefined;

      const updated: WishlistItem = {
        ...item,
        status: 'purchased',
        purchasedDate: buyDate,
        finalPrice,
        linkedTransactionId: txId,
        needsConfirmation: false,
      };

      const writes: Promise<unknown>[] = [putRecord('wishlist', updated)];
      if (tx) writes.push(putRecord('transactions', tx));
      await Promise.all(writes);
      if (tx) setTransactions((prev) => [tx, ...prev]);
      setWishlist((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      showToast(
        registerAsExpense
          ? 'Compra registrada como gasto variable'
          : 'Deseo marcado como comprado',
        'success'
      );
    },
    [activeProfile, showToast, wishlist]
  );

  const deleteWishlistItem = useCallback(async (id: string) => {
    await deleteRecord('wishlist', id);
    setWishlist((prev) => prev.filter((w) => w.id !== id));
  }, []);

  // Goals CRUD
  const addGoal = useCallback(
    async (data: {
      title: string;
      emoji: string;
      targetAmount: number;
      savedAmount?: number;
      targetDate?: string;
      color: string;
    }) => {
      if (!activeProfile) return;
      const now = new Date().toISOString();
      const goal: SavingsGoal = {
        id: makeId('goal'),
        profileId: activeProfile.id,
        title: data.title.trim(),
        emoji: data.emoji || '🎯',
        targetAmount: data.targetAmount,
        savedAmount: data.savedAmount ?? 0,
        targetDate: data.targetDate || undefined,
        color: data.color,
        createdAt: now,
        updatedAt: now,
      };
      await putRecord('goals', goal);
      setGoals((prev) => [...prev, goal]);
      showToast('Meta financiera creada', 'success');
    },
    [activeProfile, showToast]
  );

  const contributeToGoal = useCallback(
    async (goalId: string, amount: number, date?: string) => {
      if (!activeProfile || amount <= 0) return;
      const goal = goals.find((g) => g.id === goalId);
      if (!goal) return;
      const payDate = date ?? todayISO();
      const now = new Date().toISOString();

      const tx: FinanceTransaction = {
        id: makeId('tx'),
        profileId: activeProfile.id,
        type: 'goal_contribution',
        title: `Abono a meta: ${goal.title}`,
        amount,
        date: payDate,
        monthKey: monthKeyFromISO(payDate),
        categoryId: 'otros_fin',
        linkedGoalId: goal.id,
        needsConfirmation: false,
        createdAt: now,
      };

      const updated: SavingsGoal = {
        ...goal,
        savedAmount: goal.savedAmount + amount,
        updatedAt: now,
      };

      await Promise.all([putRecord('transactions', tx), putRecord('goals', updated)]);
      setTransactions((prev) => [tx, ...prev]);
      setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      showToast(`Abono agregado a ${goal.title}`, 'success');
    },
    [activeProfile, goals, showToast]
  );

  const deleteGoal = useCallback(async (goalId: string) => {
    await deleteRecord('goals', goalId);
    setGoals((prev) => prev.filter((g) => g.id !== goalId));
  }, []);

  // Debts CRUD (Me deben / Yo debo)
  const addDebt = useCallback(
    async (data: {
      direction: DebtDirection;
      personName: string;
      whatsappPhone?: string;
      initialAmount: number;
      sinceDate: string;
      dueDate?: string;
      cutoffDay?: number;
      reason?: string;
      priority?: PriorityLevel;
      totalInstallments?: number;
      affectBalanceOnCreate: boolean;
    }) => {
      if (!activeProfile) return;
      const now = new Date().toISOString();
      const debtId = makeId('debt');
      const cleanName = data.personName.trim();
      let initialTx: FinanceTransaction | undefined;

      if (data.affectBalanceOnCreate && data.initialAmount > 0) {
        const isOwedToMe = data.direction === 'owed_to_me';
        initialTx = {
          id: makeId('tx'),
          profileId: activeProfile.id,
          type: isOwedToMe ? 'expense' : 'income',
          title: isOwedToMe
            ? `Préstamo a ${cleanName}`
            : `Préstamo recibido: ${cleanName}`,
          amount: data.initialAmount,
          date: data.sinceDate,
          monthKey: monthKeyFromISO(data.sinceDate),
          categoryId: isOwedToMe ? 'deudas' : 'ingresos',
          linkedDebtId: debtId,
          needsConfirmation: false,
          createdAt: now,
        };
      }

      const debt: DebtRecord = {
        id: debtId,
        profileId: activeProfile.id,
        direction: data.direction,
        personName: cleanName,
        whatsappPhone: data.whatsappPhone?.trim() || undefined,
        initialAmount: data.initialAmount,
        sinceDate: data.sinceDate,
        dueDate: data.dueDate || undefined,
        cutoffDay: data.cutoffDay && data.cutoffDay >= 1 && data.cutoffDay <= 31 ? Math.floor(data.cutoffDay) : undefined,
        reason: data.reason?.trim() || undefined,
        priority: data.direction === 'i_owe' ? (data.priority ?? 'medium') : undefined,
        totalInstallments:
          data.direction === 'i_owe' && data.totalInstallments && data.totalInstallments >= 1
            ? Math.floor(data.totalInstallments)
            : undefined,
        payments: [],
        affectBalanceOnCreate: Boolean(data.affectBalanceOnCreate),
        initialTransactionId: initialTx?.id,
        needsConfirmation: false,
        createdAt: now,
        updatedAt: now,
      };

      const writes: Promise<unknown>[] = [putRecord('debts', debt)];
      if (initialTx) writes.push(putRecord('transactions', initialTx));
      await Promise.all(writes);

      setDebts((prev) => [debt, ...prev]);
      if (initialTx) setTransactions((prev) => [initialTx!, ...prev]);

      showToast(
        data.direction === 'owed_to_me'
          ? 'Préstamo registrado en Me deben'
          : 'Deuda registrada en Yo debo',
        'success'
      );

      const prefs = getEffectiveNotificationPrefs(activeProfile);
      if (prefs.ntfyTopic && (debt.dueDate || debt.cutoffDay)) {
        const debtAlerts = buildUpcomingScheduledAlerts(
          { ...prefs, enabled: true, notifyDebtsDue: true },
          [],
          [],
          [],
          new Date(),
          activeProfile.currency,
          [debt]
        );
        for (const alert of debtAlerts.slice(0, 3)) {
          void sendNtfyPush(prefs.ntfyTopic, {
            title: alert.title,
            body: alert.body,
            atUnixSeconds: Math.floor(alert.triggerAt / 1000),
            clickUrl: window.location.href,
          });
        }
      }
    },
    [activeProfile, showToast]
  );

  const updateDebt = useCallback(
    async (
      debtId: string,
      patch: Partial<
        Pick<
          DebtRecord,
          | 'personName'
          | 'whatsappPhone'
          | 'initialAmount'
          | 'sinceDate'
          | 'dueDate'
          | 'cutoffDay'
          | 'reason'
          | 'priority'
          | 'totalInstallments'
          | 'needsConfirmation'
        >
      >
    ) => {
      const target = debts.find((d) => d.id === debtId);
      if (!target) return;
      const updated: DebtRecord = {
        ...target,
        ...patch,
        personName:
          patch.personName !== undefined ? patch.personName.trim() || target.personName : target.personName,
        whatsappPhone:
          patch.whatsappPhone !== undefined ? patch.whatsappPhone.trim() || undefined : target.whatsappPhone,
        reason: patch.reason !== undefined ? patch.reason.trim() || undefined : target.reason,
        dueDate: patch.dueDate !== undefined ? patch.dueDate || undefined : target.dueDate,
        cutoffDay:
          patch.cutoffDay !== undefined
            ? patch.cutoffDay && patch.cutoffDay >= 1 && patch.cutoffDay <= 31
              ? Math.floor(patch.cutoffDay)
              : undefined
            : target.cutoffDay,
        totalInstallments:
          patch.totalInstallments !== undefined
            ? patch.totalInstallments && patch.totalInstallments >= 1
              ? Math.floor(patch.totalInstallments)
              : undefined
            : target.totalInstallments,
        updatedAt: new Date().toISOString(),
      };
      await putRecord('debts', updated);
      setDebts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      showToast('Registro actualizado', 'success');
    },
    [debts, showToast]
  );

  const addDebtPayment = useCallback(
    async (
      debtId: string,
      opts: {
        amount: number;
        date: string;
        note?: string;
        registerInFinance: boolean;
        installmentsCount?: number;
      }
    ): Promise<DebtRecord | null> => {
      if (!activeProfile || opts.amount <= 0) return null;
      const target = debts.find((d) => d.id === debtId);
      if (!target) return null;

      const now = new Date().toISOString();
      const paymentId = makeId('dpay');
      let linkedTx: FinanceTransaction | undefined;

      if (opts.registerInFinance) {
        const isOwedToMe = target.direction === 'owed_to_me';
        linkedTx = {
          id: makeId('tx'),
          profileId: activeProfile.id,
          type: isOwedToMe ? 'income' : 'expense',
          title: isOwedToMe
            ? `Abono de ${target.personName}`
            : `Abono a ${target.personName}`,
          amount: opts.amount,
          date: opts.date,
          monthKey: monthKeyFromISO(opts.date),
          categoryId: isOwedToMe ? 'ingresos' : 'deudas',
          linkedDebtId: target.id,
          linkedDebtPaymentId: paymentId,
          needsConfirmation: false,
          createdAt: now,
        };
      }

      const payment: DebtPayment = {
        id: paymentId,
        amount: opts.amount,
        date: opts.date,
        note: opts.note?.trim() || undefined,
        linkedTransactionId: linkedTx?.id,
        installmentsCount:
          target.totalInstallments && opts.installmentsCount && opts.installmentsCount >= 1
            ? Math.floor(opts.installmentsCount)
            : target.totalInstallments
              ? 1
              : undefined,
        createdAt: now,
      };

      const updated: DebtRecord = {
        ...target,
        payments: [...target.payments, payment],
        needsConfirmation: false,
        updatedAt: now,
      };

      const writes: Promise<unknown>[] = [putRecord('debts', updated)];
      if (linkedTx) writes.push(putRecord('transactions', linkedTx));
      await Promise.all(writes);

      setDebts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      if (linkedTx) setTransactions((prev) => [linkedTx!, ...prev]);

      const metrics = computeDebtMetrics(updated, todayISO());
      showToast(
        metrics.status === 'paid'
          ? `¡Deuda con ${target.personName} saldada!`
          : opts.registerInFinance
            ? 'Abono registrado y reflejado en Finanzas'
            : 'Abono registrado',
        'success'
      );
      return updated;
    },
    [activeProfile, debts, showToast]
  );

  const markDebtPaid = useCallback(
    async (
      debtId: string,
      opts: { date: string; note?: string; registerInFinance: boolean }
    ): Promise<DebtRecord | null> => {
      const target = debts.find((d) => d.id === debtId);
      if (!target) return null;
      const metrics = computeDebtMetrics(target, todayISO());
      if (metrics.remainingAmount <= 0) return target;
      return addDebtPayment(debtId, {
        amount: metrics.remainingAmount,
        date: opts.date,
        note: opts.note?.trim() || 'Pago total / Saldo saldado',
        registerInFinance: opts.registerInFinance,
        installmentsCount: metrics.installmentsRemaining || undefined,
      });
    },
    [addDebtPayment, debts]
  );

  const deleteDebtPayment = useCallback(
    async (debtId: string, paymentId: string) => {
      const target = debts.find((d) => d.id === debtId);
      if (!target) return;
      const payment = target.payments.find((p) => p.id === paymentId);
      if (!payment) return;

      const updated: DebtRecord = {
        ...target,
        payments: target.payments.filter((p) => p.id !== paymentId),
        updatedAt: new Date().toISOString(),
      };

      const writes: Promise<unknown>[] = [putRecord('debts', updated)];
      if (payment.linkedTransactionId) {
        writes.push(deleteRecord('transactions', payment.linkedTransactionId));
      }
      await Promise.all(writes);

      setDebts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      if (payment.linkedTransactionId) {
        setTransactions((prev) => prev.filter((t) => t.id !== payment.linkedTransactionId));
      }
      showToast('Abono eliminado');
    },
    [debts, showToast]
  );

  const deleteDebt = useCallback(
    async (debtId: string) => {
      const linkedTxIds = transactions
        .filter((t) => t.linkedDebtId === debtId)
        .map((t) => t.id);

      await Promise.all([
        deleteRecord('debts', debtId),
        ...linkedTxIds.map((id) => deleteRecord('transactions', id)),
      ]);

      setDebts((prev) => prev.filter((d) => d.id !== debtId));
      if (linkedTxIds.length > 0) {
        const idSet = new Set(linkedTxIds);
        setTransactions((prev) => prev.filter((t) => !idSet.has(t.id)));
      }
      showToast('Registro eliminado');
    },
    [showToast, transactions]
  );

  // Calendar CRUD
  const addEvent = useCallback(
    async (data: {
      title: string;
      date: string;
      time?: string;
      location?: string;
      notes?: string;
      color: string;
    }) => {
      if (!activeProfile) return;
      const now = new Date().toISOString();
      const evt: CalendarEvent = {
        id: makeId('evt'),
        profileId: activeProfile.id,
        title: data.title.trim(),
        date: data.date,
        time: data.time || undefined,
        location: data.location?.trim() || undefined,
        notes: data.notes?.trim() || undefined,
        color: data.color,
        needsConfirmation: false,
        createdAt: now,
        updatedAt: now,
      };
      await putRecord('events', evt);
      setEvents((prev) => [...prev, evt]);
      showToast('Evento guardado en agenda', 'success');

      // Non-blocking ntfy closed-app scheduling when user configured a private topic
      const prefs = getEffectiveNotificationPrefs(activeProfile);
      if (prefs.ntfyTopic) {
        const [evAlert] = buildUpcomingScheduledAlerts(
          { ...prefs, enabled: true },
          [evt],
          [],
          [],
          new Date(),
          activeProfile.currency
        );
        if (evAlert) {
          void sendNtfyPush(prefs.ntfyTopic, {
            title: evAlert.title,
            body: evAlert.body,
            atUnixSeconds: Math.floor(evAlert.triggerAt / 1000),
            clickUrl: window.location.href,
          });
        }
      }
    },
    [activeProfile, showToast]
  );

  const updateEvent = useCallback(async (event: CalendarEvent) => {
    const updated = { ...event, updatedAt: new Date().toISOString() };
    await putRecord('events', updated);
    setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  }, []);

  const deleteEvent = useCallback(async (eventId: string) => {
    await deleteRecord('events', eventId);
    setEvents((prev) => prev.filter((e) => e.id !== eventId));
  }, []);

  const toggleCalendarLayer = useCallback(
    async (layer: 'showBills' | 'showTasks' | 'showDebts') => {
      if (!activeProfile) return;
      const currentValue =
        layer === 'showDebts'
          ? activeProfile.calendarLayers.showDebts ?? true
          : activeProfile.calendarLayers[layer];
      const updatedLayers = {
        ...activeProfile.calendarLayers,
        [layer]: !currentValue,
      };
      await updateProfile({ calendarLayers: updatedLayers });
    },
    [activeProfile, updateProfile]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      booting,
      profiles,
      activeProfile,
      lockedProfile,
      isLocked: lockedProfile !== null,
      isOnline,
      canInstallPwa: installPromptEvent !== null,
      installPwa,
      activeTab,
      setActiveTab,
      financeSubTab,
      setFinanceSubTab,
      gastosSubTab,
      setGastosSubTab,
      debtsSubTab,
      setDebtsSubTab,
      metasSubTab,
      setMetasSubTab,
      openFinanceSection,
      quickCaptureOpen,
      setQuickCaptureOpen,
      reviewOpen,
      setReviewOpen,
      settingsOpen,
      setSettingsOpen,
      settingsSection,
      setSettingsSection,
      openSettings,
      notificationPermission,
      enableNotifications,
      sendTestNotification,
      updateNotificationPrefs,
      sendTestNtfyPush,
      scheduleNtfyForUpcoming,
      tasks,
      transactions,
      bills,
      receiptsMeta,
      wishlist,
      goals,
      events,
      debts,
      unconfirmedItems,
      toasts,
      showToast,
      dismissToast,
      createProfile,
      requestSwitchProfile,
      unlockWithPin,
      cancelPinSwitch,
      lockCurrentProfile,
      updateProfile,
      setProfilePin,
      deleteProfile,
      refreshAfterImport,
      commitParsedCapture,
      confirmUnconfirmedItem,
      confirmAllUnconfirmed,
      deleteUnconfirmedItem,
      rerouteUnconfirmedItem,
      addTask,
      updateTask,
      toggleTaskComplete,
      triageTask,
      deleteTask,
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
      addDebt,
      updateDebt,
      addDebtPayment,
      markDebtPaid,
      deleteDebtPayment,
      deleteDebt,
      addEvent,
      updateEvent,
      deleteEvent,
      toggleCalendarLayer,
    }),
    [
      activeProfile,
      activeTab,
      addBill,
      addDebt,
      addDebtPayment,
      addEvent,
      addGoal,
      addTask,
      addTransaction,
      addWishlistItem,
      bills,
      booting,
      cancelPinSwitch,
      commitParsedCapture,
      confirmAllUnconfirmed,
      confirmUnconfirmedItem,
      contributeToGoal,
      createProfile,
      debts,
      deleteBill,
      deleteDebt,
      deleteDebtPayment,
      deleteEvent,
      deleteGoal,
      deleteProfile,
      deleteReceiptFromVault,
      deleteTask,
      deleteTransaction,
      deleteUnconfirmedItem,
      deleteWishlistItem,
      debtsSubTab,
      dismissToast,
      enableNotifications,
      events,
      financeSubTab,
      gastosSubTab,
      generateRecurringBillsForMonth,
      getReceiptBlobUrl,
      goals,
      installPwa,
      installPromptEvent,
      isOnline,
      loadIntoState,
      lockCurrentProfile,
      lockedProfile,
      markDebtPaid,
      markWishlistPurchased,
      metasSubTab,
      notificationPermission,
      openFinanceSection,
      openSettings,
      payBill,
      profiles,
      quickCaptureOpen,
      receiptsMeta,
      refreshAfterImport,
      requestSwitchProfile,
      rerouteUnconfirmedItem,
      reviewOpen,
      scheduleNtfyForUpcoming,
      sendTestNotification,
      sendTestNtfyPush,
      setProfilePin,
      settingsOpen,
      settingsSection,
      showToast,
      tasks,
      toasts,
      toggleCalendarLayer,
      toggleTaskComplete,
      transactions,
      triageTask,
      unconfirmedItems,
      unlockWithPin,
      unpayBill,
      updateDebt,
      updateEvent,
      updateNotificationPrefs,
      updateProfile,
      updateTask,
      updateTransaction,
      wishlist,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp debe usarse dentro de <AppProvider>');
  }
  return ctx;
}
