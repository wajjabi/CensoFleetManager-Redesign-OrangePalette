import {useState} from 'react';
import {BellRing, CalendarPlus, LogOut, Trash2, Mail, MessageSquareText, Phone} from 'lucide-react';
import {List, Row, Section} from '@/components/parts';
import {Button} from '@/components/ui/button';
import {FormRow, SelectRow, activeItems, inlineInput} from '@/car';
import {exportIcs} from '@/lib/ics';
import {PaymentMethod} from '@/payments';
import {leadOptions, notifyOf, requestPushPermission, savePreferences} from '@/lib/notify';
import {formatPhone} from '@/lib/store';
import {cn} from '@/lib/utils';

function ToggleRow({icon: Icon, label, id, checked, onChange}) {
  return (
    <FormRow label={<span className="flex items-center gap-3"><Icon className="size-[18px] text-muted-foreground" aria-hidden="true" />{label}</span>} onClick={() => onChange(!checked)}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={event => { event.stopPropagation(); onChange(!checked); }}
        className={cn(
          'relative inline-flex h-[31px] w-[51px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors duration-200 focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none',
          checked ? 'bg-emerald-500' : 'bg-white/15',
        )}
      >
        <span className={cn('size-[27px] rounded-full bg-white shadow-sm transition-transform duration-200', checked && 'translate-x-5')} />
      </button>
    </FormRow>
  );
}

const channels = [
  {key: 'push', label: 'Push notifications', icon: BellRing},
  {key: 'sms', label: 'Text (SMS)', icon: MessageSquareText},
  {key: 'email', label: 'Email', icon: Mail},
  {key: 'call', label: 'Phone call', icon: Phone},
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
      <div className="flex h-14 items-center" />
      <h1 className="mt-6 text-[2rem] leading-[1.12] font-semibold tracking-[-0.03em]">Account</h1>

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
            <ToggleRow key={channel.key} id={`notify-${channel.key}`} icon={channel.icon} label={channel.label} checked={notify[channel.key]} onChange={value => toggle(channel.key, value)} />
          ))}
        </List>
        <div className="mt-4">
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
            title="Add all to calendar"
            meta={`${upcoming.length} ${upcoming.length === 1 ? 'reminder' : 'reminders'}`}
            onClick={upcoming.length ? exportAll : undefined}
          />
        </List>
      </Section>

      <div className="mt-9">
        <List>
          <button type="button" onClick={logout} className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 text-left text-[15px] text-destructive transition-colors duration-200 hover:bg-white/[0.03] focus-visible:bg-white/[0.04] focus-visible:outline-none">
            <LogOut className="size-[18px]" aria-hidden="true" />Log out
          </button>
        </List>
      </div>

      <div className="mt-4">
        {confirming ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/[0.06] p-4">
            <p className="text-[15px] font-medium">Delete your account?</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">Your cars, reminders, bookings and documents are removed for good.</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button type="button" variant="ghost" className="h-11 rounded-xl" disabled={deleting} onClick={() => setConfirming(false)}>Cancel</Button>
              <Button
                type="button"
                className="h-11 rounded-xl bg-destructive text-white hover:bg-destructive/90"
                disabled={deleting}
                onClick={async () => { setDeleting(true); if (!(await onDelete())) setDeleting(false); }}
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </Button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[13px] text-muted-foreground transition-colors duration-200 hover:text-destructive focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none">
            <Trash2 className="size-4" aria-hidden="true" />Delete account
          </button>
        )}
      </div>
    </>
  );
}
