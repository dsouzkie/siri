import { useEffect, useMemo, useRef, useState } from 'react';
import { siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

interface RealStar {
  ra: number; // Right Ascension in hours (0..24)
  dec: number; // Declination in degrees (-90..+90)
  mag?: number; // Apparent magnitude (lower = brighter)
  name?: string;
}

interface RealConstellation {
  name: string;
  stars: RealStar[];
  lines: Array<[number, number]>;
}

// Real J2000 coordinates of constellations visible over Bengaluru (12.97°N, 77.59°E)
// on 28 May 2026 at 21:30 IST (LST ≈ 13.6h)
const REAL_CONSTELLATIONS: RealConstellation[] = [
  {
    name: 'Ursa Major',
    stars: [
      { ra: 11.062, dec: 61.751, mag: 1.8, name: 'Dubhe' },
      { ra: 11.031, dec: 56.382, mag: 2.3, name: 'Merak' },
      { ra: 11.897, dec: 53.695, mag: 2.4, name: 'Phecda' },
      { ra: 12.257, dec: 57.033, mag: 3.3, name: 'Megrez' },
      { ra: 12.9, dec: 55.96, mag: 1.8, name: 'Alioth' },
      { ra: 13.399, dec: 54.925, mag: 2.2, name: 'Mizar' },
      { ra: 13.792, dec: 49.313, mag: 1.9, name: 'Alkaid' },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
  },
  {
    name: 'Boötes',
    stars: [
      { ra: 14.261, dec: 19.182, mag: -0.05, name: 'Arcturus' },
      { ra: 14.75, dec: 27.074, mag: 2.4, name: 'Izar' },
      { ra: 14.535, dec: 38.308, mag: 3.0, name: 'Seginus' },
      { ra: 15.032, dec: 40.391, mag: 3.5, name: 'Nekkar' },
      { ra: 15.258, dec: 33.315, mag: 3.5, name: 'Delta Boo' },
      { ra: 13.911, dec: 18.398, mag: 2.7, name: 'Muphrid' },
    ],
    lines: [
      [5, 0],
      [0, 1],
      [1, 4],
      [4, 3],
      [3, 2],
      [2, 0],
    ],
  },
  {
    name: 'Virgo',
    stars: [
      { ra: 13.42, dec: -11.161, mag: 1.0, name: 'Spica' },
      { ra: 12.694, dec: -1.449, mag: 2.7, name: 'Porrima' },
      { ra: 13.036, dec: 10.959, mag: 2.8, name: 'Vindemiatrix' },
      { ra: 13.578, dec: -0.596, mag: 3.4, name: 'Heze' },
      { ra: 12.927, dec: 3.397, mag: 3.4, name: 'Auva' },
      { ra: 11.845, dec: 1.765, mag: 3.6, name: 'Zavijava' },
      { ra: 14.268, dec: -10.274, mag: 4.1 },
    ],
    lines: [
      [5, 1],
      [1, 4],
      [4, 2],
      [4, 3],
      [1, 0],
      [3, 0],
      [0, 6],
    ],
  },
  {
    name: 'Leo',
    stars: [
      { ra: 10.14, dec: 11.967, mag: 1.4, name: 'Regulus' },
      { ra: 10.122, dec: 16.763, mag: 3.5, name: 'Eta Leo' },
      { ra: 10.333, dec: 19.841, mag: 2.0, name: 'Algieba' },
      { ra: 10.278, dec: 23.417, mag: 3.4, name: 'Adhafera' },
      { ra: 9.879, dec: 26.007, mag: 3.0, name: 'Ras Elased' },
      { ra: 11.235, dec: 20.524, mag: 2.6, name: 'Zosma' },
      { ra: 11.237, dec: 15.43, mag: 3.3, name: 'Chertan' },
      { ra: 11.818, dec: 14.572, mag: 2.1, name: 'Denebola' },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [2, 5],
      [5, 7],
      [7, 6],
      [6, 0],
      [5, 6],
    ],
  },
  {
    name: 'Scorpius',
    stars: [
      { ra: 16.006, dec: -22.622, mag: 2.3, name: 'Dschubba' },
      { ra: 16.091, dec: -19.805, mag: 2.6, name: 'Acrab' },
      { ra: 15.981, dec: -26.114, mag: 2.9, name: 'Pi Sco' },
      { ra: 16.49, dec: -26.432, mag: 1.0, name: 'Antares' },
      { ra: 16.688, dec: -28.216, mag: 2.8, name: 'Tau Sco' },
      { ra: 16.836, dec: -34.293, mag: 2.3, name: 'Epsilon Sco' },
      { ra: 17.56, dec: -37.104, mag: 1.6, name: 'Shaula' },
    ],
    lines: [
      [1, 0],
      [0, 2],
      [0, 3],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
  },
  {
    name: 'Crux',
    stars: [
      { ra: 12.443, dec: -63.099, mag: 0.8, name: 'Acrux' },
      { ra: 12.519, dec: -57.113, mag: 1.6, name: 'Gacrux' },
      { ra: 12.795, dec: -59.689, mag: 1.3, name: 'Mimosa' },
      { ra: 12.252, dec: -58.749, mag: 2.8, name: 'Imai' },
    ],
    lines: [
      [0, 1],
      [2, 3],
    ],
  },
];

// Astronomical conversion: Date + lat/lon -> Local Sidereal Time (hours)
function computeLSTHours(dateIso: string, lonDeg: number): number {
  const ms = Date.parse(dateIso);
  const jd = ms / 86_400_000 + 2440587.5;
  const d = jd - 2451545.0;
  const gmstDeg = (280.46061837 + 360.98564736629 * d) % 360;
  const lstDeg = (((gmstDeg + lonDeg) % 360) + 360) % 360;
  return lstDeg / 15;
}

// Convert equatorial (RA hours, Dec deg) -> horizontal (Alt, Az) -> normalized canvas (0..1, 0..1)
// North is up, East is left (standard sky-chart orientation looking up!)
function projectStar(
  raHours: number,
  decDeg: number,
  lstHours: number,
  latDeg: number
): { x: number; y: number; altDeg: number } {
  const deg2rad = Math.PI / 180;
  const haRad = (lstHours - raHours) * 15 * deg2rad;
  const decRad = decDeg * deg2rad;
  const latRad = latDeg * deg2rad;

  const sinAlt =
    Math.sin(decRad) * Math.sin(latRad) + Math.cos(decRad) * Math.cos(latRad) * Math.cos(haRad);
  const altRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));

  const cosAz =
    (Math.sin(decRad) - Math.sin(altRad) * Math.sin(latRad)) /
    (Math.cos(altRad) * Math.cos(latRad) || 1e-6);
  let azRad = Math.acos(Math.max(-1, Math.min(1, cosAz)));
  if (Math.sin(haRad) > 0) azRad = 2 * Math.PI - azRad;

  const altDeg = altRad / deg2rad;
  // Azimuthal equidistant projection centered at zenith (alt = 90°)
  const r = ((90 - altDeg) / 90) * 0.44;
  // Looking up at the sky: North = top (-y), East = left (-x), West = right (+x), South = bottom (+y)
  const x = 0.5 - r * Math.sin(azRad);
  const y = 0.5 - r * Math.cos(azRad);
  return { x, y, altDeg };
}

interface ProjectedConstellation {
  name: string;
  stars: Array<{ x: number; y: number; r: number; name?: string }>;
  lines: Array<[number, number]>;
}

export function StarMapScene({ onContinue }: SceneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const hoveredRef = useRef<string | null>(null);
  const hoveredSetRef = useRef<Set<string>>(new Set());

  const projectedConstellations = useMemo<ProjectedConstellation[]>(() => {
    const lst = computeLSTHours(siteConfig.starmap.date, siteConfig.starmap.longitude);
    const lat = siteConfig.starmap.latitude;

    return REAL_CONSTELLATIONS.map((c) => {
      const stars = c.stars.map((s) => {
        const p = projectStar(s.ra, s.dec, lst, lat);
        const mag = s.mag ?? 2.8;
        const r = Math.max(1.8, Math.min(4.2, 3.6 - mag * 0.45));
        return { x: p.x, y: p.y, r, name: s.name };
      });
      return { name: c.name, stars, lines: c.lines };
    });
  }, []);

  const selectConstellation = (name: string | null) => {
    hoveredRef.current = name;
    setHovered(name);
    if (name && !hoveredSetRef.current.has(name)) {
      hoveredSetRef.current.add(name);
      track(EC.STAR_HOVER, { name }, 'starmap');
    }
  };

  useEffect(() => {
    track(EC.STAR_OPEN, undefined, 'starmap');
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Deterministic seeded background starfield for this exact date
    let seed = Date.parse(siteConfig.starmap.date) % 2147483647 || 28052026;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };

    const bgStars = Array.from({ length: 240 }, () => ({
      x: rand(),
      y: rand(),
      r: 0.55 + rand() * 1.45,
      phase: rand() * Math.PI * 2,
      speed: 0.7 + rand() * 1.6,
    }));

    let shootingStar: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
    let nextShoot = performance.now() + 3500;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    const draw = (now: number) => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const t = now / 1000;
      const activeName = hoveredRef.current;

      const grad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        20,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.72
      );
      grad.addColorStop(0, '#1B2242');
      grad.addColorStop(0.6, '#0F132B');
      grad.addColorStop(1, '#080A18');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle horizon ring & cardinal markers
      const cx = w * 0.5;
      const cy = h * 0.5;
      const domeR = Math.min(w, h) * 0.45;
      ctx.strokeStyle = 'rgba(229, 218, 248, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, domeR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(184, 180, 212, 0.45)';
      ctx.font = '600 10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', cx, cy - domeR - 10);
      ctx.fillText('S', cx, cy + domeR + 10);
      ctx.fillText('E', cx - domeR - 12, cy);
      ctx.fillText('W', cx + domeR + 12, cy);

      // Background twinkling stars
      for (const s of bgStars) {
        const alpha = 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
        ctx.fillStyle = `rgba(255, 248, 232, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Project normalized (0..1) sky dome into square-proportioned dome centered on canvas
      const mapPt = (nx: number, ny: number): [number, number] => [
        cx + (nx - 0.5) * domeR * 2.05,
        cy + (ny - 0.5) * domeR * 2.05,
      ];

      // Real projected constellations for Bengaluru on 28 May 2026, 21:30 IST
      for (const c of projectedConstellations) {
        const isHov = activeName === c.name;
        ctx.strokeStyle = isHov ? 'rgba(244, 223, 176, 0.92)' : 'rgba(229, 218, 248, 0.32)';
        ctx.lineWidth = isHov ? 2 : 1;
        for (const [a, b] of c.lines) {
          const [x1, y1] = mapPt(c.stars[a].x, c.stars[a].y);
          const [x2, y2] = mapPt(c.stars[b].x, c.stars[b].y);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        for (const st of c.stars) {
          const [px, py] = mapPt(st.x, st.y);
          if (isHov) {
            ctx.fillStyle = 'rgba(255, 242, 178, 0.28)';
            ctx.beginPath();
            ctx.arc(px, py, st.r + 4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = isHov ? '#FFF2B2' : '#FFFFFF';
          ctx.beginPath();
          ctx.arc(px, py, isHov ? st.r + 0.8 : st.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Occasional shooting star
      if (!shootingStar && now > nextShoot) {
        shootingStar = {
          x: Math.random() * w * 0.7 + w * 0.15,
          y: Math.random() * h * 0.35 + 20,
          vx: 8,
          vy: 4,
          life: 1,
        };
        nextShoot = now + 4500 + Math.random() * 5000;
      }
      if (shootingStar) {
        ctx.strokeStyle = `rgba(255, 245, 214, ${shootingStar.life.toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(shootingStar.x, shootingStar.y);
        ctx.lineTo(shootingStar.x - shootingStar.vx * 8, shootingStar.y - shootingStar.vy * 8);
        ctx.stroke();
        shootingStar.x += shootingStar.vx;
        shootingStar.y += shootingStar.vy;
        shootingStar.life -= 0.035;
        if (shootingStar.life <= 0) shootingStar = null;
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    const findConstellation = (e: PointerEvent): string | null => {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const cx = rect.width * 0.5;
      const cy = rect.height * 0.5;
      const domeR = Math.min(rect.width, rect.height) * 0.45;
      const thresholdPx = e.pointerType === 'touch' ? 40 : 28;

      let best: string | null = null;
      let bestDist = thresholdPx;
      for (const c of projectedConstellations) {
        for (const st of c.stars) {
          const sx = cx + (st.x - 0.5) * domeR * 2.05;
          const sy = cy + (st.y - 0.5) * domeR * 2.05;
          const d = Math.hypot(px - sx, py - sy);
          if (d < bestDist) {
            bestDist = d;
            best = c.name;
          }
        }
      }
      return best;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const found = findConstellation(e);
      if (found !== hoveredRef.current) {
        selectConstellation(found);
      }
    };

    const onDown = (e: PointerEvent) => {
      const found = findConstellation(e);
      selectConstellation(found);
    };

    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerdown', onDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onDown);
    };
  }, [projectedConstellations]);

  const caption = siteConfig.features?.starMap21Caption
    ? 'The sky on the day you turned 21.'
    : siteConfig.starmap.caption;

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-[#090B1A] px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-20 text-center text-[#FFF6F0] sm:px-8 sm:py-16">
      <div className="w-full max-w-4xl space-y-5 sm:space-y-6">
        <div>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">
            {siteConfig.starmap.heading}
          </h1>
          <p className="mt-1 text-xs uppercase tracking-widest text-[#B8B4D4]">
            28 May 2026 · 9:30 PM · {siteConfig.starmap.locationLabel} ·{' '}
            {siteConfig.starmap.latitude.toFixed(2)}°N, {siteConfig.starmap.longitude.toFixed(2)}°E
          </p>
        </div>

        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl shadow-2xl ring-1 ring-white/15 sm:aspect-[16/10]">
          <canvas ref={canvasRef} className="h-full w-full cursor-crosshair touch-manipulation" />
          <div className="pointer-events-none absolute bottom-3 left-1/2 max-w-[90%] -translate-x-1/2 truncate rounded-full bg-black/60 px-4 py-1.5 text-xs text-[#F4DFB0] backdrop-blur-md sm:bottom-4">
            {hovered ? `✨ ${hovered}` : 'Tap or hover constellations to explore'}
          </div>
        </div>

        {/* Tap-friendly constellation chips for mobile & desktop */}
        <div className="flex flex-wrap justify-center gap-2">
          {projectedConstellations.map((c) => {
            const active = hovered === c.name;
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => selectConstellation(active ? null : c.name)}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-[#F4DFB0] text-[#090B1A] shadow-sm'
                    : 'bg-white/10 text-[#DAD6EE] ring-1 ring-white/15 hover:bg-white/20'
                }`}
              >
                ✦ {c.name}
              </button>
            );
          })}
        </div>

        <p className="font-hand text-2xl text-[#F7DFC4] sm:text-3xl">{caption}</p>

        <button
          type="button"
          onClick={() => onContinue('continue')}
          className="cursor-pointer rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-9 py-3.5 text-sm font-medium text-white shadow-lg transition hover:scale-105"
        >
          Continue →
        </button>
      </div>
    </div>
  );
}

export default StarMapScene;
