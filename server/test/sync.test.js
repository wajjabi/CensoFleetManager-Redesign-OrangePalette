import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';

const blob = {
  name: 'Sam',
  cars: [{reg: 'AB12CDE', make: 'Ford'}],
  reminders: [{id: 'r1', car: 'AB12CDE', category: 'MOT', due: '2026-12-01', done: false}],
  documents: [{id: 'd1', name: 'V5C.pdf', size: 1234}],
  bookings: [],
  notify: {sms: true, lead: 14},
};

test('GET /sync is empty for a new account', async () => {
  const {request, login} = await setup();
  const res = await request('GET', '/sync', {token: await login()});
  assert.deepEqual(res.body, {ok: true, data: null, updatedAt: null});
});

test('PUT then GET round-trips the account blob', async () => {
  const {request, login} = await setup();
  const token = await login();
  const updatedAt = '2026-11-18T10:00:00.000Z';
  const put = await request('PUT', '/sync', {token, body: {data: blob, updatedAt}});
  assert.equal(put.status, 200);
  assert.deepEqual(put.body, {ok: true, updatedAt});
  const get = await request('GET', '/sync', {token});
  assert.deepEqual(get.body, {ok: true, data: blob, updatedAt});
});

test('PUT accepts a bare blob with updatedAt in epoch ms', async () => {
  const {request, login} = await setup();
  const token = await login();
  const ms = Date.parse('2026-11-18T11:00:00Z');
  const put = await request('PUT', '/sync', {token, body: {...blob, updatedAt: ms}});
  assert.equal(put.status, 200);
  const get = await request('GET', '/sync', {token});
  assert.equal(get.body.updatedAt, '2026-11-18T11:00:00.000Z');
  assert.equal(get.body.data.updatedAt, undefined);
  assert.equal(get.body.data.name, 'Sam');
});

test('last write wins: older writes get 409 with the server copy', async () => {
  const {request, login} = await setup();
  const token = await login();
  await request('PUT', '/sync', {token, body: {data: {...blob, name: 'New'}, updatedAt: '2026-11-18T12:00:00Z'}});
  const stale = await request('PUT', '/sync', {token, body: {data: {...blob, name: 'Old'}, updatedAt: '2026-11-18T09:00:00Z'}});
  assert.equal(stale.status, 409);
  assert.equal(stale.body.conflict, true);
  assert.equal(stale.body.data.name, 'New');
  const newer = await request('PUT', '/sync', {token, body: {data: {...blob, name: 'Newest'}, updatedAt: '2026-11-18T13:00:00Z'}});
  assert.equal(newer.status, 200);
  assert.equal((await request('GET', '/sync', {token})).body.data.name, 'Newest');
});

test('sync data is isolated per user', async () => {
  const {request, login} = await setup();
  const a = await login('07700900001');
  const b = await login('07700900002');
  await request('PUT', '/sync', {token: a, body: {data: blob, updatedAt: Date.now()}});
  assert.equal((await request('GET', '/sync', {token: b})).body.data, null);
});

test('PUT /sync rejects malformed input', async () => {
  const {request, login} = await setup();
  const token = await login();
  assert.equal((await request('PUT', '/sync', {token, body: '{nope'})).status, 400);
  assert.equal((await request('PUT', '/sync', {token, body: {data: {cars: 'not-an-array'}}})).status, 400);
  assert.equal((await request('PUT', '/sync', {token, body: {data: blob, updatedAt: 'yesterday-ish'}})).status, 400);
});
