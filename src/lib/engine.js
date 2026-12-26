// Pure warehouse rules. Every function takes the state and returns new data;
// nothing here touches React or storage, so a server can reuse it unchanged.
import { ageOf, daysUntil, today } from './dates.js';

const p2 = (n) => String(n).padStart(2, '0');
export const locOf = (g, r, k, b, p) => `${g}-R${p2(r)}-RK${p2(k)}-B${p2(b)}-P${p2(p)}`;
export function parseLoc(loc) {
  const m = String(loc).match(/^(G\d+)-R(\d+)-RK(\d+)-B(\d+)-P(\d+)$/);
  return m && { g: m[1], r: +m[2], k: +m[3], b: +m[4], p: +m[5] };
}
export const kg = (p) => p.boxes * p.boxKg;
export const sumKg = (list) => list.reduce((a, p) => a + kg(p), 0);
export const godownOf = (p) => p.loc.split('-')[0];
export const fmt = (n, d = 2) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: d });
export const mt = (kilos) => fmt(kilos / 1000);
export const norm = (s) => String(s ?? '').trim().toUpperCase();
const same = (a, b) => norm(a) === norm(b);

export const occupancy = (s) => new Map(s.pallets.map((p) => [p.loc, p]));
export function* slots(g) {
  for (let r = 1; r <= g.rows; r++)
    for (let k = 1; k <= g.racks; k++)
      for (let b = 1; b <= g.bays; b++)
        for (let p = 1; p <= g.pos; p++) yield { r, k, b, p, loc: locOf(g.id, r, k, b, p) };
}
export function godownStats(s, g) {
  const list = s.pallets.filter((p) => godownOf(p) === g.id);
  const used = sumKg(list), cap = g.capMT * 1000;
  const total = g.rows * g.racks * g.bays * g.pos;
  return { list, used, cap, free: cap - used, util: used / cap, total, freeSlots: total - g.blocked.length - list.length };
}
export const level = (u) => (u < 0.7 ? 'ok' : u < 0.9 ? 'warn' : 'crit');

const tx = (s, type, id, detail) => [{ t: new Date().toISOString(), type, id, detail }, ...s.tx].slice(0, 5000);

/* ---------- placement rules ---------- */
const allowedGodowns = (s, code) => s.segregation.find((r) => same(r.code, code))?.godowns;

/** Why this pallet cannot stand at `loc`, or null when it can. */
export function placementError(s, pallet, loc) {
  const x = parseLoc(loc), g = x && s.godowns.find((q) => q.id === x.g);
  if (!g || x.r < 1 || x.k < 1 || x.b < 1 || x.p < 1 || x.r > g.rows || x.k > g.racks || x.b > g.bays || x.p > g.pos)
    return `${loc} does not exist in the godown layout`;
  if (g.blocked.includes(loc)) return `${loc} is blocked`;
  const others = s.pallets.filter((p) => p.id !== pallet.id);
  const occ = new Map(others.map((p) => [p.loc, p]));
  if (occ.has(loc)) return `${loc} is already occupied by ${occ.get(loc).id}`;
  if (x.p > 1) {
    const below = locOf(x.g, x.r, x.k, x.b, x.p - 1);
    if (!occ.has(below) && !g.blocked.includes(below)) return `${below} underneath is empty, so nothing can be stacked at ${loc}`;
  }
  const allow = allowedGodowns(s, pallet.code);
  if (allow && !allow.includes(g.id)) return `${pallet.code} may only be stored in ${allow.join(', ')}`;
  if (sumKg(others.filter((p) => godownOf(p) === g.id)) + kg(pallet) > g.capMT * 1000) return `${g.id} would exceed its ${g.capMT} MT capacity`;
  if (sumKg(others) + kg(pallet) > s.cfg.totalMT * 1000) return `The combined ${s.cfg.totalMT} MT capacity would be exceeded`;
  return null;
}

export const compatible = (s, code, a, b) => s.rules.some((r) => same(r.code, code) && r.batches.includes(a) && r.batches.includes(b));

