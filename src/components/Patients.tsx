import { useState } from 'react';
import { Archive, ArrowRight, FilePlus2, NotebookPen, Plus, Search, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BODY_AREAS, MOVEMENTS, RED_FLAG_LABELS } from '../types/types';
import type { Movement, Patient, RedFlags } from '../types/types';
import { formatDate, hasRedFlags, localDate } from '../lib/data';
import { EmptyState, Field, Modal, RedFlagAlert } from './UI';

function PatientNotesButton({ count, onClick }: { count: number; onClick: () => void }) {
  return <button type="button" className="btn btn-soft btn-sm patient-notes-btn" onClick={onClick}><NotebookPen size={15} /> Jegyzet / Testtérkép <span className="badge" aria-label={`${count} jegyzet`}>{count}</span></button>;
}

export function Patients({ onAdd, onEdit, onPlan, onNotes, onDossier }: { onAdd: () => void; onEdit: (patient: Patient) => void; onPlan: (patientId: string) => void; onNotes: (patientId: string) => void; onDossier: (patientId: string) => void }) {
  const { data } = useApp();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('active');
  const patients = data.patients.filter(patient => (status === 'all' || (status === 'active' ? patient.active : !patient.active)) && `${patient.name} ${patient.diagnosis} ${patient.bodyArea}`.toLocaleLowerCase('hu').includes(query.toLocaleLowerCase('hu')));
  return <div className="page-content"><div className="page-heading"><div><div className="eyebrow">PÁCIENSNYILVÁNTARTÁS</div><h1>Páciensek</h1><p>Ismerd meg a kiindulópontot. Kövesd a változást.</p></div><button className="btn btn-primary" onClick={onAdd}><Plus size={18} /> Új páciens</button></div>
    <div className="filter-bar"><div className="search-field"><Search size={18} /><input aria-label="Páciens keresése" placeholder="Név, diagnózis vagy testtáj..." value={query} onChange={e => setQuery(e.target.value)} /></div><select aria-label="Páciens státusza" value={status} onChange={e => setStatus(e.target.value)}><option value="active">Aktív páciensek</option><option value="archived">Archivált páciensek</option><option value="all">Minden páciens</option></select><span className="result-count">{patients.length} páciens</span></div>
    {patients.length === 0 ? <section className="panel"><EmptyState icon={<Users size={30} />} title={query ? 'Nincs találat' : 'Még nincs páciens ebben a listában'} text={query ? 'Próbálj másik nevet vagy módosítsd a szűrőt.' : 'Hozz létre egy státuszlapot az anamnézis és a felmérés rögzítéséhez.'} action={!query && <button className="btn btn-primary" onClick={onAdd}><Plus size={17} /> Páciens felvétele</button>} /></section> :
    <div className="patient-grid">{patients.map(patient => <article className="panel patient-card" key={patient.id}><div className="flex items-center justify-between"><span className="avatar large-avatar">{patient.name.split(' ').map(word => word[0]).slice(0, 2).join('')}</span><span className={`badge ${hasRedFlags(patient.redFlags) ? 'badge-red' : patient.active ? 'badge-teal' : ''}`}>{hasRedFlags(patient.redFlags) ? 'Vörös zászló' : patient.active ? 'Aktív' : 'Archivált'}</span></div>
      <h2><button type="button" className="patient-name-link" onClick={() => onDossier(patient.id)}>{patient.name}</button></h2>
      <p>{patient.diagnosis || 'Diagnózis még nincs megadva'}</p><div className="patient-meta"><span>{patient.bodyArea}</span><span>VAS <strong>{patient.pain}/10</strong></span></div><small className="muted">Frissítve: {formatDate(patient.updatedAt)}</small>
      <div className="card-actions dossier-actions"><button type="button" className="btn btn-primary" onClick={() => onDossier(patient.id)}>Dosszié megnyitása</button><button className="btn btn-secondary" onClick={() => onEdit(patient)}>Státuszlap <ArrowRight size={15} /></button><button className="icon-btn teal-icon" aria-label={`Új terv: ${patient.name}`} onClick={() => onPlan(patient.id)}><FilePlus2 size={20} /></button></div>
      <PatientNotesButton count={data.notes.filter(note => note.patientId === patient.id).length} onClick={() => onNotes(patient.id)} /></article>)}</div>}
  </div>;
}

