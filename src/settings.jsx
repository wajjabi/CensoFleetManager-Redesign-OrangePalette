import {useState} from 'react';
import {BellRing, CalendarPlus, CloudUpload, FileText, LifeBuoy, LogOut, MessageCircle, MessageSquareHeart, Scale, Trash2, Mail, MessageSquareText, Phone} from 'lucide-react';
import {Band, List, Row, Section} from '@/components/parts';
import {FormRow, SelectRow, activeItems, inlineInput} from '@/car';
import {exportIcs} from '@/lib/ics';
import {PaymentMethod} from '@/payments';
import {leadOptions, notifyOf, requestPushPermission, savePreferences} from '@/lib/notify';
import {formatPhone, isUkMobile, normalisePhone} from '@/lib/store';
import {API, hasApi} from '@/lib/api';
import {canSync} from '@/lib/sync';
import {registerPush, remotePush} from '@/lib/push';
import {backupAll, removeBackup} from '@/lib/files';
import {formatPostcode, validPostcode} from '@/lib/bookings';
import {PlanRow} from '@/plan';
import {LOGIN} from '@/lib/auth';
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
  {key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, tile: 'bg-green'},
];
const needsPhone = new Set(['sms', 'call', 'whatsapp']);

export function Account({account, onChange, onToast, logout, onDelete, go}) {
  const notify = notifyOf(account);
  const [name, setName] = useState(account.name || '');
  const [email, setEmail] = useState(account.email || '');
  const [mobile, setMobile] = useState(account.contactPhone ? formatPhone(account.contactPhone) : '');
  const [postcode, setPostcode] = useState(account.postcode || '');
  const [address, setAddress] = useState(account.address || '');
  const [backingUp, setBackingUp] = useState(false);
  const phone = account.phone || account.contactPhone;
  const synced = hasApi && canSync();
  const upcoming = activeItems(account).filter(item => item.due);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function update(changes) {
    const next = {...account, ...changes};
    onChange(changes);
    if (changes.notify || 'email' in changes || 'contactPhone' in changes) savePreferences(next);
  }
  async function toggle(key, value) {
    if (key === 'push' && value && !(await requestPushPermission())) {
      onToast('Notifications are off for Censo Fleet in your phone’s settings.');
      return;
    }
    if (needsPhone.has(key) && value && !phone) {
      onToast('Add your mobile number under Profile first.');
      document.getElementById('mobile')?.focus();
      return;
    }
    update({notify: {...notify, [key]: value}});
    if (key === 'push' && value && remotePush) registerPush();
  }
  function saveMobile() {
    const value = mobile.trim();
    if (!value) { if (account.contactPhone) update({contactPhone: ''}); return; }
    if (!isUkMobile(value)) { onToast('Enter a UK mobile number, like 07700 900123.'); return; }
    const normal = normalisePhone(value);
    setMobile(formatPhone(normal));
    if (normal !== account.contactPhone) update({contactPhone: normal});
  }
  function savePostcode() {
    const value = postcode.trim();
    if (value && !validPostcode(value)) { onToast('Enter a postcode, like NW1 7AB.'); return; }
    const formatted = value ? formatPostcode(value) : '';
    setPostcode(formatted);
    if (formatted !== (account.postcode || '')) update({postcode: formatted});
  }
  async function toggleBackup(value) {
    setBackingUp(true);
    try {
      if (value) {
        const count = await backupAll(account.documents);
        onToast(count ? `${count} ${count === 1 ? 'document' : 'documents'} backed up.` : 'Backup is on. New documents are backed up as you add them.');
      } else {
        await Promise.all((account.documents || []).map(doc => removeBackup(doc.id)));
        onToast('Backup is off. We’ve deleted the copies on our servers.');
      }
      onChange({backupDocs: value});
    } finally {
      setBackingUp(false);
    }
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
          {account.phone ? <FormRow label="Mobile"><span className="tabular-nums">{formatPhone(account.phone)}</span></FormRow> : (
            <FormRow label="Mobile" htmlFor="mobile">
              <input id="mobile" type="tel" inputMode="tel" value={mobile} onChange={event => setMobile(event.target.value)} onBlur={saveMobile} placeholder="For texts and WhatsApp" autoComplete="tel" className={inlineInput} />
            </FormRow>
          )}
          {LOGIN === 'email' && account.email ? (
            <FormRow label="Email"><span className="truncate">{account.email}</span></FormRow>
          ) : (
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
          )}
          <FormRow label="Postcode" htmlFor="postcode-profile">
            <input id="postcode-profile" value={postcode} onChange={event => setPostcode(event.target.value)} onBlur={savePostcode} placeholder="For bookings" autoComplete="postal-code" autoCapitalize="characters" maxLength={8} className={inlineInput} />
          </FormRow>
          <FormRow label="Address" htmlFor="address-profile">
            <input id="address-profile" value={address} onChange={event => setAddress(event.target.value)} onBlur={() => { if (address.trim() !== (account.address || '')) update({address: address.trim()}); }} placeholder="For collections" autoComplete="street-address" maxLength={200} className={inlineInput} />
          </FormRow>
        </List>
      </Section>

      <Section title="Plan">
        <PlanRow account={account} onOpen={() => go('plan')} />
      </Section>

      <Section title="Payment card">
        <PaymentMethod card={account.card} customer={account.phone || account.email} onChange={card => onChange({card})} />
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

      {hasApi && (
        <Section title="Documents">
          <List>
            <ToggleRow id="backup-docs" icon={CloudUpload} tile="bg-blue" label={backingUp ? 'Backing up…' : 'Back up documents'} checked={Boolean(account.backupDocs)}
              onChange={value => { if (!synced) { onToast('Sign in to the Fleet server to back up documents.'); return; } if (!backingUp) toggleBackup(value); }} />
          </List>
          <p className="mt-2 px-1 text-[13px] font-semibold text-ink-soft">Keeps a copy of your V5C, insurance and other files with us, so they come back on a new phone.</p>
        </Section>
      )}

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

      <Section title="Help">
        <List>
          <Row icon={MessageSquareHeart} iconBg="bg-yellow" title="Send feedback or report a bug" onClick={() => go('feedback')} />
          {API && <Row icon={LifeBuoy} iconBg="bg-green" title="Support" onClick={() => window.open(`${API}/support`, '_blank', 'noopener')} />}
          {API && <Row icon={FileText} iconBg="bg-cream" title="Privacy policy" onClick={() => window.open(`${API}/privacy`, '_blank', 'noopener')} />}
          {API && <Row icon={Scale} iconBg="bg-cream" title="Terms of service" onClick={() => window.open(`${API}/terms`, '_blank', 'noopener')} />}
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
