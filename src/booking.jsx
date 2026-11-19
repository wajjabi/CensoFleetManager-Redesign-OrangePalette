import {useEffect, useState} from 'react';
import {CalendarCheck, CalendarRange, Check, MapPin, Store, Truck, X, Zap} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {AddRow, List, PageHeader, Plate, Row, Section} from '@/components/parts';
import {DateRow, FormRow, SelectRow, inlineInput} from '@/car';
import {PrimaryButton} from '@/flow';
import {bookable, categoryOf} from '@/lib/categories';
import {
  bookingTitle, fetchBookings, formatPostcode, hasApi, isOpen, mergeRemote, modeLabel, modes, openBookings,
  statusLabel, statuses, validPostcode,
} from '@/lib/bookings';
import {dateIn, displayDate, formatMoney, formatReg, uid} from '@/lib/store';
import {cn} from '@/lib/utils';

// created is a UTC timestamp; show the local calendar day.
const localDay = iso => new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}).format(new Date(iso));
const modeIcons = {collect: Truck, dropoff: Store, mobile: MapPin};
const ordinals = ['First choice', 'Second choice', 'Third choice'];
const statusTone = status => status === 'confirmed' ? 'text-emerald-400'
  : status === 'completed' || status === 'cancelled' ? 'text-muted-foreground' : 'text-amber-300';

// '2026-11-29' or '2026-11-29 09:00' read as dates; anything else the desk typed shows as is.
const formatSlot = slot => {
  const match = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?$/.exec(slot || '');
  return match ? `${displayDate(match[1])}${match[2] ? ` at ${match[2]}` : ''}` : slot;
};

// Pull confirmed slots and statuses from the booking desk when one is configured.
export function useBookingSync(account, save) {
  const phone = account?.phone;
  useEffect(() => {
    if (!hasApi || !phone || !account?.bookings?.length) return;
    let live = true;
    fetchBookings(account).then(updates => {
      if (live && updates) save(current => ({bookings: mergeRemote(current.bookings, updates)}));
    });
    return () => { live = false; };
  }, [phone]); // eslint-disable-line react-hooks/exhaustive-deps
}

function Choice({icon: Icon, label, checked, onToggle, role = 'checkbox'}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={checked}
      onClick={onToggle}
      className="flex min-h-14 w-full cursor-pointer items-center gap-3.5 px-4 py-2.5 text-left transition-colors duration-200 hover:bg-white/[0.03] focus-visible:bg-white/[0.04] focus-visible:outline-none active:bg-white/[0.05]"
    >
      <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary transition-colors duration-200', checked && 'bg-foreground text-background')}>
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 truncate text-[15px]">{label}</span>
      <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border border-white/20 transition-colors duration-200', checked && 'border-transparent bg-foreground text-background')}>
        {checked && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
      </span>
    </button>
  );
}

function Group({title, children}) {
  return (
    <div className="mt-7">
      <h2 className="mb-2.5 px-1 text-[13px] font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
      <List>{children}</List>
    </div>
  );
}

const FormError = ({children}) => children ? <p role="alert" className="mt-2 px-1 text-sm text-destructive">{children}</p> : null;

