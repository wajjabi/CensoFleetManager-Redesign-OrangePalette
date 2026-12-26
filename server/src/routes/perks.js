import {Hono} from 'hono';
import {z} from 'zod';
import {HttpError, parseBody, newId} from '../lib/http.js';
import {PERK_STATUSES, PERK_TYPES, hasTier, perks, periodStart, tiers} from '../lib/plans.js';
import {notifyCustomer} from '../lib/messaging.js';

const text = max => z.string().trim().max(max);
export const PerkSchema = z.object({
  id: text(64).optional(),
  type: z.enum(PERK_TYPES),
  car: text(40).optional().default(''),
  details: z.object({
    when: text(100).optional(),
    address: text(300).optional(),
    postcode: text(10).optional(),
    problem: text(1000).optional(),
    destination: text(200).optional(),
    currentInsurer: text(100).optional(),
    currentPrice: z.number().min(0).max(100000).optional(),
    renewal: text(20).optional(),
    goal: text(40).optional(),
    notes: text(2000).optional(),
  }).default({}),
});
const PerkPatch = z.object({
  status: z.enum(PERK_STATUSES).optional(),
  staffNote: text(1000).nullable().optional(),
}).refine(v => Object.keys(v).length > 0, 'Nothing to update');

export const perkJson = row => ({
  id: row.id, type: row.type, label: perks[row.type]?.label || row.type, car: row.car, details: row.details, status: row.status,
  staffNote: row.staff_note, createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString(),
  ...(row.email ? {email: row.email} : {}), ...(row.phone ? {phone: row.phone} : {}),
});

// How much of each perk this user has left in the current period.
export async function perkUsage(db, user, now = new Date()) {
  const usage = {};
  for (const [type, perk] of Object.entries(perks)) {
    const included = hasTier(user.plan_tier, perk.tier);
    const start = periodStart(perk.period, now);
    let used = 0;
    if (start) {
      const {rows: [row]} = await db.query(
        `SELECT count(*)::int AS n FROM perk_requests WHERE user_id = $1 AND type = $2 AND status <> 'cancelled' AND created_at >= $3`,
        [user.id, type, start],
      );
      used = row.n;
    }
    const next = start && new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + (perk.period === 'quarter' ? 3 : 1), 1));
    usage[type] = {
      included, needs: perk.tier, needsLabel: tiers[perk.tier].label, used, limit: perk.limit, period: perk.period,
      left: perk.limit === null ? null : Math.max(0, perk.limit - used),
      resetsOn: next ? next.toISOString().slice(0, 10) : null,
    };
  }
  return usage;
}

export function perkRoutes({db}) {
  const app = new Hono();

  app.get('/', async c => {
    const {rows: [user]} = await db.query('SELECT * FROM users WHERE id = $1', [c.get('user').id]);
    const {rows} = await db.query('SELECT * FROM perk_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [user.id]);
    return c.json({ok: true, requests: rows.map(perkJson), usage: await perkUsage(db, user)});
  });

  app.post('/', async c => {
    const input = await parseBody(c, PerkSchema);
    const {rows: [user]} = await db.query('SELECT * FROM users WHERE id = $1', [c.get('user').id]);
    if (input.id) {
      const {rows: [existing]} = await db.query('SELECT * FROM perk_requests WHERE id = $1', [input.id]);
      if (existing?.user_id === user.id) return c.json({ok: true, request: perkJson(existing)});
      if (existing) input.id = undefined;
    }
    const usage = (await perkUsage(db, user))[input.type];
    if (!usage.included) throw new HttpError(403, 'not_in_plan', {message: `${perks[input.type].label} comes with the ${usage.needsLabel} plan.`, needs: usage.needs});
    if (usage.left === 0) throw new HttpError(409, 'used_up', {message: `You’ve used this ${usage.period === 'quarter' ? 'quarter' : 'month'}’s ${perks[input.type].label.toLowerCase()}. It renews on ${usage.resetsOn}.`, resetsOn: usage.resetsOn});
    if (input.type === 'insurance') {
      const {rows: [open]} = await db.query(`SELECT id FROM perk_requests WHERE user_id = $1 AND type = 'insurance' AND status IN ('requested', 'scheduled')`, [user.id]);
      if (open) throw new HttpError(409, 'already_open', {message: 'We’re already looking at your insurance. We’ll be in touch soon.'});
    }
    const {rows: [row]} = await db.query(
      `INSERT INTO perk_requests (id, user_id, type, car, details) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [input.id || newId(), user.id, input.type, input.car, JSON.stringify(input.details)],
    );
    return c.json({ok: true, request: perkJson(row)}, 201);
  });

  app.post('/:id/cancel', async c => {
    const {rows: [row]} = await db.query('SELECT * FROM perk_requests WHERE id = $1 AND user_id = $2', [c.req.param('id'), c.get('user').id]);
    if (!row) throw new HttpError(404, 'not_found');
    if (row.status === 'done') throw new HttpError(409, 'too_late', {message: 'This has already been done.'});
    const {rows: [updated]} = await db.query(`UPDATE perk_requests SET status = 'cancelled', updated_at = now() WHERE id = $1 RETURNING *`, [row.id]);
    return c.json({ok: true, request: perkJson(updated)});
  });

  return app;
}

const perkUpdate = {scheduled: 'is booked in', done: 'is done', cancelled: 'has been cancelled'};

export function adminPerkRoutes(deps) {
  const {db} = deps;
  const app = new Hono();
  app.get('/', async c => {
    const status = c.req.query('status');
    const {rows} = await db.query(
      `SELECT p.*, u.phone, u.email FROM perk_requests p JOIN users u ON u.id = p.user_id ${status ? 'WHERE p.status = $1' : ''} ORDER BY p.created_at DESC LIMIT 500`,
      status ? [status] : [],
    );
    return c.json({ok: true, requests: rows.map(perkJson)});
  });
  app.patch('/:id', async c => {
    const patch = await parseBody(c, PerkPatch);
    const {rows: [before]} = await db.query('SELECT * FROM perk_requests WHERE id = $1', [c.req.param('id')]);
    if (!before) throw new HttpError(404, 'not_found');
    const {rows: [row]} = await db.query(
      `UPDATE perk_requests SET status = COALESCE($1, status), staff_note = CASE WHEN $2::boolean THEN $3 ELSE staff_note END, updated_at = now() WHERE id = $4 RETURNING *`,
      [patch.status ?? null, patch.staffNote !== undefined, patch.staffNote ?? null, before.id],
    );
    if (patch.status && patch.status !== before.status && perkUpdate[patch.status]) {
      const label = perks[row.type]?.label || 'Your request';
      await notifyCustomer(deps, row.user_id, {
        key: `perk:${row.id}`, version: patch.status,
        subject: `${label} ${perkUpdate[patch.status]}`,
        text: `${label}${row.car ? ` for ${row.car}` : ''} ${perkUpdate[patch.status]}.${row.staff_note ? ` ${row.staff_note}` : ''}`,
        data: {kind: 'perk', id: row.id},
      });
    }
    return c.json({ok: true, request: perkJson(row)});
  });
  return app;
}
