import { addDays, today } from './dates.js';
import { addPallet, suggest } from './engine.js';

export const emptyState = () => ({
  v: 2, sample: false, lastBackup: '', seq: 1,
  cfg: { boxKg: 25, boxes: 36, maxKg: 900, totalMT: 650, soonDays: 14 },
  godowns: [1, 2, 3, 4].map((i) => ({ id: `G${i}`, name: `Godown ${i}`, rows: 5, racks: 6, bays: 6, pos: 2, capMT: 162.5, blocked: [], restricted: [] })),
  pallets: [], moves: [], tx: [], dispatches: [], blends: [], rules: [], segregation: [], customers: [],
});

export function sampleState(base = emptyState()) {
  let s = { ...emptyState(), cfg: base.cfg, godowns: base.godowns, sample: true,
    rules: [{ code: 'Y1015', batches: ['B26001', 'B26002'] }, { code: 'W1020', batches: ['B26011', 'B26012'] }],
    customers: [{ cust: 'Delta Nutrition', maxAge: 60 }] };
  const t = today();
  // name, code, batch, pallets, days since production, days to dispatch, customer
  [['Egg Yolk Powder', 'Y1015', 'B26001', 34, 97, 6, 'Northline Foods'], ['Whole Egg Powder', 'W1020', 'B26011', 46, 52, null, ''],
    ['Egg White Powder', 'A1030', 'B26021', 28, 24, 11, 'Delta Nutrition'], ['Egg Yolk Powder', 'Y1015', 'B26002', 38, 41, null, ''],
    ['Whole Egg Powder', 'W1020', 'B26012', 30, 19, 3, 'Sunrise Bakery'], ['Egg White Powder', 'A1030', 'B26022', 40, 9, null, ''],
    ['Egg Yolk Powder', 'Y1015', 'B26003', 26, 5, 27, 'Northline Foods'], ['Whole Egg Powder', 'W1020', 'B26013', 18, 73, 19, 'Sunrise Bakery'],
  ].forEach(([name, code, batch, count, age, due, cust]) => {
    for (let i = 0; i < count; i++) {
      const n = { name, code, batch, pd: addDays(t, -age), boxes: i === count - 1 ? 20 : 36, boxKg: s.cfg.boxKg, disp: due == null ? '' : addDays(t, due), cust };
      const o = suggest(s, n).options[0];
      if (o) try { s = addPallet(s, n, o.loc).state; } catch { /* custom limits may not fit a sample pallet */ }
    }
  });
  s.pallets = s.pallets.map((p, i) => (p.batch === 'B26012' && i % 3 === 0 ? { ...p, reserved: true, resFor: 'Sunrise Bakery' } : p));
  return s;
}

/** Accepts current backups and those from the original single-file app. */
export function migrate(d) {
  if (!d || !Array.isArray(d.pallets) || !Array.isArray(d.godowns) || !d.cfg) throw new Error('This is not a WMS backup file');
  const e = emptyState();
  const s = { ...e, ...d, v: 2, cfg: { ...e.cfg, ...d.cfg }, godowns: d.godowns.map((g) => ({ name: `Godown ${String(g.id).slice(1)}`, ...g, ...Object.fromEntries(['blocked', 'restricted'].map((k) => [k, (g[k] || []).filter((l) => l.startsWith(`${g.id}-`))])) })) };
  for (const k of ['moves', 'tx', 'dispatches', 'blends', 'rules', 'segregation', 'customers']) if (!Array.isArray(s[k])) s[k] = [];
  const ids = new Set(), locs = new Set();
  for (const p of s.pallets) {
    if (!p.id || !p.loc || !p.code || !p.batch || !p.pd || !(p.boxes > 0) || !(p.boxKg > 0)) throw new Error('The backup contains an incomplete pallet');
    if (!s.godowns.some((g) => p.loc.startsWith(`${g.id}-`))) throw new Error(`${p.id} has an unknown location`);
    if (ids.has(p.id) || locs.has(p.loc)) throw new Error(`The backup has a duplicate pallet ID or location (${p.id})`);
    ids.add(p.id); locs.add(p.loc);
  }
  s.pallets = s.pallets.map((p) => ({ name: '', disp: '', cust: '', ord: '', inst: '', rem: '', added: p.pd, reserved: false, resFor: '', ...p }));
  return s;
}
