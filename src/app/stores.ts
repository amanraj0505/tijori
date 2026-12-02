/**
 * Zustand stores — UI + session state only, never persisted, never secrets (spec §13).
 */
import { create } from 'zustand';
import type { ItemSummary, ItemType } from '@/core/model';
import * as session from '@/services/session';
import * as vault from '@/services/vault';

export const useSession = create<session.SessionSnapshot & { onboarding: boolean; setOnboarding(v: boolean): void }>(set => ({
  hasVault: false,
  unlocked: false,
  lockReason: 'cold',
  prefs: null,
  biometricEnabled: false,
  pinEnabled: false,
  mustChangePassword: false,
  lastBackupAt: null,
  lastBackupItemCount: null,
  onboarding: false,
  setOnboarding: v => set({ onboarding: v }),
}));

/** Settings mirror the header prefs (spec §13 useSettings). */
export const useSettings = () => useSession(st => st.prefs);

interface VaultListState {
  filter: ItemType | null;
  query: string;
  items: ItemSummary[];
  favorites: ItemSummary[];
  results: ItemSummary[] | null;
  total: number;
  loaded: boolean;
  setFilter(t: ItemType | null): void;
  setQuery(q: string): void;
  refresh(): Promise<void>;
  clear(): void;
}

let searchTimer: ReturnType<typeof setTimeout> | null = null;

export const useVaultList = create<VaultListState>((set, get) => ({
  filter: null,
  query: '',
  items: [],
  favorites: [],
  results: null,
  total: 0,
  loaded: false,
  setFilter: t => {
    set({ filter: t });
    get().refresh();
  },
  setQuery: q => {
    set({ query: q });
    if (searchTimer) {
      clearTimeout(searchTimer);
    }
    searchTimer = setTimeout(() => {
      get().refresh();
    }, 80);
  },
  refresh: async () => {
    if (!session.isUnlocked()) {
      return;
    }
    const { filter, query } = get();
    try {
      const [items, favorites, total, results] = await Promise.all([
        vault.listItems(filter),
        vault.listFavorites(),
        vault.countItems(),
        query.trim() ? vault.searchItems(query, filter) : Promise.resolve(null),
      ]);
      set({ items, favorites, total, results, loaded: true });
    } catch {
      // Locked mid-flight.
    }
  },
  clear: () => set({ items: [], favorites: [], results: null, query: '', filter: null, total: 0, loaded: false }),
}));

/** Wire the session service to the stores. Call once at startup. */
export function bindStores(): void {
  session.subscribe(snap => useSession.setState(snap));
  session.onLock(() => {
    useVaultList.getState().clear();
    useSession.getState().setOnboarding(false);
  });
  useSession.setState(session.snapshot());
}
