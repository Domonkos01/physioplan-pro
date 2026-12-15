import type { AppData } from '../types/types';

export function patientHistory(data: AppData, patientId: string) {
  const belongs = (item: { patientId: string }) => Boolean(patientId) && item.patientId === patientId;
  return {
    events: data.events.filter(belongs).sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)),
    notes: data.notes.filter(belongs).sort((a, b) => b.date.localeCompare(a.date) || Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    plans: data.plans.filter(belongs).sort((a, b) => b.date.localeCompare(a.date) || Date.parse(b.createdAt) - Date.parse(a.createdAt)),
  };
}

export const vasTone = (score: number) => score <= 2 ? 'teal' : score <= 6 ? 'amber' : 'red';
