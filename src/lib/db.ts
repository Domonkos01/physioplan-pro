import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppData, Exercise, Patient, PatientNote, Plan, Therapist, TherapyEvent } from '../types/types';
import { initialExercises } from '../data/initialExercises';
import { emptyData, missingBuiltInExercises, noteSchema, readStoredData, STORAGE_KEY, validateData, writeStoredData } from './data';

/**
 * Unified, local-first data service.
 *
 * - LocalStorage (`STORAGE_KEY`) is always the synchronous source of truth for the UI, so the
 *   app works fully offline and without Supabase.
 * - Every local change records the affected rows in a persistent outbox (`SYNC_META_KEY`).
 * - When Supabase is configured and a user is signed in, the outbox is pushed in the
 *   background (debounced) and a full pull merges remote rows with still-unsynced local rows.
 *   Conflict policy: last writer wins per row; unsynced local edits win over the pulled state.
 */

export const SYNC_META_KEY = 'physioplan-pro-sync-v1';
export const COLLECTIONS = ['patients', 'exercises', 'plans', 'notes', 'events'] as const;
export type Collection = typeof COLLECTIONS[number];
type Table = Collection | 'profile';
interface EntityMap { patients: Patient; exercises: Exercise; plans: Plan; notes: PatientNote; events: TherapyEvent }

// Parents first on upsert, children first on delete, to satisfy the foreign keys.
const UPSERT_ORDER: Table[] = ['profile', 'patients', 'exercises', 'plans', 'notes', 'events'];
const DELETE_ORDER: Collection[] = ['events', 'notes', 'plans', 'exercises', 'patients'];
const PROFILE_KEY = 'profile:me';

export interface RemoteSnapshot {
  patients: Patient[];
  exercises: Exercise[];
  plans: Plan[];
  notes: PatientNote[];
  events: TherapyEvent[];
  therapist: Therapist | null;
}

export interface CloudUser { id: string; email: string | null }
export type AuthEvent = 'initial' | 'signed-in' | 'signed-out';

/** Minimal backend contract; `createSupabaseCloud` implements it, tests use an in-memory fake. */
export interface CloudAdapter {
  currentUser(): Promise<CloudUser | null>;
  fetchAll(userId: string): Promise<RemoteSnapshot>;
  upsert(userId: string, table: Table, items: unknown[], ignoreDuplicates?: boolean): Promise<void>;
  remove(userId: string, table: Collection, ids: string[]): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }>;
  signOut(): Promise<void>;
  onAuthChange(callback: (event: AuthEvent) => void): () => void;
}

export class CloudError extends Error {
  readonly code: string;
  readonly network: boolean;
  constructor(message: string, code = '', network = false) {
    super(message);
    this.code = code;
    this.network = network;
  }
}

export type SyncState = 'local-only' | 'connecting' | 'signed-out' | 'syncing' | 'synced' | 'offline' | 'error';
export interface SyncStatus {
  state: SyncState;
  configured: boolean;
  email: string | null;
  /** Number of local rows not yet confirmed by the cloud. */
  pending: number;
  lastSyncedAt: string | null;
  message: string;
}

export interface StoreSnapshot {
  data: AppData;
  storageError: string;
  sync: SyncStatus;
}

interface SyncMeta {
  /** Account the local database is linked to; `null` = never synced (local-only data). */
  userId: string | null;
  /** Dirty row keys (`table:id`) → change sequence, used to acknowledge only unchanged rows. */
  outbox: Record<string, number>;
  seq: number;
  lastSyncedAt: string | null;
}

/** Async CRUD for one collection. Writes resolve once the change is stored locally. */
export interface Repository<T extends { id: string }> {
  list(): Promise<T[]>;
  get(id: string): Promise<T | undefined>;
  save(item: T): Promise<T>;
  remove(id: string): Promise<void>;
}

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const keyOf = (table: Table, id: string) => `${table}:${id}`;
const sameJson = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const builtInsById = new Map(initialExercises.map(item => [item.id, item]));

