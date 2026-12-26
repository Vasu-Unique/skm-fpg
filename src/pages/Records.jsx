import { useState } from 'react';
import { ArrowLeftRight, Boxes, CalendarClock, Download, FileSpreadsheet, Gauge, Printer } from 'lucide-react';
import { BANDS, bandOf, fmt, godownOf, godownStats, isDue, isOld, kg, mt, sumKg } from '../lib/engine.js';
import { ageOf, nice, niceTime } from '../lib/dates.js';
import { useStore } from '../lib/store.js';
import { REPORTS } from '../lib/reports.js';
import { toCsv, toExcel } from '../lib/files.js';
import { go } from '../lib/route.js';
import { Btn, Card, Columns, Field, Head, IdLink, Loc, Meter, Product, Table } from '../components/ui.jsx';
import { MoveForm, PalletFlags } from '../components/pallet.jsx';

export function Stock() {
  const s = useStore();
  const rows = Object.values(Object.groupBy(s.pallets, (p) => `${p.code}|${p.batch}`)).map((l) => ({ ...l[0], l, pd: l.map((p) => p.pd).sort()[0] })).sort((a, b) => a.code.localeCompare(b.code) || a.pd.localeCompare(b.pd));
  return <><Head title="Products & batches" sub="Live stock by batch, oldest first within each product." /><Card icon={Boxes} title={`${rows.length} active batches`} sub={`${mt(sumKg(s.pallets))} MT in stock`}><Table rows={rows} rowKey={(r) => `${r.code}|${r.batch}`} onRow={(r) => go('find', { code: r.code, batch: r.batch })} cols={[{ h: 'Product', r: (r) => <Product p={r} /> }, { h: 'Batch', r: (r) => <a className="id" href={`#/find?${new URLSearchParams({ code: r.code, batch: r.batch })}`}>{r.batch}</a> }, { h: 'Pallets', num: true, r: (r) => r.l.length }, { h: 'Partial', num: true, r: (r) => r.l.filter((p) => p.boxes < s.cfg.boxes).length }, { h: 'Boxes', num: true, r: (r) => fmt(r.l.reduce((a, p) => a + p.boxes, 0)) }, { h: 'Stock', num: true, r: (r) => `${mt(sumKg(r.l))} MT` }, { h: 'Oldest', r: (r) => `${nice(r.pd)} (${ageOf(r.pd)} d)` }, { h: 'Godowns', r: (r) => [...new Set(r.l.map(godownOf))].sort().join(', ') }, { h: 'Reserved', num: true, r: (r) => r.l.filter((p) => p.reserved).length }]} /></Card></>;
}

export function Movements() {
  const s = useStore(), [id, setId] = useState(''), p = s.pallets.find((x) => x.id === id.trim().toUpperCase());
  return <><Head title="Pallet movements" sub="Relocate a pallet and keep the full history." />
    <Card icon={ArrowLeftRight} title="Move a pallet"><div className="form"><Field label="Pallet ID" hint={p ? `${p.name}, ${p.batch}, now at ${p.loc}` : id ? 'No pallet with this ID' : 'Type or pick an ID'}><input list="ids" value={id} onChange={(e) => setId(e.target.value)} /></Field><datalist id="ids">{s.pallets.map((x) => <option key={x.id} value={x.id}>{x.batch}, {x.loc}</option>)}</datalist></div>{p && <MoveForm key={p.id} id={p.id} onDone={() => setId('')} />}</Card>
    <Card title="Movement history"><Table rows={s.moves} empty="No movements yet" page={15} cols={[{ h: 'Time', r: (m) => niceTime(m.t) }, { h: 'Pallet', r: (m) => <IdLink id={m.id} /> }, { h: 'From', r: (m) => <Loc>{m.from}</Loc> }, { h: 'To', r: (m) => <Loc>{m.to}</Loc> }, { h: 'Reason', r: (m) => m.reason }]} /></Card>
    <Card title="Transaction log" sub="Every change to stock, layout and settings"><Table rows={s.tx} page={15} cols={[{ h: 'Time', r: (t) => niceTime(t.t) }, { h: 'Type', r: (t) => t.type[0] + t.type.slice(1).toLowerCase() }, { h: 'Pallet', r: (t) => t.id }, { h: 'Detail', r: (t) => <span className="wrap">{t.detail}</span> }]} /></Card></>;
}

