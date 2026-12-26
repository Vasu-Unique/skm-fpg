import { useState } from 'react';
import { Check, Download, Lock, Route, Search, Truck } from 'lucide-react';
import { confirmDispatch, fmt, mt, norm, planDispatch, setReserved } from '../lib/engine.js';
import { nice, today } from '../lib/dates.js';
import { getState, useStore } from '../lib/store.js';
import { toExcel } from '../lib/files.js';
import { Btn, Card, Field, Head, IdLink, Loc, Note, Pill, Table, useUI } from '../components/ui.jsx';

export const list = (t) => t.split(',').map(norm).filter(Boolean);
export const CodePicker = ({ value, onChange }) => { const s = useStore(); return <Field label="Product"><select required value={value} onChange={(e) => onChange(e.target.value)}><option value="">Choose a product</option>{[...new Map(s.pallets.map((p) => [p.code, p.name]))].sort().map(([c, n]) => <option key={c} value={c}>{c}, {n}</option>)}</select></Field>; };
export const LiftNote = ({ ids }) => (ids.length ? <Note>{ids.length} pallet{ids.length > 1 ? 's' : ''} stacked on top must be lifted off and put back: {ids.join(', ')}.</Note> : null);

export default function Dispatch({ q }) {
  const s = useStore(), ui = useUI();
  const [v, setV] = useState({ code: q.code || '', qty: '', unit: 'MT', batches: q.batch || '', cust: q.cust || '', date: q.date || today() }), [plan, setPlan] = useState(null);
  const on = (k) => ({ value: v[k], onChange: (e) => { setV({ ...v, [k]: e.target.value }); setPlan(null); } });
  const make = (e) => { e.preventDefault(); setPlan(planDispatch(getState(), { code: v.code, qty: Number(v.qty), unit: v.unit, batches: list(v.batches), cust: v.cust.trim(), date: v.date })); };
  const ids = plan?.picks.map((x) => x.id) || [];
  return (
    <>
      <Head title="Dispatch planning" sub="Oldest production leaves first. Pallets reserved for other customers are never offered." />
      <Card icon={Truck} title="Order"><form onSubmit={make}><div className="form">
        <CodePicker value={v.code} onChange={(code) => { setV({ ...v, code, batches: '' }); setPlan(null); }} />
        <Field label="Quantity"><div className="joined"><input required type="number" min="0.001" step="any" {...on('qty')} /><select aria-label="Unit" {...on('unit')}><option>MT</option><option>Boxes</option></select></div></Field>
        <Field label="Customer"><input required list="cust-list" {...on('cust')} /></Field><Field label="Dispatch date"><input required type="date" {...on('date')} /></Field>
        <Field label="Batches (optional)" hint="Separate several with commas"><input {...on('batches')} /></Field>
        <datalist id="cust-list">{[...new Set([...s.pallets.flatMap((p) => [p.cust, p.resFor]), ...s.customers.map((c) => c.cust)].filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist></div>
        <div className="actions pad"><Btn kind="primary" type="submit" icon={Search}>Find pallets</Btn></div></form></Card>
      {plan && <Card icon={Route} title={`${plan.code} for ${plan.cust}`} sub={plan.picks.length ? `Collect in this order, about ${plan.steps} travel steps${plan.stepsUnsorted > plan.steps ? ` instead of ${plan.stepsUnsorted} in plain FIFO order` : ''}` : 'No eligible pallets'} actions={plan.picks.length > 0 && <Btn icon={Download} onClick={() => toExcel(plan.picks.map((x, i) => ({ Seq: i + 1, Pallet: x.id, Batch: x.batch, Location: x.loc, Boxes: x.boxes, WeightKg: x.boxes * x.boxKg })), 'Pick_list')}>Pick list</Btn>}>
        <dl className="totals">{[['Selected', `${mt(plan.selected)} MT`], ['Pallets', plan.picks.length], ['Boxes', plan.picks.reduce((a, x) => a + x.boxes, 0)], ['Product stock left', `${mt(plan.remaining)} MT`]].map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
        {plan.short > 0 && <Note tone="crit">Short by {mt(plan.short)} MT. {plan.held > 0 && `${plan.held} pallets are reserved for others. `}{plan.tooOld > 0 && `${plan.tooOld} pallets are older than the ${plan.maxAge} days ${plan.cust} accepts.`}</Note>}
        {!plan.short && plan.tooOld > 0 && <Note>{plan.tooOld} pallets were left out because {plan.cust} accepts stock up to {plan.maxAge} days old.</Note>}
        <LiftNote ids={plan.lifts} />
        {plan.picks.length > 0 && <><Table rows={plan.picks.map((x, i) => ({ ...x, i }))} rowKey={(x) => x.id} cols={[{ h: 'Stop', r: (x) => x.i + 1 }, { h: 'Pallet', r: (x) => <IdLink id={x.id} /> }, { h: 'Batch', r: (x) => x.batch }, { h: 'Produced', r: (x) => nice(x.pd) }, { h: 'Exact location', r: (x) => <Loc>{x.loc}</Loc> }, { h: 'Boxes', num: true, r: (x) => `${x.boxes} of ${x.of}` }, { h: 'Weight', num: true, r: (x) => `${fmt(x.boxes * x.boxKg)} kg` }, { h: 'Note', r: (x) => <span className="flags">{x.boxes < x.of && <Pill tone="due">Partial pick</Pill>}{x.cust && norm(x.cust) !== norm(plan.cust) && <Pill>Meant for {x.cust}</Pill>}</span> }]} />
          <div className="actions pad"><Btn kind="primary" icon={Check} onClick={async () => { if (await ui.ask({ title: `Dispatch ${mt(plan.selected)} MT to ${plan.cust}?`, body: `${plan.picks.length} pallets will be taken out of stock, dated ${nice(plan.date)}.`, action: 'Confirm dispatch' }) && ui.act((st) => confirmDispatch(st, plan), `Dispatch to ${plan.cust}`, `Dispatched ${mt(plan.selected)} MT to ${plan.cust}`)) setPlan(null); }}>Confirm dispatch</Btn>
            <Btn icon={Lock} onClick={() => ui.act((st) => setReserved(st, ids, plan.cust), 'Reservation', `${ids.length} pallets reserved for ${plan.cust}`)}>Reserve only</Btn></div></>}
      </Card>}
      <Card title="Dispatch history"><Table rows={s.dispatches} empty="No dispatches yet" page={15} cols={[{ h: 'Date', r: (d) => nice(d.date) }, { h: 'Customer', r: (d) => d.cust }, { h: 'Pallet', r: (d) => d.pallet }, { h: 'Batch', r: (d) => d.batch }, { h: 'Location', r: (d) => <Loc>{d.loc}</Loc> }, { h: 'Boxes', num: true, r: (d) => d.boxes }, { h: 'Weight', num: true, r: (d) => `${fmt(d.kg)} kg` }]} /></Card>
    </>
  );
}
