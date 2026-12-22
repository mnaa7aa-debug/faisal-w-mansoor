export type IngredientCategory =
  | 'Produce'
  | 'Protein'
  | 'Dairy'
  | 'Sauces & Condiments'
  | 'Leftovers'
  | 'Grains & Bread'
  | 'Other';

export type ConfidenceLevel = 'High' | 'Medium' | 'Low';

export type AllergenType =
  | 'dairy'
  | 'eggs'
  | 'nuts'
  | 'soy'
  | 'gluten'
  | 'shellfish';

export type DietaryPreference =
  | 'vegetarian'
  | 'vegan'
  | 'low-carb'
  | 'high-protein';

export type RetakeReason =
  | 'none'
  | 'blurry'
  | 'dark'
  | 'empty'
  | 'not_fridge'
  | 'obstructed';

export interface DetectedIngredient {
  id: string;
  name: string;
  quantityHint: string;
  category: IngredientCategory;
  confidence: ConfidenceLevel;
  confidencePct: number;
  allergens: AllergenType[];
  isRawProtein: boolean;
  shelfLocation: string;
  freshnessNote: string;
  isManual?: boolean;
  useFirst?: boolean;
}

export interface MealStep {
  title: string;
  instruction: string;
  durationSeconds: number;
  tip: string;
}

export interface MealSuggestion {
  id: string;
  title: string;
  description: string;
  prepMinutes: number;
  cookMinutes: number;
  totalMinutes: number;
  servings: number;
  usedIngredients: string[];
  missingPantryStaples: string[];
  allergens: AllergenType[];
  isRawProtein: boolean;
  donenessNote: string;
  cookware: string;
  steps: MealStep[];
  imageUrl?: string;
}

export interface MealPreferences {
  dietaryFilters: DietaryPreference[];
  excludedAllergens: AllergenType[];
  pantryStaples: string[];
  servings: number;
}

export interface FridgeScanResult {
  id: string;
  label: string;
  status: 'ok' | 'retake';
  retakeReason: RetakeReason;
  retakeMessage: string;
  retakeTips: string[];
  summary: string;
  ingredients: DetectedIngredient[];
  meals?: MealSuggestion[];
  mealsGeneratedAt?: string;
  latencyMs: number;
  scannedAt: string;
  imageUrl: string;
  thumbnailUrl?: string;
  isSample?: boolean;
  isPreloaded?: boolean;
}

export interface SampleFridgePhoto {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
}

export interface PersistedSession {
  version: number;
  activeScanId: string;
  selectedRecipeId: string | null;
  currentStepIndex: number;
  scans: FridgeScanResult[];
  favoriteMeals: MealSuggestion[];
  preferences: MealPreferences;
}

export const ALL_ALLERGENS: AllergenType[] = [
  'dairy',
  'eggs',
  'nuts',
  'soy',
  'gluten',
  'shellfish',
];

export const ALL_DIETARY_PREFERENCES: Array<{ id: DietaryPreference; label: string }> = [
  { id: 'vegetarian', label: 'Vegetarian' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'low-carb', label: 'Low-carb' },
  { id: 'high-protein', label: 'High-protein' },
];

export const DEFAULT_PANTRY_STAPLES: string[] = [
  'Olive oil',
  'Salt & pepper',
  'Butter',
  'Garlic',
  'Soy sauce',
  'Rice',
  'Hot sauce',
  'Honey',
];

export const SERVING_OPTIONS = [1, 2, 4] as const;

export const DEFAULT_PREFERENCES: MealPreferences = {
  dietaryFilters: [],
  excludedAllergens: [],
  pantryStaples: ['Olive oil', 'Salt & pepper'],
  servings: 2,
};
