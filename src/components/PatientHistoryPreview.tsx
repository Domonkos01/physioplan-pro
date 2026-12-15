import { AlertTriangle, History } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { eventTimeRange } from '../lib/calendar';
import { formatDate, localDate } from '../lib/data';
import { patientHistory, vasTone } from '../lib/patientHistory';
import { MOVEMENTS } from '../types/types';
import type { Patient, PatientNote, TherapyEvent } from '../types/types';

export function MovementWarnings({ patient }: { patient: Patient }) {
  const movements = patient.assessment.contraindicatedMovements;
  if (!movements.length) return null;
  return <div className="alert alert-red dossier-warning">
    <AlertTriangle size={18} aria-hidden="true" />
    <div><strong>Ellenjavallt mozgások</strong><div className="dossier-tags">
      {movements.map((movement, index) => <span className="badge badge-red" key={`${movement}:${index}`}>{MOVEMENTS[movement]}</span>)}
    </div></div>
  </div>;
}

export function MeasurementBadges({ vasScore, romNote }: Pick<PatientNote, 'vasScore' | 'romNote'>) {
  if (vasScore == null && !romNote?.trim()) return null;
  return <div className="dossier-tags">
    {vasScore != null && <span className={`badge measurement-${vasTone(vasScore)}`}>VAS {vasScore}/10</span>}
    {romNote?.trim() && <span className="badge dossier-rom">ROM: {romNote}</span>}
  </div>;
}

export function AppointmentTime({ event }: { event: TherapyEvent }) {
  return <time dateTime={event.startsAt}>{formatDate(localDate(new Date(event.startsAt)))} · {eventTimeRange(event)}</time>;
}

export function PatientHistoryPreview({ patientId, excludeNoteId, excludeEventId }: {
  patientId: string; excludeNoteId?: string; excludeEventId?: string;
}) {
  const { data } = useApp();
  const patient = data.patients.find(item => item.id === patientId);
  if (!patient) return null;
  const { events, notes, plans: [plan] } = patientHistory(data, patientId);
  const recentEvents = events.filter(item => item.id !== excludeEventId).slice(0, 3);
  const recentNotes = notes.filter(item => item.id !== excludeNoteId).slice(0, 2);
  return <div className="history-preview">
    <MovementWarnings patient={patient} />
    <details key={patientId}>
      <summary><History size={16} aria-hidden="true" /> Korábbi kezelések</summary>
      <div className="history-preview-content">
        <section><h3>Legutóbbi időpontok</h3>
          {recentEvents.length ? <ul>{recentEvents.map(item => <li key={item.id}><strong>{item.title}</strong><small><AppointmentTime event={item} /></small></li>)}</ul> : <p className="muted">Nincs rögzített időpont.</p>}
        </section>
        <section><h3>Legutóbbi jegyzetek</h3>
          {recentNotes.length ? <ul>{recentNotes.map(item => <li key={item.id}>
            <strong>{item.title.trim() || 'Névtelen jegyzet'}</strong><small>{formatDate(item.date)} · {item.category}</small>
            {item.callout.trim() && <p className="history-focus">{item.callout}</p>}
            <MeasurementBadges vasScore={item.vasScore} romNote={item.romNote} />
          </li>)}</ul> : <p className="muted">Nincs korábbi jegyzet.</p>}
        </section>
        <section><h3>Legutóbbi tornaterv</h3>
          {plan ? <><strong>{plan.title}</strong><small>{formatDate(plan.date)}</small><ul className="history-exercises">
            {plan.exercises.map(item => <li key={item.id}>{item.exercise.name}</li>)}
          </ul></> : <p className="muted">Nincs mentett tornaterv.</p>}
        </section>
      </div>
    </details>
  </div>;
}
