import { useMemo, useState } from 'react';
import { ArrowLeftRight, Lock, LockOpen, MapPin, Pencil, Printer, Trash2 } from 'lucide-react';
import { above, deletePallets, editPallet, fmt, kg, isDue, isOld, movePallet, placementError, setReserved, slots, suggest } from '../lib/engine.js';
import { ageOf, daysUntil, nice, niceTime, today } from '../lib/dates.js';
import { useStore } from '../lib/store.js';
import { go } from '../lib/route.js';
import { Btn, Dialog, Field, Loc, Note, Pill, Swatch, useUI } from './ui.jsx';

export const PalletFlags = ({ p }) => {
  const s = useStore();
  return <span className="flags">
    {p.reserved && <Pill tone="hold" icon={Lock}>Reserved, {p.resFor}</Pill>}
    {isDue(s, p) && <Pill tone={daysUntil(p.disp) < 0 ? 'crit' : 'due'}>{daysUntil(p.disp) < 0 ? 'Overdue' : daysUntil(p.disp) === 0 ? 'Due today' : `Due in ${daysUntil(p.disp)} d`}</Pill>}
    {isOld(p) && <Pill tone="crit">{ageOf(p.pd)} d old</Pill>}
  </span>;
};
export const blank = (s) => ({ name: '', code: '', batch: '', pd: today(), boxes: String(s.cfg.boxes), boxKg: String(s.cfg.boxKg), disp: '', cust: '', ord: '', inst: '', rem: '' });

