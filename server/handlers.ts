import { GoogleGenAI } from '@google/genai';

const MAX_IMAGE_BASE64_BYTES = 7 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MODEL_NAME = 'gemini-3.5-flash-lite';
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 25;
const MAX_IP_BUCKETS = 500;

const ipBuckets = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  if (ipBuckets.size > MAX_IP_BUCKETS) {
    for (const [key, timestamps] of ipBuckets.entries()) {
      const alive = timestamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
      if (alive.length === 0) {
        ipBuckets.delete(key);
      } else {
        ipBuckets.set(key, alive);
      }
    }
  }
  const recent = (ipBuckets.get(ip) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipBuckets.set(ip, recent);
  return false;
}

let cachedApiKey: string | undefined;
let cachedAiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

export interface ApiResult {
  status: number;
  body: Record<string, unknown>;
}

const SCAN_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    status: {
      type: 'string',
      enum: ['ok', 'retake'],
      description: 'Return "retake" if the photo is blurry, too dark, mostly empty, obstructed, or not a fridge/food scene. Otherwise "ok".',
    },
    retakeReason: {
      type: 'string',
      enum: ['none', 'blurry', 'dark', 'empty', 'not_fridge', 'obstructed'],
    },
    retakeMessage: {
      type: 'string',
      description: 'Short, friendly 1-sentence instruction telling the user what went wrong (empty string if status is ok).',
    },
    retakeTips: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 3 short, practical tips to take a clearer fridge photo (empty array if status is ok).',
    },
    summary: {
      type: 'string',
      description: 'Brief 1-sentence summary of what shelves/items were spotted.',
    },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Concise everyday ingredient name, e.g. "Brown eggs" or "Sharp cheddar cheese".' },
          quantityHint: { type: 'string', description: 'Rough visible quantity, e.g. "1 carton", "2 ripe", "1 glass jar".' },
          category: {
            type: 'string',
            enum: ['Produce', 'Protein', 'Dairy', 'Sauces & Condiments', 'Leftovers', 'Grains & Bread', 'Other'],
          },
          confidence: {
            type: 'string',
            enum: ['High', 'Medium', 'Low'],
          },
          confidencePct: {
            type: 'integer',
            description: 'Estimated recognition confidence from 0 to 100.',
          },
          allergens: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['dairy', 'eggs', 'nuts', 'soy', 'gluten', 'shellfish'],
            },
            description: 'Major allergens likely present in this item.',
          },
          isRawProtein: {
            type: 'boolean',
            description: 'True for raw meat, raw poultry, raw fish, or raw shellfish that requires safe cooking.',
          },
          shelfLocation: {
            type: 'string',
            description: 'Short location like "Top shelf", "Middle shelf", "Bottom shelf", "Door bin", or "Crisper".',
          },
          freshnessNote: {
            type: 'string',
            description: 'Brief practical freshness reminder, e.g. "Check carton date" or "Inspect leaves for wilting".',
          },
        },
        required: [
          'name',
          'quantityHint',
          'category',
          'confidence',
          'confidencePct',
          'allergens',
          'isRawProtein',
          'shelfLocation',
          'freshnessNote',
        ],
      },
    },
  },
  required: ['status', 'retakeReason', 'retakeMessage', 'retakeTips', 'summary', 'ingredients'],
};

