import { createClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { initialExercises } from '../data/initialExercises';
import type { AppData } from '../types/types';
import { emptyData, newNote, newPatient, planItem, STORAGE_KEY } from './data';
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

it('round-trips all six tables through the Supabase adapter to a fresh local store', async () => {
  const user = { id: 'user-a', email: 'therapist@example.test' };
  type Row = { user_id: string; id?: string; patient_id?: string | null };
  const rows = new Map<string, Map<string, Row>>();
  const client = createClient('https://test.supabase.co', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      const table = url.pathname.split('/').at(-1)!;
      const entries = rows.get(table) ?? new Map<string, Row>();
      if (init?.method === 'POST') {
        expect(url.searchParams.get('on_conflict')).toBe(table === 'profiles' ? null : 'user_id,id');
        const ignoreDuplicates = new Headers(init.headers).get('Prefer')?.includes('resolution=ignore-duplicates');
        const body = JSON.parse(String(init.body)) as Row | Row[];
        for (const row of Array.isArray(body) ? body : [body]) {
          expect(row.user_id).toBe(user.id);
          const key = row.id ?? row.user_id;
          if (!ignoreDuplicates || !entries.has(key)) entries.set(key, row);
        }
        rows.set(table, entries);
        return new Response(null, { status: 201 });
      }
      expect(url.searchParams.get('user_id')).toBe(`eq.${user.id}`);
      return Response.json(table === 'profiles' ? entries.get(user.id) ?? null : [...entries.values()]);
    } },
  });
  const cloud = createSupabaseCloud(client);
  vi.spyOn(cloud, 'currentUser').mockResolvedValue(user);
  const storage = new MemoryStorage();
  storage.setItem(SYNC_META_KEY, JSON.stringify({ userId: user.id, outbox: {}, seq: 0 }));
  const writer = new DataStore(storage, cloud, { pushDelayMs: -1 });
  const timestamp = '2026-12-15T10:30:00.000Z';
  const p: AppData['patients'][number] = {
    ...patient('Szintetikus páciens'), id: 'p1', birthDate: '1980-03-04', occupation: 'Teszt', email: 'patient@example.test',
    phone: '123', diagnosis: 'Teszt diagnózis', bodyArea: 'Váll', pain: 6, active: false, history: 'Anamnézis',
    redFlags: { ...newPatient().redFlags, trauma: true },
    assessment: { activeROM: '120°', passiveROM: '130°', muscleStrength: 4, clinicalTests: 'Teszt', contraindicatedMovements: ['shoulder-elevation'] },
  };
  const therapist = { name: 'Teszt terapeuta', contact: 'therapist@example.test' };
  const custom = { ...initialExercises[69], id: 'custom-1', custom: true };
  const edited = { ...initialExercises[0], instructions: 'Egyedi felhőbeli kivitelezés.' };
  const plan: AppData['plans'][number] = {
    id: 'plan-1', patientId: p.id, title: 'Terv', date: '2026-12-15', therapist, advice: 'Egyéni tanács', createdAt: timestamp,
    exercises: [{ ...planItem(initialExercises[0]), sets: 4, reps: 12, holdSeconds: 8, restSeconds: 60, weeklyFrequency: 5, note: 'Teszt' }],
  };
  const notes: AppData['notes'] = ['', p.id].map((patientId, i) => ({
    ...newNote(patientId), id: `note-${i}`, title: `Tábla ${i}`, category: i ? 'Kontroll' : 'Szabad jegyzet',
    text: i ? 'Kezelési szöveg' : '', callout: 'Klinikai fókusz',
    vasScore: i ? 0 : null, romNote: i ? 'Váll flexió: 145°' : '',
    checklist: [{ id: 'task-1', text: 'Felmérés', done: true }, { id: 'task-2', text: 'Kontroll', done: false }],
    canvasData: {
      preset: i ? 'body-back' : 'body-front',
      strokes: [
        { id: 'stroke-1', tool: 'pen', color: '#dc2626', size: 4, points: [{ x: 5.5, y: 7 }, { x: 15, y: 20 }] },
        { id: 'stroke-2', tool: 'highlighter', color: '#2563eb', size: 16, points: [{ x: 25, y: 30 }] },
      ],
      stickies: [{ id: 'sticky-1', x: 30, y: 45, color: '#16a34a', text: 'Megfigyelés\nMásodik sor' }],
      arrows: [{ id: 'arrow-1', x1: 20, y1: 30, x2: 40, y2: 50, color: '#d97706' }],
    },
  }));
  const events: AppData['events'] = ['', p.id].map((patientId, i) => ({
    id: `event-${i}`, patientId, type: i ? 'Kezelés' : 'Egyéb', title: i ? 'Időpont' : 'Szünet',
    startsAt: timestamp, createdAt: timestamp, updatedAt: timestamp, durationMinutes: 45 + i * 15, notes: 'Kezelő 2',
  }));
  await cloud.upsert(user.id, 'exercises', [edited]);
  expect(writer.update(current => ({
    ...current, patients: [p], therapist, exercises: [...current.exercises, custom], plans: [plan], notes, events,
  }))).toBe(true);
  await writer.sync();
  expect(writer.getSnapshot().sync.pending).toBe(101);
  await writer.push();
  expect(writer.getSnapshot().sync).toMatchObject({ state: 'synced', pending: 0 });

  const reader = new DataStore(new MemoryStorage(), cloud, { pushDelayMs: -1 });
  await reader.sync();
  expect(reader.getSnapshot().sync).toMatchObject({ state: 'synced', pending: 0 });
  expect(reader.data).toMatchObject({ patients: [p], therapist, plans: [plan], notes, events });
  for (const [table, expected] of [['events', events], ['notes', notes]] as const) {
    expect([...rows.get(table)!.values()].map(row => row.patient_id)).toEqual([null, 'p1']);
    expect(reader.data[table]).toEqual(expected);
  }
  const expectedExercises = [edited, ...initialExercises.slice(1), custom];
  expect(reader.data.exercises).toHaveLength(103);
  expect(new Map(reader.data.exercises.map(item => [item.id, item]))).toEqual(new Map(expectedExercises.map(item => [item.id, item])));
  expect(rows.get('exercises')?.size).toBe(103);
  expect(rows.get('notes')?.get('note-1')).toMatchObject({ vas_score: 0, rom_note: 'Váll flexió: 145°' });
});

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
      expect((await cloud.fetchAll('user-a')).notes[0]).toMatchObject({ title: '', text: 'Régi jegyzet', patientId: 'p1', category: 'Szabad jegyzet', callout: '', checklist: [], canvasData: newNote().canvasData, vasScore: null, romNote: '' });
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

  it('does not rebind the local copy if fetching a new account fails', async () => {
    const { storage, cloud, store } = setup();
    const p = patient('Első fiók');
    await store.patients.save(p);
    await store.sync();
    cloud.user = { id: 'user-b', email: 'b@example.test' };
    vi.spyOn(cloud, 'fetchAll').mockRejectedValueOnce(new CloudError('Failed to fetch', '', true));
    await store.sync();
    expect(store.getSnapshot().sync.state).toBe('offline');
    expect(JSON.parse(storage.getItem(SYNC_META_KEY)!).userId).toBe('user-a');
    await store.patients.save({ ...p, name: 'Nem vihető át' });
    await store.push();
    expect(store.getSnapshot().sync.state).toBe('error');
    expect(cloud.tables.patients.get(p.id)).toEqual(p);
  });

  it('blocks clearing an unsynced copy, then removes all local clinical records after sign-out', async () => {
    const { storage, cloud, store } = setup();
    const p = patient('Helyi páciens');
    const note = newNote(p.id);
    const generalNote = newNote();
    const event: AppData['events'][number] = {
      id: 'visit', patientId: p.id, type: 'Kezelés', title: 'Kezelés', startsAt: note.createdAt,
      durationMinutes: 45, notes: '', createdAt: note.createdAt, updatedAt: note.updatedAt,
    };
    await store.patients.save(p);
    await store.notes.save(note);
    await store.notes.save(generalNote);
    await store.events.save(event);
    await store.events.save({ ...event, id: 'general', patientId: '', type: 'Egyéb' });
    await expect(store.signOut(true)).rejects.toThrow('nem szinkronizált');
    expect(cloud.user).not.toBeNull();
    expect(new DataStore(storage, null).data).toEqual(store.data);
    await store.sync();
    await store.signOut(true);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    expect(store.data).toEqual(emptyData());
    expect(new DataStore(storage, null).data).toEqual(emptyData());
    expect(store.getSnapshot().sync).toMatchObject({ state: 'signed-out', pending: 0, email: null });
    expect(await cloud.fetchAll()).toMatchObject({ patients: [p], notes: [note, generalNote], events: [event, { id: 'general' }] });
  });

  it('rejects local writes while sign-out and clearing are in flight', async () => {
    const { cloud, store } = setup();
    await store.sync();
    const p = patient('Függőben');
    vi.spyOn(cloud, 'signOut').mockImplementationOnce(async () => {
      await expect(store.patients.save(p)).rejects.toThrow('törlése folyamatban');
    });
    await store.signOut(true);
    expect(store.data.patients).toEqual([]);
    expect(store.getSnapshot().sync.pending).toBe(0);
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
