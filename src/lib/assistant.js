// Fleet assistant. With the server and its AI configured, questions go to Claude with the synced account.
// Without them, a simple on-device summary answers "what's due" questions.
import {api, hasApi} from '@/lib/api';
import {canSync} from '@/lib/sync';
import {categoryOf, itemTitle} from '@/lib/categories';
import {dateIn, daysUntil, displayDate, formatMoney, formatReg} from '@/lib/store';

export const aiAvailable = () => hasApi && canSync();

// messages: [{role: 'user'|'assistant', content}] (proposals are not sent back). Resolves {reply, proposals}.
export async function ask(messages) {
  const trimmed = messages.slice(-20).map(({role, content}) => ({role, content: String(content).slice(0, 4000)}));
  return api('POST', '/assistant/chat', {messages: trimmed, today: dateIn(0)});
}

// Sends the text read from a notice photo (never the photo) for a better reading. Resolves fields or null.
export async function readNoticeText(text) {
  if (!aiAvailable() || text.trim().length < 20) return null;
  try {
    return (await api('POST', '/assistant/notice', {text: text.slice(0, 20000), today: dateIn(0)})).notice || null;
  } catch {
    return null;
  }
}

// The on-device fallback: what's overdue and coming up, across every car.
export function localAnswer(account) {
  const open = account.reminders.map((item, index) => ({...item, index})).filter(item => !item.done && item.due)
    .sort((a, b) => a.due.localeCompare(b.due));
  if (!open.length) return {reply: 'Nothing is due yet. Add your MOT, tax and insurance dates and I’ll keep an eye on them.', proposals: []};
  const lines = open.slice(0, 5).map(item => {
    const days = daysUntil(item.due);
    const when = days < 0 ? `${-days} days overdue` : days === 0 ? 'today' : days === 1 ? 'tomorrow' : `${displayDate(item.due)} (${days} days)`;
    const car = account.cars.length > 1 ? ` · ${formatReg(account.cars[item.car]?.reg || '')}` : '';
    return `• ${itemTitle(item)}${car}: ${when}${item.amount ? `, ${formatMoney(item.amount)}` : ''}`;
  });
  const overdue = open.filter(item => daysUntil(item.due) < 0);
  return {
    reply: `${overdue.length ? `${overdue.length} ${overdue.length === 1 ? 'thing is' : 'things are'} overdue. ` : ''}Here’s what’s next:\n${lines.join('\n')}\n\nThe full assistant answers anything about your cars once you’re signed in to the Fleet server.`,
    proposals: [],
  };
}

export const proposalText = (proposal, account) => {
  const regOf = reg => formatReg(reg || '');
  switch (proposal.type) {
    case 'add_reminder': return `Add ${proposal.title || categoryOf(proposal.category).label} for ${regOf(proposal.reg)} on ${displayDate(proposal.due)}${proposal.amount ? ` · ${formatMoney(proposal.amount)}` : ''}`;
    case 'mark_done': {
      const item = account.reminders[proposal.index];
      return item ? `Mark ${itemTitle(item)} as ${categoryOf(item.category).action?.replace(/^Mark /, '').toLowerCase() || 'done'}` : 'Mark a reminder done';
    }
    case 'request_booking': return `Request a booking: ${proposal.services.map(id => categoryOf(id).label).join(' & ')} for ${regOf(proposal.reg)}`;
    case 'request_perk': return `Request ${proposal.perk === 'callout' ? 'a diagnostic call-out' : proposal.perk === 'insurance' ? 'help with cheaper insurance' : proposal.perk === 'consult' ? 'a buying and selling consultation' : 'a collect-and-return'}${proposal.reg ? ` for ${regOf(proposal.reg)}` : ''}`;
    default: return 'Suggested action';
  }
};
