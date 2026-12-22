import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ALL_ALLERGENS,
  type AllergenType,
  type ConfidenceLevel,
  type DetectedIngredient,
  type FridgeScanResult,
  type IngredientCategory,
} from '../types/fridge';

interface IngredientListProps {
  activeScan: FridgeScanResult | null;
  isScanning: boolean;
  isGeneratingMeals: boolean;
  ingredientsDirty: boolean;
  onStartScan: () => void;
  onAddIngredient: (input: {
    name: string;
    quantityHint: string;
    category: IngredientCategory;
    isRawProtein: boolean;
    allergens: AllergenType[];
  }) => void;
  onUpdateIngredient: (
    ingredientId: string,
    patch: Partial<
      Pick<
        DetectedIngredient,
        'name' | 'quantityHint' | 'category' | 'isRawProtein' | 'allergens' | 'useFirst'
      >
    >
  ) => void;
  onToggleUseFirst: (ingredientId: string) => void;
  onRemoveIngredient: (ingredientId: string) => void;
  onRefreshMeals: () => void;
}

const FILTER_CATEGORIES: Array<'All' | IngredientCategory> = [
  'All',
  'Produce',
  'Protein',
  'Dairy',
  'Sauces & Condiments',
  'Leftovers',
  'Grains & Bread',
  'Other',
];

const EDIT_CATEGORIES: IngredientCategory[] = [
  'Produce',
  'Protein',
  'Dairy',
  'Sauces & Condiments',
  'Leftovers',
  'Grains & Bread',
  'Other',
];

const SHORT_CATEGORY_LABEL: Record<'All' | IngredientCategory, string> = {
  All: 'All',
  Produce: 'Produce',
  Protein: 'Protein',
  Dairy: 'Dairy',
  'Sauces & Condiments': 'Sauces',
  Leftovers: 'Leftovers',
  'Grains & Bread': 'Grains',
  Other: 'Other',
};

function confidenceTextClass(level: ConfidenceLevel): string {
  if (level === 'High') return 'text-accent';
  if (level === 'Medium') return 'text-caution';
  return 'text-warn';
}

function formatAllergen(allergen: string): string {
  return allergen.charAt(0).toUpperCase() + allergen.slice(1);
}

interface DraftIngredient {
  name: string;
  quantityHint: string;
  category: IngredientCategory;
  isRawProtein: boolean;
  allergens: AllergenType[];
}

const EMPTY_DRAFT: DraftIngredient = {
  name: '',
  quantityHint: '',
  category: 'Produce',
  isRawProtein: false,
  allergens: [],
};

