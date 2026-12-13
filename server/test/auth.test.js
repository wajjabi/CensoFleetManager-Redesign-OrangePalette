import {test} from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import {setup} from './helpers.js';

test('health reports ok and missing services', async () => {
  const {request} = await setup();
  const res = await request('GET', '/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.services.stripe, false);
  assert.equal(res.body.services.otp, 'dev');
});

test('send-code accepts UK mobiles in DEV_OTP mode and rejects others', async () => {
  const {request} = await setup();
  assert.deepEqual((await request('POST', '/auth/send-code', {body: {phone: '+44 7700 900123'}})).body, {ok: true});
  const bad = await request('POST', '/auth/send-code', {body: {phone: '02079460000'}});
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'invalid_input');
});

test('send-code returns 503 without Twilio or DEV_OTP', async () => {
  const {request} = await setup({env: {DEV_OTP: ''}});
  const res = await request('POST', '/auth/send-code', {body: {phone: '07700900123'}});
  assert.equal(res.status, 503);
  assert.equal(res.body.service, 'twilio');
});

test('verify with the dev code issues a JWT for the normalised phone', async () => {
  const {request} = await setup();
  const res = await request('POST', '/auth/verify', {body: {phone: '+447700900123', code: '123456'}});
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  const payload = jwt.verify(res.body.token, 'test-secret');
  assert.equal(payload.phone, '07700900123');

  // Same user on a second login with the 07 form.
  const again = await request('POST', '/auth/verify', {body: {phone: '07700 900123', code: '123456'}});
  assert.equal(jwt.decode(again.body.token).sub, payload.sub);
});

test('verify rejects a wrong code', async () => {
  const {request} = await setup();
  const res = await request('POST', '/auth/verify', {body: {phone: '07700900123', code: '000000'}});
  assert.equal(res.status, 401);
  assert.equal(res.body.error, 'invalid_code');
});

test('verify uses Twilio Verify when configured', async () => {
  const calls = [];
  const verify = {send: async p => calls.push(['send', p]), check: async (p, code) => code === '4321'};
  const {request} = await setup({env: {DEV_OTP: ''}, services: {verify}});
  await request('POST', '/auth/send-code', {body: {phone: '+447700900999'}});
  assert.deepEqual(calls, [['send', '07700900999']]);
  assert.equal((await request('POST', '/auth/verify', {body: {phone: '07700900999', code: '1111'}})).status, 401);
  assert.equal((await request('POST', '/auth/verify', {body: {phone: '07700900999', code: '4321'}})).status, 200);
});

test('auth endpoints are rate limited per phone', async () => {
  const {request} = await setup({env: {AUTH_RATE_PER_PHONE: '2'}});
  const send = () => request('POST', '/auth/send-code', {body: {phone: '07700900123'}});
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 200);
  const limited = await send();
  assert.equal(limited.status, 429);
  assert.ok(limited.body.retryAfter > 0);
  assert.match(limited.body.message, /^Too many attempts\. Try again in \d+ minutes?\.$/);
});

test('protected routes need a valid bearer token', async () => {
  const {request} = await setup();
  assert.equal((await request('GET', '/sync')).status, 401);
  assert.equal((await request('GET', '/sync', {token: 'nonsense'})).status, 401);
  const forged = jwt.sign({sub: 'x'}, 'other-secret');
  assert.equal((await request('GET', '/bookings', {token: forged})).status, 401);
});

test('admin routes need ADMIN_TOKEN', async () => {
  const {request, login} = await setup();
  const token = await login();
  assert.equal((await request('GET', '/admin/bookings', {token})).status, 401);
  assert.equal((await request('GET', '/admin/bookings', {token: 'admin-test'})).status, 200);
});

test('CORS allows app origins only', async () => {
  const {request} = await setup({env: {APP_ORIGINS: 'https://fleet.example.com'}});
  for (const origin of ['capacitor://localhost', 'http://localhost', 'https://fleet.example.com', 'http://localhost:5173']) {
    const res = await request('OPTIONS', '/auth/send-code', {headers: {origin, 'access-control-request-method': 'POST'}});
    assert.equal(res.headers.get('access-control-allow-origin'), origin, origin);
  }
  const evil = await request('OPTIONS', '/auth/send-code', {headers: {origin: 'https://evil.example', 'access-control-request-method': 'POST'}});
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
});
