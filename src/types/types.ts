export const BODY_AREAS = ['Váll', 'Nyak', 'Lumbális gerinc', 'Csípő', 'Térd', 'Boka'] as const;
export const EXERCISE_TYPES = ['Mobilizáció', 'Nyújtás', 'Erősítés', 'Stabilizáció', 'Propriocepció'] as const;
export const EQUIPMENT = ['Saját testsúly', 'Gumiszalag', 'Labda', 'Súlyzó'] as const;
export const MOVEMENTS = {
  'shoulder-elevation': 'Váll emelése fej fölé',
  'shoulder-rotation': 'Váll rotációja',
  'neck-motion': 'Nyaki gerinc mozgása',
  'lumbar-flexion': 'Lumbális flexió',
  'lumbar-extension': 'Lumbális extenzió',
  'hip-flexion': 'Csípő mély hajlítása',
  'hip-abduction': 'Csípő abdukciója',
  'knee-load': 'Térd terhelése',
  'ankle-load': 'Boka terhelése',
  'balance': 'Támasz nélküli egyensúlyozás',
} as const;
export const RED_FLAG_LABELS = {
  caudaEquina: 'Új vizelet-/székletürítési zavar vagy gáttáji érzéskiesés',
  feverNightPain: 'Láz és/vagy megmagyarázhatatlan, erős éjszakai fájdalom',
  trauma: 'Jelentős trauma vagy feltételezett törés',
  neurological: 'Új vagy gyorsan romló izomgyengeség / neurológiai tünet',
  weightLoss: 'Megmagyarázhatatlan fogyás vagy daganatos előzmény',
} as const;

export type BodyArea = typeof BODY_AREAS[number];
export type ExerciseType = typeof EXERCISE_TYPES[number];
export type Equipment = typeof EQUIPMENT[number];
export type Movement = keyof typeof MOVEMENTS;
export type RedFlags = Record<keyof typeof RED_FLAG_LABELS, boolean>;

export interface Assessment {
  activeROM: string;
  passiveROM: string;
  muscleStrength: number;
  clinicalTests: string;
  contraindicatedMovements: Movement[];
}

export interface Patient {
  id: string;
  name: string;
  birthDate: string;
  occupation: string;
  email: string;
  phone: string;
  diagnosis: string;
  bodyArea: BodyArea;
  pain: number;
  history: string;
  redFlags: RedFlags;
  assessment: Assessment;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Exercise {
  id: string;
  name: string;
  bodyArea: BodyArea;
  type: ExerciseType;
  equipment: Equipment;
  goal: string;
  instructions: string;
  suggestedSets: number;
  suggestedReps: number;
  suggestedHold: number;
  progression: string;
  regression: string;
  contraindications: string;
  movements: Movement[];
  custom: boolean;
}

/** Exercise snapshots preserve instructions in already saved patient plans. */
export interface PlanExercise {
  id: string;
  exercise: Exercise;
  sets: number;
  reps: number;
  holdSeconds: number;
  restSeconds: number;
  weeklyFrequency: number;
  note: string;
}

export interface Therapist {
  name: string;
  contact: string;
}

export interface Plan {
  id: string;
  patientId: string;
  title: string;
  date: string;
  therapist: Therapist;
  exercises: PlanExercise[];
  advice: string;
  createdAt: string;
}

/** Dated clinical progress note (e.g. SOAP note) attached to a patient. */
export interface PatientNote {
  id: string;
  patientId: string;
  date: string;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export const EVENT_TYPES = ['Kezelés', 'Felmérés', 'Kontroll', 'Egyéb'] as const;
export type EventType = typeof EVENT_TYPES[number];

/** A scheduled or completed therapy appointment. */
export interface TherapyEvent {
  id: string;
  /** Empty for an appointment without an attached patient. */
  patientId: string;
  type: EventType;
  title: string;
  startsAt: string;
  durationMinutes: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppData {
  version: 2;
  patients: Patient[];
  exercises: Exercise[];
  plans: Plan[];
  notes: PatientNote[];
  events: TherapyEvent[];
  therapist: Therapist;
}

export type Page = 'dashboard' | 'patients' | 'calendar' | 'exercises' | 'builder' | 'plans' | 'settings';
