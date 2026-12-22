import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AlertTriangle, Moon, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountMenu, type SyncStatus } from './components/AccountMenu';
import { FavoriteMeals } from './components/FavoriteMeals';
import { GuidedCookingView } from './components/GuidedCookingView';
import { IngredientList } from './components/IngredientList';
import { MealSuggestions } from './components/MealSuggestions';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ScanHistory } from './components/ScanHistory';
import { ScannerPanel } from './components/ScannerPanel';
import { ScrollFridgeShowcase } from './components/ScrollFridgeShowcase';
import { ShoppingListSection } from './components/ShoppingListSection';
import { ToastBar, type ToastMessage } from './components/ToastBar';
import { STARTER_SCAN } from './data/seed';
import { auth, googleProvider } from './lib/firebase';
import {
  deleteCloudFavorite,
  deleteCloudScan,
  loadUserCloudData,
  sanitizeDocId,
  saveCloudFavorite,
  saveCloudScan,
  saveUserPreferences,
} from './lib/firestoreSync';
import type {
  AllergenType,
  DetectedIngredient,
  FridgeScanResult,
  IngredientCategory,
  MealPreferences,
  MealSuggestion,
  PersistedSession,
  RetakeReason,
  SampleFridgePhoto,
} from './types/fridge';
import {
  prepareFileForScan,
  prepareUrlForScan,
  type PreparedImage,
} from './utils/image';
import { getMealFavoriteKey, loadSession, saveSession } from './utils/storage';

interface ScanApiResponse {
  status: 'ok' | 'retake';
  retakeReason: RetakeReason;
  retakeMessage: string;
  retakeTips: string[];
  summary: string;
  ingredients: DetectedIngredient[];
  latencyMs: number;
  scannedAt: string;
  error?: string;
}

interface MealsApiResponse {
  meals: MealSuggestion[];
  generatedAt: string;
  error?: string;
}

const MAX_HISTORY_ITEMS = 8;
const MAX_FAVORITE_MEALS = 24;
const SCAN_TIMEOUT_MS = 30_000;
const MEALS_TIMEOUT_MS = 35_000;
const PREFS_SYNC_DEBOUNCE_MS = 1_200;
const SCAN_EDIT_SYNC_DEBOUNCE_MS = 1_200;
const THEME_KEY = 'fridgesnap_theme';

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage issues.
  }
  return 'light';
}

