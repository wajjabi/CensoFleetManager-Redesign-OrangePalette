import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';

async function seed(db, request, token) {
  await request('PUT', '/sync', {token, body: {data: {name: 'Sam', cars: [{reg: 'AB12CDE'}]}, updatedAt: Date.now()}});
  await request('POST', '/bookings', {token, body: {car: 'AB12CDE', types: ['mot'], dates: ['2026-12-01'], first: '2026-12-01', mode: 'collect', address: '1 High St', notes: ''}});
  await request('PUT', '/notify/preferences', {token, body: {push: false, sms: true, email: false, call: false, lead: 7}});
}

test('DELETE /account removes user data, anonymises payments and revokes the token', async () => {
  const deleted = [];
  const stripe = {customers: {del: async id => { deleted.push(id); return {id, deleted: true}; }}};
  const {db, request, login} = await setup({services: {stripe}});
  const token = await login('07700900123');
  const other = await login('07700900456');
  const {rows: [user]} = await db.query("SELECT id FROM users WHERE phone = '07700900123'");
  await db.query("UPDATE users SET stripe_customer_id = 'cus_del' WHERE id = $1", [user.id]);
  await seed(db, request, token);
  await seed(db, request, other);
  await db.query(`INSERT INTO payments (id, user_id, ref, amount_pence, fee_pence, total_pence, status, stripe_payment_intent_id)
                  VALUES ('pay1', $1, 'PCN1', 6500, 250, 6750, 'succeeded', 'pi_keep')`, [user.id]);
  await db.query("INSERT INTO notifications_sent (user_id, reminder_key, due, channel) VALUES ($1, 'mot', '2026-12-01', 'sms')", [user.id]);

  assert.equal((await request('DELETE', '/account')).status, 401);
  const res = await request('DELETE', '/account', {token});
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {ok: true});
  assert.deepEqual(deleted, ['cus_del']);

  for (const table of ['users', 'account_data', 'bookings', 'notify_prefs', 'notifications_sent']) {
    const col = table === 'users' ? 'id' : 'user_id';
    const {rows} = await db.query(`SELECT 1 FROM ${table} WHERE ${col} = $1`, [user.id]);
    assert.equal(rows.length, 0, table);
  }
  const {rows: [pay]} = await db.query("SELECT * FROM payments WHERE id = 'pay1'");
  assert.equal(pay.user_id, null);
  assert.equal(pay.total_pence, 6750);
  assert.equal(pay.stripe_payment_intent_id, 'pi_keep');
  assert.ok(pay.user_deleted_at);

  // Admin still sees the anonymised payment, without a phone.
  const admin = await request('GET', '/admin/payments', {token: 'admin-test'});
  const listed = admin.body.payments.find(p => p.id === 'pay1');
  assert.ok(listed);
  assert.equal(listed.phone, undefined);

  // Old token no longer works.
  assert.equal((await request('GET', '/sync', {token})).status, 401);
  assert.equal((await request('DELETE', '/account', {token})).status, 401);

  // Other users are untouched.
  assert.equal((await request('GET', '/sync', {token: other})).body.data.name, 'Sam');
  assert.equal((await request('GET', '/bookings', {token: other})).body.bookings.length, 1);

  // Signing in again creates a fresh, empty account.
  const fresh = await login('07700900123');
  assert.equal((await request('GET', '/sync', {token: fresh})).body.data, null);
});

test('DELETE /account succeeds when Stripe customer deletion fails or Stripe is off', async () => {
  const stripe = {customers: {del: async () => { throw new Error('stripe down'); }}};
  for (const services of [{stripe}, {}]) {
    const {db, request, login} = await setup({services});
    const token = await login();
    await db.query("UPDATE users SET stripe_customer_id = 'cus_x'");
    const res = await request('DELETE', '/account', {token});
    assert.equal(res.status, 200);
    assert.equal((await db.query('SELECT 1 FROM users')).rows.length, 0);
  }
});
