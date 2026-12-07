import { motion, useReducedMotion } from 'framer-motion';
import { siteConfig } from '@/lib/content';

export function LoadingScreen() {
  const reduced = useReducedMotion();

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0.15 : 0.6 }}
      className="pastel-sky fixed inset-0 z-50 flex flex-col items-center justify-center px-6 text-center"
    >
      <div className="relative flex flex-col items-center">
        {/* Handcrafted pastel gift & ribbon SVG */}
        <motion.div
          animate={reduced ? undefined : { y: [0, -8, 0], rotate: [-1.5, 1.5, -1.5] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          className="mb-6"
        >
          <svg width="92" height="92" viewBox="0 0 92 92" fill="none" aria-hidden="true">
            {/* Box */}
            <rect x="16" y="36" width="60" height="44" rx="10" fill="#F7C8D0" />
            <rect x="12" y="28" width="68" height="14" rx="6" fill="#FBD6BD" />
            {/* Vertical ribbon */}
            <rect x="41" y="28" width="10" height="52" fill="#E7B971" />
            {/* Horizontal ribbon */}
            <rect x="16" y="53" width="60" height="8" fill="#E7B971" fillOpacity="0.85" />
            {/* Bow */}
            <path
              d="M46 28 C34 10, 18 18, 28 28 C34 32, 42 30, 46 28 Z"
              fill="#E7B971"
            />
            <path
              d="M46 28 C58 10, 74 18, 64 28 C58 32, 50 30, 46 28 Z"
              fill="#E7B971"
            />
            <circle cx="46" cy="28" r="5" fill="#F4DFB0" />
          </svg>
        </motion.div>

        <p className="font-display text-2xl font-medium text-[#3B2A2A]">
          {siteConfig.loadingText}
        </p>

        {/* Animated ribbon progress shimmer */}
        <div className="mt-5 h-1.5 w-44 overflow-hidden rounded-full bg-[#F7C8D0]/45">
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: '100%' }}
            transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
            className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#E697A6] via-[#E7B971] to-[#E697A6]"
          />
        </div>
      </div>
    </motion.div>
  );
}
