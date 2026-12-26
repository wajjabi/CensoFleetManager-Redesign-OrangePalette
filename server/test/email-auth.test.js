import {test} from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import {setup} from './helpers.js';

// A fake Resend that remembers what it sent.
const mailbox = () => {
  const sent = [];
  return {sent, send: async message => { sent.push(message); return {id: 'msg'}; }, code: () => sent.at(-1).subject.match(/\d{6}/)[0]};
};

test('email login: a code is emailed, works once, and issues a token for the email', async () => {
  const email = mailbox();
  const {request} = await setup({env: {DEV_OTP: ''}, services: {email}});
  const send = await request('POST', '/auth/email/send-code', {body: {email: '  Sam@Example.com '}});
  assert.deepEqual(send.body, {ok: true});
  assert.equal(email.sent[0].to, 'sam@example.com');
  assert.match(email.sent[0].text, /expires in 10 minutes/);

  const code = email.code();
  const ok = await request('POST', '/auth/email/verify', {body: {email: 'sam@example.com', code}});
  assert.equal(ok.status, 200);
  const payload = jwt.verify(ok.body.token, 'test-secret');
  assert.equal(payload.email, 'sam@example.com');
  assert.equal(payload.phone, undefined);

  const reused = await request('POST', '/auth/email/verify', {body: {email: 'sam@example.com', code}});
  assert.equal(reused.status, 401, 'a code works only once');

  // Signing in again later reaches the same user, and the token works on protected routes.
  await request('POST', '/auth/email/send-code', {body: {email: 'sam@example.com'}});
  const again = await request('POST', '/auth/email/verify', {body: {email: 'SAM@example.com', code: email.code()}});
  assert.equal(jwt.decode(again.body.token).sub, payload.sub);
  assert.equal((await request('GET', '/sync', {token: again.body.token})).status, 200);
});

test('email login rejects wrong codes, and locks the code after five tries', async () => {
  const email = mailbox();
  const {request} = await setup({env: {DEV_OTP: '', AUTH_RATE_PER_PHONE: '50'}, services: {email}});
  await request('POST', '/auth/email/send-code', {body: {email: 'sam@example.com'}});
  const real = email.code();
  const wrong = real === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) {
    const res = await request('POST', '/auth/email/verify', {body: {email: 'sam@example.com', code: wrong}});
    assert.equal(res.status, 401);
    assert.equal(res.body.message, 'That code is wrong or has expired.');
  }
  const locked = await request('POST', '/auth/email/verify', {body: {email: 'sam@example.com', code: real}});
  assert.equal(locked.status, 401, 'the right code no longer works after five wrong ones');
});

test('email login codes expire after ten minutes', async () => {
  const email = mailbox();
  const {request, db} = await setup({env: {DEV_OTP: ''}, services: {email}});
  await request('POST', '/auth/email/send-code', {body: {email: 'sam@example.com'}});
  await db.query("UPDATE login_codes SET expires_at = $1 WHERE email = 'sam@example.com'", [new Date(Date.now() - 1000)]);
  assert.equal((await request('POST', '/auth/email/verify', {body: {email: 'sam@example.com', code: email.code()}})).status, 401);
});

test('email login validates input, rate limits, and needs Resend or DEV_OTP', async () => {
  const dev = await setup();
  const bad = await dev.request('POST', '/auth/email/send-code', {body: {email: 'not-an-email'}});
  assert.equal(bad.status, 400);
  assert.equal(bad.body.issues[0].message, 'Enter an email address, like you@example.com');
  assert.equal((await dev.request('POST', '/auth/email/send-code', {body: {email: 'a@b.co'}})).status, 200);
  assert.equal((await dev.request('POST', '/auth/email/verify', {body: {email: 'a@b.co', code: '123456'}})).status, 200, 'DEV_OTP works');

  const none = await setup({env: {DEV_OTP: ''}});
  assert.equal((await none.request('POST', '/auth/email/send-code', {body: {email: 'a@b.co'}})).status, 503);

  const limited = await setup({env: {AUTH_RATE_PER_PHONE: '1'}});
  await limited.request('POST', '/auth/email/send-code', {body: {email: 'a@b.co'}});
  const res = await limited.request('POST', '/auth/email/send-code', {body: {email: 'a@b.co'}});
  assert.equal(res.status, 429);
  assert.ok(res.body.message);
});

test('a failed email send leaves no usable code and answers 502', async () => {
  const email = {send: async () => { throw new Error('resend down'); }};
  const {request, db} = await setup({env: {DEV_OTP: ''}, services: {email}});
  const res = await request('POST', '/auth/email/send-code', {body: {email: 'sam@example.com'}});
  assert.equal(res.status, 502);
  assert.equal((await db.query('SELECT * FROM login_codes')).rows.length, 0);
});

test('review email login accepts only REVIEW_CODE and sends nothing', async () => {
  const email = mailbox();
  const {request} = await setup({env: {DEV_OTP: '', REVIEW_EMAIL: 'Review@Fleet.test', REVIEW_CODE: '424242'}, services: {email}});
  assert.equal((await request('POST', '/auth/email/send-code', {body: {email: 'review@fleet.test'}})).status, 200);
  assert.equal(email.sent.length, 0);
  assert.equal((await request('POST', '/auth/email/verify', {body: {email: 'review@fleet.test', code: '111111'}})).status, 401);
  assert.equal((await request('POST', '/auth/email/verify', {body: {email: 'review@fleet.test', code: '424242'}})).status, 200);
});

test('phone and email accounts live side by side', async () => {
  const {request, db} = await setup();
  await request('POST', '/auth/verify', {body: {phone: '07700900123', code: '123456'}});
  await request('POST', '/auth/verify', {body: {phone: '07700900124', code: '123456'}});
  await request('POST', '/auth/email/verify', {body: {email: 'a@b.co', code: '123456'}});
  await request('POST', '/auth/email/verify', {body: {email: 'c@d.co', code: '123456'}});
  const {rows} = await db.query('SELECT phone, email FROM users ORDER BY phone, email');
  assert.equal(rows.length, 4);
});

test('reminder emails reach email-only accounts, and texts skip them', async () => {
  const {request, db, config} = await setup();
  const {runReminders} = await import('../src/scheduler.js');
  const token = (await request('POST', '/auth/email/verify', {body: {email: 'sam@example.com', code: '123456'}})).body.token;
  const due = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await request('PUT', '/sync', {token, body: {data: {notify: {email: true, sms: true, lead: 7}, reminders: [{category: 'MOT', due}]}, updatedAt: Date.now()}});
  const email = mailbox();
  const texts = [];
  const services = {email, sms: {send: async (...args) => texts.push(args)}, voice: null};
  await runReminders({db, config, services, log: {info() {}, warn() {}, error() {}}, now: new Date(new Date().toISOString().slice(0, 10) + 'T12:00:00Z')});
  assert.equal(email.sent.length, 1);
  assert.equal(email.sent[0].to, 'sam@example.com');
  assert.equal(texts.length, 0);
});
