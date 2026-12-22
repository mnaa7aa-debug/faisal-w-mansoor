import { Check, Copy, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { MealSuggestion } from '../types/fridge';

const SHOPPING_STORAGE_KEY = 'fridgesnap_shopping_v1';

interface StoredShoppingState {
  checked: Record<string, boolean>;
  customItems: string[];
}

function loadShoppingState(): StoredShoppingState {
  try {
    const raw = window.localStorage.getItem(SHOPPING_STORAGE_KEY);
    if (!raw) return { checked: {}, customItems: [] };
    const parsed = JSON.parse(raw) as Partial<StoredShoppingState>;
    const checked: Record<string, boolean> = {};
    if (parsed.checked && typeof parsed.checked === 'object') {
      for (const [k, v] of Object.entries(parsed.checked)) {
        if (typeof v === 'boolean' && v) checked[k.toLowerCase()] = true;
      }
    }
    const customItems = Array.isArray(parsed.customItems)
      ? parsed.customItems
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim().slice(0, 48))
          .slice(0, 20)
      : [];
    return { checked, customItems };
  } catch {
    return { checked: {}, customItems: [] };
  }
}

interface ShoppingListSectionProps {
  activeMeals: MealSuggestion[];
  favoriteMeals: MealSuggestion[];
  pantryStaples: string[];
  onNotify: (text: string) => void;
  onRemainingCountChange?: (count: number) => void;
}

export function ShoppingListSection({
  activeMeals,
  favoriteMeals,
  pantryStaples,
  onNotify,
  onRemainingCountChange,
}: ShoppingListSectionProps) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => loadShoppingState().checked);
  const [customItems, setCustomItems] = useState<string[]>(() => loadShoppingState().customItems);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SHOPPING_STORAGE_KEY,
        JSON.stringify({ checked, customItems })
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, [checked, customItems]);

  const ownedLower = useMemo(
    () => pantryStaples.map((s) => s.toLowerCase().trim()).filter(Boolean),
    [pantryStaples]
  );

  const items = useMemo(() => {
    const seen = new Set<string>();
    const collected: Array<{ label: string; source: 'missing' | 'custom' }> = [];

    const addIfNeeded = (raw: string, source: 'missing' | 'custom') => {
      const label = raw.trim();
      if (!label) return;
      const lower = label.toLowerCase();
      if (seen.has(lower)) return;
      if (
        source === 'missing' &&
        ownedLower.some(
          (owned) =>
            owned === lower ||
            (owned.length >= 4 && lower.includes(owned)) ||
            (lower.length >= 4 && owned.includes(lower))
        )
      ) {
        return;
      }
      seen.add(lower);
      collected.push({ label, source });
    };

    for (const meal of [...activeMeals, ...favoriteMeals]) {
      for (const staple of meal.missingPantryStaples || []) {
        addIfNeeded(staple, 'missing');
      }
    }
    for (const custom of customItems) {
      addIfNeeded(custom, 'custom');
    }
    return collected;
  }, [activeMeals, favoriteMeals, ownedLower, customItems]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim().slice(0, 48);
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (items.some((item) => item.label.toLowerCase() === lower)) {
      setDraft('');
      setChecked((prev) => {
        if (!prev[lower]) return prev;
        const next = { ...prev };
        delete next[lower];
        return next;
      });
      onNotify(`"${trimmed}" is already on your list`);
      return;
    }
    setCustomItems((prev) => [trimmed, ...prev].slice(0, 20));
    setDraft('');
    onNotify(`Added "${trimmed}" to shopping list`);
  };

  const handleClearChecked = () => {
    const checkedCustomKeys = new Set(
      customItems
        .map((c) => c.toLowerCase())
        .filter((k) => Boolean(checked[k]))
    );
    if (checkedCustomKeys.size > 0) {
      setCustomItems((prev) => prev.filter((c) => !checkedCustomKeys.has(c.toLowerCase())));
    }
    setChecked({});
    onNotify('Cleared checked items');
  };

  const handleCopy = async () => {
    const remaining = items.filter((item) => !checked[item.label.toLowerCase()]);
    const target = remaining.length > 0 ? remaining : items;
    if (target.length === 0) return;
    const text = `FridgeSnap Shopping List\n${target.map((i) => `- [ ] ${i.label}`).join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`Copied ${target.length} items to clipboard`);
    } catch {
      onNotify('Select items below to copy manually');
    }
  };

  const remainingCount = items.filter((i) => !checked[i.label.toLowerCase()]).length;
  const checkedCount = items.length - remainingCount;

  useEffect(() => {
    onRemainingCountChange?.(remainingCount);
  }, [remainingCount, onRemainingCountChange]);

  return (
    <section
      id="shopping"
      aria-label="Shopping list for missing staples"
      className="border-t border-line pt-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-subtle">
            Missing staples
          </p>
          <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
            Shopping list
          </h2>
          <p className="mt-0.5 text-sm text-ink-muted">
            Auto-gathered from your current meals and saved favorites. Saved on this device.
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {checkedCount > 0 && (
              <button
                type="button"
                onClick={handleClearChecked}
                className="min-h-[44px] rounded-xl px-3 text-xs font-medium text-ink-muted underline underline-offset-2 transition-colors hover:text-ink whitespace-nowrap"
              >
                Clear checked ({checkedCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Copy list ({remainingCount})
            </button>
          </div>
        )}
      </div>

      <form onSubmit={handleAdd} className="mt-4 flex items-center gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add something to grab (e.g. Lemons, Bread)"
          aria-label="Add shopping list item"
          maxLength={48}
          className="min-h-[44px] flex-1 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none sm:max-w-sm"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-45 whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add
        </button>
      </form>

      {items.length === 0 ? (
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-surface-subtle/70 px-4 py-4 text-sm text-ink-muted">
          <ShoppingBag className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden="true" />
          <span>You already have every staple needed for your current meals.</span>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line-soft rounded-2xl border border-line bg-surface px-4">
          {items.map((item) => {
            const key = item.label.toLowerCase();
            const isChecked = Boolean(checked[key]);
            return (
              <li key={key} className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setChecked((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                  className="flex min-h-[48px] flex-1 items-center gap-3 py-2 text-left text-sm"
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      isChecked
                        ? 'border-accent bg-accent text-white'
                        : 'border-line bg-canvas'
                    }`}
                  >
                    {isChecked && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                  </span>
                  <span className={isChecked ? 'text-ink-subtle line-through' : 'text-ink'}>
                    {item.label}
                  </span>
                  {item.source === 'custom' && (
                    <span className="text-[11px] text-ink-subtle">· added</span>
                  )}
                </button>
                {item.source === 'custom' && (
                  <button
                    type="button"
                    onClick={() =>
                      setCustomItems((prev) =>
                        prev.filter((c) => c.toLowerCase() !== key)
                      )
                    }
                    aria-label={`Remove ${item.label}`}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-subtle hover:text-warn"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
