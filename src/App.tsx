import { useEffect, useState } from 'react';
import { Activity, ArrowRight, BookOpen, CalendarDays, CheckCircle2, ChevronRight, ClipboardList, HeartPulse, LayoutDashboard, Menu, NotebookPen, Plus, Search, Settings2, ShieldCheck, Users, X } from 'lucide-react';
import { useApp } from './context/AppContext';
import type { Page, Patient, Plan } from './types/types';
import { localDate, newNote, newPatient } from './lib/data';
import { Dashboard } from './components/Dashboard';
import { PatientEditor, Patients } from './components/Patients';
import { Calendar } from './components/Calendar';
import { PatientDossier } from './components/PatientDossier';
import { NotesCanvas } from './components/NotesCanvas';
import { ExerciseLibrary } from './components/Exercises';
import { PlanBuilder } from './components/PlanBuilder';
import { Handout, PlanList } from './components/Handout';
import { Settings } from './components/Settings';
import { Modal, SyncBadge } from './components/UI';

const navigation = [
  { page: 'dashboard', label: 'Áttekintés', icon: LayoutDashboard },
  { page: 'patients', label: 'Páciensek', icon: Users },
  { page: 'calendar', label: 'Naptár', icon: CalendarDays },
  { page: 'notes', label: 'Jegyzetek és Tábla', icon: NotebookPen },
  { page: 'exercises', label: 'Gyakorlatbank', icon: BookOpen },
  { page: 'builder', label: 'Tervösszeállító', icon: Activity },
  { page: 'plans', label: 'Mentett tervek', icon: ClipboardList },
] as const;

