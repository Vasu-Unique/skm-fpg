import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Hand, MousePointer2, TriangleAlert } from 'lucide-react';
import { fmt, godownStats, kg, locOf, mt, occupancy, parseLoc, toggleSlot } from '../lib/engine.js';
import { ageOf, nice } from '../lib/dates.js';
import { useStore } from '../lib/store.js';
import { go } from '../lib/route.js';
import { Btn, cx, Empty, Field, Head, Loc, Meter, Swatch, useUI } from '../components/ui.jsx';
import { PalletFlags } from '../components/pallet.jsx';

const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1);
const LEGEND = [['free', 'Available'], ['full', 'Occupied'], ['held', 'Reserved'], ['blocked', 'Blocked'], ['restricted', 'Restricted'], ['sel', 'Selected or matching']];

export default function GodownMap({ q }) {
  const s = useStore(), ui = useUI(), grid = useRef();
  const g = s.godowns.find((x) => x.id === q.g) || s.godowns[0], x = godownStats(s, g), sel = q.sel && parseLoc(q.sel)?.g === g.id ? q.sel : '';
  const [text, setText] = useState(''), [zoom, setZoom] = useState(() => (typeof window !== 'undefined' && window.innerWidth <= 600 ? 20 : 26)), [mode, setMode] = useState('look');
  const occ = useMemo(() => occupancy(s), [s]);
  const match = useMemo(() => { const t = text.trim().toLowerCase(); return new Set(t ? s.pallets.filter((p) => [p.id, p.name, p.code, p.batch].some((v) => v.toLowerCase().includes(t))).map((p) => p.loc) : []); }, [text, s.pallets]);
  useEffect(() => { if (sel) grid.current?.querySelector(`[data-loc="${sel}"]`)?.scrollIntoView({ block: 'center', inline: 'center' }); }, [sel]);
  const blocked = new Set(g.blocked), restricted = new Set(g.restricted), pallet = occ.get(sel);
  const click = (loc) => (mode === 'look' ? go('map', { g: g.id, sel: loc }) : ui.act((st) => toggleSlot(st, loc, mode), `Change ${loc}`, `${loc} updated`));
  const elsewhere = s.godowns.filter((o) => o.id !== g.id).map((o) => [o, [...match].filter((l) => l.startsWith(`${o.id}-`)).length]).filter(([, n]) => n);
  return (
    <>
      <Head title={g.name} sub={`${x.list.length} pallets, ${mt(x.used)} of ${fmt(g.capMT)} MT used, ${x.freeSlots} open positions.`}>
        <div className="tabs" role="tablist" aria-label="Godown">{s.godowns.map((o) => <button type="button" role="tab" aria-selected={o.id === g.id} key={o.id} onClick={() => go('map', { g: o.id })}>{o.id}</button>)}</div></Head>
      <div className="map-tools">
        <Field label="Highlight product, batch or pallet"><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="For example B26001" /></Field>
        <Field label="Zoom"><input type="range" min="16" max="48" value={zoom} onChange={(e) => setZoom(+e.target.value)} /></Field>
        <div className="field"><span>Click to</span><div className="tabs">{[['look', 'Inspect', MousePointer2], ['blocked', 'Block', Ban], ['restricted', 'Restrict', Hand]].map(([k, l, I]) => <button type="button" key={k} aria-pressed={mode === k} onClick={() => setMode(k)}><I size={15} aria-hidden />{l}</button>)}</div></div>
      </div>
      {text && <p className="muted">{[...match].filter((l) => l.startsWith(`${g.id}-`)).length} matches here{elsewhere.map(([o, n]) => <span key={o.id}>, <button type="button" className="textlink" onClick={() => go('map', { g: o.id })}>{n} in {o.name}</button></span>)}</p>}
      <div className="map-layout">
        <div className="card map-card"><ul className="legend">{LEGEND.map(([k, l]) => <li key={k}><i className={cx('cell', k)} />{l}</li>)}</ul>
          <div className="map" ref={grid} style={{ '--z': `${zoom}px` }}>{upTo(g.rows).map((r) => <section key={r}><h3>Row {r}</h3><div className="racks">{upTo(g.racks).map((k) => <div className="rack" key={k}><small>Rack {k}</small><div>{upTo(g.bays).map((b) => <div className="bay" key={b}>{upTo(g.pos).reverse().map((p) => {
            const loc = locOf(g.id, r, k, b, p), o = occ.get(loc), kind = blocked.has(loc) ? 'blocked' : o ? (o.reserved ? 'held' : 'full') : restricted.has(loc) ? 'restricted' : 'free', name = LEGEND.find((l) => l[0] === kind)[1];
            return <button type="button" key={p} data-loc={loc} className={cx('cell', kind, (loc === sel || match.has(loc)) && 'sel')} aria-pressed={loc === sel} aria-label={`${loc}, ${name}${o ? `, ${o.id} ${o.code} ${o.batch}` : ''}`} title={`${loc}\n${o ? `${o.id}, ${o.code} ${o.batch}` : name}`} onClick={() => click(loc)} />; })}</div>)}</div></div>)}</div></section>)}</div></div>
        <aside className="card map-detail" aria-live="polite">{!sel ? <Empty title="Select a position">Click any cell to see what is stored there.</Empty> : pallet ? <>
          <div className="sheet-top"><Swatch name={pallet.name} code={pallet.code} /><div><b>{pallet.id}</b><small>{pallet.name}, {pallet.code}</small></div></div><Loc>{sel}</Loc><PalletFlags p={pallet} />
          <dl>{[['Batch', pallet.batch], ['Produced', nice(pallet.pd)], ['Boxes', pallet.boxes], ['Weight', `${fmt(kg(pallet))} kg`], ['Dispatch', nice(pallet.disp)], ['Stored for', ((d) => `${d} day${d === 1 ? '' : 's'}`)(ageOf(pallet.added.slice(0, 10)))]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><Btn kind="primary" onClick={() => ui.open(pallet.id)}>Open pallet</Btn></>
          : <><Loc>{sel}</Loc><p>{blocked.has(sel) ? 'Blocked. Nothing can be stored here.' : restricted.has(sel) ? <span className="inline-note"><TriangleAlert size={15} aria-hidden /><span>Restricted. Never suggested automatically, but a pallet can be moved here by hand.</span></span> : 'Available.'}</p></>}
          <div className="map-util"><small>{Math.round(x.util * 100)}% of capacity used</small><Meter value={x.util} label="Capacity used" /></div></aside>
      </div>
    </>
  );
}
