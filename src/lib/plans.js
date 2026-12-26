// Plans and perks. A copy of the server's rules (server/src/lib/plans.js); change both together.
// With a server, the plan lives there and prices come from /catalogue. Without one (prototype), it lives on the account.
import {api, hasApi} from '@/lib/api';
import {uid} from '@/lib/store';

export const tiers = [
  {id: 'basic', label: 'Basic', tagline: 'Everything for your car in one place', includes: ['Document storage', 'Full car dashboard', 'Reminders by push, text, email and call', 'WhatsApp secretary']},
  {id: 'plus', label: 'Plus', tagline: 'We help when something goes wrong', includes: ['Everything in Basic', 'One free call-out a month to diagnose a problem', 'Help finding cheaper insurance', 'A buying and selling consultation every quarter']},
  {id: 'premium', label: 'Premium', tagline: 'We look after the running around', includes: ['Everything in Plus', 'We collect your car for the car wash, mechanic and more, then bring it back']},
];
export const sizes = [
  {id: 'single', label: 'Single', cars: 1, people: 1, note: 'One car'},
  {id: 'multi', label: 'Multi-car', cars: 5, people: 1, note: 'Up to 5 cars'},
  {id: 'family', label: 'Family', cars: 5, people: 5, note: 'Up to 5 cars and 5 people'},
];
export const perks = {
  callout: {label: 'Diagnostic call-out', short: 'Call-out', tier: 'plus', period: 'month', limit: 1, blurb: 'A mechanic comes to you to find out what’s wrong.'},
  insurance: {label: 'Cheaper insurance help', short: 'Insurance', tier: 'plus', period: null, limit: null, blurb: 'We shop around and tell you what you could save.'},
  consult: {label: 'Buying and selling consultation', short: 'Buy or sell', tier: 'plus', period: 'quarter', limit: 1, blurb: 'Advice on what to buy, what yours is worth and how to sell it.'},
  pickup: {label: 'Collect and return', short: 'Pickup', tier: 'premium', period: 'month', limit: 2, blurb: 'We take your car to the car wash, garage or MOT and bring it back.'},
};
const rank = id => Math.max(0, tiers.findIndex(tier => tier.id === id));
export const hasTier = (plan, needed) => rank(plan?.tier) >= rank(needed);
export const tierOf = id => tiers.find(tier => tier.id === id) || tiers[0];
export const sizeOf = id => sizes.find(size => size.id === id) || sizes[0];
export const planOf = account => ({tier: 'basic', size: 'single', status: 'free', ...account?.plan});
export const carLimit = account => sizeOf(planOf(account).size).cars;
export const planLabel = plan => `${tierOf(plan.tier).label}${plan.size === 'single' ? '' : ` · ${sizeOf(plan.size).label}`}`;

// Period starts, matching the server (UTC months and quarters).
const periodStart = (period, now = new Date()) => period === 'month' ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  : period === 'quarter' ? new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3, 1)) : null;

// What's left of each perk this period, from the requests on the account (used without a server).
export function localUsage(account) {
  const plan = planOf(account);
  return Object.fromEntries(Object.entries(perks).map(([type, perk]) => {
    const start = periodStart(perk.period);
    const used = start ? (account.perks || []).filter(item => item.type === type && item.status !== 'cancelled' && new Date(item.createdAt) >= start).length : 0;
    const next = start && new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + (perk.period === 'quarter' ? 3 : 1), 1));
    return [type, {included: hasTier(plan, perk.tier), needs: perk.tier, used, limit: perk.limit, period: perk.period, left: perk.limit === null ? null : Math.max(0, perk.limit - used), resetsOn: next?.toISOString().slice(0, 10) || null}];
  }));
}

export async function fetchCatalogue() {
  if (!hasApi) return null;
  try { return await api('GET', '/catalogue'); } catch { return null; }
}
export async function fetchPlan() {
  if (!hasApi) return null;
  try { return (await api('GET', '/plans')).plan; } catch { return null; }
}
// Resolves {plan, requiresAction?, clientSecret?}. Throws with a message to show.
export async function choosePlan(tier, size) {
  if (!hasApi) return {plan: {tier, size, status: tier === 'basic' && size === 'single' ? 'free' : 'beta'}};
  return api('POST', '/plans', {tier, size});
}
export async function cancelPlan() {
  if (!hasApi) return {plan: {tier: 'basic', size: 'single', status: 'free'}};
  return api('POST', '/plans/cancel');
}

export async function fetchPerks() {
  if (!hasApi) return null;
  try { return await api('GET', '/perks'); } catch { return null; }
}
// Resolves the saved request. Throws with a message (not in plan, used up...).
export async function requestPerk(account, {type, car, details}) {
  const entry = {id: uid(), type, car: car || '', details, status: 'requested', createdAt: new Date().toISOString()};
  if (!hasApi) {
    const usage = localUsage(account)[type];
    if (!usage.included) throw new Error(`${perks[type].label} comes with the ${tierOf(usage.needs).label} plan.`);
    if (usage.left === 0) throw new Error(`You’ve used this ${usage.period}’s ${perks[type].label.toLowerCase()}.`);
    return entry;
  }
  const {request} = await api('POST', '/perks', {id: entry.id, type, car: car || '', details});
  return {...entry, ...request};
}
export async function cancelPerk(id) {
  if (!hasApi) return;
  await api('POST', `/perks/${encodeURIComponent(id)}/cancel`);
}
