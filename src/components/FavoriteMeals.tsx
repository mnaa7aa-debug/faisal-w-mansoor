import { BookmarkX, Clock, ShieldAlert } from 'lucide-react';
import type { MealSuggestion } from '../types/fridge';

interface FavoriteMealsProps {
  favorites: MealSuggestion[];
  selectedRecipeId: string | null;
  onSelectMeal: (meal: MealSuggestion) => void;
  onRemoveFavorite: (meal: MealSuggestion) => void;
}

function formatAllergen(allergen: string): string {
  return allergen.charAt(0).toUpperCase() + allergen.slice(1);
}

export function FavoriteMeals({
  favorites,
  selectedRecipeId,
  onSelectMeal,
  onRemoveFavorite,
}: FavoriteMealsProps) {
  if (favorites.length === 0) return null;

  return (
    <section
      id="favorites"
      aria-label="Saved favorite meals"
      className="border-t border-line pt-8"
    >
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-subtle">
            Bookmarks
          </p>
          <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
            Saved favorites
          </h2>
          <p className="mt-0.5 text-sm text-ink-muted">
            Quick meals you bookmarked — ready to reopen in one tap.
          </p>
        </div>
        <span className="text-xs font-medium text-ink-subtle tabular-nums">
          {favorites.length} saved
        </span>
      </div>

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {favorites.map((meal) => {
          const isSelected = meal.id === selectedRecipeId;
          const hasSafety = meal.isRawProtein || meal.allergens.length > 0;
          return (
            <li
              key={meal.id}
              className={`flex flex-col overflow-hidden rounded-2xl border bg-surface transition-colors ${
                isSelected ? 'border-accent ring-1 ring-accent/40' : 'border-line hover:border-accent/50'
              }`}
            >
              {meal.imageUrl && (
                <div className="aspect-[16/8] w-full overflow-hidden bg-surface-subtle">
                  <img
                    src={meal.imageUrl}
                    alt={meal.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}

              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-accent tabular-nums">
                      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{meal.totalMinutes} min</span>
                      <span className="opacity-40" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-normal text-ink-muted">{meal.steps.length} steps</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-base font-bold leading-snug text-ink">
                      {meal.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveFavorite(meal)}
                    aria-label={`Remove ${meal.title} from favorites`}
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-ink-subtle transition-colors hover:bg-warn-tint hover:text-warn"
                  >
                    <BookmarkX className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {hasSafety && (
                  <div className="mt-2 flex items-start gap-1.5 text-xs text-warn">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {[
                        meal.isRawProtein ? 'Raw protein' : '',
                        meal.allergens.length > 0
                          ? meal.allergens.map(formatAllergen).join(', ')
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onSelectMeal(meal)}
                  className="mt-4 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
                >
                  Open recipe
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
