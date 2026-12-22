import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Info,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  SunMedium,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SERVING_OPTIONS, type MealSuggestion } from '../types/fridge';
import { playTimerChime } from '../utils/audio';
import { formatTimerSeconds, scaleQuantityText } from '../utils/storage';

interface GuidedCookingViewProps {
  meal: MealSuggestion;
  currentStepIndex: number;
  isFavorite: boolean;
  defaultServings: number;
  onToggleFavorite: (meal: MealSuggestion) => void;
  onChangeStep: (nextIndex: number) => void;
  onClose: () => void;
  onNotify?: (text: string) => void;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

function formatAllergen(allergen: string): string {
  return allergen.charAt(0).toUpperCase() + allergen.slice(1);
}

export function GuidedCookingView({
  meal,
  currentStepIndex,
  isFavorite,
  defaultServings,
  onToggleFavorite,
  onChangeStep,
  onClose,
  onNotify,
}: GuidedCookingViewProps) {
  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const [isDone, setIsDone] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const [targetServings, setTargetServings] = useState<number>(
    SERVING_OPTIONS.includes(defaultServings as 1 | 2 | 4)
      ? defaultServings
      : meal.servings || 2
  );

  const safeStepIndex = Math.max(0, Math.min(meal.steps.length - 1, currentStepIndex));
  const activeStep = meal.steps[safeStepIndex];
  const initialSeconds = activeStep?.durationSeconds || 60;

  const [timerRemaining, setTimerRemaining] = useState(initialSeconds);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerFinishedFlash, setTimerFinishedFlash] = useState(false);

