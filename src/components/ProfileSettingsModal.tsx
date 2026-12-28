import React, { useEffect, useState } from 'react';
import {
  Bell,
  Download,
  HardDrive,
  Lock,
  Monitor,
  Moon,
  Plus,
  Send,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { ACCENT_PALETTES, AVATAR_OPTIONS } from '../data/defaults';
import { CURRENCY_OPTIONS } from '../utils/currency';
import {
  exportProfileBackup,
  getStorageEstimate,
  importProfileBackup,
  isEncryptedBackupText,
} from '../db/indexedDb';
import { formatBytes } from '../utils/imageCompression';
import {
  getEffectiveNotificationPrefs,
  getNotificationCapabilities,
  sanitizeNtfyTopic,
} from '../utils/notifications';
import type { AccentPalette, CurrencyCode, StartScreen, ThemeMode } from '../types/models';
import { BottomSheet } from './BottomSheet';

export const ProfileSettingsModal: React.FC = () => {
  const {
    profiles,
    activeProfile,
    settingsOpen,
    setSettingsOpen,
    settingsSection,
    setSettingsSection,
    notificationPermission,
    enableNotifications,
    sendTestNotification,
    updateNotificationPrefs,
    sendTestNtfyPush,
    scheduleNtfyForUpcoming,
    createProfile,
    requestSwitchProfile,
    lockCurrentProfile,
    updateProfile,
    setProfilePin,
    deleteProfile,
    refreshAfterImport,
    canInstallPwa,
    installPwa,
    showToast,
  } = useApp();

  const section = settingsSection;
  const setSection = setSettingsSection;
  const [storageInfo, setStorageInfo] = useState<{ usage: number; quota: number } | null>(null);
  const [ntfyTopicDraft, setNtfyTopicDraft] = useState('');
  const [ntfyBusy, setNtfyBusy] = useState(false);

  // Create profile form
  const [showNewProfile, setShowNewProfile] = useState(false);
  const [npName, setNpName] = useState('');
  const [npEmoji, setNpEmoji] = useState('🌿');
  const [npAccent, setNpAccent] = useState<AccentPalette>('terracota');
  const [npTheme, setNpTheme] = useState<ThemeMode>('dark');
  const [npCurrency, setNpCurrency] = useState<CurrencyCode>('COP');
  const [npPin, setNpPin] = useState('');
  const [npSample, setNpSample] = useState(false);

  // PIN form
  const [pinInput, setPinInput] = useState('');

  // Custom category form
  const [newCatType, setNewCatType] = useState<'task' | 'expense'>('task');
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('🏷️');
  const [newCatKeywords, setNewCatKeywords] = useState('');
  const [showNtfyAdvanced, setShowNtfyAdvanced] = useState(
    Boolean(activeProfile?.notifications?.ntfyTopic)
  );

  // Backup password
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [importPassphrase, setImportPassphrase] = useState('');

  useEffect(() => {
    if (!settingsOpen) return;
    getStorageEstimate().then(setStorageInfo);
    if (activeProfile) {
      setNtfyTopicDraft(getEffectiveNotificationPrefs(activeProfile).ntfyTopic ?? '');
    }
  }, [activeProfile, settingsOpen]);

  if (!activeProfile) return null;
  const notifPrefs = getEffectiveNotificationPrefs(activeProfile);
  const caps = getNotificationCapabilities();

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!npName.trim()) return;
    if (npPin && !/^\d{4}$/.test(npPin)) {
      showToast('El PIN debe ser de 4 dígitos', 'warning');
      return;
    }
    await createProfile(
      {
        name: npName.trim(),
        avatarEmoji: npEmoji,
        accent: npAccent,
        themeMode: npTheme,
        startScreen: 'tasks',
        currency: npCurrency,
        pin: npPin || undefined,
      },
      npSample
    );
    setShowNewProfile(false);
    setNpName('');
    setNpPin('');
  };

  const handleSavePin = async () => {
    if (!/^\d{4}$/.test(pinInput)) {
      showToast('Ingresa 4 dígitos numéricos', 'warning');
      return;
    }
    await setProfilePin(pinInput);
    setPinInput('');
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const cat = {
      id: `cat-${Date.now()}`,
      name: newCatName.trim(),
      emoji: newCatEmoji || '🏷️',
      color: '#4F46E5',
      keywords: newCatKeywords
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    };
    if (newCatType === 'task') {
      await updateProfile({ taskCategories: [...activeProfile.taskCategories, cat] });
    } else {
      await updateProfile({ expenseCategories: [...activeProfile.expenseCategories, cat] });
    }
    setNewCatName('');
    setNewCatKeywords('');
    showToast('Categoría creada', 'success');
  };

  const handleExport = async () => {
    const result = await exportProfileBackup(activeProfile, backupPassphrase || undefined);
    const blob = new Blob([result.content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(
      result.encrypted ? 'Respaldo cifrado exportado' : 'Respaldo local exportado',
      'success'
    );
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      if (isEncryptedBackupText(text) && !importPassphrase.trim()) {
        showToast('Escribe la contraseña de descifrado arriba primero', 'warning');
        return;
      }
      const restored = await importProfileBackup(text, importPassphrase || undefined);
      setImportPassphrase('');
      await refreshAfterImport(restored.id);
      setSettingsOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error importando respaldo', 'warning');
    }
  };

  return (
    <BottomSheet
      open={settingsOpen}
      title="Perfiles y ajustes"
      onClose={() => setSettingsOpen(false)}
    >
      <div className="space-y-4">
        {/* Section Tabs */}
        <div className="grid grid-cols-5 gap-1 p-1 rounded-2xl bg-[var(--surface-elevated)] border border-app">
          {(
            [
              { id: 'perfiles', label: 'Perfiles' },
              { id: 'apariencia', label: 'Estilo' },
              { id: 'alertas', label: 'Alertas' },
              { id: 'categorias', label: 'Categ.' },
              { id: 'datos', label: 'Datos' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`min-h-[38px] px-1 rounded-xl text-[11px] font-semibold transition truncate ${
                section === t.id ? 'bg-[var(--card)] shadow-sm text-accent' : 'text-muted'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="space-y-4">
          {/* PERFILES */}
          {section === 'perfiles' && (
            <>
              <div className="space-y-2">
                {profiles.map((p) => {
                  const isCurrent = p.id === activeProfile.id;
                  return (
                    <div
                      key={p.id}
                      className={`app-card rounded-2xl p-3 flex items-center justify-between gap-2 ${
                        isCurrent ? 'border-[var(--accent)]' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void requestSwitchProfile(p.id)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        <span className="w-10 h-10 rounded-xl bg-accent-soft border flex items-center justify-center text-xl shrink-0">
                          {p.avatarEmoji}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate flex items-center gap-1.5">
                            {p.name}
                            {p.pinHash && <Lock className="w-3 h-3 text-subtle" />}
                          </p>
                          <p className="text-[11px] text-subtle">
                            {isCurrent ? 'Activo ahora' : 'Tocar para cambiar'} · {p.currency}
                          </p>
                        </div>
                      </button>

                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => void deleteProfile(p.id)}
                          aria-label={`Eliminar perfil ${p.name}`}
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-subtle hover:text-red-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {activeProfile.pinHash && (
                <button
                  type="button"
                  onClick={lockCurrentProfile}
                  className="w-full min-h-[42px] rounded-xl border border-app text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Lock className="w-4 h-4 text-accent" />
                  Bloquear mi perfil ahora
                </button>
              )}

              {!showNewProfile ? (
                <button
                  type="button"
                  onClick={() => setShowNewProfile(true)}
                  className="w-full min-h-[46px] rounded-2xl bg-accent text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <UserPlus className="w-4 h-4" />
                  Crear otro perfil aislado
                </button>
              ) : (
                <form onSubmit={handleCreateProfile} className="app-card rounded-2xl p-4 space-y-3">
                  <h3 className="text-xs font-bold">Nuevo perfil (espacio 100% separado)</h3>
                  <input
                    type="text"
                    required
                    value={npName}
                    onChange={(e) => setNpName(e.target.value)}
                    placeholder="Nombre del perfil"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-app bg-transparent text-sm"
                  />
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    {AVATAR_OPTIONS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setNpEmoji(em)}
                        className={`w-9 h-9 rounded-lg border shrink-0 ${
                          npEmoji === em ? 'bg-accent-soft border-[var(--accent)]' : 'border-app'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={npTheme}
                      onChange={(e) => setNpTheme(e.target.value as ThemeMode)}
                      className="min-h-[40px] px-2 rounded-xl border border-app bg-[var(--card)] text-xs"
                    >
                      <option value="light">Tema claro</option>
                      <option value="dark">Tema oscuro</option>
                      <option value="system">Sistema</option>
                    </select>
                    <select
                      value={npAccent}
                      onChange={(e) => setNpAccent(e.target.value as AccentPalette)}
                      className="min-h-[40px] px-2 rounded-xl border border-app bg-[var(--card)] text-xs"
                    >
                      {ACCENT_PALETTES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={npCurrency}
                      onChange={(e) => setNpCurrency(e.target.value as CurrencyCode)}
                      className="min-h-[40px] px-2 rounded-xl border border-app bg-[var(--card)] text-xs"
                    >
                      {CURRENCY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={npPin}
                      onChange={(e) => setNpPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="PIN 4 dígitos"
                      className="min-h-[40px] px-2.5 rounded-xl border border-app bg-transparent text-xs tracking-widest"
                    />
                  </div>
                  <label className="flex items-center justify-between text-xs">
                    <span>Cargar datos de ejemplo</span>
                    <input
                      type="checkbox"
                      checked={npSample}
                      onChange={(e) => setNpSample(e.target.checked)}
                      className="w-4 h-4 accent-[var(--accent)]"
                    />
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewProfile(false)}
                      className="flex-1 min-h-[40px] rounded-xl border border-app text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="flex-1 min-h-[40px] rounded-xl bg-accent text-xs font-semibold"
                    >
                      Crear perfil
                    </button>
                  </div>
                </form>
              )}

              {/* Security PIN for active profile */}
              <div className="app-card rounded-2xl p-4 space-y-2.5">
                <p className="text-xs font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-accent" />
                  PIN de {activeProfile.name}
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder={activeProfile.pinHash ? 'Nuevo PIN (4 dígitos)' : 'Definir PIN'}
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-app bg-transparent text-xs tracking-widest"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSavePin()}
                    className="min-h-[40px] px-3 rounded-xl bg-accent text-xs font-semibold"
                  >
                    Guardar
                  </button>
                </div>
                {activeProfile.pinHash && (
                  <button
                    type="button"
                    onClick={() => void setProfilePin(null)}
                    className="text-[11px] font-medium text-red-600 dark:text-red-400"
                  >
                    Quitar PIN de este perfil
                  </button>
                )}
              </div>
            </>
          )}

          {/* APARIENCIA */}
          {section === 'apariencia' && (
            <div className="space-y-4">
              <div className="app-card rounded-2xl p-4 space-y-3">
                <span className="block text-xs font-bold">Modo de color</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'light', label: 'Claro', icon: Sun },
                      { id: 'dark', label: 'Oscuro', icon: Moon },
                      { id: 'system', label: 'Sistema', icon: Monitor },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => void updateProfile({ themeMode: id })}
                      className={`min-h-[42px] rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                        activeProfile.themeMode === id
                          ? 'bg-accent-soft border-[var(--accent)]'
                          : 'border-app text-muted'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="app-card rounded-2xl p-4 space-y-3">
                <span className="block text-xs font-bold">Paleta de acento</span>
                <div className="grid grid-cols-4 gap-2">
                  {ACCENT_PALETTES.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => void updateProfile({ accent: p.id })}
                      aria-label={`Color ${p.label}`}
                      className={`min-h-[54px] rounded-xl border flex flex-col items-center justify-center gap-1.5 px-1 ${
                        activeProfile.accent === p.id
                          ? 'bg-accent-soft border-[var(--accent)]'
                          : 'border-app'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-full border border-black/15 dark:border-white/20"
                        style={
                          p.dualSwatch
                            ? { background: p.dualSwatch }
                            : { backgroundColor: p.swatch }
                        }
                      />
                      <span className="text-[10px] font-medium leading-none text-center">
                        {p.shortLabel ?? p.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="app-card rounded-2xl p-4 space-y-3">
                <div>
                  <label className="block text-xs font-bold mb-1.5">Pantalla de inicio</label>
                  <select
                    value={activeProfile.startScreen}
                    onChange={(e) =>
                      void updateProfile({ startScreen: e.target.value as StartScreen })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-app bg-[var(--card)] text-xs font-medium"
                  >
                    <option value="tasks">Tareas de Hoy</option>
                    <option value="inbox">Bandeja Rápida</option>
                    <option value="finance">Resumen Financiero</option>
                    <option value="calendar">Calendario</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5">Moneda</label>
                  <select
                    value={activeProfile.currency}
                    onChange={(e) =>
                      void updateProfile({ currency: e.target.value as CurrencyCode })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-app bg-[var(--card)] text-xs font-medium"
                  >
                    {CURRENCY_OPTIONS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* ALERTAS Y NOTIFICACIONES */}
          {section === 'alertas' && (
            <div className="space-y-4">
              <div className="app-card rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold flex items-center gap-1.5">
                      <Bell className="w-4 h-4 text-accent" />
                      Notificaciones en este celular
                    </p>
                    <p className="text-[11px] text-subtle mt-0.5 leading-snug">
                      Estado:{' '}
                      <strong className="font-semibold text-[var(--text)]">
                        {notificationPermission === 'granted'
                          ? 'Permitidas'
                          : notificationPermission === 'denied'
                            ? 'Bloqueadas en el navegador'
                            : notificationPermission === 'unsupported'
                              ? 'Requiere app instalada / ntfy'
                              : 'Sin activar'}
                      </strong>
                    </p>
                  </div>
                </div>

                {caps.isIos && !caps.isStandalone && (
                  <p className="text-[11px] px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 dark:bg-amber-500/15 dark:border-amber-400/30 dark:text-amber-200 leading-snug">
                    En <strong>iPhone</strong>, primero agrega Flujo a la pantalla de inicio
                    (Compartir → “Agregar a pantalla de inicio”) para habilitar alertas.
                  </p>
                )}

                <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <span className="text-xs font-semibold">Activar recordatorios automáticos</span>
                  <input
                    type="checkbox"
                    checked={notifPrefs.enabled && notificationPermission === 'granted'}
                    onChange={(e) => {
                      if (e.target.checked) {
                        void enableNotifications();
                      } else {
                        void updateNotificationPrefs({ enabled: false });
                      }
                    }}
                    className="w-5 h-5 accent-[var(--accent)] shrink-0"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => void sendTestNotification()}
                  className="w-full min-h-[44px] rounded-xl bg-accent-soft border text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Bell className="w-4 h-4 text-accent" />
                  Probar notificación ahora
                </button>
              </div>

              <div className="app-card rounded-2xl p-4 space-y-3">
                <p className="text-xs font-bold">Qué quieres recordar</p>
                <div>
                  <label className="block text-xs text-muted mb-1">
                    Avisar antes de cada evento o cita
                  </label>
                  <select
                    value={notifPrefs.eventMinutesBefore}
                    onChange={(e) =>
                      void updateNotificationPrefs({
                        eventMinutesBefore: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app bg-[var(--card)] text-sm font-medium"
                  >
                    <option value={15}>15 minutos antes</option>
                    <option value={30}>30 minutos antes</option>
                    <option value={60}>1 hora antes</option>
                  </select>
                </div>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-medium">Gastos fijos que vencen hoy o mañana</span>
                  <input
                    type="checkbox"
                    checked={notifPrefs.notifyBillsDue}
                    onChange={(e) =>
                      void updateNotificationPrefs({ notifyBillsDue: e.target.checked })
                    }
                    className="w-5 h-5 accent-[var(--accent)] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-medium">Tareas urgentes del día (Hoy sí o sí)</span>
                  <input
                    type="checkbox"
                    checked={notifPrefs.notifyUrgentTasks}
                    onChange={(e) =>
                      void updateNotificationPrefs({ notifyUrgentTasks: e.target.checked })
                    }
                    className="w-5 h-5 accent-[var(--accent)] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-medium">
                    Vencimientos de deudas (Me deben y Yo debo)
                  </span>
                  <input
                    type="checkbox"
                    checked={notifPrefs.notifyDebtsDue ?? true}
                    onChange={(e) =>
                      void updateNotificationPrefs({ notifyDebtsDue: e.target.checked })
                    }
                    className="w-5 h-5 accent-[var(--accent)] shrink-0"
                  />
                </label>
              </div>

              {/* Opt-in collapsible closed-app alerts (ntfy) in plain language */}
              <div className="app-card rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowNtfyAdvanced((prev) => !prev)}
                  className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left"
                >
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <Send className="w-4 h-4 text-accent shrink-0" />
                    Opcional: alertas con la app cerrada
                  </span>
                  <span className="text-[11px] font-semibold text-accent shrink-0">
                    {showNtfyAdvanced ? 'Ocultar' : 'Configurar'}
                  </span>
                </button>

                {showNtfyAdvanced && (
                  <div className="px-4 pb-4 pt-1 border-t border-app space-y-3">
                    <p className="text-[11px] text-subtle leading-relaxed">
                      Si quieres que tu celular vibre incluso con Flujo cerrada, instala la app
                      gratuita <strong>ntfy</strong> en tu teléfono, crea un canal con un nombre
                      secreto y pégalo aquí.
                    </p>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={ntfyTopicDraft}
                        onChange={(e) => setNtfyTopicDraft(e.target.value)}
                        placeholder="Ej. flujo-ana-9482k"
                        aria-label="Canal privado ntfy"
                        className="flex-1 min-h-[44px] px-3 rounded-xl border border-app bg-transparent text-base"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const clean = sanitizeNtfyTopic(ntfyTopicDraft);
                          setNtfyTopicDraft(clean);
                          void updateNotificationPrefs({ ntfyTopic: clean });
                          showToast(clean ? 'Canal guardado' : 'Canal quitado', 'success');
                        }}
                        className="min-h-[44px] px-3.5 rounded-xl bg-accent text-xs font-semibold shrink-0"
                      >
                        Guardar
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={ntfyBusy}
                        onClick={async () => {
                          setNtfyBusy(true);
                          try {
                            await sendTestNtfyPush(ntfyTopicDraft);
                          } finally {
                            setNtfyBusy(false);
                          }
                        }}
                        className="min-h-[42px] rounded-xl border border-app text-xs font-semibold disabled:opacity-50"
                      >
                        Enviar prueba
                      </button>
                      <button
                        type="button"
                        disabled={ntfyBusy}
                        onClick={async () => {
                          setNtfyBusy(true);
                          try {
                            await scheduleNtfyForUpcoming(ntfyTopicDraft);
                          } finally {
                            setNtfyBusy(false);
                          }
                        }}
                        className="min-h-[42px] rounded-xl bg-accent-soft border text-xs font-semibold disabled:opacity-50"
                      >
                        Programar 72 h
                      </button>
                    </div>

                    <p className="text-[10px] text-subtle leading-snug">
                      Elige un nombre largo que solo tú conozcas. Solo enviamos el título del
                      recordatorio cuando usas esta opción.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CATEGORÍAS */}
          {section === 'categorias' && (
            <div className="space-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setNewCatType('task')}
                  className={`flex-1 min-h-[38px] rounded-xl border text-xs font-semibold ${
                    newCatType === 'task' ? 'bg-accent-soft border-[var(--accent)]' : 'border-app text-muted'
                  }`}
                >
                  Tareas ({activeProfile.taskCategories.length})
                </button>
                <button
                  type="button"
                  onClick={() => setNewCatType('expense')}
                  className={`flex-1 min-h-[38px] rounded-xl border text-xs font-semibold ${
                    newCatType === 'expense' ? 'bg-accent-soft border-[var(--accent)]' : 'border-app text-muted'
                  }`}
                >
                  Finanzas ({activeProfile.expenseCategories.length})
                </button>
              </div>

              <div className="space-y-1.5">
                {(newCatType === 'task'
                  ? activeProfile.taskCategories
                  : activeProfile.expenseCategories
                ).map((cat) => (
                  <div
                    key={cat.id}
                    className="app-card rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">
                        {cat.emoji} {cat.name}
                      </p>
                      <p className="text-[10px] text-subtle truncate">
                        Claves: {cat.keywords.join(', ') || 'ninguna'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddCategory} className="app-card rounded-2xl p-3.5 space-y-2.5">
                <p className="text-xs font-bold flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5 text-accent" />
                  Agregar categoría personalizada
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newCatEmoji}
                    onChange={(e) => setNewCatEmoji(e.target.value)}
                    maxLength={4}
                    aria-label="Emoji"
                    className="w-12 min-h-[40px] text-center rounded-xl border border-app bg-transparent text-base"
                  />
                  <input
                    type="text"
                    required
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Nombre (ej. Gimnasio)"
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-app bg-transparent text-xs"
                  />
                </div>
                <input
                  type="text"
                  value={newCatKeywords}
                  onChange={(e) => setNewCatKeywords(e.target.value)}
                  placeholder="Palabras clave separadas por coma (ej. gym, pesas)"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-app bg-transparent text-xs"
                />
                <button type="submit" className="w-full min-h-[40px] rounded-xl bg-accent text-xs font-semibold">
                  Añadir categoría
                </button>
              </form>
            </div>
          )}

          {/* DATOS & RESPALDO */}
          {section === 'datos' && (
            <div className="space-y-4">
              {/* Storage meter */}
              <div className="app-card rounded-2xl p-4 space-y-2">
                <p className="text-xs font-bold flex items-center gap-1.5">
                  <HardDrive className="w-4 h-4 text-accent" />
                  Memoria local del navegador
                </p>
                {storageInfo ? (
                  <p className="text-xs text-muted tabular-nums">
                    <strong>{formatBytes(storageInfo.usage)}</strong> usados en este dispositivo
                  </p>
                ) : (
                  <p className="text-[11px] text-subtle">Estimación no disponible en este navegador.</p>
                )}
              </div>

              {/* Export */}
              <div className="app-card rounded-2xl p-4 space-y-2.5">
                <p className="text-xs font-bold">Exportar respaldo de {activeProfile.name}</p>
                <p className="text-[11px] text-subtle">
                  Incluye tareas, finanzas, eventos y todos tus comprobantes comprimidos.
                </p>
                <input
                  type="password"
                  value={backupPassphrase}
                  onChange={(e) => setBackupPassphrase(e.target.value)}
                  placeholder="Contraseña opcional (cifra con AES-256)"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-app bg-transparent text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleExport()}
                  className="w-full min-h-[42px] rounded-xl bg-accent text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  Descargar respaldo (.flujo.json)
                </button>
              </div>

              {/* Import */}
              <div className="app-card rounded-2xl p-4 space-y-2.5">
                <p className="text-xs font-bold">Restaurar desde respaldo</p>
                <input
                  type="password"
                  value={importPassphrase}
                  onChange={(e) => setImportPassphrase(e.target.value)}
                  placeholder="Contraseña (solo si el archivo está cifrado)"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-app bg-transparent text-xs"
                />
                <label className="w-full min-h-[42px] rounded-xl border border-app text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer hover:border-[var(--accent)]">
                  <Upload className="w-4 h-4 text-accent" />
                  Seleccionar archivo .flujo.json
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => void handleImportFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
              </div>

              {/* Install PWA helper */}
              <div className="app-card rounded-2xl p-4 space-y-2">
                <p className="text-xs font-bold flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-accent" />
                  Instalar en tu celular
                </p>
                {canInstallPwa ? (
                  <button
                    type="button"
                    onClick={() => void installPwa()}
                    className="w-full min-h-[42px] rounded-xl bg-accent-soft border text-xs font-semibold"
                  >
                    Instalar Flujo ahora
                  </button>
                ) : (
                  <p className="text-[11px] text-subtle leading-relaxed">
                    <strong>iPhone (Safari):</strong> toca Compartir → “Agregar a pantalla de inicio”.{' '}
                    <strong>Android (Chrome):</strong> menú ⋮ → “Instalar app”.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </BottomSheet>
  );
};
