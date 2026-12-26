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
  garageId: text(64).nullable().optional(),
});

export const AdminBookingPatch = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
  slot: text(100).nullable().optional(),
  garage: text(200).nullable().optional(),
  price: z.number().finite().min(0).max(100000).nullable().optional(),
  reference: text(60).nullable().optional(),
  garageId: text(64).nullable().optional(),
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
  reference: row.reference || null,
  garageId: row.garage_id || null,
  createdAt: new Date(row.created_at).toISOString(),
  updatedAt: new Date(row.updated_at).toISOString(),
  ...(row.phone ? {phone: row.phone} : {}),
  ...(row.email ? {email: row.email} : {}),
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
    // A garage the customer picked from the list; the desk still confirms it.
    const {rows: [garage]} = b.garageId ? await db.query('SELECT name FROM garages WHERE id = $1 AND active = true', [b.garageId]) : {rows: []};
    if (b.garageId && !garage) b.garageId = null;
    const {rows: [row]} = await db.query(
      `INSERT INTO bookings (id, user_id, car, types, dates, first_choice, mode, address, notes, status, garage_id, garage)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'requested', $10, $11) RETURNING *`,
      [id, user.id, b.car, JSON.stringify(b.types), JSON.stringify(b.dates), b.first, b.mode, b.address, b.notes, b.garageId || null, garage?.name || null],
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
  if (patch.reference !== undefined) add('reference', patch.reference);
  if (patch.garageId !== undefined) add('garage_id', patch.garageId);
  values.push(id);
  const {rows: [row]} = await db.query(`UPDATE bookings SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING *`, values);
  if (!row) throw new HttpError(404, 'not_found');
  return row;
}

const slotText = slot => {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?$/.exec(slot || '');
  if (!m) return slot || '';
  const day = new Intl.DateTimeFormat('en-GB', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'}).format(new Date(`${m[1]}T12:00:00Z`));
  return m[2] ? `${day} at ${m[2]}` : day;
};
const money = pence => new Intl.NumberFormat('en-GB', {style: 'currency', currency: 'GBP'}).format(pence / 100);

// What to tell the customer when the desk moves a booking on. null = nothing worth a message.
export function bookingUpdateMessage(row) {
  const what = (row.types || []).join(' & ') || 'Booking';
  const car = row.car ? ` for ${row.car}` : '';
  const details = [row.slot && slotText(row.slot), row.garage, row.price_pence !== null && row.price_pence !== undefined && money(row.price_pence)].filter(Boolean).join(' · ');
  switch (row.status) {
    case 'quoted': return {subject: `${what}${car}: your quote is ready`, text: `Your ${what.toLowerCase()}${car} has a quote${details ? `: ${details}` : ''}. Open the app to see it.`};
    case 'confirmed': return {subject: `${what}${car} is confirmed`, text: `Your ${what.toLowerCase()}${car} is confirmed${details ? `: ${details}` : ''}.${row.reference ? ` Reference ${row.reference}.` : ''}`};
    case 'in_progress': return {subject: `${what}${car} is under way`, text: `Work on your ${what.toLowerCase()}${car} has started.`};
    case 'completed': return {subject: `${what}${car} is done`, text: `Your ${what.toLowerCase()}${car} is complete.${details ? ` ${details}.` : ''}`};
    case 'cancelled': return {subject: `${what}${car} was cancelled`, text: `Your ${what.toLowerCase()}${car} has been cancelled. Get in touch if that's a surprise.`};
    default: return null;
  }
}
