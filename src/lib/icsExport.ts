import type { TherapyEvent } from '../types/types';
import { eventEnd } from './calendar';
import { downloadBlob } from './download';

export type PrivacyMode = 'monogram' | 'neutral' | 'full';
type IcsOptions = { privacyMode?: PrivacyMode; patientNames?: ReadonlyMap<string, string>; now?: Date };

const encoder = new TextEncoder();
const timestamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
const escapeText = (text: string) => text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
  .replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[,;]/g, '\\$&');

function fold(line: string): string {
  let result = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) { result += '\r\n '; size = 1; }
    result += char;
    size += bytes;
  }
  return result;
}

function initials(name: string): string {
  return name.normalize('NFC').split(/\s+/).flatMap(word => {
    const letter = word.match(/\p{L}/u)?.[0];
    return letter ? [`${letter.toLocaleUpperCase('hu')}.`] : [];
  }).join(' ');
}

export async function buildEventsIcs(events: readonly TherapyEvent[], {
  privacyMode = 'monogram', patientNames, now = new Date(),
}: IcsOptions = {}): Promise<string> {
  const distinct = new Map(events.map(event => [event.id, event]));
  const entries = await Promise.all([...distinct.values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)).map(async event => {
    // Keep UIDs stable across exports without exposing imported IDs in calendar files.
    const hash = await crypto.subtle.digest('SHA-256', encoder.encode(event.id));
    const uid = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
    const monogram = privacyMode === 'monogram' && event.patientId ? initials(patientNames?.get(event.patientId) ?? '') : '';
    const summary = privacyMode === 'full' ? event.title : monogram ? `Gyógytorna – ${monogram}` : 'Gyógytorna kezelés';
    const description = privacyMode === 'full' ? event.notes : '';
    return [
      'BEGIN:VEVENT', `UID:${uid}@physioplan-pro`, `DTSTAMP:${timestamp(now)}`,
      `DTSTART:${timestamp(new Date(event.startsAt))}`, `DTEND:${timestamp(eventEnd(event))}`,
      `SUMMARY:${escapeText(summary)}`, `DESCRIPTION:${escapeText(description)}`,
      'END:VEVENT',
    ];
  }));
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PhysioPlan Pro//Calendar Export//HU', 'CALSCALE:GREGORIAN',
    ...entries.flat(), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

export async function downloadEventsIcs(events: readonly TherapyEvent[], options?: IcsOptions): Promise<void> {
  downloadBlob(new Blob([await buildEventsIcs(events, options)], { type: 'text/calendar;charset=utf-8' }), 'PhysioPlan_Naptar.ics');
}

export function downloadEventIcs(event: TherapyEvent, options?: IcsOptions): Promise<void> {
  return downloadEventsIcs([event], options);
}
