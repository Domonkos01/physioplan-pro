import { describe, expect, it } from 'vitest';
import type { TherapyEvent } from '../types/types';
import { eventsOnDay, hasOverlap, movePeriod, parseLocalStart, startOfWeek } from './calendar';
import { localDate } from './data';

function appointment(id: string, start: Date, durationMinutes: number): TherapyEvent {
  const timestamp = start.toISOString();
  return { id, title: id, patientId: '', type: 'Egyéb', startsAt: timestamp, durationMinutes, notes: '', createdAt: timestamp, updatedAt: timestamp };
}

describe('Calendar scheduling', () => {
  it('starts on Monday and clamps navigation to the last day of a shorter month', () => {
    expect(localDate(startOfWeek(new Date(2026, 11, 6)))).toBe('2026-11-30');
    expect(localDate(movePeriod(new Date(2028, 0, 31), 'month', 1))).toBe('2028-02-29');
  });

  it('includes overnight events on both days but excludes events ending at midnight from the next day', () => {
    const midnight = appointment('midnight', new Date(2026, 11, 14, 23), 60);
    const overnight = appointment('overnight', new Date(2026, 11, 14, 23, 45), 60);
    const next = appointment('next', new Date(2026, 11, 15, 9), 45);
    const events = [next, overnight, midnight];
    expect(eventsOnDay(events, new Date(2026, 11, 14))).toEqual([midnight, overnight]);
    expect(eventsOnDay(events, new Date(2026, 11, 15))).toEqual([overnight, next]);
  });

  it('warns for overlaps across midnight, but not for adjacent events or the event being edited', () => {
    const event = appointment('test', new Date(2026, 11, 14, 23, 45), 30);
    expect(hasOverlap([event], new Date(2026, 11, 15, 0, 10), 30)).toBe(true);
    expect(hasOverlap([event], new Date(2026, 11, 15, 0, 15), 30)).toBe(false);
    expect(hasOverlap([event], new Date(event.startsAt), 30, event.id)).toBe(false);
  });

  it('parses date and time together as browser-local time and rejects normalized invalid dates', () => {
    expect(parseLocalStart('2026-12-15', '08:30')).toEqual(new Date(2026, 11, 15, 8, 30));
    expect(parseLocalStart('2026-02-31', '08:30')).toBeNull();
  });
});
