import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { AppData } from '../types/types';
import { createSupabaseCloud, DataStore } from '../lib/db';
import type { SyncStatus } from '../lib/db';
import { supabase } from '../lib/supabase';

interface AppContextValue {
  data: AppData;
  update: (transform: (current: AppData) => AppData) => boolean;
  replace: (next: AppData) => boolean;
  storageError: string;
  notice: string;
  notify: (message: string) => void;
  /** Cloud sync state for the header badge and the settings page. */
  sync: SyncStatus;
  /** Unified data service: async CRUD repositories, sync and authentication. */
  db: DataStore;
}
const AppContext = createContext<AppContextValue | null>(null);

/**
 * Loads LocalStorage synchronously on mount (instant UI, works offline). When Supabase is
 * configured and a user is signed in, the store then pulls/merges the cloud data in the background.
 */
export function AppProvider({ children }: { children: ReactNode }) {
  const [db] = useState(() => new DataStore(localStorage, supabase ? createSupabaseCloud(supabase) : null));
  const snapshot = useSyncExternalStore(db.subscribe, db.getSnapshot);
  const [notice, setNotice] = useState('');

  useEffect(() => db.start(), [db]);

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(timeout);
  }, [notice]);

  return <AppContext.Provider value={{
    data: snapshot.data,
    update: transform => db.update(transform),
    replace: next => db.replace(next),
    storageError: snapshot.storageError,
    notice, notify: setNotice,
    sync: snapshot.sync,
    db,
  }}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('Az AppProvider hiányzik.');
  return context;
}
