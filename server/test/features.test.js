import {test} from 'node:test';
import assert from 'node:assert/strict';
import twilio from 'twilio';
import {setup} from './helpers.js';
import {accountContext, toProposals} from '../src/lib/assistant.js';
import {dueSummary} from '../src/routes/webhooks.js';
import {runReminders} from '../src/scheduler.js';
import {bookingUpdateMessage} from '../src/routes/bookings.js';
import {periodStart} from '../src/lib/plans.js';

const fakeEmail = () => {
  const sent = [];
  return {sent, send: async message => { sent.push(message); return {id: 'e1'}; }};
};

test('plan catalogue is public and plans switch free during the beta', async () => {
  const {request, login} = await setup();
  const cat = await request('GET', '/catalogue');
  assert.equal(cat.status, 200);
  assert.deepEqual(cat.body.tiers.map(t => t.id), ['basic', 'plus', 'premium']);
  assert.equal(cat.body.prices['basic:single'], 0);
  assert.equal(cat.body.prices['plus:family'], null);
  assert.equal(cat.body.freeDuringBeta, true);

  const token = await login();
  assert.deepEqual((await request('GET', '/plans', {token})).body.plan, {tier: 'basic', size: 'single', status: 'free', renewsAt: null});
  const chosen = await request('POST', '/plans', {token, body: {tier: 'premium', size: 'family'}});
  assert.equal(chosen.status, 200);
  assert.equal(chosen.body.plan.tier, 'premium');
  assert.equal(chosen.body.plan.status, 'beta');
  assert.equal((await request('POST', '/plans', {token, body: {tier: 'gold', size: 'single'}})).status, 400);
  const cancelled = await request('POST', '/plans/cancel', {token});
  assert.equal(cancelled.body.plan.tier, 'basic');
});

test('paid plans need a Stripe price outside the beta', async () => {
  const {request, login} = await setup({env: {PLANS_FREE_BETA: 'false'}});
  const token = await login();
  const res = await request('POST', '/plans', {token, body: {tier: 'plus', size: 'single'}});
  assert.equal(res.status, 409);
  assert.equal(res.body.error, 'not_on_sale');
  // The free plan always works.
  assert.equal((await request('POST', '/plans', {token, body: {tier: 'basic', size: 'single'}})).status, 200);
});

test('stripe subscription events set the plan', async () => {
  const {db, request, login} = await setup();
  const {handleStripeEvent} = await import('../src/routes/webhooks.js');
  const token = await login();
  const {rows: [user]} = await db.query('SELECT id FROM users');
  const sub = {id: 'sub_1', status: 'active', metadata: {userId: user.id, tier: 'plus', size: 'multi'}, items: {data: [{current_period_end: 1893456000}]}};
  await handleStripeEvent({db, stripe: null, log: console}, {type: 'customer.subscription.updated', data: {object: sub}});
  const plan = (await request('GET', '/plans', {token})).body.plan;
  assert.equal(plan.tier, 'plus');
  assert.equal(plan.size, 'multi');
  assert.equal(plan.status, 'active');
  await handleStripeEvent({db, stripe: null, log: console}, {type: 'customer.subscription.deleted', data: {object: {...sub, status: 'canceled'}}});
  assert.equal((await request('GET', '/plans', {token})).body.plan.tier, 'basic');
});

test('perks are gated by plan and limited per period', async () => {
  const email = fakeEmail();
  const {request, login} = await setup({services: {email}});
  const token = await login();
  const callout = {type: 'callout', car: 'AB12CDE', details: {problem: 'Engine light on', address: '1 High St', postcode: 'NW1 7AB'}};

  const basic = await request('POST', '/perks', {token, body: callout});
  assert.equal(basic.status, 403);
  assert.equal(basic.body.needs, 'plus');

  await request('POST', '/plans', {token, body: {tier: 'plus', size: 'single'}});
  const first = await request('POST', '/perks', {token, body: callout});
  assert.equal(first.status, 201);
  assert.equal(first.body.request.label, 'Diagnostic call-out');
  const second = await request('POST', '/perks', {token, body: callout});
  assert.equal(second.status, 409);
  assert.equal(second.body.error, 'used_up');

  assert.equal((await request('POST', '/perks', {token, body: {type: 'pickup', car: 'AB12CDE'}})).status, 403, 'pickup needs Premium');
  assert.equal((await request('POST', '/perks', {token, body: {type: 'insurance', details: {currentPrice: 900}}})).status, 201);
  assert.equal((await request('POST', '/perks', {token, body: {type: 'insurance'}})).body.error, 'already_open');

  const mine = await request('GET', '/perks', {token});
  assert.equal(mine.body.requests.length, 2);
  assert.equal(mine.body.usage.callout.left, 0);
  assert.equal(mine.body.usage.consult.left, 1);

  // Cancelling gives the call-out back.
  await request('POST', `/perks/${first.body.request.id}/cancel`, {token});
  assert.equal((await request('GET', '/perks', {token})).body.usage.callout.left, 1);

  // Staff update: the customer is told.
  const patched = await request('PATCH', `/admin/perks/${mine.body.requests[0].id}`, {token: 'admin-test', body: {status: 'scheduled', staffNote: 'Broker will call Tuesday'}});
  assert.equal(patched.status, 200);
  assert.equal(patched.body.request.staffNote, 'Broker will call Tuesday');
});

