import {Hono} from 'hono';
import {z} from 'zod';
import {HttpError, parseBody} from '../lib/http.js';
import {paymentJson} from './payments.js';
import {bookingJson, bookingUpdateMessage, patchBooking, AdminBookingPatch} from './bookings.js';
import {notifyCustomer} from '../lib/messaging.js';
import {adminPerkRoutes} from './perks.js';
import {adminGarageRoutes} from './garages.js';
import {adminFeedbackRoutes} from './feedback.js';

const FulfilSchema = z.object({note: z.string().trim().max(500).optional()}).default({});

export function adminRoutes(deps) {
  const {db} = deps;
  const app = new Hono();
  app.route('/perks', adminPerkRoutes(deps));
  app.route('/garages', adminGarageRoutes(deps));
  app.route('/feedback', adminFeedbackRoutes(deps));

  // ?status=succeeded&unfulfilled=true narrows the list to what still needs paying out.
  app.get('/payments', async c => {
    const where = [];
    const values = [];
    const status = c.req.query('status');
    if (status) { values.push(status); where.push(`p.status = $${values.length}`); }
    if (c.req.query('unfulfilled') === 'true') where.push('p.fulfilled_at IS NULL');
    const {rows} = await db.query(
      `SELECT p.*, u.phone, u.email FROM payments p LEFT JOIN users u ON u.id = p.user_id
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
    const {rows: [row]} = await db.query('SELECT p.*, u.phone, u.email FROM payments p LEFT JOIN users u ON u.id = p.user_id WHERE p.id = $1', [id]);
    return c.json({ok: true, payment: paymentJson(row)});
  });

  // Counts for the staff console's front page.
  app.get('/summary', async c => {
    const one = async sql => (await db.query(sql)).rows[0].n;
    return c.json({ok: true, summary: {
      users: await one('SELECT count(*)::int AS n FROM users'),
      paidPlans: await one(`SELECT count(*)::int AS n FROM users WHERE plan_tier <> 'basic' OR plan_size <> 'single'`),
      paymentsToFulfil: await one(`SELECT count(*)::int AS n FROM payments WHERE status = 'succeeded' AND fulfilled_at IS NULL`),
      openBookings: await one(`SELECT count(*)::int AS n FROM bookings WHERE status IN ('requested', 'quoted', 'confirmed', 'in_progress')`),
      openPerks: await one(`SELECT count(*)::int AS n FROM perk_requests WHERE status IN ('requested', 'scheduled')`),
      newFeedback: await one(`SELECT count(*)::int AS n FROM feedback WHERE status = 'new'`),
      garages: await one('SELECT count(*)::int AS n FROM garages WHERE active = true'),
    }});
  });

  // Customers, for support. Plan and contact only; account data stays private.
  app.get('/users', async c => {
    const {rows} = await db.query(
      `SELECT u.id, u.email, u.phone, u.plan_tier, u.plan_size, u.plan_status, u.created_at, a.updated_at AS synced_at
       FROM users u LEFT JOIN account_data a ON a.user_id = u.id ORDER BY u.created_at DESC LIMIT 500`,
    );
    return c.json({ok: true, users: rows.map(row => ({id: row.id, email: row.email, phone: row.phone, plan: `${row.plan_tier}/${row.plan_size}`, planStatus: row.plan_status,
      createdAt: new Date(row.created_at).toISOString(), syncedAt: row.synced_at ? new Date(row.synced_at).toISOString() : null}))});
  });

  app.get('/bookings', async c => {
    const values = [];
    const status = c.req.query('status');
    if (status) values.push(status);
    const {rows} = await db.query(
      `SELECT b.*, u.phone, u.email FROM bookings b JOIN users u ON u.id = b.user_id ${status ? 'WHERE b.status = $1' : ''} ORDER BY b.created_at DESC LIMIT 500`,
      values,
    );
    return c.json({ok: true, bookings: rows.map(bookingJson)});
  });

  app.patch('/bookings/:id', async c => {
    const patch = await parseBody(c, AdminBookingPatch);
    const row = await patchBooking(db, c.req.param('id'), patch);
    // Tell the customer once per new status (quote ready, confirmed, done...).
    const message = row.status !== row.notified_status && bookingUpdateMessage(row);
    if (message) {
      await notifyCustomer(deps, row.user_id, {key: `booking:${row.id}`, version: row.status, ...message, data: {kind: 'booking', id: row.id}});
      await db.query('UPDATE bookings SET notified_status = $1 WHERE id = $2', [row.status, row.id]);
    }
    return c.json({ok: true, booking: bookingJson(row)});
  });

  return app;
}
