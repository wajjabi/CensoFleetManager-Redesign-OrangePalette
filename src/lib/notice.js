// Reads the text of a UK parking ticket, PCN, speeding notice or charge letter and pulls out
// what Fleet needs: the kind of notice, reference, vehicle, amounts and deadlines.
// Pure functions with no app imports, so they run (and are tested) in plain Node.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_MS = 86400000;

const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const toDate = value => new Date(`${value}T12:00:00Z`);
export const addDays = (value, days) => {
  const date = toDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

function validDate(y, m, d) {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 ? iso(y, m, d) : null;
}

const NUMERIC = /\b(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2}|\d{4})\b/g;
const WORDY = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/gi;
const US_WORDY = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gi;

// Every date in the text, in order, as {value: 'YYYY-MM-DD', at: index}. UK day-first order.
export function findDates(text) {
  const found = [];
  for (const m of text.matchAll(NUMERIC)) {
    const value = validDate(Number(m[3]), Number(m[2]), Number(m[1]));
    if (value) found.push({value, at: m.index});
  }
  for (const m of text.matchAll(WORDY)) {
    const value = validDate(Number(m[3]), MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, Number(m[1]));
    if (value) found.push({value, at: m.index});
  }
  for (const m of text.matchAll(US_WORDY)) {
    const value = validDate(Number(m[3]), MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, Number(m[2]));
    if (value) found.push({value, at: m.index});
  }
  return found.sort((a, b) => a.at - b.at);
}

// The first date within `range` characters after any of the labels.
function dateAfter(text, dates, labels, range = 60) {
  for (const label of labels) {
    for (const m of text.matchAll(label)) {
      const start = m.index + m[0].length;
      const hit = dates.find(d => d.at >= start && d.at - start <= range);
      if (hit) return hit.value;
    }
  }
  return null;
}

// Pound amounts, e.g. £70, £ 35.00, 70.00 GBP. OCR often reads £ as "E" or "f" before digits.
export function findAmounts(text) {
  const found = [];
  const pattern = /(?:£|\bGBP\s?|(?<=\s)[Ef](?=\d{2,3}(?:\.\d{2})?\b))\s?(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)|\b(\d{1,4}\.\d{2})\s?GBP\b/g;
  for (const m of text.matchAll(pattern)) {
    const value = Number((m[1] || m[2]).replace(/,/g, ''));
    if (value > 0 && value < 10000) found.push({value, at: m.index});
  }
  return found;
}

