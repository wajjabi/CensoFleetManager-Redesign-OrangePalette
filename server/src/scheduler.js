import {parseLead} from './routes/notify.js';
import {senders as channelSenders} from './lib/messaging.js';

const dayInZone = (date, timeZone) => new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(date);
const hourInZone = (date, timeZone) => Number(new Intl.DateTimeFormat('en-GB', {timeZone, hour: '2-digit', hourCycle: 'h23'}).format(date));
const daysBetween = (from, to) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000);
const displayDate = date => new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}).format(new Date(date + 'T12:00:00Z'));
const formatReg = reg => (/^[A-Z]{2}\d{2}[A-Z]{3}$/.test(reg) ? `${reg.slice(0, 4)} ${reg.slice(4)}` : reg);

function preferencesFor(row, data, config) {
  const fallbackLead = config.scheduler.defaultLeadDays;
  if (row.push_on !== null && row.push_on !== undefined) {
    return {sms: row.sms_on, email: row.email_on, call: row.call_on, push: row.push_on, whatsapp: row.whatsapp_on === true, lead: row.lead_days, emailAddress: row.email_address || data.email || row.login_email || null};
  }
  const n = data.notify || {};
  return {
    sms: n.sms === true, email: Boolean(n.email), call: n.call === true, push: n.push === true, whatsapp: n.whatsapp === true,
    lead: parseLead(n.lead, fallbackLead),
    emailAddress: n.emailAddress || (typeof n.email === 'string' ? n.email : null) || data.email || row.login_email || null,
  };
}

function describe(reminder, days) {
  const what = reminder.title || reminder.category || 'Reminder';
  const car = reminder.car ? ` for ${formatReg(String(reminder.car))}` : '';
  const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  return {
    subject: `${what}${car} is due ${when}`,
    text: `${what}${car} is due ${when}, on ${displayDate(reminder.due)}.`,
  };
}

// One pass: for every synced account, notify each enabled channel about reminders due within the lead time.
// A row in notifications_sent is claimed before sending, so concurrent runs or replicas never double-send.
export async function runReminders({db, services, config, log = console, now = new Date()}) {
  const {timeZone, startHour, endHour} = config.scheduler;
  const hour = hourInZone(now, timeZone);
  if (hour < startHour || hour >= endHour) return {skipped: 'quiet_hours', sent: 0};
  const today = dayInZone(now, timeZone);

  const {rows} = await db.query(
    `SELECT u.id AS user_id, COALESCE(u.phone, n.phone) AS phone, u.email AS login_email, a.data, n.push_on, n.sms_on, n.email_on, n.call_on, n.whatsapp_on, n.lead_days, n.email_address
     FROM account_data a JOIN users u ON u.id = a.user_id LEFT JOIN notify_prefs n ON n.user_id = a.user_id`,
  );
  const {rows: tokenRows} = await db.query('SELECT user_id, token, platform FROM device_tokens');
  const tokensOf = new Map();
  for (const t of tokenRows) tokensOf.set(t.user_id, [...(tokensOf.get(t.user_id) || []), {token: t.token, platform: t.platform}]);

  const shared = channelSenders({db, services, config});
  const contact = (row, prefs) => ({id: row.user_id, phone: row.phone, email: prefs.emailAddress, tokens: tokensOf.get(row.user_id) || []});
  const senders = {
    sms: services.sms && ((row, msg) => services.sms.send(row.phone, `Censo Fleet: ${msg.text} Open the app to sort it.`)),
    email: services.email && ((row, msg, prefs) => services.email.send({to: prefs.emailAddress, subject: msg.subject, text: `${msg.text}\n\nOpen Censo Fleet to see the details.`})),
    call: services.voice && ((row, msg) => services.voice.call(row.phone, `Hello, this is Censo Fleet with a reminder. ${msg.text}`)),
    push: shared.push && ((row, msg, prefs) => shared.push(contact(row, prefs), msg)),
    whatsapp: shared.whatsapp && ((row, msg, prefs) => shared.whatsapp(contact(row, prefs), msg)),
  };
  const reachable = (ch, row, prefs) => ch === 'email' ? prefs.emailAddress : ch === 'push' ? (tokensOf.get(row.user_id) || []).length > 0 : row.phone;

  const stats = {sent: 0, failed: 0, considered: 0};
  for (const row of rows) {
    const data = row.data || {};
    const prefs = preferencesFor(row, data, config);
    const channels = Object.keys(senders).filter(ch => senders[ch] && prefs[ch] && reachable(ch, row, prefs));
    if (!Array.isArray(data.reminders)) continue;

    for (const reminder of data.reminders) {
      if (!reminder || reminder.done || typeof reminder.due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(reminder.due)) continue;
      const days = daysBetween(today, reminder.due);
      const lead = reminder.lead !== undefined && reminder.lead !== '' ? parseLead(reminder.lead, prefs.lead) : prefs.lead;
      if (days < 0 || days > lead) continue;
      stats.considered += 1;
      const key = String(reminder.id || `${reminder.car || ''}|${reminder.category || reminder.title || ''}`);
      const msg = {...describe(reminder, days), data: {kind: 'reminder', key}};
      const record = `${msg.subject}\n${msg.text}`;
      // Every due reminder lands in the in-app inbox, whichever channels are switched on.
      await db.query(
        'INSERT INTO notifications_sent (user_id, reminder_key, due, channel, message) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
        [row.user_id, key, reminder.due, 'inbox', record],
      );

      for (const channel of channels) {
        const claim = await db.query(
          'INSERT INTO notifications_sent (user_id, reminder_key, due, channel, message) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING channel',
          [row.user_id, key, reminder.due, channel, record],
        );
        if (!claim.rows.length) continue;
        try {
          await senders[channel](row, msg, prefs);
          stats.sent += 1;
        } catch (err) {
          stats.failed += 1;
          log.error(`[scheduler] ${channel} reminder failed for user ${row.user_id}`, err.message);
          await db.query('DELETE FROM notifications_sent WHERE user_id = $1 AND reminder_key = $2 AND due = $3 AND channel = $4', [row.user_id, key, reminder.due, channel]);
        }
      }
    }
  }
  return stats;
}

export function startScheduler(deps) {
  const {config, log = console} = deps;
  if (!config.scheduler.enabled) {
    log.info('[scheduler] disabled');
    return () => {};
  }
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const stats = await runReminders(deps);
      log.info('[scheduler] run complete', JSON.stringify(stats));
    } catch (err) {
      log.error('[scheduler] run failed', err);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(tick, 30_000);
  const timer = setInterval(tick, config.scheduler.intervalMs);
  return () => { clearTimeout(first); clearInterval(timer); };
}