function isUnchangedBuiltIn(exercise: Exercise): boolean {
  const builtIn = builtInsById.get(exercise.id);
  return !!builtIn && (Object.keys(builtIn) as (keyof Exercise)[]).every(key => sameJson(builtIn[key], exercise[key]));
}

function parseKey(key: string): [Table, string] {
  const index = key.indexOf(':');
  return [key.slice(0, index) as Table, key.slice(index + 1)];
}

function readMeta(storage: Pick<Storage, 'getItem'>): SyncMeta {
  const fallback: SyncMeta = { userId: null, outbox: {}, seq: 0, lastSyncedAt: null };
  try {
    const value = JSON.parse(storage.getItem(SYNC_META_KEY) ?? 'null') as Partial<SyncMeta> | null;
    if (!value || typeof value !== 'object' || typeof value.outbox !== 'object' || value.outbox === null) return fallback;
    return {
      userId: typeof value.userId === 'string' ? value.userId : null,
      outbox: value.outbox, seq: Number(value.seq) || 0,
      lastSyncedAt: typeof value.lastSyncedAt === 'string' ? value.lastSyncedAt : null,
    };
  } catch {
    // Unreadable metadata: treat local data as unlinked, so the next sync re-uploads everything.
    return fallback;
  }
}

/** Row keys whose content differs between two database states (including deletions). */
export function changedKeys(prev: AppData, next: AppData): string[] {
  const keys: string[] = [];
  for (const collection of COLLECTIONS) {
    const before = new Map<string, unknown>(prev[collection].map(item => [item.id, item]));
    const after = new Map<string, unknown>(next[collection].map(item => [item.id, item]));
    for (const id of new Set([...before.keys(), ...after.keys()])) {
      if (!sameJson(before.get(id), after.get(id))) keys.push(keyOf(collection, id));
    }
  }
  if (!sameJson(prev.therapist, next.therapist)) keys.push(PROFILE_KEY);
  return keys;
}

function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some(existing => existing.id === item.id) ? items.map(existing => existing.id === item.id ? item : existing) : [...items, item];
}

export class DataStore {
  readonly patients: Repository<Patient>;
  readonly exercises: Repository<Exercise>;
  readonly plans: Repository<Plan>;
  readonly notes: Repository<PatientNote>;
  readonly events: Repository<TherapyEvent>;

  private snapshot: StoreSnapshot;
  private meta: SyncMeta;
  private blocked: boolean;
  private readonly loadError: string;
  private readonly listeners = new Set<() => void>();
  private queue: Promise<void> = Promise.resolve();
  private pushTimer: ReturnType<typeof setTimeout> | undefined;
  private clearingLocal = false;
  private readonly pushDelayMs: number;
  private readonly storage: Storage;
  private readonly cloud: CloudAdapter | null;

  constructor(storage: Storage, cloud: CloudAdapter | null, options: { pushDelayMs?: number } = {}) {
    this.storage = storage;
    this.cloud = cloud;
    this.pushDelayMs = options.pushDelayMs ?? 800;
    let data: AppData;
    let loadError = '';
    try { data = readStoredData(storage); }
    catch (error) {
      data = emptyData();
      loadError = `A helyi adatok nem tölthetők be. A meglévő tárolót nem írjuk felül. ${errorText(error)}`;
    }
    this.loadError = loadError;
    this.blocked = Boolean(loadError);
    this.meta = readMeta(storage);
    this.snapshot = {
      data, storageError: loadError,
      sync: {
        state: cloud ? 'connecting' : 'local-only', configured: Boolean(cloud), email: null,
        pending: Object.keys(this.meta.outbox).length, lastSyncedAt: this.meta.lastSyncedAt,
        message: cloud ? 'Kapcsolódás a felhőhöz…' : 'A Supabase nincs beállítva; az adatok csak ebben a böngészőben vannak.',
      },
    };
    this.patients = this.repository('patients');
    this.exercises = this.repository('exercises');
    this.plans = this.repository('plans');
    this.notes = this.repository('notes');
    this.events = this.repository('events');
  }

