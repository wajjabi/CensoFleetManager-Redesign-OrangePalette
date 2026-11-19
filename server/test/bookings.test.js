import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';

const booking = {car: 'AB12CDE', types: ['Service', 'MOT'], dates: ['2026-12-03', '2026-12-04'], first: '2026-12-03', mode: 'collect', address: '1 High St, London', notes: 'Keys at reception'};

test('create and list bookings', async () => {
  const {request, login} = await setup();
  const token = await login();
  const res = await request('POST', '/bookings', {token, body: booking});
  assert.equal(res.status, 201);
  const b = res.body.booking;
  assert.ok(b.id);
  assert.equal(b.status, 'requested');
  assert.deepEqual(b.types, booking.types);
  assert.deepEqual(b.dates, booking.dates);
  assert.equal(b.first, booking.first);
  assert.equal(b.mode, 'collect');

  const other = await login('07700900555');
  assert.equal((await request('GET', '/bookings', {token: other})).body.bookings.length, 0);
  const mine = await request('GET', '/bookings', {token});
  assert.equal(mine.body.bookings.length, 1);
  assert.equal(mine.body.bookings[0].id, b.id);
});

test('client ids make booking creation idempotent', async () => {
  const {request, login} = await setup();
  const token = await login();
  const first = await request('POST', '/bookings', {token, body: {...booking, id: 'client-1'}});
  const retry = await request('POST', '/bookings', {token, body: {...booking, id: 'client-1'}});
  assert.equal(first.body.booking.id, 'client-1');
  assert.equal(retry.status, 200);
  assert.equal((await request('GET', '/bookings', {token})).body.bookings.length, 1);
});

test('booking validation', async () => {
  const {request, login} = await setup();
  const token = await login();
  const noTypes = await request('POST', '/bookings', {token, body: {...booking, types: []}});
  assert.equal(noTypes.status, 400);
  assert.equal(noTypes.body.issues[0].path, 'types');
  assert.equal((await request('POST', '/bookings', {token, body: {...booking, car: ''}})).status, 400);
  assert.equal((await request('POST', '/bookings', {token, body: {...booking, dates: 'tomorrow'}})).status, 400);
});

test('admin lists and updates bookings', async () => {
  const {request, login} = await setup();
  const token = await login();
  const {body: {booking: b}} = await request('POST', '/bookings', {token, body: booking});

  const list = await request('GET', '/admin/bookings', {token: 'admin-test'});
  assert.equal(list.body.bookings[0].phone, '07700900123');

  const patched = await request('PATCH', `/admin/bookings/${b.id}`, {token: 'admin-test', body: {status: 'confirmed', slot: '2026-12-03 09:00', garage: 'Kwik Fit Camden', price: 189.5}});
  assert.equal(patched.status, 200);
  assert.equal(patched.body.booking.status, 'confirmed');
  assert.equal(patched.body.booking.price, 189.5);
  assert.equal(patched.body.booking.garage, 'Kwik Fit Camden');

  const mine = await request('GET', '/bookings', {token});
  assert.equal(mine.body.bookings[0].slot, '2026-12-03 09:00');

  assert.equal((await request('PATCH', `/admin/bookings/${b.id}`, {token: 'admin-test', body: {status: 'teleported'}})).status, 400);
  assert.equal((await request('PATCH', '/admin/bookings/missing', {token: 'admin-test', body: {status: 'confirmed'}})).status, 404);
});

test('customers can cancel their own bookings only', async () => {
  const {request, login} = await setup();
  const token = await login();
  const {body: {booking: b}} = await request('POST', '/bookings', {token, body: booking});
  const other = await login('07700900555');
  assert.equal((await request('POST', `/bookings/${b.id}/cancel`, {token: other})).status, 404);
  const res = await request('POST', `/bookings/${b.id}/cancel`, {token});
  assert.equal(res.status, 200);
  assert.equal(res.body.booking.status, 'cancelled');
});
