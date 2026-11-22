import { useRef, useState } from 'react';
import { Download, HardDrive, LockKeyhole, Save, ShieldCheck, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { downloadBackup, parseBackup } from '../lib/data';
import type { AppData } from '../types/types';
import { Field, Modal } from './UI';

export function Settings() {
  const { data, update, replace, notify } = useApp();
  const [therapist, setTherapist] = useState(data.therapist);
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
  return <div className="page-content settings-page"><div className="page-heading"><div><div className="eyebrow">HELYI ADATOK, TELJES KONTROLL</div><h1>Adatkezelés és beállítások</h1><p>A praxisod adatai a te kezedben maradnak.</p></div><span className="badge badge-teal"><ShieldCheck size={14} /> Kliensoldali adattárolás</span></div>
    <section className="panel"><div className="section-heading"><div><h2>Gyógytornász profilja</h2><p>Az új tervek és az átadási lapok alapértelmezett adatai.</p></div><span className="stat-icon teal"><Save size={20} /></span></div><form onSubmit={e => { e.preventDefault(); if (update(current => ({ ...current, therapist }))) notify('A gyógytornász profilja elmentve.'); }}><div className="form-grid"><Field label="Gyógytornász neve"><input value={therapist.name} onChange={e => setTherapist({ ...therapist, name: e.target.value })} placeholder="Teljes név" /></Field><Field label="Elérhetőség"><input value={therapist.contact} onChange={e => setTherapist({ ...therapist, contact: e.target.value })} placeholder="Telefonszám vagy e-mail" /></Field></div><button className="btn btn-primary mt-5" type="submit"><Save size={16} /> Profil mentése</button></form></section>
    <div className="backup-grid"><section className="panel backup-card"><span className="stat-icon teal"><Download size={24} /></span><h2>Biztonsági mentés</h2><p>Az összes páciens, státuszlap, gyakorlat és terv letöltése egyetlen JSON-fájlba.</p><div className="backup-counts"><span>{data.patients.length} páciens</span><span>{data.exercises.length} gyakorlat</span><span>{data.plans.length} terv</span></div><button className="btn btn-primary" onClick={() => { downloadBackup(data); notify('A JSON biztonsági mentés letöltése elindult.'); }}><Download size={17} /> JSON mentés letöltése</button></section>
    <section className="panel backup-card"><span className="stat-icon blue"><Upload size={24} /></span><h2>Mentés visszaállítása</h2><p>Vidd át az adataidat másik eszközre, vagy állíts vissza egy korábbi PhysioPlan mentést.</p><p className="small-text muted">Az import teljesen lecseréli a jelenlegi adatokat. Előtte készíts biztonsági mentést.</p><input hidden ref={input} type="file" accept=".json,application/json" onChange={e => { void importFile(e.target.files?.[0]); }} /><button className="btn btn-secondary" onClick={() => input.current?.click()}><Upload size={17} /> JSON mentés importálása</button></section></div>
    {error && <div className="alert alert-red" role="alert">{error}</div>}
    <section className="privacy-explainer"><LockKeyhole size={26} /><div><h2>Mit jelent a helyi adattárolás?</h2><p>Az alkalmazás nem küld páciensadatot szerverre, nem használ analitikát vagy külső képeket és betűkészleteket. Az adatok a böngésző LocalStorage tárhelyében vannak, <strong>nem titkosítva</strong>. A kizárólag helyi tárolás önmagában nem garantál GDPR-megfelelést.</p><ul><li>Használj védett eszközt, saját felhasználói fiókot és lemeztitkosítást.</li><li>A böngészőadatok törlése, inkognitó mód, másik böngésző vagy másik webcím adatvesztést / külön adatbázist jelenthet.</li><li>A JSON- és PDF-fájlok egészségügyi adatot tartalmazhatnak. Tárold és továbbítsd őket megfelelő védelemmel.</li><li>Készíts rendszeres mentést. Több böngészőlapon egyidejű szerkesztés nem támogatott; használj egy aktív lapot.</li><li>A klinikai minták döntéstámogató kiindulópontok, nem helyettesítik a vizsgálatot vagy a műtéti protokollt.</li></ul><span className="local-storage-label"><HardDrive size={15} /> Helyi adatbázis · v1</span></div></section>
    {pending && <Modal title="Biztonsági mentés visszaállítása" onClose={() => setPending(null)}><div className="form-section"><p>A kiválasztott fájl érvényes: <strong>{pending.patients.length} páciens, {pending.exercises.length} gyakorlat és {pending.plans.length} terv</strong>.</p><div className="alert alert-amber mt-4"><div><strong>A jelenlegi adatok felül lesznek írva.</strong><p>Ez a művelet nem vonható vissza. Előbb töltsd le a jelenlegi adatokat, ha meg szeretnéd őrizni őket.</p></div></div><button className="text-btn mt-4" onClick={() => downloadBackup(data)}><Download size={16} /> Jelenlegi adatok mentése</button></div><div className="modal-footer"><button className="btn btn-secondary" onClick={() => setPending(null)}>Mégse</button><button className="btn btn-primary" onClick={() => { if (replace(pending)) { setTherapist(pending.therapist); setPending(null); notify('A biztonsági mentés visszaállítva.'); } }}>Adatok lecserélése</button></div></Modal>}
  </div>;
}
