import { describe, expect, it } from 'vitest';
import { BODY_AREAS } from '../types/types';
import { initialExercises } from '../data/initialExercises';
import { conflicts, dataSchema, emptyData, hasRedFlags, localDate, newNote, newPatient, noteSchema, parseBackup, planItem, readStoredData, STORAGE_KEY, writeStoredData } from './data';
import { patientHistory } from './patientHistory';

function fixture() {
  const data = emptyData();
  const patient = newPatient();
  patient.name = 'Teszt páciens';
  data.patients.push(patient);
  data.plans.push({
    id: 'test-plan', patientId: patient.id, title: 'Teszt terv', date: localDate(),
    therapist: { name: 'Teszt terapeuta', contact: 'Helyi teszt' },
    exercises: [planItem(data.exercises[0])], advice: '', createdAt: new Date().toISOString(),
  });
  return data;
}

describe('Helyi adatok és biztonsági mentések', () => {
  it('round-trips a complete patient, assessment and exercise snapshot', () => {
    const data = fixture();
    data.patients[0].assessment.activeROM = 'Váll flexió: 120°';
    data.plans[0].exercises[0].note = 'Lassan végezd.';
    let saved = '';
    writeStoredData({ setItem: (key, value) => { expect(key).toBe(STORAGE_KEY); saved = value; } }, data);
    expect(readStoredData({ getItem: () => saved })).toEqual(data);
  });
  it('initializes only an absent database', () => {
    expect(readStoredData({ getItem: () => null }).patients).toEqual([]);
    expect(() => readStoredData({ getItem: () => '' })).toThrow('JSON');
  });
  it('appends missing built-ins when loading a 36-exercise legacy store without replacing records or plan snapshots', () => {
    const data = fixture();
    const edited = { ...data.exercises[0], name: 'Szerkesztett minta' };
    const custom = { ...data.exercises[1], id: 'my-exercise', custom: true };
    data.exercises = [edited, ...data.exercises.slice(1, 36)];
    const load = () => readStoredData({ getItem: () => JSON.stringify(data) });
    expect(load().exercises).toEqual([...data.exercises, ...initialExercises.slice(36)]);

    data.exercises.push(custom, { ...initialExercises[69], name: 'Korábban mentett gyakorlat' });
    const loaded = load();
    expect(loaded.exercises.slice(0, data.exercises.length)).toEqual(data.exercises);
    expect(loaded.exercises.slice(data.exercises.length)).toEqual(initialExercises.slice(36).filter(item => item.id !== 'exercise-70'));
    expect(loaded.plans).toEqual(data.plans);
  });
  it('rejects invalid JSON and unsupported versions', () => {
    expect(() => parseBackup('{')).toThrow('JSON');
    expect(() => parseBackup(JSON.stringify({ ...emptyData(), version: 3 }))).toThrow('nem támogatott');
  });
  it('migrates version 1 backups without notes and events', () => {
    const { notes: _notes, events: _events, ...rest } = fixture();
    const migrated = parseBackup(JSON.stringify({ ...rest, version: 1 }));
    expect(migrated).toMatchObject({ version: 2, notes: [], events: [] });
    expect(migrated.plans).toHaveLength(1);
  });
  it('preserves legacy v2 note text while defaulting the structured blocks', () => {
    const data = fixture();
    const now = new Date().toISOString();
    const old = { id: 'old', patientId: data.patients[0].id, date: localDate(), text: 'Régi jegyzet', createdAt: now, updatedAt: now };
    expect(parseBackup(JSON.stringify({ ...data, notes: [old] })).notes[0]).toEqual({
      ...old, title: '', category: 'Szabad jegyzet', callout: '', checklist: [],
      canvasData: { preset: 'blank', strokes: [], stickies: [], arrows: [] },
      vasScore: null, romNote: '',
    });
  });
  it('distinguishes a recorded zero from an unrecorded VAS and validates measurement bounds', () => {
    const note = newNote();
    expect(noteSchema.parse({ ...note, vasScore: 0, romNote: 'Váll flexió: 145°' })).toMatchObject({ vasScore: 0, romNote: 'Váll flexió: 145°' });
    expect(noteSchema.parse({ ...note, vasScore: 10 }).vasScore).toBe(10);
    expect(noteSchema.parse({ ...note, vasScore: null }).vasScore).toBeNull();
    for (const vasScore of [-1, 2.5, 11]) expect(noteSchema.safeParse({ ...note, vasScore }).success).toBe(false);
    expect(noteSchema.safeParse({ ...note, romNote: 'x'.repeat(501) }).success).toBe(false);
  });
  it('sorts patient notes by measurement date, not last edit, and excludes other notes', () => {
    const newest = { ...newNote('p1'), date: '2026-02-01', updatedAt: '2026-02-01T10:00:00Z' };
    const older = { ...newNote('p1'), date: '2026-01-01', updatedAt: '2026-03-01T10:00:00Z', vasScore: 0 };
    const data = { ...emptyData(), notes: [older, newNote(), newNote('p2'), newest] };
    expect(patientHistory(data, 'p1').notes).toEqual([newest, older]);
    expect(patientHistory(data, '').notes).toEqual([]);
  });
  it('accepts a standalone drawing with no body text but still rejects unknown patients and invalid coordinates', () => {
    const data = emptyData();
    const note = newNote();
    note.canvasData.strokes.push({ id: 's1', tool: 'pen', color: '#dc2626', size: 4, points: [{ x: 150, y: 200 }] });
    data.notes.push(note);
    expect(parseBackup(JSON.stringify(data)).notes).toEqual([note]);
    note.patientId = 'missing';
    expect(() => parseBackup(JSON.stringify(data))).toThrow('páciens hiányzik');
    note.patientId = '';
    note.canvasData.strokes[0].points[0].x = -1;
    expect(() => parseBackup(JSON.stringify(data))).toThrow('points');
  });
  it('rejects orphan plans and duplicate identifiers', () => {
    const data = fixture();
    data.plans[0].patientId = 'missing';
    expect(() => parseBackup(JSON.stringify(data))).toThrow('páciens hiányzik');
    const duplicate = fixture();
    duplicate.patients.push(duplicate.patients[0]);
    expect(() => parseBackup(JSON.stringify(duplicate))).toThrow('Ismétlődő');
  });
  it('rejects out-of-range dosage and malformed dates without defaults', () => {
    const data = fixture();
    data.plans[0].exercises[0].weeklyFrequency = 8;
    expect(() => parseBackup(JSON.stringify(data))).toThrow();
    data.plans[0].exercises[0].weeklyFrequency = 3;
    data.plans[0].date = '2026-02-30';
    expect(() => parseBackup(JSON.stringify(data))).toThrow();
  });
  it('rejects missing assessment fields and unknown movements', () => {
    const data = fixture();
    const raw = JSON.stringify(data).replace('"muscleStrength":5,', '').replace('"contraindicatedMovements":[]', '"contraindicatedMovements":["unknown"]');
    expect(() => parseBackup(raw)).toThrow();
  });
  it('preserves long custom instructions instead of enforcing the name length limit', () => {
    const data = fixture();
    const custom = { ...data.exercises[0], id: 'custom-long', custom: true, instructions: 'Részletes instrukció. '.repeat(100) };
    data.exercises = [...data.exercises, custom];
    expect(parseBackup(JSON.stringify(data)).exercises.at(-1)?.instructions).toBe(custom.instructions.trim());
  });
  it('surfaces storage read and write failures', () => {
    expect(() => readStoredData({ getItem: () => { throw new Error('Access denied'); } })).toThrow('Access denied');
    expect(() => writeStoredData({ setItem: () => { throw new Error('Quota exceeded'); } }, fixture())).toThrow('Quota exceeded');
  });
});

