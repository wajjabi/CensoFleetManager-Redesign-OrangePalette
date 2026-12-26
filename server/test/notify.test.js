import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup, quietLog} from './helpers.js';
import {runReminders} from '../src/scheduler.js';

const now = new Date('2026-11-18T10:00:00Z'); // 10:00 in London

function channels() {
  const sent = [];
  return {
    sent,
    services: {
      sms: {send: async (to, body) => sent.push({ch: 'sms', to, body})},
      voice: {call: async (to, text) => sent.push({ch: 'call', to, text})},
      email: {send: async msg => sent.push({ch: 'email', ...msg})},
    },
  };
}

async function account(ctx, prefs) {
  const token = await ctx.login();
  await ctx.request('PUT', '/sync', {token, body: {data: {
    name: 'Sam',
    reminders: [
      {id: 'mot', car: 'AB12CDE', category: 'MOT', due: '2026-11-25'}, // 7 days
      {id: 'tax', car: 'AB12CDE', category: 'Road tax', due: '2027-03-01'}, // far away
      {id: 'done', car: 'AB12CDE', category: 'Service', due: '2026-11-20', done: true},
      {id: 'late', car: 'AB12CDE', category: 'Insurance renewal', due: '2026-11-10'}, // overdue
    ],
  }, updatedAt: now.toISOString()}});
  const res = await ctx.request('PUT', '/notify/preferences', {token, body: prefs});
  assert.equal(res.status, 200);
  return token;
}

test('notification preferences are stored', async () => {
  const ctx = await setup();
  const token = await ctx.login();
  const res = await ctx.request('PUT', '/notify/preferences', {token, body: {push: true, sms: true, email: false, call: false, lead: '2 weeks'}});
  assert.deepEqual(res.body.preferences, {push: true, sms: true, email: false, call: false, lead: 14, emailAddress: null, whatsapp: false, phone: null});
  assert.equal((await ctx.request('PUT', '/notify/preferences', {token, body: {sms: 'yes'}})).status, 400);
  assert.equal((await ctx.request('GET', '/notify/preferences', {token})).body.preferences.sms, true);
});

test('scheduler sends due-soon reminders once per channel', async () => {
  const {sent, services} = channels();
  const ctx = await setup({services});
  await account(ctx, {push: false, sms: true, email: true, call: true, lead: 14, emailAddress: 'sam@example.com'});

  const deps = {db: ctx.db, config: ctx.config, services, log: quietLog, now};
  const first = await runReminders(deps);
  assert.equal(first.sent, 3);
  assert.deepEqual(sent.map(s => s.ch).sort(), ['call', 'email', 'sms']);
  const sms = sent.find(s => s.ch === 'sms');
  assert.equal(sms.to, '07700900123');
  assert.match(sms.body, /MOT for AB12 CDE is due in 7 days/);
  assert.equal(sent.find(s => s.ch === 'email').to, 'sam@example.com');

  const second = await runReminders(deps);
  assert.equal(second.sent, 0);
  assert.equal(sent.length, 3);
});

test('scheduler respects lead time, quiet hours and retries failures', async () => {
  const {sent, services} = channels();
  let fail = true;
  services.sms.send = async (to, body) => { if (fail) throw new Error('twilio down'); sent.push({ch: 'sms', to, body}); };
  const ctx = await setup({services});
  await account(ctx, {push: false, sms: true, email: false, call: false, lead: 3});

  const deps = {db: ctx.db, config: ctx.config, services, log: quietLog, now};
  assert.equal((await runReminders(deps)).sent, 0); // 7 days away, lead 3

  await ctx.request('PUT', '/notify/preferences', {token: await ctx.login(), body: {sms: true, lead: 10}});
  assert.equal((await runReminders(deps)).failed, 1);
  fail = false;
  assert.equal((await runReminders(deps)).sent, 1);

  const night = await runReminders({...deps, now: new Date('2026-11-18T23:00:00Z')});
  assert.equal(night.skipped, 'quiet_hours');
});
