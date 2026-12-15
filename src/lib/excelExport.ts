import { utils, write } from 'xlsx';
import type { WorkBook } from 'xlsx';
import { MOVEMENTS } from '../types/types';
import type { AppData } from '../types/types';
import { eventEnd, formatTime } from './calendar';
import { localDate } from './data';
import { downloadBlob } from './download';

type Cell = string | number;

class WorkbookExportError extends Error {
  override name = 'WorkbookExportError';
}

function appendSheet(workbook: WorkBook, name: string, rows: Cell[][]) {
  const widths = rows[0].map(() => 12);
  for (const row of rows) row.forEach((value, col) => {
    if (typeof value === 'string' && value.length > 32767) {
      throw new WorkbookExportError(`A(z) „${name}” munkalapon egy mező meghaladja az Excel 32 767 karakteres cellakorlátját. Rövidítsd a mezőt az exporthoz, vagy használj JSON-mentést.`);
    }
    for (const line of String(value).split(/\r?\n/)) widths[col] = Math.min(64, Math.max(widths[col], line.length + 2));
  });
  const sheet = utils.aoa_to_sheet(rows);
  sheet['!cols'] = widths.map(wch => ({ wch }));
  utils.book_append_sheet(workbook, sheet, name);
  return sheet;
}

export function buildPracticeWorkbook(data: AppData, month = '', now = new Date()): WorkBook {
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new WorkbookExportError('Érvénytelen exporthónap.');
  const workbook = utils.book_new();
  const names = new Map(data.patients.map(item => [item.id, item.name]));
  const events = data.events.filter(item => !month || localDate(new Date(item.startsAt)).startsWith(month))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const minutes = events.reduce((sum, item) => sum + item.durationMinutes, 0);
  const sessions = appendSheet(workbook, 'Kezelések és óraszámok', [
    ['Dátum', 'Kezdés', 'Befejezés', 'Időtartam (perc)', 'Időtartam (óra)', 'Páciens / Megnevezés', 'Kategória', 'Megjegyzés'],
    ...events.map(item => {
      const start = new Date(item.startsAt);
      const end = eventEnd(item);
      const day = localDate(start);
      const endDay = localDate(end);
      return [day, formatTime(start), day === endDay ? formatTime(end) : `${endDay} ${formatTime(end)}`,
        item.durationMinutes, item.durationMinutes / 60, names.get(item.patientId) ?? item.title, item.type, item.notes];
    }),
    ['Összesen', `${events.length} esemény`, '', minutes, minutes / 60],
  ]);
  for (let row = 2; row <= events.length + 2; row++) sessions[`E${row}`].z = '0.00';

  const treatments = new Map<string, number>();
  const planCounts = new Map<string, number>();
  for (const item of data.events) if (item.type === 'Kezelés') treatments.set(item.patientId, (treatments.get(item.patientId) ?? 0) + 1);
  for (const item of data.plans) planCounts.set(item.patientId, (planCounts.get(item.patientId) ?? 0) + 1);
  const latestVas = new Map<string, number>();
  const latestRom = new Map<string, string>();
  const notes = [...data.notes].sort((a, b) => b.date.localeCompare(a.date) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
  for (const item of notes) {
    if (item.vasScore != null && !latestVas.has(item.patientId)) latestVas.set(item.patientId, item.vasScore);
    if (item.romNote?.trim() && !latestRom.has(item.patientId)) latestRom.set(item.patientId, item.romNote);
  }
  const today = localDate(now);
  appendSheet(workbook, 'Páciensnyilvántartás', [
    ['Név', 'Születési dátum / Kor', 'Diagnózis', 'Ellenjavallt mozgások', 'Legutóbbi VAS (0-10)', 'Legutóbbi ROM', 'Összes kezelés (db)', 'Mentett tervek (db)'],
    ...data.patients.map(item => {
      const age = Number(today.slice(0, 4)) - Number(item.birthDate.slice(0, 4)) - Number(today.slice(5) < item.birthDate.slice(5));
      const birth = item.birthDate && item.birthDate <= today ? `${item.birthDate} / ${age} év` : item.birthDate;
      return [item.name, birth, item.diagnosis, item.assessment.contraindicatedMovements.map(key => MOVEMENTS[key]).join(', '),
        latestVas.get(item.id) ?? item.pain, latestRom.get(item.id) ?? item.assessment.activeROM, treatments.get(item.id) ?? 0, planCounts.get(item.id) ?? 0];
    }),
  ]);
  appendSheet(workbook, 'Gyakorlatbank', [
    ['Azonosító', 'Gyakorlat neve', 'Testtáj', 'Típus', 'Eszköz', 'Sorozat', 'Ismétlés', 'Kitartás (mp)', 'Cél', 'Ellenjavallatok'],
    ...data.exercises.map(item => [item.id, item.name, item.bodyArea, item.type, item.equipment, item.suggestedSets,
      item.suggestedReps, item.suggestedHold, item.goal, item.contraindications]),
  ]);
  appendSheet(workbook, 'Tornatervek', [
    ['Dátum', 'Páciens', 'Terv címe', 'Gyakorlatok száma', 'Gyakorlatok listája'],
    ...data.plans.map(item => [item.date, names.get(item.patientId) ?? '', item.title, item.exercises.length,
      item.exercises.map(entry => entry.exercise.name).join('; ')]),
  ]);
  return workbook;
}

export function downloadPracticeWorkbook(data: AppData, month = ''): void {
  const now = new Date();
  const bytes: ArrayBuffer = write(buildPracticeWorkbook(data, month, now), { type: 'array', bookType: 'xlsx', compression: true });
  downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `PhysioPlan_Praxis_${month || localDate(now).slice(0, 7)}.xlsx`);
}