  // ---- React integration (useSyncExternalStore) ----
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getSnapshot = (): StoreSnapshot => this.snapshot;
  get data(): AppData { return this.snapshot.data; }

  /** Attaches auth/online/visibility listeners. Returns a cleanup function. */
  start(): () => void {
    if (!this.cloud) return () => {};
    const unsubscribe = this.cloud.onAuthChange(event => {
      if (event === 'signed-out') {
        this.setSync({ state: 'signed-out', email: null, message: 'Jelentkezz be a felhőszinkronizáláshoz. Addig az adatok helyben mentődnek.' });
      } else {
        // Defer: Supabase auth callbacks must not await other Supabase calls directly.
        setTimeout(() => { void this.sync(); }, 0);
      }
    });
    const online = () => { void this.sync(); };
    const offline = () => { this.setSync({ state: 'offline', message: 'Nincs internetkapcsolat. A módosítások helyben mentődnek és később szinkronizálódnak.' }); };
    const visible = () => {
      const last = this.meta.lastSyncedAt ? Date.parse(this.meta.lastSyncedAt) : 0;
      if (document.visibilityState === 'visible' && Date.now() - last > 60_000) void this.sync();
    };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visible);
    return () => {
      unsubscribe();
      clearTimeout(this.pushTimer);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', visible);
    };
  }

  // ---- Local writes ----
  /** Applies a change, persists it locally and queues it for the cloud. Returns `false` on failure. */
  update(transform: (current: AppData) => AppData): boolean {
    if (this.blocked) {
      this.setStorageError(`${this.loadError} A folytatáshoz importálj érvényes mentést az Adatkezelés oldalon.`);
      return false;
    }
    return this.commit(transform(this.snapshot.data));
  }

  /** Replaces the whole database (backup import). Rows missing from `next` are deleted in the cloud too. */
  replace(next: AppData): boolean {
    const ok = this.commit(next);
    if (ok) this.blocked = false;
    return ok;
  }

  // Persist before updating the UI: a failed write never looks like a successful save.
  private commit(next: AppData, extraDirty: string[] = []): boolean {
    if (this.clearingLocal) {
      this.setStorageError('A helyi adatok törlése folyamatban van; a módosítás nem lett mentve.');
      return false;
    }
    try {
      const dirty = [...changedKeys(this.snapshot.data, next), ...extraDirty];
      if (dirty.length) this.writeMeta(this.markDirty(this.meta, dirty));
      writeStoredData(this.storage, next);
      this.snapshot = { ...this.snapshot, data: next, storageError: '', sync: { ...this.snapshot.sync, pending: Object.keys(this.meta.outbox).length } };
      this.emit();
      if (dirty.length) this.schedulePush();
      return true;
    } catch (error) {
      this.setStorageError(`A mentés sikertelen; a módosítás nem lett tárolva. Ellenőrizd a böngésző tárhelyét és készíts biztonsági mentést. ${errorText(error)}`);
      return false;
    }
  }

  private repository<C extends Collection>(collection: C): Repository<EntityMap[C]> {
    const items = () => this.snapshot.data[collection] as EntityMap[C][];
    const write = (transform: (current: AppData) => AppData) => {
      if (!this.update(transform)) throw new Error(this.snapshot.storageError || 'A mentés sikertelen.');
    };
    return {
      list: async () => items(),
      get: async id => items().find(item => item.id === id),
      save: async item => {
        write(current => ({ ...current, [collection]: upsertById(current[collection] as EntityMap[C][], item) }));
        return item;
      },
      remove: async id => write(current => {
        const next = { ...current, [collection]: (current[collection] as EntityMap[C][]).filter(item => item.id !== id) };
        // Deleting a patient removes dependent plans, notes and events (mirrors ON DELETE CASCADE).
        if (collection === 'patients') {
          next.plans = next.plans.filter(item => item.patientId !== id);
          next.notes = next.notes.filter(item => item.patientId !== id);
          next.events = next.events.filter(item => item.patientId !== id);
        }
        return next;
      }),
    };
  }

  // ---- Cloud sync ----
  /** Full sync: push pending changes, then pull and merge the cloud state. */
  sync(): Promise<void> { return this.enqueue(() => this.run(true)); }
  /** Push pending local changes only. */
  push(): Promise<void> { return this.enqueue(() => this.run(false)); }

  async signIn(email: string, password: string): Promise<void> {
    if (!this.cloud) throw new Error('A felhőszinkronizáció nincs beállítva.');
    await this.cloud.signIn(email, password);
  }

  async signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }> {
    if (!this.cloud) throw new Error('A felhőszinkronizáció nincs beállítva.');
    return this.cloud.signUp(email, password);
  }

  /**
   * Signs out. With `clearLocal`, also wipes this browser's copy (shared devices); refused while
   * changes are still unsynced, because they would be lost.
   */
  async signOut(clearLocal = false): Promise<void> {
    if (!this.cloud) return;
    await this.enqueue(async () => {
      if (clearLocal && Object.keys(this.meta.outbox).length) {
        throw new Error('Vannak még nem szinkronizált módosítások. Szinkronizálj vagy készíts JSON-mentést a helyi adatok törlése előtt.');
      }
      this.clearingLocal = clearLocal;
      try {
        await this.cloud!.signOut();
        if (clearLocal) this.clearLocalCopy();
        this.setSync({ state: 'signed-out', email: null, message: clearLocal
          ? 'Kijelentkeztél. A helyi másolat törölve.'
          : 'Kijelentkeztél. Az adatok helyben mentődnek.' });
      } finally {
        this.clearingLocal = false;
      }
    });
  }

  private clearLocalCopy(): void {
    this.storage.removeItem(STORAGE_KEY);
    this.blocked = false;
    this.snapshot = { ...this.snapshot, data: emptyData(), storageError: '' };
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => {});
    return run;
  }

  private schedulePush(): void {
    if (!this.cloud || this.pushDelayMs < 0) return;
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => { void this.push(); }, this.pushDelayMs);
  }

  private async run(pull: boolean): Promise<void> {
    const cloud = this.cloud;
    if (!cloud) return;
    if (this.blocked) {
      this.setSync({ state: 'error', message: 'A helyi adatbázis sérült, ezért a szinkronizálás szünetel. Importálj érvényes mentést.' });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setSync({ state: 'offline', message: 'Nincs internetkapcsolat. A módosítások helyben mentődnek és később szinkronizálódnak.' });
      return;
    }
    try {
      const user = await cloud.currentUser();
      if (!user) {
        this.setSync({ state: 'signed-out', email: null, message: 'Jelentkezz be a felhőszinkronizáláshoz. Addig az adatok helyben mentődnek.' });
        return;
      }
      this.setSync({ state: 'syncing', email: user.email, message: 'Szinkronizálás…' });
      if (this.meta.userId !== user.id) {
        if (this.meta.userId) {
          const remote = Object.keys(this.meta.outbox).length ? null : await cloud.fetchAll(user.id);
          if (!remote || Object.keys(this.meta.outbox).length) {
            this.setSync({ state: 'error', message: 'A helyi adatok egy másik fiókhoz tartoznak, és nem szinkronizált módosításokat tartalmaznak. Jelentkezz be azzal a fiókkal, vagy készíts JSON-mentést.' });
            return;
          }
          // Remove the previous account's data before binding its storage to a different owner.
          this.clearLocalCopy();
          this.writeMeta({ ...this.meta, userId: user.id, outbox: {} });
          this.applyRemote(remote, true);
          pull = false;
        } else {
          // First link of local-only data: upload everything (merged with any existing cloud rows).
          const data = this.snapshot.data;
          const keys = COLLECTIONS.flatMap(collection => data[collection].map(item => keyOf(collection, item.id)));
          if (data.therapist.name || data.therapist.contact) keys.push(PROFILE_KEY);
          this.writeMeta({ ...this.markDirty(this.meta, keys), userId: user.id });
          pull = true;
        }
      }
      await this.flushWithRepair(user.id);
      if (pull) this.applyRemote(await cloud.fetchAll(user.id), false);
      this.writeMeta({ ...this.meta, lastSyncedAt: new Date().toISOString() });
      const pending = Object.keys(this.meta.outbox).length;
      this.setSync(pending
        ? { state: 'syncing', message: 'Újabb módosítások várnak szinkronizálásra…' }
        : { state: 'synced', message: 'Minden módosítás szinkronizálva a felhőbe.' });
      if (pending) this.schedulePush();
    } catch (error) {
      const network = (error instanceof CloudError && error.network) || /fetch|network|timeout/i.test(errorText(error));
      this.setSync(network
        ? { state: 'offline', message: 'A felhő nem érhető el. A módosítások helyben mentődnek és később szinkronizálódnak.' }
        : { state: 'error', message: 'A felhőszinkronizálás sikertelen. Ellenőrizd a kapcsolatot és a Supabase adatbázissémát.' });
    }
  }

  private async flushWithRepair(userId: string): Promise<void> {
    try {
      await this.flush(userId);
    } catch (error) {
      // FK violation: a referenced patient is missing remotely (e.g. deleted on another device).
      // Local edits win: re-upload the referenced patients and retry once.
      if (!(error instanceof CloudError) || error.code !== '23503') throw error;
      const data = this.snapshot.data;
      const dirty = new Set(Object.keys(this.meta.outbox));
      const parents = [...data.plans.filter(item => dirty.has(keyOf('plans', item.id))),
        ...data.notes.filter(item => dirty.has(keyOf('notes', item.id))),
        ...data.events.filter(item => dirty.has(keyOf('events', item.id)))].filter(item => item.patientId !== '').map(item => keyOf('patients', item.patientId));
      this.writeMeta(this.markDirty(this.meta, parents));
      await this.flush(userId);
    }
  }

  private async flush(userId: string): Promise<void> {
    const cloud = this.cloud!;
    const snapshot = { ...this.meta.outbox };
    const data = this.snapshot.data;
    const upserts = new Map<Table, { keys: string[]; items: unknown[] }>();
    const seeds: { keys: string[]; items: Exercise[] } = { keys: [], items: [] };
    const deletes = new Map<Collection, { keys: string[]; ids: string[] }>();
    for (const key of Object.keys(snapshot)) {
      const [table, id] = parseKey(key);
      if (table === 'profile') {
        upserts.set('profile', { keys: [key], items: [data.therapist] });
        continue;
      }
      if (!(COLLECTIONS as readonly string[]).includes(table)) { this.acknowledge([key], snapshot); continue; }
      if (table === 'exercises') {
        const exercise = data.exercises.find(entry => entry.id === id);
        if (exercise && isUnchangedBuiltIn(exercise)) {
          seeds.keys.push(key);
          seeds.items.push(exercise);
          continue;
        }
      }
      const item = (data[table] as { id: string }[]).find(entry => entry.id === id);
      if (item) {
        const group = upserts.get(table) ?? { keys: [], items: [] };
        group.keys.push(key); group.items.push(item); upserts.set(table, group);
      } else {
        const group = deletes.get(table) ?? { keys: [], ids: [] };
        group.keys.push(key); group.ids.push(id); deletes.set(table, group);
      }
    }
    for (const table of UPSERT_ORDER) {
      const group = upserts.get(table);
      if (!group) continue;
      await cloud.upsert(userId, table, group.items);
      this.acknowledge(group.keys, snapshot);
    }
    if (seeds.items.length) {
      // Another device may already have saved an edited row with the same built-in ID.
      await cloud.upsert(userId, 'exercises', seeds.items, true);
      this.acknowledge(seeds.keys, snapshot);
    }
    for (const table of DELETE_ORDER) {
      const group = deletes.get(table);
      if (!group) continue;
      await cloud.remove(userId, table, group.ids);
      this.acknowledge(group.keys, snapshot);
    }
  }

  /** Removes keys from the outbox unless they changed again while the request was in flight. */
  private acknowledge(keys: string[], snapshot: Record<string, number>): void {
    const outbox = { ...this.meta.outbox };
    for (const key of keys) if (outbox[key] === snapshot[key]) delete outbox[key];
    this.writeMeta({ ...this.meta, outbox });
    this.setSync({});
  }

  /** Merges the pulled cloud state with rows that still have unsynced local changes. */
  private applyRemote(remote: RemoteSnapshot, replaceLocal: boolean): void {
    const local = this.snapshot.data;
    const dirty = replaceLocal ? new Set<string>() : new Set(Object.keys(this.meta.outbox));
    const extraDirty: string[] = [];
    const merge = <C extends Collection>(collection: C): EntityMap[C][] => {
      const result = new Map<string, EntityMap[C]>((remote[collection] as EntityMap[C][]).map(item => [item.id, item]));
      const localItems = replaceLocal ? [] : local[collection] as EntityMap[C][];
      for (const key of dirty) {
        const [table, id] = parseKey(key);
        if (table !== collection) continue;
        const item = localItems.find(entry => entry.id === id);
        if (item) result.set(id, item); else result.delete(id);
      }
      // Keep the familiar local order; rows new to this device follow in cloud order.
      const ordered = localItems.filter(item => result.has(item.id)).map(item => result.get(item.id)!);
      const seen = new Set(ordered.map(item => item.id));
      return [...ordered, ...[...result.values()].filter(item => !seen.has(item.id))];
    };
    const merged: AppData = {
      version: 2,
      patients: merge('patients'), exercises: merge('exercises'), plans: merge('plans'),
      notes: merge('notes'), events: merge('events'),
      therapist: dirty.has(PROFILE_KEY) ? local.therapist : remote.therapist ?? (replaceLocal ? { name: '', contact: '' } : local.therapist),
    };
    if (!remote.therapist && !replaceLocal && (merged.therapist.name || merged.therapist.contact)) extraDirty.push(PROFILE_KEY);
    const missing = missingBuiltInExercises(merged.exercises);
    merged.exercises.push(...missing);
    extraDirty.push(...missing.map(item => keyOf('exercises', item.id)));
    const validated = validateData(merged);
    writeStoredData(this.storage, validated);
    this.snapshot = { ...this.snapshot, data: validated, storageError: '' };
    // Track only the seeded rows; the merge itself does not create new local changes.
    if (extraDirty.length) this.writeMeta(this.markDirty(this.meta, extraDirty));
    this.emit();
  }

  // ---- Internals ----
  private markDirty(meta: SyncMeta, keys: string[]): SyncMeta {
    const outbox = { ...meta.outbox };
    let seq = meta.seq;
    for (const key of keys) outbox[key] = ++seq;
    return { ...meta, outbox, seq };
  }

  private writeMeta(meta: SyncMeta): void {
    this.storage.setItem(SYNC_META_KEY, JSON.stringify(meta));
    this.meta = meta;
  }

  private setStorageError(message: string): void {
    this.snapshot = { ...this.snapshot, storageError: message };
    this.emit();
  }

  private setSync(patch: Partial<SyncStatus>): void {
    this.snapshot = {
      ...this.snapshot,
      sync: { ...this.snapshot.sync, ...patch, pending: Object.keys(this.meta.outbox).length, lastSyncedAt: this.meta.lastSyncedAt },
    };
    this.emit();
  }

  private emit(): void { for (const listener of this.listeners) listener(); }
}

