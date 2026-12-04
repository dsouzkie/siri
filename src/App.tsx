import { useState } from 'react';
import { getAccess, getSavedScene, setSavedScene, type AccessMode } from '@/lib/api';
import { siteConfig } from '@/lib/content';
import { PasswordGate } from '@/components/PasswordGate';
import { OwnerPanel } from '@/components/OwnerPanel';
import { useSessionSync } from '@/hooks/useSessionSync';

export function App() {
  const isAdminPath =
    typeof window !== 'undefined' &&
    window.location.pathname.replace(/\/+$/, '') === '/admin';

  const [mode, setMode] = useState<AccessMode | null>(() => getAccess()?.m ?? null);
  const [currentScene, setCurrentScene] = useState<string>(
    () => getSavedScene() || siteConfig.sceneOrder[0] || 'intro'
  );

  // Silently sync activity for Siri's session (owner is automatically ignored)
  useSessionSync(currentScene, mode === 's' && !isAdminPath);

  if (isAdminPath) {
    if (mode !== 'o') {
      return (
        <div className="flex min-h-screen items-center justify-center bg-white text-neutral-800">
          <p className="font-mono text-sm">404 — Not Found</p>
        </div>
      );
    }
    return <OwnerPanel />;
  }

  if (!mode) {
    return (
      <PasswordGate
        onSuccess={(nextMode) => {
          setMode(nextMode);
        }}
      />
    );
  }

  return (
    <div className="pastel-sky flex min-h-screen flex-col items-center justify-center px-6 py-12 text-center">
      <div className="glass-card max-w-lg rounded-3xl p-8 sm:p-10">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#B36A6A]">
          Stage 1 Verified
        </p>
        <h1 className="font-display mt-3 text-3xl font-semibold text-[#3B2A2A]">
          Happy Birthday, {siteConfig.recipientName} 💛
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#6F5A5A]">
          Password gate, Cloudflare Worker API, Supabase schema, and Google Apps Script email
          tracking are live. Ready for Stage 2 (Scene framework, audio &amp; transitions).
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {siteConfig.sceneOrder.slice(0, 3).map((scene) => (
            <button
              key={scene}
              onClick={() => {
                setCurrentScene(scene);
                setSavedScene(scene);
              }}
              className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                currentScene === scene
                  ? 'bg-[#3B2A2A] text-white'
                  : 'bg-white/80 text-[#3B2A2A] ring-1 ring-[#EBC9C3] hover:bg-white'
              }`}
            >
              {(siteConfig.sceneLabels as Record<string, string>)[scene] ?? scene}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default App;
