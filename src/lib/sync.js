// Keeps the signed-in account in step with the server so reminders, bookings and
// notification settings reach the back office. No-op without VITE_API_URL or a login token.
import {api, getToken, hasApi} from '@/lib/api';

export const canSync = () => hasApi && Boolean(getToken());

// Returns the server copy of the account, or null when there isn't one yet.
export async function pullAccount() {
  if (!canSync()) return null;
  const {data} = await api('GET', '/sync');
  return data || null;
}

// Saves the account. When the server holds a newer copy it is returned so the caller can adopt it.
export async function pushAccount(account) {
  if (!canSync() || !account) return null;
  try {
    await api('PUT', '/sync', {data: account, updatedAt: Date.now()});
    return null;
  } catch (error) {
    return error.status === 409 && error.data?.data ? error.data.data : null;
  }
}
