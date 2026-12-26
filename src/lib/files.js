import { parseDate, today } from './dates.js';

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const slug = (n) => `${n.replace(/\W+/g, '_')}_${today()}`;
export async function toExcel(rows, name, exact) {
  const X = await import('xlsx');
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rows), 'Data');
  X.writeFile(wb, `${exact ? name : slug(name)}.xlsx`);
}
export function toCsv(rows, name) {
  // A leading apostrophe stops spreadsheet apps running text such as "=..." as a formula.
  const q = (v) => { let t = String(v ?? ''); if (typeof v === 'string' && /^[=+@-]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
  const h = Object.keys(rows[0]);
  download(new Blob(['\ufeff', [h, ...rows.map((r) => h.map((k) => r[k]))].map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }), `${slug(name)}.csv`);
}
export const template = () => toExcel([{ PalletID: '', Product: 'Egg Yolk Powder', Code: 'Y1015', Batch: 'B26005', ProductionDate: today(), Boxes: 36, BoxKg: 25, DispatchDate: '', Customer: '', Order: '', Location: '', Instructions: '', Remarks: '' }], 'pallet_upload_template', true);
export async function readPallets(file, boxKg) {
  const X = await import('xlsx');
  const wb = X.read(await file.arrayBuffer(), { raw: true });
  return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' }).map((raw) => {
    const o = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k.toLowerCase().replace(/[^a-z]/g, ''), v]));
    const pick = (...ks) => { for (const k of ks) if (o[k] !== undefined && o[k] !== '') return o[k]; return ''; };
    const text = (...ks) => String(pick(...ks)).trim();
    return { id: text('palletid', 'pallet'), name: text('product', 'productname'), code: text('code', 'productcode'), batch: text('batch', 'batchnumber', 'batchno'),
      pd: parseDate(pick('productiondate', 'mfgdate')), boxes: Number(pick('boxes', 'numberofboxes')), boxKg: Number(pick('boxkg', 'boxweight') || boxKg),
      disp: parseDate(pick('dispatchdate', 'expecteddispatchdate')), cust: text('customer', 'customername'), ord: text('order', 'ordernumber'), loc: text('location'), inst: text('instructions'), rem: text('remarks') };
  });
}
