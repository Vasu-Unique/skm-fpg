import { useMemo, useRef, useState } from 'react';
import { Check, Download, FileUp, MapPin, PackagePlus, Printer, Sparkles } from 'lucide-react';
import { addPallet, fmt, importRows, kg, nextId, norm, palletError, suggest } from '../lib/engine.js';
import { commit, getState, useStore } from '../lib/store.js';
import { readPallets, template } from '../lib/files.js';
import { Btn, Card, cx, Empty, Head, IdLink, Loc, Note, Pill, Table, useUI } from '../components/ui.jsx';
import { blank, PalletFields } from '../components/pallet.jsx';

function Bulk() {
  const s = useStore(), ui = useUI(), [rows, setRows] = useState(null), [busy, setBusy] = useState(false);
  const preview = useMemo(() => (rows ? importRows(s, rows).results : []), [rows, s]);
  const good = preview.filter((r) => r.ok).length;
  const pick = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    setBusy(true);
    try { const r = await readPallets(f, s.cfg.boxKg); if (!r.length) throw new Error('The first sheet has no rows'); setRows(r); } catch (err) { ui.notify(`Could not read ${f.name}: ${err.message}`, { error: true }); }
    setBusy(false);
  };
  const save = () => { const { state, results } = importRows(getState(), rows); const n = results.filter((r) => r.ok).length; ui.notify(`${n} pallets registered`, { undo: commit(state, 'Bulk upload') }); setRows(null); };
  return (
    <Card icon={FileUp} title="Bulk upload" sub="Register many pallets from Excel or CSV. Rows without a location get the best free one." actions={<><Btn icon={Download} onClick={template}>Template</Btn><label className="btn soft file"><FileUp size={17} aria-hidden />{busy ? 'Reading…' : 'Choose file'}<input type="file" accept=".xlsx,.xls,.csv" onChange={pick} /></label></>}>
      {rows && <><Table rows={preview} rowKey={(r) => r.row} cols={[{ h: 'Row', r: (r) => r.row }, { h: 'Check', r: (r) => (r.ok ? <Pill tone="ok" icon={Check}>Ready</Pill> : <Pill tone="crit">{r.error}</Pill>) }, { h: 'Pallet', r: (r) => r.id || '–' }, { h: 'Code', r: (r) => r.code }, { h: 'Batch', r: (r) => r.batch }, { h: 'Boxes', num: true, r: (r) => r.boxes || '–' }, { h: 'Location', r: (r) => <Loc>{r.loc || '–'}</Loc> }]} />
        <div className="actions pad"><Btn kind="primary" disabled={!good} onClick={save}>Register {good} pallet{good === 1 ? '' : 's'}</Btn><Btn onClick={() => setRows(null)}>Cancel</Btn>{good < rows.length && <span className="muted">{rows.length - good} rows will be skipped</span>}</div></>}
    </Card>
  );
}

export default function NewPallet() {
  const s = useStore(), ui = useUI();
  const [v, setV] = useState(() => blank(s)), [result, setResult] = useState(null), [pick, setPick] = useState(0), [saved, setSaved] = useState(null);
  const resultRef = useRef();
  const change = (n) => { setV(n); setResult(null); };
  const n = { ...v, code: norm(v.code), batch: norm(v.batch), name: v.name.trim(), boxes: Number(v.boxes), boxKg: Number(v.boxKg) };
  const analyse = (e) => { e.preventDefault(); const err = palletError(s, n); if (err) return ui.notify(err, { error: true }); setPick(0); setSaved(null); setResult(suggest(s, n)); if (window.innerWidth <= 1180) requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };
  const best = result?.options[pick];
  const similar = s.pallets.filter((p) => p.code === n.code).sort((a, b) => (b.batch === n.batch) - (a.batch === n.batch)).slice(0, 6);
  const confirm = () => {
    try { const { state, pallet } = addPallet(getState(), v, best.loc); ui.notify(`${pallet.id} stored at ${pallet.loc}`, { undo: commit(state, `Add ${pallet.id}`) }); setSaved(pallet); setResult(null); }
    catch (err) { ui.notify(err.message, { error: true }); setResult(suggest(getState(), n)); setPick(0); }
  };
  return (
    <>
      <Head title="New pallet" sub="Enter the pallet, review the suggested location, then confirm. Stock changes only on confirmation." />
      <div className="split">
        <Card icon={PackagePlus} title="Pallet details" sub={`Will be registered as ${nextId(s).id}`}><form onSubmit={analyse}><PalletFields v={v} set={change} /><div className="actions pad"><Btn kind="primary" type="submit" icon={Sparkles}>Find best location</Btn><Btn onClick={() => { change(blank(s)); setSaved(null); }}>Clear form</Btn></div></form></Card>
        <div className="result" ref={resultRef} aria-live="polite">
          {saved && <Card icon={Check} title={`${saved.id} is in stock`} sub={saved.loc}><div className="actions pad"><Btn kind="primary" icon={Printer} onClick={() => ui.printSlips([saved])}>Print slip</Btn><Btn onClick={() => ui.open(saved.id)}>Open pallet</Btn></div><p className="muted pad">The form still holds these details, so the next pallet of {saved.batch} is one click away.</p></Card>}
          {!result && !saved && <div className="card"><Empty title="Suggested location appears here">Every free position in all {s.godowns.length} godowns is scored on batch grouping, dispatch date, blending rules, access and balance.</Empty></div>}
          {result?.error && <Note tone="crit">{result.error}</Note>}
          {best && <section className="suggest">
            <p>{pick ? 'Alternative location' : 'Recommended location'}</p><h2>{best.loc}</h2>
            <dl>{[['Godown', best.g], ['Row', best.r], ['Rack', best.k], ['Bay', best.b], ['Position', best.p]].map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
            <h3>Why here</h3>
            <ul className="why">{[...best.factors].sort((a, b) => Math.abs(b.points) - Math.abs(a.points)).map((f) => <li key={f.label}><b className={f.points < 0 ? 'neg' : ''}>{f.points > 0 ? '+' : ''}{Math.round(f.points)}</b><span><strong>{f.label}</strong>{f.text}</span></li>)}</ul>
            <Btn kind="primary" icon={Check} onClick={confirm}>Store {fmt(kg(n))} kg here</Btn>
          </section>}
          {best && <Card title="Other free locations"><div className="alts" role="radiogroup" aria-label="Location">{result.options.slice(0, 6).map((o, i) => <button type="button" role="radio" aria-checked={i === pick} key={o.loc} className={cx(i === pick && 'on')} onClick={() => setPick(i)}><MapPin size={15} aria-hidden /><Loc>{o.loc}</Loc><small>Score {Math.round(o.score)}</small></button>)}</div></Card>}
          {best && <Card title={`${n.code} already in stock`}><Table rows={similar} rowKey={(p) => p.id} empty="First pallet of this product" cols={[{ h: 'Pallet', r: (p) => <IdLink id={p.id} /> }, { h: 'Batch', r: (p) => p.batch }, { h: 'Location', r: (p) => <Loc>{p.loc}</Loc> }]} /></Card>}
        </div>
      </div>
      <Bulk />
    </>
  );
}
