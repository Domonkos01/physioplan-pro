import { z } from 'zod';
import { initialExercises } from '../data/initialExercises';
import { BODY_AREAS, CANVAS_PRESETS, EQUIPMENT, EVENT_TYPES, EXERCISE_TYPES, MOVEMENTS, NOTE_CATEGORIES, RED_FLAG_LABELS } from '../types/types';
import type { AppData, CanvasBoardData, Exercise, Movement, Patient, PatientNote, PlanExercise, RedFlags } from '../types/types';

z.config({ jitless: true }); // The production CSP forbids dynamic code generation.

export const STORAGE_KEY = 'physioplan-pro-v1';
const text = z.string().max(20000);
const requiredText = z.string().trim().min(1).max(500);
const id = z.string().min(1).max(100);
const date = z.iso.date();
const optionalDate = z.union([date, z.literal('')]);
const timestamp = z.iso.datetime({ offset: true });
export const blankBoard = (): CanvasBoardData => ({ preset: 'blank', strokes: [], stickies: [], arrows: [] });
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const x = z.number().min(0).max(900);
const y = z.number().min(0).max(600);
const boardSchema = z.object({
  preset: z.enum(CANVAS_PRESETS).default('blank'),
  strokes: z.array(z.object({ id, tool: z.enum(['pen', 'highlighter']), color, size: z.number().positive().max(64), points: z.array(z.object({ x, y })).min(1) })).default([]),
  stickies: z.array(z.object({ id, x, y, text: z.string().max(500), color })).default([]),
  arrows: z.array(z.object({ id, x1: x, y1: y, x2: x, y2: y, color })).default([]),
});
export const noteSchema = z.object({
  id, patientId: z.string().max(100), date, text, createdAt: timestamp, updatedAt: timestamp,
  title: z.string().max(500).default(''), category: z.enum(NOTE_CATEGORIES).default('Szabad jegyzet'),
  callout: text.default(''), checklist: z.array(z.object({ id, text: z.string().max(500), done: z.boolean() })).default([]),
  canvasData: boardSchema.default(blankBoard),
});

export function newNote(patientId = ''): PatientNote {
  const now = new Date();
  return noteSchema.parse({ id: crypto.randomUUID(), patientId, date: localDate(now), text: '', createdAt: now.toISOString(), updatedAt: now.toISOString() });
}
const movements = z.array(z.enum(Object.keys(MOVEMENTS) as [Movement, ...Movement[]])).max(10);
const flags = z.object({
  caudaEquina: z.boolean(), feverNightPain: z.boolean(), trauma: z.boolean(),
  neurological: z.boolean(), weightLoss: z.boolean(),
});
const exerciseSchema = z.object({
  id, name: requiredText, bodyArea: z.enum(BODY_AREAS), type: z.enum(EXERCISE_TYPES),
  equipment: z.enum(EQUIPMENT), goal: requiredText, instructions: z.string().trim().min(1).max(20000),
  suggestedSets: z.number().int().min(1).max(20),
  suggestedReps: z.number().int().min(1).max(100),
  suggestedHold: z.number().int().min(0).max(600),
  progression: text, regression: text, contraindications: text, movements, custom: z.boolean(),
});
export const dataSchema: z.ZodType<AppData> = z.object({
  version: z.literal(2),
  patients: z.array(z.object({
    id, name: requiredText, birthDate: optionalDate, occupation: text, email: text, phone: text,
    diagnosis: text, bodyArea: z.enum(BODY_AREAS), pain: z.number().int().min(1).max(10),
    history: text, redFlags: flags, active: z.boolean(), createdAt: timestamp, updatedAt: timestamp,
    assessment: z.object({
      activeROM: text, passiveROM: text, muscleStrength: z.number().int().min(0).max(5),
      clinicalTests: text, contraindicatedMovements: movements,
    }),
  })).max(10000),
  exercises: z.array(exerciseSchema).min(1).max(10000),
  plans: z.array(z.object({
    id, patientId: id, title: requiredText, date,
    therapist: z.object({ name: text, contact: text }),
    exercises: z.array(z.object({
      id, exercise: exerciseSchema, sets: z.number().int().min(1).max(20),
      reps: z.number().int().min(1).max(100), holdSeconds: z.number().int().min(0).max(600),
      restSeconds: z.number().int().min(0).max(600), weeklyFrequency: z.number().int().min(1).max(7), note: text,
    })).min(1).max(100),
    advice: text, createdAt: timestamp,
  })).max(10000),
  notes: z.array(noteSchema).max(100000),
  events: z.array(z.object({
    id, patientId: z.string().max(100), type: z.enum(EVENT_TYPES), title: requiredText, startsAt: timestamp,
    durationMinutes: z.number().int().min(1).max(1440), notes: text, createdAt: timestamp, updatedAt: timestamp,
  })).max(100000),
  therapist: z.object({ name: text, contact: text }),
}).superRefine((data, ctx) => {
  for (const [label, items] of [['patients', data.patients], ['exercises', data.exercises], ['plans', data.plans], ['notes', data.notes], ['events', data.events]] as const) {
    if (new Set(items.map(item => item.id)).size !== items.length) {
      ctx.addIssue({ code: 'custom', message: `Ismétlődő azonosító: ${label}.` });
    }
  }
  const patients = new Set(data.patients.map(patient => patient.id));
  for (const item of [...data.notes, ...data.events]) {
    if (item.patientId !== '' && !patients.has(item.patientId)) ctx.addIssue({ code: 'custom', message: 'A jegyzethez / időponthoz tartozó páciens hiányzik.' });
  }
  data.plans.forEach(plan => {
    if (!patients.has(plan.patientId)) ctx.addIssue({ code: 'custom', message: 'A tervhez tartozó páciens hiányzik.' });
    if (new Set(plan.exercises.map(item => item.id)).size !== plan.exercises.length) {
      ctx.addIssue({ code: 'custom', message: 'Ismétlődő gyakorlat-azonosító a tervben.' });
    }
  });
});

