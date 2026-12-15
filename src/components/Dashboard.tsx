import { ArrowDownToLine, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, ClipboardList, Plus, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BODY_AREAS } from '../types/types';
import type { Page, Patient, Plan } from '../types/types';
import { eventsOnDay } from '../lib/calendar';
import { downloadBackup, formatDate, hasRedFlags, localDate } from '../lib/data';
import { EmptyState, ExerciseArt } from './UI';

interface Props {
  navigate: (page: Page) => void;
  addPatient: () => void;
  editPatient: (patient: Patient) => void;
  startPlan: (patientId?: string) => void;
  openPlan: (plan: Plan) => void;
}

export function Dashboard({ navigate, addPatient, editPatient, startPlan, openPlan }: Props) {
  const { data, notify } = useApp();
  const active = data.patients.filter(patient => patient.active);
  const today = data.plans.filter(plan => plan.date === localDate());
  const appointments = eventsOnDay(data.events, new Date());
  const diagnoses = Object.entries(active.reduce<Record<string, number>>((counts, patient) => {
    const diagnosis = patient.diagnosis.trim();
    if (diagnosis) counts[diagnosis] = (counts[diagnosis] ?? 0) + 1;
    return counts;
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const recent = [...data.patients].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
  const recentPlans = [...data.plans].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(); date.setDate(date.getDate() - 6 + i);
    const key = localDate(date);
    return { date, count: data.plans.filter(plan => plan.date === key).length };
  });
  const max = Math.max(1, ...days.map(day => day.count));

  return <div className="page-content">
    <div className="page-heading"><div><div className="eyebrow">A PRAXISOD, EGY HELYEN</div><h1>Jó munkát, {data.therapist.name ? data.therapist.name.split(' ')[0] : 'kolléga'} <span className="greeting-dot" /></h1><p>Egy kis tervezés. Egy nagy lépés a gyógyulás felé.</p></div>
      <button className="btn btn-primary" onClick={addPatient}><Plus size={18} /> Új páciens</button></div>

    <section className="welcome-banner">
      <div><span className="banner-label"><Sparkles size={14} /> SZEMÉLYRE SZABOTT GONDOSKODÁS</span><h2>A következő lépés a<br />jobb közérzet felé.</h2><p>Állíts össze átgondolt gyógytornaterveket,<br className="desktop-only" /> és add a fejlődés eszközeit pácienseid kezébe.</p><button className="btn btn-white" onClick={() => startPlan()}>Új terv összeállítása <ArrowRight size={17} /></button></div>
      <div className="banner-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="banner-figure"><ExerciseArt area="Váll" /></div><div className="floating-note"><span className="floating-check"><ShieldCheck size={19} /></span><div><strong>Biztonságos. Személyes.</strong><small>Az adataid nálad maradnak.</small></div></div><div className="art-spark">+</div></div>
    </section>

    <section className="stats-grid">
      {[
        { label: 'Aktív páciensek', value: active.length, icon: Users, badge: 'Páciensnyilvántartás', tone: 'teal', action: () => navigate('patients') },
        { label: 'Ma kiadott tervek', value: today.length, icon: ClipboardList, badge: `${formatDate(localDate())}`, tone: 'blue', action: () => navigate('plans') },
        { label: 'Mai időpontok', value: appointments.length, icon: CalendarDays, badge: 'Naptár megnyitása', tone: 'teal', action: () => navigate('calendar') },
        { label: 'Gyakorlat a bankban', value: data.exercises.length, icon: BookOpen, badge: `${data.exercises.filter(ex => ex.custom).length} saját gyakorlat`, tone: 'purple', action: () => navigate('exercises') },
      ].map(stat => <button className="stat-card" key={stat.label} onClick={stat.action}><div className="stat-top"><span className={`stat-icon ${stat.tone}`}><stat.icon size={21} /></span><ArrowUpRight size={18} /></div><span className="stat-value">{stat.value}<span>{stat.label}</span></span><small>{stat.badge}</small></button>)}
    </section>

    <div className="dashboard-columns">
      <section className="panel"><div className="section-heading"><div><h2>Páciensek</h2><p>A legutóbb frissített státuszlapok</p></div><button className="text-btn" onClick={() => navigate('patients')}>Összes páciens <ArrowRight size={15} /></button></div>
        {recent.length === 0 ? <EmptyState icon={<Users size={27} />} title="Minden fejlődés itt kezdődik" text="Vedd fel az első páciensedet, és rögzítsd a kiinduló állapotát." action={<button className="btn btn-soft" onClick={addPatient}><Plus size={16} /> Első páciens felvétele</button>} /> :
          <div className="patient-table">{recent.map(patient => <button key={patient.id} className="patient-row" onClick={() => editPatient(patient)}><span className="avatar">{patient.name.split(' ').map(word => word[0]).slice(0, 2).join('')}</span><span className="patient-row-main"><strong>{patient.name}</strong><small>{patient.diagnosis || patient.bodyArea}</small></span><span className={`badge ${hasRedFlags(patient.redFlags) ? 'badge-red' : patient.active ? 'badge-teal' : ''}`}>{hasRedFlags(patient.redFlags) ? 'Vörös zászló' : patient.active ? 'Aktív' : 'Archivált'}</span><ArrowRight size={16} /></button>)}</div>}
      </section>
      <section className="panel activity-panel"><div className="section-heading"><div><h2>Heti aktivitás</h2><p>Kiadott tervek az elmúlt 7 napban</p></div><CalendarDays size={20} /></div><div className="activity-total">{days.reduce((total, day) => total + day.count, 0)} <span>gyógytornaterv</span></div><div className="bar-chart">{days.map(day => <div className={`chart-column ${localDate(day.date) === localDate() ? 'chart-today' : ''}`} key={localDate(day.date)}><span className="chart-count">{day.count}</span><div className="chart-track"><div className="chart-bar" style={{ height: `${day.count ? 15 + day.count / max * 85 : 3}%` }} /></div><small>{new Intl.DateTimeFormat('hu-HU', { weekday: 'short' }).format(day.date).replace('.', '')}</small></div>)}</div></section>
    </div>

    <div className="dashboard-columns bottom-columns">
      <section className="panel"><div className="section-heading"><div><h2>Gyakorlatok, amelyekre építhetsz</h2><p>Szakmai alapok a személyre szabott tervekhez</p></div><button className="text-btn" onClick={() => navigate('exercises')}>Gyakorlatbank <ArrowRight size={15} /></button></div><div className="featured-exercises">{[data.exercises[2], data.exercises[14], data.exercises[19]].filter(ex => ex !== undefined).map(exercise => <button key={exercise.id} onClick={() => navigate('exercises')} className="featured-card"><ExerciseArt area={exercise.bodyArea} /><span className="eyebrow">{exercise.bodyArea}</span><strong>{exercise.name}</strong><small>{exercise.type} <span>·</span> {exercise.equipment}</small></button>)}</div></section>
      <div className="grid gap-5"><section className="panel"><div className="section-heading"><h2>Gyakori diagnózisok</h2><span className="badge">Aktív páciensek</span></div>{diagnoses.length ? diagnoses.map(([name, count]) => <div className="diagnosis-row" key={name}><span>{name}</span><strong>{count}</strong></div>) : <p className="muted small-text">A rögzített diagnózisok összesítése itt jelenik meg.</p>}<div className="body-tags">{BODY_AREAS.slice(0, 4).map(area => <span key={area}>{area}</span>)}</div></section><section className="privacy-card"><ShieldCheck size={23} /><div><h3>Adattárolás és mentés</h3><p>Az alkalmazás helyben tárol, és beállított felhőszinkron esetén a Supabase-be is ment. A biztonsági mentést védd az illetéktelen hozzáféréstől.</p><button className="text-btn" onClick={() => { downloadBackup(data); notify('A biztonsági mentés letöltése elindult.'); }}><ArrowDownToLine size={15} /> Biztonsági mentés</button></div></section></div>
    </div>
    {recentPlans.length > 0 && <section className="panel"><div className="section-heading"><h2>Legutóbbi tervek</h2><button className="text-btn" onClick={() => navigate('plans')}>Összes terv <ArrowRight size={15} /></button></div>{recentPlans.map(plan => <button className="patient-row" key={plan.id} onClick={() => openPlan(plan)}><span className="stat-icon blue"><ClipboardList size={20} /></span><span className="patient-row-main"><strong>{plan.title}</strong><small>{data.patients.find(patient => patient.id === plan.patientId)?.name} · {formatDate(plan.date)}</small></span><span className="badge">{plan.exercises.length} gyakorlat</span><ArrowRight size={16} /></button>)}</section>}
  </div>;
}
