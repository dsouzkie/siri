import { lazy, Suspense, useState } from 'react';
import { getAccess, getSavedScene, type AccessRole } from '@/lib/api';
import { siteConfig } from '@/lib/content';
import { PasswordGate } from '@/components/PasswordGate';
import { SceneHost } from '@/components/SceneHost';
import { useT } from '@/lib/t';

const LazyPanel = lazy(() => import('@/components/PanelView'));

export function App() {
  const isAdminPath =
    typeof window !== 'undefined' &&
    window.location.pathname.replace(/\/+$/, '') === '/admin';

  const [role, setRole] = useState<AccessRole | null>(() => getAccess()?.role ?? null);
  const [currentScene, setCurrentScene] = useState<string>(
    () => getSavedScene() || siteConfig.sceneOrder[0] || 'intro'
  );

  // Lives outside the scene tree and ErrorBoundary; no-op for owner or when disabled
  useT(role === 'siri' && !isAdminPath, currentScene, () => {
    setRole(null);
  });

  if (isAdminPath) {
    if (role !== 'owner') {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-white text-neutral-800">
          <p className="font-mono text-sm">404</p>
        </div>
      );
    }
    return (
      <Suspense fallback={<div className="min-h-dvh bg-[#FFF9F5]" />}>
        <LazyPanel />
      </Suspense>
    );
  }

  if (!role) {
    return (
      <PasswordGate
        onSuccess={(nextRole) => {
          setRole(nextRole);
        }}
      />
    );
  }

  return <SceneHost onSceneChange={setCurrentScene} />;
}

export default App;