// ---------------------------------------------------------------------------
// Supabase adapter: row ↔ model mapping (see supabase_schema.sql)
// ---------------------------------------------------------------------------

type Row = Record<string, any>;
const PAGE_SIZE = 1000;
const CHUNK_SIZE = 200;
const iso = (value: string) => new Date(value).toISOString();

const mappers: { [C in Collection]: { toRow(item: EntityMap[C], userId: string): Row; fromRow(row: Row): EntityMap[C]; order: string } } = {
  patients: {
    order: 'created_at',
    toRow: (p, userId) => ({
      user_id: userId, id: p.id, name: p.name, birth_date: p.birthDate || null, occupation: p.occupation, email: p.email,
      phone: p.phone, diagnosis: p.diagnosis, body_area: p.bodyArea, pain: p.pain, history: p.history,
      red_flags: p.redFlags, assessment: p.assessment, active: p.active, created_at: p.createdAt, updated_at: p.updatedAt,
    }),
    fromRow: r => ({
      id: r.id, name: r.name, birthDate: r.birth_date ?? '', occupation: r.occupation, email: r.email, phone: r.phone,
      diagnosis: r.diagnosis, bodyArea: r.body_area, pain: r.pain, history: r.history, redFlags: r.red_flags,
      assessment: r.assessment, active: r.active, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
    }),
  },
  exercises: {
    order: 'id',
    toRow: (e, userId) => ({
      user_id: userId, id: e.id, name: e.name, body_area: e.bodyArea, type: e.type, equipment: e.equipment, goal: e.goal,
      instructions: e.instructions, suggested_sets: e.suggestedSets, suggested_reps: e.suggestedReps, suggested_hold: e.suggestedHold,
      progression: e.progression, regression: e.regression, contraindications: e.contraindications, movements: e.movements, custom: e.custom,
    }),
    fromRow: r => ({
      id: r.id, name: r.name, bodyArea: r.body_area, type: r.type, equipment: r.equipment, goal: r.goal, instructions: r.instructions,
      suggestedSets: r.suggested_sets, suggestedReps: r.suggested_reps, suggestedHold: r.suggested_hold, progression: r.progression,
      regression: r.regression, contraindications: r.contraindications, movements: r.movements ?? [], custom: r.custom,
    }),
  },
  plans: {
    order: 'created_at',
    toRow: (p, userId) => ({
      user_id: userId, id: p.id, patient_id: p.patientId, title: p.title, plan_date: p.date, therapist_name: p.therapist.name,
      therapist_contact: p.therapist.contact, items: p.exercises, advice: p.advice, created_at: p.createdAt,
    }),
    fromRow: r => ({
      id: r.id, patientId: r.patient_id, title: r.title, date: r.plan_date, therapist: { name: r.therapist_name, contact: r.therapist_contact },
      exercises: r.items, advice: r.advice, createdAt: iso(r.created_at),
    }),
  },
  notes: {
    order: 'created_at',
    toRow: (n, userId) => ({
      user_id: userId, id: n.id, patient_id: n.patientId || null, note_date: n.date, body: n.text,
      title: n.title, category: n.category, callout: n.callout, checklist: n.checklist, canvas_data: n.canvasData,
      vas_score: n.vasScore ?? null, rom_note: n.romNote ?? '',
      created_at: n.createdAt, updated_at: n.updatedAt,
    }),
    fromRow: r => noteSchema.parse({
      id: r.id, patientId: r.patient_id ?? '', date: r.note_date, text: r.body, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
      title: r.title ?? undefined, category: r.category ?? undefined, callout: r.callout ?? undefined,
      checklist: r.checklist ?? undefined, canvasData: r.canvas_data ?? undefined,
      vasScore: r.vas_score ?? null, romNote: r.rom_note ?? '',
    }),
  },
  events: {
    order: 'starts_at',
    toRow: (e, userId) => ({
      user_id: userId, id: e.id, patient_id: e.patientId || null, event_type: e.type, title: e.title, starts_at: e.startsAt,
      duration_minutes: e.durationMinutes, notes: e.notes, created_at: e.createdAt, updated_at: e.updatedAt,
    }),
    fromRow: r => ({
      id: r.id, patientId: r.patient_id ?? '', type: r.event_type, title: r.title, startsAt: iso(r.starts_at),
      durationMinutes: r.duration_minutes, notes: r.notes, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
    }),
  },
};

