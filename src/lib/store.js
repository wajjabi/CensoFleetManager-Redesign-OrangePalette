// Prototype storage: accounts live in this browser only. No server, no passwords.
const KEY = 'fleet-react-v2';
const OLD_KEYS = ['fleet-react-v1', 'fleet-dashboard-v1'];

export const normaliseReg = value => value.toUpperCase().replace(/\s+/g, '');
export const normalisePhone = value => value.replace(/[\s().-]/g, '').replace(/^\+44/, '0');
export const isUkMobile = value => /^07\d{9}$/.test(normalisePhone(value));

export const formatReg = reg => /^[A-Z]{2}\d{2}[A-Z]{3}$/.test(reg) ? `${reg.slice(0, 4)} ${reg.slice(4)}` : reg;
export const normaliseEmail = value => value.trim().toLowerCase();
export const isEmail = value => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normaliseEmail(value)) && value.trim().length <= 254;
export const formatPhone = phone => phone.length === 11 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;

export const dateIn = days => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-');
};
export const displayDate = date => date
  ? new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}).format(new Date(date + 'T12:00'))
  : 'Date unknown';
export const daysUntil = date => {
  if (!date) return null;
  const today = new Date(dateIn(0) + 'T12:00');
  return Math.round((new Date(date + 'T12:00') - today) / 86400000);
};
export const relativeDays = date => {
  const days = daysUntil(date);
  if (days === null) return '';
  if (days < 0) return `${-days} ${days === -1 ? 'day' : 'days'} overdue`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
};

export const sampleMot = car => ({car, category: 'MOT', due: dateIn(28), lead: '14 days before', source: 'demo-mot', done: false});

export function readStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.accounts) return saved;
    // Carry over data from the earlier single-user prototype as a signed-in account.
    const old = OLD_KEYS.map(key => JSON.parse(localStorage.getItem(key) || 'null')).find(Boolean);
    if (old?.cars?.length) return {accounts: {legacy: {...old, phone: ''}}, current: 'legacy'};
  } catch {
    // Storage blocked or corrupt: start fresh.
  }
  return {accounts: {}, current: null};
}

export function writeStore(store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export const addMonths = (date, months) => {
  const [year, month, day] = date.split('-').map(Number);
  const last = new Date(year, month - 1 + months + 1, 0).getDate();
  const next = new Date(year, month - 1 + months, Math.min(day, last));
  return [next.getFullYear(), next.getMonth() + 1, next.getDate()].map(part => String(part).padStart(2, '0')).join('-');
};
export const formatMoney = value => value === '' || value === undefined || value === null || Number.isNaN(Number(value)) ? ''
  : new Intl.NumberFormat('en-GB', {style: 'currency', currency: 'GBP', maximumFractionDigits: Number(value) % 1 ? 2 : 0}).format(Number(value));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
