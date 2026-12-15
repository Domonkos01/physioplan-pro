import { describe, expect, it } from 'vitest';
import { BODY_AREAS } from '../types/types';
import { initialExercises } from '../data/initialExercises';
import { conflicts, emptyData, hasRedFlags, localDate, newNote, newPatient, parseBackup, planItem, readStoredData, STORAGE_KEY, writeStoredData } from './data';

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
    });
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
  it('provides 30+ fully described samples covering all required body regions', () => {
    expect(initialExercises.length).toBeGreaterThanOrEqual(30);
    expect(new Set(initialExercises.map(ex => ex.bodyArea))).toEqual(new Set(BODY_AREAS));
    expect(parseBackup(JSON.stringify(emptyData())).exercises).toHaveLength(initialExercises.length);
    for (const exercise of initialExercises) {
      expect(exercise.instructions.length).toBeGreaterThan(100);
      expect(exercise.contraindications.length).toBeGreaterThan(20);
      expect(exercise.progression.length).toBeGreaterThan(10);
      expect(exercise.regression.length).toBeGreaterThan(10);
    }
  });
  it('uses local calendar dates rather than UTC date slices', () => {
    expect(localDate(new Date(2026, 0, 1, 0, 10))).toBe('2026-01-01');
  });
});
