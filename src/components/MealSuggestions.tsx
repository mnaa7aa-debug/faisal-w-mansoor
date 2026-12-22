import {
  AlertTriangle,
  Bookmark,
  Clock,
  Plus,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  ALL_ALLERGENS,
  ALL_DIETARY_PREFERENCES,
  DEFAULT_PANTRY_STAPLES,
  SERVING_OPTIONS,
  type AllergenType,
  type DietaryPreference,
  type FridgeScanResult,
  type MealPreferences,
  type MealSuggestion,
} from '../types/fridge';
import { getMealFavoriteKey } from '../utils/storage';

interface MealSuggestionsProps {
  activeScan: FridgeScanResult | null;
  isScanning: boolean;
  isGeneratingMeals: boolean;
  mealsError: string | null;
  selectedRecipeId: string | null;
  currentStepIndex: number;
  preferences: MealPreferences;
  preferencesDirty: boolean;
  ingredientsDirty: boolean;
  favoriteMeals: MealSuggestion[];
  priorityCount: number;
  onChangePreferences: (next: MealPreferences) => void;
  onGenerateMeals: (options?: { keepAvoid?: boolean }) => void;
  onSelectMeal: (meal: MealSuggestion) => void;
  onToggleFavorite: (meal: MealSuggestion) => void;
  onDismissError: () => void;
}

function formatAllergen(allergen: string): string {
  return allergen.charAt(0).toUpperCase() + allergen.slice(1);
}

