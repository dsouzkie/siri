import { siteConfig } from '@/lib/content';
import type { SceneProps } from '@/scenes/types';

export function PlaceholderScene({ sceneKey, onContinue }: SceneProps) {
  const labels = siteConfig.sceneLabels as Record<string, string>;
  const title = labels[sceneKey] ?? sceneKey;

  return (
    <div className="pastel-sky flex min-h-screen w-full items-center justify-center px-6 py-16 text-center">
      <div className="glass-card max-w-lg rounded-3xl p-8 sm:p-10">
        <h1 className="font-display text-3xl font-semibold text-[#3B2A2A] sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 text-sm text-[#6F5A5A]">
          This chapter is being handcrafted in Phase 4.
        </p>
        <button
          type="button"
          onClick={() => onContinue('continue')}
          className="mt-6 cursor-pointer rounded-2xl bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-6 py-3 text-sm font-medium text-white shadow-md transition hover:brightness-105"
        >
          Continue →
        </button>
      </div>
    </div>
  );
}

export default PlaceholderScene;
