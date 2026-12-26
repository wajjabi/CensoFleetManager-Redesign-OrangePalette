import {useEffect, useState} from 'react';
import {CalendarCheck, CalendarRange, Check, MapPin, Sparkles, Star, Store, Truck, Warehouse, X, Zap} from 'lucide-react';
import {AddRow, Disclosure, List, PageHeader, Plate, Row} from '@/components/parts';
import {DateRow, FormRow, SelectRow, inlineInput} from '@/car';
import {PrimaryButton} from '@/flow';
import {bookable, categoryOf} from '@/lib/categories';
import {
  bookingTitle, fetchBookings, formatPostcode, hasApi, isOpen, mergeRemote, modeLabel, modes, openBookings,
  statusLabel, statuses, validPostcode,
} from '@/lib/bookings';
import {dateIn, displayDate, formatMoney, formatReg, uid} from '@/lib/store';
import {api} from '@/lib/api';
import {hasTier, planOf} from '@/lib/plans';
import {cn} from '@/lib/utils';

// created is a UTC timestamp; show the local calendar day.
const localDay = iso => new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}).format(new Date(iso));
const modeIcons = {collect: Truck, dropoff: Store, mobile: MapPin};
const ordinals = ['First choice', 'Second choice', 'Third choice'];
const statusPill = status => status === 'confirmed' ? 'pill-done'
  : status === 'completed' ? 'pill-ink' : status === 'cancelled' ? 'pill-muted' : 'pill-info';

// '2026-11-29' or '2026-11-29 09:00' read as dates; anything else the desk typed shows as is.
const formatSlot = slot => {
  const match = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?$/.exec(slot || '');
  return match ? `${displayDate(match[1])}${match[2] ? ` at ${match[2]}` : ''}` : slot;
};

// Pull confirmed slots and statuses from the booking desk when one is configured.
export function useBookingSync(account, save) {
  const phone = account?.phone || account?.email; // whoever is signed in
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
      className={cn('f-row f-row-btn', checked && 'bg-[#fff6d6]')}
    >
      <span className={cn('f-tile-ic is-sm transition-colors duration-200', checked ? 'bg-green' : 'bg-cream')}>
        <Icon aria-hidden="true" />
      </span>
      <span className="f-row-title min-w-0 flex-1 truncate">{label}</span>
      <span className={cn('f-check', role === 'radio' && 'is-radio', checked && 'is-on')}>
        {checked && <Check aria-hidden="true" />}
      </span>
    </button>
  );
}

function Group({title, children}) {
  return (
    <div className="mt-8">
      <h2 className="f-eyebrow mb-4">{title}</h2>
      <List>{children}</List>
    </div>
  );
}

const FormError = ({children}) => children ? <p role="alert" className="f-error mt-3">{children}</p> : null;