// UK registrations: current (AB12 CDE), prefix (A123 BCD) and suffix (ABC 123D) styles.
const REG = /\b([A-Z]{2}\s?\d{2}\s?[A-Z]{3}|[A-Z]\s?\d{1,3}\s?[A-Z]{3}|[A-Z]{3}\s?\d{1,3}\s?[A-Z])\b/g;
const squash = value => value.toUpperCase().replace(/[^A-Z0-9]/g, '');
// OCR confusions between letters and digits, used when comparing with the user's own cars.
const loose = value => squash(value).replace(/O/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2');

export function findRegs(text) {
  return [...text.toUpperCase().matchAll(REG)].map(m => squash(m[1]));
}

const KINDS = [
  // Order matters: the first match wins.
  {category: 'Speeding notice', test: /notice of intended prosecution|\bNIP\b|section 172|speed (?:limit|camera|enforcement)|exceeding the (?:speed|limit)|safety camera partnership/i},
  {category: 'Congestion charge', test: /congestion charg/i},
  {category: 'Clean air zone', test: /ultra low emission|\bULEZ\b|clean air zone|low emission zone|\bCAZ\b/i},
  {category: 'Toll', test: /dart\s?charge|\btoll\b|mersey gateway|tyne tunnel/i},
  {category: 'Bus lane notice', test: /bus lane|moving traffic|yellow box|box junction|banned (?:left|right) turn|no entry|camera enforcement/i},
  {category: 'Parking notice', test: /parking|penalty charge notice|\bPCN\b|contravention|parking charge notice|pay and display|double yellow|resident(?:s)? (?:bay|permit)/i},
];

function kindOf(text) {
  return KINDS.find(kind => kind.test.test(text))?.category || null;
}

function referenceOf(text) {
  const labelled = [
    /(?:PCN|penalty charge notice|parking charge notice|notice|charge|ticket|offence|case|reference|ref)\s*(?:no\.?|number|num|ref(?:erence)?|#)?\s*[:.]?\s*([A-Z]{0,4}\d[A-Z0-9]{5,14})\b/gi,
  ];
  for (const pattern of labelled) {
    for (const m of text.matchAll(pattern)) {
      const value = m[1].toUpperCase();
      if (/\d{5,}/.test(value) || /^[A-Z]{2}\d{6,}/.test(value)) return value;
    }
  }
  // London-style PCN numbers: two letters followed by eight digits.
  return text.toUpperCase().match(/\b[A-Z]{2}\d{8}\b/)?.[0] || null;
}

const ISSUERS = /^.*\b(?:council|borough|transport for london|\bTfL\b|city of [a-z]+|county|police|constabulary|safety camera|highways|national highways|ltd|limited|parking services|parking management|parkingeye|euro car parks|ncp|apcoa|ukpc|horizon parking|britannia parking|smart parking|dvla)\b.*$/gim;

function issuerOf(text) {
  for (const m of text.matchAll(ISSUERS)) {
    const line = m[0].replace(/\s+/g, ' ').trim();
    if (line.length >= 3 && line.length <= 60 && !/\d{4,}|£/.test(line)) return line.replace(/[^\w)]+$/, '');
  }
  return null;
}

// Days allowed, read from phrases like "within 14 days" or "within 28 days".
function periods(text) {
  return [...text.matchAll(/within\s+(\d{1,2})\s+days/gi)].map(m => Number(m[1])).filter(n => n >= 7 && n <= 56);
}

/**
 * Parse the text of a notice.
 * @param {string} text OCR output.
 * @param {{cars?: {reg: string}[], today?: string}} options The user's cars (to match the vehicle) and today's date.
 * @returns {{category, detail, issuer, car, reg, issued, discount, full, due, amount, nextAction, found: string[]}}
 */
export function parseNotice(text, {cars = [], today = new Date().toISOString().slice(0, 10)} = {}) {
  const clean = String(text || '').replace(/[|‘’`]/g, "'").replace(/[ \t]+/g, ' ');
  const found = [];
  const dates = findDates(clean);
  const amounts = findAmounts(clean);

  const category = kindOf(clean);
  if (category) found.push('type');
  const detail = referenceOf(clean);
  if (detail) found.push('reference');
  const issuer = issuerOf(clean);
  if (issuer) found.push('issuer');

  // Vehicle: prefer a reg that matches one of the user's cars, allowing for OCR mix-ups.
  const regs = findRegs(clean);
  let car = null;
  let reg = null;
  for (const candidate of regs) {
    const index = cars.findIndex(entry => loose(entry.reg) === loose(candidate));
    if (index >= 0) { car = index; reg = cars[index].reg; break; }
  }
  if (reg === null && regs.length) reg = regs.find(r => r.length >= 5) || null;
  if (reg) found.push('vehicle');

  // The date the clock starts: issue / service date, else the contravention date, else the latest past date.
  const issued = dateAfter(clean, dates, [/date of (?:issue|notice|service|posting)/gi, /(?:issued|served|posted)(?: on)?/gi, /notice date/gi])
    || dateAfter(clean, dates, [/date of (?:contravention|offence|alleged offence|event|incident|parking)/gi, /contravention (?:date|on)/gi, /offence (?:date|on)/gi, /^date\b/gim])
    || dates.map(d => d.value).filter(value => value <= today).sort().at(-1)
    || null;
  if (issued) found.push('date');

  // Amounts: the smaller is the early-payment price, the larger the full charge.
  const values = [...new Set(amounts.map(a => a.value))].sort((a, b) => a - b);
  const reducedTo = clean.match(/(?:reduced|discount(?:ed)?)\s+(?:to|of|amount(?: of)?)\s*(?:£|\bGBP\s?)\s?(\d{1,4}(?:\.\d{2})?)/i);
  const full = values.length ? values.at(-1) : null;
  let early = reducedTo ? Number(reducedTo[1]) : values.length > 1 ? values[0] : null;
  if (early !== null && full !== null && (early >= full || early < full * 0.3)) early = null;
  if (full !== null) found.push('amount');

  // Deadlines: an explicit "pay by" date wins; otherwise count from the issue date.
  const days = periods(clean);
  const explicitEarly = dateAfter(clean, dates, [/(?:reduced|discount)[^.]{0,80}?(?:by|before|until)/gi]);
  const explicitFinal = dateAfter(clean, dates, [/(?:pay|paid|payment|respond|reply)\s+(?:in full\s+)?(?:by|before|no later than|until)/gi, /(?:due|deadline)(?: date)?\s*[:.]?/gi]);
  const earlyDays = days.length ? Math.min(...days) : category === 'Speeding notice' ? null : 14;
  const finalDays = days.length > 1 ? Math.max(...days) : 28;
  const discount = early !== null ? {
    amount: early,
    due: explicitEarly || (issued && earlyDays ? addDays(issued, earlyDays) : null),
  } : null;
  const finalDue = explicitFinal && explicitFinal !== discount?.due ? explicitFinal : issued ? addDays(issued, finalDays) : explicitFinal;
  const fullCharge = {amount: full, due: finalDue};

  // What to remind about: the cheaper deadline while it's still open, otherwise the final one.
  const speeding = category === 'Speeding notice';
  const earlyOpen = discount?.due && discount.due >= today;
  return {
    category: category || 'Parking notice',
    detail: detail || '',
    issuer,
    car,
    reg,
    issued,
    discount,
    full: fullCharge,
    due: (earlyOpen ? discount.due : fullCharge.due) || '',
    amount: speeding ? '' : String((earlyOpen ? discount.amount : full) ?? ''),
    nextAction: speeding ? 'Respond to notice' : 'Pay',
    found,
  };
}

export const daysBetween = (from, to) => Math.round((toDate(to) - toDate(from)) / DAY_MS);

/**
 * Once a scanned notice's early-payment date has passed, move its reminder to the full amount and
 * final deadline. Reminders the user has re-dated by hand, and handled ones, are left alone.
 * @returns {{reminders: object[], lapsed: object[]}} The updated list and the reminders that changed.
 */
export function lapseDiscounts(reminders, today) {
  const lapsed = [];
  const next = reminders.map(item => {
    const {discount, full} = item.scan || {};
    if (item.done || item.scan?.lapsed || !discount?.due || !full?.due) return item;
    if (item.due !== discount.due || discount.due >= today) return item;
    const updated = {...item, due: full.due, amount: full.amount ? String(full.amount) : item.amount, scan: {...item.scan, lapsed: true}};
    lapsed.push(updated);
    return updated;
  });
  return {reminders: lapsed.length ? next : reminders, lapsed};
}
