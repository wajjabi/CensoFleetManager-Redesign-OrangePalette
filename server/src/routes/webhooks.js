import {Hono} from 'hono';
import {HttpError, unavailable} from '../lib/http.js';

const PI_STATUS = {
  'payment_intent.succeeded': 'succeeded',
  'payment_intent.processing': 'processing',
  'payment_intent.payment_failed': 'failed',
  'payment_intent.canceled': 'canceled',
  'payment_intent.requires_action': 'requires_action',
};

export function webhookRoutes({db, config, services, log}) {
  const app = new Hono();

  app.post('/stripe', async c => {
    const {stripe} = services;
    if (!stripe || !config.stripe.webhookSecret) throw unavailable('stripe', log);
    const signature = c.req.header('stripe-signature');
    const raw = await c.req.text();
    let event;
    try {
      event = await stripe.webhooks.constructEventAsync(raw, signature || '', config.stripe.webhookSecret);
    } catch (err) {
      log.warn('[stripe] webhook signature verification failed', err.message);
      throw new HttpError(400, 'invalid_signature');
    }
    await handleStripeEvent({db, stripe, log}, event);
    return c.json({received: true});
  });

  return app;
}

export async function handleStripeEvent({db, stripe, log}, event) {
  const obj = event.data.object;
  if (event.type === 'setup_intent.succeeded' && obj.customer && obj.payment_method) {
    // Make the newly saved card the default so /payments/pay charges it.
    await stripe.customers.update(obj.customer, {invoice_settings: {default_payment_method: obj.payment_method}});
    log.info(`[stripe] default card set for ${obj.customer}`);
    return;
  }
  const status = PI_STATUS[event.type];
  if (status) {
    const error = status === 'failed' ? obj.last_payment_error?.message || 'Payment failed' : null;
    const recordId = obj.metadata?.paymentRecordId || null;
    const {rowCount} = await db.query(
      `UPDATE payments SET status = $1, error = $2, stripe_payment_intent_id = $3, updated_at = now()
       WHERE stripe_payment_intent_id = $3 OR id = $4`,
      [status, error, obj.id, recordId],
    );
    if (!rowCount) log.warn(`[stripe] ${event.type} for unknown payment ${obj.id}`);
  }
}
