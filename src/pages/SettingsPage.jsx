import { useState } from 'react';
import { Download, FileUp, HardDrive, Trash2 } from 'lucide-react';
import { applySettings, fmt, logTx, norm } from '../lib/engine.js';
import { emptyState, migrate, sampleState } from '../lib/seed.js';
import { nice, today } from '../lib/dates.js';
import { commit, getState, useStore } from '../lib/store.js';
import { download } from '../lib/files.js';
import { Btn, Card, Field, Head, Note, useUI } from '../components/ui.jsx';

const STD = [['boxes', 'Boxes per full pallet'], ['boxKg', 'Box weight (kg)'], ['maxKg', 'Pallet weight limit (kg)'], ['totalMT', 'Combined capacity (MT)'], ['soonDays', 'Due-soon window (days)']];
const DIM = [['rows', 'Rows'], ['racks', 'Racks'], ['bays', 'Bays'], ['pos', 'Levels'], ['capMT', 'Capacity (MT)']];
const lines = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf(':'); if (i < 1 || !l.slice(i + 1).trim()) throw new Error(`Cannot read the rule “${l}”. Use “name: values”.`); return [l.slice(0, i).trim(), l.slice(i + 1).split(',').map((x) => x.trim()).filter(Boolean)]; });
const fresh = (s) => ({ cfg: { ...s.cfg }, godowns: s.godowns.map((g) => ({ ...g })), rules: s.rules.map((r) => `${r.code}: ${r.batches.join(', ')}`).join('\n'), seg: s.segregation.map((r) => `${r.code}: ${r.godowns.join(', ')}`).join('\n'), cust: s.customers.map((c) => `${c.cust}: ${c.maxAge}`).join('\n') });