test('period starts for monthly and quarterly perks', () => {
  assert.equal(periodStart('month', new Date('2027-02-17T10:00:00Z')).toISOString().slice(0, 10), '2027-02-01');
  assert.equal(periodStart('quarter', new Date('2027-05-17T10:00:00Z')).toISOString().slice(0, 10), '2027-04-01');
  assert.equal(periodStart(null), null);
});

test('garages: staff manage them, customers find nearby ones, bookings can name one', async () => {
  const {request, login} = await setup();
  const token = await login();
  const add = body => request('POST', '/admin/garages', {token: 'admin-test', body});
  const a = (await add({name: 'Camden Motors', postcode: 'nw1 7ab', services: ['MOT', 'Service'], rating: 4.6})).body.garage;
  await add({name: 'Kentish Tyres', postcode: 'NW5 1AA', services: ['Tyre change']});
  await add({name: 'Croydon Cars', postcode: 'CR0 1AA', services: ['MOT']});
  await add({name: 'Closed Garage', postcode: 'NW1 1AA', services: ['MOT'], active: false});
  assert.equal(a.postcode, 'NW1 7AB');
  assert.equal(a.area, 'NW');

  const mots = (await request('GET', '/garages?service=MOT&postcode=NW1%202BB', {token})).body.garages;
  assert.deepEqual(mots.map(g => g.name), ['Camden Motors', 'Croydon Cars']);
  assert.equal(mots[0].nearby, true);
  assert.equal(mots[1].nearby, false);
  assert.equal(mots[0].email, undefined, 'staff-only fields stay private');

  const booking = await request('POST', '/bookings', {token, body: {car: 'AB12CDE', types: ['MOT'], garageId: a.id}});
  assert.equal(booking.body.booking.garage, 'Camden Motors');
  assert.equal(booking.body.booking.garageId, a.id);

  assert.equal((await request('PATCH', `/admin/garages/${a.id}`, {token: 'admin-test', body: {rating: 4.8}})).body.garage.rating, 4.8);
  assert.equal((await request('DELETE', `/admin/garages/${a.id}`, {token: 'admin-test'})).status, 200);
  assert.equal((await request('GET', '/admin/garages', {token: 'admin-test'})).body.garages.length, 3);
});

test('confirming a booking messages the customer once per status', async () => {
  const email = fakeEmail();
  const {request, login} = await setup({services: {email}});
  const res = await request('POST', '/auth/email/verify', {body: {email: 'sam@example.com', code: '123456'}});
  const token = res.body.token;
  const {body: {booking}} = await request('POST', '/bookings', {token, body: {car: 'AB12CDE', types: ['Service']}});
  const patch = body => request('PATCH', `/admin/bookings/${booking.id}`, {token: 'admin-test', body});

  await patch({status: 'confirmed', slot: '2027-01-14 09:00', garage: 'Camden Motors', price: 149, reference: 'FL-1001'});
  assert.equal(email.sent.length, 1);
  assert.equal(email.sent[0].to, 'sam@example.com');
  assert.match(email.sent[0].subject, /Service for AB12CDE is confirmed/);
  assert.match(email.sent[0].text, /Thursday 14 January at 09:00 · Camden Motors · £149.00/);
  assert.match(email.sent[0].text, /Reference FL-1001/);

  await patch({price: 159}); // still confirmed: no second message
  assert.equal(email.sent.length, 1);
  await patch({status: 'completed'});
  assert.equal(email.sent.length, 2);

  const inbox = await request('GET', '/notify/inbox', {token});
  assert.equal(inbox.body.messages.length, 2);
  assert.deepEqual(inbox.body.messages.find(m => m.version === 'confirmed').channels, ['email']);
  void login;
});