describe('Klinikai figyelmeztetések és mintagyakorlatok', () => {
  it('detects every individual red flag', () => {
    const patient = newPatient();
    expect(hasRedFlags(patient.redFlags)).toBe(false);
    for (const key of Object.keys(patient.redFlags)) expect(hasRedFlags({ ...patient.redFlags, [key]: true })).toBe(true);
  });
  it('matches only explicit contraindicated movement tags', () => {
    const patient = newPatient();
    patient.assessment.contraindicatedMovements = ['shoulder-elevation'];
    const exercise = initialExercises.find(item => item.name === 'Falcsúsztatás')!;
    expect(conflicts(patient, exercise)).toEqual(['Váll emelése fej fölé']);
    expect(conflicts(patient, initialExercises[0])).toEqual([]);
    expect(conflicts(undefined, exercise)).toEqual([]);
  });
  it('provides 102 unique, fully described, schema-valid samples, 17 per body region', () => {
    expect(initialExercises).toHaveLength(102);
    expect(new Set(initialExercises.map(ex => ex.id)).size).toBe(102);
    expect(dataSchema.parse(emptyData()).exercises).toEqual(initialExercises);
    for (const region of BODY_AREAS) expect(initialExercises.filter(ex => ex.bodyArea === region)).toHaveLength(17);
    for (const exercise of initialExercises) {
      expect(exercise.instructions.length).toBeGreaterThan(100);
      expect(exercise.contraindications.length).toBeGreaterThan(20);
      expect(exercise.progression.length).toBeGreaterThan(10);
      expect(exercise.regression.length).toBeGreaterThan(10);
    }
  });
  it('adds sequential, valid catalog entries with 11 exercises per requested region', () => {
    const expanded = initialExercises.slice(36, 69);
    const regions = ['Váll', 'Nyak', 'Lumbális gerinc'];
    const movements = ['shoulder-elevation', 'shoulder-rotation', 'neck-motion', 'lumbar-flexion', 'lumbar-extension', 'balance'];
    expect(expanded.map(item => item.id)).toEqual(Array.from({ length: 33 }, (_, index) => `exercise-${index + 37}`));
    expanded.forEach((item, index) => {
      expect(item.bodyArea).toBe(regions[Math.floor(index / 11)]);
      expect(item.custom).toBe(false);
      expect(item.movements.every(movement => movements.includes(movement))).toBe(true);
    });
  });
  it('adds 33 built-in lower-limb exercises with the requested IDs and region assignments', () => {
    const lowerLimb = initialExercises.slice(69);
    const regions = ['Csípő', 'Térd', 'Boka'];
    expect(lowerLimb.map(item => item.id)).toEqual(Array.from({ length: 33 }, (_, index) => `exercise-${index + 70}`));
    lowerLimb.forEach((item, index) => {
      expect(item.bodyArea).toBe(regions[Math.floor(index / 11)]);
      expect(item.custom).toBe(false);
    });
  });
  it('uses local calendar dates rather than UTC date slices', () => {
    expect(localDate(new Date(2026, 0, 1, 0, 10))).toBe('2026-01-01');
  });
});
