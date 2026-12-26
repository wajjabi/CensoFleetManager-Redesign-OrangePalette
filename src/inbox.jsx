import {useEffect, useState} from 'react';
import {BellRing, CalendarCheck, Inbox as InboxIcon, Mail, MessageCircle, MessageSquareText, Smartphone} from 'lucide-react';
import {List, PageHeader, Row, Section} from '@/components/parts';
import {activeItems, toneFor} from '@/car';
import {api, hasApi} from '@/lib/api';
import {canSync} from '@/lib/sync';
import {categoryOf, itemTitle} from '@/lib/categories';
import {openBookings, bookingTitle, statusLabel} from '@/lib/bookings';
import {daysUntil, displayDate, formatMoney, formatReg, relativeDays} from '@/lib/store';
import {pillFor, toneOfGroup} from '@/lib/theme';
import {cn} from '@/lib/utils';

const WINDOW = 30;
const channelIcon = {push: Smartphone, sms: MessageSquareText, email: Mail, whatsapp: MessageCircle};

// Everything across every car, ranked: overdue first, then soonest. Tickets jump 21 days up the queue
// because paying late costs more; legal renewals 7 days, because driving without them is an offence.
export function priorities(account) {
  return activeItems(account)
    .filter(item => item.due && daysUntil(item.due) <= WINDOW)
    .map(item => {
      const group = categoryOf(item.category).group;
      const days = daysUntil(item.due);
      return {item, days, score: days - (group === 'fines' ? 21 : group === 'legal' ? 7 : 0)};
    })
    .sort((a, b) => a.score - b.score);
}
export const attentionCount = account => priorities(account).filter(({days}) => days <= 7).length;

const localTime = iso => new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}).format(new Date(iso));

export function Inbox({account, go, openItem, openBooking}) {
  const ranked = priorities(account);
  const bookings = openBookings(account);
  const [messages, setMessages] = useState(null);
  const live = hasApi && canSync();

  useEffect(() => {
    if (!live) return;
    let on = true;
    api('GET', '/notify/inbox').then(data => { if (on) setMessages(data.messages || []); }).catch(() => { if (on) setMessages([]); });
    return () => { on = false; };
  }, [live]);

  return (
    <>
      <PageHeader onBack={() => go('dashboard')} backLabel="Home" tone="orange" title="Notifications" description="What needs doing across all your cars, most urgent first, and every reminder we’ve sent." />

      <Section title={ranked.length ? `Needs attention · ${ranked.length}` : 'Needs attention'}>
        {ranked.length ? (
          <List>
            {ranked.map(({item}) => {
              const category = categoryOf(item.category);
              const colour = toneOfGroup(category.group);
              const tone = toneFor(item.due);
              return (
                <Row key={item.index} icon={category.icon} iconBg={colour.bg} iconFg={colour.fg} title={itemTitle(item)}
                  meta={[account.cars.length > 1 && formatReg(account.cars[item.car]?.reg || ''), displayDate(item.due), formatMoney(item.amount)].filter(Boolean).join(' · ')}
                  trailing={<span className={cn('f-pill shrink-0', pillFor(tone))}>{relativeDays(item.due)}</span>}
                  onClick={() => openItem(item)} />
              );
            })}
          </List>
        ) : <p className="f-card-sm bg-green px-4 py-3 text-[15px] font-semibold">Nothing due in the next {WINDOW} days. You’re all set.</p>}
      </Section>

      {bookings.length > 0 && (
        <Section title="Bookings in progress">
          <List>
            {bookings.map(booking => (
              <Row key={booking.id} icon={CalendarCheck} iconBg="bg-green" title={bookingTitle(booking)} meta={formatReg(account.cars[booking.car]?.reg || '')}
                trailing={<span className="f-pill pill-info shrink-0">{statusLabel(booking.status)}</span>} onClick={() => openBooking(booking.id)} />
            ))}
          </List>
        </Section>
      )}

      <Section title="Sent to you">
        {!live ? (
          <p className="text-[15px] font-semibold text-ink-soft">Reminders sent by text, email, WhatsApp and push show here once you’re signed in to the Fleet server.</p>
        ) : messages === null ? (
          <p className="text-[15px] font-semibold text-ink-soft">Loading…</p>
        ) : messages.length ? (
          <List>
            {messages.map(message => (
              <Row key={message.id} icon={message.key.startsWith('booking:') ? CalendarCheck : BellRing} iconBg="bg-yellow" title={message.subject}
                meta={[localTime(message.sentAt), message.channels.length ? `by ${message.channels.join(', ')}` : 'in the app'].join(' · ')}
                trailing={<span className="flex gap-1">{message.channels.map(ch => { const Icon = channelIcon[ch] || InboxIcon; return <Icon key={ch} className="size-4" aria-hidden="true" />; })}</span>} />
            ))}
          </List>
        ) : <p className="text-[15px] font-semibold text-ink-soft">No reminders sent yet. They start a few days before something is due.</p>}
      </Section>
    </>
  );
}
