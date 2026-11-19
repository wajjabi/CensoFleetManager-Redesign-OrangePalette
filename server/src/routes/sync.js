import {Hono} from 'hono';
import {z} from 'zod';
import {HttpError} from '../lib/http.js';

const timestamp = z.union([z.number(), z.string()]).optional()
  .transform((v, ctx) => {
    if (v === undefined || v === '') return undefined;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({code: 'custom', message: 'updatedAt must be an ISO date or epoch milliseconds'});
      return z.NEVER;
    }
    return d;
  });

// The account blob: name, cars, reminders, documents (metadata), bookings, notify. Extra keys are kept.
const Blob = z.object({
  name: z.string().optional(),
  cars: z.array(z.any()).optional(),
  reminders: z.array(z.any()).optional(),
  documents: z.array(z.any()).optional(),
  bookings: z.array(z.any()).optional(),
  notify: z.record(z.string(), z.any()).optional(),
}).passthrough();

export function syncRoutes({db}) {
  const app = new Hono();

  app.get('/', async c => {
    const user = c.get('user');
    const {rows: [row]} = await db.query('SELECT data, updated_at FROM account_data WHERE user_id = $1', [user.id]);
    if (!row) return c.json({ok: true, data: null, updatedAt: null});
    return c.json({ok: true, data: row.data, updatedAt: new Date(row.updated_at).toISOString()});
  });

  // Accepts either {data: {...}, updatedAt} or the bare blob with an updatedAt key.
  app.put('/', async c => {
    const user = c.get('user');
    let body;
    try {
      body = await c.req.json();
    } catch {
      throw new HttpError(400, 'invalid_json');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid_input');
    const wrapped = body.data && typeof body.data === 'object' && !Array.isArray(body.data);
    const rawData = wrapped ? body.data : body;
    const ts = timestamp.safeParse(body.updatedAt ?? rawData.updatedAt);
    const blob = Blob.safeParse(rawData);
    if (!ts.success || !blob.success) {
      const issues = [...(ts.error?.issues || []), ...(blob.error?.issues || [])];
      throw new HttpError(400, 'invalid_input', {issues: issues.map(i => ({path: i.path.join('.'), message: i.message}))});
    }
    const updatedAt = ts.data || new Date();
    const data = {...blob.data};
    delete data.updatedAt;

    const {rows: [current]} = await db.query('SELECT data, updated_at FROM account_data WHERE user_id = $1', [user.id]);
    if (current && new Date(current.updated_at) > updatedAt) {
      // Last write wins: the server copy is newer, hand it back so the client can adopt it.
      return c.json({ok: false, conflict: true, data: current.data, updatedAt: new Date(current.updated_at).toISOString()}, 409);
    }
    await db.query(
      `INSERT INTO account_data (user_id, data, updated_at, received_at) VALUES ($1, $2, $3, now())
       ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at, received_at = now()`,
      [user.id, JSON.stringify(data), updatedAt],
    );
    return c.json({ok: true, updatedAt: updatedAt.toISOString()});
  });

  return app;
}