export default function SettingsPage() {
  const s = useStore(), ui = useUI(), [d, setD] = useState(() => fresh(s));
  const sum = d.godowns.reduce((a, g) => a + Number(g.capMT), 0);
  const save = (e) => { e.preventDefault(); ui.act((st) => {
    const segregation = lines(d.seg).map(([c, g]) => ({ code: norm(c), godowns: g.map(norm) }));
    const bad = segregation.flatMap((r) => r.godowns).find((g) => !st.godowns.some((x) => x.id === g));
    if (bad) throw new Error(`Segregation rule names ${bad}, which is not a godown`);
    const customers = lines(d.cust).map(([cust, v]) => { if (!(Number(v[0]) > 0)) throw new Error(`Enter a number of days for ${cust}`); return { cust, maxAge: Number(v[0]) }; });
    return applySettings(st, { cfg: Object.fromEntries(STD.map(([k]) => [k, Number(d.cfg[k])])), segregation, customers, rules: lines(d.rules).map(([c, b]) => ({ code: norm(c), batches: b.map(norm) })),
      godowns: st.godowns.map((g) => { const x = d.godowns.find((q) => q.id === g.id); return { ...g, name: x.name.trim() || g.id, ...Object.fromEntries(DIM.map(([k]) => [k, Number(x[k])])) }; }) });
  }, 'Settings', 'Settings saved'); };
  const replace = async (q, make, ok) => { if (!(await ui.ask({ danger: true, ...q }))) return; const next = make(getState()); ui.notify(ok, { undo: commit(next, ok) }); setD(fresh(next)); };
  const backup = () => { const next = { ...getState(), lastBackup: today() }; download(new Blob([JSON.stringify(next)], { type: 'application/json' }), `SKM_WMS_backup_${today()}.json`); commit(next); ui.notify('Backup downloaded'); };
  const restore = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const next = migrate(JSON.parse(await f.text())); await replace({ title: 'Restore this backup?', body: `${f.name} holds ${next.pallets.length} pallets and will replace the ${getState().pallets.length} you have now.`, action: 'Replace data' }, () => logTx(next, 'RESTORE', f.name), 'Backup restored'); } catch (err) { ui.notify(err instanceof SyntaxError ? 'That file is not valid JSON' : err.message, { error: true }); } };
  const area = (k, label, hint, ph) => <Field label={label} hint={hint}><textarea rows={4} placeholder={ph} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} /></Field>;
  return (
    <>
      <Head title="Settings" sub="Pallet standards, godown layouts, rules and backups." />
      <form onSubmit={save}>
        <Card title="Pallet standards"><div className="form">{STD.map(([k, l]) => <Field key={k} label={l}><input required type="number" min="0" step="any" value={d.cfg[k]} onChange={(e) => setD({ ...d, cfg: { ...d.cfg, [k]: e.target.value } })} /></Field>)}</div></Card>
        <Card title="Godown layouts" sub="Levels is the stacking height of each bay. Block or restrict single positions on the godown map."><div className="table-wrap"><table className="edit"><thead><tr><th>ID</th><th>Name</th>{DIM.map(([k, l]) => <th key={k}>{l}</th>)}<th className="num">Blocked</th><th className="num">Restricted</th></tr></thead><tbody>{d.godowns.map((g, i) => { const set = (k, v) => setD({ ...d, godowns: d.godowns.map((x, n) => (n === i ? { ...x, [k]: v } : x)) }); return <tr key={g.id}><td><b>{g.id}</b></td><td><input aria-label={`${g.id} name`} value={g.name} onChange={(e) => set('name', e.target.value)} /></td>{DIM.map(([k, l]) => <td key={k}><input aria-label={`${g.id} ${l}`} required type="number" min="0" step="any" value={g[k]} onChange={(e) => set(k, e.target.value)} /></td>)}<td className="num">{g.blocked.length}</td><td className="num">{g.restricted.length}</td></tr>; })}</tbody></table></div>
          {sum > Number(d.cfg.totalMT) && <Note>Godown capacities add up to {fmt(sum)} MT. The combined limit of {fmt(d.cfg.totalMT)} MT still applies.</Note>}</Card>
        <Card title="Warehouse rules" sub="One rule per line"><div className="form rules">{area('rules', 'Approved blends', 'Product code: batches that may be blended', 'Y1015: B26001, B26002')}{area('seg', 'Segregation', 'Product code: the only godowns it may use', 'A1030: G1, G3')}{area('cust', 'Customer age limits', 'Customer: oldest stock accepted, in days', 'Delta Nutrition: 60')}</div></Card>
        <div className="actions save"><Btn kind="primary" type="submit">Save settings</Btn><Btn onClick={() => setD(fresh(s))}>Discard changes</Btn></div>
      </form>
      <Card icon={HardDrive} title="Data and backup" sub={s.lastBackup ? `Last backup ${nice(s.lastBackup)}` : 'No backup taken yet'}>
        <p className="muted pad">Everything is saved in this browser on this computer only. Clearing browser data erases it, so download a backup regularly. Backups from the earlier HTML app can be restored here too.</p>
        <div className="actions pad"><Btn kind="primary" icon={Download} onClick={backup}>Download backup</Btn><label className="btn soft file"><FileUp size={17} aria-hidden />Restore backup<input type="file" accept=".json" onChange={restore} /></label>
          <Btn onClick={() => replace({ title: 'Load sample stock?', body: 'All current pallets, history and rules will be replaced. Layouts are kept.', action: 'Load sample' }, sampleState, 'Sample stock loaded')}>Load sample stock</Btn>
          <Btn kind="danger" icon={Trash2} onClick={() => replace({ title: 'Clear all stock and history?', body: 'Pallets, movements, dispatches and logs will be removed. Settings and rules are kept.', action: 'Clear everything' }, (st) => ({ ...emptyState(), cfg: st.cfg, godowns: st.godowns, rules: st.sample ? [] : st.rules, segregation: st.segregation, customers: st.sample ? [] : st.customers, lastBackup: st.lastBackup }), 'Stock cleared')}>Clear stock</Btn></div>
      </Card>
    </>
  );
}
