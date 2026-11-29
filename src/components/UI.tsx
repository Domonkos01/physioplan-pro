import { cloneElement, isValidElement, useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, Cloud, CloudOff, RefreshCw, X } from 'lucide-react';
import { hasRedFlags } from '../lib/data';
import type { BodyArea, RedFlags } from '../types/types';
import { useApp } from '../context/AppContext';

/** Subtle header badge: "Felhőben szinkronizálva" (Cloud Synced) or "Offline mód" (Offline Mode). */
export function SyncBadge({ onClick }: { onClick: () => void }) {
  const { sync } = useApp();
  const busy = sync.state === 'syncing' || sync.state === 'connecting';
  const tone = sync.state === 'synced' ? 'synced' : busy ? 'syncing' : sync.state === 'error' ? 'error' : 'offline';
  const label = sync.state === 'synced' ? 'Felhőben szinkronizálva' : busy ? 'Szinkronizálás…' : 'Offline mód';
  const Icon = sync.state === 'synced' ? Cloud : busy ? RefreshCw : CloudOff;
  const pending = sync.configured ? sync.pending : 0;
  const detail = `${sync.message}${pending ? ` Függőben: ${pending} módosítás.` : ''}`;
  return <button type="button" className={`sync-badge sync-badge-${tone}`} title={detail} aria-label={`${label}. ${detail}`} onClick={onClick}>
    <Icon size={13} className={busy ? 'spin' : undefined} aria-hidden="true" /><span>{label}</span>
    {pending > 0 && sync.state !== 'synced' && <small>{pending}</small>}
  </button>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{isValidElement<{ id?: string }>(children) ? cloneElement(children, { id }) : children}{hint && <small>{hint}</small>}</div>;
}

export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { storageError } = useApp();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className={`modal ${wide ? 'modal-wide' : ''}`} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal-heading"><h2>{title}</h2><button className="icon-btn" aria-label="Bezárás" onClick={onClose}><X size={20} /></button></div>
    {storageError && <div className="alert alert-red modal-error" role="alert">{storageError}</div>}
    {children}
  </dialog>;
}

export function RedFlagAlert({ flags }: { flags: RedFlags }) {
  if (!hasRedFlags(flags)) return null;
  return <div className="alert alert-red" role="alert"><AlertTriangle size={22} /><div><strong>Vörös zászló – orvosi konzultáció szükséges</strong><p>Ne kezdj új tornaprogramot orvosi tisztázás előtt. Új ürítési zavar, gáttáji érzéskiesés vagy gyorsan romló gyengeség esetén sürgős ellátás szükséges; súlyos, hirtelen tüneteknél hívd a 112-t.</p></div></div>;
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><h3>{title}</h3><p>{text}</p>{action}</div>;
}

/** Decorative, local SVGs: no third-party image requests or patient-data transfers. */
export function ExerciseArt({ area, small = false }: { area: BodyArea; small?: boolean }) {
  const colors: Record<BodyArea, string> = {
    'Váll': '#dff1ef', 'Nyak': '#e7edf9', 'Lumbális gerinc': '#e9e6f3',
    'Csípő': '#f8ebdf', 'Térd': '#e5efe4', 'Boka': '#e2eff6',
  };
  const lying = area === 'Lumbális gerinc' || area === 'Csípő';
  return <div className={`exercise-art ${small ? 'art-small' : ''}`} style={{ backgroundColor: colors[area] }} aria-hidden="true">
    <svg viewBox="0 0 260 140" fill="none">
      <ellipse cx="130" cy="122" rx="76" ry="6" fill="#667b8e" opacity=".1" />
      <circle cx="200" cy="29" r="22" fill="white" opacity=".4" />
      {lying ? <>
        <path d="M54 110H204" stroke="#abbac4" strokeWidth="3" strokeLinecap="round" />
        <circle cx="67" cy="91" r="12" fill="#e4b597" />
        <path d="M82 95L133 91L160 63" stroke="#178b89" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M157 63L181 100L198 101" stroke="#314b64" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M98 91L121 106L145 107" stroke="#e4b597" strokeWidth="8" strokeLinecap="round" />
        <path d="M102 62Q119 45 137 60" stroke="#178b89" strokeWidth="2" strokeDasharray="4 5" />
      </> : <>
        <circle cx="127" cy="29" r="12" fill="#e4b597" />
        <path d="M117 19Q127 10 139 22" stroke="#314b64" strokeWidth="6" strokeLinecap="round" />
        <path d="M126 48L128 80" stroke="#178b89" strokeWidth="22" strokeLinecap="round" />
        <path d={area === 'Váll' ? 'M114 49L88 67L72 45M140 49L165 34L174 16' : 'M115 50L97 75L89 77M139 50L158 73L170 72'} stroke="#e4b597" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        <path d={area === 'Térd' || area === 'Boka' ? 'M122 84L111 104L99 119M136 84L161 94L156 117' : 'M121 84L114 118M135 84L144 118'} stroke="#314b64" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M104 121H119M139 121H157" stroke="#314b64" strokeWidth="6" strokeLinecap="round" />
        <path d="M174 45Q195 61 182 82" stroke="#178b89" strokeWidth="2" strokeDasharray="4 5" />
      </>}
      <circle cx="52" cy="38" r="5" fill="#178b89" opacity=".2" />
      <path d="M212 91V101M207 96H217" stroke="#178b89" strokeWidth="2" opacity=".3" />
    </svg>
  </div>;
}