/** Ranked free locations for a pallet, each with the points behind its score. */
export function suggest(s, n) {
  const others = s.pallets.filter((p) => p.id !== n.id);
  const weight = kg(n);
  if (sumKg(others) + weight > s.cfg.totalMT * 1000) return { options: [], error: `The combined ${s.cfg.totalMT} MT capacity would be exceeded.` };
  const occ = new Map(others.map((p) => [p.loc, p]));
  const allow = allowedGodowns(s, n.code);
  const due = n.disp ? daysUntil(n.disp) : null;
  const soon = due != null && due <= s.cfg.soonDays;
  const options = [];
  for (const g of s.godowns) {
    if (allow && !allow.includes(g.id)) continue;
    const here = others.filter((p) => godownOf(p) === g.id).map((p) => ({ p, x: parseLoc(p.loc) }));
    const used = sumKg(here.map((h) => h.p));
    if (used + weight > g.capMT * 1000) continue;
    const util = used / (g.capMT * 1000);
    const blocked = new Set(g.blocked), restricted = new Set(g.restricted);
    const prod = here.filter((h) => h.p.code === n.code);
    const batch = prod.filter((h) => h.p.batch === n.batch);
    const other = prod.filter((h) => h.p.batch !== n.batch);
    const blend = other.filter((h) => compatible(s, n.code, n.batch, h.p.batch));
    const foreign = new Set(here.filter((h) => h.p.code !== n.code).map((h) => `${h.x.r}/${h.x.k}`));
    for (const q of slots(g)) {
      if (occ.has(q.loc) || blocked.has(q.loc) || restricted.has(q.loc)) continue;
      let under = null;
      if (q.p > 1) {
        const below = locOf(g.id, q.r, q.k, q.b, q.p - 1);
        under = occ.get(below);
        if (!under && !blocked.has(below)) continue;
      }
      const near = (list) => list.reduce((m, h) => Math.min(m, Math.abs(h.x.r - q.r) * 4 + Math.abs(h.x.k - q.k) * 2 + Math.abs(h.x.b - q.b)), Infinity);
      const factors = [];
      const add = (label, points, text) => factors.push({ label, points, text });
      if (batch.length) {
        const d = near(batch);
        add('Batch grouping', 100 - Math.min(d, 70), `${batch.length} pallet${batch.length > 1 ? 's' : ''} of ${n.code} ${n.batch} already in ${g.id}, ${d <= 1 ? 'right beside this position' : `nearest about ${d} steps away`}`);
      }
      if (other.length) add('Product grouping', 15 - Math.min(near(other), 12), `Other ${n.code} batches are stored in ${g.id}`);
      if (blend.length) add('Blending', 25 - Math.min(near(blend), 20), `Close to ${[...new Set(blend.map((h) => h.p.batch))].join(', ')}, approved for blending with ${n.batch}`);
      const effort = (q.r - 1) * 3 + (q.b - 1) + (q.k - 1) * 0.5;
      if (soon) add('Forklift access', 60 - effort * 3, `Dispatch ${due < 0 ? 'is overdue' : `in ${due} day${due === 1 ? '' : 's'}`}, so an easy-to-reach position is preferred`);
      else if (due == null) add('Forklift access', effort * 0.05, 'No dispatch date, so front positions are kept free for urgent stock');
      if (foreign.has(`${q.r}/${q.k}`)) add('Segregation', -12, 'This rack already holds another product');
      if (under) {
        const buries = under.disp && (!n.disp || under.disp < n.disp);
        const twin = under.code === n.code && under.batch === n.batch;
        if (buries) add('Handling', -25, `Would sit on ${under.id}, which leaves earlier`);
        else add('Handling', twin ? 2 : -2, twin ? `Stacks on ${under.id}, the same batch` : `Stacked on ${under.id}`);
      }
      add('Balance', 40 * (1 - util), `${g.id} is ${Math.round(util * 100)}% full`);
      options.push({ loc: q.loc, ...q, g: g.id, score: factors.reduce((a, x) => a + x.points, 0), factors });
    }
  }
  options.sort((a, b) => b.score - a.score || a.loc.localeCompare(b.loc));
  return { options, error: options.length ? null : 'No free position has enough capacity. Check capacity, blocked positions and segregation rules in Settings.' };
}

