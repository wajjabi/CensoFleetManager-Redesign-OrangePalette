// Sends one message to a customer on every channel they have switched on, and records it for the in-app inbox.
// Used for booking updates and perk updates. Reminders go through the scheduler, which uses the same senders.

export async function contactFor(db, userId) {
  const {rows: [row]} = await db.query(
    `SELECT u.id, u.phone, u.email, n.push_on, n.sms_on, n.email_on, n.call_on, n.whatsapp_on, n.email_address, n.phone AS contact_phone
     FROM users u LEFT JOIN notify_prefs n ON n.user_id = u.id WHERE u.id = $1`,
    [userId],
  );
  if (!row) return null;
  const {rows: tokens} = await db.query('SELECT token, platform FROM device_tokens WHERE user_id = $1', [userId]);
  return {
    id: row.id,
    phone: row.phone || row.contact_phone || null,
    email: row.email_address || row.email || null,
    push: row.push_on !== false && tokens.length > 0,
    sms: row.sms_on === true,
    whatsapp: row.whatsapp_on === true,
    // Transactional email (booking confirmed etc.) goes to anyone with an address unless they never set preferences and have none.
    emailOn: row.email_on !== false,
    tokens,
  };
}

export function senders({db, services, config}) {
  const company = config.companyName;
  return {
    push: services.push && (async (contact, msg) => {
      let delivered = 0;
      for (const {token, platform} of contact.tokens) {
        const result = await services.push.send(token, {title: msg.subject, body: msg.text, data: msg.data || {}}, platform);
        if (result.gone) await db.query('DELETE FROM device_tokens WHERE token = $1', [token]);
        else if (result.ok) delivered += 1;
      }
      if (!delivered) throw new Error('no device took the push');
    }),
    sms: services.sms && ((contact, msg) => services.sms.send(contact.phone, `${company}: ${msg.text}`)),
    whatsapp: services.whatsapp && ((contact, msg) => services.whatsapp.send(contact.phone, `${msg.text}\n\nReply to this chat to ask Fleet anything about your car.`)),
    email: services.email && ((contact, msg) => services.email.send({to: contact.email, subject: msg.subject, text: `${msg.text}\n\nOpen ${company} to see the details.`})),
  };
}

// key: a stable id for what this message is about (e.g. booking:abc), version: what changed (e.g. confirmed).
// Each channel sends at most once per key + version.
export async function notifyCustomer(deps, userId, {key, version, subject, text, data}) {
  const {db, log = console} = deps;
  const contact = await contactFor(db, userId);
  if (!contact) return {sent: 0};
  const all = senders(deps);
  const wanted = {
    push: contact.push,
    sms: contact.sms && contact.phone,
    whatsapp: contact.whatsapp && contact.phone,
    email: contact.emailOn && contact.email,
  };
  const message = {subject, text, data};
  let sent = 0;
  await db.query(
    'INSERT INTO notifications_sent (user_id, reminder_key, due, channel, message) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
    [userId, key, version, 'inbox', `${subject}\n${text}`],
  );
  for (const [channel, on] of Object.entries(wanted)) {
    if (!on || !all[channel]) continue;
    const claim = await db.query(
      'INSERT INTO notifications_sent (user_id, reminder_key, due, channel, message) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING channel',
      [userId, key, version, channel, `${subject}\n${text}`],
    );
    if (!claim.rows.length) continue;
    try {
      await all[channel](contact, message);
      sent += 1;
    } catch (err) {
      log.error(`[notify] ${channel} failed for user ${userId}`, err.message);
      await db.query('DELETE FROM notifications_sent WHERE user_id = $1 AND reminder_key = $2 AND due = $3 AND channel = $4', [userId, key, version, channel]);
    }
  }
  return {sent};
}
