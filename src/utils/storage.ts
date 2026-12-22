import { STARTER_MEALS, STARTER_SCAN } from '../data/seed';
import {
  ALL_ALLERGENS,
  ALL_DIETARY_PREFERENCES,
  DEFAULT_PREFERENCES,
  SERVING_OPTIONS,
  type AllergenType,
  type DietaryPreference,
  type FridgeScanResult,
  type MealPreferences,
  type MealSuggestion,
  type PersistedSession,
} from '../types/fridge';

const STORAGE_KEY = 'fridgesnap_session_v1';
const SESSION_VERSION = 3;
const MAX_SAVED_SCANS = 8;
const MAX_FAVORITE_MEALS = 24;
const MAX_PANTRY_STAPLES = 16;

const VALID_ALLERGEN_SET = new Set<string>(ALL_ALLERGENS);
const VALID_DIETARY_SET = new Set<string>(ALL_DIETARY_PREFERENCES.map((d) => d.id));
const VALID_SERVINGS = new Set<number>(SERVING_OPTIONS);

function isValidScan(candidate: unknown): candidate is FridgeScanResult {
  if (!candidate || typeof candidate !== 'object') return false;
  const s = candidate as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    (s.status === 'ok' || s.status === 'retake') &&
    Array.isArray(s.ingredients) &&
    typeof s.scannedAt === 'string'
  );
}

function isValidMeal(candidate: unknown): candidate is MealSuggestion {
  if (!candidate || typeof candidate !== 'object') return false;
  const m = candidate as Record<string, unknown>;
  return (
    typeof m.id === 'string' &&
    typeof m.title === 'string' &&
    Array.isArray(m.steps) &&
    m.steps.length > 0 &&
    Array.isArray(m.usedIngredients)
  );
}

function sanitizePreferences(candidate: unknown): MealPreferences {
  if (!candidate || typeof candidate !== 'object') {
    return { ...DEFAULT_PREFERENCES, pantryStaples: [...DEFAULT_PREFERENCES.pantryStaples] };
  }
  const raw = candidate as Record<string, unknown>;
  const dietaryFilters = Array.isArray(raw.dietaryFilters)
    ? [
        ...new Set(
          raw.dietaryFilters.filter(
            (d): d is DietaryPreference => typeof d === 'string' && VALID_DIETARY_SET.has(d)
          )
        ),
      ]
    : [];
  const excludedAllergens = Array.isArray(raw.excludedAllergens)
    ? [
        ...new Set(
          raw.excludedAllergens.filter(
            (a): a is AllergenType => typeof a === 'string' && VALID_ALLERGEN_SET.has(a)
          )
        ),
      ]
    : [];
  const pantryStaples = Array.isArray(raw.pantryStaples)
    ? [
        ...new Set(
          raw.pantryStaples
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 32))
        ),
      ].slice(0, MAX_PANTRY_STAPLES)
    : [...DEFAULT_PREFERENCES.pantryStaples];
  const servings =
    typeof raw.servings === 'number' && VALID_SERVINGS.has(raw.servings)
      ? raw.servings
      : DEFAULT_PREFERENCES.servings;

  return {
    dietaryFilters,
    excludedAllergens,
    pantryStaples,
    servings,
  };
}

function hydrateStarterMeals(scans: FridgeScanResult[]): FridgeScanResult[] {
  return scans.map((scan) => {
    if (scan.id === STARTER_SCAN.id && (!Array.isArray(scan.meals) || scan.meals.length === 0)) {
      return {
        ...scan,
        meals: STARTER_MEALS,
        mealsGeneratedAt: STARTER_SCAN.mealsGeneratedAt,
      };
    }
    return scan;
  });
}

export function loadSession(): PersistedSession {
  const fallback: PersistedSession = {
    version: SESSION_VERSION,
    activeScanId: STARTER_SCAN.id,
    selectedRecipeId: null,
    currentStepIndex: 0,
    scans: [STARTER_SCAN],
    favoriteMeals: [],
    preferences: { ...DEFAULT_PREFERENCES, pantryStaples: [...DEFAULT_PREFERENCES.pantryStaples] },
  };

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    const validScans = Array.isArray(parsed.scans)
      ? hydrateStarterMeals(parsed.scans.filter(isValidScan)).slice(0, MAX_SAVED_SCANS)
      : [];
    if (validScans.length === 0) return fallback;

    const favoriteMeals = Array.isArray(parsed.favoriteMeals)
      ? parsed.favoriteMeals.filter(isValidMeal).slice(0, MAX_FAVORITE_MEALS)
      : [];

    const activeScan =
      validScans.find((scan) => scan.id === parsed.activeScanId) || validScans[0];

    const findSelectedMeal = (id: string | null | undefined) => {
      if (typeof id !== 'string') return null;
      return (
        activeScan.meals?.find((meal) => meal.id === id) ||
        favoriteMeals.find((meal) => meal.id === id) ||
        null
      );
    };

    const selectedMeal = findSelectedMeal(parsed.selectedRecipeId);
    const selectedRecipeId = selectedMeal ? selectedMeal.id : null;

    const maxStep = selectedMeal ? Math.max(0, selectedMeal.steps.length - 1) : 0;
    const rawStep =
      typeof parsed.currentStepIndex === 'number' && Number.isFinite(parsed.currentStepIndex)
        ? Math.floor(parsed.currentStepIndex)
        : 0;

    return {
      version: SESSION_VERSION,
      activeScanId: activeScan.id,
      selectedRecipeId,
      currentStepIndex: selectedMeal ? Math.max(0, Math.min(maxStep, rawStep)) : 0,
      scans: validScans,
      favoriteMeals,
      preferences: sanitizePreferences(parsed.preferences),
    };
  } catch {
    return fallback;
  }
}

