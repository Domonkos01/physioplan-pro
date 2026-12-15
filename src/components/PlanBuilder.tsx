import { useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, ClipboardList, Plus, Save, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Plan, PlanExercise } from '../types/types';
import { conflicts, localDate, planItem } from '../lib/data';
import { ExerciseLibrary } from './Exercises';
import { PatientHistoryPreview } from './PatientHistoryPreview';
import { EmptyState, Field, RedFlagAlert } from './UI';

export function PlanBuilder({ patientId, existingPlan, onSaved, onAddPatient }: { patientId?: string; existingPlan?: Plan; onSaved: (plan: Plan) => void; onAddPatient: () => void }) {
  const { data, update, notify } = useApp();
  const [draft, setDraft] = useState<Plan>(() => existingPlan ? structuredClone(existingPlan) : ({
    id: crypto.randomUUID(), patientId: patientId ?? '', title: 'Személyre szabott gyógytornaterv',
    date: localDate(), therapist: { ...data.therapist }, exercises: [], advice: '', createdAt: new Date().toISOString(),
  }));
  const [error, setError] = useState('');
  const patient = data.patients.find(item => item.id === draft.patientId);
  const set = <K extends keyof Plan>(key: K, value: Plan[K]) => setDraft(current => ({ ...current, [key]: value }));
  function changeItem<K extends keyof PlanExercise>(itemId: string, key: K, value: PlanExercise[K]) {
    setDraft(current => ({ ...current, exercises: current.exercises.map(item => item.id === itemId ? { ...item, [key]: value } : item) }));
  }
  function move(index: number, direction: number) {
    const items = [...draft.exercises];
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    set('exercises', items);
  }
  function save(event: React.FormEvent) {
    event.preventDefault();
    if (!patient) { setError('A mentéshez válassz egy pácienst.'); return; }
    if (!draft.exercises.length) { setError('Adj legalább egy gyakorlatot a tervhez.'); return; }
    const saved = { ...draft, title: draft.title.trim() };
    if (update(current => ({ ...current, plans: current.plans.some(plan => plan.id === saved.id) ? current.plans.map(plan => plan.id === saved.id ? saved : plan) : [...current.plans, saved] }))) {
      notify('A gyógytornaterv elmentve.'); onSaved(saved);
    }
  }
  return <div className="page-content"><div className="page-heading"><div><div className="eyebrow">SZEMÉLYRE SZABOTT REHABILITÁCIÓ</div><h1>{existingPlan ? 'Terv szerkesztése' : 'Tervösszeállító'}</h1><p>A megfelelő mozgás, a megfelelő dózisban.</p></div><span className="badge badge-teal"><ClipboardList size={14} /> {draft.exercises.length} gyakorlat</span></div>
    <div className="builder-layout"><form id="plan-form" onSubmit={save} className="builder-main"><div className="panel"><div className="section-heading"><h2>01 <span className="muted">/</span> A terv alapjai</h2></div><div className="form-grid">
      <Field label="Páciens *"><select required value={draft.patientId} onChange={e => set('patientId', e.target.value)}><option value="">Válassz pácienst...</option>{data.patients.filter(item => item.active || item.id === draft.patientId).map(item => <option value={item.id} key={item.id}>{item.name}{!item.active ? ' (archivált)' : ''}</option>)}</select></Field>
      <Field label="Terv dátuma *"><input required type="date" value={draft.date} onChange={e => set('date', e.target.value)} /></Field>
      {data.patients.length === 0 && <div className="full-width"><button type="button" className="text-btn" onClick={onAddPatient}><Plus size={15} /> Előbb vedd fel az első pácienst</button></div>}
      <div className="full-width"><Field label="Terv megnevezése *"><input required maxLength={500} value={draft.title} onChange={e => set('title', e.target.value)} /></Field></div>
      <Field label="Gyógytornász neve *"><input required value={draft.therapist.name} onChange={e => set('therapist', { ...draft.therapist, name: e.target.value })} placeholder="Teljes név" /></Field>
      <Field label="Elérhetőség *"><input required value={draft.therapist.contact} onChange={e => set('therapist', { ...draft.therapist, contact: e.target.value })} placeholder="Telefon vagy e-mail" /></Field>
    </div>{patient && <><div className="patient-summary"><strong>{patient.name}</strong><span>{patient.diagnosis || patient.bodyArea}</span><span>VAS {patient.pain}/10</span></div><RedFlagAlert flags={patient.redFlags} /></>}</div>
      <div className="section-heading builder-heading"><h2>02 <span className="muted">/</span> Gyakorlatok és adagolás</h2><span className="muted small-text">Sorrend: fel / le</span></div>
      {!draft.exercises.length && <section className="panel"><EmptyState icon={<ClipboardList size={28} />} title="Állítsd össze a mozgássort" text="Válassz a gyakorlatbankból, majd állítsd be az egyéni adagolást." /></section>}
      {draft.exercises.map((item, index) => {
        const warnings = conflicts(patient, item.exercise);
        return <article className={`panel builder-exercise ${warnings.length ? 'has-conflict' : ''}`} key={item.id}><div className="builder-exercise-heading"><span className="exercise-number">{String(index + 1).padStart(2, '0')}</span><div className="flex-1 min-w-0"><h3>{item.exercise.name}</h3><small>{item.exercise.bodyArea} · {item.exercise.equipment}</small></div><div className="flex"><button type="button" className="icon-btn" disabled={index === 0} aria-label={`${item.exercise.name} fel`} onClick={() => move(index, -1)}><ArrowUp size={17} /></button><button type="button" className="icon-btn" disabled={index === draft.exercises.length - 1} aria-label={`${item.exercise.name} le`} onClick={() => move(index, 1)}><ArrowDown size={17} /></button><button type="button" className="icon-btn danger-icon" aria-label={`${item.exercise.name} eltávolítása`} onClick={() => set('exercises', draft.exercises.filter(ex => ex.id !== item.id))}><Trash2 size={17} /></button></div></div>
          {warnings.length > 0 && <div className="alert alert-amber" role="alert"><AlertTriangle size={19} /><div><strong>Ellenjavallt mozgás a páciens státuszában</strong><p>{warnings.join(', ')}. Módosítsd vagy távolítsd el a gyakorlatot; szükség esetén egyeztess orvossal.</p></div></div>}
          <details className="exercise-instructions"><summary>Kivitelezés és ellenjavallatok</summary><p>{item.exercise.instructions}</p><p><strong>Ellenjavallatok:</strong> {item.exercise.contraindications}</p></details>
          <div className="dosage-grid">{([
            ['sets', 'Sorozat', 1, 20], ['reps', 'Ismétlés', 1, 100], ['holdSeconds', 'Kitartás (mp)', 0, 600],
            ['restSeconds', 'Pihenő (mp)', 0, 600], ['weeklyFrequency', 'Heti alkalom', 1, 7],
          ] as const).map(([key, label, min, max]) => <Field label={label} key={key}><input required aria-label={`${item.exercise.name} ${label}`} type="number" min={min} max={max} step={1} value={item[key]} onChange={e => changeItem(item.id, key, Number(e.target.value))} /></Field>)}</div>
          <Field label="Egyéni terapeuta megjegyzés"><textarea rows={2} value={item.note} onChange={e => changeItem(item.id, 'note', e.target.value)} placeholder="Pl. Ne emeld a vállad a füledhez mozgás közben!" /></Field>
        </article>;
      })}
      <section className="panel"><Field label="Általános tanács a páciensnek"><textarea rows={3} value={draft.advice} onChange={e => set('advice', e.target.value)} placeholder="Pl. Lassú, kontrollált mozgásokat végezz, közben lélegezz nyugodtan." /></Field></section>
      {error && <div className="alert alert-red" role="alert">{error}</div>}
      <div className="builder-save"><span>A terv mentés után nyomtatható vagy PDF-ként menthető.</span><button type="submit" className="btn btn-primary"><Save size={17} /> Mentés és átadási lap</button></div>
    </form>
    <aside className="builder-library">{patient && <PatientHistoryPreview patientId={patient.id} />}<div className="section-heading"><div><h2>Gyakorlat hozzáadása</h2><p>Válogass a szakmai gyakorlatbankból</p></div><Plus size={20} className="muted" /></div><ExerciseLibrary compact selectedIds={draft.exercises.map(item => item.exercise.id)} onSelect={exercise => {
      if (draft.exercises.length >= 100) { setError('Egy tervben legfeljebb 100 gyakorlat szerepelhet.'); return; }
      setDraft(current => ({ ...current, exercises: [...current.exercises, planItem(exercise)] })); setError('');
    }} /></aside>
  </div></div>;
}
