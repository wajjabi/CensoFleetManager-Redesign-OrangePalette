import {Hono} from 'hono';
import {z} from 'zod';
import {parseBody} from '../lib/http.js';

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
});

export const prefsJson = row => ({
  push: row.push_on, sms: row.sms_on, email: row.email_on, call: row.call_on,
  lead: row.lead_days, emailAddress: row.email_address,
});

export function notifyRoutes({db, config}) {
  const app = new Hono();

  app.put('/preferences', async c => {
    const p = await parseBody(c, PrefsSchema);
    const emailAddress = p.emailAddress || (typeof p.email === 'string' ? p.email : null);
    const lead = Math.min(365, parseLead(p.lead, config.scheduler.defaultLeadDays));
    const {rows: [row]} = await db.query(
      `INSERT INTO notify_prefs (user_id, push_on, sms_on, email_on, call_on, lead_days, email_address, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now())
       ON CONFLICT (user_id) DO UPDATE SET push_on = EXCLUDED.push_on, sms_on = EXCLUDED.sms_on, email_on = EXCLUDED.email_on,
         call_on = EXCLUDED.call_on, lead_days = EXCLUDED.lead_days,
         email_address = COALESCE(EXCLUDED.email_address, notify_prefs.email_address), updated_at = now()
       RETURNING *`,
      [c.get('user').id, p.push, p.sms, Boolean(p.email), p.call, lead, emailAddress],
    );
    return c.json({ok: true, preferences: prefsJson(row)});
  });

  app.get('/preferences', async c => {
    const {rows: [row]} = await db.query('SELECT * FROM notify_prefs WHERE user_id = $1', [c.get('user').id]);
    return c.json({ok: true, preferences: row ? prefsJson(row) : null});
  });

  return app;
}