/* ---------- pallets ---------- */
export function palletError(s, n) {
  if (!n.name) return 'Product name is required';
  if (!n.code) return 'Product code is required';
  if (!n.batch) return 'Batch number is required';
  if (!n.pd) return 'Production date is required';
  if (n.pd > today()) return 'Production date is in the future';
  if (!(n.boxes > 0) || !Number.isInteger(n.boxes)) return 'Boxes must be a whole number above zero';
  if (!(n.boxKg > 0)) return 'Box weight must be above zero';
  if (kg(n) > s.cfg.maxKg) return `${fmt(kg(n))} kg is over the ${fmt(s.cfg.maxKg)} kg pallet limit`;
  return null;
}
const must = (err) => { if (err) throw new Error(err); };
const cleanPallet = (n) => ({
  name: String(n.name ?? '').trim(), code: norm(n.code), batch: norm(n.batch), pd: n.pd, boxes: Number(n.boxes), boxKg: Number(n.boxKg),
  disp: n.disp || '', cust: (n.cust || '').trim(), ord: (n.ord || '').trim(), inst: (n.inst || '').trim(), rem: (n.rem || '').trim(),
});
export function nextId(s) {
  const ids = new Set(s.pallets.map((p) => p.id));
  let seq = s.seq;
  while (ids.has(`PLT${String(seq).padStart(4, '0')}`)) seq++;
  return { id: `PLT${String(seq).padStart(4, '0')}`, seq: seq + 1 };
}
export function addPallet(s, input, loc, wantedId) {
  const n = cleanPallet(input);
  must(palletError(s, n));
  const made = nextId(s), id = norm(wantedId) || made.id;
  if (s.pallets.some((p) => p.id === id)) throw new Error(`Pallet ID ${id} already exists`);
  must(placementError(s, { ...n, id }, loc));
  const pallet = { id, ...n, loc, added: new Date().toISOString(), reserved: false, resFor: '' };
  return { state: { ...s, seq: wantedId ? s.seq : made.seq, pallets: [...s.pallets, pallet], tx: tx(s, 'ALLOCATE', id, `${n.code}/${n.batch}, ${n.boxes} boxes → ${loc}`) }, pallet };
}
export function editPallet(s, id, input) {
  const old = s.pallets.find((p) => p.id === id);
  if (!old) throw new Error(`${id} is no longer in stock`);
  const next = { ...old, ...cleanPallet(input) };
  must(palletError(s, next));
  must(placementError(s, next, old.loc));
  const changed = Object.keys(next).filter((k) => next[k] !== old[k]);
  if (!changed.length) return s;
  return { ...s, pallets: s.pallets.map((p) => (p.id === id ? next : p)), tx: tx(s, 'EDIT', id, changed.map((k) => `${k}: ${old[k] || '–'} → ${next[k] || '–'}`).join('; ')) };
}
export function deletePallets(s, ids, reason) {
  let log = s;
  s.pallets.filter((p) => ids.includes(p.id)).forEach((p) => { log = { ...log, tx: tx(log, 'DELETE', p.id, `${p.code}/${p.batch}, ${p.boxes} boxes at ${p.loc} (${reason})`) }; });
  return { ...log, pallets: s.pallets.filter((p) => !ids.includes(p.id)) };
}
/** Pallets stacked above `loc`, which must be lifted off first. */
export function above(s, loc) {
  const x = parseLoc(loc);
  return s.pallets.filter((p) => { const y = parseLoc(p.loc); return y.g === x.g && y.r === x.r && y.k === x.k && y.b === x.b && y.p > x.p; });
}
export function movePallet(s, id, to, reason) {
  const p = s.pallets.find((q) => q.id === id);
  if (!p) throw new Error('Pallet not found');
  if (!reason?.trim()) throw new Error('A movement reason is required');
  if (p.loc === to) throw new Error(`${id} is already at ${to}`);
  const top = above(s, p.loc);
  if (top.length) throw new Error(`Move ${top.map((q) => q.id).join(', ')} off the top of ${id} first`);
  must(placementError(s, p, to));
  return { ...s, pallets: s.pallets.map((q) => (q.id === id ? { ...q, loc: to } : q)),
    moves: [{ t: new Date().toISOString(), id, from: p.loc, to, reason: reason.trim() }, ...s.moves],
    tx: tx(s, 'MOVE', id, `${p.loc} → ${to} (${reason.trim()})`) };
}
export function setReserved(s, ids, cust) {
  const clash = s.pallets.find((p) => cust && ids.includes(p.id) && p.reserved && !same(p.resFor, cust));
  if (clash) throw new Error(`${clash.id} is already reserved for ${clash.resFor}`);
  return { ...s, pallets: s.pallets.map((p) => (ids.includes(p.id) ? { ...p, reserved: !!cust, resFor: cust || '' } : p)),
    tx: tx(s, cust ? 'RESERVE' : 'RELEASE', ids.length === 1 ? ids[0] : `${ids.length} pallets`, `${ids.join(', ')}${cust ? ` for ${cust}` : ''}`) };
}