const SYSTEM_INSTRUCTION = `You are the vision scanner inside FridgeSnap, a mobile kitchen app.
Analyze the submitted refrigerator photo quickly and accurately.

Decision rules:
1. If the image is severely motion-blurred, heavily underexposed/dark, shows an empty or nearly bare shelf with no identifiable meal ingredients, is heavily obstructed, or is not a photo of a fridge/pantry/food items, set status to "retake" with the best retakeReason, a friendly one-sentence retakeMessage, 2-3 crisp retakeTips, and an empty ingredients array.
2. Otherwise set status to "ok", retakeReason to "none", retakeMessage to "", retakeTips to [].
3. Detect all clearly visible distinct food ingredients and condiments (aim for high recall — do not miss obvious bottles, produce, eggs, cheese, meats, leftovers, or tortillas).
4. Keep names plain and recognizable (no brand spam unless essential for identification; prefer generic name like "Plain Greek yogurt" or "Soy sauce").
5. Assign realistic confidence levels:
   - High (85-99): unmistakable shape/label/packaging
   - Medium (60-84): partially obscured, angled, or generic container
   - Low (35-59): hard to be certain what is inside the container/bag
6. Flag major allergens ONLY from: dairy, eggs, nuts, soy, gluten, shellfish.
7. Mark isRawProtein: true for any raw chicken, beef, pork, turkey, fish, or shellfish.
8. Keep freshnessNote short (under 8 words). Keep summary to one short plain sentence.
9. Never invent food items that are not visibly present.`;

const VALID_CATEGORIES = new Set([
  'Produce',
  'Protein',
  'Dairy',
  'Sauces & Condiments',
  'Leftovers',
  'Grains & Bread',
  'Other',
]);
const VALID_CONFIDENCE = new Set(['High', 'Medium', 'Low']);
const VALID_ALLERGENS = new Set(['dairy', 'eggs', 'nuts', 'soy', 'gluten', 'shellfish']);
const VALID_RETAKE_REASONS = new Set(['none', 'blurry', 'dark', 'empty', 'not_fridge', 'obstructed']);

function sanitizeScanResult(raw: Record<string, unknown>) {
  const status = raw.status === 'retake' ? 'retake' : 'ok';
  const rawReason = typeof raw.retakeReason === 'string' ? raw.retakeReason : 'none';
  const retakeReason = VALID_RETAKE_REASONS.has(rawReason) ? rawReason : (status === 'retake' ? 'blurry' : 'none');

  const rawIngredients = Array.isArray(raw.ingredients) ? raw.ingredients : [];
  const ingredients = rawIngredients
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .slice(0, 40)
    .map((item, idx) => {
      const pctNum = typeof item.confidencePct === 'number' ? Math.round(item.confidencePct) : 70;
      const confidencePct = Math.max(0, Math.min(100, pctNum));
      const rawConf = typeof item.confidence === 'string' ? item.confidence : '';
      const confidence = VALID_CONFIDENCE.has(rawConf)
        ? rawConf
        : confidencePct >= 85
          ? 'High'
          : confidencePct >= 60
            ? 'Medium'
            : 'Low';
      const rawCat = typeof item.category === 'string' ? item.category : 'Other';
      const category = VALID_CATEGORIES.has(rawCat) ? rawCat : 'Other';
      const allergens = Array.isArray(item.allergens)
        ? [...new Set(item.allergens.filter((a): a is string => typeof a === 'string' && VALID_ALLERGENS.has(a)))]
        : [];

      return {
        id: `item-${Date.now()}-${idx}`,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 80) : 'Unknown item',
        quantityHint: typeof item.quantityHint === 'string' ? item.quantityHint.trim().slice(0, 40) : '',
        category,
        confidence,
        confidencePct,
        allergens,
        isRawProtein: Boolean(item.isRawProtein),
        shelfLocation: typeof item.shelfLocation === 'string' ? item.shelfLocation.trim().slice(0, 40) : 'Main shelf',
        freshnessNote: typeof item.freshnessNote === 'string' ? item.freshnessNote.trim().slice(0, 80) : 'Check freshness before cooking',
      };
    });

  const rank: Record<string, number> = { High: 0, Medium: 1, Low: 2 };
  ingredients.sort((a, b) => (rank[a.confidence] ?? 3) - (rank[b.confidence] ?? 3) || b.confidencePct - a.confidencePct);

  const retakeTips = Array.isArray(raw.retakeTips)
    ? raw.retakeTips.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 4)
    : [];

  return {
    status: ingredients.length === 0 && status === 'ok' ? 'retake' : status,
    retakeReason: ingredients.length === 0 && status === 'ok' ? 'empty' : retakeReason,
    retakeMessage:
      typeof raw.retakeMessage === 'string' && raw.retakeMessage.trim()
        ? raw.retakeMessage.trim()
        : ingredients.length === 0
          ? 'No recognizable fridge ingredients were found in this photo.'
          : '',
    retakeTips:
      retakeTips.length > 0
        ? retakeTips
        : ingredients.length === 0
          ? [
              'Open the door wider and step back a foot to capture the full shelves.',
              'Make sure the interior fridge light is bright and unobstructed.',
              'Hold steady for a moment before snapping the photo.',
            ]
          : [],
    summary: typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 200) : '',
    ingredients,
  };
}

