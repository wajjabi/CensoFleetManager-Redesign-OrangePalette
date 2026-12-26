import {Hono} from 'hono';
import {z} from 'zod';
import {HttpError, parseBody, unavailable} from '../lib/http.js';
import {SIZES, TIERS, perks, sizes, tiers} from '../lib/plans.js';
import {defaultPaymentMethod} from './payments.js';

const ChooseSchema = z.object({tier: z.enum(TIERS), size: z.enum(SIZES)});

export const planJson = user => ({
  tier: user.plan_tier || 'basic',
  size: user.plan_size || 'single',
  status: user.plan_status || 'free',
  renewsAt: user.plan_renews_at ? new Date(user.plan_renews_at).toISOString() : null,
});

// Public: what each plan includes and costs. price is pounds a month, or null when not set yet.
export function planCatalogue(config) {
  return {
    tiers: TIERS.map(id => ({id, ...tiers[id]})),
    sizes: SIZES.map(id => ({id, ...sizes[id]})),
    perks: Object.entries(perks).map(([id, perk]) => ({id, ...perk})),
    prices: config.plans.prices,
    onSale: Object.keys(config.plans.stripePrices),
    freeDuringBeta: config.plansFreeBeta,
  };
}

const STATUS = {active: 'active', trialing: 'active', past_due: 'past_due', unpaid: 'past_due', incomplete: 'incomplete', incomplete_expired: 'free', canceled: 'free', paused: 'past_due'};

// Apply a Stripe subscription's state to its user. Called from the webhook and after creating one.
export async function applySubscription(db, subscription, log = console) {
  const userId = subscription.metadata?.userId;
  const tier = subscription.metadata?.tier;
  const size = subscription.metadata?.size;
  const status = STATUS[subscription.status] || 'incomplete';
  const periodEnd = subscription.items?.data?.[0]?.current_period_end || subscription.current_period_end || null;
  const where = userId ? 'id = $1' : 'stripe_subscription_id = $1';
  const key = userId || subscription.id;
  if (status === 'free') {
    await db.query(`UPDATE users SET plan_tier = 'basic', plan_size = 'single', plan_status = 'free', plan_renews_at = NULL, stripe_subscription_id = NULL WHERE ${where}`, [key]);
  } else {
    const {rowCount} = await db.query(
      `UPDATE users SET plan_tier = COALESCE($2, plan_tier), plan_size = COALESCE($3, plan_size), plan_status = $4,
         plan_renews_at = $5, stripe_subscription_id = $6 WHERE ${where}`,
      [key, status === 'active' || status === 'past_due' ? tier || null : null, status === 'active' || status === 'past_due' ? size || null : null, status,
        periodEnd ? new Date(periodEnd * 1000) : null, subscription.id],
    );
    if (!rowCount) log.warn(`[stripe] subscription ${subscription.id} for unknown user`);
  }
}

export function planRoutes({db, config, services, log}) {
  const app = new Hono();

  app.get('/', async c => {
    const {rows: [user]} = await db.query('SELECT * FROM users WHERE id = $1', [c.get('user').id]);
    return c.json({ok: true, plan: planJson(user), catalogue: planCatalogue(config)});
  });

  // Choose a plan. Paid plans start a Stripe subscription on the saved card; the app confirms 3-D Secure if asked.
  app.post('/', async c => {
    const {tier, size} = await parseBody(c, ChooseSchema);
    const {rows: [user]} = await db.query('SELECT * FROM users WHERE id = $1', [c.get('user').id]);
    const key = `${tier}:${size}`;
    const priceId = config.plans.stripePrices[key];
    const free = tier === 'basic' && size === 'single';

    // The free plan, or any plan while plans are free during the beta: switch straight away.
    if (free || (!priceId && config.plansFreeBeta)) {
      if (user.stripe_subscription_id && services.stripe) {
        try { await services.stripe.subscriptions.cancel(user.stripe_subscription_id); } catch (err) { log.error('[plans] cancel failed', err.message); }
      }
      await db.query('UPDATE users SET plan_tier = $1, plan_size = $2, plan_status = $3, plan_renews_at = NULL, stripe_subscription_id = NULL WHERE id = $4',
        [tier, size, free ? 'free' : 'beta', user.id]);
      const {rows: [updated]} = await db.query('SELECT * FROM users WHERE id = $1', [user.id]);
      return c.json({ok: true, plan: planJson(updated)});
    }
    if (!priceId) throw new HttpError(409, 'not_on_sale', {message: 'This plan isn’t available to buy yet.'});
    const {stripe} = services;
    if (!stripe) throw unavailable('stripe', log);
    if (!user.stripe_customer_id) throw new HttpError(409, 'no_card', {message: 'Add a card in the Account tab first.'});

    const paymentMethod = await defaultPaymentMethod(stripe, user.stripe_customer_id);
    if (!paymentMethod) throw new HttpError(409, 'no_card', {message: 'Add a card in the Account tab first.'});
    const metadata = {userId: user.id, tier, size};
    let subscription;
    if (user.stripe_subscription_id) {
      const current = await stripe.subscriptions.retrieve(user.stripe_subscription_id);
      subscription = await stripe.subscriptions.update(current.id, {
        items: [{id: current.items.data[0].id, price: priceId}],
        proration_behavior: 'create_prorations',
        cancel_at_period_end: false,
        metadata,
        expand: ['latest_invoice.confirmation_secret'],
      });
    } else {
      subscription = await stripe.subscriptions.create({
        customer: user.stripe_customer_id,
        items: [{price: priceId}],
        default_payment_method: paymentMethod,
        payment_behavior: 'default_incomplete',
        payment_settings: {save_default_payment_method: 'on_subscription'},
        metadata,
        expand: ['latest_invoice.confirmation_secret'],
      }, {idempotencyKey: `sub-${user.id}-${key}-${new Date().toISOString().slice(0, 13)}`});
    }
    await applySubscription(db, subscription, log);
    const {rows: [updated]} = await db.query('SELECT * FROM users WHERE id = $1', [user.id]);
    const clientSecret = subscription.status === 'incomplete' ? subscription.latest_invoice?.confirmation_secret?.client_secret : null;
    return c.json({ok: true, plan: planJson(updated), ...(clientSecret && {requiresAction: true, clientSecret})});
  });

  // Cancel: a paid plan runs to the end of the period, then drops to Basic.
  app.post('/cancel', async c => {
    const {rows: [user]} = await db.query('SELECT * FROM users WHERE id = $1', [c.get('user').id]);
    if (user.stripe_subscription_id && services.stripe) {
      await services.stripe.subscriptions.update(user.stripe_subscription_id, {cancel_at_period_end: true});
      return c.json({ok: true, plan: planJson(user), endsAt: planJson(user).renewsAt});
    }
    await db.query(`UPDATE users SET plan_tier = 'basic', plan_size = 'single', plan_status = 'free', plan_renews_at = NULL WHERE id = $1`, [user.id]);
    return c.json({ok: true, plan: {tier: 'basic', size: 'single', status: 'free', renewsAt: null}});
  });

  return app;
}
