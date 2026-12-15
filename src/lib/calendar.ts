import type { TherapyEvent } from '../types/types';
import { localDate } from './data';

export type CalendarView = 'month' | 'week' | 'day';
const MINUTE = 60_000;
const timeFormat = new Intl.DateTimeFormat('hu-HU', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export const formatTime = (date: Date) => timeFormat.format(date);
export const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
export const addDays = (date: Date, count: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + count);
export const startOfWeek = (date: Date) => addDays(date, -((date.getDay() + 6) % 7));

export function movePeriod(date: Date, view: CalendarView, direction: number): Date {
  if (view !== 'month') return addDays(date, direction * (view === 'week' ? 7 : 1));
  const first = new Date(date.getFullYear(), date.getMonth() + direction, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  first.setDate(Math.min(date.getDate(), last));
  return first;
}

export function parseLocalStart(date: string, time: string): Date | null {
  if (!date || !time) return null;
  const start = new Date(`${date}T${time}`);
  return Number.isFinite(start.getTime()) && localDate(start) === date && formatTime(start) === time ? start : null;
}

export const eventEnd = (event: TherapyEvent) => new Date(Date.parse(event.startsAt) + event.durationMinutes * MINUTE);

function intersects(start: number, end: number, otherStart: number, otherEnd: number) {
  return start < otherEnd && otherStart < end;
}

export function eventsOnDay(events: TherapyEvent[], day: Date): TherapyEvent[] {
  const start = +startOfDay(day);
  const end = +addDays(day, 1);
  return events.filter(event => intersects(Date.parse(event.startsAt), +eventEnd(event), start, end))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

export function hasOverlap(events: TherapyEvent[], start: Date, duration: number, excludeId?: string): boolean {
  return events.some(event => event.id !== excludeId &&
    intersects(+start, +start + duration * MINUTE, Date.parse(event.startsAt), +eventEnd(event)));
}

export function eventTimeRange(event: TherapyEvent): string {
  const start = new Date(event.startsAt);
  const end = eventEnd(event);
  const date = new Intl.DateTimeFormat('hu-HU', { month: 'short', day: 'numeric' });
  return localDate(start) === localDate(end)
    ? `${formatTime(start)}–${formatTime(end)}`
    : `${date.format(start)} ${formatTime(start)} – ${date.format(end)} ${formatTime(end)}`;
}

export const searchKey = (text: string) => text.toLocaleLowerCase('hu').normalize('NFD').replace(/\p{M}/gu, '').trim();
