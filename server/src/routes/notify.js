import {Hono} from 'hono';
import {z} from 'zod';
import {parseBody} from '../lib/http.js';
import {isUkMobile, normalisePhone} from '../lib/phone.js';

// lead: days before the due date, as a number or text like "14 days before" / "2 weeks".
export const parseLead = (value, fallback) => {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.round(value));
  const m = String(value ?? '').match(/(\d+)\s*(day|week|month)?/i);
  if (!m) return fallback;
  const n = Number(m[1]);
  const unit = (m[2] || 'day').toLowerCase();
  return unit === 'week' ? n * 7 : unit === 'month' ? n * 30 : n;
};

const PrefsSchema = z.object({
  push: z.boolean().default(false),
  sms: z.boolean().default(false),
  email: z.union([z.boolean(), z.string().email()]).default(false),
  call: z.boolean().default(false),
  lead: z.union([z.number().min(0).max(365), z.string().max(40)]).optional(),
  emailAddress: z.string().email().optional(),
  whatsapp: z.boolean().default(false),
  phone: z.string().refine(v => v === '' || isUkMobile(v), 'Enter a UK mobile number').transform(v => (v ? normalisePhone(v) : '')).optional(),
});
const DeviceSchema = z.object({token: z.string().trim().min(10).max(4096), platform: z.enum(['ios', 'android', 'web'])});

export const prefsJson = row => ({
  push: row.push_on, sms: row.sms_on, email: row.email_on, call: row.call_on,
  lead: row.lead_days, emailAddress: row.email_address, whatsapp: row.whatsapp_on, phone: row.phone || null,
});

export function notifyRoutes({db, config}) {
  const app = new Hono();

  app.put('/preferences', async c => {
    const p = await parseBody(c, PrefsSchema);
    const emailAddress = p.emailAddress || (typeof p.email === 'string' ? p.email : null);
    const lead = Math.min(365, parseLead(p.lead, config.scheduler.defaultLeadDays));
    const {rows: [row]} = await db.query(
      `INSERT INTO notify_prefs (user_id, push_on, sms_on, email_on, call_on, lead_days, email_address, whatsapp_on, phone, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
       ON CONFLICT (user_id) DO UPDATE SET push_on = EXCLUDED.push_on, sms_on = EXCLUDED.sms_on, email_on = EXCLUDED.email_on,
         call_on = EXCLUDED.call_on, lead_days = EXCLUDED.lead_days, whatsapp_on = EXCLUDED.whatsapp_on,
         email_address = COALESCE(EXCLUDED.email_address, notify_prefs.email_address),
         phone = CASE WHEN $10::boolean THEN EXCLUDED.phone ELSE notify_prefs.phone END, updated_at = now()
       RETURNING *`,
      [c.get('user').id, p.push, p.sms, Boolean(p.email), p.call, lead, emailAddress, p.whatsapp, p.phone || null, p.phone !== undefined],
    );
    return c.json({ok: true, preferences: prefsJson(row)});
  });

  app.get('/preferences', async c => {
    const {rows: [row]} = await db.query('SELECT * FROM notify_prefs WHERE user_id = $1', [c.get('user').id]);
    return c.json({ok: true, preferences: row ? prefsJson(row) : null});
  });

  // Phones that receive push notifications. The app registers its FCM token after the person allows notifications.
  app.post('/devices', async c => {
    const {token, platform} = await parseBody(c, DeviceSchema);
    await db.query(
      `INSERT INTO device_tokens (token, user_id, platform) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now()`,
      [token, c.get('user').id, platform],
    );
    return c.json({ok: true});
  });
  app.delete('/devices/:token', async c => {
    await db.query('DELETE FROM device_tokens WHERE token = $1 AND user_id = $2', [c.req.param('token'), c.get('user').id]);
    return c.json({ok: true});
  });

  // The inbox: every reminder and update we've sent, newest first, one entry per message (not per channel).
  app.get('/inbox', async c => {
    const {rows} = await db.query(
      `SELECT reminder_key, due, message, channel, sent_at FROM notifications_sent WHERE user_id = $1 AND message IS NOT NULL ORDER BY sent_at DESC LIMIT 400`,
      [c.get('user').id],
    );
    const seen = new Map();
    for (const row of rows) {
      const key = `${row.reminder_key}|${row.due}`;
      const entry = seen.get(key) || {id: key, key: row.reminder_key, version: row.due, subject: row.message.split('\n')[0], text: row.message.split('\n').slice(1).join('\n'), sentAt: new Date(row.sent_at).toISOString(), channels: []};
      if (row.channel !== 'inbox') entry.channels.push(row.channel);
      if (new Date(row.sent_at) > new Date(entry.sentAt)) entry.sentAt = new Date(row.sent_at).toISOString();
      seen.set(key, entry);
    }
    return c.json({ok: true, messages: [...seen.values()].slice(0, 100)});
  });

  return app;
}
