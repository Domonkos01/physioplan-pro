import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Cloud, CloudOff, Download, HardDrive, LockKeyhole, LogIn, LogOut, RefreshCw, Save, ShieldCheck, Upload, UserPlus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { downloadBackup, localDate, parseBackup } from '../lib/data';
import type { AppData } from '../types/types';
import { Field, Modal, SyncBadge } from './UI';
import { ExcelExportButton } from './ExcelExportButton';

/** Supabase account + sync controls. Without configuration it explains how to enable the cloud. */
function CloudSyncPanel() {
  const { db, sync, notify } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setInfo('');
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }
  function signIn(event: FormEvent) {
    event.preventDefault();
    void run(async () => { await db.signIn(email.trim(), password); setPassword(''); notify('Sikeres bejelentkezés. Szinkronizálás folyamatban…'); });
  }
  function signUp() {
    void run(async () => {
      const result = await db.signUp(email.trim(), password);
      setPassword('');
      if (result.needsConfirmation) setInfo('Megerősítő e-mailt küldtünk. A linkre kattintás után jelentkezz be.');
      else notify('A fiók létrejött. Szinkronizálás folyamatban…');
    });
  }
  const lastSync = sync.lastSyncedAt ? new Intl.DateTimeFormat('hu-HU', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(sync.lastSyncedAt)) : 'még nem volt';

  if (!sync.configured) {
    return <section className="panel cloud-panel"><div className="section-heading"><div><h2>Felhőszinkronizáció</h2><p>Opcionális Supabase (PostgreSQL) tárolás több eszközhöz.</p></div><span className="stat-icon blue"><CloudOff size={20} /></span></div>
      <p className="small-text muted">A felhő nincs beállítva, ezért az alkalmazás csak helyben (LocalStorage) tárol. Bekapcsoláshoz futtasd a <code>supabase_schema.sql</code> fájlt a Supabase SQL Editorban, majd add meg a <code>VITE_SUPABASE_URL</code> és <code>VITE_SUPABASE_ANON_KEY</code> környezeti változókat (pl. <code>.env.local</code>), és építsd újra az alkalmazást.</p></section>;
  }
  return <section className="panel cloud-panel"><div className="section-heading"><div><h2>Felhőszinkronizáció</h2><p>A módosítások azonnal helyben mentődnek, majd a háttérben a Supabase-be szinkronizálódnak.</p></div><span className="stat-icon blue"><Cloud size={20} /></span></div>
    <div className="cloud-state"><SyncBadge onClick={() => { void db.sync(); }} /><span className="cloud-meta">{sync.message}</span></div>
    {sync.state === 'signed-out' ? <form onSubmit={signIn}><div className="form-grid">
      <Field label="E-mail-cím"><input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></Field>
      <Field label="Jelszó" hint="Új fiókhoz legalább 8 karakter."><input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
    </div><div className="flex gap-2 mt-5 flex-wrap"><button className="btn btn-primary" type="submit" disabled={busy}><LogIn size={16} /> Bejelentkezés</button><button className="btn btn-secondary" type="button" disabled={busy || !email || password.length < 8} onClick={signUp}><UserPlus size={16} /> Új fiók létrehozása</button></div>
      <p className="small-text muted mt-4">Első bejelentkezéskor az ebben a böngészőben tárolt adatok feltöltődnek és összefésülődnek a fiók felhőben lévő adataival.</p></form>
    : <><p className="cloud-meta">{sync.email ? <>Bejelentkezve: <strong>{sync.email}</strong> · </> : null}Utolsó szinkronizálás: {lastSync}{sync.pending ? ` · ${sync.pending} módosítás függőben` : ''}</p>
      <div className="flex gap-2 mt-4 flex-wrap"><button className="btn btn-primary" disabled={busy || sync.state === 'syncing'} onClick={() => run(() => db.sync())}><RefreshCw size={16} /> Szinkronizálás most</button>
        <button className="btn btn-secondary" disabled={busy} onClick={() => run(async () => { await db.signOut(false); notify('Kijelentkeztél. A helyi másolat megmaradt.'); })}><LogOut size={16} /> Kijelentkezés</button>
        <button className="btn btn-secondary" disabled={busy || sync.pending > 0} title={sync.pending > 0 ? 'Előbb szinkronizáld a függő módosításokat.' : undefined} onClick={() => run(async () => { await db.signOut(true); notify('Kijelentkeztél, a helyi másolat törölve.'); })}><LogOut size={16} /> Kijelentkezés és helyi másolat törlése</button></div></>}
    {info && <div className="alert alert-amber mt-4" role="status">{info}</div>}
    {error && <div className="alert alert-red mt-4" role="alert">{error}</div>}
  </section>;
}

