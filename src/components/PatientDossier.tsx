import { useEffect, useRef, useState } from 'react';
import { CalendarPlus, ClipboardList, NotebookPen, Pencil } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDate, localDate } from '../lib/data';
import { patientHistory } from '../lib/patientHistory';
import { drawBoard, HEIGHT, WIDTH } from '../lib/whiteboard';
import type { CanvasBoardData, Patient, PatientNote, Plan } from '../types/types';
import { AppointmentTime, MeasurementBadges, MovementWarnings } from './PatientHistoryPreview';
import { Modal, RedFlagAlert } from './UI';

type Props = {
  patient: Patient;
  onClose: () => void;
  onAppointment: () => void;
  onNote: (note?: PatientNote) => void;
  onPlan: () => void;
  onOpenPlan: (plan: Plan) => void;
  onEdit: () => void;
};

const filters = { all: 'Mind', event: 'Időpontok', note: 'Jegyzetek', plan: 'Tervek' } as const;

export function PatientDossier({ patient, onClose, onAppointment, onNote, onPlan, onOpenPlan, onEdit }: Props) {
  const { data } = useApp();
  const [filter, setFilter] = useState<keyof typeof filters>('all');
  const { events, notes, plans } = patientHistory(data, patient.id);
  const now = new Date();
  const today = localDate(now);
  const showAge = Boolean(patient.birthDate && patient.birthDate <= today);
  const age = showAge ? Number(today.slice(0, 4)) - Number(patient.birthDate.slice(0, 4))
    - Number(today.slice(5) < patient.birthDate.slice(5)) : null;
  const timeline = [
    ...events.map(item => ({ kind: 'event' as const, item, day: localDate(new Date(item.startsAt)), time: Date.parse(item.startsAt) })),
    ...notes.map(item => ({ kind: 'note' as const, item, day: item.date, time: Date.parse(item.createdAt) })),
    ...plans.map(item => ({ kind: 'plan' as const, item, day: item.date, time: Date.parse(item.createdAt) })),
  ].filter(entry => filter === 'all' || entry.kind === filter)
    .sort((a, b) => b.day.localeCompare(a.day) || b.time - a.time);

  return <Modal title="Egységes páciensdosszié" onClose={onClose} wide>
    <div className="form-section dossier">
      <header className="dossier-header">
        <h2>{patient.name}</h2>
        <p>{patient.birthDate ? <>Születési dátum: {formatDate(patient.birthDate)}{age != null && ` · ${age} éves`}</> : 'Nincs megadott születési dátum.'}</p>
        <p><strong>Diagnózis:</strong> {patient.diagnosis || 'Nincs megadva'}</p>
        <div className="dossier-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={onAppointment}><CalendarPlus size={16} /> Időpont</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNote()}><NotebookPen size={16} /> Új jegyzet / tábla</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onPlan}><ClipboardList size={16} /> Új tornaterv</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onEdit}><Pencil size={16} /> Státuszlap szerkesztése</button>
        </div>
      </header>
      <MovementWarnings patient={patient} />
      <RedFlagAlert flags={patient.redFlags} />
      <section className="dossier-section">
        <h3>VAS és mozgástartomány alakulása</h3>
        <ProgressChart notes={notes} />
      </section>
      <section className="dossier-section">
        <h3>Kezelési idővonal</h3>
        <div className="cal-switch dossier-filters" role="group" aria-label="Idővonal szűrése">
          {Object.entries(filters).map(([key, label]) => <button type="button" key={key} aria-pressed={key === filter}
            onClick={() => setFilter(key as keyof typeof filters)}>{label}</button>)}
        </div>
        {!timeline.length && <p className="muted">Ebben a nézetben még nincs bejegyzés.</p>}
        <ul className="dossier-timeline">
          {timeline.map(entry => <li key={`${entry.kind}:${entry.item.id}`} className="dossier-entry">
            {entry.kind === 'event' ? <>
              <div className="dossier-tags"><span className="badge badge-teal">{entry.item.type}</span>
                <span className="badge">{entry.time + entry.item.durationMinutes * 60_000 < now.getTime() ? 'Elmúlt időpont' : 'Tervezett időpont'}</span>
              </div>
              <strong>{entry.item.title}</strong><small><AppointmentTime event={entry.item} /></small>
            </> : entry.kind === 'note' ? <>
              <span className="badge badge-teal">{entry.item.category}</span>
              <strong>{entry.item.title.trim() || 'Névtelen jegyzet'}</strong><small>{formatDate(entry.day)}</small>
              {entry.item.callout.trim() && <p className="history-focus">{entry.item.callout}</p>}
              <MeasurementBadges vasScore={entry.item.vasScore} romNote={entry.item.romNote} />
              <BoardPreview board={entry.item.canvasData} />
              <button type="button" className="text-btn" onClick={() => onNote(entry.item)}>Jegyzet megnyitása</button>
            </> : <>
              <span className="badge badge-teal">Tornaterv</span>
              <strong>{entry.item.title}</strong><small>{formatDate(entry.day)} · {entry.item.exercises.length} gyakorlat</small>
              <button type="button" className="text-btn" onClick={() => onOpenPlan(entry.item)}>Megtekintés / nyomtatás</button>
            </>}
          </li>)}
        </ul>
      </section>
    </div>
  </Modal>;
}

