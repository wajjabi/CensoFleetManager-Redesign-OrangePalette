// Looks a registration up through the Fleet server (DVLA + DVSA). Keys stay on the server.
import {api, getToken, hasApi} from '@/lib/api';
import {dateIn} from '@/lib/store';

// Resolves to {vehicle}, {notFound: true}, or null when details aren't available
// (prototype mode, signed out, service not configured, offline). Never throws.
export async function lookupVehicle(reg) {
  if (!hasApi || !getToken()) return null;
  try {
    const {vehicle} = await api('GET', `/vehicles/${encodeURIComponent(reg)}`);
    return {vehicle};
  } catch (problem) {
    return problem.status === 404 ? {notFound: true} : null;
  }
}

// What a lookup adds to a car: the stored record plus reminders and the setup questions it answers.
export function fromLookup(vehicle) {
  if (!vehicle) return {details: null, items: [], answered: []};
  const {reg, sources, ...details} = vehicle; // eslint-disable-line no-unused-vars
  const items = [];
  const answered = [];
  if (vehicle.motDue) {
    items.push({category: 'MOT', due: vehicle.motDue, repeat: 12, source: 'dvsa'});
    answered.push('mot');
  }
  if (vehicle.taxDue && vehicle.taxStatus === 'Taxed') {
    items.push({category: 'Road tax', due: vehicle.taxDue, repeat: 12, source: 'dvla'});
    answered.push('tax');
  }
  return {details: {...details, checked: dateIn(0)}, items, answered};
}

export const describeVehicle = details => details
  ? [details.colour, details.make, details.model].filter(Boolean).join(' ') + (details.year ? ` · ${details.year}` : '')
  : '';