export function Settings() {
  const { data, update, replace, notify, sync } = useApp();
  const [therapist, setTherapist] = useState(data.therapist);
  const [exportMonth, setExportMonth] = useState('');
  const months = [...new Set([localDate().slice(0, 7), ...data.events.map(event => localDate(new Date(event.startsAt)).slice(0, 7))])].sort().reverse();
  const [pending, setPending] = useState<AppData | null>(null);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  async function importFile(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('A mentés legfeljebb 20 MB lehet.');
      setPending(parseBackup(await file.text()));
    } catch (err) { setError(err instanceof Error ? err.message : 'A fájl nem olvasható.'); }
    finally { if (input.current) input.current.value = ''; }
  }
  return <div className="page-content settings-page"><div className="page-heading"><div><div className="eyebrow">HELYI ADATOK, TELJES KONTROLL</div><h1>Adatkezelés és beállítások</h1><p>A praxisod adatai a te kezedben maradnak.</p></div><span className="badge badge-teal"><ShieldCheck size={14} /> {sync.configured ? 'Helyi elsődleges tárolás + felhő' : 'Kliensoldali adattárolás'}</span></div>
    <CloudSyncPanel />
    <section className="panel backup-card">
      <h2>Excel munkafüzet export (.xlsx)</h2>
      <p>A kiválasztott hónap csak az időpontokat szűri. A többi munkalap a teljes páciensnyilvántartást, gyakorlatbankot és tornatervlistát tartalmazza.</p>
      <Field label="Időpontok exportálási időszaka"><select value={exportMonth} onChange={event => setExportMonth(event.target.value)}>
        <option value="">Összes időszak</option>
        {months.map(month => <option key={month}>{month}</option>)}
      </select></Field>
      <ExcelExportButton month={exportMonth} label="Excel-munkafüzet letöltése" />
    </section>
    <section className="panel"><div className="section-heading"><div><h2>Gyógytornász profilja</h2><p>Az új tervek és az átadási lapok alapértelmezett adatai.</p></div><span className="stat-icon teal"><Save size={20} /></span></div><form onSubmit={e => { e.preventDefault(); if (update(current => ({ ...current, therapist }))) notify('A gyógytornász profilja elmentve.'); }}><div className="form-grid"><Field label="Gyógytornász neve"><input value={therapist.name} onChange={e => setTherapist({ ...therapist, name: e.target.value })} placeholder="Teljes név" /></Field><Field label="Elérhetőség"><input value={therapist.contact} onChange={e => setTherapist({ ...therapist, contact: e.target.value })} placeholder="Telefonszám vagy e-mail" /></Field></div><button className="btn btn-primary mt-5" type="submit"><Save size={16} /> Profil mentése</button></form></section>
    <div className="backup-grid"><section className="panel backup-card"><span className="stat-icon teal"><Download size={24} /></span><h2>Biztonsági mentés</h2><p>Az összes páciens, státuszlap, gyakorlat és terv letöltése egyetlen JSON-fájlba.</p><div className="backup-counts"><span>{data.patients.length} páciens</span><span>{data.exercises.length} gyakorlat</span><span>{data.plans.length} terv</span></div><button className="btn btn-primary" onClick={() => { downloadBackup(data); notify('A JSON biztonsági mentés letöltése elindult.'); }}><Download size={17} /> JSON mentés letöltése</button></section>
    <section className="panel backup-card"><span className="stat-icon blue"><Upload size={24} /></span><h2>Mentés visszaállítása</h2><p>Vidd át az adataidat másik eszközre, vagy állíts vissza egy korábbi PhysioPlan mentést.</p><p className="small-text muted">Az import teljesen lecseréli a jelenlegi adatokat. Előtte készíts biztonsági mentést.</p><input hidden ref={input} type="file" accept=".json,application/json" onChange={e => { void importFile(e.target.files?.[0]); }} /><button className="btn btn-secondary" onClick={() => input.current?.click()}><Upload size={17} /> JSON mentés importálása</button></section></div>
    {error && <div className="alert alert-red" role="alert">{error}</div>}
    <section className="privacy-explainer"><LockKeyhole size={26} /><div><h2>Mit jelent a helyi adattárolás?</h2><p>{sync.configured ? <>Az adatok elsődlegesen a böngésző LocalStorage tárhelyében vannak, <strong>nem titkosítva</strong>. Bejelentkezés után a páciensadatok a beállított Supabase-projektbe is szinkronizálódnak (TLS-kapcsolaton, soronkénti hozzáférés-védelemmel). Adatkezelőként neked kell gondoskodnod az adatfeldolgozási szerződésről és a megfelelő régióról. </> : <>Az alkalmazás nem küld páciensadatot szerverre. Az adatok a böngésző LocalStorage tárhelyében vannak, <strong>nem titkosítva</strong>. </>}Nem használ analitikát vagy külső képeket és betűkészleteket. A helyi vagy felhős tárolás önmagában nem garantál GDPR-megfelelést.</p><ul><li>Használj védett eszközt, saját felhasználói fiókot és lemeztitkosítást.</li><li>A böngészőadatok törlése, inkognitó mód, másik böngésző vagy másik webcím adatvesztést / külön adatbázist jelenthet.</li><li>A JSON- és PDF-fájlok egészségügyi adatot tartalmazhatnak. Tárold és továbbítsd őket megfelelő védelemmel.</li><li>Készíts rendszeres mentést. Több böngészőlapon egyidejű szerkesztés nem támogatott; használj egy aktív lapot.</li><li>A klinikai minták döntéstámogató kiindulópontok, nem helyettesítik a vizsgálatot vagy a műtéti protokollt.</li></ul><span className="local-storage-label"><HardDrive size={15} /> Helyi adatbázis · v2</span></div></section>
    {pending && <Modal title="Biztonsági mentés visszaállítása" onClose={() => setPending(null)}><div className="form-section"><p>A kiválasztott fájl érvényes: <strong>{pending.patients.length} páciens, {pending.exercises.length} gyakorlat és {pending.plans.length} terv</strong>.</p><div className="alert alert-amber mt-4"><div><strong>A jelenlegi adatok felül lesznek írva{sync.configured && sync.state !== 'signed-out' ? ', a felhőben is' : ''}.</strong><p>Ez a művelet nem vonható vissza. Előbb töltsd le a jelenlegi adatokat, ha meg szeretnéd őrizni őket.</p></div></div><button className="text-btn mt-4" onClick={() => downloadBackup(data)}><Download size={16} /> Jelenlegi adatok mentése</button></div><div className="modal-footer"><button className="btn btn-secondary" onClick={() => setPending(null)}>Mégse</button><button className="btn btn-primary" onClick={() => { if (replace(pending)) { setTherapist(pending.therapist); setPending(null); notify('A biztonsági mentés visszaállítva.'); } }}>Adatok lecserélése</button></div></Modal>}
  </div>;
}
