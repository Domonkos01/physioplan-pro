import { read, utils, write } from 'xlsx';
import { describe, expect, it } from 'vitest';
import type { AppData } from '../types/types';
import { emptyData, newNote, newPatient, planItem } from './data';
import { buildPracticeWorkbook } from './excelExport';

function fixture(): AppData {
  const data = emptyData();
  const p = { ...newPatient(), id: 'p1', name: 'Teszt páciens', birthDate: '2000-09-11', diagnosis: '=Szöveg' };
  data.patients = [p];
  const date = '2026-12-15T10:00:00Z';
  data.events = [
    { id: 'e1', patientId: p.id, title: 'Kezelés', type: 'Kezelés', startsAt: date, durationMinutes: 45, notes: 'Próba', createdAt: date, updatedAt: date },
    { id: 'e2', patientId: '', title: 'Értekezlet', type: 'Egyéb', startsAt: '2026-11-15T10:00:00Z', durationMinutes: 30, notes: '', createdAt: date, updatedAt: date },
  ];
  data.notes = [
    { ...newNote(p.id), date: '2026-12-15', vasScore: 0 },
    { ...newNote(p.id), date: '2026-12-14', vasScore: 5, romNote: 'Váll flexió 145°' },
  ];
  data.plans = [{
    id: 't1', patientId: p.id, date: '2026-12-15', title: 'Mintaterv', therapist: data.therapist,
    exercises: [planItem(data.exercises[0])], advice: '', createdAt: date,
  }];
  return data;
}

describe('Excel export', () => {
  it('round-trips four sheets with row counts, numeric totals and plain-text patient data', () => {
    const data = fixture();
    const workbook = buildPracticeWorkbook(data, '', new Date('2026-12-15T12:00:00Z'));
    const bytes = write(workbook, { bookType: 'xlsx', type: 'array' });
    const saved = read(bytes, { type: 'array', cellStyles: true });
    expect(saved.SheetNames).toEqual(['Kezelések és óraszámok', 'Páciensnyilvántartás', 'Gyakorlatbank', 'Tornatervek']);
    const rows = saved.SheetNames.map(name => utils.sheet_to_json<unknown[]>(saved.Sheets[name], { header: 1 }));
    expect(rows.map(sheet => sheet.length)).toEqual([4, 2, 103, 2]);
    expect(rows[0].at(-1)?.slice(0, 5)).toEqual(['Összesen', '2 esemény', '', 75, 1.25]);
    expect(rows[1][1]).toEqual(['Teszt páciens', '2000-09-11 / 26 év', '=Szöveg', '', 0, 'Váll flexió 145°', 1, 1]);
    expect(saved.Sheets['Páciensnyilvántartás'].C2).toMatchObject({ t: 's', v: '=Szöveg' });
    expect(saved.Sheets['Páciensnyilvántartás'].C2.f).toBeUndefined();
    expect(saved.Sheets.Gyakorlatbank['!cols']).toHaveLength(10);
    expect(rows[3][1]).toEqual(['2026-12-15', 'Teszt páciens', 'Mintaterv', 1, data.exercises[0].name]);
  });

  it('filters only appointments by month and totals an empty period correctly', () => {
    const data = fixture();
    const rows = (month: string) => {
      const { Sheets, SheetNames } = buildPracticeWorkbook(data, month);
      return SheetNames.map(name => utils.sheet_to_json<unknown[]>(Sheets[name], { header: 1 }));
    };
    expect(rows('2026-12').map(sheet => sheet.length)).toEqual([3, 2, 103, 2]);
    expect(rows('2026-12')[0].at(-1)?.slice(3, 5)).toEqual([45, 0.75]);
    expect(rows('2026-10')[0].at(-1)?.slice(0, 5)).toEqual(['Összesen', '0 esemény', '', 0, 0]);
  });
});
