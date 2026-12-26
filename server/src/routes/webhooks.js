import {Hono} from 'hono';
import twilio from 'twilio';
import {HttpError, unavailable} from '../lib/http.js';
import {normalisePhone, isUkMobile} from '../lib/phone.js';
import {accountContext} from '../lib/assistant.js';
import {applySubscription} from './plans.js';

const escapeXml = s => String(s).replace(/[<>&'"]/g, ch => ({'<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'})[ch]);
const twiml = text => `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(text)}</Message></Response>`;
const londonToday = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/London'}).format(new Date());
const longDate = date => new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'long', timeZone: 'UTC'}).format(new Date(`${date}T12:00:00Z`));
const daysFrom = (today, date) => Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);

// Without the AI assistant, the WhatsApp secretary still answers with what's coming up.
export function dueSummary(context) {
  const open = context.reminders.filter(item => !item.done && item.due).sort((a, b) => a.due.localeCompare(b.due));
  const soon = open.filter(item => daysFrom(context.today, item.due) <= 60).slice(0, 6);
  if (!open.length) return 'Nothing is due on your cars yet. Add your MOT, tax and insurance dates in the app and I\'ll keep an eye on them.';
  const lines = (soon.length ? soon : open.slice(0, 3)).map(item => {
    const days = daysFrom(context.today, item.due);
    const when = days < 0 ? `${-days} days overdue` : days === 0 ? 'today' : days === 1 ? 'tomorrow' : `${longDate(item.due)} (${days} days)`;
    return `• ${item.title || item.category}${item.car ? ` – ${item.car}` : ''}: ${when}${item.amount ? `, £${item.amount}` : ''}`;
  });
  return `${soon.length ? 'Coming up in the next 60 days' : 'Next up'}:\n${lines.join('\n')}\n\nOpen Censo Fleet to pay, book or update anything.`;
}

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

  // WhatsApp secretary: Twilio posts each incoming WhatsApp message here; we reply in the same chat.
  app.post('/whatsapp', async c => {
    if (!services.whatsapp) throw unavailable('whatsapp', log);
    const params = Object.fromEntries(Object.entries(await c.req.parseBody()).map(([key, value]) => [key, String(value)]));
    const url = `${config.publicUrl}/webhooks/whatsapp`;
    if (!config.publicUrl || !twilio.validateRequest(services.twilioAuthToken, c.req.header('x-twilio-signature') || '', url, params)) {
      log.warn('[whatsapp] rejected a request with a bad or missing Twilio signature');
      throw new HttpError(403, 'invalid_signature');
    }
    const phone = normalisePhone(String(params.From || '').replace(/^whatsapp:/, ''));
    const question = String(params.Body || '').trim().slice(0, 2000);
    const reply = text => c.body(twiml(text), 200, {'content-type': 'text/xml'});
    if (!isUkMobile(phone)) return reply('Sorry, Censo Fleet works with UK mobile numbers only.');
    const {rows: [user]} = await db.query(
      `SELECT u.* FROM users u LEFT JOIN notify_prefs n ON n.user_id = u.id WHERE u.phone = $1 OR n.phone = $1 ORDER BY u.created_at LIMIT 1`,
      [phone],
    );
    if (!user) return reply('Hi! This number isn\'t linked to a Censo Fleet account yet. Add it under Account → Notifications in the app, then message again.');
    const {rows: [row]} = await db.query('SELECT data FROM account_data WHERE user_id = $1', [user.id]);
    const context = accountContext(row?.data || {}, user, londonToday());
    if (!services.ai || !question) return reply(dueSummary(context));
    try {
      const {reply: answer, proposals} = await services.ai.chat({messages: [{role: 'user', content: `${question}\n\n(Sent by WhatsApp: reply in plain text under 1,000 characters, no markdown.)`}], context});
      return reply(`${answer}${proposals.length ? '\n\nOpen the Assistant in the app to approve what I\'ve suggested.' : ''}`.slice(0, 1500));
    } catch (err) {
      log.error('[whatsapp] assistant failed', err.message);
      return reply(dueSummary(context));
    }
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
  if (event.type.startsWith('customer.subscription.')) {
    await applySubscription(db, obj, log);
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
