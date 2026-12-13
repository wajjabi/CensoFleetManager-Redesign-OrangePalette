import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';
import {LookupError, createDvla, createMot, vehicleFrom} from '../src/lib/vehicles.js';

// Shapes follow the DVLA VES and DVSA MOT History API documentation.
const dvlaReply = {
  registrationNumber: 'AB12CDE', taxStatus: 'Taxed', taxDueDate: '2027-03-01', motStatus: 'Valid', motExpiryDate: '2027-05-10',
  make: 'VOLKSWAGEN', yearOfManufacture: 2016, colour: 'DARK BLUE', fuelType: 'PETROL', engineCapacity: 1395,
  monthOfFirstRegistration: '2016-04',
};
const motReply = {
  registration: 'AB12CDE', make: 'VOLKSWAGEN', model: 'GOLF', primaryColour: 'Blue', fuelType: 'Petrol', hasOutstandingRecall: 'No',
  motTests: [
    {completedDate: '2025-05-02T10:11:12.000Z', testResult: 'FAILED', expiryDate: null, odometerValue: '61000', odometerUnit: 'MI',
      defects: [{text: 'Nearside front tyre tread depth below requirements', type: 'MAJOR', dangerous: false}]},
    {completedDate: '2026-05-05T09:00:00.000Z', testResult: 'PASSED', expiryDate: '2027-05-10', odometerValue: '68000', odometerUnit: 'MI',
      defects: [{text: 'Brake pipe slightly corroded', type: 'ADVISORY', dangerous: false}, {text: 'Wiper blade deteriorated', type: 'MINOR', dangerous: false}]},
  ],
};
const fake = reply => {
  const calls = [];
  return {calls, lookup: async reg => { calls.push(reg); if (reply instanceof Error) throw reply; return reply; }};
};
const notFound = source => new LookupError(source, 404);

test('vehicleFrom merges DVLA and MOT answers', () => {
  const v = vehicleFrom('AB12CDE', dvlaReply, motReply);
  assert.equal(v.make, 'Volkswagen');
  assert.equal(v.model, 'Golf');
  assert.equal(v.colour, 'Dark Blue');
  assert.equal(v.year, 2016);
  assert.equal(v.taxStatus, 'Taxed');
  assert.equal(v.taxDue, '2027-03-01');
  assert.equal(v.motDue, '2027-05-10');
  assert.equal(v.mileage, 68000);
  assert.equal(v.recall, false);
  assert.equal(v.motTests[0].result, 'pass');
  assert.deepEqual(v.motTests[0].advisories, ['Brake pipe slightly corroded', 'Wiper blade deteriorated']);
  assert.deepEqual(v.motTests[1].failures, [{text: 'Nearside front tyre tread depth below requirements', dangerous: false}]);
  assert.deepEqual(v.sources, {dvla: true, mot: true});
});

test('vehicleFrom works with only one source and converts km', () => {
  const onlyMot = vehicleFrom('AB12CDE', null, {...motReply, motTests: [{...motReply.motTests[1], odometerValue: '100000', odometerUnit: 'KM'}]});
  assert.equal(onlyMot.mileage, 62137);
  assert.equal(onlyMot.taxDue, null);
  const newCar = vehicleFrom('AB12CDE', null, {make: 'KIA', motTestDueDate: '2028-09-01', hasOutstandingRecall: 'Unknown'});
  assert.equal(newCar.motDue, '2028-09-01');
  assert.equal(newCar.recall, null);
  assert.deepEqual(newCar.motTests, []);
});

test('vehicle lookup needs a signed-in user', async () => {
  const {request} = await setup({services: {dvla: fake(dvlaReply)}});
  assert.equal((await request('GET', '/vehicles/AB12CDE')).status, 401);
});

test('vehicle lookup answers 503 when neither service is configured', async () => {
  const {request, login} = await setup();
  const res = await request('GET', '/vehicles/AB12CDE', {token: await login()});
  assert.equal(res.status, 503);
});

test('vehicle lookup rejects a malformed registration', async () => {
  const {request, login} = await setup({services: {dvla: fake(dvlaReply)}});
  const res = await request('GET', '/vehicles/ABCDEFGHIJK', {token: await login()});
  assert.equal(res.status, 400);
  assert.ok(res.body.message);
});

