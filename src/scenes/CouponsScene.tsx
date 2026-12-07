import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { audioManager } from '@/lib/audio';
import { getRedeemedCoupons, redeemCoupon } from '@/lib/api';
import { couponEntries, siteConfig, type CouponEntry } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

export function CouponsScene({ onContinue }: SceneProps) {
  const [redeemed, setRedeemed] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const visibleCoupons = couponEntries.filter((c) =>
    c.special ? siteConfig.features?.goldenCoupon21 !== false : true
  );

  useEffect(() => {
    track(EC.COUPON_VIEW, undefined, 'coupons');
    void getRedeemedCoupons().then((ids) => {
      setRedeemed(ids);
    });
  }, []);

  const handleRedeem = async (coupon: CouponEntry) => {
    if (redeemed.includes(coupon.id) || busyId) return;
    setBusyId(coupon.id);
    const res = await redeemCoupon(coupon.id, coupon.title);
    setBusyId(null);

    if (res.ok || res.alreadyRedeemed) {
      setRedeemed((prev) => (prev.includes(coupon.id) ? prev : [...prev, coupon.id]));
      if (res.ok) {
        audioManager.playSfx('redeem');
        track(EC.COUPON_REDEEM, { id: coupon.id }, 'coupons');
        try {
          void confetti({
            particleCount: 45,
            spread: 65,
            origin: { y: 0.65 },
            colors: coupon.special ? ['#E7B971', '#FFF3C4', '#F7C8D0'] : ['#F7C8D0', '#FBD6BD', '#E7B971'],
          });
        } catch {
          // silent
        }
      }
    }
  };

  return (
    <div className="pastel-sky min-h-dvh w-full px-4 pb-[max(4rem,env(safe-area-inset-bottom))] pt-20 sm:px-8">
      <div className="mx-auto max-w-5xl text-center">
        <h1 className="font-display text-4xl font-semibold text-[#3B2A2A] sm:text-5xl">
          {siteConfig.coupons.heading}
        </h1>
        <p className="mt-2 text-sm text-[#6F5A5A] sm:text-base">{siteConfig.coupons.subheading}</p>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleCoupons.map((c) => {
            const isRedeemed = redeemed.includes(c.id);
            return (
              <motion.div
                key={c.id}
                whileHover={isRedeemed ? undefined : { y: -4 }}
                className={`relative flex flex-col justify-between overflow-hidden rounded-3xl border-2 border-dashed p-6 text-left shadow-lg transition ${
                  c.special
                    ? 'border-[#D9A755] bg-gradient-to-br from-[#FFF8E6] via-[#FCECC6] to-[#F7DFB0]'
                    : 'border-[#E9C1BA] bg-white/85'
                }`}
              >
                {/* Ticket notches */}
                <div className="pointer-events-none absolute -left-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-[#FFF4EE]" />
                <div className="pointer-events-none absolute -right-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-[#FFF4EE]" />

                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-3xl">{c.emoji}</span>
                    {c.special && (
                      <span className="rounded-full bg-[#D9A755] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        21st Special
                      </span>
                    )}
                  </div>
                  <h2 className="font-display mt-3 text-xl font-semibold text-[#3B2A2A]">
                    {c.title}
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-[#6F5A5A]">{c.description}</p>
                </div>

                <div className="mt-6">
                  {isRedeemed ? (
                    <motion.div
                      initial={{ scale: 1.3, rotate: -10, opacity: 0 }}
                      animate={{ scale: 1, rotate: -3, opacity: 1 }}
                      className="inline-flex w-full items-center justify-center rounded-xl border-2 border-[#7CA982] bg-[#EEF7EF] py-2 text-xs font-bold uppercase tracking-widest text-[#467A4E]"
                    >
                      Redeemed ✔
                    </motion.div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => void handleRedeem(c)}
                      className={`w-full cursor-pointer rounded-xl py-3 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99] disabled:opacity-50 ${
                        c.special
                          ? 'bg-gradient-to-r from-[#D9A755] to-[#C48252]'
                          : 'bg-gradient-to-r from-[#E697A6] to-[#E9A996]'
                      }`}
                    >
                      {busyId === c.id ? 'Redeeming…' : 'Redeem Coupon'}
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>

        <div className="mt-12">
          <button
            type="button"
            onClick={() => onContinue('continue')}
            className="cursor-pointer rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-9 py-3.5 text-sm font-medium text-white shadow-lg transition hover:scale-105"
          >
            Continue to the Finale →
          </button>
        </div>
      </div>
    </div>
  );
}

export default CouponsScene;