export function Capacity() {
  const s = useStore(), P = s.pallets;
  const cols = [{ h: 'Product', r: (p) => <Product p={p} /> }, { h: 'Pallet', r: (p) => <IdLink id={p.id} /> }, { h: 'Batch', r: (p) => p.batch }, { h: 'Location', r: (p) => <Loc>{p.loc}</Loc> }, { h: 'Weight', num: true, r: (p) => `${fmt(kg(p))} kg` }, { h: 'Age', num: true, r: (p) => `${ageOf(p.pd)} d` }, { h: 'Status', r: (p) => <PalletFlags p={p} /> }];
  return <><Head title="Capacity & aging" sub="How full each godown is, and which stock has waited longest." />
    <Card icon={Gauge} title="Godown capacity"><Table rows={s.godowns.map((g) => ({ g, x: godownStats(s, g) }))} rowKey={(r) => r.g.id} onRow={(r) => go('map', { g: r.g.id })} cols={[{ h: 'Godown', r: (r) => <b>{r.g.name}</b> }, { h: 'Used', r: (r) => <span className="meter-cell"><Meter value={r.x.util} label={`${r.g.name} used`} />{Math.round(r.x.util * 100)}%</span> }, { h: 'Capacity', num: true, r: (r) => `${fmt(r.g.capMT)} MT` }, { h: 'Occupied', num: true, r: (r) => `${mt(r.x.used)} MT` }, { h: 'Available', num: true, r: (r) => `${mt(r.x.free)} MT` }, { h: 'Pallets', num: true, r: (r) => r.x.list.length }, { h: 'Open positions', num: true, r: (r) => r.x.freeSlots }]} /></Card>
    <Card title="Stock age" sub="MT by days since production"><Columns data={BANDS.map((label, i) => { const l = P.filter((p) => bandOf(ageOf(p.pd)) === i); return { label: `${label}, ${l.length} pallets`, value: sumKg(l) / 1000, text: mt(sumKg(l)), tone: i === 4 ? 'crit' : `age${i}` }; })} /></Card>
    <Card title="Old stock to review" sub="More than 90 days since production"><Table rows={P.filter(isOld).sort((a, b) => a.pd.localeCompare(b.pd))} rowKey={(p) => p.id} cols={cols} page={10} empty="No stock is older than 90 days" /></Card>
    <Card icon={CalendarClock} title="Upcoming dispatch" sub={`Due within ${s.cfg.soonDays} days`}><Table rows={P.filter((p) => isDue(s, p)).sort((a, b) => a.disp.localeCompare(b.disp))} rowKey={(p) => p.id} cols={cols} page={10} empty="Nothing due soon" /></Card></>;
}

export function Reports() {
  const s = useStore(), [i, setI] = useState(0), [name, fn] = REPORTS[i], rows = fn(s), heads = rows.length ? Object.keys(rows[0]) : [];
  return <><Head title="Reports" sub="Preview, then export to Excel or CSV, or print." />
    <div className="report-layout"><nav className="card report-list" aria-label="Reports">{REPORTS.map(([n], k) => <button type="button" key={n} aria-current={k === i || undefined} onClick={() => setI(k)}>{n}</button>)}</nav>
      <Card className="printable" icon={FileSpreadsheet} title={name} sub={`${rows.length} rows`} actions={<><Btn kind="primary" icon={Download} disabled={!rows.length} onClick={() => toExcel(rows, name)}>Excel</Btn><Btn icon={Download} disabled={!rows.length} onClick={() => toCsv(rows, name)}>CSV</Btn><Btn icon={Printer} disabled={!rows.length} onClick={() => window.print()}>Print</Btn></>}><Table key={i} rows={rows} page={5000} empty="This report has no data yet" cols={heads.map((h) => ({ h: h.replace(/([a-z])([A-Z])/g, '$1 $2'), num: typeof rows[0][h] === 'number', r: (r) => (typeof r[h] === 'number' ? fmt(r[h], 3) : h === 'Time' ? niceTime(r[h]) : r[h] || '–') }))} /></Card></div></>;
}
