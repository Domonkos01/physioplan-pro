import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { initialExercises } from '../data/initialExercises';
import type { AppData } from '../types/types';
import { emptyData, newNote, newPatient, STORAGE_KEY } from './data';
import { CloudError, createSupabaseCloud, DataStore, SYNC_META_KEY, type CloudAdapter, type Collection, type RemoteSnapshot } from './db';
import { resolveSupabaseConfig } from './supabase';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(key: string) { return this.map.get(key) ?? null; }
  key(index: number) { return [...this.map.keys()][index] ?? null; }
  removeItem(key: string) { this.map.delete(key); }
  setItem(key: string, value: string) { this.map.set(key, value); }
}

type Tables = { [C in Collection]: Map<string, { id: string; patientId?: string; name?: string }> };

/** In-memory stand-in for Supabase that enforces patient foreign keys like the SQL schema. */
class FakeCloud implements CloudAdapter {
  user: { id: string; email: string } | null = { id: 'user-a', email: 'a@example.com' };
  tables: Tables = { patients: new Map(), exercises: new Map(), plans: new Map(), notes: new Map(), events: new Map() };
  therapist: AppData['therapist'] | null = null;
  beforeUpsert: (() => void) | null = null;
  async currentUser() { return this.user; }
  async fetchAll(): Promise<RemoteSnapshot> {
    const all = <C extends Collection>(c: C) => structuredClone([...this.tables[c].values()]) as unknown as RemoteSnapshot[C];
    return { patients: all('patients'), exercises: all('exercises'), plans: all('plans'), notes: all('notes'), events: all('events'), therapist: this.therapist };
  }
  async upsert(_userId: string, table: Collection | 'profile', items: unknown[], ignoreDuplicates = false) {
    this.beforeUpsert?.();
    if (table === 'profile') { this.therapist = structuredClone(items[0] as AppData['therapist']); return; }
    for (const item of items as { id: string; patientId?: string }[]) {
      if (item.patientId !== undefined && !((table === 'events' || table === 'notes') && item.patientId === '') && !this.tables.patients.has(item.patientId)) {
        throw new CloudError('foreign key violation', '23503');
      }
      if (!ignoreDuplicates || !this.tables[table].has(item.id)) this.tables[table].set(item.id, structuredClone(item));
    }
  }
  async remove(_userId: string, table: Collection, ids: string[]) { for (const id of ids) this.tables[table].delete(id); }
  async signIn() {}
  async signUp() { return { needsConfirmation: false }; }
  async signOut() { this.user = null; }
  onAuthChange() { return () => {}; }
}

function setup(initial?: AppData) {
  const storage = new MemoryStorage();
  if (initial) storage.setItem(STORAGE_KEY, JSON.stringify(initial));
  const cloud = new FakeCloud();
  const store = new DataStore(storage, cloud, { pushDelayMs: -1 });
  return { storage, cloud, store };
}

function patient(name: string) {
  const p = newPatient();
  p.name = name;
  return p;
}