export default function App() {
  const { data, notice, storageError, sync, update } = useApp();
  const [page, setPage] = useState<Page>('dashboard');
  const [notesPatientId, setNotesPatientId] = useState<string>();
  const [noteId, setNoteId] = useState<string>();
  const [calendarPatientId, setCalendarPatientId] = useState<string>();
  const [dossierId, setDossierId] = useState<string>();
  const dossierPatient = data.patients.find(item => item.id === dossierId);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [plansPatientId, setPlansPatientId] = useState<string>();
  const [builder, setBuilder] = useState<{ key: string; patientId?: string; existingPlan?: Plan }>({ key: 'initial' });
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [exerciseId, setExerciseId] = useState<string>();
  const [confirmLeave, setConfirmLeave] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (page !== 'builder') return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [page]);
  const currentLabel = page === 'settings' ? 'Adatkezelés' : navigation.find(item => item.page === page)?.label;
  function performNavigate(next: Page) {
    setNotesPatientId(undefined);
    setNoteId(undefined); setCalendarPatientId(undefined); setDossierId(undefined);
    setPage(next); setPlan(null); setPlansPatientId(undefined); setExerciseId(undefined); setMenuOpen(false); window.scrollTo({ top: 0 });
  }
  function guarded(action: () => void) {
    if (page === 'builder') setConfirmLeave(() => action);
    else action();
  }
  function navigate(next: Page) {
    if (next === page && !plan && !plansPatientId && !notesPatientId) { setMenuOpen(false); return; }
    guarded(() => performNavigate(next));
  }
  function openNotes(patientId: string, selectedNoteId?: string) {
    setPatient(null);
    guarded(() => { performNavigate('notes'); setNotesPatientId(patientId); setNoteId(selectedNoteId); });
  }
  function startPlan(patientId?: string, existingPlan?: Plan) {
    guarded(() => {
      setBuilder({ key: crypto.randomUUID(), patientId, existingPlan });
      performNavigate('builder');
    });
  }
  function openPlan(selected: Plan) { guarded(() => { setPlan(selected); setPage('plans'); window.scrollTo({ top: 0 }); }); }
  const searchTerm = search.trim().toLocaleLowerCase('hu');
  const foundPatients = searchTerm ? data.patients.filter(item => `${item.name} ${item.diagnosis}`.toLocaleLowerCase('hu').includes(searchTerm)).slice(0, 5) : [];
  const foundExercises = searchTerm ? data.exercises.filter(item => `${item.name} ${item.bodyArea}`.toLocaleLowerCase('hu').includes(searchTerm)).slice(0, 5) : [];
  return <div className="app-shell">
    {menuOpen && <button className="sidebar-overlay no-print" aria-label="Menü bezárása" onClick={() => setMenuOpen(false)} />}
    <aside className={`sidebar no-print ${menuOpen ? 'sidebar-open' : ''}`}><button className="brand" onClick={() => navigate('dashboard')} aria-label="PhysioPlan Pro áttekintés"><span className="brand-icon"><HeartPulse size={26} /></span><span>PhysioPlan <strong>Pro</strong><small>A MOZGÁS MÖGÖTTI GONDOSKODÁS</small></span></button><div className="nav-label">MUNKATERÜLET</div><nav aria-label="Fő navigáció">{navigation.map(item => <button key={item.page} className={`nav-item ${page === item.page ? 'nav-active' : ''}`} onClick={() => item.page === 'builder' && page !== 'builder' ? startPlan() : navigate(item.page)}><item.icon size={20} /><span>{item.label}</span>{item.page === 'patients' && data.patients.length > 0 && <small>{data.patients.filter(p => p.active).length}</small>}{page === item.page && <span className="nav-active-dot" />}</button>)}</nav>
      <div className="sidebar-bottom"><div className="sidebar-tip"><span className="tip-icon"><ShieldCheck size={23} /></span><h3>Adataid nálad maradnak</h3><p>{sync.configured ? <>Helyi mentés, opcionális<br />felhőszinkron (Supabase).</> : <>Biztonságos, helyi tárolás.<br />Szerver és felhő nélkül.</>}</p><button onClick={() => navigate('settings')}>Adatkezelés <ArrowRight size={14} /></button></div><button className={`nav-item ${page === 'settings' ? 'nav-active' : ''}`} onClick={() => navigate('settings')}><Settings2 size={20} /><span>Beállítások</span></button><div className="sidebar-profile"><span className="profile-avatar">{data.therapist.name ? data.therapist.name[0] : 'GY'}</span><div><strong>{data.therapist.name || 'Saját praxis'}</strong><small>Gyógytornász munkaterület</small></div><span className="online-dot" /></div></div>
    </aside>
    <div className="main-shell"><header className="topbar no-print"><div className="flex items-center gap-3"><button className="icon-btn mobile-menu" aria-label="Menü megnyitása" onClick={() => setMenuOpen(true)}><Menu size={22} /></button><span className="breadcrumb"><span>Munkaterület</span><ChevronRight size={14} /><strong>{plan ? 'Átadási lap' : currentLabel}</strong></span></div><div className="topbar-right"><button className="global-search" aria-label="Gyorskeresés" onClick={() => setSearchOpen(true)}><Search size={17} /><span>Gyorskeresés...</span><kbd>Keresés</kbd></button><span className="topbar-divider" /><SyncBadge onClick={() => navigate('settings')} /><button className="top-avatar" aria-label="Profil és beállítások" onClick={() => navigate('settings')}>{data.therapist.name ? data.therapist.name[0] : 'GY'}</button></div></header>
      <main>{storageError && <div className="storage-error no-print" role="alert"><strong>Adattárolási hiba</strong><p>{storageError}</p><button className="text-btn" onClick={() => navigate('settings')}>Adatkezelés megnyitása <ArrowRight size={14} /></button></div>}
        {page === 'dashboard' && <Dashboard navigate={navigate} addPatient={() => setPatient(newPatient())} editPatient={setPatient} startPlan={startPlan} openPlan={openPlan} />}
        {page === 'patients' && <Patients onAdd={() => setPatient(newPatient())} onEdit={setPatient} onPlan={startPlan} onNotes={openNotes} onDossier={setDossierId} />}
        {page === 'calendar' && <Calendar initialPatientId={calendarPatientId} onEditPatient={setPatient} onStartPlan={startPlan} onShowPlans={id => { performNavigate('plans'); setPlansPatientId(id); }} />}
        {page === 'notes' && <NotesCanvas key={JSON.stringify([notesPatientId, noteId])} initialPatientId={notesPatientId} initialNoteId={noteId} />}
        {page === 'exercises' && <ExerciseLibrary key={exerciseId ?? 'library'} initialExerciseId={exerciseId} />}
        {page === 'builder' && <PlanBuilder key={builder.key} patientId={builder.patientId} existingPlan={builder.existingPlan} onAddPatient={() => setPatient(newPatient())} onSaved={saved => { setPage('plans'); setPlan(saved); window.scrollTo({ top: 0 }); }} />}
        {page === 'plans' && (plan ? <Handout plan={plan} onBack={() => setPlan(null)} onEdit={() => startPlan(plan.patientId, plan)} /> : <PlanList key={plansPatientId ?? 'all'} patientId={plansPatientId} onClearPatient={() => setPlansPatientId(undefined)} onOpen={openPlan} onCreate={() => startPlan(plansPatientId)} />)}
        {page === 'settings' && <Settings />}
      </main><footer className="app-footer no-print"><span>© {new Date().getFullYear()} PhysioPlan Pro</span><span><ShieldCheck size={13} /> {sync.configured ? 'Helyi + felhő (Supabase)' : 'Kliensoldali tárolás'} <span>·</span> Szakmai gondoskodás</span><span>{new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(`${localDate()}T12:00:00`))}</span></footer>
    </div>
    {dossierPatient && <PatientDossier key={dossierPatient.id} patient={dossierPatient}
      onClose={() => setDossierId(undefined)}
      onAppointment={() => { performNavigate('calendar'); setCalendarPatientId(dossierPatient.id); }}
      onNote={note => {
        if (note) { openNotes(dossierPatient.id, note.id); return; }
        const created = newNote(dossierPatient.id);
        if (update(current => ({ ...current, notes: [created, ...current.notes] }))) openNotes(dossierPatient.id, created.id);
      }}
      onPlan={() => startPlan(dossierPatient.id)}
      onOpenPlan={selected => { performNavigate('plans'); setPlansPatientId(dossierPatient.id); setPlan(selected); }}
      onEdit={() => { setDossierId(undefined); setPatient(dossierPatient); }} />}
    {patient && <PatientEditor patient={patient} onClose={() => setPatient(null)} onNotes={openNotes} />}
    {notice && <div className="toast no-print" role="status"><CheckCircle2 size={20} />{notice}</div>}
    {confirmLeave && <Modal title="Elhagyod a tervösszeállítót?" onClose={() => setConfirmLeave(null)}><div className="form-section"><p>A még nem mentett változtatások elvesznek. Maradj itt és mentsd a tervet, vagy folytasd mentés nélkül.</p></div><div className="modal-footer"><button className="btn btn-secondary" onClick={() => setConfirmLeave(null)}>Maradok</button><button className="btn btn-danger" onClick={() => { const action = confirmLeave; setConfirmLeave(null); action(); }}>Elhagyás mentés nélkül</button></div></Modal>}
    {searchOpen && <Modal title="Gyorskeresés" onClose={() => setSearchOpen(false)}><div className="form-section"><div className="search-field"><Search size={19} /><input autoFocus placeholder="Páciens, diagnózis vagy gyakorlat..." aria-label="Globális keresés" value={search} onChange={e => setSearch(e.target.value)} /><button className="icon-btn" aria-label="Keresés törlése" onClick={() => setSearch('')}><X size={16} /></button></div><div className="search-results"><h4>Páciensek</h4>{foundPatients.map(item => <button key={item.id} onClick={() => { setSearchOpen(false); setPatient(item); }}><Users size={17} /><span><strong>{item.name}</strong><small>{item.diagnosis || item.bodyArea}</small></span><ArrowRight size={15} /></button>)}{!foundPatients.length && <p className="muted small-text">{searchTerm ? 'Nincs találat.' : 'Kezdj el gépelni a kereséshez.'}</p>}<h4>Gyakorlatok</h4>{foundExercises.map(item => <button key={item.id} onClick={() => { setSearchOpen(false); guarded(() => { performNavigate('exercises'); setExerciseId(item.id); }); }}><BookOpen size={17} /><span><strong>{item.name}</strong><small>{item.bodyArea} · {item.type}</small></span><ArrowRight size={15} /></button>)}{!foundExercises.length && <p className="muted small-text">{searchTerm ? 'Nincs találat.' : 'A gyakorlatbankban is keresünk.'}</p>}</div><button className="text-btn mt-4" onClick={() => { setSearchOpen(false); setPatient(newPatient()); }}><Plus size={16} /> Új páciens felvétele</button></div></Modal>}
  </div>;
}