export function saveSession(session: PersistedSession): void {
  // Store lightweight thumbnails (never multi-MB original data URLs) to keep refreshes reliable.
  const compactScans = session.scans.slice(0, MAX_SAVED_SCANS).map((scan) => {
    const safeUrl = scan.imageUrl.startsWith('/') ? scan.imageUrl : scan.thumbnailUrl || '';
    return {
      ...scan,
      imageUrl: safeUrl,
      thumbnailUrl: safeUrl,
    };
  });

  const payload: PersistedSession = {
    version: SESSION_VERSION,
    activeScanId: session.activeScanId,
    selectedRecipeId: session.selectedRecipeId,
    currentStepIndex: session.currentStepIndex,
    scans: compactScans,
    favoriteMeals: session.favoriteMeals.slice(0, MAX_FAVORITE_MEALS),
    preferences: sanitizePreferences(session.preferences),
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Fallback if storage quota is tight: keep ingredients, meals, preferences, and favorites while stripping image data URLs.
    try {
      const stripped: PersistedSession = {
        ...payload,
        scans: payload.scans.map((scan) => ({
          ...scan,
          imageUrl: scan.imageUrl.startsWith('/') ? scan.imageUrl : '',
          thumbnailUrl: scan.thumbnailUrl?.startsWith('/') ? scan.thumbnailUrl : '',
        })),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore unrecoverable storage restrictions.
    }
  }
}

export function formatRelativeTime(isoString: string): string {
  const timestamp = Date.parse(isoString);
  if (Number.isNaN(timestamp)) return 'Recently';
  const diffSec = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.round(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.round(diffSec / 3600)}h ago`;
  const date = new Date(timestamp);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatTimerSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatScaledNumber(value: number): string {
  const rounded = Math.round(value * 4) / 4;
  const whole = Math.floor(rounded);
  const frac = Math.round((rounded - whole) * 4);
  const fracGlyph =
    frac === 1 ? '¼' : frac === 2 ? '½' : frac === 3 ? '¾' : '';
  if (whole === 0 && fracGlyph) return fracGlyph;
  if (whole > 0 && fracGlyph) return `${whole}${fracGlyph}`;
  return String(Number(rounded.toFixed(2)));
}

/**
 * Scales leading numeric quantities inside ingredient strings (e.g. "2 eggs", "1/2 cup milk")
 * when switching serving sizes in the cooking view.
 */
export function scaleQuantityText(text: string, fromServings: number, toServings: number): string {
  if (!fromServings || !toServings || fromServings === toServings) return text;
  const factor = toServings / fromServings;
  const normalized = text
    .replace(/¼/g, ' 1/4')
    .replace(/½/g, ' 1/2')
    .replace(/¾/g, ' 3/4')
    .replace(/⅓/g, ' 1/3')
    .replace(/⅔/g, ' 2/3')
    .replace(/^\s+/, '');
  const match = normalized.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\b(.*)$/);
  if (!match) return text;
  const rawNum = match[1];
  const rest = match[2];
  let numeric = 0;
  if (rawNum.includes(' ')) {
    const [whole, frac] = rawNum.split(/\s+/);
    const [n, d] = frac.split('/').map(Number);
    numeric = Number(whole) + (d ? n / d : 0);
  } else if (rawNum.includes('/')) {
    const [n, d] = rawNum.split('/').map(Number);
    numeric = d ? n / d : 0;
  } else {
    numeric = Number(rawNum);
  }
  if (!Number.isFinite(numeric) || numeric <= 0) return text;
  return `${formatScaledNumber(numeric * factor)}${rest}`;
}

export function getMealFavoriteKey(meal: Pick<MealSuggestion, 'title'>): string {
  return meal.title.trim().toLowerCase().replace(/\s+/g, ' ');
}
