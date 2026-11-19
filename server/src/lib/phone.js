// Same rules as the app (src/lib/store.js): strip separators, +44 -> 0, UK mobile is 07 + 9 digits.
export const normalisePhone = value => String(value || '').replace(/[\s().-]/g, '').replace(/^\+44/, '0').replace(/^0044/, '0');
export const isUkMobile = value => /^07\d{9}$/.test(normalisePhone(value));
export const toE164 = phone => '+44' + normalisePhone(phone).slice(1);