/* ---------- retrieval ---------- */
const step = (a, b) => (a.g !== b.g ? 40 + a.r * 4 + b.r * 4 : Math.abs(a.r - b.r) * 4 + Math.abs(a.k - b.k) * 2 + Math.abs(a.b - b.b));
export function travel(locs) {
  const xs = locs.map(parseLoc);
  return xs.reduce((t, x, i) => (i ? t + step(xs[i - 1], x) : 0), 0);
}
/** Godown by godown, row by row, sweeping back and forth; upper pallets come off first. */
export function sequence(items, locOfItem) {
  const order = (snake) => [...items].sort((i, j) => {
    const a = parseLoc(locOfItem(i)), b = parseLoc(locOfItem(j));
    const dir = snake && a.r % 2 === 0 ? -1 : 1;
    return a.g.localeCompare(b.g) || a.r - b.r || dir * (a.k - b.k || a.b - b.b) || b.p - a.p;
  });
  const [x, y] = [order(true), order(false)];
  return travel(x.map(locOfItem)) <= travel(y.map(locOfItem)) ? x : y;
}
const boxesFor = (need, boxKg) => Math.ceil(Math.round((need / boxKg) * 1e6) / 1e6);
function take(pool, need) {
  let rem = need;
  const picks = [];
  for (const p of pool) {
    if (rem <= 1e-6) break;
    const boxes = Math.min(p.boxes, boxesFor(rem, p.boxKg));
    picks.push({ id: p.id, boxes, of: p.boxes, boxKg: p.boxKg, batch: p.batch, loc: p.loc, pd: p.pd, cust: p.cust });
    rem -= boxes * p.boxKg;
  }
  return { picks, short: Math.max(0, rem) };
}
const fifo = (a, b) => a.pd.localeCompare(b.pd) || a.id.localeCompare(b.id);
const lifts = (s, picks) => {
  const ids = new Set(picks.map((x) => x.id));
  return [...new Set(picks.flatMap((x) => above(s, x.loc)).filter((p) => !ids.has(p.id)).map((p) => p.id))];
};

