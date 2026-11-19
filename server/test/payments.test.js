import {test} from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import {setup} from './helpers.js';

const real = new Stripe('sk_test_dummy');

function fakeStripe({payBehaviour = 'succeed'} = {}) {
  const calls = {customers: [], setupIntents: [], paymentIntents: [], updates: []};
  return {
    calls,
    webhooks: real.webhooks,
    customers: {
      create: async params => { calls.customers.push(params); return {id: 'cus_123'}; },
      retrieve: async () => ({id: 'cus_123', invoice_settings: {default_payment_method: 'pm_default'}}),
      update: async (id, params) => { calls.updates.push([id, params]); return {id}; },
    },
    paymentMethods: {list: async () => ({data: []})},
    setupIntents: {create: async params => { calls.setupIntents.push(params); return {client_secret: 'seti_secret'}; }},
    paymentIntents: {
      create: async params => {
        calls.paymentIntents.push(params);
        if (payBehaviour === 'auth') {
          const err = new Error('Authentication required');
          err.type = 'StripeCardError';
          err.code = 'authentication_required';
          err.raw = {payment_intent: {id: 'pi_auth', client_secret: 'pi_auth_secret'}};
          throw err;
        }
        if (payBehaviour === 'decline') {
          const err = new Error('Your card was declined.');
          err.type = 'StripeCardError';
          err.code = 'card_declined';
          err.raw = {payment_intent: {id: 'pi_declined'}};
          throw err;
        }
        return {id: 'pi_ok', status: 'succeeded'};
      },
    },
  };
}

const quote = {ref: 'PCN-AB12345', amount: 65, fee: 2.5, description: 'Camden PCN'};

test('payment quote validation', async () => {
  const {request, login} = await setup();
  const token = await login();
  const cases = [
    [{...quote, amount: 0}, 'amount'],
    [{...quote, amount: -5}, 'amount'],
    [{...quote, amount: 12.345}, 'amount'],
    [{...quote, amount: 20000}, 'amount'],
    [{...quote, amount: 'abc'}, 'amount'],
    [{...quote, fee: -1}, 'fee'],
    [{...quote, fee: 900}, 'fee'],
    [{...quote, ref: ''}, 'ref'],
    [{amount: 10, fee: 1}, 'ref'],
  ];
  for (const [body, field] of cases) {
    const res = await request('POST', '/payments/pay', {token, body});
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.ok(res.body.issues.some(i => i.path === field), `${field}: ${JSON.stringify(res.body.issues)}`);
  }
});

test('payments return 503 when Stripe is not configured', async () => {
  const {request, login} = await setup();
  const token = await login();
  assert.equal((await request('POST', '/payments/setup-intent', {token})).status, 503);
  const pay = await request('POST', '/payments/pay', {token, body: quote});
  assert.equal(pay.status, 503);
  assert.equal(pay.body.service, 'stripe');
});

test('setup-intent creates one customer per user and an off-session SetupIntent', async () => {
  const stripe = fakeStripe();
  const {request, login} = await setup({services: {stripe}});
  const token = await login();
  const first = await request('POST', '/payments/setup-intent', {token});
  assert.deepEqual(first.body, {clientSecret: 'seti_secret', customerId: 'cus_123'});
  await request('POST', '/payments/setup-intent', {token});
  assert.equal(stripe.calls.customers.length, 1);
  assert.equal(stripe.calls.setupIntents[0].usage, 'off_session');
});

