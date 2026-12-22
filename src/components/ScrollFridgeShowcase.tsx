import { ArrowDown, Camera, CheckCircle2, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HERO_FRIDGE_IMAGE } from '../data/seed';

interface ScrollFridgeShowcaseProps {
  onStartScan: () => void;
  onJumpToMeals: () => void;
}

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

function remap(val: number, inMin: number, inMax: number): number {
  return clamp01((val - inMin) / (inMax - inMin));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

const CALLOUTS = [
  { label: 'Brown eggs', meta: '97% match', top: '20%', side: 'left' as const, trigger: 0.64 },
  { label: 'Baby spinach', meta: 'Use first', top: '42%', side: 'right' as const, trigger: 0.70 },
  { label: 'Cherry tomatoes', meta: '95% match', top: '62%', side: 'left' as const, trigger: 0.76 },
  { label: '3 meals in 10–17 min', meta: 'Ready to cook', top: '80%', side: 'right' as const, trigger: 0.82 },
];

export function ScrollFridgeShowcase({ onStartScan, onJumpToMeals }: ScrollFridgeShowcaseProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      setProgress(0.88);
      return;
    }

    let rafId: number | null = null;
    const updateProgress = () => {
      rafId = null;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const raw = clamp01(-rect.top / scrollable);
      setProgress(raw);
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    updateProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  // Choreographed scroll phases:
  // 0.00 -> 0.44: Fridge door swings wide open + warm interior glow turns on
  // 0.36 -> 0.66: Phone glides up & in front of the open fridge
  // 0.56 -> 0.88: Emerald laser beam sweeps vertically scanning the shelves
  // 0.64 -> 1.00: Ingredient callouts & ready-to-cook summary fade into focus
  const doorOpen = easeOutCubic(remap(progress, 0.04, 0.44));
  const doorAngle = -114 * doorOpen;
  const glowOpacity = 0.25 + 0.75 * doorOpen;
  const phoneEnter = easeOutCubic(remap(progress, 0.34, 0.62));
  const scanSweep = remap(progress, 0.52, 0.88);
  const scanBeamVisible = progress >= 0.50 && progress <= 0.94;
  const phoneScale = 0.86 + 0.14 * phoneEnter;
  const phoneTranslateY = (1 - phoneEnter) * 90;
  const phoneTranslateX = (1 - phoneEnter) * 56;
  const fridgeShiftX = phoneEnter * -16;

  const activeStage =
    progress < 0.34
      ? { step: '01', title: 'Open your fridge', subtitle: 'Scroll to watch the door swing open.' }
      : progress < 0.58
        ? { step: '02', title: 'Aim your phone', subtitle: 'One quick frame captures every shelf.' }
        : { step: '03', title: 'Scan & cook in 20 min', subtitle: 'Detected items turn straight into fast meals.' };

  return (
    <section
      ref={containerRef}
      aria-label="Interactive FridgeSnap preview"
      className="relative -mt-4 h-[195vh] overflow-x-clip sm:-mt-6 sm:h-[225vh]"
    >
      <div className="sticky top-14 flex h-[calc(100vh-3.5rem)] w-full flex-col justify-between overflow-hidden px-1 py-4 sm:py-6">
        {/* Top editorial copy strip */}
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent">
              Step {activeStage.step} · How it works
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-4xl [text-wrap:balance]">
              {activeStage.title}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">{activeStage.subtitle}</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onStartScan}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              Scan now
            </button>
            <button
              type="button"
              onClick={onJumpToMeals}
              className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle whitespace-nowrap"
            >
              Skip
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Center 3D Fridge + Phone Scan Stage */}
        <div className="fridge-stage relative mx-auto flex w-full max-w-5xl flex-1 items-center justify-center py-2">
          {/* Soft ambient warm fridge light radiating into the room */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute h-[320px] w-[360px] rounded-full bg-amber-200/45 blur-3xl transition-opacity duration-300 dark:bg-amber-300/15 sm:h-[420px] sm:w-[480px]"
            style={{
              opacity: glowOpacity * 0.75,
              transform: `translateX(${fridgeShiftX + 20}px)`,
            }}
          />

          <div
            className="relative flex items-center justify-center transition-transform duration-150 ease-out"
            style={{ transform: `translateX(${fridgeShiftX}px)` }}
          >
            {/* Refrigerator Body */}
            <div className="relative h-[340px] w-[228px] rounded-[28px] border-[6px] border-[#CFD6CE] bg-[#E8ECE7] shadow-[0_28px_70px_-24px_rgba(20,25,22,0.38)] dark:border-[#334039] dark:bg-[#232D27] dark:shadow-[0_28px_80px_-20px_rgba(0,0,0,0.75)] sm:h-[420px] sm:w-[276px] sm:rounded-[34px] sm:border-[7px]">
              {/* Top freezer line / recess */}
              <div className="relative h-full w-full overflow-hidden rounded-[22px] bg-[#1F2722] sm:rounded-[27px]">
                {/* Actual fridge photo lit warmly inside */}
                <img
                  src={HERO_FRIDGE_IMAGE}
                  alt="Open stocked refrigerator shelves ready to scan"
                  className="h-full w-full object-cover transition-all duration-300"
                  style={{
                    filter: `brightness(${0.45 + 0.62 * doorOpen}) contrast(${1.02})`,
                    transform: `scale(${1.04 - 0.04 * doorOpen})`,
                  }}
                />
                {/* Warm LED strip top interior glow */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-amber-100/75 via-white/25 to-transparent"
                  style={{ opacity: glowOpacity }}
                />
                {/* Subtle shelf glass edge shadows */}
                <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_28px_rgba(0,0,0,0.35)]" />

                {/* In-fridge subtle scan grid when phone scans */}
                {scanBeamVisible && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 border-2 border-emerald-400/50"
                  >
                    <div
                      className="absolute inset-x-0 h-14 bg-gradient-to-b from-transparent via-emerald-400/35 to-emerald-400/90"
                      style={{ top: `${scanSweep * 84}%` }}
                    />
                  </div>
                )}
              </div>

              {/* Refrigerator hinged front door */}
              <div
                aria-hidden="true"
                className="fridge-door absolute -inset-[2px] rounded-[24px] border border-[#C3CBC2] bg-gradient-to-br from-[#F9F9F6] via-[#EBEDE8] to-[#DCE1DA] shadow-[10px_14px_30px_rgba(20,25,22,0.22)] dark:border-[#394840] dark:from-[#2B3730] dark:via-[#222C26] dark:to-[#19211C] sm:rounded-[29px]"
                style={{
                  transform: `rotateY(${doorAngle}deg)`,
                }}
              >
                {/* Brushed subtle horizontal seam */}
                <div className="absolute inset-x-4 top-[30%] h-px bg-black/8 dark:bg-white/10" />
                {/* Sculpted vertical handle */}
                <div className="absolute right-4 top-[38%] h-24 w-2.5 rounded-full bg-gradient-to-b from-[#FFFFFF] via-[#C8CEC7] to-[#AEB6AD] shadow-[inset_0_1px_2px_rgba(255,255,255,0.8),2px_4px_8px_rgba(0,0,0,0.18)] dark:from-[#5D6E64] dark:via-[#435249] dark:to-[#2D3832] sm:right-5 sm:h-32 sm:w-3" />
                {/* Tiny minimal brand badge */}
                <div className="absolute left-5 top-[14%] flex items-center gap-1.5 opacity-70">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                  <span className="font-display text-[11px] font-bold tracking-tight text-ink sm:text-xs">
                    FridgeSnap
                  </span>
                </div>
                {/* Upper handle */}
                <div className="absolute right-4 top-[10%] h-12 w-2.5 rounded-full bg-gradient-to-b from-[#FFFFFF] via-[#C8CEC7] to-[#AEB6AD] shadow-[2px_3px_6px_rgba(0,0,0,0.16)] dark:from-[#5D6E64] dark:via-[#435249] dark:to-[#2D3832] sm:right-5 sm:h-14 sm:w-3" />
              </div>

              {/* Phone gliding in front of the open fridge */}
              <div
                className="pointer-events-none absolute -right-4 bottom-4 z-20 w-[134px] rounded-[24px] border-[5px] border-[#151A17] bg-[#101412] p-1.5 shadow-[0_26px_55px_-12px_rgba(0,0,0,0.58)] sm:-right-20 sm:bottom-7 sm:w-[168px] sm:rounded-[30px] sm:border-[6px] lg:-right-28 lg:w-[178px] lg:rounded-[32px]"
                style={{
                  opacity: phoneEnter,
                  transform: `translate3d(${phoneTranslateX}px, ${phoneTranslateY}px, 80px) scale(${phoneScale}) rotateZ(${(1 - phoneEnter) * 6 - 3}deg)`,
                }}
              >
                {/* Dynamic notch */}
                <div className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-[#2A332E]" />

                {/* Live viewfinder screen */}
                <div className="relative aspect-[9/16] w-full overflow-hidden rounded-[18px] bg-black sm:rounded-[22px]">
                  <img
                    src={HERO_FRIDGE_IMAGE}
                    alt=""
                    className="h-full w-full object-cover brightness-105"
                  />

                  {/* Viewfinder corner brackets */}
                  <div className="absolute inset-2.5">
                    <span className="absolute left-0 top-0 h-4 w-4 border-l-2 border-t-2 border-emerald-400" />
                    <span className="absolute right-0 top-0 h-4 w-4 border-r-2 border-t-2 border-emerald-400" />
                    <span className="absolute bottom-0 left-0 h-4 w-4 border-b-2 border-l-2 border-emerald-400" />
                    <span className="absolute bottom-0 right-0 h-4 w-4 border-b-2 border-r-2 border-emerald-400" />
                  </div>

                  {/* Sweeping scan beam inside phone screen */}
                  {scanBeamVisible && (
                    <div
                      className="absolute inset-x-0 h-10 bg-gradient-to-b from-transparent via-emerald-400/35 to-emerald-400/95 shadow-[0_2px_16px_rgba(52,211,153,0.9)]"
                      style={{ top: `${scanSweep * 82}%` }}
                    />
                  )}

                  {/* Phone bottom status chip */}
                  <div className="absolute inset-x-2 bottom-2.5 rounded-xl bg-black/70 px-2 py-1.5 text-center text-[10px] font-medium text-white backdrop-blur-sm">
                    {progress >= 0.80 ? (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />7 items found
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Sparkles className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                        Scanning shelf...
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Floating Ingredient Callouts on desktop */}
            <div className="pointer-events-none hidden lg:block">
              {CALLOUTS.map((callout) => {
                const reveal = easeOutCubic(remap(progress, callout.trigger - 0.08, callout.trigger + 0.06));
                const sideClass =
                  callout.side === 'left'
                    ? '-left-48 items-end text-right'
                    : '-right-64 items-start text-left';
                return (
                  <div
                    key={callout.label}
                    className={`absolute flex flex-col rounded-2xl border border-line bg-surface/92 px-3.5 py-2 shadow-md backdrop-blur-md ${sideClass}`}
                    style={{
                      top: callout.top,
                      opacity: reveal,
                      transform: `translateY(${(1 - reveal) * 14}px)`,
                    }}
                  >
                    <span className="text-xs font-semibold text-ink whitespace-nowrap">
                      {callout.label}
                    </span>
                    <span className="font-mono text-[10px] text-accent whitespace-nowrap">
                      {callout.meta}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom subtle scroll progress meter & mobile callouts */}
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center gap-2">
          {progress >= 0.72 && (
            <p className="text-center text-xs font-medium text-accent lg:hidden">
              Eggs · Spinach · Cherry tomatoes → 3 fast meals ready
            </p>
          )}
          <div className="flex w-full max-w-xs items-center gap-2.5 text-[11px] font-mono text-ink-subtle">
            <span>{progress < 0.92 ? 'Scroll to animate' : 'Ready to cook'}</span>
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-subtle">
              <div
                className="h-full bg-accent transition-[width] duration-75"
                style={{ width: `${Math.max(4, Math.round(progress * 100))}%` }}
              />
            </div>
            <span>{Math.round(progress * 100)}%</span>
          </div>
        </div>
      </div>
    </section>
  );
}
