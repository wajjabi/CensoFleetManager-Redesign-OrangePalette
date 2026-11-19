import {Hono} from 'hono';
import {z} from 'zod';
import {HttpError, parseBody, newId, toPence, toPounds} from '../lib/http.js';

export const BOOKING_STATUSES = ['requested', 'quoted', 'confirmed', 'in_progress', 'completed', 'cancelled'];
const text = max => z.string().trim().max(max);

export const BookingSchema = z.object({
  id: text(64).optional(),
  car: text(40).min(1, 'Choose a car'),
  types: z.array(text(60).min(1)).min(1, 'Choose at least one service').max(20),
  dates: z.array(text(40).min(1)).max(14).default([]),
  first: text(40).optional().default(''),
  mode: text(40).optional().default(''),
  address: text(300).optional().default(''),
  notes: text(2000).optional().default(''),
});

export const AdminBookingPatch = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
  slot: text(100).nullable().optional(),
  garage: text(200).nullable().optional(),
  price: z.number().finite().min(0).max(100000).nullable().optional(),
}).refine(v => Object.keys(v).length > 0, 'Nothing to update');

export const bookingJson = row => ({
  id: row.id,
  car: row.car,
  types: row.types,
  dates: row.dates,
  first: row.first_choice,
  mode: row.mode,
  address: row.address,
  notes: row.notes,
  status: row.status,
  slot: row.slot,
  garage: row.garage,
  price: toPounds(row.price_pence),
  createdAt: new Date(row.created_at).toISOString(),
  updatedAt: new Date(row.updated_at).toISOString(),
  ...(row.phone ? {phone: row.phone} : {}),
});

export function bookingRoutes({db}) {
  const app = new Hono();

  app.post('/', async c => {
    const user = c.get('user');
    const b = await parseBody(c, BookingSchema);
    // A client-chosen id makes retries idempotent; ignore it if another user already owns it.
    let id = b.id || newId();
    if (b.id) {
      const {rows: [existing]} = await db.query('SELECT * FROM bookings WHERE id = $1', [b.id]);
      if (existing?.user_id === user.id) return c.json({ok: true, booking: bookingJson(existing)});
      if (existing) id = newId();
    }
    const {rows: [row]} = await db.query(
      `INSERT INTO bookings (id, user_id, car, types, dates, first_choice, mode, address, notes, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'requested') RETURNING *`,
      [id, user.id, b.car, JSON.stringify(b.types), JSON.stringify(b.dates), b.first, b.mode, b.address, b.notes],
    );
    return c.json({ok: true, booking: bookingJson(row)}, 201);
  });

  app.get('/', async c => {
    const {rows} = await db.query('SELECT * FROM bookings WHERE user_id = $1 ORDER BY created_at DESC', [c.get('user').id]);
    return c.json({ok: true, bookings: rows.map(bookingJson)});
  });

  // Customers can cancel their own booking until it is under way.
  app.post('/:id/cancel', async c => {
    const {rows: [row]} = await db.query('SELECT * FROM bookings WHERE id = $1 AND user_id = $2', [c.req.param('id'), c.get('user').id]);
    if (!row) throw new HttpError(404, 'not_found');
    if (['in_progress', 'completed'].includes(row.status)) throw new HttpError(409, 'too_late', {message: 'This booking can’t be cancelled now.'});
    if (row.status === 'cancelled') return c.json({ok: true, booking: bookingJson(row)});
    const updated = await patchBooking(db, row.id, {status: 'cancelled'});
    return c.json({ok: true, booking: bookingJson(updated)});
  });

  return app;
}

export async function patchBooking(db, id, patch) {
  const sets = [];
  const values = [];
  const add = (col, value) => { values.push(value); sets.push(`${col} = $${values.length}`); };
  if (patch.status !== undefined) add('status', patch.status);
  if (patch.slot !== undefined) add('slot', patch.slot);
  if (patch.garage !== undefined) add('garage', patch.garage);
  if (patch.price !== undefined) add('price_pence', patch.price === null ? null : toPence(patch.price));
  values.push(id);
  const {rows: [row]} = await db.query(`UPDATE bookings SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING *`, values);
  if (!row) throw new HttpError(404, 'not_found');
  return row;
}