function getFriendlyError(
  err: unknown,
  context: 'scan' | 'meals'
): { status: number; message: string } {
  const errObj = err as { status?: number; code?: number; message?: string } | null;
  const code = errObj?.status ?? errObj?.code;
  const msg = String(errObj?.message || '');
  const action = context === 'meals' ? 'meal suggestions' : 'fridge scanning';

  if (code === 400 || msg.includes('API_KEY_INVALID')) {
    return {
      status: 502,
      message: `The ${action} service key needs to be checked in environment settings.`,
    };
  }
  if (code === 403 || msg.includes('PERMISSION_DENIED')) {
    return {
      status: 502,
      message: `Access to the ${action} service was denied. Check the API key in environment settings.`,
    };
  }
  if (code === 429 || msg.includes('RESOURCE_EXHAUSTED') || /rate limit|quota/i.test(msg)) {
    const retryMatch = msg.match(/retry in\s+([0-9hms.\s]+)/i);
    const retryHint = retryMatch ? ` Try again in ${retryMatch[1].trim()}` : ' Please wait a moment and try again';
    const isDaily = /per day|daily/i.test(msg);
    return {
      status: 429,
      message: isDaily
        ? `Daily free-tier limit reached for ${action}.${retryHint}, or select a higher-tier key.`
        : `Too many requests for ${action} right now.${retryHint}.`,
    };
  }
  return {
    status: 502,
    message:
      context === 'meals'
        ? 'Could not generate meal ideas right now. Check your connection and try again.'
        : 'Could not scan that photo right now. Check your connection and try again.',
  };
}

const MEALS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    meals: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short appetizing meal title (3-7 words).' },
          description: { type: 'string', description: 'One short sentence describing flavor and texture.' },
          prepMinutes: { type: 'integer', description: 'Prep minutes (1-10).' },
          cookMinutes: { type: 'integer', description: 'Cook minutes (0-18). prepMinutes + cookMinutes MUST be <= 20.' },
          servings: { type: 'integer', description: 'Number of servings (1-4).' },
          usedIngredients: {
            type: 'array',
            items: { type: 'string' },
            description: 'Exact ingredient names used from the provided fridge list.',
          },
          missingPantryStaples: {
            type: 'array',
            items: { type: 'string' },
            description: 'Up to 2 basic pantry staples needed that were not in the fridge list (e.g. olive oil, salt & pepper, garlic powder).',
          },
          allergens: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['dairy', 'eggs', 'nuts', 'soy', 'gluten', 'shellfish'],
            },
          },
          isRawProtein: {
            type: 'boolean',
            description: 'True if the recipe cooks raw meat, poultry, fish, or shellfish.',
          },
          donenessNote: {
            type: 'string',
            description: 'Short food-safety or doneness reminder (e.g. "Cook chicken to 165°F internal temp").',
          },
          cookware: {
            type: 'string',
            description: 'Minimal cookware label, e.g. "1 skillet" or "No cooking needed".',
          },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', description: 'Short 2-5 word step heading.' },
                instruction: { type: 'string', description: 'Clear, calm, easy-to-follow instruction for a tired cook.' },
                durationSeconds: { type: 'integer', description: 'Approximate step time in seconds (15-600).' },
                tip: { type: 'string', description: 'Short practical tip (1 sentence max, or empty string).' },
              },
              required: ['title', 'instruction', 'durationSeconds', 'tip'],
            },
          },
        },
        required: [
          'title',
          'description',
          'prepMinutes',
          'cookMinutes',
          'servings',
          'usedIngredients',
          'missingPantryStaples',
          'allergens',
          'isRawProtein',
          'donenessNote',
          'cookware',
          'steps',
        ],
      },
    },
  },
  required: ['meals'],
};

