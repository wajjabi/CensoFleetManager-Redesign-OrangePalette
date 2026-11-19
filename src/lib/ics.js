import {Capacitor} from '@capacitor/core';
import {categoryOf, itemTitle} from '@/lib/categories';
import {formatMoney, formatReg} from '@/lib/store';

// Calendar export: an .ics file the phone's Calendar or Reminders app can import.
const ALARM_HOUR = 9;

const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const day = date => date.replace(/-/g, '');
const nextDay = date => {
  const [year, month, dayOfMonth] = date.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, dayOfMonth + 1));
  return next.toISOString().slice(0, 10).replace(/-/g, '');
};
const escape = text => String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// RFC 5545: lines over 75 octets fold onto continuation lines starting with a space.
function fold(line) {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const parts = [];
  let current = '';
  for (const char of line) {
    if (bytes.encode(current + char).length > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = '';
    }
    current += char;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

// Alarm at 9am, `lead` days before the all-day event (which starts at midnight).
export function trigger(lead = 0) {
  const hours = Number(lead) * 24 - ALARM_HOUR;
  if (hours <= 0) return `PT${-hours}H`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return `-P${days ? `${days}D` : ''}${rest ? `T${rest}H` : ''}`;
}

export function rrule(months) {
  const repeat = Number(months) || 0;
  if (repeat <= 0) return '';
  return repeat % 12 === 0 ? `FREQ=YEARLY;INTERVAL=${repeat / 12}` : `FREQ=MONTHLY;INTERVAL=${repeat}`;
}

function event(item, account, lead, now) {
  const reg = account.cars[item.car]?.reg || '';
  const title = [itemTitle(item), reg && formatReg(reg)].filter(Boolean).join(' · ');
  const category = categoryOf(item.category);
  const notes = [
    category.notice && (item.nextAction || 'Review notice'),
    formatMoney(item.amount),
    item.detail,
  ].filter(Boolean).join('\n');
  const rule = category.notice ? '' : rrule(item.repeat);
  return [
    'BEGIN:VEVENT',
    `UID:${[account.phone || 'fleet', reg, item.category, item.index ?? ''].join('-').replace(/[^\w-]/g, '')}@fleet.censo`,
    `DTSTAMP:${now}`,
    `DTSTART;VALUE=DATE:${day(item.due)}`,
    `DTEND;VALUE=DATE:${nextDay(item.due)}`,
    `SUMMARY:${escape(title)}`,
    notes && `DESCRIPTION:${escape(notes)}`,
    rule && `RRULE:${rule}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escape(title)}`,
    `TRIGGER:${trigger(lead)}`,
    'END:VALARM',
    'END:VEVENT',
  ].filter(Boolean);
}

export function buildIcs(items, account, lead = account.notify?.lead ?? 7) {
  const now = stamp();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Censo//Fleet//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Censo Fleet',
    ...items.filter(item => item.due && !item.done).flatMap(item => event(item, account, lead, now)),
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

const fileName = name => `${name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'fleet'}.ics`;

// Native: write to cache and open the share sheet. Phones: Web Share. Otherwise download.
// Resolves 'shared', 'downloaded' or 'cancelled'.
export async function exportIcs(items, account, name = 'fleet-reminders') {
  const text = buildIcs(items, account);
  const file = fileName(name);

  if (Capacitor.isNativePlatform()) {
    const [{Filesystem, Directory, Encoding}, {Share}] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const {uri} = await Filesystem.writeFile({path: file, data: text, directory: Directory.Cache, encoding: Encoding.UTF8});
    try {
      await Share.share({title: 'Add to calendar', files: [uri]});
      return 'shared';
    } catch {
      return 'cancelled';
    }
  }

  const blob = new Blob([text], {type: 'text/calendar;charset=utf-8'});
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  if (touch && navigator.canShare) {
    const shared = new File([blob], file, {type: 'text/calendar'});
    if (navigator.canShare({files: [shared]})) {
      try {
        await navigator.share({files: [shared], title: 'Add to calendar'});
        return 'shared';
      } catch (error) {
        if (error?.name === 'AbortError') return 'cancelled';
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), {href: url, download: file});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