export function IngredientList({
  activeScan,
  isScanning,
  isGeneratingMeals,
  ingredientsDirty,
  onStartScan,
  onAddIngredient,
  onUpdateIngredient,
  onToggleUseFirst,
  onRemoveIngredient,
  onRefreshMeals,
}: IngredientListProps) {
  const [selectedCategory, setSelectedCategory] = useState<'All' | IngredientCategory>('All');
  const [confidenceFilter, setConfidenceFilter] = useState<'All' | 'High' | 'Review'>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [isAdding, setIsAdding] = useState(false);
  const [addDraft, setAddDraft] = useState<DraftIngredient>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<DraftIngredient>(EMPTY_DRAFT);

  const ingredients = activeScan?.ingredients ?? [];

  const availableCategories = useMemo(() => {
    const present = new Set<IngredientCategory>(ingredients.map((item) => item.category));
    return FILTER_CATEGORIES.filter((cat) => cat === 'All' || present.has(cat));
  }, [ingredients]);

  const effectiveCategory = availableCategories.includes(selectedCategory)
    ? selectedCategory
    : 'All';

  const stats = useMemo(() => {
    const high = ingredients.filter((i) => i.confidence === 'High').length;
    const medium = ingredients.filter((i) => i.confidence === 'Medium').length;
    const low = ingredients.filter((i) => i.confidence === 'Low').length;
    const allergenItems = ingredients.filter((i) => i.allergens.length > 0).length;
    const rawItems = ingredients.filter((i) => i.isRawProtein).length;
    const useFirstCount = ingredients.filter((i) => i.useFirst).length;
    return { total: ingredients.length, high, medium, low, allergenItems, rawItems, useFirstCount };
  }, [ingredients]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = ingredients.filter((item) => {
      if (effectiveCategory !== 'All' && item.category !== effectiveCategory) return false;
      if (confidenceFilter === 'High' && item.confidence !== 'High') return false;
      if (confidenceFilter === 'Review' && item.confidence === 'High') return false;
      if (q) {
        const hay = `${item.name} ${item.category} ${item.shelfLocation} ${item.allergens.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // Sort starred "use first" items to the top
    return [...list].sort((a, b) => Number(Boolean(b.useFirst)) - Number(Boolean(a.useFirst)));
  }, [ingredients, effectiveCategory, confidenceFilter, searchQuery]);

  const hasSafetyItems = stats.allergenItems > 0 || stats.rawItems > 0;

  const toggleDraftAllergen = (
    setter: React.Dispatch<React.SetStateAction<DraftIngredient>>,
    allergen: AllergenType
  ) => {
    setter((prev) => ({
      ...prev,
      allergens: prev.allergens.includes(allergen)
        ? prev.allergens.filter((a) => a !== allergen)
        : [...prev.allergens, allergen],
    }));
  };

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = addDraft.name.trim();
    if (!trimmed) return;
    onAddIngredient({
      name: trimmed.slice(0, 60),
      quantityHint: addDraft.quantityHint.trim().slice(0, 32),
      category: addDraft.category,
      isRawProtein: addDraft.isRawProtein,
      allergens: addDraft.allergens,
    });
    setAddDraft(EMPTY_DRAFT);
    setIsAdding(false);
  };

  const startEditing = (item: DetectedIngredient) => {
    setIsAdding(false);
    setEditingId(item.id);
    setEditDraft({
      name: item.name,
      quantityHint: item.quantityHint,
      category: item.category,
      isRawProtein: item.isRawProtein,
      allergens: [...item.allergens],
    });
  };

  const handleSubmitEdit = (e: React.FormEvent, ingredientId: string) => {
    e.preventDefault();
    const trimmed = editDraft.name.trim();
    if (!trimmed) return;
    onUpdateIngredient(ingredientId, {
      name: trimmed.slice(0, 60),
      quantityHint: editDraft.quantityHint.trim().slice(0, 32),
      category: editDraft.category,
      isRawProtein: editDraft.isRawProtein,
      allergens: editDraft.allergens,
    });
    setEditingId(null);
  };

  return (
    <section
      id="ingredients"
      aria-label="Detected ingredients"
      className="flex flex-col overflow-hidden rounded-3xl border border-line bg-surface"
    >
      {/* Header & Metrics */}
      <div className="border-b border-line-soft px-5 pb-4 pt-5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Your ingredients
            </h2>
            {activeScan && !isScanning && activeScan.status === 'ok' && (
              <p className="mt-0.5 text-xs text-ink-subtle tabular-nums">
                {activeScan.isPreloaded
                  ? 'Preloaded example · Star expiring items to use first'
                  : `Scanned in ${(activeScan.latencyMs / 1000).toFixed(1)}s`}
              </p>
            )}
          </div>

          {!isScanning && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setIsAdding((prev) => !prev);
              }}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap sm:min-h-[38px] ${
                isAdding
                  ? 'border-ink bg-ink text-canvas'
                  : 'border-line bg-canvas text-ink hover:bg-surface-subtle'
              }`}
            >
              {isAdding ? (
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isAdding ? 'Cancel' : 'Add item'}
            </button>
          )}
        </div>

        {/* Add item inline form */}
        {isAdding && !isScanning && (
          <form
            onSubmit={handleSubmitAdd}
            className="mt-4 space-y-3 rounded-2xl border border-line bg-canvas p-4"
          >
            <p className="text-xs font-semibold text-ink">Add a missed ingredient</p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)]">
              <input
                type="text"
                required
                autoFocus
                value={addDraft.name}
                onChange={(e) => setAddDraft((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g. Garlic, Chicken breast, Pasta"
                aria-label="Ingredient name"
                maxLength={60}
                className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
              <input
                type="text"
                value={addDraft.quantityHint}
                onChange={(e) => setAddDraft((prev) => ({ ...prev, quantityHint: e.target.value }))}
                placeholder="Qty (optional)"
                aria-label="Ingredient quantity"
                maxLength={32}
                className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={addDraft.category}
                onChange={(e) =>
                  setAddDraft((prev) => ({
                    ...prev,
                    category: e.target.value as IngredientCategory,
                  }))
                }
                aria-label="Ingredient category"
                className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink focus:border-accent focus:outline-none"
              >
                {EDIT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={addDraft.isRawProtein}
                  onChange={(e) =>
                    setAddDraft((prev) => ({ ...prev, isRawProtein: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[var(--fs-warn)]"
                />
                Raw meat/fish
              </label>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-ink-muted">Allergens (optional)</p>
              <div className="flex flex-wrap gap-1.5">
                {ALL_ALLERGENS.map((allergen) => {
                  const active = addDraft.allergens.includes(allergen);
                  return (
                    <button
                      key={allergen}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleDraftAllergen(setAddDraft, allergen)}
                      className={`min-h-[38px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-warn text-white'
                          : 'border border-line bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      {formatAllergen(allergen)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setAddDraft(EMPTY_DRAFT);
                  setIsAdding(false);
                }}
                className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-ink-muted hover:bg-surface-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!addDraft.name.trim()}
                className="min-h-[44px] rounded-xl bg-accent px-4 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-45"
              >
                Save item
              </button>
            </div>
          </form>
        )}

        {/* Sync banner after edits or priority stars */}
        {ingredientsDirty && !isScanning && ingredients.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-accent-tint px-4 py-3 text-xs text-ink">
            <span>You updated your ingredients or priorities. Refresh meals to match.</span>
            <button
              type="button"
              disabled={isGeneratingMeals}
              onClick={onRefreshMeals}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isGeneratingMeals ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isGeneratingMeals ? 'Updating...' : 'Update meals'}
            </button>
          </div>
        )}

        {isScanning ? (
          <p className="mt-1.5 text-sm text-ink-muted">
            Checking your fridge photo for ingredients and food-safety cues...
          </p>
        ) : ingredients.length > 0 ? (
          <>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted tabular-nums">
              <span className="font-medium text-ink">
                {stats.total} {stats.total === 1 ? 'item' : 'items'}
              </span>
              <span aria-hidden="true" className="opacity-40">
                ·
              </span>
              <span>{stats.high} high confidence</span>
              {stats.useFirstCount > 0 && (
                <>
                  <span aria-hidden="true" className="opacity-40">
                    ·
                  </span>
                  <span className="font-medium text-caution">
                    {stats.useFirstCount} use first
                  </span>
                </>
              )}
              {hasSafetyItems && (
                <>
                  <span aria-hidden="true" className="opacity-40">
                    ·
                  </span>
                  <span className="text-warn">
                    {stats.rawItems > 0
                      ? `${stats.rawItems} raw protein`
                      : `${stats.allergenItems} allergen notes`}
                  </span>
                </>
              )}
            </div>

            {stats.total > 0 && (
              <div
                className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle"
                role="img"
                aria-label={`${stats.high} high, ${stats.medium} medium, and ${stats.low} low confidence ingredients`}
              >
                <div
                  className="bg-accent transition-all duration-200"
                  style={{ width: `${(stats.high / stats.total) * 100}%` }}
                />
                <div
                  className="bg-caution transition-all duration-200"
                  style={{ width: `${(stats.medium / stats.total) * 100}%` }}
                />
                <div
                  className="bg-warn transition-all duration-200"
                  style={{ width: `${(stats.low / stats.total) * 100}%` }}
                />
              </div>
            )}

            {activeScan?.summary && (
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">{activeScan.summary}</p>
            )}
          </>
        ) : (
          <p className="mt-1.5 text-sm text-ink-muted">
            Retake the photo or add items manually above to start cooking.
          </p>
        )}
      </div>

      {/* Filters */}
      {!isScanning && ingredients.length > 0 && (
        <div className="flex flex-col gap-3 border-b border-line-soft px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {availableCategories.map((cat) => {
              const active = effectiveCategory === cat;
              const count =
                cat === 'All'
                  ? ingredients.length
                  : ingredients.filter((i) => i.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[44px] shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums sm:min-h-[38px] ${
                    active
                      ? 'bg-ink text-canvas'
                      : 'bg-surface-subtle text-ink-muted hover:text-ink'
                  }`}
                >
                  {SHORT_CATEGORY_LABEL[cat]} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter detected items..."
                aria-label="Filter detected ingredients"
                className="min-h-[44px] w-full rounded-xl border border-line bg-canvas pl-9 pr-8 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:bg-surface focus:outline-none sm:min-h-[40px]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter text"
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-ink-subtle hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-surface-subtle p-1">
              {(
                [
                  { id: 'All', label: 'All' },
                  { id: 'High', label: 'High' },
                  { id: 'Review', label: 'Check' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setConfidenceFilter(opt.id)}
                  className={`min-h-[44px] flex-1 rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap sm:min-h-[34px] sm:flex-none ${
                    confidenceFilter === opt.id
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Ingredient Rows */}
      <div className="flex-1">
        {isScanning ? (
          <div className="divide-y divide-line-soft px-5 sm:px-6" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 py-4 animate-pulse">
                <div className="space-y-2">
                  <div className="h-4 w-40 rounded bg-surface-subtle" />
                  <div className="h-3 w-56 rounded bg-surface-subtle" />
                </div>
                <div className="h-4 w-16 rounded bg-surface-subtle" />
              </div>
            ))}
          </div>
        ) : ingredients.length === 0 && activeScan?.status === 'retake' ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <AlertTriangle className="h-7 w-7 text-warn" aria-hidden="true" />
            <p className="text-sm font-semibold text-ink">No ingredients listed from this photo</p>
            <p className="max-w-sm text-sm leading-relaxed text-ink-muted">
              {activeScan.retakeMessage ||
                'Try retaking the photo with better light and a steadier angle.'}
            </p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onStartScan}
                className="min-h-[44px] rounded-xl bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap"
              >
                Take a new photo
              </button>
              <button
                type="button"
                onClick={() => setIsAdding(true)}
                className="min-h-[44px] rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle whitespace-nowrap"
              >
                Add items manually
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <p className="text-sm font-medium text-ink">No matching ingredients</p>
            <p className="text-xs text-ink-subtle">
              Try clearing your search or switching back to all categories.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setConfidenceFilter('All');
                setSearchQuery('');
              }}
              className="mt-2 min-h-[44px] rounded-lg bg-surface-subtle px-4 py-2 text-xs font-medium text-ink hover:opacity-90 sm:min-h-[40px]"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-line-soft">
            {filtered.map((item) => {
              const hasSafety = item.isRawProtein || item.allergens.length > 0;
              const isEditing = editingId === item.id;

              if (isEditing) {
                return (
                  <li key={item.id} className="bg-canvas px-5 py-4 sm:px-6">
                    <form onSubmit={(e) => handleSubmitEdit(e, item.id)} className="space-y-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)]">
                        <input
                          type="text"
                          required
                          autoFocus
                          value={editDraft.name}
                          onChange={(e) =>
                            setEditDraft((prev) => ({ ...prev, name: e.target.value }))
                          }
                          aria-label="Edit ingredient name"
                          maxLength={60}
                          className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                        />
                        <input
                          type="text"
                          value={editDraft.quantityHint}
                          onChange={(e) =>
                            setEditDraft((prev) => ({ ...prev, quantityHint: e.target.value }))
                          }
                          placeholder="Qty (optional)"
                          aria-label="Edit ingredient quantity"
                          maxLength={32}
                          className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={editDraft.category}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              category: e.target.value as IngredientCategory,
                            }))
                          }
                          aria-label="Edit ingredient category"
                          className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                        >
                          {EDIT_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>

                        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink">
                          <input
                            type="checkbox"
                            checked={editDraft.isRawProtein}
                            onChange={(e) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                isRawProtein: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 accent-[var(--fs-warn)]"
                          />
                          Raw meat/fish
                        </label>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {ALL_ALLERGENS.map((allergen) => {
                          const active = editDraft.allergens.includes(allergen);
                          return (
                            <button
                              key={allergen}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleDraftAllergen(setEditDraft, allergen)}
                              className={`min-h-[38px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-warn text-white'
                                  : 'border border-line bg-surface text-ink-muted hover:text-ink'
                              }`}
                            >
                              {formatAllergen(allergen)}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-ink-muted hover:bg-surface-subtle"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={!editDraft.name.trim()}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-45"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Save
                        </button>
                      </div>
                    </form>
                  </li>
                );
              }

              return (
                <li
                  key={item.id}
                  className={`px-5 py-3.5 transition-colors hover:bg-canvas/70 sm:px-6 ${
                    item.useFirst ? 'bg-warn-tint/35' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <h3 className="text-[15px] font-semibold text-ink">{item.name}</h3>
                        {item.quantityHint && (
                          <span className="text-xs text-ink-subtle">{item.quantityHint}</span>
                        )}
                        {item.useFirst && (
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-caution">
                            Use first
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                        <span>{SHORT_CATEGORY_LABEL[item.category]}</span>
                        <span aria-hidden="true" className="opacity-40">
                          ·
                        </span>
                        <span>{item.isManual ? 'Added manually' : item.shelfLocation}</span>
                        {item.freshnessNote && (
                          <>
                            <span aria-hidden="true" className="opacity-40">
                              ·
                            </span>
                            <span className="text-ink-subtle">{item.freshnessNote}</span>
                          </>
                        )}
                      </div>

                      {hasSafety && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-warn">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="font-medium">
                            {[
                              item.isRawProtein ? 'Raw protein · Cook to safe temp' : '',
                              item.allergens.length > 0
                                ? `Allergens: ${item.allergens.map(formatAllergen).join(', ')}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <div
                        className={`flex items-center gap-1 pt-0.5 text-right text-xs font-medium tabular-nums whitespace-nowrap ${confidenceTextClass(
                          item.confidence
                        )}`}
                      >
                        {item.confidence === 'High' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {item.isManual ? (
                            'Confirmed'
                          ) : (
                            <>
                              {item.confidence}{' '}
                              <span className="font-mono">{item.confidencePct}%</span>
                            </>
                          )}
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onToggleUseFirst(item.id)}
                          aria-pressed={Boolean(item.useFirst)}
                          aria-label={
                            item.useFirst
                              ? `Unmark ${item.name} as use first`
                              : `Mark ${item.name} to use first`
                          }
                          className={`flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg transition-colors ${
                            item.useFirst
                              ? 'text-caution hover:bg-surface-subtle'
                              : 'text-ink-subtle hover:bg-surface-subtle hover:text-caution'
                          }`}
                        >
                          <Star
                            className="h-3.5 w-3.5"
                            fill={item.useFirst ? 'currentColor' : 'none'}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditing(item)}
                          aria-label={`Edit ${item.name}`}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-subtle transition-colors hover:bg-surface-subtle hover:text-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveIngredient(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-subtle transition-colors hover:bg-warn-tint hover:text-warn"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Freshness & Safety Disclaimer */}
      <footer className="flex items-start gap-2.5 border-t border-line-soft bg-canvas/60 px-5 py-3.5 text-xs leading-relaxed text-ink-muted sm:px-6">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
        <p>
          Always check expiration dates, smells, and packaging before cooking. Allergen flags are
          visual estimates — confirm product labels for severe allergies.
        </p>
      </footer>
    </section>
  );
}
