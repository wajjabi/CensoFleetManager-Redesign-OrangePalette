// Booking requests. Saved on the account first; when VITE_API_URL is set they are
// also sent to the booking desk, and statuses (confirmed slot, garage, price) are pulled back.
import {categoryOf} from '@/lib/categories';

import {API, api, hasApi} from '@/lib/api';
export {hasApi};

export const modes = [
  {id: 'collect', label: 'Collect & return'},
  {id: 'dropoff', label: 'I’ll drop it off'},
  {id: 'mobile', label: 'Mobile at my address'},
];
export const modeLabel = id => modes.find(mode => mode.id === id)?.label || id;

export const statuses = [
  {id: 'requested', label: 'Requested'},
  {id: 'quoted', label: 'Quote ready'},
  {id: 'confirmed', label: 'Confirmed'},
  {id: 'in_progress', label: 'In progress'},
  {id: 'completed', label: 'Completed'},
];
export const statusLabel = id => id === 'cancelled' ? 'Cancelled' : statuses.find(status => status.id === id)?.label || id;
export const isOpen = booking => ['requested', 'quoted', 'confirmed', 'in_progress'].includes(booking.status);
export const openBookings = account => (account.bookings || []).filter(isOpen);
export const bookingTitle = booking => booking.types.map(type => categoryOf(type).label).join(' & ');

export const validPostcode = value => /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(value.trim());
export const formatPostcode = value => {
  const clean = value.toUpperCase().replace(/\s+/g, '');
  return clean.length > 3 ? `${clean.slice(0, -3)} ${clean.slice(-3)}` : clean;
};

// Fields the booking desk owns; everything else stays as the customer entered it.
const REMOTE_FIELDS = ['status', 'slot', 'garage', 'garageId', 'price', 'reference'];
const pick = data => Object.fromEntries(REMOTE_FIELDS.filter(key => data?.[key] !== undefined && data[key] !== null).map(key => [key, data[key]]));

// Returns the desk's updates for this booking, or null when local only / unreachable.
export async function sendBooking(booking, account) {
  if (!API) return null;
  try {
    const car = account.cars[booking.car];
    const data = await api('POST', '/bookings', {
      id: booking.id,
      car: car?.reg || String(booking.car),
      types: booking.types,
      dates: (booking.dates || []).filter(Boolean),
      first: booking.first ? 'first available' : '',
      mode: booking.mode || '',
      address: [booking.address, booking.postcode].filter(Boolean).join(', '),
      notes: booking.notes || '',
      ...(booking.garageId && {garageId: booking.garageId}),
    });
    return {...pick(data.booking), synced: true};
  } catch {
    return null;
  }
}

export async function sendCancel(booking, account) {
  if (!API) return;
  try {
    await api('POST', `/bookings/${encodeURIComponent(booking.id)}/cancel`);
  } catch {
    // Best effort: the next refresh keeps the local cancellation.
  }
}

// Returns {id: updates} for this account's bookings, or null.
export async function fetchBookings(account) {
  if (!API || !account) return null;
  try {
    const data = await api('GET', '/bookings');
    const list = data?.bookings;
    if (!Array.isArray(list)) return null;
    return Object.fromEntries(list.filter(item => item?.id).map(item => [item.id, pick(item)]));
  } catch {
    return null;
  }
}

export const mergeRemote = (bookings = [], updates = {}) => bookings.map(booking => {
  const remote = updates[booking.id];
  if (!remote) return booking;
  // A cancellation made on this device wins over a stale server status.
  if (booking.status === 'cancelled') return {...booking, ...remote, status: 'cancelled'};
  return {...booking, ...remote};
});
