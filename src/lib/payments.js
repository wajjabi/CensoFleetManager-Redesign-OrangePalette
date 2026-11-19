// Pay-on-behalf: Fleet pays the fine or charge, then charges the customer's saved card plus a service fee.
// Real mode needs VITE_API_URL and VITE_STRIPE_PUBLISHABLE_KEY; otherwise everything runs as a local prototype.
import {uid} from '@/lib/store';

const env = import.meta.env;
import {API, api} from '@/lib/api';
export {API};
export const STRIPE_KEY = env.VITE_STRIPE_PUBLISHABLE_KEY || '';
export const LIVE = Boolean(API && STRIPE_KEY);

export const FEE_PERCENT = Number(env.VITE_FEE_PERCENT ?? 5) || 0;
export const MIN_FEE = 1;

const pence = value => Math.round(Number(value) * 100);

export function quote(amount) {
  const base = pence(amount) || 0;
  const fee = base ? Math.max(pence(MIN_FEE), Math.round(base * FEE_PERCENT / 100)) : 0;
  return {amount: base / 100, fee: fee / 100, total: (base + fee) / 100};
}

export const paidOn = payment => new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}).format(new Date(payment.paidAt));
export const money = value => new Intl.NumberFormat('en-GB', {style: 'currency', currency: 'GBP', minimumFractionDigits: 2}).format(Number(value) || 0);

// Card helpers (prototype form)
export const digits = value => value.replace(/\D/g, '');

export function luhn(number) {
  const list = digits(number);
  if (list.length < 12 || list.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < list.length; i++) {
    let n = Number(list[list.length - 1 - i]);
    if (i % 2) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

export function cardBrand(number) {
  const n = digits(number);
  if (/^4/.test(n)) return 'Visa';
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(n)) return 'Mastercard';
  if (/^3[47]/.test(n)) return 'Amex';
  if (/^(6011|65|64[4-9])/.test(n)) return 'Discover';
  return 'Card';
}

export const formatCardNumber = value => {
  const n = digits(value).slice(0, 19);
  return (/^3[47]/.test(n) ? n.replace(/^(\d{0,4})(\d{0,6})(\d{0,5}).*/, '$1 $2 $3') : n.replace(/(\d{4})(?=\d)/g, '$1 ')).trim();
};
export const formatExpiry = value => {
  const n = digits(value).slice(0, 4);
  return n.length > 2 ? `${n.slice(0, 2)}/${n.slice(2)}` : n;
};

export function expiryValid(value) {
  const [month, year] = formatExpiry(value).split('/').map(Number);
  if (!month || month > 12 || year === undefined || Number.isNaN(year)) return false;
  const now = new Date();
  const full = 2000 + year;
  return full > now.getFullYear() || (full === now.getFullYear() && month >= now.getMonth() + 1);
}

export const postcodeValid = value => /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(value.trim());

// Validates the prototype form. Returns {errors} or {card}; the card holds ONLY brand, last4 and expiry.
export function checkCard({number, expiry, cvc, postcode}) {
  const errors = {};
  if (!luhn(number)) errors.number = 'Check the card number.';
  if (!expiryValid(expiry)) errors.expiry = 'Check the expiry date.';
  const cvcLength = cardBrand(number) === 'Amex' ? 4 : 3;
  if (digits(cvc).length !== cvcLength) errors.cvc = 'Check the security code.';
  if (!postcodeValid(postcode)) errors.postcode = 'Check the postcode.';
  if (Object.keys(errors).length) return {errors};
  return {card: {brand: cardBrand(number), last4: digits(number).slice(-4), exp: formatExpiry(expiry)}};
}

const PAY_ERRORS = {
  card_declined: 'Your card was declined. Try another card.',
  no_card: 'Add a card first.',
};
async function post(path, body) {
  try {
    return await api('POST', path, body);
  } catch (error) {
    if (error.data?.requiresAction) return error.data;
    throw new Error(PAY_ERRORS[error.code] || error.message || 'Payment failed. Try again.');
  }
}

// Real mode: server creates a SetupIntent for the customer and returns {clientSecret}.
export const createSetupIntent = customer => post('/payments/setup-intent', {customer});

// Charges the saved card. Real mode: server confirms an off-session PaymentIntent and returns {ref}.
export async function pay({customer, reminderId, amount, fee, description}) {
  if (LIVE) {
    const data = await post('/payments/pay', {ref: reminderId, amount, fee, description: description || 'Censo Fleet payment'});
    if (data.requiresAction) throw new Error('Your bank needs you to confirm this payment. Try again in a moment.');
    return {ref: data.paymentId || data.ref || data.id};
  }
  await new Promise(resolve => setTimeout(resolve, 900));
  return {ref: `FL-${uid().slice(-8).toUpperCase()}`};
}
