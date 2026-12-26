import {Hono} from 'hono';
import {z} from 'zod';
import {HttpError, parseBody, newId} from '../lib/http.js';

// Garages and service providers the booking desk works with. Staff add them; customers can pick one when booking.
const text = max => z.string().trim().max(max);
const GarageSchema = z.object({
  name: text(120).min(1, 'Name is required'),
  address: text(300).optional().default(''),
  postcode: text(10).optional().default(''),
  phone: text(30).optional().default(''),
  email: text(200).optional().default(''),
  website: text(300).optional().default(''),
  services: z.array(text(60)).max(30).default([]),
  modes: z.array(z.enum(['collect', 'dropoff', 'mobile'])).max(3).default([]),
  rating: z.number().min(0).max(5).nullable().optional(),
  notes: text(2000).optional().default(''),
  active: z.boolean().default(true),
});
const GaragePatch = GarageSchema.partial();

// "NW1 7AB" -> outward "NW1", area "NW".
export const outwardOf = postcode => String(postcode || '').toUpperCase().replace(/\s+/g, '').replace(/\d[A-Z]{2}$/, '');
export const areaOf = postcode => (outwardOf(postcode).match(/^[A-Z]{1,2}/) || [''])[0];

export const garageJson = (row, {admin = false} = {}) => ({
  id: row.id, name: row.name, address: row.address, postcode: row.postcode, phone: row.phone, website: row.website,
  services: row.services, modes: row.modes, rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
  ...(admin && {email: row.email, notes: row.notes, active: row.active, area: row.area}),
});

export function garageRoutes({db}) {
  const app = new Hono();
  // ?service=MOT&postcode=NW1 7AB: active garages offering it, nearest postcode district first.
  app.get('/', async c => {
    const service = c.req.query('service');
    const postcode = c.req.query('postcode') || '';
    const {rows} = await db.query('SELECT * FROM garages WHERE active = true ORDER BY name');
    const outward = outwardOf(postcode);
    const area = areaOf(postcode);
    const score = row => (outward && outwardOf(row.postcode) === outward ? 0 : area && row.area === area ? 1 : 2);
    const list = rows
      .filter(row => !service || !row.services.length || row.services.includes(service))
      .sort((a, b) => score(a) - score(b) || (Number(b.rating) || 0) - (Number(a.rating) || 0))
      .slice(0, 30)
      .map(row => ({...garageJson(row), nearby: score(row) < 2}));
    return c.json({ok: true, garages: list});
  });
  return app;
}

export function adminGarageRoutes({db}) {
  const app = new Hono();
  app.get('/', async c => {
    const {rows} = await db.query('SELECT * FROM garages ORDER BY active DESC, name');
    return c.json({ok: true, garages: rows.map(row => garageJson(row, {admin: true}))});
  });
  app.post('/', async c => {
    const g = await parseBody(c, GarageSchema);
    const {rows: [row]} = await db.query(
      `INSERT INTO garages (id, name, address, postcode, area, phone, email, website, services, modes, rating, notes, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
      [newId(), g.name, g.address, g.postcode.toUpperCase(), areaOf(g.postcode), g.phone, g.email, g.website, JSON.stringify(g.services), JSON.stringify(g.modes), g.rating ?? null, g.notes, g.active],
    );
    return c.json({ok: true, garage: garageJson(row, {admin: true})}, 201);
  });
  app.patch('/:id', async c => {
    const g = await parseBody(c, GaragePatch);
    const sets = [];
    const values = [];
    const add = (col, value) => { values.push(value); sets.push(`${col} = $${values.length}`); };
    for (const key of ['name', 'address', 'phone', 'email', 'website', 'notes', 'active']) if (g[key] !== undefined) add(key, g[key]);
    if (g.postcode !== undefined) { add('postcode', g.postcode.toUpperCase()); add('area', areaOf(g.postcode)); }
    if (g.services !== undefined) add('services', JSON.stringify(g.services));
    if (g.modes !== undefined) add('modes', JSON.stringify(g.modes));
    if (g.rating !== undefined) add('rating', g.rating);
    if (!sets.length) throw new HttpError(400, 'invalid_input', {message: 'Nothing to update'});
    values.push(c.req.param('id'));
    const {rows: [row]} = await db.query(`UPDATE garages SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING *`, values);
    if (!row) throw new HttpError(404, 'not_found');
    return c.json({ok: true, garage: garageJson(row, {admin: true})});
  });
  app.delete('/:id', async c => {
    const {rowCount} = await db.query('DELETE FROM garages WHERE id = $1', [c.req.param('id')]);
    if (!rowCount) throw new HttpError(404, 'not_found');
    return c.json({ok: true});
  });
  return app;
}