const MEALS_SYSTEM_INSTRUCTION = `You are the fast-cooking meal planner inside FridgeSnap.
Given a list of scanned fridge ingredients, suggest exactly 3 genuinely tasty, practical meals a tired parent or late-night eater can cook right now.

Strict rules:
1. Every meal MUST have total time (prepMinutes + cookMinutes) <= 20 minutes. No exceptions.
2. Rely primarily on the provided fridge ingredients. Include at most 2 basic pantry staples in missingPantryStaples (such as oil, butter, salt, pepper, garlic powder).
3. Include at least one ultra-fast 10-12 minute option.
4. Provide 4 to 6 crisp, actionable step-by-step instructions per meal with realistic durationSeconds for each step.
5. Flag all relevant major allergens ONLY from: dairy, eggs, nuts, soy, gluten, shellfish.
6. Set isRawProtein: true whenever a meal uses raw meat, poultry, fish, or shellfish, and include a clear safe internal temp in donenessNote (e.g., 165°F for chicken/poultry, 145°F for fish).
7. Keep copy plain, warm, and concise. Never invent exotic missing ingredients.`;

function sanitizeMealsResult(raw: Record<string, unknown>, ownedPantry: string[] = []) {
  const ownedLower = ownedPantry.map((s) => s.toLowerCase().trim()).filter(Boolean);
  const isOwnedStaple = (staple: string) => {
    const lower = staple.toLowerCase().trim();
    return ownedLower.some(
      (owned) => owned === lower || (owned.length >= 4 && lower.includes(owned)) || (lower.length >= 4 && owned.includes(lower))
    );
  };

  const rawMeals = Array.isArray(raw.meals) ? raw.meals : [];
  const meals = rawMeals
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .slice(0, 4)
    .map((meal, mIdx) => {
      const rawPrep = typeof meal.prepMinutes === 'number' ? Math.round(meal.prepMinutes) : 4;
      const rawCook = typeof meal.cookMinutes === 'number' ? Math.round(meal.cookMinutes) : 10;
      const prepMinutes = Math.max(0, Math.min(10, rawPrep));
      const cookMinutes = Math.max(0, Math.min(20 - prepMinutes, rawCook));
      const totalMinutes = Math.max(1, prepMinutes + cookMinutes);

      const usedIngredients = Array.isArray(meal.usedIngredients)
        ? meal.usedIngredients
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 60))
            .slice(0, 12)
        : [];

      const missingPantryStaples = Array.isArray(meal.missingPantryStaples)
        ? meal.missingPantryStaples
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 40))
            .filter((s) => !isOwnedStaple(s))
            .slice(0, 2)
        : [];

      const allergens = Array.isArray(meal.allergens)
        ? [...new Set(meal.allergens.filter((a): a is string => typeof a === 'string' && VALID_ALLERGENS.has(a)))]
        : [];

      const rawSteps = Array.isArray(meal.steps) ? meal.steps : [];
      const steps = rawSteps
        .filter((st): st is Record<string, unknown> => Boolean(st) && typeof st === 'object')
        .slice(0, 8)
        .map((st, sIdx) => ({
          title: typeof st.title === 'string' && st.title.trim() ? st.title.trim().slice(0, 60) : `Step ${sIdx + 1}`,
          instruction:
            typeof st.instruction === 'string' && st.instruction.trim()
              ? st.instruction.trim().slice(0, 400)
              : 'Continue preparing the ingredients.',
          durationSeconds:
            typeof st.durationSeconds === 'number' && Number.isFinite(st.durationSeconds)
              ? Math.max(15, Math.min(900, Math.round(st.durationSeconds)))
              : 60,
          tip: typeof st.tip === 'string' ? st.tip.trim().slice(0, 180) : '',
        }));

      if (steps.length === 0) {
        steps.push({
          title: 'Combine and cook',
          instruction: 'Prep the scanned ingredients, cook briefly in a skillet until hot and safe to eat, then season and serve.',
          durationSeconds: totalMinutes * 60,
          tip: '',
        });
      }

      const isRawProtein = Boolean(meal.isRawProtein);
      const defaultDoneness = isRawProtein
        ? 'Cook protein fully to a safe internal temperature (165°F for poultry, 145°F for fish).'
        : 'Check freshness and serve hot or chilled right away.';

      return {
        id: `meal-${Date.now()}-${mIdx}`,
        title: typeof meal.title === 'string' && meal.title.trim() ? meal.title.trim().slice(0, 80) : 'Quick Fridge Meal',
        description: typeof meal.description === 'string' ? meal.description.trim().slice(0, 180) : '',
        prepMinutes,
        cookMinutes,
        totalMinutes,
        servings:
          typeof meal.servings === 'number' && Number.isFinite(meal.servings)
            ? Math.max(1, Math.min(6, Math.round(meal.servings)))
            : 2,
        usedIngredients,
        missingPantryStaples,
        allergens,
        isRawProtein,
        donenessNote:
          typeof meal.donenessNote === 'string' && meal.donenessNote.trim()
            ? meal.donenessNote.trim().slice(0, 160)
            : defaultDoneness,
        cookware: typeof meal.cookware === 'string' && meal.cookware.trim() ? meal.cookware.trim().slice(0, 40) : '1 pan',
        steps,
      };
    });

  return { meals };
}

const mealsCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();
const MEALS_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_MEALS_CACHE = 60;

export async function handleMeals(rawBody: unknown, clientIp: string): Promise<ApiResult> {
  if (isRateLimited(clientIp)) {
    return { status: 429, body: { error: 'Too many requests right now. Please wait a few seconds and try again.' } };
  }

  const ai = getAiClient();
  if (!ai) {
    return {
      status: 503,
      body: { error: 'Meal suggestions are not configured yet. Add GEMINI_API_KEY in environment settings.' },
    };
  }

  const VALID_DIETARY = new Set(['vegetarian', 'vegan', 'low-carb', 'high-protein']);
  const body = rawBody as {
    ingredients?: unknown;
    priorityIngredients?: unknown;
    avoidTitles?: unknown;
    dietaryFilters?: unknown;
    excludedAllergens?: unknown;
    pantryStaples?: unknown;
    servings?: unknown;
  } | undefined;

  if (!body || !Array.isArray(body.ingredients) || body.ingredients.length === 0) {
    return { status: 400, body: { error: 'Scan your fridge first so we have ingredients to cook with.' } };
  }

  const safeIngredients = body.ingredients
    .slice(0, 35)
    .map((item) => {
      if (typeof item === 'string') return item.trim().slice(0, 80);
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
        const qty = typeof obj.quantityHint === 'string' && obj.quantityHint.trim()
          ? ` (${obj.quantityHint.trim().slice(0, 30)})`
          : '';
        const rawFlag = obj.isRawProtein ? ' [raw protein]' : '';
        const allergens = Array.isArray(obj.allergens) && obj.allergens.length > 0
          ? ` [allergens: ${obj.allergens.filter((a): a is string => typeof a === 'string' && VALID_ALLERGENS.has(a)).join(', ')}]`
          : '';
        return name ? `${name}${qty}${rawFlag}${allergens}` : '';
      }
      return '';
    })
    .filter((s) => s.length > 0);

  if (safeIngredients.length === 0) {
    return { status: 400, body: { error: 'No valid ingredients were provided.' } };
  }

  const priorityIngredients = Array.isArray(body.priorityIngredients)
    ? [
        ...new Set(
          body.priorityIngredients
            .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
            .map((p) => p.trim().slice(0, 60))
        ),
      ].slice(0, 10)
    : [];

  const avoidTitles = Array.isArray(body.avoidTitles)
    ? body.avoidTitles
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().slice(0, 80))
        .slice(0, 8)
    : [];

  const dietaryFilters = Array.isArray(body.dietaryFilters)
    ? [
        ...new Set(
          body.dietaryFilters
            .filter((d): d is string => typeof d === 'string' && VALID_DIETARY.has(d))
        ),
      ]
    : [];

  const excludedAllergens = Array.isArray(body.excludedAllergens)
    ? [
        ...new Set(
          body.excludedAllergens
            .filter((a): a is string => typeof a === 'string' && VALID_ALLERGENS.has(a))
        ),
      ]
    : [];

  const pantryStaples = Array.isArray(body.pantryStaples)
    ? [
        ...new Set(
          body.pantryStaples
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 32))
        ),
      ].slice(0, 16)
    : [];

  const targetServings =
    typeof body.servings === 'number' && Number.isFinite(body.servings)
      ? Math.max(1, Math.min(4, Math.round(body.servings)))
      : 2;

  const promptLines = [
    `Available fridge ingredients:\n- ${safeIngredients.join('\n- ')}`,
    priorityIngredients.length > 0
      ? `PRIORITY ingredients to use up first (try to feature these prominently across the meals): ${priorityIngredients.join(', ')}.`
      : '',
    pantryStaples.length > 0
      ? `Pantry staples the user already has on hand (do NOT list these as missing staples): ${pantryStaples.join(', ')}.`
      : 'User did not list any pantry staples on hand — keep recipes ultra-simple and only list up to 2 basic missing staples if strictly necessary.',
    dietaryFilters.length > 0
      ? `STRICT dietary requirements: every meal must be ${dietaryFilters.join(' and ')}.`
      : '',
    excludedAllergens.length > 0
      ? `STRICT allergen exclusions: NEVER use or include ingredients containing ${excludedAllergens.join(', ')}. Double-check every step and sauce.`
      : '',
    `Target servings: ${targetServings} ${targetServings === 1 ? 'serving' : 'servings'} (set servings to ${targetServings} and include approximate quantities for ${targetServings} inside step instructions/usedIngredients where helpful).`,
    avoidTitles.length > 0
      ? `Please suggest 3 DIFFERENT fresh meal ideas (avoid repeating: ${avoidTitles.join(', ')}).`
      : 'Suggest 3 fast meal ideas using these ingredients.',
    'Remember: every meal total prep + cook time MUST be 20 minutes or less, and list at most 2 basic missing pantry staples.',
  ].filter(Boolean);

  const cacheKey = [
    safeIngredients.map((s) => s.toLowerCase()).sort().join('|'),
    priorityIngredients.map((s) => s.toLowerCase()).sort().join(','),
    dietaryFilters.slice().sort().join(','),
    excludedAllergens.slice().sort().join(','),
    pantryStaples.map((s) => s.toLowerCase()).sort().join(','),
    String(targetServings),
    avoidTitles.join('|'),
  ].join('::');

  if (avoidTitles.length === 0) {
    const cached = mealsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { status: 200, body: cached.payload };
    }
  }

  const startedAt = Date.now();
  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: MEALS_SYSTEM_INSTRUCTION,
      input: promptLines.join('\n\n'),
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: MEALS_RESPONSE_SCHEMA,
      },
      store: false,
    });

    const latencyMs = Date.now() - startedAt;
    const outputText = interaction.output_text?.trim();
    if (!outputText) {
      return { status: 502, body: { error: 'Could not generate meals right now. Please try again.' } };
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(outputText) as Record<string, unknown>;
    } catch {
      return { status: 502, body: { error: 'Could not read the suggested recipes. Please try again.' } };
    }

    const sanitized = sanitizeMealsResult(parsed, pantryStaples);
    if (sanitized.meals.length === 0) {
      return { status: 502, body: { error: 'No under-20-minute meals could be generated. Try refreshing.' } };
    }

    const responsePayload = {
      ...sanitized,
      latencyMs,
      generatedAt: new Date().toISOString(),
    };

    if (avoidTitles.length === 0) {
      const now = Date.now();
      if (mealsCache.size >= MAX_MEALS_CACHE) {
        for (const [key, entry] of mealsCache.entries()) {
          if (entry.expiresAt <= now) mealsCache.delete(key);
        }
        if (mealsCache.size >= MAX_MEALS_CACHE) {
          const oldest = mealsCache.keys().next().value;
          if (oldest) mealsCache.delete(oldest);
        }
      }
      mealsCache.set(cacheKey, {
        expiresAt: now + MEALS_CACHE_TTL_MS,
        payload: responsePayload,
      });
    }

    return { status: 200, body: responsePayload };
  } catch (err) {
    const mapped = getFriendlyError(err, 'meals');
    console.error('[FridgeSnap] /api/meals error:', err instanceof Error ? err.message : 'Unknown error');
    return { status: mapped.status, body: { error: mapped.message } };
  }
}

