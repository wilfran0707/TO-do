import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, Sparkles, Moon, Sun, Monitor } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { ACCENT_PALETTES, AVATAR_OPTIONS } from '../data/defaults';
import { CURRENCY_OPTIONS } from '../utils/currency';
import type { AccentPalette, CurrencyCode, StartScreen, ThemeMode } from '../types/models';

export const OnboardingView: React.FC = () => {
  const { createProfile } = useApp();

  const [name, setName] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('🙂');
  const [accent, setAccent] = useState<AccentPalette>('indigo');
  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  const [currency, setCurrency] = useState<CurrencyCode>('COP');
  const [startScreen, setStartScreen] = useState<StartScreen>('tasks');
  const [pin, setPin] = useState('');
  const [withSampleData, setWithSampleData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Live preview of accent/theme during onboarding
  const previewAccent = (value: AccentPalette) => {
    setAccent(value);
    document.documentElement.setAttribute('data-accent', value);
  };

  const previewTheme = (mode: ThemeMode) => {
    setThemeMode(mode);
    const prefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.classList.toggle(
      'dark',
      mode === 'dark' || (mode === 'system' && prefersDark)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Escribe tu nombre o apodo para comenzar.');
      return;
    }
    if (pin && !/^\d{4}$/.test(pin)) {
      setError('El PIN opcional debe tener exactamente 4 dígitos.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await createProfile(
        {
          name: name.trim(),
          avatarEmoji,
          accent,
          themeMode,
          currency,
          startScreen,
          pin: pin || undefined,
        },
        withSampleData
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex justify-center">
      <div className="app-surface w-full max-w-[480px] min-h-[100dvh] flex flex-col safe-top safe-bottom px-5 py-6">
        {/* Hero */}
        <div className="flex items-center gap-3 mb-5">
          <div className="w-12 h-12 rounded-2xl bg-accent flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight leading-tight">Flujo</h1>
            <p className="text-xs text-muted">Captura en segundos, orden automático</p>
          </div>
        </div>

        <p className="text-sm text-muted mb-5 leading-relaxed">
          Tus tareas, finanzas, comprobantes y agenda viven{' '}
          <strong className="font-semibold text-[var(--text)]">100% en este dispositivo</strong>.
          Sin servidores, sin cuentas externas y listo para funcionar sin internet.
        </p>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col gap-5">
          {/* Name & Avatar */}
          <div className="app-card rounded-2xl p-4 space-y-4">
            <div>
              <label htmlFor="onb-name" className="block text-xs font-semibold text-muted mb-1.5">
                Tu nombre
              </label>
              <input
                id="onb-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Ana, Carlos, Mi espacio"
                autoComplete="given-name"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-app bg-transparent text-sm focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-muted mb-1.5">Avatar</span>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {AVATAR_OPTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setAvatarEmoji(emoji)}
                    aria-label={`Elegir avatar ${emoji}`}
                    className={`w-11 h-11 rounded-xl text-xl flex items-center justify-center shrink-0 border transition ${
                      avatarEmoji === emoji
                        ? 'bg-accent-soft border-[var(--accent)]'
                        : 'border-app hover:opacity-80'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Appearance */}
          <div className="app-card rounded-2xl p-4 space-y-4">
            <div>
              <span className="block text-xs font-semibold text-muted mb-2">Apariencia</span>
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
                    onClick={() => previewTheme(id)}
                    className={`min-h-[44px] rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                      themeMode === id ? 'bg-accent-soft border-[var(--accent)]' : 'border-app text-muted'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-muted mb-2">Color de acento</span>
              <div className="grid grid-cols-4 gap-2">
                {ACCENT_PALETTES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => previewAccent(p.id)}
                    aria-label={`Color ${p.label}`}
                    className={`min-h-[54px] rounded-xl border flex flex-col items-center justify-center gap-1.5 px-1 transition ${
                      accent === p.id ? 'border-[var(--accent)] bg-accent-soft' : 'border-app'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-full border border-black/15 dark:border-white/20"
                      style={
                        p.dualSwatch
                          ? { background: p.dualSwatch }
                          : { backgroundColor: themeMode === 'dark' ? p.darkSwatch : p.swatch }
                      }
                    />
                    <span className="text-[10px] font-medium leading-none text-center">
                      {p.shortLabel ?? p.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Currency, Start Screen, PIN */}
          <div className="app-card rounded-2xl p-4 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="onb-currency" className="block text-xs font-semibold text-muted mb-1.5">
                  Moneda
                </label>
                <select
                  id="onb-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs font-medium focus:outline-none focus:border-[var(--accent)]"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="onb-start" className="block text-xs font-semibold text-muted mb-1.5">
                  Abrir en
                </label>
                <select
                  id="onb-start"
                  value={startScreen}
                  onChange={(e) => setStartScreen(e.target.value as StartScreen)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs font-medium focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="tasks">Tareas de Hoy</option>
                  <option value="inbox">Bandeja Rápida</option>
                  <option value="finance">Resumen Financiero</option>
                  <option value="calendar">Calendario</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="onb-pin" className="flex items-center gap-1.5 text-xs font-semibold text-muted mb-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-accent" />
                PIN de 4 dígitos (opcional)
              </label>
              <input
                id="onb-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Opcional · Ej. 1234"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-app bg-transparent text-sm tracking-widest tabular-nums focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
              <div>
                <span className="text-xs font-semibold block">Cargar datos de ejemplo</span>
                <span className="text-[11px] text-subtle">
                  Incluye tareas arrastradas, recibos y un comprobante demo
                </span>
              </div>
              <input
                type="checkbox"
                checked={withSampleData}
                onChange={(e) => setWithSampleData(e.target.checked)}
                className="w-5 h-5 accent-[var(--accent)] shrink-0"
              />
            </label>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400 px-1">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-auto w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition disabled:opacity-60"
          >
            {submitting ? 'Preparando tu espacio…' : 'Crear mi espacio'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
