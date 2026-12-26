// Server push: registers this phone with the Fleet server so reminders and booking updates arrive as notifications
// even when the app is closed. iOS gives an APNs token, Android an FCM token; the server sends to each.
// Off unless VITE_REMOTE_PUSH=true, because Android needs google-services.json and iOS the Push capability first.
import {Capacitor} from '@capacitor/core';
import {api, hasApi} from '@/lib/api';
import {canSync} from '@/lib/sync';

export const remotePush = import.meta.env.VITE_REMOTE_PUSH === 'true';
const available = () => remotePush && hasApi && Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('PushNotifications');
const plugin = async () => (await import('@capacitor/push-notifications')).PushNotifications;
const KEY = 'fleet-push-token';

let listening = false;
// Ask permission (if needed), register, and send the token to the server. Resolves true when registered.
export async function registerPush() {
  if (!available() || !canSync()) return false;
  const PushNotifications = await plugin();
  let {receive} = await PushNotifications.checkPermissions();
  if (receive === 'prompt' || receive === 'prompt-with-rationale') ({receive} = await PushNotifications.requestPermissions());
  if (receive !== 'granted') return false;
  if (!listening) {
    listening = true;
    await PushNotifications.addListener('registration', async ({value}) => {
      try {
        await api('POST', '/notify/devices', {token: value, platform: Capacitor.getPlatform()});
        localStorage.setItem(KEY, value);
      } catch { /* retried on next launch */ }
    });
    await PushNotifications.addListener('registrationError', () => {});
  }
  await PushNotifications.register();
  return true;
}

// On log out: stop this phone getting the account's notifications.
export async function unregisterPush() {
  const token = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
  if (!token) return;
  try { await api('DELETE', `/notify/devices/${encodeURIComponent(token)}`); } catch { /* best effort */ }
  try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
  if (available()) { try { await (await plugin()).unregister(); } catch { /* not registered */ } }
}
