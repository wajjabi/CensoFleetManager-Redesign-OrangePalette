// Fleet's plans: a tier (what's included) and a size (how many cars and people).
// The app keeps a copy of these rules in src/lib/plans.js; change both together.
export const TIERS = ['basic', 'plus', 'premium'];
export const SIZES = ['single', 'multi', 'family'];

export const tiers = {
  basic: {label: 'Basic', includes: ['Document storage', 'Full car dashboard', 'Reminders by push, text, email and call', 'WhatsApp secretary']},
  plus: {label: 'Plus', includes: ['Everything in Basic', 'One free call-out a month to diagnose a problem', 'Help finding cheaper insurance', 'A buying and selling consultation every quarter']},
  premium: {label: 'Premium', includes: ['Everything in Plus', 'We collect your car for the car wash, mechanic and more, then bring it back']},
};
export const sizes = {
  single: {label: 'Single', cars: 1, people: 1},
  multi: {label: 'Multi-car', cars: 5, people: 1},
  family: {label: 'Family', cars: 5, people: 5},
};

// period: 'month' | 'quarter' | null (no limit). limit: how many per period.
export const perks = {
  callout: {label: 'Diagnostic call-out', tier: 'plus', period: 'month', limit: 1},
  insurance: {label: 'Cheaper insurance help', tier: 'plus', period: null, limit: null},
  consult: {label: 'Buying and selling consultation', tier: 'plus', period: 'quarter', limit: 1},
  pickup: {label: 'Collect and return', tier: 'premium', period: 'month', limit: 2},
};
export const PERK_TYPES = Object.keys(perks);
export const PERK_STATUSES = ['requested', 'scheduled', 'done', 'cancelled'];

export const tierRank = tier => Math.max(0, TIERS.indexOf(tier));
export const hasTier = (userTier, needed) => tierRank(userTier) >= tierRank(needed);

// Start of the period that contains `now`, in UTC.
export function periodStart(period, now = new Date()) {
  if (period === 'month') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  if (period === 'quarter') return new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3, 1));
  return null;
}

// Display prices in pounds a month, from PLAN_PRICE_<TIER>_<SIZE> (e.g. PLAN_PRICE_PLUS_FAMILY=12.99). null = not set yet.
// Stripe price ids come from STRIPE_PRICE_<TIER>_<SIZE>. Basic single is free unless a price is set for it.
export function loadPlanPrices(env = process.env) {
  const prices = {};
  const stripePrices = {};
  for (const tier of TIERS) {
    for (const size of SIZES) {
      const key = `${tier}_${size}`.toUpperCase();
      const value = Number.parseFloat(env[`PLAN_PRICE_${key}`]);
      prices[`${tier}:${size}`] = Number.isFinite(value) ? value : tier === 'basic' && size === 'single' ? 0 : null;
      if (env[`STRIPE_PRICE_${key}`]) stripePrices[`${tier}:${size}`] = env[`STRIPE_PRICE_${key}`];
    }
  }
  return {prices, stripePrices};
}
