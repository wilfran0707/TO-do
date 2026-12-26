import { useApp } from './state/AppContext';
import { OnboardingView } from './components/OnboardingView';
import { PinLockModal } from './components/PinLockModal';
import { AppShell } from './components/AppShell';

export default function App() {
  const { booting, profiles, activeProfile, lockedProfile, isLocked } = useApp();

  if (booting) {
    return (
      <div className="app-surface min-h-[100dvh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-accent flex items-center justify-center text-2xl font-bold shadow-sm">
            F
          </div>
          <p className="text-sm text-muted">Cargando tu espacio local…</p>
        </div>
      </div>
    );
  }

  if (profiles.length === 0 || (!activeProfile && !lockedProfile)) {
    return <OnboardingView />;
  }

  if (isLocked && lockedProfile) {
    return <PinLockModal profile={lockedProfile} />;
  }

  return <AppShell />;
}
