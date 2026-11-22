import { useState } from 'react';
import { ArrowRight, BookOpen, Check, Pencil, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BODY_AREAS, EQUIPMENT, EXERCISE_TYPES, MOVEMENTS } from '../types/types';
import type { Exercise, Movement } from '../types/types';
import { EmptyState, ExerciseArt, Field, Modal } from './UI';

export function ExerciseLibrary({ onSelect, selectedIds = [], compact = false, initialExerciseId }: { onSelect?: (exercise: Exercise) => void; selectedIds?: string[]; compact?: boolean; initialExerciseId?: string }) {
  const { data } = useApp();
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('');
  const [type, setType] = useState('');
  const [equipment, setEquipment] = useState('');
  const [detail, setDetail] = useState<Exercise | null>(() => data.exercises.find(exercise => exercise.id === initialExerciseId) ?? null);
  const [editing, setEditing] = useState<Exercise | null>(null);
  const exercises = data.exercises.filter(ex => (!area || ex.bodyArea === area) && (!type || ex.type === type) && (!equipment || ex.equipment === equipment) && `${ex.name} ${ex.goal} ${ex.bodyArea}`.toLocaleLowerCase('hu').includes(search.toLocaleLowerCase('hu')));
  const addCustom = () => setEditing({
    id: crypto.randomUUID(), name: '', bodyArea: 'Váll', type: 'Erősítés', equipment: 'Saját testsúly',
    goal: '', instructions: '', suggestedSets: 3, suggestedReps: 10, suggestedHold: 0,
    progression: '', regression: '', contraindications: '', movements: [], custom: true,
  });
  return <div className={compact ? 'compact-library' : 'page-content'}>
    {!compact && <div className="page-heading"><div><div className="eyebrow">MOZGÁS, SZAKMAI ALAPOKON</div><h1>Gyakorlatbank <span className="heading-count">{data.exercises.length}</span></h1><p>Megbízható kiindulópont. A te szakértelmeddel személyre szabva.</p></div><button className="btn btn-primary" onClick={addCustom}><Plus size={18} /> Saját gyakorlat</button></div>}
    <div className="library-controls"><div className="search-field"><Search size={18} /><input aria-label="Gyakorlat keresése" placeholder="Keress gyakorlatot..." value={search} onChange={e => setSearch(e.target.value)} /></div><div className="library-filters"><SlidersHorizontal size={17} /><select aria-label="Testtáj szűrő" value={area} onChange={e => setArea(e.target.value)}><option value="">Minden testtáj</option>{BODY_AREAS.map(value => <option key={value}>{value}</option>)}</select><select aria-label="Típus szűrő" value={type} onChange={e => setType(e.target.value)}><option value="">Minden típus</option>{EXERCISE_TYPES.map(value => <option key={value}>{value}</option>)}</select><select aria-label="Eszköz szűrő" value={equipment} onChange={e => setEquipment(e.target.value)}><option value="">Minden eszköz</option>{EQUIPMENT.map(value => <option key={value}>{value}</option>)}</select></div></div>
    {!compact && <div className="category-tabs"><button className={!area ? 'active' : ''} onClick={() => setArea('')}>Összes gyakorlat</button>{BODY_AREAS.map(value => <button className={area === value ? 'active' : ''} onClick={() => setArea(value)} key={value}>{value}</button>)}</div>}
    <div className="list-caption"><span>{exercises.length} gyakorlat</span>{(area || type || equipment || search) && <button className="text-btn" onClick={() => { setArea(''); setType(''); setEquipment(''); setSearch(''); }}>Szűrők törlése</button>}</div>
    {exercises.length === 0 ? <EmptyState icon={<BookOpen size={28} />} title="Nincs megfelelő gyakorlat" text="Módosítsd a keresést vagy a szűrőket." /> : <div className={compact ? 'compact-exercise-list' : 'exercise-grid'}>{exercises.map(exercise => <article className={compact ? 'compact-exercise' : 'exercise-card'} key={exercise.id}><button className="art-button" aria-label={`${exercise.name} részletei`} onClick={() => setDetail(exercise)}><ExerciseArt area={exercise.bodyArea} small={compact} /></button><div className="exercise-card-content"><div className="flex justify-between items-center gap-2"><span className="eyebrow">{exercise.bodyArea}</span>{exercise.custom && <span className="badge badge-purple">Saját</span>}</div><button className="exercise-name" onClick={() => setDetail(exercise)}>{exercise.name}</button><p>{exercise.goal}</p><div className="exercise-tags"><span>{exercise.type}</span><span>{exercise.equipment}</span></div><div className="exercise-card-footer"><small>{exercise.suggestedSets} × {exercise.suggestedReps}{exercise.suggestedHold > 0 ? ` · ${exercise.suggestedHold} mp` : ''}</small>{onSelect ? <button className={`btn ${selectedIds.includes(exercise.id) ? 'btn-soft' : 'btn-primary'} btn-sm`} aria-label={`Hozzáadás: ${exercise.name}`} onClick={() => onSelect(exercise)}>{selectedIds.includes(exercise.id) ? <Check size={15} /> : <Plus size={15} />} {selectedIds.includes(exercise.id) ? 'Újra' : 'Hozzáadás'}</button> : <button className="text-btn" onClick={() => setDetail(exercise)}>Részletek <ArrowRight size={15} /></button>}</div></div></article>)}</div>}
    {detail && <Modal title={detail.name} onClose={() => setDetail(null)}><ExerciseArt area={detail.bodyArea} /><div className="detail-body"><div className="exercise-tags"><span>{detail.bodyArea}</span><span>{detail.type}</span><span>{detail.equipment}</span></div><h4>Cél</h4><p>{detail.goal}</p><h4>Kivitelezés</h4><p>{detail.instructions}</p><div className="dose-strip">{detail.suggestedSets} sorozat · {detail.suggestedReps} ismétlés{detail.suggestedHold > 0 && ` · ${detail.suggestedHold} mp kitartás`}</div><h4>Progresszió</h4><p>{detail.progression || 'Egyénileg meghatározandó.'}</p><h4>Regresszió</h4><p>{detail.regression || 'Egyénileg meghatározandó.'}</p><div className="alert alert-amber"><div><strong>Ellenjavallatok</strong><p>{detail.contraindications || 'Klinikai állapot szerint, egyénileg ellenőrizendő.'}</p></div></div><p className="muted small-text">A dózisjavaslat nem előírás. A gyakorlat csak felmérés után, egyénileg módosított terheléssel alkalmazható. Az ábra dekoratív, nem kivitelezési útmutató.</p></div><div className="modal-footer"><button className="btn btn-secondary" onClick={() => { setEditing({ ...detail, id: detail.custom ? detail.id : crypto.randomUUID(), custom: true }); setDetail(null); }}><Pencil size={16} /> {detail.custom ? 'Szerkesztés' : 'Saját változat készítése'}</button>{onSelect && <button className="btn btn-primary" onClick={() => { onSelect(detail); setDetail(null); }}><Plus size={16} /> Tervhez adás</button>}</div></Modal>}
    {editing && <ExerciseEditor exercise={editing} onClose={() => setEditing(null)} />}
  </div>;
}

