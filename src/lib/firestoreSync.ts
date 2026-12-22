import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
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
  type RetakeReason,
} from '../types/fridge';
import { OperationType, db, handleFirestoreError } from './firebase';

const VALID_DIETARY = new Set<string>(ALL_DIETARY_PREFERENCES.map((d) => d.id));
const VALID_ALLERGENS = new Set<string>(ALL_ALLERGENS);
const VALID_SERVINGS = new Set<number>(SERVING_OPTIONS);
const VALID_RETAKE_REASONS = new Set<string>([
  'none',
  'blurry',
  'dark',
  'empty',
  'not_fridge',
  'obstructed',
]);

export function sanitizeDocId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}-${Date.now()}`;
}

function sanitizeSamplePath(url: string | undefined): string {
  if (!url || !(url.startsWith('/src/') || url.startsWith('/assets/'))) return '';
  return url.slice(0, 200);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, num));
}

function sanitizeIngredientsForCloud(scan: FridgeScanResult) {
  return scan.ingredients.slice(0, 40).map((item) => ({
    id: sanitizeDocId(item.id, 'ing'),
    name: String(item.name || 'Item').slice(0, 80),
    quantityHint: String(item.quantityHint || '').slice(0, 40),
    category: item.category,
    confidence: item.confidence,
    confidencePct: clampInt(item.confidencePct, 0, 100, 70),
    allergens: Array.isArray(item.allergens)
      ? [...new Set(item.allergens.filter((a) => VALID_ALLERGENS.has(a)))].slice(0, 6)
      : [],
    isRawProtein: Boolean(item.isRawProtein),
    shelfLocation: String(item.shelfLocation || '').slice(0, 40),
    freshnessNote: String(item.freshnessNote || '').slice(0, 80),
    isManual: Boolean(item.isManual),
    useFirst: Boolean(item.useFirst),
  }));
}

function sanitizeMealForCloud(meal: MealSuggestion) {
  const prepMinutes = clampInt(meal.prepMinutes, 0, 20, 4);
  const cookMinutes = clampInt(meal.cookMinutes, 0, 20, 10);
  const totalMinutes = clampInt(meal.totalMinutes || prepMinutes + cookMinutes, 1, 20, 15);
  return {
    id: sanitizeDocId(meal.id, 'meal'),
    title: String(meal.title || 'Quick meal').slice(0, 80),
    description: String(meal.description || '').slice(0, 200),
    prepMinutes,
    cookMinutes,
    totalMinutes,
    servings: clampInt(meal.servings, 1, 6, 2),
    usedIngredients: Array.isArray(meal.usedIngredients)
      ? meal.usedIngredients.map((s) => String(s).slice(0, 80)).slice(0, 16)
      : [],
    missingPantryStaples: Array.isArray(meal.missingPantryStaples)
      ? meal.missingPantryStaples.map((s) => String(s).slice(0, 50)).slice(0, 4)
      : [],
    allergens: Array.isArray(meal.allergens)
      ? [...new Set(meal.allergens.filter((a) => VALID_ALLERGENS.has(a)))].slice(0, 6)
      : [],
    isRawProtein: Boolean(meal.isRawProtein),
    donenessNote: String(meal.donenessNote || '').slice(0, 200),
    cookware: String(meal.cookware || '1 pan').slice(0, 50),
    steps: Array.isArray(meal.steps)
      ? meal.steps.slice(0, 8).map((st, idx) => ({
          title: String(st.title || `Step ${idx + 1}`).slice(0, 60),
          instruction: String(st.instruction || '').slice(0, 420),
          durationSeconds: clampInt(st.durationSeconds, 15, 900, 60),
          tip: String(st.tip || '').slice(0, 200),
        }))
      : [],
  };
}

export interface LoadedCloudData {
  hasPrefsDoc: boolean;
  preferences: MealPreferences | null;
  activeScanId: string;
  selectedRecipeId: string;
  currentStepIndex: number;
  scans: FridgeScanResult[];
  favorites: MealSuggestion[];
  knownScanIds: Set<string>;
  knownFavoriteIds: Set<string>;
}

export async function loadUserCloudData(uid: string): Promise<LoadedCloudData> {
  const safeUid = sanitizeDocId(uid, 'user');
  const userPath = `users/${safeUid}`;
  const scansPath = `users/${safeUid}/scans`;
  const favsPath = `users/${safeUid}/favorites`;

  let prefsSnap;
  try {
    prefsSnap = await getDoc(doc(db, 'users', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let scansSnap;
  try {
    const scansQuery = query(
      collection(db, 'users', safeUid, 'scans'),
      where('uid', '==', safeUid),
      limit(8)
    );
    scansSnap = await getDocs(scansQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, scansPath);
  }

  let favsSnap;
  try {
    const favsQuery = query(
      collection(db, 'users', safeUid, 'favorites'),
      where('uid', '==', safeUid),
      limit(24)
    );
    favsSnap = await getDocs(favsQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, favsPath);
  }

  let preferences: MealPreferences | null = null;
  let activeScanId = '';
  let selectedRecipeId = '';
  let currentStepIndex = 0;

  if (prefsSnap.exists()) {
    const data = prefsSnap.data() as Record<string, unknown>;
    preferences = {
      dietaryFilters: Array.isArray(data.dietaryFilters)
        ? (data.dietaryFilters.filter((d) => typeof d === 'string' && VALID_DIETARY.has(d)) as DietaryPreference[])
        : [],
      excludedAllergens: Array.isArray(data.excludedAllergens)
        ? (data.excludedAllergens.filter((a) => typeof a === 'string' && VALID_ALLERGENS.has(a)) as AllergenType[])
        : [],
      pantryStaples: Array.isArray(data.pantryStaples)
        ? data.pantryStaples
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 32))
            .slice(0, 16)
        : [...DEFAULT_PREFERENCES.pantryStaples],
      servings:
        typeof data.servings === 'number' && VALID_SERVINGS.has(data.servings)
          ? data.servings
          : DEFAULT_PREFERENCES.servings,
    };
    activeScanId = typeof data.activeScanId === 'string' ? data.activeScanId : '';
    selectedRecipeId = typeof data.selectedRecipeId === 'string' ? data.selectedRecipeId : '';
    currentStepIndex = clampInt(data.currentStepIndex, 0, 20, 0);
  }

  const knownScanIds = new Set<string>();
  const scans: FridgeScanResult[] = [];
  scansSnap.forEach((docSnap) => {
    const d = docSnap.data() as Record<string, unknown>;
    const id = typeof d.id === 'string' ? d.id : docSnap.id;
    knownScanIds.add(id);
    const samplePath = typeof d.samplePath === 'string' ? d.samplePath : '';
    scans.push({
      id,
      label: typeof d.label === 'string' ? d.label : 'Saved scan',
      status: d.status === 'retake' ? 'retake' : 'ok',
      retakeReason: (typeof d.retakeReason === 'string' && VALID_RETAKE_REASONS.has(d.retakeReason)
        ? d.retakeReason
        : 'none') as RetakeReason,
      retakeMessage: typeof d.retakeMessage === 'string' ? d.retakeMessage : '',
      retakeTips: Array.isArray(d.retakeTips)
        ? d.retakeTips.filter((t): t is string => typeof t === 'string')
        : [],
      summary: typeof d.summary === 'string' ? d.summary : '',
      ingredients: Array.isArray(d.ingredients) ? (d.ingredients as FridgeScanResult['ingredients']) : [],
      meals: Array.isArray(d.meals) ? (d.meals as MealSuggestion[]) : [],
      mealsGeneratedAt: typeof d.mealsGeneratedAt === 'string' ? d.mealsGeneratedAt : '',
      latencyMs: typeof d.latencyMs === 'number' ? d.latencyMs : 0,
      scannedAt: typeof d.scannedAt === 'string' ? d.scannedAt : new Date().toISOString(),
      imageUrl: samplePath,
      thumbnailUrl: samplePath,
      isSample: Boolean(d.isSample),
      isPreloaded: false,
    });
  });

  // Newest scans first
  scans.sort((a, b) => (Date.parse(b.scannedAt) || 0) - (Date.parse(a.scannedAt) || 0));

  const knownFavoriteIds = new Set<string>();
  const favorites: MealSuggestion[] = [];
  favsSnap.forEach((docSnap) => {
    const d = docSnap.data() as Record<string, unknown>;
    const id = typeof d.id === 'string' ? d.id : docSnap.id;
    knownFavoriteIds.add(id);
    favorites.push({
      id,
      title: typeof d.title === 'string' ? d.title : 'Saved meal',
      description: typeof d.description === 'string' ? d.description : '',
      prepMinutes: clampInt(d.prepMinutes, 0, 20, 4),
      cookMinutes: clampInt(d.cookMinutes, 0, 20, 10),
      totalMinutes: clampInt(d.totalMinutes, 1, 20, 15),
      servings: clampInt(d.servings, 1, 6, 2),
      usedIngredients: Array.isArray(d.usedIngredients) ? (d.usedIngredients as string[]) : [],
      missingPantryStaples: Array.isArray(d.missingPantryStaples)
        ? (d.missingPantryStaples as string[])
        : [],
      allergens: Array.isArray(d.allergens) ? (d.allergens as AllergenType[]) : [],
      isRawProtein: Boolean(d.isRawProtein),
      donenessNote: typeof d.donenessNote === 'string' ? d.donenessNote : '',
      cookware: typeof d.cookware === 'string' ? d.cookware : '1 pan',
      steps: Array.isArray(d.steps) ? (d.steps as MealSuggestion['steps']) : [],
    });
  });

  return {
    hasPrefsDoc: prefsSnap.exists(),
    preferences,
    activeScanId,
    selectedRecipeId,
    currentStepIndex,
    scans,
    favorites,
    knownScanIds,
    knownFavoriteIds,
  };
}

export async function saveUserPreferences(
  uid: string,
  preferences: MealPreferences,
  activeScanId: string,
  selectedRecipeId: string | null,
  currentStepIndex: number,
  exists: boolean
): Promise<void> {
  const safeUid = sanitizeDocId(uid, 'user');
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);

  const fields = {
    dietaryFilters: [...new Set(preferences.dietaryFilters.filter((d) => VALID_DIETARY.has(d)))].slice(
      0,
      4
    ),
    excludedAllergens: [
      ...new Set(preferences.excludedAllergens.filter((a) => VALID_ALLERGENS.has(a))),
    ].slice(0, 6),
    pantryStaples: [
      ...new Set(preferences.pantryStaples.map((s) => s.trim().slice(0, 32)).filter(Boolean)),
    ].slice(0, 16),
    servings: VALID_SERVINGS.has(preferences.servings) ? preferences.servings : 2,
    activeScanId: String(activeScanId || '').slice(0, 128),
    selectedRecipeId: String(selectedRecipeId || '').slice(0, 128),
    currentStepIndex: clampInt(currentStepIndex, 0, 20, 0),
    updatedAt: serverTimestamp() as Timestamp,
  };

  try {
    if (exists) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        uid: safeUid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveCloudScan(
  uid: string,
  scan: FridgeScanResult,
  exists: boolean
): Promise<string> {
  const safeUid = sanitizeDocId(uid, 'user');
  const safeId = sanitizeDocId(scan.id, 'scan');
  const path = `users/${safeUid}/scans/${safeId}`;
  const ref = doc(db, 'users', safeUid, 'scans', safeId);

  const fields = {
    label: String(scan.label || 'Fridge scan').slice(0, 80),
    status: scan.status === 'retake' ? 'retake' : 'ok',
    retakeReason: VALID_RETAKE_REASONS.has(scan.retakeReason) ? scan.retakeReason : 'none',
    retakeMessage: String(scan.retakeMessage || '').slice(0, 300),
    retakeTips: Array.isArray(scan.retakeTips)
      ? scan.retakeTips.map((t) => String(t).slice(0, 180)).slice(0, 4)
      : [],
    summary: String(scan.summary || '').slice(0, 240),
    ingredients: sanitizeIngredientsForCloud(scan),
    meals: Array.isArray(scan.meals) ? scan.meals.slice(0, 4).map(sanitizeMealForCloud) : [],
    mealsGeneratedAt: String(scan.mealsGeneratedAt || '').slice(0, 40),
    latencyMs: clampInt(scan.latencyMs, 0, 120000, 0),
    scannedAt: String(scan.scannedAt || new Date().toISOString()).slice(0, 40),
    samplePath: sanitizeSamplePath(scan.imageUrl),
    isSample: Boolean(scan.isSample),
    updatedAt: serverTimestamp() as Timestamp,
  };

  try {
    if (exists) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        uid: safeUid,
        id: safeId,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    return safeId;
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCloudScan(uid: string, scanId: string): Promise<void> {
  const safeUid = sanitizeDocId(uid, 'user');
  const safeId = sanitizeDocId(scanId, 'scan');
  const path = `users/${safeUid}/scans/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'scans', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCloudFavorite(
  uid: string,
  meal: MealSuggestion,
  exists: boolean
): Promise<string> {
  const safeUid = sanitizeDocId(uid, 'user');
  const safeId = sanitizeDocId(meal.id, 'meal');
  const path = `users/${safeUid}/favorites/${safeId}`;
  const ref = doc(db, 'users', safeUid, 'favorites', safeId);
  const sanitized = sanitizeMealForCloud({ ...meal, id: safeId });
  const { id: _ignored, ...rest } = sanitized;
  void _ignored;

  try {
    if (exists) {
      await updateDoc(ref, {
        ...rest,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: safeUid,
        id: safeId,
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return safeId;
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCloudFavorite(uid: string, mealId: string): Promise<void> {
  const safeUid = sanitizeDocId(uid, 'user');
  const safeId = sanitizeDocId(mealId, 'meal');
  const path = `users/${safeUid}/favorites/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'favorites', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