function toCloudError(error: { message: string; code?: string; name?: string } | null): CloudError | null {
  if (!error) return null;
  const network = /fetch|network|timeout/i.test(`${error.message} ${error.name ?? ''}`);
  return new CloudError(error.message, error.code ?? '', network);
}

function chunks<T>(items: T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK_SIZE) result.push(items.slice(i, i + CHUNK_SIZE));
  return result;
}

export function createSupabaseCloud(client: SupabaseClient): CloudAdapter {
  async function fetchTable<C extends Collection>(collection: C, userId: string): Promise<EntityMap[C][]> {
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await client.from(collection).select('*').eq('user_id', userId)
        .order(mappers[collection].order).order('id').range(from, from + PAGE_SIZE - 1);
      const failure = toCloudError(error);
      if (failure) throw failure;
      rows.push(...(data ?? []));
      if (!data || data.length < PAGE_SIZE) break;
    }
    return rows.map(row => mappers[collection].fromRow(row));
  }

  // Retry transient network failures a couple of times before giving up.
  async function withRetry<T>(operation: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try { return await operation(); }
      catch (error) {
        if (!(error instanceof CloudError) || !error.network || attempt >= 2) throw error;
        await sleep(500 * 2 ** attempt);
      }
    }
  }

  return {
    async currentUser() {
      const { data, error } = await client.auth.getSession();
      if (error) throw toCloudError(error);
      const user = data.session?.user;
      return user ? { id: user.id, email: user.email ?? null } : null;
    },
    fetchAll: userId => withRetry(async () => {
      const [patients, exercises, plans, notes, events, profile] = await Promise.all([
        fetchTable('patients', userId), fetchTable('exercises', userId), fetchTable('plans', userId),
        fetchTable('notes', userId), fetchTable('events', userId),
        client.from('profiles').select('therapist_name, therapist_contact').eq('user_id', userId).maybeSingle(),
      ]);
      const failure = toCloudError(profile.error);
      if (failure) throw failure;
      const therapist = profile.data ? { name: profile.data.therapist_name, contact: profile.data.therapist_contact } : null;
      return { patients, exercises, plans, notes, events, therapist };
    }),
    upsert: (userId, table, items, ignoreDuplicates = false) => withRetry(async () => {
      if (table === 'profile') {
        const therapist = items[0] as Therapist;
        const { error } = await client.from('profiles').upsert({ user_id: userId, therapist_name: therapist.name, therapist_contact: therapist.contact });
        const failure = toCloudError(error);
        if (failure) throw failure;
        return;
      }
      const mapper = mappers[table] as { toRow(item: unknown, userId: string): Row };
      for (const chunk of chunks(items)) {
        const { error } = await client.from(table).upsert(chunk.map(item => mapper.toRow(item, userId)), { onConflict: 'user_id,id', ignoreDuplicates });
        const failure = toCloudError(error);
        if (failure) throw failure;
      }
    }),
    remove: (userId, table, ids) => withRetry(async () => {
      for (const chunk of chunks(ids)) {
        const { error } = await client.from(table).delete().eq('user_id', userId).in('id', chunk);
        const failure = toCloudError(error);
        if (failure) throw failure;
      }
    }),
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Hibás e-mail-cím vagy jelszó.' : error.message);
    },
    async signUp(email, password) {
      const redirect = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;
      const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
      if (error) throw new Error(error.message);
      return { needsConfirmation: !data.session };
    },
    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw new Error(error.message);
    },
    onAuthChange(callback) {
      const { data } = client.auth.onAuthStateChange(event => {
        if (event === 'INITIAL_SESSION') callback('initial');
        else if (event === 'SIGNED_IN') callback('signed-in');
        else if (event === 'SIGNED_OUT') callback('signed-out');
      });
      return () => data.subscription.unsubscribe();
    },
  };
}