function ExerciseEditor({ exercise, onClose }: { exercise: Exercise; onClose: () => void }) {
  const { data, update, notify } = useApp();
  const [draft, setDraft] = useState(exercise);
  const set = <K extends keyof Exercise>(key: K, value: Exercise[K]) => setDraft(current => ({ ...current, [key]: value }));
  function save(event: React.FormEvent) {
    event.preventDefault();
    const existing = data.exercises.some(item => item.id === draft.id);
    if (update(current => ({ ...current, exercises: existing ? current.exercises.map(item => item.id === draft.id ? draft : item) : [...current.exercises, draft] }))) { notify('A saját gyakorlat elmentve.'); onClose(); }
  }
  return <Modal title="Saját gyakorlat" onClose={onClose} wide><form onSubmit={save}><div className="form-section"><div className="form-grid"><div className="full-width"><Field label="Gyakorlat neve *"><input required maxLength={500} value={draft.name} onChange={e => set('name', e.target.value)} /></Field></div>
    <Field label="Testtáj"><select value={draft.bodyArea} onChange={e => set('bodyArea', e.target.value as Exercise['bodyArea'])}>{BODY_AREAS.map(value => <option key={value}>{value}</option>)}</select></Field>
    <Field label="Típus"><select value={draft.type} onChange={e => set('type', e.target.value as Exercise['type'])}>{EXERCISE_TYPES.map(value => <option key={value}>{value}</option>)}</select></Field>
    <Field label="Eszköz"><select value={draft.equipment} onChange={e => set('equipment', e.target.value as Exercise['equipment'])}>{EQUIPMENT.map(value => <option key={value}>{value}</option>)}</select></Field>
    <div className="full-width"><Field label="Cél *"><textarea required value={draft.goal} onChange={e => set('goal', e.target.value)} /></Field></div>
    <div className="full-width"><Field label="Kivitelezés, instrukciók *"><textarea required rows={4} value={draft.instructions} onChange={e => set('instructions', e.target.value)} /></Field></div>
    <Field label="Javasolt sorozat"><input required type="number" min={1} max={20} value={draft.suggestedSets} onChange={e => set('suggestedSets', Number(e.target.value))} /></Field>
    <Field label="Javasolt ismétlés"><input required type="number" min={1} max={100} value={draft.suggestedReps} onChange={e => set('suggestedReps', Number(e.target.value))} /></Field>
    <Field label="Kitartás (mp)"><input required type="number" min={0} max={600} value={draft.suggestedHold} onChange={e => set('suggestedHold', Number(e.target.value))} /></Field>
    <Field label="Progresszió"><textarea value={draft.progression} onChange={e => set('progression', e.target.value)} /></Field>
    <Field label="Regresszió"><textarea value={draft.regression} onChange={e => set('regression', e.target.value)} /></Field>
    <Field label="Kontraindikációk"><textarea value={draft.contraindications} onChange={e => set('contraindications', e.target.value)} /></Field>
    </div><h4 className="mt-5">Mozgásformák az automatikus ellenőrzéshez</h4><div className="check-list movement-list">{Object.entries(MOVEMENTS).map(([key, label]) => <label key={key}><input type="checkbox" checked={draft.movements.includes(key as Movement)} onChange={e => set('movements', e.target.checked ? [...draft.movements, key as Movement] : draft.movements.filter(item => item !== key))} /><span>{label}</span></label>)}</div></div>
    <div className="modal-footer"><button type="button" className="btn btn-secondary" onClick={onClose}>Mégse</button><button className="btn btn-primary" type="submit">Gyakorlat mentése</button></div></form></Modal>;
}
