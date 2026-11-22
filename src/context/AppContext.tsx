import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppData } from '../types/types';
import { emptyData, readStoredData, writeStoredData } from '../lib/data';

interface AppContextValue {
  data: AppData;
  update: (transform: (current: AppData) => AppData) => boolean;
  replace: (next: AppData) => boolean;
  storageError: string;
  notice: string;
  notify: (message: string) => void;
}
const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => {
    try { return { data: readStoredData(localStorage), error: '' }; }
    catch (error) {
      return { data: emptyData(), error: `A helyi adatok nem tölthetők be. A meglévő tárolót nem írjuk felül. ${error instanceof Error ? error.message : String(error)}` };
    }
  });
  const [data, setData] = useState(initial.data);
  const [storageError, setStorageError] = useState(initial.error);
  const [blocked, setBlocked] = useState(Boolean(initial.error));
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(timeout);
  }, [notice]);

  // Persist before updating the UI: a failed write never looks like a successful save.
  function persist(next: AppData): boolean {
    try {
      writeStoredData(localStorage, next);
      setData(next);
      setStorageError('');
      setBlocked(false);
      return true;
    } catch (error) {
      setStorageError(`A mentés sikertelen; a módosítás nem lett tárolva. Ellenőrizd a böngésző tárhelyét és készíts biztonsági mentést. ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }
  function update(transform: (current: AppData) => AppData): boolean {
    if (blocked) {
      setStorageError(`${initial.error} A folytatáshoz importálj érvényes mentést az Adatkezelés oldalon.`);
      return false;
    }
    return persist(transform(data));
  }
  return <AppContext.Provider value={{ data, update, replace: persist, storageError, notice, notify: setNotice }}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('Az AppProvider hiányzik.');
  return context;
}
