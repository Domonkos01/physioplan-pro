import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Clock3, FilePlus2, Pencil, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { addDays, eventsOnDay, eventTimeRange, formatTime, hasOverlap, movePeriod, parseLocalStart, searchKey, startOfDay, startOfWeek } from '../lib/calendar';
import type { CalendarView } from '../lib/calendar';
import { localDate } from '../lib/data';
import { downloadEventIcs, downloadEventsIcs } from '../lib/icsExport';
import type { PrivacyMode } from '../lib/icsExport';
import { EVENT_TYPES } from '../types/types';
import type { EventType, Patient, TherapyEvent } from '../types/types';
import { Field, Modal } from './UI';
import { PatientHistoryPreview } from './PatientHistoryPreview';
import { ExcelExportButton } from './ExcelExportButton';

const views = { month: 'Havi nézet', week: 'Heti nézet', day: 'Napi nézet' } satisfies Record<CalendarView, string>;
const tones = { Kezelés: 'teal', Felmérés: 'blue', Kontroll: 'purple', Egyéb: 'amber' } satisfies Record<EventType, string>;
const weekdays = ['Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat', 'Vasárnap'];
const fullDate = new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
const monthFormat = new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat('hu-HU', { month: 'short', day: 'numeric' });
const weekday = new Intl.DateTimeFormat('hu-HU', { weekday: 'short' });
const hours = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`);
const durations = [30, 45, 60, 90];
const tone = (type: EventType) => `cal-tone-${tones[type]}`;

interface CalendarProps {
  initialPatientId?: string;
  onEditPatient: (patient: Patient) => void;
  onStartPlan: (patientId: string) => void;
  onShowPlans: (patientId: string) => void;
}

interface Draft {
  event?: TherapyEvent;
  patientId?: string;
  date: string;
  time: string;
}

export function Calendar({ initialPatientId, onEditPatient, onStartPlan, onShowPlans }: CalendarProps) {
  const { data, notify } = useApp();
  const [selected, setSelected] = useState(() => startOfDay(new Date()));
  const [view, setView] = useState<CalendarView>('month');
  const [type, setType] = useState<EventType | ''>('');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft | null>(() => initialPatientId ? { patientId: initialPatientId, date: localDate(), time: '09:00' } : null);
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('monogram');
  const [exportScope, setExportScope] = useState<'week' | 'upcoming'>('week');
  const [icsError, setIcsError] = useState('');
  const todayKey = localDate();
  const selectedKey = localDate(selected);
  const weekStart = startOfWeek(selected);
  const monthStart = new Date(selected.getFullYear(), selected.getMonth(), 1);
  const monthDays = new Date(selected.getFullYear(), selected.getMonth() + 1, 0).getDate();
  const gridStart = view === 'month' ? startOfWeek(monthStart) : view === 'week' ? weekStart : selected;
  const dayCount = view === 'month' ? Math.ceil(((monthStart.getDay() + 6) % 7 + monthDays) / 7) * 7 : view === 'week' ? 7 : 1;
  const patients = useMemo(() => new Map(data.patients.map(patient => [patient.id, patient])), [data.patients]);
  const filtered = useMemo(() => {
    const term = searchKey(query);
    return data.events.filter(event => (!type || type === event.type) &&
      (!term || searchKey(patients.get(event.patientId)?.name ?? '').includes(term)));
  }, [data.events, patients, query, type]);
  const agenda = eventsOnDay(filtered, selected);
  const days = Array.from({ length: dayCount }, (_, index) => {
    const date = addDays(gridStart, index);
    return { date, key: localDate(date), events: eventsOnDay(filtered, date) };
  });
  const heading = view === 'month' ? monthFormat.format(selected) : view === 'week'
    ? `${shortDate.format(weekStart)} – ${shortDate.format(addDays(weekStart, 6))} (${addDays(weekStart, 6).getFullYear()})`
    : fullDate.format(selected);

  function create(date: Date, time = '09:00') {
    setSelected(date);
    setDraft({ date: localDate(date), time });
  }

  function edit(event: TherapyEvent, date: Date) {
    const start = new Date(event.startsAt);
    setSelected(date);
    setDraft({ event, date: localDate(start), time: formatTime(start) });
  }

  async function exportIcs(event?: TherapyEvent) {
    setIcsError('');
    const now = new Date();
    const weekEnd = addDays(weekStart, 7);
    const events = event ? [event] : filtered.filter(item => {
      const start = Date.parse(item.startsAt);
      return exportScope === 'week' ? start >= +weekStart && start < +weekEnd : start >= +now;
    });
    if (!events.length) { setIcsError('A választott időszakban nincs a szűrőknek megfelelő időpont.'); return; }
    if (privacyMode === 'full' && !window.confirm('A teljes export címe és megjegyzése egészségügyi adatokat tartalmazhat. Importálás után az iCloud vagy más naptárszolgáltató is tárolhatja őket. Folytatod?')) return;
    const options = { privacyMode, patientNames: new Map(data.patients.map(item => [item.id, item.name])), now };
    try {
      if (event) await downloadEventIcs(event, options);
      else await downloadEventsIcs(events, options);
      notify('A naptárfájl letöltése elindult.');
    } catch { setIcsError('Nem sikerült elkészíteni a naptárfájlt. Próbáld újra HTTPS-kapcsolaton.'); }
  }

  return <div className="page-content calendar-page">
    <div className="page-heading">
      <div><div className="eyebrow">IDŐPONTOK ÉS NAPIREND</div><h1>Naptár</h1><p>Kezelések, kontrollok és saját események egy helyen.</p></div>
      <button className="btn btn-primary" onClick={() => create(selected)}><Plus size={18} /> Új esemény</button>
    </div>
    <section className="panel cal-export-panel" aria-label="Naptárexport">
      <div className="cal-export-controls">
        <Field label="Naptárexport adatvédelme"><select value={privacyMode} onChange={event => {
          const value = event.target.value;
          if (value === 'monogram' || value === 'neutral' || value === 'full') setPrivacyMode(value);
        }}>
          <option value="monogram">Monogram (GDPR ajánlott)</option>
          <option value="neutral">Semleges cím</option>
          <option value="full">Teljes adat</option>
        </select></Field>
        <Field label="Export időszaka"><select value={exportScope} onChange={event => setExportScope(event.target.value === 'week' ? 'week' : 'upcoming')}>
          <option value="week">Kiválasztott hét</option><option value="upcoming">Összes közelgő időpont</option>
        </select></Field>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void exportIcs()}>Heti / Közelgő export (.ics)</button>
        <ExcelExportButton month={selectedKey.slice(0, 7)} label="Havi Excel (.xlsx)" />
      </div>
      <p className="small-text muted">A heti és közelgő export követi a naptár szűrőit. Az Excel az adott hónap összes eseményét tartalmazza; a többi munkalap nem szűrt.</p>
      {privacyMode === 'full' ? <p className="alert alert-amber" role="status">GDPR-figyelmeztetés: a cím és megjegyzés az iCloudba vagy más naptárszolgáltatóhoz kerülhet.</p>
        : <p className="small-text muted">A monogram és az időpont nem teszi névtelenné az adatokat. Megosztott naptárhoz válaszd a semleges címet.</p>}
      {icsError && !draft && <p className="alert alert-red" role="alert">{icsError}</p>}
    </section>
    <div className="calendar-layout">
      <section className="panel cal-board" aria-label="Naptárnézet">
        <div className="cal-toolbar">
          <div className="cal-period">
            <div className="cal-nav">
              <button className="icon-btn" aria-label="Előző időszak" onClick={() => setSelected(movePeriod(selected, view, -1))}><ChevronLeft size={18} /></button>
              <button className="icon-btn" aria-label="Következő időszak" onClick={() => setSelected(movePeriod(selected, view, 1))}><ChevronRight size={18} /></button>
              <button className="btn btn-secondary btn-sm" onClick={() => setSelected(startOfDay(new Date()))}>Ma</button>
            </div>
            <h2 aria-live="polite">{heading}</h2>
          </div>
          <div className="cal-switch" role="group" aria-label="Nézetváltás">
            {(Object.keys(views) as CalendarView[]).map(key => <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>{views[key]}</button>)}
          </div>
        </div>
        <div className="cal-filters">
          <select aria-label="Szűrés eseménytípus szerint" value={type} onChange={event => {
            const value = EVENT_TYPES.find(item => item === event.target.value);
            setType(value ?? '');
          }}>
            <option value="">Minden eseménytípus</option>
            {EVENT_TYPES.map(item => <option key={item}>{item}</option>)}
          </select>
          <div className="search-field"><Search size={16} /><input type="search" aria-label="Szűrés páciens szerint" placeholder="Páciens keresése…" value={query} onChange={event => setQuery(event.target.value)} /></div>
        </div>
        {view === 'month' ? <div className="cal-month">
          {weekdays.map((name, index) => <div className="cal-weekday" key={name} title={name}><span className="cal-weekday-full">{name}</span><span className="cal-weekday-short">{weekday.format(addDays(weekStart, index))}</span></div>)}
          {days.map(day => <div key={day.key} className={`cal-cell${day.date.getMonth() === selected.getMonth() ? '' : ' cal-outside'}${day.key === selectedKey ? ' cal-selected' : ''}`}>
            <button type="button" className="cal-cell-create" aria-label={`Új esemény: ${fullDate.format(day.date)}`} onClick={() => create(day.date)}>
              <span className={`cal-date-number${day.key === todayKey ? ' cal-today' : ''}`} aria-current={day.key === todayKey ? 'date' : undefined}>{day.date.getDate()}</span><Plus size={13} aria-hidden="true" />
            </button>
            <div className="cal-cell-events">
              {day.events.slice(0, 2).map(event => <EventChip key={event.id} event={event} onClick={() => edit(event, day.date)} />)}
              {day.events.length > 2 && <button className="cal-more" aria-label={`${fullDate.format(day.date)}: összes esemény a napirendben`} onClick={() => setSelected(day.date)}>+{day.events.length - 2}<span> további</span></button>}
            </div>
          </div>)}
        </div> : <Timeline key={`${view}:${localDate(gridStart)}`} view={view} days={days} selectedKey={selectedKey} todayKey={todayKey} onSelect={setSelected} onCreate={create} onEdit={edit} />}
        <div className="cal-legend">{EVENT_TYPES.map(item => <span className={`cal-tag ${tone(item)}`} key={item}>{item}</span>)}</div>
      </section>
      <aside className="panel cal-agenda" aria-label="Kiválasztott nap eseményei">
        <div className="section-heading">
          <div><div className="eyebrow">NAPIREND</div><h2>{fullDate.format(selected)}</h2><p aria-live="polite">{agenda.length} esemény</p></div>
          <button className="icon-btn teal-icon" aria-label="Új esemény a kiválasztott napra" onClick={() => create(selected)}><Plus size={20} /></button>
        </div>
        {!agenda.length && <div className="cal-agenda-empty"><CalendarDays size={23} /><p>{type || query.trim() ? 'Nincs a szűrésnek megfelelő esemény ezen a napon.' : 'Erre a napra még nincs esemény.'}</p></div>}
        {agenda.map(event => {
          const patient = patients.get(event.patientId);
          const hasPlans = patient && data.plans.some(plan => plan.patientId === patient.id);
          return <article className={`cal-agenda-card ${tone(event.type)}`} key={event.id}>
            <div className="cal-agenda-top"><span className="cal-tag">{event.type}</span><button className="icon-btn" aria-label={`Szerkesztés: ${event.title}`} onClick={() => edit(event, selected)}><Pencil size={15} /></button></div>
            <h3>{event.title}</h3>
            <p className="cal-event-time"><Clock3 size={14} /> {eventTimeRange(event)}</p>
            {patient && <p className="cal-event-patient">{patient.name}</p>}
            {event.notes && <p className="cal-event-notes">{event.notes}</p>}
            <button type="button" className="text-btn" onClick={() => void exportIcs(event)}>iPhone Naptár (.ics)</button>
            {patient && <div className="cal-patient-actions">
              <button className="text-btn" onClick={() => onEditPatient(patient)}><UserRound size={14} /> Páciens adatlapja</button>
              <button className="text-btn" onClick={() => onStartPlan(patient.id)}><FilePlus2 size={14} /> Új tornaterv</button>
              {hasPlans && <button className="text-btn" onClick={() => onShowPlans(patient.id)}><ClipboardList size={14} /> Mentett tervek</button>}
            </div>}
          </article>;
        })}
      </aside>
    </div>
    {draft && <EventEditor draft={draft} privacyMode={privacyMode} exportError={icsError} onExport={event => void exportIcs(event)}
      onClose={() => { setDraft(null); setIcsError(''); }} onSaved={date => { setSelected(date); setDraft(null); }} />}
  </div>;
}

function EventChip({ event, onClick }: { event: TherapyEvent; onClick: () => void }) {
  const time = formatTime(new Date(event.startsAt));
  return <button type="button" className={`cal-chip ${tone(event.type)}`} title={`${eventTimeRange(event)} · ${event.title}`} aria-label={`${event.title}, ${event.type}, ${eventTimeRange(event)}`} onClick={onClick}>
    <time dateTime={event.startsAt}>{time}</time><span>{event.title}</span>
  </button>;
}

function Timeline({ view, days, selectedKey, todayKey, onSelect, onCreate, onEdit }: {
  view: 'week' | 'day';
  days: { date: Date; key: string; events: TherapyEvent[] }[];
  selectedKey: string;
  todayKey: string;
  onSelect: (date: Date) => void;
  onCreate: (date: Date, time: string) => void;
  onEdit: (event: TherapyEvent, date: Date) => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const initialRow = useRef<HTMLDivElement>(null);
  const byDay = days.map(day => ({
    ...day,
    buckets: day.events.reduce<TherapyEvent[][]>((buckets, event) => {
      const start = new Date(event.startsAt);
      buckets[start < startOfDay(day.date) ? 0 : start.getHours()].push(event);
      return buckets;
    }, hours.map(() => [])),
  }));
  const firstHour = Math.min(8, ...byDay.map(day => {
    const first = day.buckets.findIndex(bucket => bucket.length > 0);
    return first < 0 ? 8 : first;
  }));
  useEffect(() => {
    if (scroll.current && initialRow.current) {
      const header = scroll.current.querySelector('.cal-timeline-head');
      scroll.current.scrollTop = initialRow.current.offsetTop - (header?.clientHeight ?? 0);
    }
  }, [firstHour]);

  return <div ref={scroll} className={`cal-timeline cal-timeline-${view}`} tabIndex={0} role="region" aria-label="Óránkénti beosztás">
    <div className="cal-timeline-grid">
      <div className="cal-timeline-row cal-timeline-head"><span className="cal-hour">Idő</span>
        {days.map(day => <button key={day.key} className={`cal-day-heading${day.key === selectedKey ? ' cal-selected' : ''}`} aria-label={`${fullDate.format(day.date)} napirendje`} aria-pressed={day.key === selectedKey} onClick={() => onSelect(day.date)}>
          <span>{weekday.format(day.date)}</span><strong className={day.key === todayKey ? 'cal-today' : ''}>{day.date.getDate()}</strong>
        </button>)}
      </div>
      {hours.map((time, hour) => <div key={time} ref={hour === firstHour ? initialRow : undefined} className="cal-timeline-row">
        <span className="cal-hour">{time}</span>
        {byDay.map(day => <div key={day.key} className={`cal-slot${day.key === selectedKey ? ' cal-selected' : ''}`}>
          <button type="button" className="cal-slot-create" aria-label={`Új esemény: ${fullDate.format(day.date)}, ${time}`} onClick={() => onCreate(day.date, time)}><Plus size={14} aria-hidden="true" /></button>
          {day.buckets[hour].map(event => <EventChip key={event.id} event={event} onClick={() => onEdit(event, day.date)} />)}
        </div>)}
      </div>)}
    </div>
  </div>;
}

function EventEditor({ draft, onClose, onSaved, privacyMode, exportError, onExport }: {
  draft: Draft; onClose: () => void; onSaved: (date: Date) => void;
  privacyMode: PrivacyMode; exportError: string; onExport: (event: TherapyEvent) => void;
}) {
  const { data, update, notify } = useApp();
  const original = draft.event;
  const initialPatient = data.patients.find(patient => patient.id === draft.patientId);
  const [title, setTitle] = useState(original?.title ?? (initialPatient ? `Kezelés – ${initialPatient.name}`.slice(0, 500) : ''));
  const [type, setType] = useState<EventType>(original?.type ?? 'Kezelés');
  const [patientId, setPatientId] = useState(original?.patientId ?? draft.patientId ?? '');
  const [query, setQuery] = useState('');
  const [date, setDate] = useState(draft.date);
  const [time, setTime] = useState(draft.time);
  const [duration, setDuration] = useState(String(original?.durationMinutes ?? 45));
  const [custom, setCustom] = useState(Boolean(original && !durations.includes(original.durationMinutes)));
  const [notes, setNotes] = useState(original?.notes ?? '');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const selectedPatient = data.patients.find(patient => patient.id === patientId);
  const patients = data.patients.filter(patient => patient.id === patientId || searchKey(patient.name).includes(searchKey(query)));
  // Keep the exact instant when editing an unchanged time during the repeated DST hour.
  const start = original && date === draft.date && time === draft.time
    ? new Date(original.startsAt) : parseLocalStart(date, time);
  const minutes = Number(duration);
  const validDuration = Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440;
  const overlap = start && validDuration && hasOverlap(data.events, start, minutes, original?.id);

  function choosePatient(id: string) {
    const next = data.patients.find(patient => patient.id === id);
    if (next && !title.trim()) setTitle(`${type} – ${next.name}`.slice(0, 500));
    setPatientId(id);
  }

  function chooseType(next: EventType) {
    if (selectedPatient && title === `${type} – ${selectedPatient.name}`.slice(0, 500)) {
      setTitle(`${next} – ${selectedPatient.name}`.slice(0, 500));
    }
    setType(next);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return setError('Adj címet az eseménynek.');
    if (!start) return setError('Adj meg érvényes dátumot és helyi kezdési időt.');
    if (!validDuration) return setError('Az időtartam 1 és 1440 perc közötti egész szám legyen.');
    if (patientId && !selectedPatient) return setError('A csatolt páciens már nem található. Válassz másikat vagy szüntesd meg a csatolást.');
    if (original && !data.events.some(item => item.id === original.id)) return setError('Az esemény már nem található. Zárd be a szerkesztőt.');
    const timestamp = new Date().toISOString();
    const saved: TherapyEvent = {
      id: original?.id ?? crypto.randomUUID(), patientId, title: title.trim(), type,
      startsAt: start.toISOString(), durationMinutes: minutes, notes: notes.trim(),
      createdAt: original?.createdAt ?? timestamp, updatedAt: timestamp,
    };
    if (update(current => ({ ...current, events: original ? current.events.map(item => item.id === saved.id ? saved : item) : [...current.events, saved] }))) {
      notify(original ? 'Az időpont módosítva.' : 'Az esemény elmentve.');
      onSaved(startOfDay(start));
    }
  }

  function remove() {
    if (original && update(current => ({ ...current, events: current.events.filter(item => item.id !== original.id) }))) {
      notify('Az esemény törölve.');
      onClose();
    }
  }

  return <Modal title={original ? 'Időpont szerkesztése' : 'Új esemény'} onClose={onClose}>
    {original && !deleting && <div className="form-section cal-modal-export">
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onExport(original)}>iPhone Naptár (.ics)</button>
      <p className="small-text muted">A mentett időpontot exportálja a naptárban beállított adatvédelmi móddal.</p>
      {privacyMode === 'full' && <p className="badge badge-red">GDPR-figyelmeztetés: teljes adat</p>}
      {exportError && <p className="alert alert-red" role="alert">{exportError}</p>}
    </div>}
    {deleting ? <>
      <div className="form-section"><p>Biztosan törlöd ezt az eseményt: <strong>{original?.title}</strong>? A művelet nem vonható vissza.</p></div>
      <div className="modal-footer"><button className="btn btn-secondary" onClick={() => setDeleting(false)}>Mégse</button><button className="btn btn-danger" onClick={remove}>Esemény törlése</button></div>
    </> : <form onSubmit={save} onChange={() => { if (error) setError(''); }}>
      <div className="form-section">
        <Field label="Cím"><input required maxLength={500} value={title} onChange={event => setTitle(event.target.value)} placeholder="Pl. Kontrollvizsgálat" /></Field>
        <fieldset className="cal-type-picker"><legend>Eseménytípus</legend>
          <div>{EVENT_TYPES.map(item => <label key={item} className={`cal-tag ${tone(item)}`}><input type="radio" name="calendar-event-type" value={item} checked={type === item} onChange={() => chooseType(item)} />{item}</label>)}</div>
        </fieldset>
        {selectedPatient && <PatientHistoryPreview patientId={selectedPatient.id} excludeEventId={original?.id} />}
        <div className="form-grid">
          <Field label="Páciens keresése"><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Keresés név szerint…" /></Field>
          <Field label="Páciens csatolása" hint="Opcionális."><select value={patientId} onChange={event => choosePatient(event.target.value)}>
            <option value="">Nincs csatolt páciens</option>
            {patientId && !selectedPatient && <option value={patientId}>A csatolt páciens nem található</option>}
            {patients.map(patient => <option key={patient.id} value={patient.id}>{patient.name}{patient.active ? '' : ' (archivált)'}</option>)}
          </select></Field>
          <Field label="Dátum"><input required type="date" value={date} onChange={event => setDate(event.target.value)} /></Field>
          <Field label="Kezdés"><input required type="time" value={time} onChange={event => setTime(event.target.value)} /></Field>
          <Field label="Időtartam"><select value={custom ? 'custom' : duration} onChange={event => {
            setCustom(event.target.value === 'custom');
            if (event.target.value !== 'custom') setDuration(event.target.value);
          }}>
            {durations.map(value => <option key={value} value={value}>{value} perc</option>)}<option value="custom">Egyéni időtartam</option>
          </select></Field>
          {custom && <Field label="Egyéni időtartam (perc)"><input required type="number" min={1} max={1440} step={1} value={duration} onChange={event => setDuration(event.target.value)} /></Field>}
        </div>
        {overlap && <p className="badge cal-overlap" role="status"><AlertTriangle size={15} /> Átfedés egy meglévő eseménnyel</p>}
        <div className="mt-4"><Field label="Megjegyzés / Kezelő"><textarea rows={3} maxLength={20000} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Pl. 2. kezelőhelyiség" /></Field></div>
        {error && <div className="alert alert-red mt-4" role="alert">{error}</div>}
      </div>
      <div className="modal-footer">
        {original && <button type="button" className="btn btn-secondary danger-icon" onClick={() => setDeleting(true)}><Trash2 size={16} /> Törlés</button>}
        <div className="cal-editor-actions"><button type="button" className="btn btn-secondary" onClick={onClose}>Mégse</button><button className="btn btn-primary" type="submit">Mentés</button></div>
      </div>
    </form>}
  </Modal>;
}