export default function App() {
  const [session, setSession] = useState<PersistedSession>(() => loadSession());
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [isScanning, setIsScanning] = useState(false);
  const [isGeneratingMeals, setIsGeneratingMeals] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [mealsError, setMealsError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [ingredientsDirty, setIngredientsDirty] = useState(false);
  const [preferencesDirty, setPreferencesDirty] = useState(false);
  const [activeSection, setActiveSection] = useState('meals');
  const [shoppingRemainingCount, setShoppingRemainingCount] = useState<number | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Firebase Auth & Cloud Sync state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const mealsAbortRef = useRef<AbortController | null>(null);
  const preferencesRef = useRef<MealPreferences>(session.preferences);
  const sessionRef = useRef<PersistedSession>(session);
  const toastTimerRef = useRef<number | null>(null);

  const cloudReadyRef = useRef(false);
  const hasPrefsDocRef = useRef(false);
  const knownScanIdsRef = useRef<Set<string>>(new Set());
  const knownFavoriteIdsRef = useRef<Set<string>>(new Set());
  const lastSyncedPrefsSigRef = useRef('');
  const prefsSyncTimerRef = useRef<number | null>(null);
  const scanEditTimerRef = useRef<number | null>(null);

  // Apply light/dark theme to <html> and sync browser theme-color
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0E1310' : '#F6F5F0');
    }
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage issues.
    }
  }, [theme]);

  const showToast = useCallback((text: string, onUndo?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, onUndo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, onUndo ? 5500 : 3000);
  }, []);

  useEffect(() => {
    preferencesRef.current = session.preferences;
    sessionRef.current = session;
  }, [session]);

  const activeScan = useMemo(
    () => session.scans.find((s) => s.id === session.activeScanId) || session.scans[0] || null,
    [session]
  );

  const priorityCount = useMemo(
    () => (activeScan?.ingredients || []).filter((i) => i.useFirst).length,
    [activeScan]
  );

  const selectedMeal = useMemo(() => {
    if (!session.selectedRecipeId) return null;
    return (
      activeScan?.meals?.find((m) => m.id === session.selectedRecipeId) ||
      session.favoriteMeals.find((m) => m.id === session.selectedRecipeId) ||
      null
    );
  }, [session.selectedRecipeId, session.favoriteMeals, activeScan]);

  const isSelectedMealFavorite = useMemo(() => {
    if (!selectedMeal) return false;
    const key = getMealFavoriteKey(selectedMeal);
    return session.favoriteMeals.some((m) => getMealFavoriteKey(m) === key);
  }, [selectedMeal, session.favoriteMeals]);

  const shoppingCount = useMemo(() => {
    const owned = session.preferences.pantryStaples.map((s) => s.toLowerCase().trim());
    const set = new Set<string>();
    for (const meal of [...(activeScan?.meals || []), ...session.favoriteMeals]) {
      for (const s of meal.missingPantryStaples || []) {
        const lower = s.toLowerCase().trim();
        if (!lower) continue;
        const hasIt = owned.some(
          (o) => o === lower || (o.length >= 4 && lower.includes(o)) || (lower.length >= 4 && o.includes(lower))
        );
        if (!hasIt) set.add(lower);
      }
    }
    return set.size;
  }, [activeScan?.meals, session.favoriteMeals, session.preferences.pantryStaples]);

  // Track active visible section for mobile bottom nav highlight
  useEffect(() => {
    if (selectedMeal) return;
    const ids = ['meals', 'scanner', 'ingredients', 'favorites', 'shopping'];
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: '-25% 0px -45% 0px', threshold: [0.1, 0.4] }
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [selectedMeal, session.favoriteMeals.length]);

  useEffect(() => {
    saveSession(session);
  }, [session]);

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
      mealsAbortRef.current?.abort();
      if (prefsSyncTimerRef.current) window.clearTimeout(prefsSyncTimerRef.current);
      if (scanEditTimerRef.current) window.clearTimeout(scanEditTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Auth listener + one-time cloud load/hydration
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        cloudReadyRef.current = false;
        hasPrefsDocRef.current = false;
        knownScanIdsRef.current = new Set();
        knownFavoriteIdsRef.current = new Set();
        lastSyncedPrefsSigRef.current = '';
        setSyncStatus('idle');
        return;
      }

      if (!nextUser.emailVerified) {
        cloudReadyRef.current = false;
        setSyncStatus('error');
        setAuthError('Please verify your Google account email to sync across devices.');
        return;
      }

      setSyncStatus('syncing');
      setAuthError(null);
      try {
        const cloud = await loadUserCloudData(nextUser.uid);
        hasPrefsDocRef.current = cloud.hasPrefsDoc;
        knownScanIdsRef.current = cloud.knownScanIds;
        knownFavoriteIdsRef.current = cloud.knownFavoriteIds;

        const currentLocal = sessionRef.current;

        if (cloud.hasPrefsDoc) {
          const mergedScans = [...cloud.scans];
          const cloudIds = new Set(cloud.scans.map((s) => s.id));
          for (const localScan of currentLocal.scans) {
            if (!localScan.isPreloaded && !cloudIds.has(localScan.id)) {
              mergedScans.push(localScan);
            }
          }
          const finalScans =
            mergedScans.length > 0
              ? mergedScans
                  .sort((a, b) => (Date.parse(b.scannedAt) || 0) - (Date.parse(a.scannedAt) || 0))
                  .slice(0, MAX_HISTORY_ITEMS)
              : currentLocal.scans;

          const favKeySet = new Set(cloud.favorites.map((m) => getMealFavoriteKey(m)));
          const mergedFavorites = [...cloud.favorites];
          for (const localFav of currentLocal.favoriteMeals) {
            const key = getMealFavoriteKey(localFav);
            if (!favKeySet.has(key)) {
              favKeySet.add(key);
              mergedFavorites.push(localFav);
            }
          }
          const finalFavorites = mergedFavorites.slice(0, MAX_FAVORITE_MEALS);
          const finalPrefs = cloud.preferences || currentLocal.preferences;
          const activeExists = finalScans.some((s) => s.id === cloud.activeScanId);
          const nextActiveId = activeExists ? cloud.activeScanId : finalScans[0].id;
          const activeForResume = finalScans.find((s) => s.id === nextActiveId);
          const recipeExists =
            Boolean(cloud.selectedRecipeId) &&
            (Boolean(activeForResume?.meals?.some((m) => m.id === cloud.selectedRecipeId)) ||
              finalFavorites.some((m) => m.id === cloud.selectedRecipeId));

          const nextState: PersistedSession = {
            version: currentLocal.version,
            activeScanId: nextActiveId,
            selectedRecipeId: recipeExists ? cloud.selectedRecipeId : null,
            currentStepIndex: recipeExists ? cloud.currentStepIndex : 0,
            scans: finalScans,
            favoriteMeals: finalFavorites,
            preferences: finalPrefs,
          };

          lastSyncedPrefsSigRef.current = JSON.stringify({
            p: finalPrefs,
            a: nextState.activeScanId,
            r: nextState.selectedRecipeId || '',
            s: nextState.currentStepIndex,
          });
          setSession(nextState);
        } else {
          await saveUserPreferences(
            nextUser.uid,
            currentLocal.preferences,
            currentLocal.activeScanId,
            currentLocal.selectedRecipeId,
            currentLocal.currentStepIndex,
            false
          );
          hasPrefsDocRef.current = true;
          lastSyncedPrefsSigRef.current = JSON.stringify({
            p: currentLocal.preferences,
            a: currentLocal.activeScanId,
            r: currentLocal.selectedRecipeId || '',
            s: currentLocal.currentStepIndex,
          });

          const realScans = currentLocal.scans.filter((s) => !s.isPreloaded).slice(0, MAX_HISTORY_ITEMS);
          for (const s of realScans) {
            const safeId = await saveCloudScan(nextUser.uid, s, knownScanIdsRef.current.has(s.id));
            knownScanIdsRef.current.add(safeId);
          }

          for (const fav of currentLocal.favoriteMeals.slice(0, MAX_FAVORITE_MEALS)) {
            const safeId = await saveCloudFavorite(
              nextUser.uid,
              fav,
              knownFavoriteIdsRef.current.has(fav.id)
            );
            knownFavoriteIdsRef.current.add(safeId);
          }
        }

        cloudReadyRef.current = true;
        setSyncStatus('synced');
      } catch (err) {
        console.error('Cloud sync init failed:', err);
        cloudReadyRef.current = false;
        setSyncStatus('error');
      }
    });

    return () => unsubscribe();
  }, []);

  // Debounced sync for preferences & active cooking pointer
  useEffect(() => {
    if (!user || !cloudReadyRef.current) return;
    const sig = JSON.stringify({
      p: session.preferences,
      a: session.activeScanId,
      r: session.selectedRecipeId || '',
      s: session.currentStepIndex,
    });
    if (sig === lastSyncedPrefsSigRef.current) return;

    if (prefsSyncTimerRef.current) window.clearTimeout(prefsSyncTimerRef.current);
    prefsSyncTimerRef.current = window.setTimeout(() => {
      prefsSyncTimerRef.current = null;
      if (!auth.currentUser || !cloudReadyRef.current) return;
      setSyncStatus('syncing');
      saveUserPreferences(
        auth.currentUser.uid,
        session.preferences,
        session.activeScanId,
        session.selectedRecipeId,
        session.currentStepIndex,
        hasPrefsDocRef.current
      )
        .then(() => {
          hasPrefsDocRef.current = true;
          lastSyncedPrefsSigRef.current = sig;
          setSyncStatus('synced');
        })
        .catch(() => {
          setSyncStatus('error');
        });
    }, PREFS_SYNC_DEBOUNCE_MS);
  }, [
    user,
    session.preferences,
    session.activeScanId,
    session.selectedRecipeId,
    session.currentStepIndex,
  ]);

  const persistScanToCloud = useCallback((scan: FridgeScanResult) => {
    if (!auth.currentUser || !cloudReadyRef.current || scan.isPreloaded) return;
    const uid = auth.currentUser.uid;
    const safeId = sanitizeDocId(scan.id, 'scan');
    const exists = knownScanIdsRef.current.has(safeId);
    setSyncStatus('syncing');
    saveCloudScan(uid, { ...scan, id: safeId }, exists)
      .then((savedId) => {
        knownScanIdsRef.current.add(savedId);
        setSyncStatus('synced');
      })
      .catch(() => {
        setSyncStatus('error');
      });
  }, []);

  const scheduleScanEditCloudSync = useCallback(
    (scanId: string) => {
      if (!auth.currentUser || !cloudReadyRef.current) return;
      if (scanEditTimerRef.current) window.clearTimeout(scanEditTimerRef.current);
      scanEditTimerRef.current = window.setTimeout(() => {
        scanEditTimerRef.current = null;
        const latest = sessionRef.current.scans.find((s) => s.id === scanId);
        if (latest && !latest.isPreloaded) {
          persistScanToCloud(latest);
        }
      }, SCAN_EDIT_SYNC_DEBOUNCE_MS);
    },
    [persistScanToCloud]
  );

  const handleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in · Syncing your fridge');
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // Quiet dismiss
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Pop-up was blocked by your browser. Allow pop-ups for this site and try again.');
      } else {
        setAuthError('Could not sign in right now. Please try again.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    if (prefsSyncTimerRef.current) window.clearTimeout(prefsSyncTimerRef.current);
    if (scanEditTimerRef.current) window.clearTimeout(scanEditTimerRef.current);
    try {
      await signOut(auth);
      showToast('Signed out · Saved locally');
    } catch {
      setAuthError('Could not sign out right now. Please try again.');
    }
  };

  const fetchMealsForScan = useCallback(
    async (
      scanId: string,
      ingredients: DetectedIngredient[],
      avoidTitles: string[] = [],
      prefsOverride?: MealPreferences
    ) => {
      if (ingredients.length === 0) return;

      mealsAbortRef.current?.abort();
      const controller = new AbortController();
      mealsAbortRef.current = controller;
      let didTimeout = false;
      const timeoutId = window.setTimeout(() => {
        didTimeout = true;
        controller.abort();
      }, MEALS_TIMEOUT_MS);

      const prefs = prefsOverride || preferencesRef.current;
      const priorityIngredients = ingredients.filter((i) => i.useFirst).map((i) => i.name);

      setMealsError(null);
      setIsGeneratingMeals(true);

      try {
        const response = await fetch('/api/meals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ingredients: ingredients.map((item) => ({
              name: item.name,
              quantityHint: item.quantityHint,
              isRawProtein: item.isRawProtein,
              allergens: item.allergens,
            })),
            priorityIngredients,
            avoidTitles,
            dietaryFilters: prefs.dietaryFilters,
            excludedAllergens: prefs.excludedAllergens,
            pantryStaples: prefs.pantryStaples,
            servings: prefs.servings,
          }),
          signal: controller.signal,
        });

        const payload = (await response.json().catch(() => null)) as MealsApiResponse | null;
        if (!response.ok || !payload || !Array.isArray(payload.meals)) {
          throw new Error(payload?.error || 'Could not suggest meals right now. Please try again.');
        }

        if (mealsAbortRef.current !== controller) return;

        setIngredientsDirty(false);
        setPreferencesDirty(false);

        const generatedAt = payload.generatedAt || new Date().toISOString();
        let updatedScanForCloud: FridgeScanResult | null = null;

        setSession((prev) => ({
          ...prev,
          selectedRecipeId:
            prev.activeScanId === scanId && avoidTitles.length > 0 ? null : prev.selectedRecipeId,
          currentStepIndex:
            prev.activeScanId === scanId && avoidTitles.length > 0 ? 0 : prev.currentStepIndex,
          scans: prev.scans.map((s) => {
            if (s.id !== scanId) return s;
            const nextScan: FridgeScanResult = {
              ...s,
              meals: payload.meals,
              mealsGeneratedAt: generatedAt,
            };
            updatedScanForCloud = nextScan;
            return nextScan;
          }),
        }));

        if (updatedScanForCloud) {
          persistScanToCloud(updatedScanForCloud);
        }
        showToast(`${payload.meals.length} fast meals ready`);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (didTimeout) {
            setMealsError('Generating recipes took too long. Tap to try again.');
          }
        } else {
          setMealsError(
            err instanceof Error ? err.message : 'Something went wrong while suggesting meals.'
          );
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (mealsAbortRef.current === controller) {
          mealsAbortRef.current = null;
          setIsGeneratingMeals(false);
        }
      }
    },
    [persistScanToCloud, showToast]
  );

  const runScan = useCallback(
    async (prepared: PreparedImage, label: string, displayImageUrl?: string) => {
      scanAbortRef.current?.abort();
      mealsAbortRef.current?.abort();
      if (scanEditTimerRef.current) {
        window.clearTimeout(scanEditTimerRef.current);
        scanEditTimerRef.current = null;
      }
      const controller = new AbortController();
      scanAbortRef.current = controller;

      let didTimeout = false;
      const timeoutId = window.setTimeout(() => {
        didTimeout = true;
        controller.abort();
      }, SCAN_TIMEOUT_MS);

      setScanError(null);
      setMealsError(null);
      setIngredientsDirty(false);
      setPreferencesDirty(false);
      setIsCameraOpen(false);
      setPreviewUrl(displayImageUrl || prepared.dataUrl);
      setIsScanning(true);

      try {
        const response = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: prepared.base64,
            mimeType: prepared.mimeType,
          }),
          signal: controller.signal,
        });

        const payload = (await response.json().catch(() => null)) as ScanApiResponse | null;

        if (!response.ok || !payload) {
          throw new Error(
            payload?.error || 'Could not scan that photo right now. Please try again.'
          );
        }

        if (scanAbortRef.current !== controller) return;

        const storedUrl = displayImageUrl?.startsWith('/')
          ? displayImageUrl
          : prepared.thumbnailUrl;

        const newScan: FridgeScanResult = {
          id: `scan-${Date.now()}`,
          label,
          status: payload.status,
          retakeReason: payload.retakeReason || 'none',
          retakeMessage: payload.retakeMessage || '',
          retakeTips: Array.isArray(payload.retakeTips) ? payload.retakeTips : [],
          summary: payload.summary || '',
          ingredients: Array.isArray(payload.ingredients) ? payload.ingredients : [],
          meals: [],
          latencyMs: typeof payload.latencyMs === 'number' ? payload.latencyMs : 0,
          scannedAt: payload.scannedAt || new Date().toISOString(),
          imageUrl: storedUrl,
          thumbnailUrl: storedUrl,
          isSample: Boolean(displayImageUrl?.startsWith('/')),
          isPreloaded: false,
        };

        setSession((prev) => ({
          ...prev,
          activeScanId: newScan.id,
          selectedRecipeId: null,
          currentStepIndex: 0,
          scans: [newScan, ...prev.scans.filter((s) => !s.isPreloaded)].slice(0, MAX_HISTORY_ITEMS),
        }));
        persistScanToCloud(newScan);
        setPreviewUrl(displayImageUrl || prepared.dataUrl);
        setIsScanning(false);

        if (newScan.status === 'ok' && newScan.ingredients.length > 0) {
          showToast(`Found ${newScan.ingredients.length} ingredients`);
          void fetchMealsForScan(newScan.id, newScan.ingredients);
          if (window.innerWidth < 1024) {
            document.getElementById('meals')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        } else if (window.innerWidth < 1024) {
          document.getElementById('scanner')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (didTimeout) {
            setScanError('The scan took too long. Please try again with a smaller or clearer photo.');
          }
        } else {
          setScanError(
            err instanceof Error ? err.message : 'Something went wrong while scanning your photo.'
          );
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (scanAbortRef.current === controller) {
          scanAbortRef.current = null;
          setIsScanning(false);
        }
      }
    },
    [fetchMealsForScan, persistScanToCloud, showToast]
  );

  const handleFile = useCallback(
    async (file: File) => {
      setScanError(null);
      try {
        const prepared = await prepareFileForScan(file);
        const cleanLabel = file.name
          ? file.name.replace(/\.[^/.]+$/, '').slice(0, 32) || 'Uploaded fridge'
          : 'Uploaded fridge';
        await runScan(prepared, cleanLabel);
      } catch (err) {
        setScanError(err instanceof Error ? err.message : 'Could not open that photo.');
      }
    },
    [runScan]
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void handleFile(file);
    }
  };

  const handleCameraCapture = useCallback(
    async (prepared: PreparedImage) => {
      const timeLabel = new Date().toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      });
      await runScan(prepared, `Camera snap (${timeLabel})`);
    },
    [runScan]
  );

  const handleSelectSample = useCallback(
    async (sample: SampleFridgePhoto) => {
      setScanError(null);
      try {
        const prepared = await prepareUrlForScan(sample.imageUrl);
        await runScan(prepared, sample.title, sample.imageUrl);
      } catch (err) {
        setScanError(err instanceof Error ? err.message : 'Could not load sample fridge photo.');
      }
    },
    [runScan]
  );

  const handleRescanActive = useCallback(async () => {
    const targetSrc = previewUrl || activeScan?.imageUrl || '';
    if (!targetSrc || !activeScan) return;
    setScanError(null);
    try {
      const prepared = await prepareUrlForScan(targetSrc);
      const label = activeScan.isPreloaded
        ? activeScan.label.replace(/\s*\(Starter example\)/i, '')
        : activeScan.label;
      const keepPath = activeScan.imageUrl.startsWith('/') ? activeScan.imageUrl : undefined;
      await runScan(prepared, label, keepPath);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Could not rescan that photo.');
    }
  }, [activeScan, previewUrl, runScan]);

  const handleGenerateMeals = (options?: { keepAvoid?: boolean }) => {
    if (!activeScan || activeScan.ingredients.length === 0) return;
    const avoidTitles =
      options?.keepAvoid !== false ? (activeScan.meals || []).map((m) => m.title) : [];
    void fetchMealsForScan(activeScan.id, activeScan.ingredients, avoidTitles);
  };

  const handleChangePreferences = (next: MealPreferences) => {
    setSession((prev) => ({
      ...prev,
      preferences: next,
    }));
    setPreferencesDirty(true);
  };

  const handleAddIngredient = (input: {
    name: string;
    quantityHint: string;
    category: IngredientCategory;
    isRawProtein: boolean;
    allergens: AllergenType[];
  }) => {
    if (!activeScan) return;
    const newItem: DetectedIngredient = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name,
      quantityHint: input.quantityHint,
      category: input.category,
      confidence: 'High',
      confidencePct: 100,
      allergens: input.allergens,
      isRawProtein: input.isRawProtein,
      shelfLocation: 'Added manually',
      freshnessNote: 'Confirm freshness before cooking',
      isManual: true,
    };

    setSession((prev) => ({
      ...prev,
      scans: prev.scans.map((scan) =>
        scan.id === activeScan.id
          ? {
              ...scan,
              status: 'ok',
              ingredients: [newItem, ...scan.ingredients],
            }
          : scan
      ),
    }));
    setIngredientsDirty(true);
    scheduleScanEditCloudSync(activeScan.id);
    showToast(`Added ${input.name}`);
  };

  const handleUpdateIngredient = (
    ingredientId: string,
    patch: Partial<
      Pick<
        DetectedIngredient,
        'name' | 'quantityHint' | 'category' | 'isRawProtein' | 'allergens' | 'useFirst'
      >
    >
  ) => {
    if (!activeScan) return;
    setSession((prev) => ({
      ...prev,
      scans: prev.scans.map((scan) =>
        scan.id === activeScan.id
          ? {
              ...scan,
              ingredients: scan.ingredients.map((item) =>
                item.id === ingredientId
                  ? { ...item, ...patch, confidence: 'High', confidencePct: 100 }
                  : item
              ),
            }
          : scan
      ),
    }));
    setIngredientsDirty(true);
    scheduleScanEditCloudSync(activeScan.id);
    showToast('Updated ingredient');
  };

  const handleToggleUseFirst = (ingredientId: string) => {
    if (!activeScan) return;
    const target = activeScan.ingredients.find((i) => i.id === ingredientId);
    if (!target) return;
    const nextFlag = !target.useFirst;
    setSession((prev) => ({
      ...prev,
      scans: prev.scans.map((scan) =>
        scan.id === activeScan.id
          ? {
              ...scan,
              ingredients: scan.ingredients.map((item) =>
                item.id === ingredientId ? { ...item, useFirst: nextFlag } : item
              ),
            }
          : scan
      ),
    }));
    setIngredientsDirty(true);
    scheduleScanEditCloudSync(activeScan.id);
    showToast(
      nextFlag
        ? `Marked ${target.name} to use first`
        : `Unmarked ${target.name}`
    );
  };

  const handleRemoveIngredient = (ingredientId: string) => {
    if (!activeScan) return;
    const removed = activeScan.ingredients.find((i) => i.id === ingredientId);
    const scanId = activeScan.id;
    setSession((prev) => ({
      ...prev,
      scans: prev.scans.map((scan) =>
        scan.id === scanId
          ? {
              ...scan,
              ingredients: scan.ingredients.filter((item) => item.id !== ingredientId),
            }
          : scan
      ),
    }));
    setIngredientsDirty(true);
    scheduleScanEditCloudSync(scanId);

    if (removed) {
      showToast(`Removed ${removed.name}`, () => {
        setSession((prev) => ({
          ...prev,
          scans: prev.scans.map((scan) =>
            scan.id === scanId && !scan.ingredients.some((i) => i.id === removed.id)
              ? { ...scan, ingredients: [removed, ...scan.ingredients] }
              : scan
          ),
        }));
        setIngredientsDirty(true);
        scheduleScanEditCloudSync(scanId);
      });
    }
  };

  const handleToggleFavorite = (meal: MealSuggestion) => {
    const key = getMealFavoriteKey(meal);
    const existingFav = session.favoriteMeals.find((m) => getMealFavoriteKey(m) === key);

    setSession((prev) => {
      const exists = prev.favoriteMeals.some((m) => getMealFavoriteKey(m) === key);
      const nextFavorites = exists
        ? prev.favoriteMeals.filter((m) => getMealFavoriteKey(m) !== key)
        : [meal, ...prev.favoriteMeals].slice(0, MAX_FAVORITE_MEALS);
      return {
        ...prev,
        favoriteMeals: nextFavorites,
      };
    });

    if (existingFav) {
      showToast(`Removed ${meal.title}`, () => {
        const restoreKey = getMealFavoriteKey(existingFav);
        setSession((prev) => {
          if (prev.favoriteMeals.some((m) => getMealFavoriteKey(m) === restoreKey)) return prev;
          return {
            ...prev,
            favoriteMeals: [existingFav, ...prev.favoriteMeals].slice(0, MAX_FAVORITE_MEALS),
          };
        });
        if (auth.currentUser && cloudReadyRef.current) {
          const safeId = sanitizeDocId(existingFav.id, 'meal');
          void saveCloudFavorite(
            auth.currentUser.uid,
            existingFav,
            knownFavoriteIdsRef.current.has(safeId)
          ).then((savedId) => knownFavoriteIdsRef.current.add(savedId));
        }
      });
    } else {
      showToast('Saved to favorites');
    }

    if (auth.currentUser && cloudReadyRef.current) {
      const uid = auth.currentUser.uid;
      setSyncStatus('syncing');
      if (existingFav) {
        const safeId = sanitizeDocId(existingFav.id, 'meal');
        deleteCloudFavorite(uid, safeId)
          .then(() => {
            knownFavoriteIdsRef.current.delete(safeId);
            setSyncStatus('synced');
          })
          .catch(() => setSyncStatus('error'));
      } else {
        const safeId = sanitizeDocId(meal.id, 'meal');
        saveCloudFavorite(uid, meal, knownFavoriteIdsRef.current.has(safeId))
          .then((savedId) => {
            knownFavoriteIdsRef.current.add(savedId);
            setSyncStatus('synced');
          })
          .catch(() => setSyncStatus('error'));
      }
    }
  };

  const handleSelectMeal = (meal: MealSuggestion) => {
    setSession((prev) => ({
      ...prev,
      selectedRecipeId: meal.id,
      currentStepIndex: prev.selectedRecipeId === meal.id ? prev.currentStepIndex : 0,
    }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleChangeStep = (nextIndex: number) => {
    setSession((prev) => ({
      ...prev,
      currentStepIndex: Math.max(0, nextIndex),
    }));
  };

  const handleCloseCooking = () => {
    setSession((prev) => ({
      ...prev,
      selectedRecipeId: null,
      currentStepIndex: 0,
    }));
    window.setTimeout(() => {
      document.getElementById('meals')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const handleOpenCamera = () => {
    setScanError(null);
    setSession((prev) => ({ ...prev, selectedRecipeId: null, currentStepIndex: 0 }));
    setIsCameraOpen(true);
    window.setTimeout(() => {
      document.getElementById('scanner')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const handleTriggerUpload = () => {
    fileInputRef.current?.click();
  };

  const abortInFlight = useCallback(() => {
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    mealsAbortRef.current?.abort();
    mealsAbortRef.current = null;
    if (scanEditTimerRef.current) {
      window.clearTimeout(scanEditTimerRef.current);
      scanEditTimerRef.current = null;
    }
    setIsScanning(false);
    setIsGeneratingMeals(false);
  }, []);

  const handleSelectHistory = (scanId: string) => {
    const chosen = session.scans.find((s) => s.id === scanId);
    if (!chosen) return;
    abortInFlight();
    setIsCameraOpen(false);
    setScanError(null);
    setMealsError(null);
    setIngredientsDirty(false);
    setPreferencesDirty(false);
    setPreviewUrl(chosen.imageUrl || '');
    setSession((prev) => ({
      ...prev,
      activeScanId: scanId,
      selectedRecipeId: null,
      currentStepIndex: 0,
    }));
  };

  const handleDeleteHistory = (scanId: string) => {
    const targetScan = session.scans.find((s) => s.id === scanId);
    const remaining = session.scans.filter((s) => s.id !== scanId);
    const removedActive = session.activeScanId === scanId;
    if (removedActive) {
      abortInFlight();
      setIngredientsDirty(false);
      setPreferencesDirty(false);
    }

    if (auth.currentUser && cloudReadyRef.current && targetScan && !targetScan.isPreloaded) {
      const safeId = sanitizeDocId(scanId, 'scan');
      if (knownScanIdsRef.current.has(safeId)) {
        setSyncStatus('syncing');
        deleteCloudScan(auth.currentUser.uid, safeId)
          .then(() => {
            knownScanIdsRef.current.delete(safeId);
            setSyncStatus('synced');
          })
          .catch(() => setSyncStatus('error'));
      }
    }

    if (remaining.length === 0) {
      setPreviewUrl('');
      setSession((prev) => ({
        ...prev,
        activeScanId: STARTER_SCAN.id,
        selectedRecipeId: null,
        currentStepIndex: 0,
        scans: [STARTER_SCAN],
      }));
      return;
    }

    const nextActive = removedActive ? remaining[0].id : session.activeScanId;
    if (removedActive) {
      setPreviewUrl(remaining[0].imageUrl || '');
    }
    setSession((prev) => ({
      ...prev,
      activeScanId: nextActive,
      selectedRecipeId: removedActive ? null : prev.selectedRecipeId,
      currentStepIndex: removedActive ? 0 : prev.currentStepIndex,
      scans: remaining,
    }));
    showToast(targetScan ? `Removed ${targetScan.label}` : 'Removed scan');
  };

  const handleClearHistory = () => {
    const toDelete = session.scans.filter((s) => !s.isPreloaded);
    abortInFlight();
    setIsCameraOpen(false);
    setScanError(null);
    setMealsError(null);
    setIngredientsDirty(false);
    setPreferencesDirty(false);
    setPreviewUrl('');
    setSession((prev) => ({
      ...prev,
      activeScanId: STARTER_SCAN.id,
      selectedRecipeId: null,
      currentStepIndex: 0,
      scans: [STARTER_SCAN],
    }));

    if (auth.currentUser && cloudReadyRef.current && toDelete.length > 0) {
      const uid = auth.currentUser.uid;
      Promise.all(
        toDelete.map((scan) => {
          const safeId = sanitizeDocId(scan.id, 'scan');
          if (!knownScanIdsRef.current.has(safeId)) return Promise.resolve();
          return deleteCloudScan(uid, safeId).then(() => {
            knownScanIdsRef.current.delete(safeId);
          });
        })
      )
        .then(() => setSyncStatus('synced'))
        .catch(() => setSyncStatus('error'));
    }
    showToast('Reset to starter example');
  };

  const navigateToSection = (sectionId: string) => {
    const scrollTarget = () => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActiveSection(sectionId);
      } else if (sectionId === 'favorites') {
        document.getElementById('meals')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        showToast('Bookmark any meal to save it here');
      }
    };

    if (selectedMeal) {
      setSession((prev) => ({ ...prev, selectedRecipeId: null, currentStepIndex: 0 }));
      window.setTimeout(scrollTarget, 50);
    } else {
      scrollTarget();
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink transition-colors duration-200">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileInputChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/88 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:gap-6 sm:px-6 lg:px-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              if (selectedMeal) {
                setSession((prev) => ({ ...prev, selectedRecipeId: null, currentStepIndex: 0 }));
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
            FridgeSnap
          </a>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-6 text-sm font-medium text-ink-muted md:flex"
          >
            <button
              type="button"
              onClick={() => navigateToSection('meals')}
              className="transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Meals
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('scanner')}
              className="transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Scanner
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('ingredients')}
              className="transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Ingredients
            </button>
            {session.favoriteMeals.length > 0 && (
              <button
                type="button"
                onClick={() => navigateToSection('favorites')}
                className="transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Saved
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateToSection('shopping')}
              className="transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              List
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <AccountMenu
              user={user}
              authReady={authReady}
              isSigningIn={isSigningIn}
              syncStatus={syncStatus}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
            />

            <button
              type="button"
              onClick={handleOpenCamera}
              disabled={isScanning}
              className="min-h-[40px] shrink-0 rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover active:scale-[0.98] disabled:opacity-55 whitespace-nowrap sm:px-4"
            >
              Take photo
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        id="top"
        className="mx-auto flex max-w-6xl flex-col gap-10 px-4 pb-24 pt-4 sm:gap-12 sm:px-6 sm:pt-6 md:pb-14 lg:px-8"
      >
        {authError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl bg-warn-tint px-4 py-3 text-sm text-warn"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="leading-snug">{authError}</p>
            </div>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="shrink-0 text-xs font-medium underline underline-offset-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {selectedMeal ? (
          <GuidedCookingView
            meal={selectedMeal}
            currentStepIndex={session.currentStepIndex}
            isFavorite={isSelectedMealFavorite}
            defaultServings={session.preferences.servings}
            onToggleFavorite={handleToggleFavorite}
            onChangeStep={handleChangeStep}
            onClose={handleCloseCooking}
            onNotify={(msg) => showToast(msg)}
          />
        ) : (
          <>
            {/* Scroll-driven 3D fridge opening & phone scanning animation */}
            <ScrollFridgeShowcase
              onStartScan={handleOpenCamera}
              onJumpToMeals={() => navigateToSection('meals')}
            />

            <MealSuggestions
              activeScan={activeScan}
              isScanning={isScanning}
              isGeneratingMeals={isGeneratingMeals}
              mealsError={mealsError}
              selectedRecipeId={session.selectedRecipeId}
              currentStepIndex={session.currentStepIndex}
              preferences={session.preferences}
              preferencesDirty={preferencesDirty}
              ingredientsDirty={ingredientsDirty}
              favoriteMeals={session.favoriteMeals}
              priorityCount={priorityCount}
              onChangePreferences={handleChangePreferences}
              onGenerateMeals={handleGenerateMeals}
              onSelectMeal={handleSelectMeal}
              onToggleFavorite={handleToggleFavorite}
              onDismissError={() => setMealsError(null)}
            />

            <div className="grid grid-cols-1 gap-6 border-t border-line pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start lg:gap-8">
              <ScannerPanel
                activeScan={activeScan}
                previewUrl={previewUrl}
                isScanning={isScanning}
                isCameraOpen={isCameraOpen}
                scanError={scanError}
                onOpenCamera={handleOpenCamera}
                onCloseCamera={() => setIsCameraOpen(false)}
                onTriggerUpload={handleTriggerUpload}
                onCameraCapture={handleCameraCapture}
                onDropFile={(file) => void handleFile(file)}
                onRescanActive={() => void handleRescanActive()}
                onSelectSample={(sample) => void handleSelectSample(sample)}
                onDismissError={() => setScanError(null)}
              />

              <IngredientList
                activeScan={activeScan}
                isScanning={isScanning}
                isGeneratingMeals={isGeneratingMeals}
                ingredientsDirty={ingredientsDirty}
                onStartScan={handleOpenCamera}
                onAddIngredient={handleAddIngredient}
                onUpdateIngredient={handleUpdateIngredient}
                onToggleUseFirst={handleToggleUseFirst}
                onRemoveIngredient={handleRemoveIngredient}
                onRefreshMeals={() => handleGenerateMeals({ keepAvoid: false })}
              />
            </div>

            <FavoriteMeals
              favorites={session.favoriteMeals}
              selectedRecipeId={session.selectedRecipeId}
              onSelectMeal={handleSelectMeal}
              onRemoveFavorite={handleToggleFavorite}
            />

            <ShoppingListSection
              activeMeals={activeScan?.meals || []}
              favoriteMeals={session.favoriteMeals}
              pantryStaples={session.preferences.pantryStaples}
              onNotify={(msg) => showToast(msg)}
              onRemainingCountChange={setShoppingRemainingCount}
            />

            <ScanHistory
              scans={session.scans}
              activeScanId={activeScan?.id || ''}
              onSelectScan={handleSelectHistory}
              onDeleteScan={handleDeleteHistory}
              onClearHistory={handleClearHistory}
            />
          </>
        )}
      </main>

      {/* Native-style mobile bottom tab bar */}
      {!selectedMeal && (
        <MobileBottomNav
          activeSection={activeSection}
          favoriteCount={session.favoriteMeals.length}
          shoppingCount={shoppingRemainingCount ?? shoppingCount}
          onNavigate={navigateToSection}
        />
      )}

      {/* Lightweight floating toast notification with Undo */}
      <ToastBar toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
