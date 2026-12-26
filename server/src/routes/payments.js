import {Hono} from 'hono';
import {z} from 'zod';
import {HttpError, parseBody, newId, unavailable, toPence, toPounds} from '../lib/http.js';

const MAX_AMOUNT = 10000;
const MAX_FEE = 500;

const pounds = (max, {allowZero}) => z.preprocess(
  v => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v),
  z.number({message: 'Must be a number of pounds'}).finite()
    .refine(n => (allowZero ? n >= 0 : n > 0), allowZero ? 'Must not be negative' : 'Must be more than zero')
    .refine(n => n <= max, `Must be at most £${max}`)
    .refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Use at most 2 decimal places'),
);

export const PaySchema = z.object({
  ref: z.string().trim().min(1, 'Reference is required').max(100),
  amount: pounds(MAX_AMOUNT, {allowZero: false}),
  fee: pounds(MAX_FEE, {allowZero: true}),
  description: z.string().trim().max(300).optional().default(''),
});

export const paymentJson = row => ({
  id: row.id,
  ref: row.ref,
  description: row.description,
  amount: toPounds(row.amount_pence),
  fee: toPounds(row.fee_pence),
  total: toPounds(row.total_pence),
  currency: row.currency,
  status: row.status,
  paymentId: row.stripe_payment_intent_id,
  error: row.error,
  fulfilledAt: row.fulfilled_at ? new Date(row.fulfilled_at).toISOString() : null,
  fulfilledNote: row.fulfilled_note,
  createdAt: new Date(row.created_at).toISOString(),
  ...(row.phone ? {phone: row.phone} : {}),
});

async function ensureCustomer(db, stripe, user) {
  if (user.stripe_customer_id) return user.stripe_customer_id;
  const customer = await stripe.customers.create({phone: user.phone, metadata: {userId: user.id}}, {idempotencyKey: `customer-${user.id}`});
  await db.query('UPDATE users SET stripe_customer_id = $1 WHERE id = $2', [customer.id, user.id]);
  return customer.id;
}

export async function defaultPaymentMethod(stripe, customerId) {
  const customer = await stripe.customers.retrieve(customerId);
  const pm = customer.invoice_settings?.default_payment_method;
  if (pm) return typeof pm === 'string' ? pm : pm.id;
  const {data} = await stripe.paymentMethods.list({customer: customerId, type: 'card', limit: 1});
  return data[0]?.id || null;
}

export function paymentRoutes({db, services, log}) {
  const app = new Hono();

  app.post('/setup-intent', async c => {
    const {stripe} = services;
    if (!stripe) throw unavailable('stripe', log);
    const user = c.get('user');
    const customerId = await ensureCustomer(db, stripe, user);
    const intent = await stripe.setupIntents.create({customer: customerId, usage: 'off_session', payment_method_types: ['card'], metadata: {userId: user.id}});
    return c.json({clientSecret: intent.client_secret, customerId});
  });

  app.post('/pay', async c => {
    const input = await parseBody(c, PaySchema); // validate before the service check so bad input is always 400
    const {stripe} = services;
    if (!stripe) throw unavailable('stripe', log);
    const user = c.get('user');
    if (!user.stripe_customer_id) throw new HttpError(409, 'no_card', {message: 'Add a card before paying.'});
    const paymentMethod = await defaultPaymentMethod(stripe, user.stripe_customer_id);
    if (!paymentMethod) throw new HttpError(409, 'no_card', {message: 'Add a card before paying.'});

    const amountPence = toPence(input.amount);
    const feePence = toPence(input.fee);
    const totalPence = amountPence + feePence;
    const id = newId();
    await db.query(
      `INSERT INTO payments (id, user_id, ref, description, amount_pence, fee_pence, total_pence, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')`,
      [id, user.id, input.ref, input.description, amountPence, feePence, totalPence],
    );
    const update = (status, piId, error = null) => db.query(
      'UPDATE payments SET status = $1, stripe_payment_intent_id = COALESCE($2, stripe_payment_intent_id), error = $3, updated_at = now() WHERE id = $4',
      [status, piId, error, id],
    );

    try {
      const intent = await stripe.paymentIntents.create({
        amount: totalPence,
        currency: 'gbp',
        customer: user.stripe_customer_id,
        payment_method: paymentMethod,
        off_session: true,
        confirm: true,
        description: input.description || `Payment ${input.ref}`,
        metadata: {ref: input.ref, amount: input.amount.toFixed(2), fee: input.fee.toFixed(2), paymentRecordId: id, userId: user.id},
      }, {idempotencyKey: `pay-${id}`});
      if (intent.status === 'requires_action') {
        await update('requires_action', intent.id);
        return c.json({ok: false, requiresAction: true, clientSecret: intent.client_secret, paymentId: intent.id, status: intent.status});
      }
      await update(intent.status, intent.id);
      return c.json({ok: intent.status === 'succeeded' || intent.status === 'processing', paymentId: intent.id, status: intent.status});
    } catch (err) {
      const pi = err.raw?.payment_intent || err.payment_intent;
      if (err.code === 'authentication_required' && pi) {
        await update('requires_action', pi.id);
        return c.json({ok: false, requiresAction: true, clientSecret: pi.client_secret, paymentId: pi.id, status: 'requires_action'});
      }
      if (err.type === 'StripeCardError') {
        await update('failed', pi?.id || null, err.message);
        return c.json({ok: false, error: 'card_declined', message: err.message, paymentId: pi?.id || null, status: 'failed'}, 402);
      }
      await update('failed', pi?.id || null, err.message);
      log.error('[payments] Stripe error', err.message);
      throw new HttpError(502, 'payment_failed', {message: 'The payment could not be processed. You have not been charged.'});
    }
  });

  app.get('/', async c => {
    const {rows} = await db.query('SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC', [c.get('user').id]);
    return c.json({ok: true, payments: rows.map(paymentJson)});
  });

  return app;
}
