import { useMemo, useState } from 'react';
import { Download, ListFilter, Lock, MapPin, Printer, Trash2, X } from 'lucide-react';
import { deletePallets, fmt, godownOf, kg, setReserved, sumKg } from '../lib/engine.js';
import { nice } from '../lib/dates.js';
import { useStore } from '../lib/store.js';
import { register } from '../lib/reports.js';
import { toExcel } from '../lib/files.js';
import { go } from '../lib/route.js';
import { Btn, Card, Empty, Field, Head, IdLink, Loc, Product, Table, useUI } from '../components/ui.jsx';
import { PalletFlags } from '../components/pallet.jsx';

export default function Find({ q }) {
  const s = useStore(), ui = useUI(), none = { text: '', g: '', code: '', batch: '' };
  const [f, setF] = useState({ ...none, code: q.code || '', batch: q.batch || '' }), [sel, setSel] = useState(new Set());
  const [last, setLast] = useState(q);
  if (last !== q && (last.code !== q.code || last.batch !== q.batch)) { setLast(q); setF({ ...none, code: q.code || '', batch: q.batch || '' }); setSel(new Set()); }
  const set = (k) => (e) => { setSel(new Set()); setF({ ...f, [k]: e.target.value, ...(k === 'code' ? { batch: '' } : {}) }); };
  const rows = useMemo(() => { const t = f.text.trim().toLowerCase(); return s.pallets.filter((p) => (!t || [p.id, p.name, p.code, p.batch, p.loc, p.cust].some((x) => x.toLowerCase().includes(t))) && (!f.g || godownOf(p) === f.g) && (!f.code || p.code === f.code) && (!f.batch || p.batch === f.batch)); }, [s.pallets, f]);
  const picked = rows.filter((p) => sel.has(p.id)), ids = picked.map((p) => p.id), many = `${ids.length} pallet${ids.length === 1 ? '' : 's'}`;
  const uniq = (list, k) => [...new Set(list.map((p) => p[k]))].sort();
  return (
    <>
      <Head title="Find pallets" sub="Search by product, code, batch, pallet ID, location or customer." />
      <Card icon={ListFilter} title={`${rows.length} matching pallet${rows.length === 1 ? '' : 's'}`} sub={`${fmt(sumKg(rows))} kg in total`} actions={<Btn icon={Download} disabled={!rows.length} onClick={() => toExcel(register(rows), 'Pallets')}>Export</Btn>}>
        <div className="filters">
          <Field label="Search"><input type="search" list="hits-list" value={f.text} onChange={set('text')} placeholder="For example Y1015" /></Field>
          <datalist id="hits-list">{[...uniq(s.pallets, 'code'), ...uniq(s.pallets, 'name'), ...uniq(s.pallets, 'batch')].map((x) => <option key={x} value={x} />)}</datalist>
          <Field label="Godown"><select value={f.g} onChange={set('g')}><option value="">All</option>{s.godowns.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
          <Field label="Product"><select value={f.code} onChange={set('code')}><option value="">All</option>{uniq(s.pallets, 'code').map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Batch"><select value={f.batch} onChange={set('batch')}><option value="">All</option>{uniq(s.pallets.filter((p) => !f.code || p.code === f.code), 'batch').map((c) => <option key={c}>{c}</option>)}</select></Field>
          {Object.values(f).some(Boolean) && <Btn kind="ghost" icon={X} onClick={() => setF(none)}>Clear</Btn>}
        </div>
        {picked.length > 0 && <div className="bulkbar"><b>{many}, {fmt(sumKg(picked))} kg</b>
          <Btn icon={Lock} onClick={async () => { const c = await ui.ask({ title: `Reserve ${many}`, body: 'They will be left out of other customers’ dispatch plans.', input: 'Customer', action: 'Reserve' }); if (c && ui.act((st) => setReserved(st, ids, c), 'Reserve', `${many} reserved for ${c}`)) setSel(new Set()); }}>Reserve</Btn>
          <Btn icon={Printer} onClick={() => ui.printSlips(picked)}>Print slips</Btn>
          <Btn kind="danger" icon={Trash2} onClick={async () => { const why = await ui.ask({ title: `Delete ${many}?`, body: 'They will be removed from stock. Use Dispatch for goods leaving the warehouse.', input: 'Reason', action: `Delete ${many}`, danger: true }); if (why) { ui.act((st) => deletePallets(st, ids, why), `Delete ${many}`, `${many} deleted`); setSel(new Set()); } }}>Delete</Btn></div>}
        <Table key={JSON.stringify(f)} rows={rows} rowKey={(p) => p.id} selected={sel} onSelect={setSel} onRow={(p) => ui.open(p.id)} empty={<Empty title="No pallets match">Try a shorter search or clear the filters.</Empty>} cols={[
          { h: 'Product', r: (p) => <Product p={p} /> }, { h: 'Pallet', r: (p) => <IdLink id={p.id} /> }, { h: 'Batch', r: (p) => p.batch }, { h: 'Boxes', num: true, r: (p) => p.boxes }, { h: 'Weight', num: true, r: (p) => `${fmt(kg(p))} kg` }, { h: 'Godown', r: godownOf }, { h: 'Exact location', r: (p) => <Loc>{p.loc}</Loc> }, { h: 'Dispatch', r: (p) => nice(p.disp) }, { h: 'Status', r: (p) => <PalletFlags p={p} /> },
          { h: 'Map', r: (p) => <Btn kind="ghost" icon={MapPin} aria-label={`Show ${p.id} on map`} onClick={(e) => { e.stopPropagation(); go('map', { g: godownOf(p), sel: p.loc }); }} /> }]} />
      </Card>
    </>
  );
}