test('vehicle lookup merges both services, normalises the reg and caches', async () => {
  const dvla = fake(dvlaReply);
  const mot = fake(motReply);
  const {request, login} = await setup({services: {dvla, mot}});
  const token = await login();
  const res = await request('GET', '/vehicles/ab12%20cde', {token});
  assert.equal(res.status, 200);
  assert.equal(res.body.vehicle.reg, 'AB12CDE');
  assert.equal(res.body.vehicle.make, 'Volkswagen');
  assert.equal(res.body.vehicle.motDue, '2027-05-10');
  assert.deepEqual(dvla.calls, ['AB12CDE']);
  await request('GET', '/vehicles/AB12CDE', {token});
  assert.equal(dvla.calls.length, 1, 'second lookup is served from cache');
});

test('vehicle lookup returns partial data when one service fails', async () => {
  const {request, login} = await setup({services: {dvla: fake(dvlaReply), mot: fake(new LookupError('mot', 500))}});
  const res = await request('GET', '/vehicles/AB12CDE', {token: await login()});
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.vehicle.sources, {dvla: true, mot: false});
});

test('vehicle lookup returns 404 when no service knows the reg, 502 when they fail', async () => {
  const missing = await setup({services: {dvla: fake(notFound('dvla')), mot: fake(notFound('mot'))}});
  const a = await missing.request('GET', '/vehicles/ZZ99ZZZ', {token: await missing.login()});
  assert.equal(a.status, 404);
  assert.equal(a.body.error, 'vehicle_not_found');

  const broken = await setup({services: {dvla: fake(new LookupError('dvla', 500)), mot: fake(notFound('mot'))}});
  const b = await broken.request('GET', '/vehicles/ZZ99ZZZ', {token: await broken.login()});
  assert.equal(b.status, 502);
});

test('vehicle lookups are rate limited per user', async () => {
  const {request, login} = await setup({env: {VEHICLE_LOOKUPS_PER_HOUR: '2'}, services: {dvla: fake(dvlaReply)}});
  const token = await login();
  assert.equal((await request('GET', '/vehicles/AA11AAA', {token})).status, 200);
  assert.equal((await request('GET', '/vehicles/BB22BBB', {token})).status, 200);
  const limited = await request('GET', '/vehicles/CC33CCC', {token});
  assert.equal(limited.status, 429);
  assert.ok(limited.body.message);
});

test('health reports the lookup services', async () => {
  const {request} = await setup({services: {dvla: fake(dvlaReply)}});
  const {services} = (await request('GET', '/health')).body;
  assert.equal(services.dvla, true);
  assert.equal(services.mot, false);
});

test('DVLA client posts the reg with the API key', async () => {
  const seen = [];
  const dvla = createDvla({apiKey: 'k', baseUrl: 'https://dvla.test'}, async (url, init) => {
    seen.push({url, init});
    return new Response(JSON.stringify(dvlaReply), {status: 200});
  });
  assert.equal((await dvla.lookup('AB12CDE')).make, 'VOLKSWAGEN');
  assert.equal(seen[0].url, 'https://dvla.test/vehicle-enquiry/v1/vehicles');
  assert.equal(seen[0].init.headers['x-api-key'], 'k');
  assert.deepEqual(JSON.parse(seen[0].init.body), {registrationNumber: 'AB12CDE'});

  const missing = createDvla({apiKey: 'k', baseUrl: 'https://dvla.test'}, async () => new Response('{}', {status: 404}));
  await assert.rejects(missing.lookup('ZZ99ZZZ'), error => error.notFound);
});

test('MOT client fetches a token once and reuses it', async () => {
  const urls = [];
  const mot = createMot({clientId: 'id', clientSecret: 's', apiKey: 'k', tokenUrl: 'https://login.test/token', scope: 'x', baseUrl: 'https://mot.test'},
    async (url, init) => {
      urls.push(url);
      if (url === 'https://login.test/token') return new Response(JSON.stringify({access_token: 't1', expires_in: 3600}), {status: 200});
      assert.equal(init.headers.authorization, 'Bearer t1');
      assert.equal(init.headers['x-api-key'], 'k');
      return new Response(JSON.stringify(motReply), {status: 200});
    });
  await mot.lookup('AB12CDE');
  await mot.lookup('AB12CDE');
  assert.deepEqual(urls, ['https://login.test/token', 'https://mot.test/v1/trade/vehicles/registration/AB12CDE', 'https://mot.test/v1/trade/vehicles/registration/AB12CDE']);
});
