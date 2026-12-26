// All dates are plain local calendar days ("YYYY-MM-DD"), never UTC instants.
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
export const addDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  return iso(new Date(y, m - 1, d + n));
};
const serial = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 864e5;
};
export const daysUntil = (day, from = today()) => serial(day) - serial(from);
export const ageOf = (day, from = today()) => Math.max(0, serial(from) - serial(day));

const valid = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y > 1900 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};
/** Excel serials, YYYY-MM-DD and DD-MM-YYYY (any separator). '' when blank, null when unreadable. */
export function parseDate(v) {
  if (v === '' || v == null) return '';
  if (typeof v === 'number') return new Date(Math.floor(v - 25569) * 864e5).toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  return m ? valid(+m[3], +m[2], +m[1]) : null;
}
export const nice = (day) => {
  if (!day) return '–';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
export const niceTime = (t) => {
  const d = new Date(t);
  return isNaN(d) ? String(t) : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