export function BookingRequest({account, draft, onBack, onSubmit}) {
  const last = (account.bookings || []).at(-1);
  const [types, setTypes] = useState(() => (draft.types || []).filter(type => categoryOf(type).bookable));
  const [car, setCar] = useState(Number(draft.car) || 0);
  const [first, setFirst] = useState(true);
  const [dates, setDates] = useState(['', '', '']);
  const [mode, setMode] = useState(last?.mode || 'collect');
  const [errors, setErrors] = useState({});
  const earliest = dateIn(1);

  const toggle = id => {
    setTypes(current => current.includes(id) ? current.filter(type => type !== id) : [...current, id]);
    setErrors(current => ({...current, types: ''}));
  };
  const setDate = (i, value) => {
    setDates(current => current.map((date, at) => at === i ? value : date));
    setErrors(current => ({...current, dates: ''}));
  };
  // Show the next date slot once the previous one is chosen.
  const shownDates = Math.min(3, dates.filter(Boolean).length + 1);

  function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const chosen = [...new Set(dates.filter(Boolean))].sort();
    const next = {
      types: types.length ? '' : 'Choose at least one.',
      dates: first ? '' : !chosen.length ? 'Choose a date.' : chosen.some(date => date < earliest) ? 'Choose dates from tomorrow.' : '',
      postcode: validPostcode(values.postcode || '') ? '' : 'Enter a postcode, like SW1A 1AA.',
      address: mode !== 'dropoff' && !values.address?.trim() ? 'Enter the address.' : '',
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    onSubmit({
      id: uid(),
      car,
      types: bookable.map(category => category.id).filter(id => types.includes(id)),
      dates: first ? [] : chosen,
      first,
      mode,
      postcode: formatPostcode(values.postcode),
      address: values.address?.trim() || '',
      notes: values.notes?.trim() || '',
      status: 'requested',
      created: new Date().toISOString(),
    });
  }

  return (
    <>
      <PageHeader onBack={onBack} title="Book it in" />

      <form className="mt-4" onSubmit={submit} noValidate>
        <Group title="What">
          {bookable.map(category => (
            <Choice key={category.id} icon={category.icon} label={category.label} checked={types.includes(category.id)} onToggle={() => toggle(category.id)} />
          ))}
        </Group>
        <FormError>{errors.types}</FormError>

        <Group title="Vehicle">
          <SelectRow label="Vehicle" id="booking-car" display={formatReg(account.cars[car]?.reg || '')} value={car} onChange={event => setCar(Number(event.target.value))}>
            {account.cars.map((entry, i) => <option key={entry.reg} value={i}>{formatReg(entry.reg)}</option>)}
          </SelectRow>
        </Group>

        <Group title="When">
          <Choice role="radio" icon={Zap} label="First available" checked={first} onToggle={() => { setFirst(true); setErrors(current => ({...current, dates: ''})); }} />
          <Choice role="radio" icon={CalendarRange} label="Preferred dates" checked={!first} onToggle={() => setFirst(false)} />
          {!first && Array.from({length: shownDates}, (_, i) => (
            <DateRow key={i} label={ordinals[i]} id={`booking-date-${i}`} value={dates[i]} error={i === 0 && errors.dates} placeholder={i ? 'Optional' : 'Choose'} onChange={value => setDate(i, value)} />
          ))}
        </Group>
        <FormError>{errors.dates}</FormError>

        <Group title="How">
          {modes.map(option => (
            <Choice key={option.id} role="radio" icon={modeIcons[option.id]} label={option.label} checked={mode === option.id} onToggle={() => { setMode(option.id); setErrors(current => ({...current, address: ''})); }} />
          ))}
        </Group>

        <Group title="Where">
          <FormRow label="Postcode" htmlFor="postcode">
            <input id="postcode" name="postcode" defaultValue={last?.postcode || account.postcode || ''} autoComplete="postal-code" autoCapitalize="characters" maxLength={8} placeholder="Required" aria-invalid={Boolean(errors.postcode)} className={cn(inlineInput, 'uppercase placeholder:normal-case')} />
          </FormRow>
          {mode !== 'dropoff' && (
            <FormRow label="Address" htmlFor="address">
              <input id="address" name="address" defaultValue={last?.address || account.address || ''} autoComplete="street-address" maxLength={120} placeholder="Required" aria-invalid={Boolean(errors.address)} className={inlineInput} />
            </FormRow>
          )}
        </Group>
        <FormError>{errors.postcode || errors.address}</FormError>

        <div className="mt-4">
          <List>
            <FormRow label="Notes" htmlFor="notes">
              <input id="notes" name="notes" maxLength={240} autoComplete="off" placeholder="Optional" className={inlineInput} />
            </FormRow>
          </List>
        </div>

        <div className="mt-8">
          <PrimaryButton type="submit" className="w-full"><span className="font-semibold">Request booking</span></PrimaryButton>
        </div>
      </form>
    </>
  );
}

