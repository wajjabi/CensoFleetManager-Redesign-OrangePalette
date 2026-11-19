import {test} from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import {setup} from './helpers.js';

const reviewEnv = {NODE_ENV: 'production', DEV_OTP: '', REVIEW_PHONE: '+44 7700 900777', REVIEW_CODE: '246810'};

test('review login works in production without Twilio', async () => {
  const calls = [];
  const verify = {send: async p => calls.push(['send', p]), check: async (p, code) => { calls.push(['check', p]); return false; }};
  const {request, config} = await setup({env: reviewEnv, services: {verify}});
  assert.equal(config.devOtp, '');
  assert.deepEqual(config.review, {phone: '07700900777', code: '246810'});

  assert.deepEqual((await request('POST', '/auth/send-code', {body: {phone: '07700900777'}})).body, {ok: true});
  assert.equal((await request('POST', '/auth/verify', {body: {phone: '07700900777', code: '111111'}})).status, 401);
  const ok = await request('POST', '/auth/verify', {body: {phone: '+447700900777', code: '246810'}});
  assert.equal(ok.status, 200);
  assert.equal(jwt.decode(ok.body.token).phone, '07700900777');
  assert.deepEqual(calls, []);
});

test('review code does not work for other numbers', async () => {
  const verify = {send: async () => {}, check: async () => false};
  const {request} = await setup({env: reviewEnv, services: {verify}});
  const res = await request('POST', '/auth/verify', {body: {phone: '07700900123', code: '246810'}});
  assert.equal(res.status, 401);
  assert.equal(res.body.error, 'invalid_code');
});

test('review login is off when unset or incomplete', async () => {
  for (const env of [{}, {REVIEW_PHONE: '07700900777'}, {REVIEW_CODE: '246810'}, {REVIEW_PHONE: '02079460000', REVIEW_CODE: '246810'}, {REVIEW_PHONE: '07700900777', REVIEW_CODE: '12345'}]) {
    const {request, config} = await setup({env: {NODE_ENV: 'production', DEV_OTP: '', ...env}});
    assert.equal(config.review, null, JSON.stringify(env));
    assert.equal((await request('POST', '/auth/send-code', {body: {phone: '07700900777'}})).status, 503);
    assert.equal((await request('POST', '/auth/verify', {body: {phone: '07700900777', code: '246810'}})).status, 503);
  }
});

test('review login is still rate limited', async () => {
  const {request} = await setup({env: {...reviewEnv, AUTH_RATE_PER_PHONE: '2'}});
  const send = () => request('POST', '/auth/send-code', {body: {phone: '07700900777'}});
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 429);
  const verify = () => request('POST', '/auth/verify', {body: {phone: '07700900777', code: '246810'}});
  for (let i = 0; i < 4; i++) assert.equal((await verify()).status, 200);
  assert.equal((await verify()).status, 429);
});
