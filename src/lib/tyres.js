import {dateIn} from '@/lib/store';

// Tread estimates use the 20p test: the coin's outer band is about 3mm deep.
// UK legal minimum is 1.6mm; most fitters recommend changing at 3mm.
export const treadOptions = [
  {id: 'new', label: 'New or nearly new', detail: 'Fitted in the last few months', mm: 7.5},
  {id: 'good', label: 'Can’t see the outer band', detail: 'Plenty of tread left', mm: 5},
  {id: 'some', label: 'Can see part of the band', detail: 'Getting close', mm: 3.5},
  {id: 'low', label: 'Can see the whole band', detail: 'Change them soon', mm: 2.5},
  {id: 'unsure', label: 'Not sure', detail: 'Add a photo and we’ll check', mm: null},
];

export const mileageUnits = [
  {id: 'week', label: 'a week', perYear: 52},
  {id: 'month', label: 'a month', perYear: 12},
  {id: 'year', label: 'a year', perYear: 1},
];

const REPLACE_AT = 3;
const MILES_PER_MM = 6000; // typical car tyre wear
const MAX_DAYS = 5 * 365; // rubber ages out after about five years regardless of tread

export const annualMiles = mileage => {
  const unit = mileageUnits.find(option => option.id === mileage?.per);
  const value = Number(mileage?.value);
  return unit && value > 0 ? Math.round(value * unit.perYear) : null;
};

export const treadOf = id => treadOptions.find(option => option.id === id);

// Returns {due, days} for when the tyres should be changed, or null if there isn't enough to go on.
export function estimateTyreChange(tyres, mileage) {
  const mm = treadOf(tyres?.tread)?.mm;
  if (!mm) return null;
  if (mm <= REPLACE_AT) return {due: dateIn(14), days: 14};
  const miles = annualMiles(mileage);
  if (!miles) return null;
  const days = Math.min(MAX_DAYS, Math.round(((mm - REPLACE_AT) * MILES_PER_MM / miles) * 365));
  return {due: dateIn(days), days};
}

export const formatMiles = miles => `${new Intl.NumberFormat('en-GB').format(miles)} miles a year`;
