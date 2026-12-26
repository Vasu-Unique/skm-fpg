import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, Blend, Boxes, FileSpreadsheet, Gauge, HardDrive, LayoutGrid, Menu, PackagePlus, Search, Settings, Truck, Undo2, Warehouse, X } from 'lucide-react';
import { commit, getState, useSaveError, useStore } from './lib/store.js';
import { godownStats, isDue } from './lib/engine.js';
import { nice } from './lib/dates.js';
import { go, href, useRoute } from './lib/route.js';
import { Btn, cx, Dialog, Field, Swatch, UI } from './components/ui.jsx';
import { PalletSheet, Slips } from './components/pallet.jsx';
import Overview from './pages/Overview.jsx';
import NewPallet from './pages/NewPallet.jsx';
import Find from './pages/Find.jsx';
import GodownMap from './pages/GodownMap.jsx';
import Dispatch from './pages/Dispatch.jsx';
import Blending from './pages/Blending.jsx';
import { Capacity, Movements, Reports, Stock } from './pages/Records.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

const NAV = [
  ['Workspace', [['overview', 'Overview', LayoutGrid, Overview], ['new', 'New pallet', PackagePlus, NewPallet], ['find', 'Find pallets', Search, Find]]],
  ['Godowns', 'godowns'],
  ['Operations', [['dispatch', 'Dispatch', Truck, Dispatch], ['blend', 'Blending', Blend, Blending], ['move', 'Movements', ArrowLeftRight, Movements]]],
  ['Records', [['stock', 'Products & batches', Boxes, Stock], ['capacity', 'Capacity & aging', Gauge, Capacity], ['reports', 'Reports', FileSpreadsheet, Reports], ['settings', 'Settings', Settings, SettingsPage]]],
];
const PAGES = { map: GodownMap, ...Object.fromEntries(NAV.flatMap(([, x]) => (Array.isArray(x) ? x : [])).map(([k, , , P]) => [k, P])) };

function Sidebar({ route, open, close }) {
  const s = useStore(), due = s.pallets.filter((p) => isDue(s, p)).length;
  return (
    <aside id="main-sidebar" className={cx('sidebar', open && 'open')}>
      <div className="brand"><img src="./skm-logo.png" alt="SKM Egg Products Export (India) Limited" width="880" height="232" /><Btn kind="ghost" className="mobile" icon={X} aria-label="Close menu" onClick={close} /></div>
      <nav aria-label="Main" onClick={(e) => { if (e.target.closest('a')) close(); }}>{NAV.map(([title, items]) => (
        <section key={title}><h3>{title}</h3>
          {items === 'godowns' ? s.godowns.map((g) => { const x = godownStats(s, g); return (
            <a key={g.id} className={cx('godown', route.page === 'map' && (route.q.g || 'G1') === g.id && 'on')} href={href('map', { g: g.id })}><span className="tile"><Warehouse size={18} aria-hidden /></span><span><b>{g.name}</b><small>{Math.round(x.util * 100)}% full<em>{x.list.length} pallets</em></small></span></a>); })
            : items.map(([k, label, Icon]) => <a key={k} href={href(k)} className={cx(route.page === k && 'on')} aria-current={route.page === k ? 'page' : undefined}><Icon size={19} strokeWidth={1.7} aria-hidden />{label}{k === 'dispatch' && due > 0 && <i title={`${due} pallets due`}>{due}</i>}</a>)}
        </section>))}</nav>
      <a className="device" href={href('settings')} onClick={close}><span><HardDrive size={18} aria-hidden /></span><span><b>Saved on this device</b><small>{s.lastBackup ? `Backup ${nice(s.lastBackup)}` : 'No backup yet'}</small></span></a>
    </aside>
  );
}

function Palette({ onClose, open }) {
  const s = useStore(), [q, setQ] = useState(''), [at, setAt] = useState(0);
  const items = useMemo(() => {
    const t = q.trim().toLowerCase(), hit = (...x) => x.some((v) => v.toLowerCase().includes(t));
    const pages = NAV.flatMap(([, x]) => (Array.isArray(x) ? x : [])).filter(([, l]) => hit(l)).map(([k, l, Icon]) => ({ key: k, icon: <Icon size={18} />, title: l, sub: 'Page', run: () => go(k) }));
    if (!t) return pages;
    const lots = Object.values(Object.groupBy(s.pallets, (p) => `${p.code}|${p.batch}`)).filter(([p]) => hit(p.name, p.code, p.batch))
      .map((l) => ({ key: `${l[0].code}${l[0].batch}`, icon: <Swatch name={l[0].name} code={l[0].code} />, title: `${l[0].name}, ${l[0].batch}`, sub: `${l[0].code} · ${l.length} pallets`, run: () => go('find', { code: l[0].code, batch: l[0].batch }) }));
    const pallets = s.pallets.filter((p) => hit(p.id, p.loc, p.cust)).slice(0, 8).map((p) => ({ key: p.id, icon: <Swatch name={p.name} code={p.code} />, title: p.id, sub: `${p.batch} · ${p.loc}`, run: () => open(p.id) }));
    return [...lots, ...pallets, ...pages].slice(0, 14);
  }, [q, s, open]);
  const run = (i) => { if (i) { onClose(); i.run(); } };
  return (
    <Dialog title="Search" className="palette" onClose={onClose}>
      <input autoFocus role="combobox" aria-expanded aria-controls="hits" aria-activedescendant={`hit${at}`} placeholder="Product, code, batch, pallet ID or location" value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, items.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)); } if (e.key === 'Enter') run(items[at]); }} />
      <ul id="hits" role="listbox">{items.map((i, n) => <li key={i.key} id={`hit${n}`} role="option" aria-selected={n === at} onMouseEnter={() => setAt(n)} onClick={() => run(i)}><span className="hit-icon">{i.icon}</span><b>{i.title}</b><small>{i.sub}</small></li>)}{!items.length && <li className="none">No match for “{q}”</li>}</ul>
    </Dialog>
  );
}