export async function handleScan(rawBody: unknown, clientIp: string): Promise<ApiResult> {
  if (isRateLimited(clientIp)) {
    return { status: 429, body: { error: 'You are scanning very quickly. Please wait a few seconds and try again.' } };
  }

  const ai = getAiClient();
  if (!ai) {
    return {
      status: 503,
      body: { error: 'Fridge scanning is not configured yet. Add GEMINI_API_KEY in environment settings.' },
    };
  }

  const body = rawBody as { imageBase64?: unknown; mimeType?: unknown } | undefined;
  if (!body || typeof body.imageBase64 !== 'string' || typeof body.mimeType !== 'string') {
    return { status: 400, body: { error: 'Please provide a valid fridge photo to scan.' } };
  }

  const mimeType = body.mimeType.trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return { status: 400, body: { error: 'Unsupported photo format. Use JPEG, PNG, or WebP.' } };
  }

  const cleanBase64 = body.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!cleanBase64 || cleanBase64.length > MAX_IMAGE_BASE64_BYTES) {
    return { status: 400, body: { error: 'Photo is empty or too large. Please try a smaller image.' } };
  }
  if (!/^[A-Za-z0-9+/=\s]+$/.test(cleanBase64.slice(0, 256))) {
    return { status: 400, body: { error: 'Invalid photo encoding.' } };
  }

  const startedAt = Date.now();
  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: SYSTEM_INSTRUCTION,
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: 'Scan this refrigerator photo and list the visible ingredients with confidence scores, allergens, raw-protein flags, shelf locations, and freshness notes. If it is blurry, dark, empty, or not a fridge, request a retake.',
        },
      ],
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SCAN_RESPONSE_SCHEMA,
      },
      store: false,
    });

    const latencyMs = Date.now() - startedAt;
    const outputText = interaction.output_text?.trim();
    if (!outputText) {
      return { status: 502, body: { error: 'The scanner returned an empty response. Please try again.' } };
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(outputText) as Record<string, unknown>;
    } catch {
      return { status: 502, body: { error: 'Could not read scan output. Please try scanning again.' } };
    }

    const sanitized = sanitizeScanResult(parsed);
    return {
      status: 200,
      body: {
        ...sanitized,
        latencyMs,
        scannedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const mapped = getFriendlyError(err, 'scan');
    console.error('[FridgeSnap] /api/scan error:', err instanceof Error ? err.message : 'Unknown error');
    return { status: mapped.status, body: { error: mapped.message } };
  }
}