test('booking update messages', () => {
  assert.equal(bookingUpdateMessage({status: 'requested', types: ['MOT']}), null);
  assert.match(bookingUpdateMessage({status: 'quoted', types: ['MOT'], car: 'AB12CDE', price_pence: 5485}).text, /£54.85/);
});

test('documents back up and restore, owner only', async () => {
  const {request, app, login} = await setup({env: {DOCUMENT_MAX_BYTES: '1000'}});
  const token = await login();
  const other = await login('07700900555');
  const put = (id, body, type = 'image/png', who = token) => app.request(`/documents/${id}`, {method: 'PUT', headers: {authorization: `Bearer ${who}`, 'content-type': type}, body});

  assert.equal((await put('doc1', new Uint8Array([1, 2, 3, 4]))).status, 200);
  assert.equal((await put('doc2', 'hello', 'text/html')).status, 415);
  assert.equal((await put('doc3', new Uint8Array(2000))).status, 413);

  const got = await app.request('/documents/doc1', {headers: {authorization: `Bearer ${token}`}});
  assert.equal(got.headers.get('content-type'), 'image/png');
  assert.deepEqual([...new Uint8Array(await got.arrayBuffer())], [1, 2, 3, 4]);
  assert.equal((await app.request('/documents/doc1', {headers: {authorization: `Bearer ${other}`}})).status, 404);
  assert.equal((await request('GET', '/documents', {token})).body.documents.length, 1);
  await request('DELETE', '/documents/doc1', {token});
  assert.equal((await request('GET', '/documents', {token})).body.documents.length, 0);
});

test('feedback is stored and triaged by staff', async () => {
  const {request, login} = await setup();
  const token = await login();
  const sent = await request('POST', '/feedback', {token, body: {kind: 'bug', message: 'The scan button does nothing', screen: 'scan', device: 'iPhone 15', appVersion: '1.0.0'}});
  assert.equal(sent.status, 201);
  assert.equal((await request('POST', '/feedback', {token, body: {kind: 'bug', message: ''}})).status, 400);
  const list = await request('GET', '/admin/feedback?kind=bug', {token: 'admin-test'});
  assert.equal(list.body.feedback[0].phone, '07700900123');
  const patched = await request('PATCH', `/admin/feedback/${sent.body.feedback.id}`, {token: 'admin-test', body: {status: 'fixed', severity: 'major'}});
  assert.equal(patched.body.feedback.status, 'fixed');
  assert.equal((await request('GET', '/admin/summary', {token: 'admin-test'})).body.summary.newFeedback, 0);
});

test('push devices register and reminders go out by push and WhatsApp', async () => {
  const pushed = [];
  const whatsapped = [];
  const push = {send: async (token, msg, platform) => { pushed.push({token, platform, ...msg}); return token === 'dead-token-1234' ? {ok: false, gone: true} : {ok: true}; }};
  const whatsapp = {send: async (phone, body) => { whatsapped.push({phone, body}); }};
  const {db, config, request, login} = await setup({services: {push, whatsapp}});
  const token = await login();
  assert.equal((await request('POST', '/notify/devices', {token, body: {token: 'good-token-1234', platform: 'ios'}})).status, 200);
  await request('POST', '/notify/devices', {token, body: {token: 'dead-token-1234', platform: 'android'}});
  await request('PUT', '/notify/preferences', {token, body: {push: true, whatsapp: true, lead: 7}});
  const due = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await request('PUT', '/sync', {token, body: {data: {cars: [{reg: 'AB12CDE'}], reminders: [{id: 'r1', car: 'AB12CDE', category: 'MOT', due}]}}});

  const noon = new Date();
  noon.setUTCHours(12, 0, 0, 0);
  const stats = await runReminders({db, config, services: {push, whatsapp}, log: {info() {}, warn() {}, error() {}}, now: noon});
  assert.equal(stats.sent, 2);
  assert.deepEqual(pushed.map(p => p.token).sort(), ['dead-token-1234', 'good-token-1234']);
  assert.equal(pushed.find(p => p.token === 'good-token-1234').platform, 'ios');
  assert.match(pushed[0].title, /MOT for AB12 CDE is due in 3 days/);
  assert.equal(whatsapped[0].phone, '07700900123');
  const {rows} = await db.query('SELECT token FROM device_tokens');
  assert.deepEqual(rows.map(r => r.token), ['good-token-1234'], 'dead tokens are removed');
  const inbox = await request('GET', '/notify/inbox', {token});
  assert.equal(inbox.body.messages.length, 1);
  assert.deepEqual(inbox.body.messages[0].channels.sort(), ['push', 'whatsapp']);
});