export function BookingRequest({account, draft, onBack, onSubmit}) {
  const last = (account.bookings || []).at(-1);
  const [types, setTypes] = useState(() => (draft.types || []).filter(type => categoryOf(type).bookable));
  const [car, setCar] = useState(Number(draft.car) || 0);
  const [first, setFirst] = useState(true);
  const [dates, setDates] = useState(['', '', '']);
  const [mode, setMode] = useState(last?.mode || 'collect');
  const [errors, setErrors] = useState({});
  const [postcode, setPostcode] = useState(last?.postcode || account.postcode || '');
  const [garages, setGarages] = useState([]);
  const [garageId, setGarageId] = useState('');
  const earliest = dateIn(1);
  const premium = hasTier(planOf(account), 'premium');

  // Garages the desk works with, nearest to the postcode first. Only with a server that has some listed.
  useEffect(() => {
    if (!hasApi || !types.length) { setGarages([]); return; }
    let live = true;
    const timer = setTimeout(() => {
      const query = new URLSearchParams({service: types[0], ...(validPostcode(postcode) && {postcode})});
      api('GET', `/garages?${query}`).then(data => { if (live) setGarages(data.garages || []); }).catch(() => { if (live) setGarages([]); });
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [types.join(','), postcode]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownGarages = garages.filter(g => !g.modes?.length || g.modes.includes(mode)).slice(0, 6);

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
      ...(garageId && shownGarages.some(g => g.id === garageId) && {garageId, garage: shownGarages.find(g => g.id === garageId).name}),
      status: 'requested',
      created: new Date().toISOString(),
    });
  }

  return (
    <>
      <PageHeader
        onBack={onBack}
        tone="green"
        title="Book it in"
        description="Tell us what it needs and when suits you. We’ll find a garage and confirm the slot."
      />

      <form className="mt-2" onSubmit={submit} noValidate>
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

        {mode === 'collect' && premium && <p className="mt-3 flex items-center gap-2 text-[14px] font-semibold"><Sparkles className="size-4" aria-hidden="true" />Collection is part of your Premium plan.</p>}

        <Group title="Where">
          <FormRow label="Postcode" htmlFor="postcode">
            <input id="postcode" name="postcode" value={postcode} onChange={event => setPostcode(event.target.value)} autoComplete="postal-code" autoCapitalize="characters" maxLength={8} placeholder="Required" aria-invalid={Boolean(errors.postcode)} className={cn(inlineInput, 'uppercase placeholder:normal-case')} />
          </FormRow>
          {mode !== 'dropoff' && (
            <FormRow label="Address" htmlFor="address">
              <input id="address" name="address" defaultValue={last?.address || account.address || ''} autoComplete="street-address" maxLength={120} placeholder="Required" aria-invalid={Boolean(errors.address)} className={inlineInput} />
            </FormRow>
          )}
        </Group>
        <FormError>{errors.postcode || errors.address}</FormError>

        {shownGarages.length > 0 && (
          <Group title="Garage">
            <Choice role="radio" icon={Zap} label="Let Fleet choose the best one" checked={!garageId} onToggle={() => setGarageId('')} />
            {shownGarages.map(garage => (
              <Choice key={garage.id} role="radio" icon={garage.rating >= 4.5 ? Star : Warehouse} checked={garageId === garage.id} onToggle={() => setGarageId(garage.id)}
                label={`${garage.name}${garage.postcode ? ` · ${garage.postcode}` : ''}${garage.rating ? ` · ${garage.rating.toFixed(1)}★` : ''}`} />
            ))}
          </Group>
        )}

        <div className="mt-5">
          <List>
            <FormRow label="Notes" htmlFor="notes">
              <input id="notes" name="notes" maxLength={240} autoComplete="off" placeholder="Optional" className={inlineInput} />
            </FormRow>
          </List>
        </div>

        <div className="mt-9">
          <PrimaryButton type="submit">Request booking<CalendarCheck aria-hidden="true" /></PrimaryButton>
        </div>
      </form>
    </>
  );
}

function Timeline({status}) {
  const reached = statuses.findIndex(step => step.id === status);
  const cancelled = status === 'cancelled';
  return (
    <ol className="f-card-sm px-4 py-2">
      {statuses.map((step, i) => {
        const done = cancelled ? i === 0 : i <= reached;
        const current = !cancelled && i === reached;
        return (
          <li key={step.id} className="relative flex min-h-16 items-center gap-4">
            {i < statuses.length - 1 && <span className={cn('absolute top-[46px] left-[15px] h-[calc(100%-30px)] w-[3px] rounded-full', done && i < reached ? 'bg-ink' : 'bg-ink/20')} aria-hidden="true" />}
            <span className={cn('relative grid size-[33px] shrink-0 place-items-center rounded-full border-[3px] border-ink', done ? 'bg-green' : 'bg-paper', current && 'shadow-hard-3')}>
              {done && <Check className="size-4 [stroke-width:3.5]" aria-hidden="true" />}
            </span>
            <span className={cn('font-display text-[17px]', done ? 'font-bold' : 'font-semibold text-ink-soft')}>{step.label}</span>
            {current && <span className="f-pill pill-soon ml-auto">Now</span>}
          </li>
        );
      })}
      {cancelled && (
        <li className="flex min-h-16 items-center gap-4 border-t-[2.5px] border-ink">
          <span className="grid size-[33px] shrink-0 place-items-center rounded-full border-[3px] border-ink bg-red text-white"><X className="size-4 [stroke-width:3.5]" aria-hidden="true" /></span>
          <span className="font-display text-[17px] font-bold">Cancelled</span>
        </li>
      )}
    </ol>
  );
}

const Info = ({label, children}) => children ? <FormRow label={label}><span className="truncate">{children}</span></FormRow> : null;

export function BookingDetail({account, booking, onBack, backLabel, onCancel}) {
  const car = account.cars[booking.car];
  const when = booking.first ? 'First available' : booking.dates.map(displayDate).join(', ');
  const confirmed = booking.slot || booking.garage || booking.price || booking.reference;
  return (
    <>
      <PageHeader
        onBack={onBack}
        backLabel={backLabel}
        tone="green"
        title={bookingTitle(booking)}
      >
        {car && <Plate reg={car.reg} className="mt-3" />}
      </PageHeader>

      <div className="mt-8"><Timeline status={booking.status} /></div>

      {confirmed && (
        <div className="mt-4">
          <List>
            <Info label="Slot">{booking.slot && formatSlot(booking.slot)}</Info>
            <Info label="Garage">{booking.garage}{booking.status === 'requested' && booking.garageId ? ' (your choice)' : ''}</Info>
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
        <div className="mt-9 grid">
          <button
            type="button"
            className="f-btn f-btn-danger f-btn-block"
            onClick={() => { if (window.confirm('Cancel this booking request?')) onCancel(booking.id); }}
          >
            <X aria-hidden="true" />Cancel request
          </button>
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
      iconBg="bg-green"
      title={bookingTitle(booking)}
      meta={meta}
      trailing={<span className={cn('f-pill shrink-0', statusPill(booking.status))}>{statusLabel(booking.status)}</span>}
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
    <Disclosure
      icon={CalendarCheck}
      iconBg="bg-green"
      title="Bookings"
      summary={list.filter(isOpen).length ? `${list.filter(isOpen).length} open · ${statusLabel(list.find(isOpen).status)}` : list.length ? `${list.length} past` : 'Book a service, MOT or repair'}
      defaultOpen={list.some(isOpen)}
    >
      <List>
        {list.map(booking => <BookingRow key={booking.id} booking={booking} account={account} showCar={home && account.cars.length > 1} onOpen={onOpen} />)}
        {!home && <AddRow icon={CalendarCheck} onClick={onBook}>Book a service</AddRow>}
      </List>
    </Disclosure>
  );
}
