import { CalendarClock, MapPin, Truck, Warehouse } from 'lucide-react';
import { BANDS, bandOf, fmt, godownStats, isDue, isOld, kg, level, mt, sumKg } from '../lib/engine.js';
import { ageOf, daysUntil, nice } from '../lib/dates.js';
import { useStore } from '../lib/store.js';
import { go } from '../lib/route.js';
import { Bars, Btn, Card, Columns, Head, IdLink, Loc, Meter, Pill, Product, Table } from '../components/ui.jsx';
import { PalletFlags } from '../components/pallet.jsx';

const Contours = () => <svg className="contours" viewBox="0 0 600 320" aria-hidden preserveAspectRatio="xMaxYMid slice">{[1, .84, .68, .53, .38, .24].map((k) => <path key={k} vectorEffect="non-scaling-stroke" transform={`translate(${400 - 400 * k} ${140 - 140 * k}) scale(${k})`} d="M180 120C190 20 300-40 420-30s230 60 210 170-110 160-220 150-130-40-180-60-60-40-50-110z" />)}</svg>;
const bucket = (list, key) => Object.values(Object.groupBy(list, key));

export default function Overview() {
  const s = useStore(), P = s.pallets, used = sumKg(P), cap = s.cfg.totalMT * 1000;
  const due = P.filter((p) => isDue(s, p)).sort((a, b) => a.disp.localeCompare(b.disp));
  const overdue = due.filter((p) => daysUntil(p.disp) < 0).length;
  const full = P.filter((p) => p.boxes >= s.cfg.boxes).length;
  const review = [...due, ...P.filter((p) => isOld(p) && !isDue(s, p))];
  const next = due[0];
  const facts = [['Available', `${mt(cap - used)} MT`], ['Pallets', P.length], ['Full pallets', full], ['Partial pallets', P.length - full], ['Boxes', fmt(P.reduce((a, p) => a + p.boxes, 0))], ['Products', new Set(P.map((p) => p.code)).size], ['Active batches', new Set(P.map((p) => `${p.code}|${p.batch}`)).size], ['Dispatch-ready', P.filter((p) => p.reserved || isDue(s, p)).length]];
  const stock = (key, label, note) => bucket(P, key).map((l) => ({ label: label(l[0]), note: note?.(l[0]), value: sumKg(l) / 1000, text: mt(sumKg(l)) })).sort((a, b) => b.value - a.value);
  const batches = stock((p) => `${p.code}|${p.batch}`, (p) => p.batch, (p) => p.code);
  const aging = BANDS.map((label, i) => { const v = sumKg(P.filter((p) => bandOf(ageOf(p.pd)) === i)); return { label, value: v / 1000, text: mt(v), tone: i === 4 ? 'crit' : `age${i}` }; });
  const when = [['Overdue', (d) => d < 0, 'crit'], ['0–7 days', (d) => d >= 0 && d <= 7, 'warn'], ['8–14 days', (d) => d > 7 && d <= 14], ['Over 14 days', (d) => d > 14], ['No date', null, 'mute']]
    .map(([label, f, tone]) => ({ label, tone, value: P.filter((p) => (f ? p.disp && f(daysUntil(p.disp)) : !p.disp)).length }));
  return (
    <>
      <Head title="Warehouse overview" sub={`Finished-goods stock across ${s.godowns.length} godowns, ${nice(new Date().toLocaleDateString('en-CA'))}.`} />
      <section className="hero"><Contours />
        <div><p className="live"><span><Truck size={17} /></span><span><CalendarClock size={17} /></span>Dispatch outlook</p>
          <h2>{due.length ? `${due.length} pallets leave within ${s.cfg.soonDays} days` : 'No dispatch due soon'}</h2>
          <p>{due.length ? `${mt(sumKg(due))} MT to load${overdue ? `, ${overdue} already overdue` : ''}. First out is ${next.batch}${next.cust ? ` for ${next.cust}` : ''} on ${nice(next.disp)}.` : 'Pallets with a dispatch date will show up here as the day gets closer.'}</p>
          {next && <Btn kind="primary" icon={Truck} onClick={() => go('dispatch', { code: next.code, batch: next.batch, cust: next.cust, date: next.disp })}>Plan first dispatch</Btn>}</div>
        {next && <button type="button" className="pin" onClick={() => go('map', { g: next.loc.split('-')[0], sel: next.loc })}><i /><span><MapPin size={15} /><b>{next.id}</b>{next.loc}</span></button>}
      </section>

      <Card className="stockline"><div className="occupied"><p>Occupied</p><strong>{mt(used)} <small>of {fmt(s.cfg.totalMT)} MT</small></strong><Meter value={used / cap} label="Combined capacity used" /><small>{Math.round((used / cap) * 100)}% of combined capacity</small></div><dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></Card>

      <div className="godowns">{s.godowns.map((g) => { const x = godownStats(s, g), l = level(x.util); return (
        <button type="button" key={g.id} className="card" onClick={() => go('map', { g: g.id })}><span className="row"><span className="tile"><Warehouse size={18} /></span><b>{g.name}</b></span>
          <span className="row"><strong>{Math.round(x.util * 100)}%</strong><Pill tone={l}>{l === 'ok' ? 'Space available' : l === 'warn' ? 'Filling up' : 'Near full'}</Pill></span><Meter value={x.util} label={`${g.name} used`} /><small>{mt(x.used)} of {fmt(g.capMT)} MT used</small><small>{mt(x.free)} MT free, {x.list.length} pallets</small></button>); })}</div>

      <Card icon={CalendarClock} title="Priority list" sub="Due soon or older than 90 days, earliest dispatch first"><Table rows={review} rowKey={(p) => p.id} page={8} empty="Nothing needs attention" cols={[{ h: 'Product', r: (p) => <Product p={p} /> }, { h: 'Pallet', r: (p) => <IdLink id={p.id} /> }, { h: 'Batch', r: (p) => p.batch }, { h: 'Location', r: (p) => <Loc>{p.loc}</Loc> }, { h: 'Weight', num: true, r: (p) => `${fmt(kg(p))} kg` }, { h: 'Dispatch', r: (p) => nice(p.disp) }, { h: 'Status', r: (p) => <PalletFlags p={p} /> }]} /></Card>

      <div className="charts">
        <div className="stack">
        <Card title="Stock by product" sub="MT"><Bars data={stock((p) => p.code, (p) => p.name, (p) => p.code)} /></Card>
        <Card title="Godown utilization" sub="Percent of each godown’s capacity"><Bars max={100} unit="%" data={s.godowns.map((g) => { const u = godownStats(s, g).util; return { label: g.name, value: Math.min(100, u * 100), text: Math.round(u * 100), tone: level(u) }; })} /></Card>
        </div>
        <Card title="Stock by batch" sub={batches.length > 8 ? 'MT, eight largest' : 'MT'}><Bars data={batches.slice(0, 8)} /></Card>
        <Card title="Stock age" sub="MT by days since production"><Columns data={aging} /></Card>
        <Card title="Dispatch timing" sub="Pallets by days to dispatch"><Columns data={when} /></Card>
      </div>
    </>
  );
}