function ProgressChart({ notes }: { notes: PatientNote[] }) {
  const chronological = [...notes].reverse();
  const vas = chronological.flatMap(note => note.vasScore == null ? [] : [{ ...note, score: note.vasScore, time: Date.parse(note.date) }]);
  const rom = chronological.filter(note => note.romNote?.trim());
  const first = vas[0];
  const last = vas.at(-1);
  const y = (score: number) => 126 - score * 11;
  const points = first && last ? vas.map(item => ({
    ...item, x: first.time === last.time ? 270 : 39 + 461 * (item.time - first.time) / (last.time - first.time),
  })) : [];
  return <div className="dossier-progress">
    <div>
      <h4>VAS fájdalomszint (0–10)</h4>
      {first && last ? <>
        <svg className="dossier-chart" viewBox="0 0 530 155" role="img" aria-label="A jegyzetekben rögzített VAS-értékek időrendben">
          {[0, 2, 4, 6, 8, 10].map(score => <g key={score}>
            <line x1="34" y1={y(score)} x2="506" y2={y(score)} />
            <text x="27" y={y(score) + 4} textAnchor="end">{score}</text>
          </g>)}
          <polyline points={points.map(item => `${item.x},${y(item.score)}`).join(' ')} />
          {points.map(item => <circle key={item.id} cx={item.x} cy={y(item.score)} r="4"><title>{formatDate(item.date)}: {item.score}/10</title></circle>)}
          {first.date === last.date ? <text x="270" y="146" textAnchor="middle">{formatDate(first.date)}</text> : <>
            <text x="39" y="146">{formatDate(first.date)}</text>
            <text x="500" y="146" textAnchor="end">{formatDate(last.date)}</text>
          </>}
        </svg>
        <details><summary>Rögzített VAS-értékek ({vas.length})</summary><ul className="dossier-measurements">
          {vas.map(item => <li key={item.id}><time dateTime={item.date}>{formatDate(item.date)}</time> · {item.score}/10</li>)}
        </ul></details>
      </> : <p className="muted">Még nincs VAS-mérés a jegyzetekben.</p>}
    </div>
    <div>
      <h4>ROM-mérések</h4>
      {rom.length ? <ul className="dossier-measurements">{rom.map(item => <li key={item.id}>
        <time dateTime={item.date}>{formatDate(item.date)}</time><p>{item.romNote}</p>
      </li>)}</ul> : <p className="muted">Még nincs rögzített mozgástartomány.</p>}
    </div>
  </div>;
}

function BoardPreview({ board }: { board: CanvasBoardData }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hasContent = board.preset !== 'blank' || Boolean(board.strokes.length || board.stickies.length || board.arrows.length);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    drawBoard(ctx, board, true);
  }, [board]);
  return hasContent ? <canvas ref={ref} className="dossier-board" width={240} height={160} role="img" aria-label="A jegyzethez tartozó tábla előnézete" /> : null;
}