test('a contact phone for email sign-ins is used for texts', async () => {
  const {request} = await setup();
  const {body: {token}} = await request('POST', '/auth/email/verify', {body: {email: 'kim@example.com', code: '123456'}});
  const saved = await request('PUT', '/notify/preferences', {token, body: {sms: true, phone: '+44 7700 900999'}});
  assert.equal(saved.body.preferences.phone, '07700900999');
  assert.equal((await request('PUT', '/notify/preferences', {token, body: {sms: true, phone: '0207 946 0000'}})).status, 400);
});

const accountData = {
  name: 'Sam',
  cars: [{reg: 'AB12CDE', details: {make: 'FORD', colour: 'Blue', motDue: '2027-03-01'}}],
  reminders: [
    {car: 0, category: 'MOT', due: '2027-03-01'},
    {car: 0, category: 'Parking notice', due: '2027-01-05', amount: 65, detail: 'CU12345678'},
    {car: 0, category: 'Service', due: '2026-01-01', done: true, lastDone: '2025-01-01'},
  ],
  documents: [{car: 0, type: 'V5C logbook', added: '2026-12-01'}],
};

test('assistant context and proposals', () => {
  const context = accountContext(accountData, {plan_tier: 'plus'}, '2026-12-26');
  assert.equal(context.cars[0].reg, 'AB12 CDE');
  assert.equal(context.cars[0].vehicle, 'Blue FORD');
  assert.equal(context.reminders.length, 2, 'old completed items are left out');
  assert.equal(context.reminders[1].id, 'r1');
  assert.equal(context.plan.tier, 'Plus');
  const proposals = toProposals([
    {type: 'text', text: 'Sure'},
    {type: 'tool_use', name: 'add_reminder', input: {car_reg: 'ab12 cde', category: 'Road tax', due: '2027-04-01', amount: 190, title: null, note: null}},
    {type: 'tool_use', name: 'add_reminder', input: {car_reg: 'ZZ99ZZZ', category: 'MOT', due: '2027-04-01', amount: null, title: null, note: null}},
    {type: 'tool_use', name: 'mark_done', input: {reminder_id: 'r1'}},
    {type: 'tool_use', name: 'mark_done', input: {reminder_id: 'r2'}},
    {type: 'tool_use', name: 'request_booking', input: {car_reg: 'AB12CDE', services: ['MOT', 'Rocket'], notes: null}},
  ], context);
  assert.deepEqual(proposals.map(p => p.type), ['add_reminder', 'mark_done', 'request_booking']);
  assert.equal(proposals[0].reg, 'AB12CDE');
  assert.equal(proposals[1].index, 1);
  assert.deepEqual(proposals[2].services, ['MOT']);
});

test('assistant routes use the synced account and need the AI service', async () => {
  let seen;
  const ai = {
    chat: async input => { seen = input; return {reply: 'Your parking ticket is due first.', proposals: [{type: 'mark_done', index: 1}]}; },
    readNotice: async () => ({category: 'Parking notice', reference: 'CU12345678', issuer: 'London Borough of Camden', vehicle_reg: 'AB12CDE', issued: '2026-12-20', contravention: null, discount_amount: 65, discount_due: '2027-01-02', full_amount: 130, full_due: '2027-01-16', payment_url: null}),
  };
  const off = await setup();
  const offToken = await off.login();
  assert.equal((await off.request('POST', '/assistant/chat', {token: offToken, body: {messages: [{role: 'user', content: 'hi'}]}})).status, 503);

  const {request, login} = await setup({services: {ai}});
  const token = await login();
  await request('PUT', '/sync', {token, body: {data: accountData}});
  const res = await request('POST', '/assistant/chat', {token, body: {messages: [{role: 'assistant', content: 'Hi Sam!'}, {role: 'user', content: 'What is due?'}], today: '2026-12-26'}});
  assert.equal(res.status, 200);
  assert.equal(res.body.reply, 'Your parking ticket is due first.');
  assert.equal(seen.messages.length, 1, 'leading assistant greeting dropped');
  assert.equal(seen.context.customerName, 'Sam');
  assert.equal((await request('POST', '/assistant/chat', {token, body: {messages: [{role: 'user', content: 'a'}, {role: 'assistant', content: 'b'}]}})).status, 400);

  const notice = await request('POST', '/assistant/notice', {token, body: {text: 'PENALTY CHARGE NOTICE London Borough of Camden CU12345678 ...'}});
  assert.equal(notice.body.notice.full_amount, 130);
});

