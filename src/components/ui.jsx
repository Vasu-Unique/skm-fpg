import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { Check, Minus, X } from 'lucide-react';
import { level } from '../lib/engine.js';

export const UI = createContext(null);
export const useUI = () => useContext(UI);
export const cx = (...a) => a.filter(Boolean).join(' ');

export function Btn({ kind = 'soft', icon: Icon, children, className, ...p }) {
  return <button type="button" className={cx('btn', kind, !children && 'icon-only', className)} {...p}>{Icon && <Icon size={17} aria-hidden />}{children}</button>;
}
export function Field({ label, hint, wide, children }) {
  return <label className={cx('field', wide && 'wide')}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export function Head({ title, sub, children }) {
  return <header className="head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="actions">{children}</div>}</header>;
}
export function Card({ title, sub, icon: Icon, actions, children, className }) {
  return (
    <section className={cx('card', className)}>
      {title && <div className="card-head">{Icon && <span className="tile"><Icon size={18} aria-hidden /></span>}<div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{actions && <div className="actions">{actions}</div>}</div>}
      {children}
    </section>
  );
}
export const Pill = ({ tone = 'mute', icon: Icon, children }) => <span className={cx('pill', tone)}>{Icon && <Icon size={13} aria-hidden />}{children}</span>;
export function Meter({ value, label }) {
  const pct = Math.round(value * 100);
  return <div className="meter" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}><i className={level(value)} style={{ width: `${Math.min(100, pct)}%` }} /></div>;
}
export const Empty = ({ title, children }) => <div className="empty"><b>{title}</b>{children && <p>{children}</p>}</div>;
export const Note = ({ tone = 'warn', children }) => <div className={cx('note', tone)}>{children}</div>;

export function Swatch({ name = '', code }) {
  const kind = /yolk/i.test(name) ? 'yolk' : /white|albumen/i.test(name) ? 'white' : /whole/i.test(name) ? 'whole' : 'plain';
  return <span className={cx('swatch', kind)} aria-hidden>{code?.[0]}</span>;
}
export const Product = ({ p }) => <span className="product"><Swatch name={p.name} code={p.code} /><span><b>{p.name}</b><small>{p.code}</small></span></span>;

export function Checkbox({ state, onChange, label }) {
  return <button type="button" role="checkbox" aria-checked={state === 'some' ? 'mixed' : !!state} aria-label={label} className={cx('check', state && 'on', state === 'some' && 'some')} onClick={(e) => { e.stopPropagation(); onChange(); }}>{state === 'some' ? <Minus size={13} strokeWidth={3} /> : state ? <Check size={13} strokeWidth={3} /> : null}</button>;
}

/** cols: [{h, r(row), num}] */
export function Table({ cols, rows, rowKey, onRow, selected, onSelect, empty = 'Nothing here yet', page = 50 }) {
  const [show, setShow] = useState(page);
  if (!rows.length) return typeof empty === 'string' ? <Empty title={empty} /> : empty;
  const all = selected && rows.every((r) => selected.has(rowKey(r)));
  const some = selected && rows.some((r) => selected.has(rowKey(r)));
  return (
    <>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Table, scrolls sideways">
        <table>
          <thead><tr>{selected && <th className="tick"><Checkbox label="Select all" state={all ? true : some ? 'some' : false} onChange={() => onSelect(all ? new Set() : new Set(rows.map(rowKey)))} /></th>}{cols.map((c) => <th key={c.h} className={c.num ? 'num' : undefined}>{c.h}</th>)}</tr></thead>
          <tbody>{rows.slice(0, show).map((r, i) => {
            const k = rowKey ? rowKey(r) : i, on = selected?.has(k);
            return <tr key={k} className={cx(on && 'on', onRow && 'link')} onClick={onRow && (() => onRow(r))}>
              {selected && <td className="tick"><Checkbox label={`Select ${k}`} state={on} onChange={() => { const n = new Set(selected); if (on) n.delete(k); else n.add(k); onSelect(n); }} /></td>}
              {cols.map((c) => <td key={c.h} className={c.num ? 'num' : undefined}>{c.r(r)}</td>)}
            </tr>;
          })}</tbody>
        </table>
      </div>
      {rows.length > show && <div className="more"><span>Showing {show} of {rows.length}</span><Btn onClick={() => setShow(show + 200)}>Show more</Btn></div>}
    </>
  );
}
export const IdLink = ({ id }) => { const ui = useUI(); return <button type="button" className="id" onClick={(e) => { e.stopPropagation(); ui.open(id); }}>{id}</button>; };
export const Loc = ({ children }) => <span className="loc">{children}</span>;

export function Dialog({ onClose, title, children, side, className }) {
  const ref = useRef(), id = useId();
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} className={cx(side && 'side', className)} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div className="dialog-in"><div className="dialog-head"><h2 id={id}>{title}</h2><Btn kind="ghost" icon={X} aria-label="Close" onClick={onClose} /></div>{children}</div>
    </dialog>
  );
}

/* ---------- charts: one measure, one hue, direct labels ---------- */
export function Bars({ data, unit = '', max }) {
  const top = max || Math.max(...data.map((d) => d.value), 1);
  return <ul className="bars">{data.map((d) => (
    <li key={d.label} title={`${d.label}: ${d.text ?? d.value}${unit}${d.note ? ` (${d.note})` : ''}`}>
      <span className="bar-label">{d.label}{d.note && <small>{d.note}</small>}</span>
      <span className="track"><i className={d.tone} style={{ width: `${(d.value / top) * 100}%` }} /></span>
      <b>{d.text ?? d.value}{unit}</b>
    </li>))}</ul>;
}
export function Columns({ data, unit = '' }) {
  const top = Math.max(...data.map((d) => d.value), 1);
  return <ul className="columns">{data.map((d) => (
    <li key={d.label} title={`${d.label}: ${d.text ?? d.value}${unit}`}><b>{d.text ?? d.value}</b><span><i className={d.tone} style={{ height: `${(d.value / top) * 100}%` }} /></span><small>{d.label}</small></li>))}</ul>;
}
