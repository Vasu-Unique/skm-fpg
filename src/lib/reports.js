import { ageOf } from './dates.js';
import { BANDS, bandOf, godownStats, kg, occupancy, slots, sumKg } from './engine.js';

const r2 = (n) => Math.round(n * 1000) / 1000;
const group = (list, key, fn) => Object.values(Object.groupBy(list, key)).map(fn);
const boxes = (l) => l.reduce((a, p) => a + p.boxes, 0);
const totals = (l) => ({ Pallets: l.length, Boxes: boxes(l), StockMT: r2(sumKg(l) / 1000) });

export const register = (list) => list.map((p) => ({ PalletID: p.id, Product: p.name, Code: p.code, Batch: p.batch, ProductionDate: p.pd, Boxes: p.boxes, BoxKg: p.boxKg, WeightKg: kg(p), Location: p.loc, DispatchDate: p.disp, Customer: p.cust, Order: p.ord, ReservedFor: p.reserved ? p.resFor || 'Yes' : '', Instructions: p.inst, Remarks: p.rem }));
const locations = (s) => {
  const occ = occupancy(s);
  return s.godowns.flatMap((g) => [...slots(g)].map(({ loc }) => {
    const p = occ.get(loc);
    return { Location: loc, Godown: g.id, Status: g.blocked.includes(loc) ? 'Blocked' : p ? (p.reserved ? 'Reserved' : 'Occupied') : g.restricted.includes(loc) ? 'Restricted' : 'Available', PalletID: p?.id || '', Code: p?.code || '', Batch: p?.batch || '' };
  }));
};
export const REPORTS = [
  ['Complete FG pallet register', (s) => register(s.pallets)],
  ['Product-wise stock', (s) => group(s.pallets, (p) => p.code, (l) => ({ Code: l[0].code, Product: l[0].name, ...totals(l) }))],
  ['Batch-wise stock', (s) => group(s.pallets, (p) => `${p.code}|${p.batch}`, (l) => ({ Code: l[0].code, Product: l[0].name, Batch: l[0].batch, ...totals(l), OldestProduction: l.map((p) => p.pd).sort()[0] }))],
  ['Godown-wise stock', (s) => s.godowns.map((g) => ({ Godown: g.id, Name: g.name, ...totals(godownStats(s, g).list) }))],
  ['Pallet location register', locations],
  ['Available storage locations', (s) => locations(s).filter((r) => r.Status === 'Available').map(({ Location, Godown }) => ({ Location, Godown }))],
  ['Dispatch report', (s) => s.dispatches.map((d) => ({ Date: d.date, Customer: d.cust, Code: d.code || '', Pallet: d.pallet, Batch: d.batch, Location: d.loc, Boxes: d.boxes, Kg: d.kg }))],
  ['Blending batch report', (s) => s.blends.map((b) => ({ Date: b.date, Code: b.code, QtyMT: b.qty, Batches: b.combo, Pallets: b.pallets, Specification: b.spec }))],
  ['Pallet movement history', (s) => s.moves.map((m) => ({ Time: m.t, Pallet: m.id, From: m.from, To: m.to, Reason: m.reason }))],
  ['Stock aging report', (s) => s.pallets.map((p) => ({ PalletID: p.id, Code: p.code, Batch: p.batch, ProductionDate: p.pd, AgeDays: ageOf(p.pd), Band: BANDS[bandOf(ageOf(p.pd))], WeightKg: kg(p), Location: p.loc })).sort((a, b) => b.AgeDays - a.AgeDays)],
  ['Capacity utilization report', (s) => s.godowns.map((g) => { const x = godownStats(s, g); return { Godown: g.id, CapacityMT: g.capMT, OccupiedMT: r2(x.used / 1000), AvailableMT: r2(x.free / 1000), FreePositions: x.freeSlots, UtilizationPct: Math.round(x.util * 1000) / 10 }; })],
  ['Transaction log', (s) => s.tx.map((t) => ({ Time: t.t, Type: t.type, Pallet: t.id, Detail: t.detail }))],
];