test('assistant daily limit', async () => {
  const ai = {chat: async () => ({reply: 'ok', proposals: []})};
  const {request, login} = await setup({services: {ai}, env: {ASSISTANT_MESSAGES_PER_DAY: '2'}});
  const token = await login();
  const ask = () => request('POST', '/assistant/chat', {token, body: {messages: [{role: 'user', content: 'hi'}]}});
  assert.equal((await ask()).status, 200);
  assert.equal((await ask()).status, 200);
  assert.equal((await ask()).status, 429);
});

test('WhatsApp secretary checks the Twilio signature and answers from the account', async () => {
  const whatsapp = {send: async () => {}};
  const {request, app, login} = await setup({services: {whatsapp, twilioAuthToken: 'twilio-secret'}, env: {PUBLIC_URL: 'https://api.example.com'}});
  const token = await login();
  await request('PUT', '/sync', {token, body: {data: {...accountData, reminders: [{car: 0, category: 'MOT', due: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10)}]}}});
  const params = {From: 'whatsapp:+447700900123', Body: 'what is due?'};
  const post = signature => app.request('/webhooks/whatsapp', {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded', ...(signature && {'x-twilio-signature': signature})},
    body: new URLSearchParams(params).toString(),
  });
  assert.equal((await post('bad')).status, 403);
  const good = twilio.getExpectedTwilioSignature('twilio-secret', 'https://api.example.com/webhooks/whatsapp', params);
  const res = await post(good);
  assert.equal(res.status, 200);
  const xml = await res.text();
  assert.match(xml, /<Message>Coming up in the next 60 days:/);
  assert.match(xml, /MOT – AB12 CDE/);
});

test('due summary with nothing tracked', () => {
  assert.match(dueSummary({today: '2026-12-26', reminders: []}), /Nothing is due/);
});

test('terms and staff console pages', async () => {
  const {app} = await setup();
  const terms = await app.request('/terms');
  assert.equal(terms.status, 200);
  assert.match(await terms.text(), /Terms of service/);
  const staff = await app.request('/staff');
  assert.match(await staff.text(), /Staff console/);
  assert.match(staff.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await app.request('/staff/staff.js')).headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal((await app.request('/admin/summary')).status, 401);
});

test('account deletion removes the new data too', async () => {
  const {db, request, login, app} = await setup();
  const token = await login();
  await request('POST', '/plans', {token, body: {tier: 'plus', size: 'single'}});
  await request('POST', '/perks', {token, body: {type: 'consult'}});
  await request('POST', '/notify/devices', {token, body: {token: 'device-token-123', platform: 'ios'}});
  await request('POST', '/feedback', {token, body: {kind: 'idea', message: 'Dark mode please'}});
  await app.request('/documents/doc1', {method: 'PUT', headers: {authorization: `Bearer ${token}`, 'content-type': 'application/pdf'}, body: new Uint8Array([1])});
  assert.equal((await request('DELETE', '/account', {token})).status, 200);
  for (const table of ['perk_requests', 'device_tokens', 'documents']) {
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n, 0, table);
  }
  const {rows: [fb]} = await db.query('SELECT user_id FROM feedback');
  assert.equal(fb.user_id, null, 'feedback kept, unlinked');
});