export function PatientEditor({ patient, onClose, onNotes }: { patient: Patient; onClose: () => void; onNotes: (patientId: string) => void }) {
  const { data, update, notify } = useApp();
  const [draft, setDraft] = useState<Patient>(structuredClone(patient));
  const existing = data.patients.some(item => item.id === patient.id);
  const set = <K extends keyof Patient>(key: K, value: Patient[K]) => setDraft(current => ({ ...current, [key]: value }));
  const assessment = <K extends keyof Patient['assessment']>(key: K, value: Patient['assessment'][K]) => setDraft(current => ({ ...current, assessment: { ...current.assessment, [key]: value } }));
  function save(event: React.FormEvent) {
    event.preventDefault();
    const saved = { ...draft, name: draft.name.trim(), updatedAt: new Date().toISOString() };
    if (update(current => ({ ...current, patients: existing ? current.patients.map(item => item.id === saved.id ? saved : item) : [...current.patients, saved] }))) {
      notify('A páciens státuszlapja elmentve.'); onClose();
    }
  }
  return <Modal title={existing ? `${patient.name} – státuszlap` : 'Új páciens felvétele'} onClose={onClose} wide><form onSubmit={save}>
    {existing && <div className="patient-notes-shortcut"><PatientNotesButton count={data.notes.filter(note => note.patientId === patient.id).length} onClick={() => {
      if (JSON.stringify(draft) === JSON.stringify(patient) || window.confirm('A státuszlap nem mentett módosításai elvesznek. Megnyitod a jegyzeteket?')) onNotes(patient.id);
    }} /></div>}
    <div className="form-section"><h3><span>01</span> Alapadatok és anamnézis</h3><div className="form-grid">
      <Field label="Páciens neve *"><input required maxLength={500} value={draft.name} onChange={e => set('name', e.target.value)} placeholder="Teljes név" /></Field>
      <Field label="Születési dátum"><input type="date" max={localDate()} value={draft.birthDate} onChange={e => set('birthDate', e.target.value)} /></Field>
      <Field label="Foglalkozás"><input value={draft.occupation} onChange={e => set('occupation', e.target.value)} placeholder="Pl. irodai munkavégzés" /></Field>
      <Field label="Érintett testtáj"><select value={draft.bodyArea} onChange={e => set('bodyArea', e.target.value as Patient['bodyArea'])}>{BODY_AREAS.map(area => <option key={area}>{area}</option>)}</select></Field>
      <Field label="E-mail"><input type="email" value={draft.email} onChange={e => set('email', e.target.value)} /></Field><Field label="Telefonszám"><input type="tel" value={draft.phone} onChange={e => set('phone', e.target.value)} /></Field>
      <div className="full-width"><Field label="Diagnózis / vezető panasz"><input value={draft.diagnosis} onChange={e => set('diagnosis', e.target.value)} placeholder="Pl. nem specifikus derékfájdalom" /></Field></div>
      <div className="full-width"><Field label="Anamnézis"><textarea rows={3} value={draft.history} onChange={e => set('history', e.target.value)} placeholder="Panasz kezdete, előzmények, gyógyszerek, műtétek, célok..." /></Field></div>
      <div className="full-width pain-field"><div className="flex justify-between"><label htmlFor="pain">Fájdalom intenzitása (VAS)</label><strong className={draft.pain >= 7 ? 'pain-high' : ''}>{draft.pain} / 10</strong></div><input id="pain" type="range" min={1} max={10} value={draft.pain} onChange={e => set('pain', Number(e.target.value))} /><div className="flex justify-between"><small>1 – minimális</small><small>10 – elviselhetetlen</small></div></div>
    </div></div>
    <div className="form-section"><h3><span>02</span> Biztonsági ellenőrzés · Red Flags</h3><p className="muted small-text">A lista nem teljes körű; a klinikai döntést és az orvosi vizsgálatot nem helyettesíti.</p><div className="check-list">{Object.entries(RED_FLAG_LABELS).map(([key, label]) => <label key={key}><input type="checkbox" checked={draft.redFlags[key as keyof RedFlags]} onChange={e => set('redFlags', { ...draft.redFlags, [key]: e.target.checked })} /><span>{label}</span></label>)}</div><RedFlagAlert flags={draft.redFlags} /></div>
    <div className="form-section"><h3><span>03</span> Státuszfelmérés</h3><div className="form-grid">
      <Field label="Aktív ROM (°)" hint="Mozgásirány + szög + oldal"><input value={draft.assessment.activeROM} onChange={e => assessment('activeROM', e.target.value)} placeholder="Pl. váll flexió: jobb 120°" /></Field>
      <Field label="Passzív ROM (°)"><input value={draft.assessment.passiveROM} onChange={e => assessment('passiveROM', e.target.value)} placeholder="Pl. váll flexió: jobb 150°" /></Field>
      <Field label="Izomerő (MRC 0–5)"><select value={draft.assessment.muscleStrength} onChange={e => assessment('muscleStrength', Number(e.target.value))}>{['0 – nincs kontrakció', '1 – nyomokban kontrakció', '2 – gravitáció nélkül mozog', '3 – gravitáció ellen mozog', '4 – ellenállással szemben mozog', '5 – normál izomerő'].map((label, index) => <option key={label} value={index}>{label}</option>)}</select></Field>
      <Field label="Speciális klinikai tesztek"><textarea rows={2} value={draft.assessment.clinicalTests} onChange={e => assessment('clinicalTests', e.target.value)} placeholder="Teszt neve, oldal, eredmény..." /></Field>
    </div><h4 className="mt-5 mb-2">Ellenjavallt / korlátozott mozgásformák</h4><p className="muted small-text">Ezek alapján a tervösszeállító automatikusan figyelmeztet. Az egyéb ellenjavallatokat külön is ellenőrizd.</p><div className="check-list movement-list">{Object.entries(MOVEMENTS).map(([key, label]) => <label key={key}><input type="checkbox" checked={draft.assessment.contraindicatedMovements.includes(key as Movement)} onChange={e => assessment('contraindicatedMovements', e.target.checked ? [...draft.assessment.contraindicatedMovements, key as Movement] : draft.assessment.contraindicatedMovements.filter(item => item !== key))} /><span>{label}</span></label>)}</div></div>
    <div className="modal-footer"><label className="inline-check"><input type="checkbox" checked={!draft.active} onChange={e => set('active', !e.target.checked)} /><Archive size={15} /> Archivált páciens</label><div className="flex gap-2"><button type="button" className="btn btn-secondary" onClick={onClose}>Mégse</button><button className="btn btn-primary" type="submit">Státuszlap mentése</button></div></div>
  </form></Modal>;
}
