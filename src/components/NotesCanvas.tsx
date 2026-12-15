import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { ArrowUpRight, CheckSquare, Download, Eraser, GripHorizontal, Highlighter, Lightbulb, NotebookPen, PenLine, Plus, Search, StickyNote, Trash2, Undo2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { searchKey } from '../lib/calendar';
import { formatDate, newNote } from '../lib/data';
import { drawBoard, eraseAt, exportBoard, HEIGHT, moveSticky, PALETTE, stickyPaper, STICKY_HEIGHT, STICKY_WIDTH, WIDTH } from '../lib/whiteboard';
import { CANVAS_PRESETS, NOTE_CATEGORIES } from '../types/types';
import type { CanvasArrow, CanvasBoardData, CanvasPoint, CanvasPreset, CanvasStickyNote, CanvasStroke, Patient, PatientNote } from '../types/types';
import { EmptyState, Field, Modal } from './UI';
import { MeasurementBadges, PatientHistoryPreview } from './PatientHistoryPreview';

const PRESETS: Record<CanvasPreset, string> = { blank: 'Üres lap', grid: 'Pontrács', 'body-front': 'Testtérkép – Elölnézet', 'body-back': 'Testtérkép – Hátulnézet' };
const VIEWS = { split: 'Osztott nézet', note: 'Csak jegyzet', board: 'Csak tábla' } as const;
const TOOLS = [
  { id: 'pen', label: 'Toll', icon: PenLine }, { id: 'highlighter', label: 'Kiemelő', icon: Highlighter },
  { id: 'erase', label: 'Radír', icon: Eraser }, { id: 'sticky', label: 'Cetli', icon: StickyNote }, { id: 'arrow', label: 'Nyíl', icon: ArrowUpRight },
] as const;
type Tool = typeof TOOLS[number]['id'];
type Gesture = ({ kind: 'stroke'; item: CanvasStroke } | { kind: 'arrow'; item: CanvasArrow } |
  { kind: 'drag'; item: CanvasStickyNote; offset: CanvasPoint }) & { pointer: number };
const hasDrawing = (board: CanvasBoardData) => Boolean(board.strokes.length || board.arrows.length || board.stickies.length);

export function NotesCanvas({ initialPatientId, initialNoteId }: { initialPatientId?: string; initialNoteId?: string }) {
  const { data, update, notify } = useApp();
  const [patientFilter, setPatientFilter] = useState(initialPatientId ?? '*');
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(initialNoteId ?? '');
  const [view, setView] = useState<keyof typeof VIEWS>('split');
  const [deleting, setDeleting] = useState<PatientNote | null>(null);
  const names = new Map(data.patients.map(patient => [patient.id, patient.name]));
  const term = searchKey(query);
  const notes = data.notes.filter(note => (patientFilter === '*' || note.patientId === patientFilter) &&
    (!category || category === note.category) &&
    (!term || searchKey(`${note.title} ${note.text} ${note.callout} ${names.get(note.patientId) ?? ''}`).includes(term)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const selected = selectedId ? data.notes.find(note => note.id === selectedId) : notes[0];

  function create() {
    const note = newNote(names.has(patientFilter) ? patientFilter : '');
    if (update(current => ({ ...current, notes: [note, ...current.notes] }))) {
      setSelectedId(note.id);
      setCategory('');
      setQuery('');
    }
  }

  function edit(patch: Partial<PatientNote>): boolean {
    if (!selected) return false;
    const updatedAt = new Date().toISOString();
    const saved = update(current => ({
      ...current, notes: current.notes.map(note => note.id === selected.id ? { ...note, ...patch, updatedAt } : note),
    }));
    if (saved && !selectedId) setSelectedId(selected.id);
    return saved;
  }

  return <div className="page-content notes-page">
    <div className="page-heading"><div><div className="eyebrow">JEGYZETELÉS ÉS VIZUÁLIS TERVEZÉS</div><h1>Jegyzetek és Tábla</h1><p>Klinikai megjegyzések, teendők és testtérképek egy helyen.</p></div>
      <button className="btn btn-primary" onClick={create}><Plus size={18} /> Új jegyzet / tábla</button>
    </div>
    <div className="notes-layout">
      <aside className="panel notes-sidebar" aria-label="Jegyzetlista">
        <div className="search-field"><Search size={16} /><input type="search" aria-label="Jegyzet keresése" placeholder="Jegyzet keresése…" value={query} onChange={event => { setQuery(event.target.value); setSelectedId(''); }} /></div>
        <Field label="Kategória szerinti szűrés"><select value={category} onChange={event => { setCategory(event.target.value); setSelectedId(''); }}><option value="">Minden kategória</option>{NOTE_CATEGORIES.map(item => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Szűrés páciens szerint"><select value={patientFilter} onChange={event => { setPatientFilter(event.target.value); setSelectedId(''); }}>
          <option value="*">Minden páciens</option><option value="">Általános / Páciens nélküli</option>
          {data.patients.map(patient => <option key={patient.id} value={patient.id}>{patient.name}</option>)}
        </select></Field>
        <div className="notes-list">
          {!notes.length && <p className="muted small-text">Nincs a szűrésnek megfelelő jegyzet.</p>}
          {notes.map(note => <button type="button" className="note-card" key={note.id} aria-pressed={selected?.id === note.id} onClick={() => setSelectedId(note.id)}>
            <strong>{note.title.trim() || 'Névtelen jegyzet'}</strong>
            <span className="badge badge-teal">{note.category}</span>
            <small>{formatDate(note.date)}{names.has(note.patientId) && ` · ${names.get(note.patientId)}`}</small>
            <span className="note-card-indicators">
              {note.checklist.length > 0 && <span><CheckSquare size={13} /> {note.checklist.filter(item => item.done).length}/{note.checklist.length} teendő</span>}
              {hasDrawing(note.canvasData) && <span><PenLine size={13} /> Rajz</span>}
            </span>
          </button>)}
        </div>
      </aside>
      <div className="notes-workspace">
        {!selected ? <section className="panel"><EmptyState icon={<NotebookPen size={26} />} title="Még nincs megnyitott jegyzet" text="Hozz létre egy új jegyzetet, vagy válassz a listából." /></section> : <>
          <div className="panel notes-workspace-bar">
            <div className="cal-switch" role="group" aria-label="Jegyzetnézet">
              {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map(key => <button key={key} type="button" aria-pressed={key === view} onClick={() => setView(key)}>{VIEWS[key]}</button>)}
            </div>
            <button type="button" className="icon-btn danger-icon" aria-label="Jegyzet törlése" onClick={() => setDeleting(selected)}><Trash2 size={17} /></button>
          </div>
          <div className={`notes-panes notes-panes-${view}`} key={selected.id}>
            {view !== 'board' && <NoteEditor note={selected} patients={data.patients} onEdit={edit} />}
            <div hidden={view === 'note'}><Whiteboard note={selected} save={canvasData => edit({ canvasData })} /></div>
          </div>
        </>}
      </div>
    </div>
    {deleting && <Modal title="Jegyzet törlése" onClose={() => setDeleting(null)}>
      <div className="form-section"><p>Biztosan törlöd a jegyzetet és a hozzá tartozó táblát? Ez nem vonható vissza.</p></div>
      <div className="modal-footer"><button className="btn btn-secondary" onClick={() => setDeleting(null)}>Mégse</button>
        <button className="btn btn-danger" onClick={() => {
          if (update(current => ({ ...current, notes: current.notes.filter(note => note.id !== deleting.id) }))) {
            setDeleting(null); setSelectedId(''); notify('A jegyzet törölve.');
          }
        }}>Jegyzet törlése</button>
      </div>
    </Modal>}
  </div>;
}

function NoteEditor({ note, patients, onEdit }: { note: PatientNote; patients: Patient[]; onEdit: (patch: Partial<PatientNote>) => boolean }) {
  const [task, setTask] = useState('');
  const [date, setDate] = useState<string | null>(null);
  return <section className="panel note-editor" aria-label="Jegyzetszerkesztő">
    {note.patientId !== '' && <PatientHistoryPreview patientId={note.patientId} excludeNoteId={note.id} />}
    <Field label="Cím"><input className="note-title" maxLength={500} placeholder="Adj címet a jegyzetnek…" value={note.title} onChange={event => onEdit({ title: event.target.value })} /></Field>
    <div className="form-grid">
      <Field label="Kategória"><select value={note.category} onChange={event => {
        const category = NOTE_CATEGORIES.find(item => item === event.target.value);
        if (category) onEdit({ category });
      }}>{NOTE_CATEGORIES.map(item => <option key={item}>{item}</option>)}</select></Field>
      <Field label="Dátum"><input required type="date" max="9999-12-31" value={date ?? note.date} onChange={event => {
        const value = event.target.value;
        if (event.target.validity.valid && onEdit({ date: value })) setDate(null);
        else setDate(value);
      }} onBlur={() => setDate(null)} /></Field>
    </div>
    <Field label="Páciens csatolása"><select value={note.patientId} onChange={event => onEdit({ patientId: event.target.value })}>
      <option value="">Általános / Páciens nélküli</option>{patients.map(patient => <option key={patient.id} value={patient.id}>{patient.name}</option>)}
    </select></Field>
    <fieldset className="note-measurements">
      <legend>Állapotmérés (opcionális)</legend>
      <div className="note-vas">
        <Field label="VAS fájdalomszint (0–10)">
          <input type="range" min={0} max={10} step={1} value={note.vasScore ?? 0}
            disabled={note.vasScore == null} onChange={event => onEdit({ vasScore: event.target.valueAsNumber })} />
        </Field>
        <div className="dossier-tags">
          <MeasurementBadges vasScore={note.vasScore} />
          <button type="button" className="btn btn-soft btn-sm"
            title={note.vasScore == null ? 'VAS-mérés bekapcsolása' : undefined}
            onClick={() => onEdit({ vasScore: note.vasScore == null ? 0 : null })}>
            {note.vasScore == null ? 'Nincs rögzítve' : 'VAS törlése'}
          </button>
        </div>
      </div>
      <Field label="ROM / Mozgástartomány"><input maxLength={500} placeholder="pl. Váll flexió 145°, extenzió 40°"
        value={note.romNote ?? ''} onChange={event => onEdit({ romNote: event.target.value })} /></Field>
    </fieldset>
    <div className="note-callout"><Lightbulb size={18} aria-hidden="true" /><Field label="Kiemelt megjegyzés / Klinikai fókusz"><textarea rows={2} maxLength={20000} value={note.callout} onChange={event => onEdit({ callout: event.target.value })} /></Field></div>
    <Field label="Jegyzet szövege"><textarea rows={8} maxLength={20000} value={note.text} onChange={event => onEdit({ text: event.target.value })} placeholder="Megfigyelések, kezelési terv, szabad gondolatok…" /></Field>
    <div className="note-checklist">
      <h2>Teendők / Ellenőrzőlista</h2>
      {note.checklist.map(item => <div key={item.id} className="note-check-item">
        <label><input type="checkbox" checked={item.done} onChange={event => onEdit({ checklist: note.checklist.map(entry => entry.id === item.id ? { ...entry, done: event.target.checked } : entry) })} /><span>{item.text}</span></label>
        <button className="icon-btn" aria-label={`Teendő eltávolítása: ${item.text}`} onClick={() => onEdit({ checklist: note.checklist.filter(entry => entry.id !== item.id) })}><X size={15} /></button>
      </div>)}
      <form className="note-task-form" onSubmit={event => {
        event.preventDefault();
        if (task.trim() && onEdit({ checklist: [...note.checklist, { id: crypto.randomUUID(), text: task.trim(), done: false }] })) setTask('');
      }}>
        <input aria-label="Új teendő" placeholder="Új teendő…" value={task} maxLength={500} onChange={event => setTask(event.target.value)} />
        <button type="submit" className="btn btn-soft btn-sm" disabled={!task.trim()}><Plus size={16} /> Hozzáadás</button>
      </form>
    </div>
  </section>;
}

function Whiteboard({ note, save }: { note: PatientNote; save: (board: CanvasBoardData) => boolean }) {
  const board = note.canvasData;
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState<string>('#1e293b');
  const [history, setHistory] = useState<CanvasBoardData[]>([]);
  const [preview, setPreview] = useState<Gesture | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [exportError, setExportError] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const active = useRef<Gesture | null>(null);
  const stickyEdit = useRef<string | null>(null);

  const stickies = preview?.kind === 'drag' ? board.stickies.map(item => item.id === preview.item.id ? preview.item : item) : board.stickies;
  useEffect(() => {
    const ctx = surface.current?.getContext('2d');
    if (!ctx) return;
    drawBoard(ctx, preview?.kind === 'stroke' ? { ...board, strokes: [...board.strokes, preview.item] } :
      preview?.kind === 'arrow' ? { ...board, arrows: [...board.arrows, preview.item] } : board);
  }, [board, preview]);

  function commit(next: CanvasBoardData, record = true) {
    if (next === board || !save(next)) return false;
    if (record) setHistory(previous => [...previous.slice(-19), board]);
    return true;
  }

  function point(event: PointerEvent): CanvasPoint {
    const rect = stage.current!.getBoundingClientRect();
    return {
      x: Math.round(Math.max(0, Math.min(WIDTH, (event.clientX - rect.left) * WIDTH / rect.width))),
      y: Math.round(Math.max(0, Math.min(HEIGHT, (event.clientY - rect.top) * HEIGHT / rect.height))),
    };
  }

  function begin(event: PointerEvent<HTMLElement>, sticky?: CanvasStickyNote) {
    if (active.current || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    const p = point(event);
    if (!sticky && tool === 'erase') {
      commit(eraseAt(board, p, Math.round(8 * WIDTH / stage.current!.clientWidth)));
      return;
    }
    if (!sticky && tool === 'sticky') {
      commit({ ...board, stickies: [...board.stickies, moveSticky({ id: crypto.randomUUID(), ...p, text: '', color }, p.x, p.y)] });
      return;
    }
    const id = crypto.randomUUID();
    const pointer = event.pointerId;
    const gesture: Gesture = sticky ? { kind: 'drag', item: sticky, offset: { x: p.x - sticky.x, y: p.y - sticky.y }, pointer } :
      tool === 'arrow' ? { kind: 'arrow', item: { id, color, x1: p.x, y1: p.y, x2: p.x, y2: p.y }, pointer } :
      { kind: 'stroke', item: { id, tool: tool === 'highlighter' ? 'highlighter' : 'pen', color, size: tool === 'highlighter' ? 22 : 4, points: [p] }, pointer };
    event.currentTarget.setPointerCapture(pointer);
    active.current = gesture;
    setPreview(gesture);
  }

  function move(event: PointerEvent) {
    const gesture = active.current;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const p = point(event);
    if (gesture.kind === 'stroke') {
      const last = gesture.item.points.at(-1)!;
      if (last.x === p.x && last.y === p.y) return;
      active.current = { ...gesture, item: { ...gesture.item, points: [...gesture.item.points, p] } };
    } else if (gesture.kind === 'arrow') {
      active.current = { ...gesture, item: { ...gesture.item, x2: p.x, y2: p.y } };
    } else {
      active.current = { ...gesture, item: moveSticky(gesture.item, p.x - gesture.offset.x, p.y - gesture.offset.y) };
    }
    setPreview(active.current);
  }

  function finish(event: PointerEvent, cancelled = false) {
    if (active.current?.pointer !== event.pointerId) return;
    if (!cancelled) move(event);
    const gesture = active.current;
    active.current = null;
    setPreview(null);
    if (cancelled || !gesture) return;
    if (gesture.kind === 'stroke') commit({ ...board, strokes: [...board.strokes, gesture.item] });
    else if (gesture.kind === 'arrow') {
      const item = gesture.item;
      if (Math.hypot(item.x2 - item.x1, item.y2 - item.y1) >= 3) commit({ ...board, arrows: [...board.arrows, item] });
    } else {
      const previous = board.stickies.find(item => item.id === gesture.item.id);
      if (previous && (previous.x !== gesture.item.x || previous.y !== gesture.item.y)) {
        commit({ ...board, stickies: board.stickies.map(item => item.id === previous.id ? { ...item, x: gesture.item.x, y: gesture.item.y } : item) });
      }
    }
  }

  const handlers = { onPointerMove: move, onPointerUp: (event: PointerEvent) => finish(event),
    onPointerCancel: (event: PointerEvent) => finish(event, true), onLostPointerCapture: (event: PointerEvent) => finish(event, true) };
  return <section className="panel whiteboard" aria-label="Vizuális tábla">
    <div className="section-heading"><div><h2>Vizuális tábla</h2><p>Jelöld a fontos területeket, vagy rendezd el a gondolataidat.</p></div></div>
    <Field label="Háttérsablon"><select value={board.preset} onChange={event => {
      const preset = CANVAS_PRESETS.find(item => item === event.target.value);
      if (preset && preset !== board.preset) commit({ ...board, preset });
    }}>{CANVAS_PRESETS.map(preset => <option key={preset} value={preset}>{PRESETS[preset]}</option>)}</select></Field>
    <div className="board-tools" role="group" aria-label="Táblaeszközök">{TOOLS.map(item => <button key={item.id} type="button" className="btn btn-secondary btn-sm" aria-pressed={tool === item.id} onClick={() => setTool(item.id)}><item.icon size={15} />{item.label}</button>)}</div>
    <div className="board-palette" role="group" aria-label="Klinikai színpaletta">{PALETTE.map(item => <button key={item.color} type="button" style={{ backgroundColor: item.color }} aria-pressed={color === item.color} aria-label={item.label} title={item.label} onClick={() => setColor(item.color)} />)}</div>
    <div className="board-stage" ref={stage}>
      <canvas ref={surface} width={WIDTH} height={HEIGHT} aria-label={`Rajzfelület – ${PRESETS[board.preset]}`} data-tool={tool} onPointerDown={event => begin(event)} {...handlers} />
      {stickies.map((sticky, index) => <div key={sticky.id} className="board-sticky" style={{
        left: `${sticky.x / WIDTH * 100}%`, top: `${sticky.y / HEIGHT * 100}%`,
        width: `${STICKY_WIDTH / WIDTH * 100}%`, height: `${STICKY_HEIGHT / HEIGHT * 100}%`,
        backgroundColor: stickyPaper(sticky.color), borderColor: sticky.color,
      }}>
        <div className="board-sticky-bar">
          <button type="button" className="board-drag" title="Húzd a mozgatáshoz; billentyűzettel használd a nyilakat" aria-label={`${index + 1}. cetli mozgatása`} onPointerDown={event => begin(event, sticky)} {...handlers}
            onKeyDown={event => {
              const shift = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[event.key];
              if (!shift) return;
              event.preventDefault();
              const moved = moveSticky(sticky, sticky.x + shift[0], sticky.y + shift[1]);
              if (moved.x !== sticky.x || moved.y !== sticky.y) commit({ ...board, stickies: board.stickies.map(item => item.id === sticky.id ? moved : item) });
            }}><GripHorizontal /></button>
          <button type="button" aria-label={`${index + 1}. cetli törlése`} onClick={() => commit({ ...board, stickies: board.stickies.filter(item => item.id !== sticky.id) })}><X /></button>
        </div>
        <textarea aria-label={`${index + 1}. cetli szövege`} placeholder="Írj ide…" maxLength={500} value={sticky.text} onBlur={() => { stickyEdit.current = null; }} onChange={event => {
          const text = event.target.value;
          if (commit({ ...board, stickies: board.stickies.map(item => item.id === sticky.id ? { ...item, text } : item) }, stickyEdit.current !== sticky.id)) stickyEdit.current = sticky.id;
        }} />
      </div>)}
    </div>
    <div className="board-tools">
      <button type="button" className="btn btn-secondary btn-sm" disabled={!history.length} onClick={() => {
        const previous = history.at(-1);
        if (previous && save(previous)) { stickyEdit.current = null; setHistory(history.slice(0, -1)); }
      }}><Undo2 size={15} /> Visszavonás</button>
      <button type="button" className="btn btn-secondary btn-sm danger-icon" disabled={!hasDrawing(board)} onClick={() => setConfirmClear(true)}><Trash2 size={15} /> Tábla törlése</button>
      <button type="button" className="btn btn-soft btn-sm" onClick={() => {
        setExportError('');
        void exportBoard(board).catch(() => setExportError('Nem sikerült elkészíteni a PNG-képet.'));
      }}><Download size={15} /> Kép mentése (PNG)</button>
    </div>
    {exportError && <p className="alert alert-red" role="alert">{exportError}</p>}
    {confirmClear && <Modal title="Tábla törlése" onClose={() => setConfirmClear(false)}>
      <div className="form-section"><p>A rajzok, nyilak és cetlik törlődnek. A háttér és a jegyzet megmarad.</p></div>
      <div className="modal-footer"><button className="btn btn-secondary" onClick={() => setConfirmClear(false)}>Mégse</button>
        <button className="btn btn-danger" onClick={() => {
          if (commit({ ...board, strokes: [], arrows: [], stickies: [] })) setConfirmClear(false);
        }}>Tábla ürítése</button>
      </div>
    </Modal>}
  </section>;
}
