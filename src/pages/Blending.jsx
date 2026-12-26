import { useState } from 'react';
import { Blend, Check, Lock, Route, Search } from 'lucide-react';
import { fmt, mt, planBlend, saveBlend } from '../lib/engine.js';
import { nice } from '../lib/dates.js';
import { getState, useStore } from '../lib/store.js';
import { go } from '../lib/route.js';
import { Btn, Card, Field, Head, IdLink, Loc, Note, Pill, Table, useUI } from '../components/ui.jsx';
import { CodePicker, LiftNote, list } from './Dispatch.jsx';

export default function Blending() {
  const s = useStore(), ui = useUI(), [v, setV] = useState({ code: '', qty: '', batches: '', spec: '' }), [plan, setPlan] = useState(null);
  const on = (k) => ({ value: v[k], onChange: (e) => { setV({ ...v, [k]: e.target.value }); setPlan(null); } });
  const save = (hold) => { if (ui.act((st) => saveBlend(st, plan, hold), 'Blend plan', hold ? 'Plan saved and pallets reserved for blending' : 'Plan saved to the blending report')) setPlan(null); };
  return (
    <>
      <Head title="Blending support" sub="Batches are only combined when an approved rule says so. Same product is not enough."><Btn onClick={() => go('settings')}>Edit approved rules</Btn></Head>
      <Card icon={Blend} title="Blend request"><form onSubmit={(e) => { e.preventDefault(); setPlan(planBlend(getState(), { ...v, qty: Number(v.qty), batches: list(v.batches) })); }}><div className="form">
        <CodePicker value={v.code} onChange={(code) => { setV({ ...v, code }); setPlan(null); }} /><Field label="Quantity (MT)"><input required type="number" min="0.001" step="any" {...on('qty')} /></Field><Field label="Required batches (optional)" hint="Separate with commas"><input {...on('batches')} /></Field><Field label="Specification or criteria (optional)" hint="Saved with the plan, not checked automatically"><input {...on('spec')} /></Field></div>
        <div className="actions pad"><Btn kind="primary" type="submit" icon={Search}>Find batches</Btn></div></form></Card>
      {plan && <>
        {plan.combo ? <Note tone="ok">Approved combination: {plan.combo.batches.join(' + ')}, with {mt(plan.combo.kg)} MT free. Each batch contributes in proportion to its stock.</Note>
          : <Note>{plan.hasRules ? `No approved combination has ${fmt(plan.qty)} MT of unreserved stock for this request.` : `${plan.code} has no approved blending rules, so no combination can be suggested. Add one in Settings.`}</Note>}
        <Card title="Available batches"><Table rows={plan.batches} rowKey={(b) => b.batch} empty="No unreserved stock matches" cols={[{ h: 'Batch', r: (b) => <button type="button" className="id" onClick={() => go('find', { code: plan.code, batch: b.batch })}>{b.batch}</button> }, { h: 'Available', num: true, r: (b) => `${mt(b.kg)} MT` }, { h: 'Pallets', num: true, r: (b) => b.list.length }, { h: 'Godowns', r: (b) => b.godowns.join(', ') }, { h: 'Oldest production', r: (b) => nice(b.pd) }, { h: 'Approval', r: (b) => (plan.combo?.batches.includes(b.batch) ? <Pill tone="ok" icon={Check}>In this blend</Pill> : b.approved ? <Pill tone="hold">Has a rule</Pill> : <Pill>No rule</Pill>) }]} /></Card>
        {plan.combo && <Card icon={Route} title="Retrieval order"><LiftNote ids={plan.lifts} /><Table rows={plan.picks.map((x, i) => ({ ...x, i }))} rowKey={(x) => x.id} cols={[{ h: 'Stop', r: (x) => x.i + 1 }, { h: 'Pallet', r: (x) => <IdLink id={x.id} /> }, { h: 'Batch', r: (x) => x.batch }, { h: 'Exact location', r: (x) => <Loc>{x.loc}</Loc> }, { h: 'Boxes', num: true, r: (x) => `${x.boxes} of ${x.of}` }, { h: 'Weight', num: true, r: (x) => `${fmt(x.boxes * x.boxKg)} kg` }]} />
          <div className="actions pad"><Btn kind="primary" icon={Lock} onClick={() => save(true)}>Save and reserve pallets</Btn><Btn onClick={() => save(false)}>Save plan only</Btn></div></Card>}</>}
      <Card title="Saved plans"><Table rows={s.blends} empty="No blend plans yet" page={10} cols={[{ h: 'Date', r: (b) => nice(b.date) }, { h: 'Product', r: (b) => b.code }, { h: 'Quantity', num: true, r: (b) => `${fmt(b.qty)} MT` }, { h: 'Batches', r: (b) => b.combo }, { h: 'Specification', r: (b) => b.spec || '–' }]} /></Card>
    </>
  );
}