export function MealSuggestions({
  activeScan,
  isScanning,
  isGeneratingMeals,
  mealsError,
  selectedRecipeId,
  currentStepIndex,
  preferences,
  preferencesDirty,
  ingredientsDirty,
  favoriteMeals,
  priorityCount,
  onChangePreferences,
  onGenerateMeals,
  onSelectMeal,
  onToggleFavorite,
  onDismissError,
}: MealSuggestionsProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [customStaple, setCustomStaple] = useState('');

  const meals = activeScan?.meals || [];
  const hasIngredients = Boolean(activeScan && activeScan.ingredients.length > 0);
  const isBusy = isScanning || isGeneratingMeals;

  const favoriteKeys = new Set(favoriteMeals.map((m) => getMealFavoriteKey(m)));

  const toggleDietary = (pref: DietaryPreference) => {
    const next = preferences.dietaryFilters.includes(pref)
      ? preferences.dietaryFilters.filter((d) => d !== pref)
      : [...preferences.dietaryFilters, pref];
    onChangePreferences({ ...preferences, dietaryFilters: next });
  };

  const toggleAllergen = (allergen: AllergenType) => {
    const next = preferences.excludedAllergens.includes(allergen)
      ? preferences.excludedAllergens.filter((a) => a !== allergen)
      : [...preferences.excludedAllergens, allergen];
    onChangePreferences({ ...preferences, excludedAllergens: next });
  };

  const toggleStaple = (staple: string) => {
    const exists = preferences.pantryStaples.some(
      (s) => s.toLowerCase() === staple.toLowerCase()
    );
    const next = exists
      ? preferences.pantryStaples.filter((s) => s.toLowerCase() !== staple.toLowerCase())
      : [...preferences.pantryStaples, staple].slice(0, 16);
    onChangePreferences({ ...preferences, pantryStaples: next });
  };

  const handleAddCustomStaple = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customStaple.trim().slice(0, 32);
    if (!trimmed) return;
    if (!preferences.pantryStaples.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      onChangePreferences({
        ...preferences,
        pantryStaples: [...preferences.pantryStaples, trimmed].slice(0, 16),
      });
    }
    setCustomStaple('');
  };

  const allStaplesToDisplay = [
    ...DEFAULT_PANTRY_STAPLES,
    ...preferences.pantryStaples.filter(
      (s) => !DEFAULT_PANTRY_STAPLES.some((d) => d.toLowerCase() === s.toLowerCase())
    ),
  ];

  const activeFilterCount =
    preferences.dietaryFilters.length + preferences.excludedAllergens.length;

  const summaryParts = [
    ...preferences.dietaryFilters.map(
      (id) => ALL_DIETARY_PREFERENCES.find((p) => p.id === id)?.label || id
    ),
    ...preferences.excludedAllergens.map((a) => `No ${a}`),
    priorityCount > 0 ? `${priorityCount} use-first` : '',
    preferences.pantryStaples.length > 0
      ? `${preferences.pantryStaples.length} pantry`
      : 'No pantry set',
  ].filter(Boolean);

  return (
    <section
      id="meals"
      aria-label="Under-20-minute meal suggestions"
      className="flex flex-col gap-5 border-t border-line pt-8"
    >
      {/* Editorial Heading */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-accent">
            Under 20 minutes
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-[32px] sm:leading-tight [text-wrap:balance]">
            What you can cook
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Fast meals built directly from your open fridge and pantry staples.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            aria-expanded={filtersOpen}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              filtersOpen || activeFilterCount > 0
                ? 'border-accent bg-accent-tint text-ink'
                : 'border-line bg-surface text-ink hover:bg-surface-subtle'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Filters &amp; pantry
            {activeFilterCount > 0 && (
              <span className="font-mono text-accent tabular-nums">({activeFilterCount})</span>
            )}
          </button>

          {hasIngredients && (
            <button
              type="button"
              onClick={() => onGenerateMeals({ keepAvoid: !(preferencesDirty || ingredientsDirty) })}
              disabled={isBusy}
              className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition-colors active:scale-[0.98] disabled:opacity-50 whitespace-nowrap ${
                preferencesDirty || ingredientsDirty
                  ? 'bg-accent text-white hover:bg-accent-hover'
                  : 'border border-line bg-surface text-ink hover:bg-surface-subtle'
              }`}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 ${isGeneratingMeals ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isGeneratingMeals
                ? 'Finding meals...'
                : preferencesDirty || ingredientsDirty
                  ? 'Apply & refresh'
                  : meals.length > 0
                    ? 'New meal ideas'
                    : 'Find meals'}
            </button>
          )}
        </div>
      </div>

      {/* Hairline summary & servings bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line-soft py-2.5 text-xs text-ink-muted">
        <p className="min-w-0 truncate">{summaryParts.join(' · ')}</p>

        <div className="flex shrink-0 items-center gap-2">
          <span className="text-ink-subtle">Servings</span>
          <div className="flex items-center gap-0.5 rounded-xl bg-surface-subtle p-0.5">
            {SERVING_OPTIONS.map((count) => {
              const active = preferences.servings === count;
              return (
                <button
                  key={count}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangePreferences({ ...preferences, servings: count })}
                  className={`min-h-[38px] min-w-[38px] rounded-lg px-2 text-xs font-medium tabular-nums transition-colors sm:min-h-[32px] sm:min-w-[32px] ${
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

      {/* Expandable Preferences & Pantry Panel */}
      {filtersOpen && (
        <div className="space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink">Tailor your meal suggestions</p>
            <button
              type="button"
              onClick={() => setFiltersOpen(false)}
              aria-label="Close filters and pantry"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-ink-subtle hover:bg-surface-subtle hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-ink-muted">Dietary style</p>
            <div className="flex flex-wrap gap-2">
              {ALL_DIETARY_PREFERENCES.map((opt) => {
                const active = preferences.dietaryFilters.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleDietary(opt.id)}
                    className={`min-h-[44px] rounded-xl px-3.5 text-xs font-medium transition-colors whitespace-nowrap sm:min-h-[38px] ${
                      active
                        ? 'bg-accent text-white'
                        : 'border border-line bg-canvas text-ink hover:bg-surface-subtle'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-ink-muted">Avoid allergens</p>
            <div className="flex flex-wrap gap-2">
              {ALL_ALLERGENS.map((allergen) => {
                const active = preferences.excludedAllergens.includes(allergen);
                return (
                  <button
                    key={allergen}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleAllergen(allergen)}
                    className={`min-h-[44px] rounded-xl px-3.5 text-xs font-medium transition-colors whitespace-nowrap sm:min-h-[38px] ${
                      active
                        ? 'bg-warn text-white'
                        : 'border border-line bg-canvas text-ink hover:bg-surface-subtle'
                    }`}
                  >
                    No {formatAllergen(allergen).toLowerCase()}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-ink-muted">
              Pantry staples you already keep on hand
            </p>
            <div className="flex flex-wrap gap-2">
              {allStaplesToDisplay.map((staple) => {
                const active = preferences.pantryStaples.some(
                  (s) => s.toLowerCase() === staple.toLowerCase()
                );
                return (
                  <button
                    key={staple}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleStaple(staple)}
                    className={`min-h-[44px] rounded-xl px-3.5 text-xs font-medium transition-colors whitespace-nowrap sm:min-h-[38px] ${
                      active
                        ? 'bg-ink text-canvas'
                        : 'border border-line bg-canvas text-ink-muted hover:bg-surface-subtle hover:text-ink'
                    }`}
                  >
                    {staple}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleAddCustomStaple} className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={customStaple}
                onChange={(e) => setCustomStaple(e.target.value)}
                placeholder="Add another staple (e.g. Pasta, Cumin)"
                aria-label="Add custom pantry staple"
                maxLength={32}
                className="min-h-[44px] flex-1 rounded-xl border border-line bg-canvas px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none sm:max-w-xs"
              />
              <button
                type="submit"
                disabled={!customStaple.trim()}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line bg-canvas px-3.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-45 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
            <button
              type="button"
              onClick={() =>
                onChangePreferences({
                  dietaryFilters: [],
                  excludedAllergens: [],
                  pantryStaples: ['Olive oil', 'Salt & pepper'],
                  servings: 2,
                })
              }
              className="min-h-[40px] text-xs font-medium text-ink-muted underline underline-offset-2 hover:text-ink"
            >
              Reset defaults
            </button>

            {hasIngredients && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setFiltersOpen(false);
                  onGenerateMeals({ keepAvoid: false });
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Apply &amp; update meals
              </button>
            )}
          </div>
        </div>
      )}

      {/* Error banner */}
      {mealsError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl bg-warn-tint px-4 py-3 text-sm text-warn"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="leading-snug">{mealsError}</p>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="shrink-0 text-xs font-medium underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Body states */}
      {isBusy ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3" aria-hidden="true">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col gap-3 overflow-hidden rounded-2xl border border-line bg-surface animate-pulse"
            >
              <div className="aspect-[16/9] w-full bg-surface-subtle" />
              <div className="space-y-3 p-5">
                <div className="h-5 w-3/4 rounded bg-surface-subtle" />
                <div className="h-3 w-1/2 rounded bg-surface-subtle" />
                <div className="h-10 w-full rounded bg-surface-subtle" />
                <div className="h-11 w-full rounded-xl bg-surface-subtle" />
              </div>
            </div>
          ))}
        </div>
      ) : !hasIngredients && activeScan?.status === 'retake' ? (
        <div className="rounded-2xl bg-surface-subtle/70 px-5 py-10 text-center">
          <UtensilsCrossed className="mx-auto h-6 w-6 text-ink-subtle" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-ink">
            Meal ideas appear after a clear fridge scan
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Retake the photo below or add ingredients manually so FridgeSnap knows what to cook with.
          </p>
        </div>
      ) : meals.length === 0 ? (
        <div className="rounded-2xl bg-surface-subtle/70 px-5 py-10 text-center">
          <p className="text-sm font-medium text-ink">No recipes generated for this list yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Tap below to get 3 fast ideas using your current ingredients and filters.
          </p>
          {hasIngredients && (
            <button
              type="button"
              onClick={() => onGenerateMeals({ keepAvoid: false })}
              className="mt-4 min-h-[44px] rounded-xl bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap"
            >
              Suggest meals
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {meals.map((meal, idx) => {
            const isSelected = meal.id === selectedRecipeId;
            const isSaved = favoriteKeys.has(getMealFavoriteKey(meal));
            const hasSafety = meal.isRawProtein || meal.allergens.length > 0;
            const stepCount = meal.steps.length;
            const resumeLabel =
              isSelected && currentStepIndex > 0 && currentStepIndex < stepCount
                ? `Continue step ${currentStepIndex + 1}`
                : isSelected
                  ? 'Open cooking guide'
                  : 'Cook this meal';

            return (
              <article
                key={meal.id}
                className={`group flex flex-col overflow-hidden rounded-2xl border bg-surface transition-all ${
                  isSelected
                    ? 'border-accent ring-1 ring-accent/40'
                    : 'border-line hover:border-accent/50'
                }`}
              >
                {/* Meal visual header (editorial photo on starter meals, warm typographic band on generated meals) */}
                {meal.imageUrl ? (
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-surface-subtle">
                    <img
                      src={meal.imageUrl}
                      alt={meal.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                    <span className="absolute bottom-2.5 left-3 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-sm tabular-nums">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {meal.totalMinutes} min
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between border-b border-line-soft bg-gradient-to-r from-accent-tint/85 via-canvas to-surface-subtle/60 px-5 py-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent tabular-nums">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {meal.totalMinutes} min total
                    </span>
                    <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
                      0{idx + 1} · {meal.cookware}
                    </span>
                  </div>
                )}

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-lg font-bold leading-snug text-ink">
                        {meal.title}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(meal)}
                        aria-pressed={isSaved}
                        aria-label={
                          isSaved
                            ? `Remove ${meal.title} from favorites`
                            : `Save ${meal.title} to favorites`
                        }
                        className={`-mr-1 -mt-1 flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl transition-colors ${
                          isSaved
                            ? 'bg-accent-tint text-accent'
                            : 'text-ink-subtle hover:bg-surface-subtle hover:text-ink'
                        }`}
                      >
                        <Bookmark
                          className="h-4 w-4"
                          fill={isSaved ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                      </button>
                    </div>

                    {meal.description && (
                      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                        {meal.description}
                      </p>
                    )}

                    <div className="mt-4 space-y-1.5 border-t border-line-soft pt-3 text-xs leading-relaxed text-ink-muted">
                      <p>
                        <span className="font-medium text-ink">From your fridge:</span>{' '}
                        {meal.usedIngredients.join(', ')}
                      </p>
                      {meal.missingPantryStaples.length > 0 && (
                        <p>
                          <span className="font-medium text-ink">Missing staples:</span>{' '}
                          {meal.missingPantryStaples.join(', ')}
                        </p>
                      )}
                      <p className="text-ink-subtle tabular-nums">
                        {meal.prepMinutes} prep + {meal.cookMinutes} cook
                        <span className="mx-1.5 opacity-50" aria-hidden="true">
                          ·
                        </span>
                        {meal.servings} {meal.servings === 1 ? 'serving' : 'servings'}
                        <span className="mx-1.5 opacity-50" aria-hidden="true">
                          ·
                        </span>
                        {stepCount} steps
                      </p>
                    </div>

                    {hasSafety && (
                      <div className="mt-3 flex items-start gap-1.5 text-xs leading-snug text-warn">
                        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {[
                            meal.isRawProtein ? 'Raw protein · Cook fully' : '',
                            meal.allergens.length > 0
                              ? `Allergens: ${meal.allergens.map(formatAllergen).join(', ')}`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectMeal(meal)}
                    className={`mt-5 flex min-h-[48px] w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium transition-colors active:scale-[0.98] whitespace-nowrap ${
                      isSelected
                        ? 'bg-ink text-canvas hover:opacity-90'
                        : 'bg-accent text-white hover:bg-accent-hover'
                    }`}
                  >
                    {resumeLabel}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
