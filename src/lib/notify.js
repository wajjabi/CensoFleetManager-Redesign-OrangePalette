import {Capacitor} from '@capacitor/core';
import {categoryOf, itemTitle} from '@/lib/categories';
import {formatReg} from '@/lib/store';

// Notification preferences. Push = on-device local notifications.
// Text, email and phone call need a server; they're stored on the account and sent to the API when one is configured.
export const defaultNotify = {push: false, sms: false, email: false, call: false, lead: 7};
export const notifyOf = account => ({...defaultNotify, ...account?.notify});

export const leadOptions = [
  {value: 0, label: 'On the day'},
  {value: 1, label: '1 day before'},
  {value: 3, label: '3 days before'},
  {value: 7, label: '7 days before'},
  {value: 14, label: '14 days before'},
  {value: 30, label: '30 days before'},
];

const NOTIFY_HOUR = 9;
const MAX_SCHEDULED = 60; // iOS keeps 64 pending notifications at most.
const native = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('LocalNotifications');
const plugin = async () => (await import('@capacitor/local-notifications')).LocalNotifications;

export async function requestPushPermission() {
  if (!native()) return true;
  const LocalNotifications = await plugin();
  const {display} = await LocalNotifications.requestPermissions();
  return display === 'granted';
}

// Replaces every pending notification with one per upcoming active reminder.
let queue = Promise.resolve();
export function syncNotifications(account) {
  if (!native()) return Promise.resolve();
  queue = queue.then(() => reschedule(account)).catch(() => {});
  return queue;
}

async function reschedule(account) {
  const LocalNotifications = await plugin();
  const {notifications: pending} = await LocalNotifications.getPending();
  if (pending.length) await LocalNotifications.cancel({notifications: pending.map(({id}) => ({id}))});

  const prefs = notifyOf(account);
  if (!account || !prefs.push) return;
  if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;

  const now = Date.now();
  const notifications = (account.reminders || [])
    .map((item, index) => ({item, index}))
    .filter(({item}) => !item.done && item.due)
    .map(({item, index}) => {
      const [year, month, day] = item.due.split('-').map(Number);
      const lead = Number(prefs.lead) || 0;
      const at = new Date(year, month - 1, day - lead, NOTIFY_HOUR);
      const reg = account.cars[item.car]?.reg;
      const when = lead === 0 ? 'today' : `in ${lead} ${lead === 1 ? 'day' : 'days'}`;
      return {
        id: index + 1,
        title: itemTitle(item),
        body: `${categoryOf(item.category).notice ? 'Deadline' : 'Due'} ${when}${reg ? ` · ${formatReg(reg)}` : ''}`,
        schedule: {at, allowWhileIdle: true},
        extra: {index},
      };
    })
    .filter(entry => entry.schedule.at.getTime() > now)
    .sort((a, b) => a.schedule.at - b.schedule.at)
    .slice(0, MAX_SCHEDULED);

  if (notifications.length) await LocalNotifications.schedule({notifications});
}

// Server channels: send preferences when an API is configured, otherwise they stay on the device.
export async function savePreferences(account) {
  const api = import.meta.env.VITE_API_URL;
  if (!api || !account) return false;
  const {push, sms, email, call, lead} = notifyOf(account);
  try {
    const response = await fetch(`${api.replace(/\/$/, '')}/notify/preferences`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({phone: account.phone, name: account.name, email: account.email || '', channels: {push, sms, email, call}, lead}),
    });
    return response.ok;
  } catch {
    return false;
  }
}