export function PalletFields({ v, set }) {
  const s = useStore();
  const products = [...new Map(s.pallets.map((p) => [p.code, p.name]))];
  const batches = [...new Set(s.pallets.filter((p) => p.code === v.code.toUpperCase()).map((p) => p.batch))];
  const weight = (Number(v.boxes) || 0) * (Number(v.boxKg) || 0);
  const on = (k) => ({ value: v[k], onChange: (e) => set({ ...v, [k]: e.target.value }) });
  return (
    <div className="form">
      <Field label="Product code"><input required list="codes" {...on('code')} onChange={(e) => { const code = e.target.value, known = products.find(([c]) => c === code.toUpperCase()); set({ ...v, code, name: known ? known[1] : v.name }); }} /></Field>
      <Field label="Product name"><input required list="names" {...on('name')} /></Field>
      <Field label="Batch number"><input required list="batches" {...on('batch')} /></Field>
      <Field label="Production date"><input required type="date" max={today()} {...on('pd')} /></Field>
      <Field label="Boxes" hint={Number(v.boxes) < s.cfg.boxes && Number(v.boxes) > 0 ? 'Partial pallet' : `Full pallet is ${s.cfg.boxes}`}><input required type="number" min="1" step="1" {...on('boxes')} /></Field>
      <Field label="Box weight (kg)"><input required type="number" min="0.01" step="any" {...on('boxKg')} /></Field>
      <div className="field"><span>Pallet weight</span><output className={weight > s.cfg.maxKg ? 'over' : ''}>{fmt(weight)} kg</output><small>Limit {fmt(s.cfg.maxKg)} kg</small></div>
      <Field label="Expected dispatch (optional)"><input type="date" {...on('disp')} /></Field>
      <Field label="Customer (optional)"><input list="customers" {...on('cust')} /></Field>
      <Field label="Order number (optional)"><input {...on('ord')} /></Field>
      <Field label="Storage instructions (optional)" wide><input {...on('inst')} /></Field>
      <Field label="Remarks (optional)" wide><input {...on('rem')} /></Field>
      <datalist id="codes">{products.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</datalist>
      <datalist id="names">{[...new Set(products.map((p) => p[1]))].map((n) => <option key={n} value={n} />)}</datalist>
      <datalist id="batches">{batches.map((b) => <option key={b} value={b} />)}</datalist>
      <datalist id="customers">{[...new Set(s.pallets.map((p) => p.cust).filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist>
    </div>
  );
}

export function MoveForm({ id, onDone }) {
  const s = useStore(), ui = useUI();
  const p = s.pallets.find((q) => q.id === id);
  const [g, setG] = useState(''), [to, setTo] = useState(''), [reason, setReason] = useState('');
  const free = useMemo(() => {
    if (!p) return [];
    const open = suggest(s, p).options.filter((o) => o.loc !== p.loc).map((o) => ({ loc: o.loc, g: o.g, why: [...o.factors].sort((a, b) => b.points - a.points)[0].text }));
    const restricted = s.godowns.flatMap((q) => q.restricted.filter((l) => l !== p.loc && !placementError(s, p, l)).map((loc) => ({ loc, g: q.id, restricted: true })));
    return [...open, ...restricted];
  }, [s, p]);
  if (!p) return null;
  const top = above(s, p.loc);
  if (top.length) return <Note>Lift {top.map((q) => q.id).join(', ')} off the top first. {id} cannot be moved while something is stacked on it.</Note>;
  const list = free.filter((o) => !g || o.g === g);
  const chosen = list.find((o) => o.loc === to);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ui.act((st) => movePallet(st, id, to, reason), `Move ${id}`, `${id} moved to ${to}`)) { setTo(''); setReason(''); onDone?.(); } }}>
      <div className="form">
        <Field label="Destination godown"><select value={g} onChange={(e) => { setG(e.target.value); setTo(''); }}><option value="">Any godown</option>{s.godowns.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></Field>
        <Field label="New location" hint={chosen?.restricted ? 'Restricted position: check access first' : chosen?.why || `${list.length} free positions, best match first`}>
          <select required value={chosen ? to : ''} onChange={(e) => setTo(e.target.value)}><option value="">Choose a position</option>{list.map((o) => <option key={o.loc} value={o.loc}>{o.loc}{o.restricted ? ' (restricted)' : ''}</option>)}</select></Field>
        <Field label="Reason" wide><input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Consolidate batch, clear aisle…" /></Field>
      </div>
      <div className="actions"><Btn kind="primary" type="submit" icon={ArrowLeftRight}>Move pallet</Btn></div>
    </form>
  );
}

export function PalletSheet({ id, onClose }) {
  const s = useStore(), ui = useUI();
  const p = s.pallets.find((q) => q.id === id);
  const [mode, setMode] = useState('view'), [draft, setDraft] = useState(null);
  if (!p) return <Dialog side title={id} onClose={onClose}><Note>{id} is no longer in stock.</Note></Dialog>;
  const rows = [['Batch', p.batch], ['Production date', `${nice(p.pd)} (${ageOf(p.pd)} days ago)`], ['Boxes', `${p.boxes} × ${fmt(p.boxKg)} kg`], ['Actual weight', `${fmt(kg(p))} kg`], ['Expected dispatch', nice(p.disp)], ['Customer', p.cust || '–'], ['Order', p.ord || '–'], ['Stored since', niceTime(p.added)], ['Instructions', p.inst || '–'], ['Remarks', p.rem || '–']];
  return (
    <Dialog side title={id} onClose={onClose}>
      <div className="sheet-top"><Swatch name={p.name} code={p.code} /><div><b>{p.name}</b><small>{p.code}</small></div></div>
      <div className="big-loc"><MapPin size={18} aria-hidden /><Loc>{p.loc}</Loc></div>
      <PalletFlags p={p} />
      {mode === 'view' && <>
        <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="sheet-actions">
          <Btn kind="primary" icon={MapPin} onClick={() => { onClose(); go('map', { g: p.loc.split('-')[0], sel: p.loc }); }}>Show on map</Btn>
          <Btn icon={ArrowLeftRight} onClick={() => setMode('move')}>Move</Btn>
          <Btn icon={Pencil} onClick={() => { setDraft({ ...p, boxes: String(p.boxes), boxKg: String(p.boxKg) }); setMode('edit'); }}>Edit</Btn>
          <Btn icon={Printer} onClick={() => ui.printSlips([p])}>Print slip</Btn>
          {p.reserved ? <Btn icon={LockOpen} onClick={() => ui.act((st) => setReserved(st, [id], ''), `Release ${id}`, `${id} released`)}>Release</Btn>
            : <Btn icon={Lock} onClick={async () => { const c = await ui.ask({ title: `Reserve ${id}`, body: 'Reserved pallets are left out of every other customer’s dispatch plan.', input: 'Customer', value: p.cust, action: 'Reserve' }); if (c) ui.act((st) => setReserved(st, [id], c), `Reserve ${id}`, `${id} reserved for ${c}`); }}>Reserve</Btn>}
          <Btn kind="danger" icon={Trash2} onClick={async () => { const why = await ui.ask({ title: `Delete ${id}?`, body: `${p.boxes} boxes at ${p.loc} will be removed from stock. Use Dispatch for goods leaving the warehouse.`, input: 'Reason', action: 'Delete pallet', danger: true }); if (why) { ui.act((st) => deletePallets(st, [id], why), `Delete ${id}`, `${id} deleted`); onClose(); } }}>Delete</Btn>
        </div>
      </>}
      {mode === 'move' && <div className="sheet-form"><h3>Move pallet</h3><MoveForm id={id} onDone={() => setMode('view')} /><Btn kind="ghost" onClick={() => setMode('view')}>Back to details</Btn></div>}
      {mode === 'edit' && <form className="sheet-form" onSubmit={(e) => { e.preventDefault(); if (ui.act((st) => editPallet(st, id, draft), `Edit ${id}`, `${id} updated`)) setMode('view'); }}><h3>Edit pallet</h3><PalletFields v={draft} set={setDraft} /><div className="actions"><Btn kind="primary" type="submit">Save changes</Btn><Btn onClick={() => setMode('view')}>Cancel</Btn></div></form>}
    </Dialog>
  );
}
export const Slips = ({ list }) => <div className="slips">{list.map((p) => (
  <article key={p.id}><header><img src="./skm-logo.png" alt="SKM Egg Products" /><span>{p.id}</span></header><strong>{p.loc}</strong><h2>{p.name} ({p.code})</h2>
    <dl>{[['Batch', p.batch], ['Produced', nice(p.pd)], ['Boxes', p.boxes], ['Weight', `${fmt(kg(p))} kg`], ['Dispatch', nice(p.disp)], ['Customer', p.cust || '–'], ['Instructions', p.inst || '–']].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></article>))}</div>;