function Ask({ q, done }) {
  const [v, setV] = useState(q.value || '');
  return <Dialog title={q.title} onClose={() => done(null)}><form onSubmit={(e) => { e.preventDefault(); done(q.input ? v.trim() || null : true); }}><p>{q.body}</p>{q.input && <Field label={q.input}><input autoFocus required value={v} onChange={(e) => setV(e.target.value)} /></Field>}<div className="actions end"><Btn onClick={() => done(null)}>Cancel</Btn><Btn kind={q.danger ? 'danger solid' : 'primary'} type="submit">{q.action}</Btn></div></form></Dialog>;
}

export default function App() {
  const route = useRoute(), s = useStore(), saveError = useSaveError();
  const [pallet, open] = useState(null), [toast, setToast] = useState(null), [asking, setAsking] = useState(null), [search, setSearch] = useState(false), [menu, setMenu] = useState(false), [slips, setSlips] = useState(null);
  const main = useRef(), zone = useRef();
  // Reopening puts the message above any dialog that was opened since.
  useEffect(() => { zone.current.hidePopover(); if (toast) zone.current.showPopover(); }, [toast]);
  const notify = useCallback((text, o = {}) => setToast({ text, ...o, key: Math.random() }), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.undo || toast.error ? 8000 : 4000); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { const f = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('dialog[open]')) setSearch(true); } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  useEffect(() => { main.current?.scrollTo(0, 0); }, [route.page]);
  useEffect(() => { if (!menu) return; const onKey = (e) => { if (e.key === 'Escape') setMenu(false); }; const onResize = () => { if (window.innerWidth > 900) setMenu(false); }; window.addEventListener('keydown', onKey); window.addEventListener('resize', onResize); return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('resize', onResize); }; }, [menu]);
  useEffect(() => { if (!slips) return; const end = () => setSlips(null); document.body.classList.add('printing-slips'); window.addEventListener('afterprint', end, { once: true }); window.print(); return () => { document.body.classList.remove('printing-slips'); window.removeEventListener('afterprint', end); }; }, [slips]);
  const ui = useMemo(() => ({
    notify, open, printSlips: setSlips,
    ask: (q) => new Promise((res) => setAsking({ ...q, done: (v) => { setAsking(null); res(v); } })),
    /** Runs a rule against the latest state. Shows the rule's own message when it refuses. */
    act: (fn, label, ok) => { try { const undo = commit(fn(getState()), label); notify(ok, { undo }); return true; } catch (e) { notify(e.message, { error: true }); return false; } },
  }), [notify]);
  const Page = PAGES[route.page] || Overview;
  return (
    <UI.Provider value={ui}>
      <div className="window">
        <Sidebar route={route} open={menu} close={() => setMenu(false)} />
        {menu && <div className="scrim" onClick={() => setMenu(false)} />}
        <main ref={main}>
          <div className="topbar"><Btn kind="soft" className="mobile" icon={Menu} aria-label="Open menu" aria-expanded={menu} aria-controls="main-sidebar" onClick={() => setMenu(true)} /><button type="button" className="search" onClick={() => setSearch(true)}><Search size={18} aria-hidden /><span>Search products, batches or pallets</span><kbd>{/Mac|iP/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd></button><Btn kind="primary" icon={PackagePlus} aria-label="New pallet" onClick={() => go('new')}><span className="wide-only">New pallet</span></Btn></div>
          {saveError && <div className="note crit" role="alert">{saveError}</div>}
          {s.sample && route.page === 'overview' && <div className="sample">You are looking at sample stock. <a href={href('settings')}>Clear it in Settings</a> when you are ready to enter real pallets.</div>}
          <Page key={route.page} q={route.q} />
        </main>
      </div>
      {pallet && <PalletSheet key={pallet} id={pallet} onClose={() => open(null)} />}
      {search && <Palette open={open} onClose={() => setSearch(false)} />}
      {asking && <Ask q={asking} done={asking.done} />}
      <div className="toast-zone" popover="manual" ref={zone} role="status">{toast && <div key={toast.key} className={cx('toast', toast.error && 'error')}><span className="toast-msg">{toast.text}</span><span className="toast-btns">{toast.undo && <button type="button" onClick={() => notify(toast.undo() ? 'Undone' : 'Something else changed since, so this can no longer be undone')}><Undo2 size={15} />Undo</button>}<button type="button" aria-label="Dismiss" onClick={() => setToast(null)}><X size={15} /></button></span></div>}</div>
      {slips && createPortal(<Slips list={slips} />, document.body)}
    </UI.Provider>
  );
}
