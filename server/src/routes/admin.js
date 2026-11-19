import {Hono} from 'hono';
import {z} from 'zod';
import {HttpError, parseBody} from '../lib/http.js';
import {paymentJson} from './payments.js';
import {bookingJson, patchBooking, AdminBookingPatch} from './bookings.js';

const FulfilSchema = z.object({note: z.string().trim().max(500).optional()}).default({});

export function adminRoutes({db}) {
  const app = new Hono();

  // ?status=succeeded&unfulfilled=true narrows the list to what still needs paying out.
  app.get('/payments', async c => {
    const where = [];
    const values = [];
    const status = c.req.query('status');
    if (status) { values.push(status); where.push(`p.status = $${values.length}`); }
    if (c.req.query('unfulfilled') === 'true') where.push('p.fulfilled_at IS NULL');
    const {rows} = await db.query(
      `SELECT p.*, u.phone FROM payments p LEFT JOIN users u ON u.id = p.user_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.created_at DESC LIMIT 500`,
      values,
    );
    return c.json({ok: true, payments: rows.map(paymentJson)});
  });

  app.post('/payments/:id/fulfilled', async c => {
    const id = c.req.param('id');
    let note;
    const raw = await c.req.text();
    if (raw.trim()) {
      let body;
      try { body = JSON.parse(raw); } catch { throw new HttpError(400, 'invalid_json'); }
      const parsed = FulfilSchema.safeParse(body);
      if (!parsed.success) throw new HttpError(400, 'invalid_input');
      note = parsed.data.note;
    }
    const {rows: [payment]} = await db.query('SELECT status FROM payments WHERE id = $1', [id]);
    if (!payment) throw new HttpError(404, 'not_found');
    if (payment.status !== 'succeeded') throw new HttpError(409, 'not_paid', {message: `Payment status is ${payment.status}; only succeeded payments can be fulfilled.`});
    await db.query('UPDATE payments SET fulfilled_at = COALESCE(fulfilled_at, now()), fulfilled_note = COALESCE($1, fulfilled_note), updated_at = now() WHERE id = $2', [note ?? null, id]);
    const {rows: [row]} = await db.query('SELECT p.*, u.phone FROM payments p LEFT JOIN users u ON u.id = p.user_id WHERE p.id = $1', [id]);
    return c.json({ok: true, payment: paymentJson(row)});
  });

  app.get('/bookings', async c => {
    const values = [];
    const status = c.req.query('status');
    if (status) values.push(status);
    const {rows} = await db.query(
      `SELECT b.*, u.phone FROM bookings b JOIN users u ON u.id = b.user_id ${status ? 'WHERE b.status = $1' : ''} ORDER BY b.created_at DESC LIMIT 500`,
      values,
    );
    return c.json({ok: true, bookings: rows.map(bookingJson)});
  });

  app.patch('/bookings/:id', async c => {
    const patch = await parseBody(c, AdminBookingPatch);
    const row = await patchBooking(db, c.req.param('id'), patch);
    return c.json({ok: true, booking: bookingJson(row)});
  });

  return app;
}
