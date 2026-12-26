import {Hono} from 'hono';
import {z} from 'zod';
import {HttpError, parseBody, newId} from '../lib/http.js';

// Bug reports and beta feedback sent from the app. Staff triage them in the console: this is the bug tracker.
export const FEEDBACK_KINDS = ['bug', 'idea', 'praise', 'other'];
export const FEEDBACK_STATUSES = ['new', 'triaged', 'in_progress', 'fixed', 'wont_fix', 'duplicate'];
export const SEVERITIES = ['critical', 'major', 'minor', 'cosmetic'];

const text = max => z.string().trim().max(max);
const FeedbackSchema = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  message: text(4000).min(3, 'Tell us a little more'),
  screen: text(60).optional(),
  device: text(200).optional(),
  appVersion: text(40).optional(),
});
const FeedbackPatch = z.object({
  status: z.enum(FEEDBACK_STATUSES).optional(),
  severity: z.enum(SEVERITIES).nullable().optional(),
  staffNote: text(2000).nullable().optional(),
}).refine(v => Object.keys(v).length > 0, 'Nothing to update');

const feedbackJson = row => ({
  id: row.id, kind: row.kind, message: row.message, screen: row.screen, device: row.device, appVersion: row.app_version,
  severity: row.severity, status: row.status, staffNote: row.staff_note,
  createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString(),
  ...(row.email !== undefined ? {email: row.email, phone: row.phone} : {}),
});

export function feedbackRoutes({db}) {
  const app = new Hono();
  app.post('/', async c => {
    const f = await parseBody(c, FeedbackSchema);
    const {rows: [row]} = await db.query(
      'INSERT INTO feedback (id, user_id, kind, message, screen, device, app_version) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
      [newId(), c.get('user').id, f.kind, f.message, f.screen || null, f.device || null, f.appVersion || null],
    );
    return c.json({ok: true, feedback: feedbackJson(row)}, 201);
  });
  app.get('/', async c => {
    const {rows} = await db.query('SELECT * FROM feedback WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [c.get('user').id]);
    return c.json({ok: true, feedback: rows.map(feedbackJson)});
  });
  return app;
}

export function adminFeedbackRoutes({db}) {
  const app = new Hono();
  app.get('/', async c => {
    const where = [];
    const values = [];
    for (const key of ['status', 'kind', 'severity']) {
      const value = c.req.query(key);
      if (value) { values.push(value); where.push(`f.${key} = $${values.length}`); }
    }
    const {rows} = await db.query(
      `SELECT f.*, u.email, u.phone FROM feedback f LEFT JOIN users u ON u.id = f.user_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY f.created_at DESC LIMIT 500`,
      values,
    );
    return c.json({ok: true, feedback: rows.map(feedbackJson)});
  });
  app.patch('/:id', async c => {
    const p = await parseBody(c, FeedbackPatch);
    const sets = [];
    const values = [];
    const add = (col, value) => { values.push(value); sets.push(`${col} = $${values.length}`); };
    if (p.status !== undefined) add('status', p.status);
    if (p.severity !== undefined) add('severity', p.severity);
    if (p.staffNote !== undefined) add('staff_note', p.staffNote);
    values.push(c.req.param('id'));
    const {rows: [row]} = await db.query(`UPDATE feedback SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING *`, values);
    if (!row) throw new HttpError(404, 'not_found');
    return c.json({ok: true, feedback: feedbackJson(row)});
  });
  return app;
}
