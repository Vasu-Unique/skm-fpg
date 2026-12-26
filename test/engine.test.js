import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/lib/engine.js';
import { emptyState, migrate, sampleState } from '../src/lib/seed.js';
import { addDays, parseDate, today } from '../src/lib/dates.js';

const n = (o = {}) => ({ name: 'Egg Yolk Powder', code: 'Y1', batch: 'A', pd: addDays(today(), -10), boxes: 36, boxKg: 25, ...o });
const L = (r, k, b, p, g = 'G1') => E.locOf(g, r, k, b, p);
const put = (s, loc, o) => E.addPallet(s, n(o), loc).state;

test('placement refuses occupied, blocked, unsupported, over-capacity and segregated positions', () => {
  let s = put(emptyState(), L(1, 1, 1, 1));
  assert.throws(() => put(s, L(1, 1, 1, 1)), /occupied/);
  assert.throws(() => put(s, L(1, 1, 2, 2)), /underneath/);
  assert.throws(() => put(s, L(9, 1, 1, 1)), /exist/);
  s = E.toggleSlot(s, L(1, 1, 3, 1), 'blocked');
  assert.throws(() => put(s, L(1, 1, 3, 1)), /blocked/);
  assert.throws(() => put({ ...s, segregation: [{ code: 'Y1', godowns: ['G2'] }] }, L(1, 1, 4, 1)), /only be stored/);
  s.godowns[0].capMT = 1;
  assert.throws(() => put(s, L(1, 1, 4, 1)), /capacity/);
  assert.throws(() => put({ ...emptyState(), cfg: { ...s.cfg, totalMT: 0.5 } }, L(1, 1, 1, 1)), /combined/);
});
test('suggestion groups the batch, skips restricted slots and explains itself', () => {
  let s = put(emptyState(), L(3, 5, 4, 1, 'G2'));
  assert.equal(E.suggest(s, n()).options[0].loc, L(3, 5, 4, 2, 'G2'));
  s = E.toggleSlot(s, L(3, 5, 4, 2, 'G2'), 'restricted');
  const o = E.suggest(s, n()).options[0];
  assert.equal(o.g, 'G2'); assert.notEqual(o.loc, L(3, 5, 4, 2, 'G2')); assert.ok(o.factors[0].text);
});
test('urgent stock goes to the front', () => assert.equal(E.suggest(emptyState(), n({ disp: addDays(today(), 2) })).options[0].loc, L(1, 1, 1, 1)));
test('dispatch is FIFO, exact on fractions, respects reservations and customer age', () => {
  let s = put(emptyState(), L(1, 1, 1, 1), { pd: addDays(today(), -5), batch: 'NEW' });
  s = put(s, L(1, 1, 2, 1), { pd: addDays(today(), -50), batch: 'OLD' });
  const q = { code: 'y1', qty: 1.1, unit: 'MT', cust: 'X', date: today() };
  const plan = E.planDispatch(s, q);
  assert.equal(plan.selected, 1100);
  assert.equal(plan.picks.find((x) => x.batch === 'OLD').boxes, 36);
  const after = E.confirmDispatch(s, plan);
  assert.equal(E.sumKg(after.pallets), 700); assert.equal(after.dispatches.length, 2);
  assert.throws(() => E.confirmDispatch(after, plan), /changed/);
  const held = E.setReserved(s, [s.pallets[1].id], 'Y');
  assert.equal(E.planDispatch(held, q).short, 200);
  assert.throws(() => E.setReserved(held, [s.pallets[1].id], 'X'), /already reserved/);
  assert.equal(E.planDispatch({ ...s, customers: [{ cust: 'x', maxAge: 30 }] }, q).tooOld, 1);
});
test('retrieval takes upper pallets first and reports lifts', () => {
  let s = put(emptyState(), L(1, 1, 1, 1)); s = put(s, L(1, 1, 1, 2));
  const q = { code: 'Y1', unit: 'MT', cust: 'X', date: today() };
  assert.deepEqual(E.planDispatch(s, { ...q, qty: 1.8 }).picks.map((x) => E.parseLoc(x.loc).p), [2, 1]);
  assert.equal(E.planDispatch(s, { ...q, qty: 0.9 }).lifts.length, 1);
});
test('blend needs an approved rule and draws from every batch', () => {
  let s = put(emptyState(), L(1, 1, 1, 1)); s = put(s, L(1, 1, 2, 1), { batch: 'B' });
  assert.equal(E.planBlend(s, { code: 'Y1', qty: 0.9 }).combo, null);
  s = { ...s, rules: [{ code: 'Y1', batches: ['A', 'B'] }] };
  assert.deepEqual(E.planBlend(s, { code: 'Y1', qty: 0.9 }).picks.map((x) => x.boxes), [18, 18]);
});
test('move keeps history and refuses buried pallets', () => {
  let s = put(emptyState(), L(1, 1, 1, 1)); s = put(s, L(1, 1, 1, 2));
  assert.throws(() => E.movePallet(s, 'PLT0001', L(2, 1, 1, 1), 'x'), /off the top/);
  s = E.movePallet(s, 'PLT0002', L(1, 1, 1, 1, 'G3'), 'balance');
  assert.equal(s.moves[0].to, L(1, 1, 1, 1, 'G3'));
});
test('import rejects duplicate IDs and bad rows, keeps good ones', () => {
  const { state, results } = E.importRows(emptyState(), [n({ id: 'P1' }), n({ id: 'P1' }), n({ boxes: 40 }), n({ pd: null })]);
  assert.deepEqual(results.map((r) => r.ok), [true, false, false, false]); assert.equal(state.pallets.length, 1);
});
test('dates parse day-first and reject nonsense', () => {
  assert.equal(parseDate('10-11-2026'), '2026-11-10'); assert.equal(parseDate('2026-02-31'), null); assert.equal(parseDate(46023), '2026-01-01');
});
test('sample data obeys every rule and survives migration', () => {
  const s = sampleState();
  assert.equal(s.pallets.length, 260);
  s.pallets.forEach((p) => assert.equal(E.placementError(s, p, p.loc), null));
  assert.equal(migrate(JSON.parse(JSON.stringify(s))).pallets.length, 260);
});
test('urgent stock outranks blending and product grouping; balance fills empty godowns', () => {
  const base = { ...put(emptyState(), L(5, 6, 1, 1)), rules: [{ code: 'Y1', batches: ['A', 'B'] }] };
  assert.equal(E.suggest(base, n({ batch: 'B', disp: addDays(today(), 3) })).options[0].r, 1);
  const s = sampleState();
  s.godowns.forEach((g) => assert.ok(E.godownStats(s, g).list.length > 0, `${g.id} unused`));
});