export function planDispatch(s, q) {
  const code = norm(q.code), batches = q.batches || [];
  const needKg = q.unit === 'MT' ? q.qty * 1000 : q.qty * s.cfg.boxKg;
  const maxAge = s.customers.find((c) => same(c.cust, q.cust))?.maxAge;
  const stock = s.pallets.filter((p) => p.code === code && (!batches.length || batches.includes(p.batch)));
  const held = stock.filter((p) => p.reserved && !same(p.resFor, q.cust));
  const old = stock.filter((p) => !held.includes(p) && maxAge && ageOf(p.pd, q.date) > maxAge);
  const pool = stock.filter((p) => !held.includes(p) && !old.includes(p)).sort((a, b) => (b.reserved ? 1 : 0) - (a.reserved ? 1 : 0) || fifo(a, b));
  const { picks, short } = take(pool, needKg);
  const route = sequence(picks, (x) => x.loc);
  const selected = picks.reduce((a, x) => a + x.boxes * x.boxKg, 0);
  return { ...q, code, picks: route, short, selected, remaining: sumKg(s.pallets.filter((p) => p.code === code)) - selected,
    held: held.length, tooOld: old.length, maxAge, lifts: lifts(s, picks), steps: travel(route.map((x) => x.loc)), stepsUnsorted: travel(picks.map((x) => x.loc)) };
}
export function confirmDispatch(s, plan) {
  let next = s;
  const by = new Map(s.pallets.map((p) => [p.id, p]));
  for (const x of plan.picks) {
    const p = by.get(x.id);
    if (!p || p.loc !== x.loc || p.boxes !== x.of || p.batch !== x.batch || p.code !== plan.code || (p.reserved && !same(p.resFor, plan.cust))) throw new Error(`${x.id} changed since this plan was made. Find pallets again.`);
    const left = p.boxes - x.boxes;
    next = { ...next,
      dispatches: [{ date: plan.date, cust: plan.cust, code: p.code, pallet: p.id, batch: p.batch, loc: p.loc, boxes: x.boxes, kg: x.boxes * p.boxKg }, ...next.dispatches],
      tx: tx(next, 'DISPATCH', p.id, `${x.boxes} of ${p.boxes} boxes to ${plan.cust}`),
      pallets: left > 0 ? next.pallets.map((q) => (q.id === p.id ? { ...q, boxes: left, reserved: false, resFor: '' } : q)) : next.pallets.filter((q) => q.id !== p.id) };
  }
  return next;
}

/* ---------- blending ---------- */
export function planBlend(s, q) {
  const code = norm(q.code), need = q.qty * 1000, asked = q.batches || [];
  const pool = s.pallets.filter((p) => p.code === code && !p.reserved && (!asked.length || asked.includes(p.batch)));
  const rules = s.rules.filter((r) => same(r.code, code));
  const batches = [...new Set(pool.map((p) => p.batch))].sort().map((b) => {
    const list = pool.filter((p) => p.batch === b).sort(fifo);
    return { batch: b, kg: sumKg(list), list, godowns: [...new Set(list.map(godownOf))].sort(), pd: list[0].pd, approved: rules.some((r) => r.batches.includes(b)) };
  });
  const by = new Map(batches.map((b) => [b.batch, b]));
  const combos = rules.filter((r) => asked.every((b) => r.batches.includes(b)))
    .map((r) => { const bs = r.batches.filter((b) => by.has(b)); return { batches: bs, kg: bs.reduce((a, b) => a + by.get(b).kg, 0), spec: r.spec }; })
    .filter((c) => c.batches.length > 1 && asked.every((b) => c.batches.includes(b)) && c.kg + 1e-6 >= need)
    .sort((a, b) => a.batches.length - b.batches.length || by.get(a.batches[0]).pd.localeCompare(by.get(b.batches[0]).pd));
  const combo = combos[0] || null;
  // Draw from every batch in proportion to its stock, so the result is a real blend.
  const picks = combo ? combo.batches.flatMap((b) => take(by.get(b).list, (need * by.get(b).kg) / combo.kg).picks) : [];
  return { ...q, code, batches, combo, hasRules: rules.length > 0, picks: sequence(picks, (x) => x.loc), lifts: lifts(s, picks) };
}
export function saveBlend(s, plan, reserve) {
  const ids = plan.picks.map((x) => x.id);
  const base = reserve ? setReserved(s, ids, 'Blending') : s;
  return { ...base, blends: [{ date: today(), code: plan.code, qty: plan.qty, spec: plan.spec || plan.combo.spec || '', combo: plan.combo.batches.join(' + '), pallets: plan.picks.map((x) => `${x.id}@${x.loc} (${x.boxes})`).join('; ') }, ...base.blends],
    tx: tx(base, 'BLEND', '–', `${plan.code} ${plan.combo.batches.join(' + ')}, ${plan.qty} MT`) };
}