test('pay charges amount + fee off-session and records the payment', async () => {
  const stripe = fakeStripe();
  const {request, login} = await setup({services: {stripe}});
  const token = await login();
  assert.equal((await request('POST', '/payments/pay', {token, body: quote})).body.error, 'no_card');
  await request('POST', '/payments/setup-intent', {token});

  const res = await request('POST', '/payments/pay', {token, body: {...quote, amount: '65.00'}});
  assert.deepEqual(res.body, {ok: true, paymentId: 'pi_ok', status: 'succeeded'});
  const pi = stripe.calls.paymentIntents.at(-1);
  assert.equal(pi.amount, 6750);
  assert.equal(pi.currency, 'gbp');
  assert.equal(pi.off_session, true);
  assert.equal(pi.payment_method, 'pm_default');
  assert.equal(pi.metadata.ref, 'PCN-AB12345');
  assert.equal(pi.metadata.amount, '65.00');
  assert.equal(pi.metadata.fee, '2.50');

  const admin = await request('GET', '/admin/payments?unfulfilled=true', {token: 'admin-test'});
  const record = admin.body.payments.find(p => p.paymentId === 'pi_ok');
  assert.equal(record.total, 67.5);
  assert.equal(record.status, 'succeeded');
  assert.equal(record.phone, '07700900123');

  const done = await request('POST', `/admin/payments/${record.id}/fulfilled`, {token: 'admin-test', body: {note: 'Paid Camden ref 998'}});
  assert.equal(done.status, 200);
  assert.ok(done.body.payment.fulfilledAt);
  assert.equal((await request('GET', '/admin/payments?unfulfilled=true', {token: 'admin-test'})).body.payments.length, 0);
});

test('pay returns requiresAction when the bank wants authentication', async () => {
  const stripe = fakeStripe({payBehaviour: 'auth'});
  const {request, login} = await setup({services: {stripe}});
  const token = await login();
  await request('POST', '/payments/setup-intent', {token});
  const res = await request('POST', '/payments/pay', {token, body: quote});
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.requiresAction, true);
  assert.equal(res.body.clientSecret, 'pi_auth_secret');
  const {body} = await request('GET', '/admin/payments', {token: 'admin-test'});
  assert.equal(body.payments[0].status, 'requires_action');
  // Unpaid payments cannot be marked fulfilled.
  assert.equal((await request('POST', `/admin/payments/${body.payments[0].id}/fulfilled`, {token: 'admin-test'})).status, 409);
});

test('declined cards return 402 and are recorded as failed', async () => {
  const stripe = fakeStripe({payBehaviour: 'decline'});
  const {request, login} = await setup({services: {stripe}});
  const token = await login();
  await request('POST', '/payments/setup-intent', {token});
  const res = await request('POST', '/payments/pay', {token, body: quote});
  assert.equal(res.status, 402);
  assert.equal(res.body.error, 'card_declined');
  assert.equal((await request('GET', '/payments', {token})).body.payments[0].status, 'failed');
});

test('stripe webhook verifies signatures and updates payment status', async () => {
  const stripe = fakeStripe({payBehaviour: 'auth'});
  const secret = 'whsec_test';
  const {request, login} = await setup({env: {STRIPE_WEBHOOK_SECRET: secret}, services: {stripe}});
  const token = await login();
  await request('POST', '/payments/setup-intent', {token});
  await request('POST', '/payments/pay', {token, body: quote});

  const payload = JSON.stringify({id: 'evt_1', type: 'payment_intent.succeeded', data: {object: {id: 'pi_auth', metadata: {}}}});
  const bad = await request('POST', '/webhooks/stripe', {body: payload, headers: {'stripe-signature': 't=1,v1=bad'}});
  assert.equal(bad.status, 400);

  const header = real.webhooks.generateTestHeaderString({payload, secret});
  const ok = await request('POST', '/webhooks/stripe', {body: payload, headers: {'stripe-signature': header}});
  assert.equal(ok.status, 200);
  assert.equal((await request('GET', '/payments', {token})).body.payments[0].status, 'succeeded');

  const setupPayload = JSON.stringify({id: 'evt_2', type: 'setup_intent.succeeded', data: {object: {customer: 'cus_123', payment_method: 'pm_new'}}});
  await request('POST', '/webhooks/stripe', {body: setupPayload, headers: {'stripe-signature': real.webhooks.generateTestHeaderString({payload: setupPayload, secret})}});
  assert.deepEqual(stripe.calls.updates.at(-1), ['cus_123', {invoice_settings: {default_payment_method: 'pm_new'}}]);
});