describe('DataStore (local-first sync)', () => {
  it('works without a cloud adapter and persists locally', async () => {
    const storage = new MemoryStorage();
    const store = new DataStore(storage, null);
    await store.patients.save(patient('Helyi Anna'));
    expect(store.getSnapshot().sync.state).toBe('local-only');
    expect(new DataStore(storage, null).data.patients.map(p => p.name)).toEqual(['Helyi Anna']);
    await store.sync();
    expect(storage.getItem(SYNC_META_KEY)).toContain('patients:');
  });

  it('round-trips an unbound event without weakening validation of attached events', async () => {
    const { storage, cloud, store } = setup();
    const now = new Date().toISOString();
    const event = { id: 'personal', patientId: '', type: 'Egyéb' as const, title: 'Ebédszünet', startsAt: now, durationMinutes: 45, notes: '', createdAt: now, updatedAt: now };
    await store.events.save(event);
    expect(await new DataStore(storage, null).events.get(event.id)).toEqual(event);
    await store.sync();
    expect(await cloud.fetchAll()).toMatchObject({ events: [event] });
    expect(await store.events.get(event.id)).toEqual(event);
    await expect(store.events.save({ ...event, patientId: 'missing' })).rejects.toThrow('páciens hiányzik');
  });

  it('uploads existing local data on first link and seeds an empty account', async () => {
    const data = emptyData();
    data.patients.push(patient('Kovács Béla'));
    data.therapist = { name: 'Dr. Teszt', contact: 'teszt@example.com' };
    const { cloud, store } = setup(data);
    await store.sync();
    expect([...cloud.tables.patients.values()].map(p => (p as { name?: string }).name)).toEqual(['Kovács Béla']);
    expect(cloud.tables.exercises.size).toBe(data.exercises.length);
    expect(cloud.therapist?.name).toBe('Dr. Teszt');
    expect(store.getSnapshot().sync).toMatchObject({ state: 'synced', pending: 0 });
  });

  it('seeds an already linked 36-exercise account and preserves cloud edits and custom exercises', async () => {
    const legacy = initialExercises.slice(0, 36);
    const edited = { ...legacy[0], name: 'Felhőben szerkesztett minta' };
    const custom = { ...legacy[1], id: 'custom-cloud', custom: true };
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...emptyData(), exercises: legacy }));
    storage.setItem(SYNC_META_KEY, JSON.stringify({ userId: 'user-a', outbox: {}, seq: 0 }));
    const cloud = new FakeCloud();
    const remote = [edited, ...legacy.slice(1), custom];
    cloud.tables.exercises = new Map(remote.map(item => [item.id, item]));
    const store = new DataStore(storage, cloud, { pushDelayMs: -1 });
    expect(store.data.exercises).toHaveLength(102);
    await store.sync();
    expect(store.data.exercises).toEqual([edited, ...legacy.slice(1), custom, ...initialExercises.slice(36)]);
    expect(store.getSnapshot().sync.pending).toBe(66);

    // Resuming after a reload still pushes every missing template from the persisted outbox.
    const resumed = new DataStore(storage, cloud, { pushDelayMs: -1 });
    await resumed.push();
    await resumed.sync();
    expect(cloud.tables.exercises.size).toBe(103);
    expect(cloud.tables.exercises.get(edited.id)).toEqual(edited);
    expect(cloud.tables.exercises.get(custom.id)).toEqual(custom);
    expect(initialExercises.slice(36).map(item => cloud.tables.exercises.get(item.id))).toEqual(initialExercises.slice(36));
    expect(resumed.getSnapshot().sync).toMatchObject({ state: 'synced', pending: 0 });
  });

  it('does not replace an edited cloud exercise with an unchanged template on first link', async () => {
    const data = { ...emptyData(), exercises: initialExercises.slice(0, 36) };
    const { cloud, store } = setup(data);
    const edited = { ...initialExercises[69], name: 'Saját felhős változat' };
    cloud.tables.exercises.set(edited.id, edited);
    await store.sync();
    expect(cloud.tables.exercises.size).toBe(102);
    expect(cloud.tables.exercises.get(edited.id)).toEqual(edited);
    expect(await store.exercises.get(edited.id)).toEqual(edited);
  });

  it('propagates deletions including cascaded children', async () => {
    const { cloud, store } = setup();
    const p = patient('Törlendő');
    await store.patients.save(p);
    await store.notes.save({ ...newNote(p.id), id: 'n1', date: '2024-01-01', text: 'Jegyzet' });
    const standalone = newNote();
    await store.notes.save(standalone);
    await store.sync();
    expect(cloud.tables.notes.has('n1')).toBe(true);
    await store.patients.remove(p.id);
    await store.push();
    expect(cloud.tables.patients.has(p.id)).toBe(false);
    expect(cloud.tables.notes.has('n1')).toBe(false);
    expect(await store.notes.get(standalone.id)).toEqual(standalone);
    expect(cloud.tables.notes.has(standalone.id)).toBe(true);
  });

  describe('Supabase notes', () => {
    it('round-trips an unbound whiteboard and supplies defaults for old cloud rows', async () => {
      let rows: object[] = [];
      const client = createClient('https://test.supabase.co', 'test-key', {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { fetch: async (url, init) => {
          const table = new URL(String(url)).pathname.split('/').at(-1);
          if (table === 'notes' && init?.method === 'POST') {
            rows = JSON.parse(String(init.body));
            return new Response(null, { status: 201 });
          }
          return Response.json(table === 'notes' ? rows : []);
        } },
      });
      const cloud = createSupabaseCloud(client);
      const note = newNote();
      note.title = 'Váll';
      note.category = 'Kontroll';
      note.callout = 'Klinikai fókusz';
      note.checklist = [{ id: 'task', text: 'Felmérés', done: true }];
      note.canvasData = { ...note.canvasData, preset: 'body-back', arrows: [{ id: 'arrow', color: '#dc2626', x1: 20, y1: 30, x2: 40, y2: 50 }] };
      await cloud.upsert('user-a', 'notes', [note]);
      expect(rows).toMatchObject([{ patient_id: null, body: '', title: note.title, category: note.category, callout: note.callout, checklist: note.checklist, canvas_data: note.canvasData }]);
      expect((await cloud.fetchAll('user-a')).notes).toEqual([note]);
      rows = [{ id: 'old', patient_id: 'p1', body: 'Régi jegyzet', note_date: note.date, created_at: note.createdAt, updated_at: note.updatedAt }];
      expect((await cloud.fetchAll('user-a')).notes[0]).toMatchObject({ title: '', text: 'Régi jegyzet', patientId: 'p1', category: 'Szabad jegyzet', callout: '', checklist: [], canvasData: newNote().canvasData });
    });
  });

  it('keeps unsynced local edits over the pulled cloud state and adds remote rows', async () => {
    const { cloud, store } = setup();
    const p = patient('Eredeti');
    await store.patients.save(p);
    await store.sync();
    const remoteOnly = patient('Másik eszközön felvett');
    cloud.tables.patients.set(remoteOnly.id, remoteOnly);
    cloud.tables.patients.set(p.id, { ...p, name: 'Távoli módosítás' });
    await store.patients.save({ ...p, name: 'Helyi módosítás' });
    cloud.beforeUpsert = () => { throw new CloudError('Failed to fetch', '', true); };
    await store.sync();
    expect(store.getSnapshot().sync.state).toBe('offline');
    cloud.beforeUpsert = null;
    await store.sync();
    expect(store.data.patients.map(item => item.name)).toEqual(['Helyi módosítás', 'Másik eszközön felvett']);
    expect((cloud.tables.patients.get(p.id) as { name?: string }).name).toBe('Helyi módosítás');
  });

  it('does not acknowledge rows that changed again while a push was in flight', async () => {
    const { cloud, store } = setup();
    const p = patient('Első');
    await store.patients.save(p);
    await store.sync();
    await store.patients.save({ ...p, name: 'Második' });
    let once = true;
    cloud.beforeUpsert = () => {
      if (!once) return;
      once = false;
      store.update(current => ({ ...current, patients: current.patients.map(item => ({ ...item, name: 'Harmadik' })) }));
    };
    await store.push();
    expect(store.getSnapshot().sync.pending).toBe(1);
    await store.push();
    expect((cloud.tables.patients.get(p.id) as { name?: string }).name).toBe('Harmadik');
    expect(store.getSnapshot().sync.pending).toBe(0);
  });

  it('refuses to mix unsynced data into a different account', async () => {
    const { cloud, store } = setup();
    await store.sync();
    await store.patients.save(patient('A fiók betege'));
    cloud.user = { id: 'user-b', email: 'b@example.com' };
    await store.sync();
    expect(store.getSnapshot().sync.state).toBe('error');
    expect(cloud.tables.patients.size).toBe(0);
  });

  it('re-uploads a patient that was deleted remotely when a child row references it', async () => {
    const { cloud, store } = setup();
    const p = patient('Másik eszközön törölt');
    await store.patients.save(p);
    await store.sync();
    cloud.tables.patients.delete(p.id);
    await store.events.save({ id: 'e1', patientId: p.id, type: 'Kezelés', title: 'Kezelés', startsAt: new Date().toISOString(), durationMinutes: 45, notes: '', createdAt: p.createdAt, updatedAt: p.createdAt });
    await store.push();
    expect(cloud.tables.patients.has(p.id)).toBe(true);
    expect(cloud.tables.events.has('e1')).toBe(true);
    expect(store.getSnapshot().sync.state).toBe('synced');
  });
});

describe('resolveSupabaseConfig', () => {
  it('accepts a valid project and rejects missing, placeholder or insecure values', () => {
    expect(resolveSupabaseConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_ANON_KEY: 'key-123' })).toEqual({ url: 'https://abc.supabase.co', anonKey: 'key-123' });
    expect(resolveSupabaseConfig({})).toBeNull();
    expect(resolveSupabaseConfig({ VITE_SUPABASE_URL: 'your-project-url', VITE_SUPABASE_ANON_KEY: 'your-anon-key' })).toBeNull();
    expect(resolveSupabaseConfig({ VITE_SUPABASE_URL: 'http://abc.supabase.co', VITE_SUPABASE_ANON_KEY: 'key-123' })).toBeNull();
  });
});