function Timeline({status}) {
  const reached = statuses.findIndex(step => step.id === status);
  const cancelled = status === 'cancelled';
  return (
    <ol className="rounded-2xl border border-border bg-card px-4 py-1">
      {statuses.map((step, i) => {
        const done = cancelled ? i === 0 : i <= reached;
        const current = !cancelled && i === reached;
        return (
          <li key={step.id} className="relative flex min-h-14 items-center gap-3.5">
            {i < statuses.length - 1 && <span className={cn('absolute top-[38px] left-[11px] h-[calc(100%-32px)] w-px', done && i < reached ? 'bg-foreground/60' : 'bg-border')} aria-hidden="true" />}
            <span className={cn('relative flex size-6 shrink-0 items-center justify-center rounded-full border', done ? 'border-transparent bg-foreground text-background' : 'border-white/20')}>
              {done && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
            </span>
            <span className={cn('text-[15px]', done ? 'font-medium' : 'text-muted-foreground')}>{step.label}</span>
            {current && <span className="sr-only">(current)</span>}
          </li>
        );
      })}
      {cancelled && (
        <li className="flex min-h-14 items-center gap-3.5 border-t border-border">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive"><X className="size-3.5" strokeWidth={3} aria-hidden="true" /></span>
          <span className="text-[15px] font-medium">Cancelled</span>
        </li>
      )}
    </ol>
  );
}

const Info = ({label, children}) => children ? <FormRow label={label}><span className="truncate text-foreground/80">{children}</span></FormRow> : null;

export function BookingDetail({account, booking, onBack, backLabel, onCancel}) {
  const car = account.cars[booking.car];
  const when = booking.first ? 'First available' : booking.dates.map(displayDate).join(', ');
  const confirmed = booking.slot || booking.garage || booking.price;
  return (
    <>
      <PageHeader onBack={onBack} backLabel={backLabel} title={bookingTitle(booking)}>
        {car && <Plate reg={car.reg} className="mt-4" />}
      </PageHeader>

      <div className="mt-8"><Timeline status={booking.status} /></div>

      {confirmed && (
        <div className="mt-4">
          <List>
            <Info label="Slot">{booking.slot && formatSlot(booking.slot)}</Info>
            <Info label="Garage">{booking.garage}</Info>
            <Info label="Price">{formatMoney(booking.price) || booking.price}</Info>
            <Info label="Reference">{booking.reference}</Info>
          </List>
        </div>
      )}

      <div className="mt-4">
        <List>
          <Info label={booking.first || booking.dates.length < 2 ? 'When' : 'Preferred'}>{when}</Info>
          <Info label="How">{modeLabel(booking.mode)}</Info>
          <Info label="Where">{[booking.address, booking.postcode].filter(Boolean).join(', ')}</Info>
          <Info label="Notes">{booking.notes}</Info>
          <Info label="Requested">{localDay(booking.created)}</Info>
        </List>
      </div>

      {isOpen(booking) && (
        <div className="mt-8 grid">
          <Button
            type="button"
            variant="ghost"
            className="h-12 rounded-[13px] text-[15px] text-destructive hover:text-destructive"
            onClick={() => { if (window.confirm('Cancel this booking request?')) onCancel(booking.id); }}
          >
            <X className="size-4" aria-hidden="true" />Cancel request
          </Button>
        </div>
      )}
    </>
  );
}

export function BookingRow({booking, account, showCar, onOpen}) {
  const when = booking.slot ? formatSlot(booking.slot)
    : booking.first ? 'First available' : booking.dates.map(displayDate).join(' · ');
  const meta = [showCar && formatReg(account.cars[booking.car]?.reg || ''), when].filter(Boolean).join(' · ');
  return (
    <Row
      icon={categoryOf(booking.types[0]).icon}
      title={bookingTitle(booking)}
      meta={meta}
      trailing={<span className={cn('shrink-0 text-[13px]', statusTone(booking.status))}>{statusLabel(booking.status)}</span>}
      onClick={() => onOpen(booking.id)}
    />
  );
}

// Car page: every booking for this car plus a way to make one. Home (carIndex undefined): open bookings only.
export function BookingsSection({account, carIndex, onOpen, onBook}) {
  const home = carIndex === undefined;
  const list = (home ? openBookings(account) : (account.bookings || []).filter(booking => booking.car === carIndex))
    .slice().reverse().filter((booking, i) => isOpen(booking) || i < 5);
  if (home && !list.length) return null;
  return (
    <Section title="Bookings">
      <List>
        {list.map(booking => <BookingRow key={booking.id} booking={booking} account={account} showCar={home && account.cars.length > 1} onOpen={onOpen} />)}
        {!home && <AddRow icon={CalendarCheck} onClick={onBook}>Book a service</AddRow>}
      </List>
    </Section>
  );
}
