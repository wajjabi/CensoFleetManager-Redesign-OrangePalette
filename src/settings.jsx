import {useState} from 'react';
import {BellRing, CalendarPlus, LogOut, Trash2, Mail, MessageSquareText, Phone} from 'lucide-react';
import {Band, List, Row, Section} from '@/components/parts';
import {FormRow, SelectRow, activeItems, inlineInput} from '@/car';
import {exportIcs} from '@/lib/ics';
import {PaymentMethod} from '@/payments';
import {leadOptions, notifyOf, requestPushPermission, savePreferences} from '@/lib/notify';
import {formatPhone} from '@/lib/store';
import {cn} from '@/lib/utils';

function ToggleRow({icon: Icon, label, id, checked, onChange, tile}) {
  return (
    <FormRow label={<span className="flex items-center gap-3"><span className={cn('f-tile-ic is-sm', tile)}><Icon aria-hidden="true" /></span>{label}</span>} onClick={() => onChange(!checked)}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={event => { event.stopPropagation(); onChange(!checked); }}
        className="f-switch"
      />
    </FormRow>
  );
}

const channels = [
  {key: 'push', label: 'Push notifications', icon: BellRing, tile: 'bg-orange'},
  {key: 'sms', label: 'Text (SMS)', icon: MessageSquareText, tile: 'bg-green'},
  {key: 'email', label: 'Email', icon: Mail, tile: 'bg-blue'},
  {key: 'call', label: 'Phone call', icon: Phone, tile: 'bg-yellow'},
];

export function Account({account, onChange, onToast, logout, onDelete}) {
  const notify = notifyOf(account);
  const [name, setName] = useState(account.name || '');
  const [email, setEmail] = useState(account.email || '');
  const upcoming = activeItems(account).filter(item => item.due);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function update(changes) {
    const next = {...account, ...changes};
    onChange(changes);
    if (changes.notify || 'email' in changes) savePreferences(next);
  }
  async function toggle(key, value) {
    if (key === 'push' && value && !(await requestPushPermission())) {
      onToast('Notifications are off for Censo Fleet in your phone’s settings.');
      return;
    }
    update({notify: {...notify, [key]: value}});
  }
  async function exportAll() {
    try {
      const result = await exportIcs(upcoming, account, 'fleet-reminders');
      if (result === 'downloaded') onToast('Calendar file downloaded.');
    } catch {
      onToast('Couldn’t create the calendar file.');
    }
  }

  return (
    <>
      <Band tone="blue">
        <h1 className="f-h1 mt-2 text-[1.75rem]">Account</h1>
        <p className="mt-2 text-[15px] font-semibold">Your details, reminders and how we reach you.</p>
      </Band>

      <Section title="Profile">
        <List>
          <FormRow label="Name" htmlFor="name">
            <input
              id="name"
              value={name}
              onChange={event => setName(event.target.value)}
              onBlur={() => { const trimmed = name.trim(); if (trimmed && trimmed !== account.name) update({name: trimmed}); else setName(account.name || ''); }}
              maxLength={40}
              autoComplete="given-name"
              className={inlineInput}
            />
          </FormRow>
          <FormRow label="Mobile"><span className="tabular-nums">{formatPhone(account.phone || '')}</span></FormRow>
          <FormRow label="Email" htmlFor="email">
            <input
              id="email"
              type="email"
              inputMode="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              onBlur={() => { const trimmed = email.trim(); if (trimmed !== (account.email || '')) update({email: trimmed}); }}
              placeholder="Add"
              autoComplete="email"
              spellCheck={false}
              className={inlineInput}
            />
          </FormRow>
        </List>
      </Section>

      <Section title="Payment card">
        <PaymentMethod card={account.card} customer={account.phone} onChange={card => onChange({card})} />
      </Section>

      <Section title="Notifications">
        <List>
          {channels.map(channel => (
            <ToggleRow key={channel.key} id={`notify-${channel.key}`} icon={channel.icon} tile={channel.tile} label={channel.label} checked={notify[channel.key]} onChange={value => toggle(channel.key, value)} />
          ))}
        </List>
        <div className="mt-5">
          <List>
            <SelectRow label="Remind me" id="lead" display={leadOptions.find(option => option.value === notify.lead)?.label} value={notify.lead} onChange={event => update({notify: {...notify, lead: Number(event.target.value)}})}>
              {leadOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </SelectRow>
          </List>
        </div>
      </Section>

      <Section title="Calendar">
        <List>
          <Row
            icon={CalendarPlus}
            iconBg="bg-yellow"
            title="Add all to calendar"
            meta={`${upcoming.length} ${upcoming.length === 1 ? 'reminder' : 'reminders'}`}
            onClick={upcoming.length ? exportAll : undefined}
          />
        </List>
      </Section>

      <div className="mt-10 grid gap-5">
        <button type="button" onClick={logout} className="f-btn f-btn-secondary f-btn-block">
          <LogOut aria-hidden="true" />Log out
        </button>

        {confirming ? (
          <div className="f-card f-pop bg-urgent-tint p-4">
            <p className="font-display text-[19px] font-bold">Delete your account?</p>
            <p className="mt-2 text-[15px] leading-relaxed font-semibold">Your cars, reminders, bookings and documents are removed for good.</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button type="button" className="f-btn f-btn-secondary f-btn-sm" disabled={deleting} onClick={() => setConfirming(false)}>Cancel</button>
              <button
                type="button"
                className="f-btn f-btn-ink f-btn-sm"
                disabled={deleting}
                onClick={async () => { setDeleting(true); if (!(await onDelete())) setDeleting(false); }}
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="f-link mx-auto text-[15px] text-red">
            <Trash2 className="size-4" aria-hidden="true" />Delete account
          </button>
        )}
      </div>
    </>
  );
}