test('assistant sends a well-formed Claude request and reads tool calls back', async () => {
  const {createAssistant} = await import('../src/lib/assistant.js');
  const bodies = [];
  const reply = content => new Response(JSON.stringify({id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content, stop_reason: 'end_turn', usage: {input_tokens: 1, output_tokens: 1}}), {status: 200, headers: {'content-type': 'application/json'}});
  let next = [];
  const fetch = async (url, init) => { bodies.push({url: String(url), headers: init.headers, body: JSON.parse(init.body)}); return reply(next); };
  const ai = createAssistant({apiKey: 'test-key', model: 'claude-opus-5-5', effort: 'medium'}, {fetch});
  const context = accountContext(accountData, {plan_tier: 'basic'}, '2026-12-26');

  next = [{type: 'text', text: 'I can mark that paid.'}, {type: 'tool_use', id: 't1', name: 'mark_done', input: {reminder_id: 'r1'}}];
  const out = await ai.chat({messages: [{role: 'user', content: 'I paid the ticket'}], context});
  assert.equal(out.reply, 'I can mark that paid.');
  assert.deepEqual(out.proposals, [{type: 'mark_done', index: 1}]);
  const sent = bodies[0];
  assert.match(sent.url, /\/v1\/messages$/);
  const header = name => (sent.headers instanceof Headers ? sent.headers.get(name) : sent.headers[name]);
  assert.equal(header('anthropic-beta'), 'server-side-fallback-2026-07-01');
  assert.ok(!('betas' in sent.body));
  assert.equal(sent.body.model, 'claude-opus-5-5');
  assert.equal(sent.body.fallbacks, 'default');
  assert.deepEqual(sent.body.output_config, {effort: 'medium'});
  assert.equal(sent.body.thinking, undefined);
  assert.equal(sent.body.tool_choice, undefined);
  assert.ok(sent.body.tools.every(tool => tool.strict === true && tool.input_schema.additionalProperties === false));
  assert.deepEqual(sent.body.system[0].cache_control, {type: 'ephemeral'});
  assert.match(sent.body.system[1].text, /AB12 CDE/);

  next = [{type: 'text', text: JSON.stringify({category: 'Parking notice', reference: 'CU12345678', issuer: 'Camden', vehicle_reg: 'AB12CDE', issued: '2026-12-20', contravention: null, discount_amount: 65, discount_due: '2027-01-02', full_amount: 130, full_due: 'soon', payment_url: null})}];
  const notice = await ai.readNotice({text: 'PCN text', today: '2026-12-26'});
  assert.equal(notice.full_amount, 130);
  assert.equal(notice.full_due, null, 'bad dates become null');
  assert.equal(bodies[1].body.output_config.format.type, 'json_schema');
});

test('APNs sender signs with ES256 and drops dead tokens', async () => {
  const {createApns, createPushRouter} = await import('../src/lib/push.js');
  const crypto = await import('node:crypto');
  const {privateKey} = crypto.generateKeyPairSync('ec', {namedCurve: 'P-256'});
  const key = privateKey.export({type: 'pkcs8', format: 'pem'});
  const sent = [];
  const fakeSession = status => ({
    closed: false, destroyed: false, on() {}, unref() {},
    request(headers) {
      const handlers = {};
      const req = {on: (ev, fn) => { handlers[ev] = fn; return req; }, end: body => {
        sent.push({headers, body: JSON.parse(body)});
        queueMicrotask(() => { handlers.response?.({':status': status}); handlers.data?.(status === 410 ? '{"reason":"Unregistered"}' : ''); handlers.end?.(); });
      }};
      return req;
    },
  });
  const ok = createApns({key, keyId: 'KEY123', teamId: 'TEAM123', topic: 'com.censo.fleet'}, {connect: async () => fakeSession(200)});
  assert.deepEqual(await ok.send('abc', {title: 'MOT due', body: 'In 3 days'}), {ok: true});
  assert.equal(sent[0].headers[':path'], '/3/device/abc');
  assert.equal(sent[0].headers['apns-topic'], 'com.censo.fleet');
  assert.match(sent[0].headers.authorization, /^bearer ey/);
  assert.equal(sent[0].body.aps.alert.title, 'MOT due');
  const gone = createApns({key, keyId: 'KEY123', teamId: 'TEAM123', topic: 'x'}, {connect: async () => fakeSession(410)});
  assert.deepEqual(await gone.send('dead', {title: 't', body: 'b'}), {ok: false, gone: true});
  const router = createPushRouter({fcm: null, apns: ok});
  assert.equal((await router.send('t', {title: 'a', body: 'b'}, 'android')).skipped, true);
});
