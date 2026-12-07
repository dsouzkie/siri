import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Lock, Sparkles } from 'lucide-react';
import { openGate, type AccessRole } from '@/lib/api';
import { siteConfig } from '@/lib/content';

interface PasswordGateProps {
  onSuccess: (role: AccessRole) => void;
}

const DECOR_BALLOONS = [
  { left: '8%', top: '16%', size: 62, color: '#F7C8D0', delay: 0 },
  { left: '84%', top: '14%', size: 54, color: '#E5DAF8', delay: 1.2 },
  { left: '15%', top: '72%', size: 50, color: '#FBD6BD', delay: 2.1 },
  { left: '88%', top: '68%', size: 66, color: '#F4DFB0', delay: 0.7 },
  { left: '72%', top: '82%', size: 44, color: '#F7C8D0', delay: 1.7 },
  { left: '26%', top: '10%', size: 40, color: '#FBD6BD', delay: 2.6 },
];

function formatCountdown(targetIso: string) {
  const diff = Math.max(0, Date.parse(targetIso) - Date.now());
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  const secs = Math.floor((diff / 1000) % 60);
  return { days, hours, mins, secs, done: diff === 0 };
}

export function PasswordGate({ onSuccess }: PasswordGateProps) {
  const [input, setInput] = useState('');
  const [showText, setShowText] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeCount, setShakeCount] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(() =>
    lockedUntil ? formatCountdown(lockedUntil) : null
  );
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (window.matchMedia?.('(pointer: fine)').matches) {
      inputRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!lockedUntil) return;
    setCountdown(formatCountdown(lockedUntil));
    const id = window.setInterval(() => {
      setCountdown(formatCountdown(lockedUntil));
    }, 1000);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting || !input.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);

    const res = await openGate(input);
    setSubmitting(false);

    if (res.ok && res.locked && res.unlockAt) {
      setLockedUntil(res.unlockAt);
      return;
    }

    if (res.ok && res.role) {
      onSuccess(res.role);
      return;
    }

    setErrorMsg(res.message || "That didn't work, try again.");
    setShakeCount((c) => c + 1);
  }

  return (
    <div className="pastel-sky relative flex min-h-dvh w-full items-center justify-center overflow-hidden px-4 py-10">
      {/* Gently floating pastel balloons */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {DECOR_BALLOONS.map((b, idx) => (
          <div
            key={idx}
            className="animate-float-slow absolute opacity-80"
            style={{
              left: b.left,
              top: b.top,
              animationDelay: `${b.delay}s`,
            }}
          >
            <svg width={b.size} height={b.size * 1.45} viewBox="0 0 60 88" fill="none">
              <ellipse cx="30" cy="34" rx="24" ry="29" fill={b.color} />
              <ellipse cx="22" cy="24" rx="6" ry="11" fill="white" fillOpacity="0.4" />
              <path d="M27 63 L33 63 L30 68 Z" fill={b.color} />
              <path
                d="M30 68 Q34 76 28 86"
                stroke="#C9A8A1"
                strokeWidth="1.4"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </div>
        ))}
      </div>

      {/* Main glass card */}
      <motion.div
        key={shakeCount}
        initial={shakeCount > 0 ? { x: 0 } : { opacity: 0, y: 18, scale: 0.98 }}
        animate={
          shakeCount > 0
            ? { x: [0, -10, 10, -8, 8, -4, 4, 0], opacity: 1, y: 0, scale: 1 }
            : { opacity: 1, y: 0, scale: 1 }
        }
        transition={
          shakeCount > 0
            ? { duration: 0.42, ease: 'easeInOut' }
            : { duration: 0.7, ease: [0.22, 1, 0.36, 1] }
        }
        className="glass-card relative z-10 w-full max-w-md rounded-3xl p-6 text-center sm:p-10"
      >
        {lockedUntil && countdown ? (
          <div className="space-y-6">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FBD6BD]/50 text-[#C48252]">
              <Sparkles className="h-7 w-7" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-3xl font-semibold text-[#3B2A2A]">
                {siteConfig.dateLock.heading}
              </h1>
              <p className="text-sm leading-relaxed text-[#6F5A5A]">
                {siteConfig.dateLock.message}
              </p>
            </div>
            <div className="grid grid-cols-4 gap-2.5 pt-2">
              {[
                { label: 'Days', value: countdown.days },
                { label: 'Hours', value: countdown.hours },
                { label: 'Mins', value: countdown.mins },
                { label: 'Secs', value: countdown.secs },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl bg-white/75 px-2 py-3 shadow-sm ring-1 ring-[#F7C8D0]/40"
                >
                  <div className="font-display text-2xl font-semibold text-[#3B2A2A]">
                    {String(item.value).padStart(2, '0')}
                  </div>
                  <div className="mt-0.5 text-[11px] uppercase tracking-wider text-[#8C7373]">
                    {item.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6" autoComplete="off">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F7C8D0]/60 to-[#FBD6BD]/60 text-[#B36A6A] shadow-inner">
              <Lock className="h-6 w-6" />
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-3xl font-semibold text-[#3B2A2A] sm:text-4xl">
                {siteConfig.gate.heading}
              </h1>
              {siteConfig.features?.gateLevel21 && siteConfig.gate.level21Tag && (
                <p className="text-xs font-medium text-[#C48252]">
                  {siteConfig.gate.level21Tag}
                </p>
              )}
              <p className="text-sm text-[#6F5A5A] sm:text-base">
                {siteConfig.gate.subheading}
              </p>
            </div>

            <div className="relative">
              <input
                ref={inputRef}
                type={showText ? 'text' : 'password'}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                enterKeyHint="go"
                spellCheck={false}
                aria-label="Password"
                className="w-full rounded-2xl border border-[#EBC9C3] bg-white/85 px-4 py-3.5 pr-12 text-center text-base text-[#3B2A2A] shadow-sm outline-none transition focus:border-[#E59AA8] focus:ring-4 focus:ring-[#F7C8D0]/40"
              />
              <button
                type="button"
                onClick={() => setShowText((v) => !v)}
                aria-label={showText ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-xl p-2 text-[#8C7373] transition hover:bg-[#F7C8D0]/25 hover:text-[#3B2A2A]"
              >
                {showText ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {errorMsg && (
              <p role="alert" className="text-sm font-medium text-[#B95B6A]">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !input.trim()}
              className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-6 py-3.5 text-base font-medium text-white shadow-md shadow-[#E697A6]/30 transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {submitting ? 'Opening…' : siteConfig.gate.buttonText}
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