  const supportsWakeLock =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  // Release wake lock on unmount & re-acquire when returning to the tab
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && wakeLockActive && !wakeLockRef.current && supportsWakeLock) {
        (
          navigator as unknown as {
            wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
          }
        ).wakeLock
          .request('screen')
          .then((sentinel) => {
            wakeLockRef.current = sentinel;
          })
          .catch(() => setWakeLockActive(false));
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [wakeLockActive, supportsWakeLock]);

  useEffect(() => {
    return () => {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => undefined);
        wakeLockRef.current = null;
      }
    };
  }, []);

  const toggleWakeLock = async () => {
    if (!supportsWakeLock) return;
    if (wakeLockActive && wakeLockRef.current) {
      await wakeLockRef.current.release().catch(() => undefined);
      wakeLockRef.current = null;
      setWakeLockActive(false);
      onNotify?.('Screen timeout restored');
      return;
    }
    try {
      const sentinel = await (
        navigator as unknown as {
          wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        }
      ).wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      onNotify?.('Keeping screen awake while you cook');
    } catch {
      onNotify?.('Could not keep screen awake on this browser');
    }
  };

  useEffect(() => {
    setTargetServings(
      SERVING_OPTIONS.includes(meal.servings as 1 | 2 | 4)
        ? meal.servings
        : defaultServings
    );
  }, [meal.id, meal.servings, defaultServings]);

  useEffect(() => {
    setTimerRemaining(activeStep?.durationSeconds || 60);
    setTimerRunning(false);
    setTimerFinishedFlash(false);
    setIsDone(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  }, [meal.id, safeStepIndex, activeStep?.durationSeconds]);

  useEffect(() => {
    setCheckedIngredients({});
  }, [meal.id]);

  // Countdown tick with gentle chime & vibration at 0:00
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerRemaining((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setTimerFinishedFlash(true);
          playTimerChime();
          onNotify?.(`Timer done: ${activeStep?.title || 'Step finished'}`);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, activeStep?.title, onNotify]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Keyboard arrow navigation between steps (skip when typing in a form field)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'ArrowLeft' && safeStepIndex > 0) {
        e.preventDefault();
        setIsDone(false);
        onChangeStep(safeStepIndex - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (safeStepIndex < meal.steps.length - 1) {
          onChangeStep(safeStepIndex + 1);
        } else if (!isDone) {
          setIsDone(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [safeStepIndex, meal.steps.length, isDone, onChangeStep]);

  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const toggleSpeakStep = () => {
    if (!canSpeak || !activeStep) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(
      `Step ${safeStepIndex + 1}: ${activeStep.title}. ${activeStep.instruction}`
    );
    utterance.rate = 0.98;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const toggleIngredient = (label: string) => {
    setCheckedIngredients((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const isLastStep = safeStepIndex >= meal.steps.length - 1;
  const progressPct = isDone
    ? 100
    : Math.round(((safeStepIndex + 1) / meal.steps.length) * 100);

  const hasSafety = meal.isRawProtein || meal.allergens.length > 0;
  const baseServings = meal.servings || 2;
  const isScaled = targetServings !== baseServings;
  const scaleFactor = Number((targetServings / baseServings).toFixed(2));

  return (
    <section
      id="cooking"
      aria-label={`Guided cooking view for ${meal.title}`}
      className="flex flex-col gap-6 pb-8"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          Back to meals
        </button>

        <div className="flex items-center gap-2">
          {supportsWakeLock && (
            <button
              type="button"
              onClick={() => void toggleWakeLock()}
              aria-pressed={wakeLockActive}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                wakeLockActive
                  ? 'border-accent bg-accent-tint text-accent'
                  : 'border-line bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              <SunMedium className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {wakeLockActive ? 'Screen on' : 'Keep awake'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleFavorite(meal)}
            aria-pressed={isFavorite}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              isFavorite
                ? 'border-accent bg-accent-tint text-accent'
                : 'border-line bg-surface text-ink hover:bg-surface-subtle'
            }`}
          >
            <Bookmark
              className="h-3.5 w-3.5 shrink-0"
              fill={isFavorite ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
            {isFavorite ? 'Saved' : 'Save'}
          </button>
        </div>
      </div>

      {/* Meal Title & Optional Editorial Banner */}
      <div className="space-y-4">
        {meal.imageUrl && (
          <div className="relative h-44 w-full overflow-hidden rounded-3xl bg-surface-subtle sm:h-56">
            <img
              src={meal.imageUrl}
              alt={meal.title}
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
          </div>
        )}

        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl [text-wrap:balance]">
            {meal.title}
          </h1>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted tabular-nums">
              <span className="inline-flex items-center gap-1 font-medium text-accent">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {meal.totalMinutes} min total
              </span>
              <span aria-hidden="true" className="opacity-40">
                ·
              </span>
              <span>
                {meal.prepMinutes} prep + {meal.cookMinutes} cook
              </span>
              <span aria-hidden="true" className="opacity-40">
                ·
              </span>
              <span>{meal.cookware}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-ink-subtle">Servings</span>
              <div className="flex items-center gap-0.5 rounded-xl bg-surface-subtle p-0.5">
                {SERVING_OPTIONS.map((count) => {
                  const active = targetServings === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTargetServings(count)}
                      className={`min-h-[40px] min-w-[40px] rounded-lg px-2 text-xs font-medium tabular-nums transition-colors sm:min-h-[34px] sm:min-w-[34px] ${
                        active
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {count}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {isScaled && (
            <p className="mt-2.5 text-xs text-ink-muted tabular-nums">
              Scaled to <span className="font-semibold text-ink">{targetServings}</span>{' '}
              {targetServings === 1 ? 'serving' : 'servings'} ({scaleFactor}× from {baseServings}) —
              adjust pan size and seasoning slightly to taste.
            </p>
          )}

          {/* Safety banner */}
          <div
            className={`mt-4 flex items-start gap-2.5 rounded-2xl px-4 py-3 text-xs leading-relaxed ${
              hasSafety
                ? 'bg-warn-tint text-warn'
                : 'bg-surface-subtle/75 text-ink-muted'
            }`}
          >
            {hasSafety ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" aria-hidden="true" />
            )}
            <div className="space-y-0.5">
              {hasSafety && (
                <p className="font-semibold">
                  {[
                    meal.isRawProtein ? 'Raw protein alert' : '',
                    meal.allergens.length > 0
                      ? `Allergens: ${meal.allergens.map(formatAllergen).join(', ')}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              <p>{meal.donenessNote}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,0.85fr)] lg:items-start">
        <div className="flex flex-col gap-4">
          {isDone ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-accent/30 bg-accent-tint px-6 py-14 text-center">
              <CheckCircle2 className="h-12 w-12 text-accent" aria-hidden="true" />
              <h2 className="font-display text-3xl font-bold text-ink">Meal ready to serve</h2>
              <p className="max-w-sm text-sm leading-relaxed text-ink-muted">
                Double-check doneness before eating and let hot pans cool safely.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsDone(false);
                    onChangeStep(0);
                  }}
                  className="min-h-[48px] rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle whitespace-nowrap"
                >
                  Start over
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[48px] rounded-xl bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap"
                >
                  Back to meals
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`flex flex-col gap-6 rounded-3xl border p-6 transition-colors sm:p-8 ${
                timerFinishedFlash
                  ? 'border-accent bg-accent-tint/60'
                  : 'border-line bg-surface'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-ink-muted tabular-nums">
                  <span className="font-mono uppercase tracking-wider text-accent">
                    Step {safeStepIndex + 1} / {meal.steps.length}
                  </span>
                  <span>{progressPct}% complete</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                  <div
                    className="h-full bg-accent transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div>
                <h2 className="font-display text-2xl font-bold leading-snug text-ink sm:text-3xl">
                  {activeStep.title}
                </h2>
                <p className="mt-4 text-lg leading-relaxed text-ink sm:text-[19px]">
                  {activeStep.instruction}
                </p>
                {activeStep.tip && (
                  <p className="mt-4 rounded-xl bg-canvas px-4 py-3 text-sm leading-relaxed text-ink-muted">
                    <span className="font-semibold text-ink">Tip:</span> {activeStep.tip}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 border-t border-line-soft pt-5">
                <div
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 transition-colors ${
                    timerFinishedFlash
                      ? 'border-accent bg-accent-tint'
                      : 'border-line bg-canvas'
                  }`}
                >
                  {timerFinishedFlash && (
                    <Bell className="h-4 w-4 text-accent" aria-hidden="true" />
                  )}
                  <span className="min-w-[56px] px-1.5 text-center font-mono text-base font-semibold text-ink tabular-nums">
                    {timerRemaining === 0 ? 'Done' : formatTimerSeconds(timerRemaining)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerFinishedFlash(false);
                      if (timerRemaining === 0) {
                        setTimerRemaining(initialSeconds);
                        setTimerRunning(true);
                      } else {
                        setTimerRunning((prev) => !prev);
                      }
                    }}
                    aria-label={timerRunning ? 'Pause timer' : 'Start step timer'}
                    className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg bg-surface text-ink shadow-xs transition-colors hover:bg-surface-subtle"
                  >
                    {timerRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerFinishedFlash(false);
                      setTimerRemaining(initialSeconds);
                    }}
                    aria-label="Reset timer"
                    className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg text-ink-subtle transition-colors hover:bg-surface hover:text-ink"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>

                {canSpeak && (
                  <button
                    type="button"
                    onClick={toggleSpeakStep}
                    className={`inline-flex min-h-[50px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      isSpeaking
                        ? 'border-accent bg-accent-tint text-accent'
                        : 'border-line bg-canvas text-ink hover:bg-surface-subtle'
                    }`}
                  >
                    {isSpeaking ? (
                      <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    {isSpeaking ? 'Stop reading' : 'Read aloud'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={safeStepIndex === 0}
                  onClick={() => onChangeStep(safeStepIndex - 1)}
                  className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-line bg-canvas px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle active:scale-[0.98] disabled:opacity-40 whitespace-nowrap"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isLastStep) {
                      setIsDone(true);
                    } else {
                      onChangeStep(safeStepIndex + 1);
                    }
                  }}
                  className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-accent px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-accent-hover active:scale-[0.98] whitespace-nowrap"
                >
                  {isLastStep ? 'Finish meal' : 'Next step'}
                  {isLastStep ? (
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="hidden text-center text-[11px] text-ink-subtle lg:block">
                Tip: use ← and → arrow keys to move between steps.
              </p>
            </div>
          )}
        </div>

        {/* Right rail: Ingredients checklist + All steps overview */}
        <aside className="flex flex-col gap-6 rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Ingredients to grab</h3>
              <span className="text-xs text-ink-subtle tabular-nums">For {targetServings}</span>
            </div>
            <ul className="mt-2 divide-y divide-line-soft">
              {meal.usedIngredients.map((item) => {
                const checked = Boolean(checkedIngredients[item]);
                const displayText = scaleQuantityText(item, baseServings, targetServings);
                return (
                  <li key={`have-${item}`}>
                    <button
                      type="button"
                      onClick={() => toggleIngredient(item)}
                      className="flex min-h-[44px] w-full items-center gap-3 py-2 text-left text-sm transition-colors hover:text-accent"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          checked
                            ? 'border-accent bg-accent text-white'
                            : 'border-line bg-canvas'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      </span>
                      <span className={checked ? 'text-ink-subtle line-through' : 'text-ink'}>
                        {displayText}
                      </span>
                    </button>
                  </li>
                );
              })}

              {meal.missingPantryStaples.map((staple) => {
                const key = `staple-${staple}`;
                const checked = Boolean(checkedIngredients[key]);
                const displayText = scaleQuantityText(staple, baseServings, targetServings);
                return (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => toggleIngredient(key)}
                      className="flex min-h-[44px] w-full items-center gap-3 py-2 text-left text-sm transition-colors hover:text-accent"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          checked
                            ? 'border-accent bg-accent text-white'
                            : 'border-line bg-canvas'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      </span>
                      <span
                        className={checked ? 'text-ink-subtle line-through' : 'text-ink-muted'}
                      >
                        {displayText}
                        <span className="ml-1.5 text-xs text-ink-subtle">· pantry staple</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="border-t border-line-soft pt-4">
            <h3 className="text-sm font-semibold text-ink">All steps</h3>
            <ol className="mt-2 space-y-1">
              {meal.steps.map((step, idx) => {
                const isCurrent = idx === safeStepIndex && !isDone;
                const isCompleted = isDone || idx < safeStepIndex;
                return (
                  <li key={`${meal.id}-step-${idx}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setIsDone(false);
                        onChangeStep(idx);
                      }}
                      className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                        isCurrent
                          ? 'bg-accent-tint font-medium text-ink'
                          : 'text-ink-muted hover:bg-surface-subtle'
                      }`}
                    >
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          isCompleted || isCurrent ? 'font-medium text-accent' : 'text-ink-subtle'
                        }`}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{step.title}</span>
                      <span className="font-mono text-xs text-ink-subtle tabular-nums">
                        {formatTimerSeconds(step.durationSeconds)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </aside>
      </div>
    </section>
  );
}