/* ---------- bulk import ---------- */
export function importRows(s, rows) {
  let state = s;
  const results = rows.map((r, i) => {
    try {
      if (r.pd === null) throw new Error('Production date is unreadable (use YYYY-MM-DD or DD-MM-YYYY)');
      if (r.disp === null) throw new Error('Dispatch date is unreadable');
      const n = { ...cleanPallet(r), id: norm(r.id) };
      must(palletError(state, n));
      let loc = norm(r.loc);
      if (!loc) {
        const o = suggest(state, n);
        if (o.error) throw new Error(o.error);
        loc = o.options[0].loc;
      }
      const out = addPallet(state, n, loc, n.id);
      state = out.state;
      return { row: i + 2, ok: true, ...n, id: out.pallet.id, loc };
    } catch (e) { return { row: i + 2, ok: false, ...r, error: e.message }; }
  });
  return { state, results };
}

/* ---------- aging ---------- */
export const BANDS = ['0–15 days', '16–30 days', '31–60 days', '61–90 days', 'Over 90 days'];
export const bandOf = (a) => (a <= 15 ? 0 : a <= 30 ? 1 : a <= 60 ? 2 : a <= 90 ? 3 : 4);
export const isOld = (p) => ageOf(p.pd) > 90;
export const isDue = (s, p) => !!p.disp && daysUntil(p.disp) <= s.cfg.soonDays;

/* ---------- settings ---------- */
export function applySettings(s, { cfg, godowns, rules, segregation, customers }) {
  if (Object.values(cfg).some((v) => !(v > 0))) throw new Error('Pallet standards must all be above zero');
  for (const g of godowns) {
    if (['rows', 'racks', 'bays', 'pos'].some((k) => !Number.isInteger(g[k]) || g[k] < 1 || g[k] > 60)) throw new Error(`${g.id}: rows, racks, bays and levels must be whole numbers from 1 to 60`);
    if (!(g.capMT > 0)) throw new Error(`${g.id}: capacity must be above zero`);
    const inside = (l) => { const x = parseLoc(l); return x.r <= g.rows && x.k <= g.racks && x.b <= g.bays && x.p <= g.pos; };
    const list = s.pallets.filter((p) => godownOf(p) === g.id), out = list.find((p) => !inside(p.loc));
    if (out) throw new Error(`${out.id} stands at ${out.loc}, outside the new ${g.id} layout. Move it first.`);
    if (sumKg(list) > g.capMT * 1000) throw new Error(`${g.id} already holds ${mt(sumKg(list))} MT, more than the new capacity`);
    g.blocked = g.blocked.filter(inside); g.restricted = g.restricted.filter(inside);
  }
  if (sumKg(s.pallets) > cfg.totalMT * 1000) throw new Error('Combined capacity is below the current stock');
  return { ...s, cfg: { ...s.cfg, ...cfg }, godowns, rules, segregation, customers, tx: tx(s, 'SETTINGS', '–', 'Master settings updated') };
}
/** mode: 'blocked' | 'restricted' */
export function toggleSlot(s, loc, mode) {
  if (mode === 'blocked' && s.pallets.some((p) => p.loc === loc)) throw new Error('Move the pallet before blocking this position');
  const gid = parseLoc(loc).g, g = s.godowns.find((q) => q.id === gid), on = !g[mode].includes(loc);
  const next = { ...g, blocked: g.blocked.filter((l) => l !== loc), restricted: g.restricted.filter((l) => l !== loc) };
  if (on) next[mode] = [...next[mode], loc];
  return { ...s, godowns: s.godowns.map((q) => (q.id === gid ? next : q)), tx: tx(s, 'LAYOUT', '–', `${loc} ${on ? mode : 'opened'}`) };
}
export const logTx = (s, type, detail) => ({ ...s, tx: tx(s, type, '–', detail) });
