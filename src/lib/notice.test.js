// Run with: npm test (node --test). Sample notices are invented; wording follows common UK templates.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findAmounts, findDates, parseNotice} from './notice.js';

const cars = [{reg: 'KX19ABC'}, {reg: 'AB12CDE'}];
const today = '2026-12-05';

test('council on-street parking PCN', () => {
  const text = `LONDON BOROUGH OF EXAMPLE
PENALTY CHARGE NOTICE
PCN Number: EX12345678
Date of contravention: 02/12/2026 Time: 14:32
Vehicle registration: AB12 CDE  Make: Volkswagen
Contravention code 01: Parked in a restricted street during prescribed hours
A penalty charge of £130.00 is now payable. The penalty charge will be reduced by 50% to £65.00
if paid within 14 days of the date of this notice. If the penalty charge is not paid within 28 days
a Notice to Owner may be served.`;
  const n = parseNotice(text, {cars, today});
  assert.equal(n.category, 'Parking notice');
  assert.equal(n.detail, 'EX12345678');
  assert.equal(n.issuer, 'LONDON BOROUGH OF EXAMPLE');
  assert.equal(n.car, 1);
  assert.equal(n.issued, '2026-12-02');
  assert.deepEqual(n.discount, {amount: 65, due: '2026-12-16'});
  assert.deepEqual(n.full, {amount: 130, due: '2026-12-30'});
  assert.equal(n.due, '2026-12-16');
  assert.equal(n.amount, '65');
  assert.equal(n.nextAction, 'Pay');
});

test('private car park parking charge', () => {
  const text = `ParkingEye Ltd
PARKING CHARGE NOTICE
Reference: 1234567890
Date of issue: 3 December 2026
Vehicle KX19 ABC was recorded entering Example Retail Park on 28 November 2026 and stayed longer than allowed.
The Parking Charge is £100. If paid within 14 days of the date of issue, it is reduced to £60.
Payment is due within 28 days.`;
  const n = parseNotice(text, {cars, today});
  assert.equal(n.category, 'Parking notice');
  assert.equal(n.detail, '1234567890');
  assert.equal(n.issuer, 'ParkingEye Ltd');
  assert.equal(n.car, 0);
  assert.equal(n.issued, '2026-12-03');
  assert.deepEqual(n.discount, {amount: 60, due: '2026-12-17'});
  assert.deepEqual(n.full, {amount: 100, due: '2026-12-31'});
});

test('speeding notice of intended prosecution', () => {
  const text = `Example Constabulary - Safety Camera Unit
NOTICE OF INTENDED PROSECUTION
Section 172 Road Traffic Act 1988
Notice number: 0412345678
Date of notice: 01/12/2026
Date of alleged offence: 30/11/2026 at 08:14
Vehicle registration: AB12CDE was detected exceeding the speed limit of 30 mph.
You must return the completed form within 28 days.`;
  const n = parseNotice(text, {cars, today});
  assert.equal(n.category, 'Speeding notice');
  assert.equal(n.detail, '0412345678');
  assert.equal(n.car, 1);
  assert.equal(n.issued, '2026-12-01');
  assert.equal(n.due, '2026-12-29');
  assert.equal(n.amount, '');
  assert.equal(n.nextAction, 'Respond to notice');
});

test('bus lane PCN from TfL', () => {
  const text = `Transport for London
Penalty Charge Notice - Bus lane contravention
PCN: LJ87654321
Date of notice 04.12.2026
The vehicle AB12CDE was seen driving in a bus lane during its hours of operation.
The penalty charge is £160. It will be reduced to £80 if paid within 14 days.`;
  const n = parseNotice(text, {cars, today});
  assert.equal(n.category, 'Bus lane notice');
  assert.equal(n.detail, 'LJ87654321');
  assert.equal(n.issuer, 'Transport for London');
  assert.deepEqual(n.discount, {amount: 80, due: '2026-12-18'});
  assert.deepEqual(n.full, {amount: 160, due: '2027-01-01'});
});

test('ULEZ penalty with an explicit pay-by date', () => {
  const text = `Ultra Low Emission Zone Penalty Charge Notice
PCN number UZ11223344  Date of service: 5 Dec 2026
Vehicle: KX19ABC
Penalty charge: £180.00. Pay the reduced amount of £90.00 by 19 December 2026.
Pay in full by 2 January 2027.`;
  const n = parseNotice(text, {cars, today});
  assert.equal(n.category, 'Clean air zone');
  assert.equal(n.detail, 'UZ11223344');
  assert.equal(n.car, 0);
  assert.deepEqual(n.discount, {amount: 90, due: '2026-12-19'});
  assert.deepEqual(n.full, {amount: 180, due: '2027-01-02'});
});

test('once the discount has lapsed the full charge and final date are used', () => {
  const text = 'PENALTY CHARGE NOTICE\nPCN Number: EX12345678\nDate of contravention: 02/12/2026\nPenalty £130, reduced to £65 if paid within 14 days.';
  const n = parseNotice(text, {cars, today: '2026-12-20'});
  assert.equal(n.due, '2026-12-30');
  assert.equal(n.amount, '130');
});

test('copes with typical photo-reading mistakes', () => {
  // £ read as "E", a B read as 8 in the reg, stray characters.
  const text = 'Penalty Charge Notice\nPCN No. EX 12345678 | Date of issue 03/12/2026\nVehicle A812 CDE\nCharge E70.00 reduced to E35.00 within 14 days';
  const n = parseNotice(text, {cars, today});
  assert.equal(n.car, 1);
  assert.equal(n.full.amount, 70);
  assert.equal(n.discount.amount, 35);
  assert.equal(n.discount.due, '2026-12-17');
});

test('returns empty fields rather than guessing when nothing is readable', () => {
  const n = parseNotice('blurry ### ~~~', {cars, today});
  assert.equal(n.detail, '');
  assert.equal(n.due, '');
  assert.equal(n.amount, '');
  assert.equal(n.car, null);
  assert.deepEqual(n.found, []);
});

test('date and amount helpers', () => {
  assert.deepEqual(findDates('on 1st March 2027 and 02/03/27').map(d => d.value), ['2027-03-01', '2027-03-02']);
  assert.deepEqual(findDates('31/02/2026 is not a date').map(d => d.value), []);
  assert.deepEqual(findAmounts('£1,200.00 and £ 35 and 90.00 GBP').map(a => a.value), [1200, 35, 90]);
});

test('a lapsed early-payment discount moves the reminder to the full charge', async () => {
  const {lapseDiscounts} = await import('./notice.js');
  const scan = {discount: {amount: 65, due: '2026-12-16'}, full: {amount: 130, due: '2026-12-30'}};
  const ticket = {category: 'Parking notice', due: '2026-12-16', amount: '65', scan};
  const redated = {...ticket, due: '2026-12-20'};
  const handled = {...ticket, done: true};
  const plain = {category: 'MOT', due: '2026-01-01'};

  const before = lapseDiscounts([ticket], '2026-12-16');
  assert.equal(before.lapsed.length, 0, 'still open on the last day');

  const {reminders, lapsed} = lapseDiscounts([ticket, redated, handled, plain], '2026-12-17');
  assert.equal(lapsed.length, 1);
  assert.equal(reminders[0].due, '2026-12-30');
  assert.equal(reminders[0].amount, '130');
  assert.equal(reminders[0].scan.lapsed, true);
  assert.deepEqual(reminders.slice(1), [redated, handled, plain]);
  assert.equal(lapseDiscounts(reminders, '2026-12-18').lapsed.length, 0, 'only once');
});
