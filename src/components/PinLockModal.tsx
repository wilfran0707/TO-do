import React, { useCallback, useEffect, useState } from 'react';
import { Delete, Lock, ArrowLeft } from 'lucide-react';
import type { Profile } from '../types/models';
import { useApp } from '../state/AppContext';

interface PinLockModalProps {
  profile: Profile;
}

export const PinLockModal: React.FC<PinLockModalProps> = ({ profile }) => {
  const { unlockWithPin, cancelPinSwitch, activeProfile } = useApp();
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [shaking, setShaking] = useState(false);
  const [checking, setChecking] = useState(false);

  const canGoBack = activeProfile && activeProfile.id !== profile.id;

  const attemptUnlock = useCallback(
    async (code: string) => {
      if (checking) return;
      setChecking(true);
      try {
        const ok = await unlockWithPin(code);
        if (!ok) {
          setError('PIN incorrecto. Intenta nuevamente.');
          setShaking(true);
          window.setTimeout(() => {
            setShaking(false);
            setDigits('');
          }, 360);
        }
      } finally {
        setChecking(false);
      }
    },
    [checking, unlockWithPin]
  );

  const pressDigit = useCallback(
    (d: string) => {
      if (checking || digits.length >= 4) return;
      setError('');
      const next = digits + d;
      setDigits(next);
      if (next.length === 4) {
        void attemptUnlock(next);
      }
    },
    [attemptUnlock, checking, digits]
  );

  const pressBackspace = useCallback(() => {
    if (checking) return;
    setError('');
    setDigits((prev) => prev.slice(0, -1));
  }, [checking]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) {
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        pressBackspace();
      } else if (e.key === 'Escape' && canGoBack) {
        cancelPinSwitch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canGoBack, cancelPinSwitch, pressBackspace, pressDigit]);

  return (
    <div className="min-h-[100dvh] flex justify-center">
      <div className="app-surface w-full max-w-[480px] min-h-[100dvh] flex flex-col justify-between safe-top safe-bottom px-6 py-8">
        <div className="flex items-center justify-between">
          {canGoBack ? (
            <button
              type="button"
              onClick={cancelPinSwitch}
              className="min-h-[44px] px-3 rounded-xl border border-app text-xs font-medium flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver
            </button>
          ) : (
            <div />
          )}
          <span className="inline-flex items-center gap-1 text-xs text-subtle">
            <Lock className="w-3.5 h-3.5" />
            Protegido localmente
          </span>
        </div>

        <div className="flex flex-col items-center text-center my-auto">
          <div className="w-20 h-20 rounded-3xl bg-accent-soft border flex items-center justify-center text-4xl mb-4">
            {profile.avatarEmoji}
          </div>
          <h1 className="text-xl font-bold">{profile.name}</h1>
          <p className="text-sm text-muted mt-1">Ingresa tu PIN de 4 dígitos</p>

          {/* 4-dot indicator */}
          <div
            className={`flex items-center gap-4 mt-7 ${shaking ? 'animate-shake' : ''}`}
            aria-label={`Dígitos ingresados: ${digits.length} de 4`}
          >
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={`w-4 h-4 rounded-full border-2 transition-all ${
                  i < digits.length
                    ? 'bg-[var(--accent)] border-[var(--accent)] scale-110'
                    : 'border-app bg-transparent'
                }`}
              />
            ))}
          </div>

          <div className="h-6 mt-4">
            {error && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
            {checking && !error && (
              <p className="text-xs text-subtle">Verificando…</p>
            )}
          </div>
        </div>

        {/* Numeric keypad */}
        <div className="grid grid-cols-3 gap-3 max-w-[300px] w-full mx-auto pb-4">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => pressDigit(d)}
              className="app-card h-16 rounded-2xl text-2xl font-semibold tabular-nums active:scale-95 transition hover:border-[var(--accent)]"
            >
              {d}
            </button>
          ))}
          <div />
          <button
            type="button"
            onClick={() => pressDigit('0')}
            className="app-card h-16 rounded-2xl text-2xl font-semibold tabular-nums active:scale-95 transition hover:border-[var(--accent)]"
          >
            0
          </button>
          <button
            type="button"
            onClick={pressBackspace}
            aria-label="Borrar último dígito"
            className="h-16 rounded-2xl flex items-center justify-center text-muted active:scale-95 transition hover:bg-[var(--surface-elevated)]"
          >
            <Delete className="w-6 h-6" />
          </button>
        </div>
      </div>
    </div>
  );
};