export function emptyData(): AppData {
  return { version: 2, patients: [], exercises: initialExercises, plans: [], notes: [], events: [], therapist: { name: '', contact: '' } };
}

export function missingBuiltInExercises(exercises: readonly Exercise[]): Exercise[] {
  const ids = new Set(exercises.map(item => item.id));
  return initialExercises.filter(item => !ids.has(item.id));
}

/** Upgrades v1 databases/backups (no notes or events) to the current shape. */
function migrate(value: unknown): unknown {
  if (value && typeof value === 'object' && !Array.isArray(value) && (value as { version?: unknown }).version === 1) {
    return { ...value, version: 2, notes: [], events: [] };
  }
  return value;
}

export function validateData(value: unknown): AppData {
  const result = dataSchema.safeParse(migrate(value));
  if (!result.success) {
    const issue = result.error.issues[0];
    const detail = issue?.code === 'custom' ? issue.message : `Hibás vagy hiányzó mező: ${issue?.path.join('.') || 'adatbázis'}.`;
    throw new Error(`Érvénytelen vagy nem támogatott biztonsági mentés: ${detail}`);
  }
  return result.data;
}

export function parseBackup(raw: string): AppData {
  let value: unknown;
  try { value = JSON.parse(raw); }
  catch { throw new Error('A fájl nem érvényes JSON. Válassz PhysioPlan biztonsági mentést.'); }
  const data = validateData(value);
  const missing = missingBuiltInExercises(data.exercises);
  return missing.length ? validateData({ ...data, exercises: [...data.exercises, ...missing] }) : data;
}

export function readStoredData(storage: Pick<Storage, 'getItem'>): AppData {
  const raw = storage.getItem(STORAGE_KEY);
  return raw === null ? emptyData() : parseBackup(raw);
}

export function writeStoredData(storage: Pick<Storage, 'setItem'>, data: AppData): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(dataSchema.parse(data)));
}

export function localDate(dateValue = new Date()): string {
  return `${dateValue.getFullYear()}-${String(dateValue.getMonth() + 1).padStart(2, '0')}-${String(dateValue.getDate()).padStart(2, '0')}`;
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(`${value.slice(0, 10)}T12:00:00`));
}

export function newPatient(): Patient {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), name: '', birthDate: '', occupation: '', email: '', phone: '', diagnosis: '',
    bodyArea: 'Lumbális gerinc', pain: 3, history: '', active: true, createdAt: now, updatedAt: now,
    redFlags: { caudaEquina: false, feverNightPain: false, trauma: false, neurological: false, weightLoss: false },
    assessment: { activeROM: '', passiveROM: '', muscleStrength: 5, clinicalTests: '', contraindicatedMovements: [] },
  };
}

export function hasRedFlags(flags: RedFlags): boolean {
  return Object.keys(RED_FLAG_LABELS).some(key => flags[key as keyof RedFlags]);
}

export function conflicts(patient: Patient | undefined, exercise: Exercise): string[] {
  return patient ? exercise.movements.filter(movement => patient.assessment.contraindicatedMovements.includes(movement)).map(movement => MOVEMENTS[movement]) : [];
}

export function planItem(exercise: Exercise): PlanExercise {
  return {
    id: crypto.randomUUID(), exercise, sets: exercise.suggestedSets, reps: exercise.suggestedReps,
    holdSeconds: exercise.suggestedHold, restSeconds: 30, weeklyFrequency: 3, note: '',
  };
}

export function downloadBackup(data: AppData): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `physioplan-mentes-${localDate()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
