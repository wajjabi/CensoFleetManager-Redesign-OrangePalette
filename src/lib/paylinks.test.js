import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LINKS, officialUrl, payLinksFor} from './paylinks.js';

test('council parking tickets go to GOV.UK and the challenge guide', () => {
  const links = payLinksFor({category: 'Parking notice', scan: {issuer: 'London Borough of Camden'}});
  assert.deepEqual(links.map(l => l.url), [LINKS.councilPcn.url, LINKS.challenge.url]);
});

test('TfL and private tickets get their own links', () => {
  assert.equal(payLinksFor({category: 'Bus lane notice', scan: {issuer: 'Transport for London'}})[0].url, LINKS.tflPcn.url);
  assert.equal(payLinksFor({category: 'Parking notice', scan: {issuer: 'ParkingEye Ltd'}})[0].url, LINKS.parkingAdvice.url);
});

test('charges and renewals', () => {
  assert.equal(payLinksFor({category: 'Congestion charge'})[0].url, LINKS.tflCharges.url);
  assert.equal(payLinksFor({category: 'Clean air zone', scan: {issuer: 'Birmingham City Council'}})[0].url, LINKS.cleanAir.url);
  assert.equal(payLinksFor({category: 'Toll'})[0].url, LINKS.dartford.url);
  assert.equal(payLinksFor({category: 'Road tax'})[0].url, LINKS.vehicleTax.url);
  assert.deepEqual(payLinksFor({category: 'Service'}), []);
});

test('only official printed links are trusted', () => {
  assert.equal(officialUrl('www.camden.gov.uk/pcn'), 'https://www.camden.gov.uk/pcn');
  assert.equal(officialUrl('https://pay-fines.example.com'), null);
  assert.equal(officialUrl('http://met.police.uk'), null);
  assert.equal(officialUrl('https://evilgov.uk'), null);
  assert.equal(payLinksFor({category: 'Speeding notice', scan: {url: 'https://www.met.police.uk/pay'}})[0].label, 'Link on your notice');
});
