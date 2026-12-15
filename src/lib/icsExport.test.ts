import { describe, expect, it } from 'vitest';
import type { TherapyEvent } from '../types/types';
import { buildEventsIcs } from './icsExport';

const event: TherapyEvent = {
  id: 'Kovács Péter – belső azonosító', patientId: 'p1', title: 'Kezelés – Kovács Péter', type: 'Kezelés',
  startsAt: '2026-03-29T01:45:00+01:00', durationMinutes: 45,
  notes: 'Bizalmas; klinikai megjegyzés, próba\\adat\r\nBEGIN:VEVENT',
  createdAt: '2026-03-01T10:00:00Z', updatedAt: '2026-03-01T10:00:00Z',
};
const options = { patientNames: new Map([['p1', 'Kovács Péter']]), now: new Date('2026-03-01T12:30:01Z') };
const unfold = (value: string) => value.replace(/\r\n /g, '');

describe('iCalendar export', () => {
  it('uses CRLF, UTC times across the DST transition, and stable opaque event IDs', async () => {
    const raw = await buildEventsIcs([event, { ...event, id: 'second' }, event], options);
    expect(raw.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(raw.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(raw.endsWith('END:VCALENDAR\r\n')).toBe(true);
    const value = unfold(raw);
    expect(value).toContain('DTSTAMP:20260301T123001Z\r\nDTSTART:20260329T004500Z\r\nDTEND:20260329T013000Z');
    const uids = value.match(/^UID:.+/gm) ?? [];
    expect(new Set(uids).size).toBe(2);
    expect(unfold(await buildEventsIcs([event], options))).toContain(uids[0]);
  });

  it('omits original titles, names, notes and raw identifiers from protected modes', async () => {
    const monogram = unfold(await buildEventsIcs([event], options));
    const neutral = unfold(await buildEventsIcs([event], { ...options, privacyMode: 'neutral' }));
    expect(monogram).toContain('SUMMARY:Gyógytorna – K. P.\r\nDESCRIPTION:\r\n');
    expect(neutral).toContain('SUMMARY:Gyógytorna kezelés\r\nDESCRIPTION:\r\n');
    expect(neutral).not.toContain('K. P.');
    for (const value of [monogram, neutral]) expect(value).not.toMatch(/Kovács|Péter|Bizalmas|belső/);
  });

  it('escapes full text and folds Unicode lines at 75 UTF-8 bytes without injecting extra events', async () => {
    const single = { ...event, title: 'Árvíztűrő 🌊 '.repeat(15) };
    const raw = await buildEventsIcs([single], { ...options, privacyMode: 'full' });
    expect(raw.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(unfold(raw)).toContain(`SUMMARY:${single.title}\r\n`);
    expect(unfold(raw)).toContain('DESCRIPTION:Bizalmas\\; klinikai megjegyzés\\, próba\\\\adat\\nBEGIN:VEVENT\r\n');
    expect(unfold(raw).match(/^BEGIN:VEVENT$/gm)).toHaveLength(1);
  });
});
