import {useEffect, useState} from 'react';
import {BadgeCheck, Car, Check, Gem, PhoneCall, Repeat2, ShieldCheck, Sparkles, Truck, X} from 'lucide-react';
import {AddRow, Field, List, PageHeader, Row, Section, selectClass} from '@/components/parts';
import {FormRow, inlineInput} from '@/car';
import {PrimaryButton} from '@/flow';
import {
  cancelPerk, cancelPlan, choosePlan, fetchCatalogue, fetchPerks, fetchPlan, localUsage, perks, planLabel, planOf, requestPerk, sizeOf, sizes, tierOf, tiers,
} from '@/lib/plans';
import {hasApi} from '@/lib/api';
import {formatPostcode, validPostcode} from '@/lib/bookings';
import {displayDate, formatReg} from '@/lib/store';
import {cn} from '@/lib/utils';

const perkIcon = {callout: PhoneCall, insurance: ShieldCheck, consult: Repeat2, pickup: Truck};
const tierStyle = {basic: 'bg-paper', plus: 'bg-blue', premium: 'bg-yellow'};
const statusPill = {requested: 'pill-info', scheduled: 'pill-soon', done: 'pill-done', cancelled: 'pill-muted'};
const statusText = {requested: 'Requested', scheduled: 'Booked in', done: 'Done', cancelled: 'Cancelled'};
const money = value => new Intl.NumberFormat('en-GB', {style: 'currency', currency: 'GBP'}).format(value);

// Keeps the plan, perk allowances and requests in step with the server when there is one.
export function usePlanSync(account, save) {
  const id = account?.email || account?.phone;
  useEffect(() => {
    if (!hasApi || !id) return;
    let live = true;
    Promise.all([fetchPlan(), fetchPerks()]).then(([plan, perkData]) => {
      if (!live) return;
      save(current => ({
        ...(plan && {plan}),
        ...(perkData && {perks: perkData.requests, perkUsage: perkData.usage}),
      }));
    });
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
}

const usageOf = account => (hasApi && account.perkUsage) || localUsage(account);

function priceText(catalogue, tier, size) {
  if (tier === 'basic' && size === 'single') return 'Free';
  const price = catalogue?.prices?.[`${tier}:${size}`];
  if (catalogue?.onSale?.includes(`${tier}:${size}`) && price !== null && price !== undefined) return `${money(price)} a month`;
  if (!hasApi || catalogue?.freeDuringBeta) return 'Free during the beta';
  return 'Coming soon';
}

export function PlanPage({account, onBack, onSave, onToast, openPerk}) {
  const plan = planOf(account);
  const [size, setSize] = useState(plan.size);
  const [catalogue, setCatalogue] = useState(null);
  const [busy, setBusy] = useState('');
  const usage = usageOf(account);
  const requests = (account.perks || []).slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 8);

  useEffect(() => { fetchCatalogue().then(setCatalogue); }, []);

  async function choose(tier) {
    const tooMany = account.cars.length > sizeOf(size).cars;
    if (tooMany) { onToast(`${sizeOf(size).label} covers ${sizeOf(size).cars} car${sizeOf(size).cars > 1 ? 's' : ''}. Remove a car or pick a bigger size.`); return; }
    setBusy(tier);
    try {
      const result = await choosePlan(tier, size);
      if (result.requiresAction && result.clientSecret) {
        const {confirmPayment} = await import('@/stripe-card');
        const problem = await confirmPayment(result.clientSecret);
        if (problem) { onToast(problem); return; }
      }
      onSave({plan: {...result.plan, ...(result.requiresAction && {status: 'active'})}});
      onToast(`You’re on ${planLabel({tier, size})}.`);
    } catch (error) {
      onToast(error.message || 'Couldn’t change your plan. Try again.');
    } finally {
      setBusy('');
    }
  }
  async function cancel() {
    if (!window.confirm('Move back to the free Basic plan?')) return;
    setBusy('cancel');
    try {
      const result = await cancelPlan();
      onSave({plan: result.plan});
      onToast(result.endsAt ? `Your plan ends on ${displayDate(result.endsAt.slice(0, 10))}, then moves to Basic.` : 'You’re on the free Basic plan.');
    } catch (error) {
      onToast(error.message || 'Couldn’t cancel. Try again.');
    } finally {
      setBusy('');
    }
  }
  async function withdraw(id) {
    try {
      await cancelPerk(id);
      onSave({perks: (account.perks || []).map(item => item.id === id ? {...item, status: 'cancelled'} : item), ...(account.perkUsage && {perkUsage: undefined})});
      onToast('Request cancelled.');
    } catch (error) {
      onToast(error.message || 'Couldn’t cancel the request.');
    }
  }

  return (
    <>
      <PageHeader onBack={onBack} backLabel="Account" tone="yellow" title="Your plan" description="Pick what Fleet does for you. Change or cancel any time." >
        <p className="mt-4 inline-flex items-center gap-2 f-pill bg-paper text-ink"><Gem aria-hidden="true" />{planLabel(plan)}{plan.status === 'beta' ? ' · beta' : plan.status === 'past_due' ? ' · payment due' : ''}</p>
      </PageHeader>

      <Section title="How many cars">
        <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Plan size">
          {sizes.map(option => (
            <button key={option.id} type="button" role="radio" aria-checked={size === option.id} onClick={() => setSize(option.id)}
              className={cn('f-card-sm f-press flex min-w-0 flex-col gap-1 p-3 text-left', size === option.id ? 'bg-green' : 'bg-paper')}>
              <span className="font-display text-[15px] font-bold">{option.label}</span>
              <span className="text-[12px] leading-tight font-semibold">{option.note}</span>
            </button>
          ))}
        </div>
      </Section>

      <div className="mt-6 grid gap-4">
        {tiers.map(tier => {
          const current = plan.tier === tier.id && plan.size === size;
          return (
            <article key={tier.id} className={cn('f-card p-4', tierStyle[tier.id])}>
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-[1.375rem] font-bold">{tier.label}</h2>
                <span className="text-[15px] font-bold">{priceText(catalogue, tier.id, size)}</span>
              </div>
              <p className="mt-1 text-[15px] font-semibold">{tier.tagline}</p>
              <ul className="mt-3 grid gap-1.5 text-[15px] font-semibold">
                {tier.includes.map(line => <li key={line} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 [stroke-width:3]" aria-hidden="true" />{line}</li>)}
              </ul>
              <button type="button" disabled={current || Boolean(busy)} onClick={() => choose(tier.id)}
                className={cn('f-btn f-btn-block mt-4', current ? 'f-btn-secondary' : 'f-btn-primary', 'disabled:opacity-70')}>
                {current ? <><BadgeCheck aria-hidden="true" />Your plan</> : busy === tier.id ? 'Switching…' : `Choose ${tier.label}`}
              </button>
            </article>
          );
        })}
      </div>

      <Section title="Your perks">
        <List>
          {Object.entries(perks).map(([type, perk]) => {
            const left = usage[type];
            const meta = !left?.included ? `Comes with ${tierOf(perk.tier).label}`
              : left.limit === null ? 'Included' : `${left.left} of ${left.limit} left this ${left.period}${left.left === 0 && left.resetsOn ? ` · back ${displayDate(left.resetsOn)}` : ''}`;
            return (
              <Row key={type} icon={perkIcon[type]} iconBg={left?.included ? 'bg-green' : 'bg-cream'} title={perk.label} meta={meta}
                onClick={left?.included && left.left !== 0 ? () => openPerk(type) : undefined} />
            );
          })}
        </List>
      </Section>

      {requests.length > 0 && (
        <Section title="Requests">
          <List>
            {requests.map(item => (
              <Row key={item.id} icon={perkIcon[item.type] || Sparkles} iconBg="bg-blue" title={perks[item.type]?.label || item.type}
                meta={[item.car && formatReg(item.car), item.createdAt && displayDate(item.createdAt.slice(0, 10)), item.staffNote].filter(Boolean).join(' · ')}
                trailing={(
                  <span className="flex shrink-0 items-center gap-2">
                    <span className={cn('f-pill', statusPill[item.status])}>{statusText[item.status] || item.status}</span>
                    {item.status === 'requested' && <button type="button" aria-label="Cancel request" className="f-btn f-btn-secondary f-btn-icon is-sm" onClick={() => withdraw(item.id)}><X aria-hidden="true" /></button>}
                  </span>
                )} />
            ))}
          </List>
        </Section>
      )}

      {plan.tier !== 'basic' && (
        <button type="button" disabled={Boolean(busy)} onClick={cancel} className="f-link mx-auto mt-8 text-[15px] text-red">Cancel plan</button>
      )}
    </>
  );
}

// One form for every perk; the fields change with the type.
export function PerkRequest({account, type, onBack, onDone, onToast}) {
  const perk = perks[type];
  const [car, setCar] = useState(0);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const insurance = account.reminders.find(item => item.car === car && item.category === 'Insurance renewal' && !item.done);
  const lastAddress = (account.bookings || []).at(-1);
  const needsPlace = type === 'callout' || type === 'pickup';

  async function submit(event) {
    event.preventDefault();
    const v = Object.fromEntries(new FormData(event.currentTarget));
    const next = {
      problem: type === 'callout' && !v.problem?.trim() ? 'Tell us what’s wrong.' : '',
      postcode: needsPlace && !validPostcode(v.postcode || '') ? 'Enter a postcode, like NW1 7AB.' : '',
      address: needsPlace && !v.address?.trim() ? 'Enter the address.' : '',
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    const details = Object.fromEntries(Object.entries({
      problem: v.problem?.trim(), when: v.when?.trim(), address: v.address?.trim(), postcode: v.postcode ? formatPostcode(v.postcode) : undefined,
      destination: v.destination, currentInsurer: v.currentInsurer?.trim(), currentPrice: v.currentPrice ? Number(v.currentPrice) : undefined,
      renewal: v.renewal || undefined, goal: v.goal, notes: v.notes?.trim(),
    }).filter(([, value]) => value !== undefined && value !== ''));
    setBusy(true);
    try {
      const saved = await requestPerk(account, {type, car: account.cars[car]?.reg, details});
      onDone(saved);
    } catch (error) {
      onToast(error.message || 'Couldn’t send the request. Try again.');
      setBusy(false);
    }
  }

  const FieldError = ({name}) => errors[name] ? <p role="alert" className="f-error mt-2">{errors[name]}</p> : null;
  return (
    <>
      <PageHeader onBack={onBack} backLabel="Plan" tone="green" title={perk.label} description={perk.blurb} />
      <form className="mt-8 grid gap-5" onSubmit={submit} noValidate>
        <List>
          <FormRow label="Vehicle" htmlFor="perk-car">
            <span className="truncate">{formatReg(account.cars[car]?.reg || '')}</span>
            <Car className="size-5 shrink-0" aria-hidden="true" />
            <select id="perk-car" value={car} onChange={event => setCar(Number(event.target.value))} className="absolute inset-0 cursor-pointer opacity-0">
              {account.cars.map((entry, i) => <option key={entry.reg} value={i}>{formatReg(entry.reg)}</option>)}
            </select>
          </FormRow>
        </List>

        {type === 'callout' && (
          <Field label="What’s wrong?" htmlFor="problem">
            <textarea id="problem" name="problem" rows={3} maxLength={1000} placeholder="Warning light, strange noise, won’t start…" className="f-input min-h-24 py-3" />
            <FieldError name="problem" />
          </Field>
        )}
        {type === 'pickup' && (
          <Field label="Where should we take it?" htmlFor="destination">
            <select id="destination" name="destination" className={selectClass} defaultValue="Car wash">
              {['Car wash', 'Garage or mechanic', 'MOT test', 'Tyre fitter', 'Somewhere else (add a note)'].map(option => <option key={option}>{option}</option>)}
            </select>
          </Field>
        )}
        {type === 'insurance' && (
          <List>
            <FormRow label="Current insurer" htmlFor="currentInsurer"><input id="currentInsurer" name="currentInsurer" maxLength={100} placeholder="Optional" className={inlineInput} /></FormRow>
            <FormRow label="Price you pay (£ a year)" htmlFor="currentPrice"><input id="currentPrice" name="currentPrice" type="number" inputMode="decimal" min="0" step="1" defaultValue={insurance?.amount || ''} placeholder="Optional" className={inlineInput} /></FormRow>
            <FormRow label="Renewal date" htmlFor="renewal"><input id="renewal" name="renewal" type="date" defaultValue={insurance?.due || ''} className={inlineInput} /></FormRow>
          </List>
        )}
        {type === 'consult' && (
          <Field label="What would you like help with?" htmlFor="goal">
            <select id="goal" name="goal" className={selectClass} defaultValue="Selling my car">
              {['Selling my car', 'Buying a car', 'Part-exchange or both', 'What is my car worth?'].map(option => <option key={option}>{option}</option>)}
            </select>
          </Field>
        )}

        {needsPlace && (
          <div>
            <List>
              <FormRow label="Address" htmlFor="address"><input id="address" name="address" defaultValue={lastAddress?.address || account.address || ''} autoComplete="street-address" maxLength={200} placeholder="Required" className={inlineInput} /></FormRow>
              <FormRow label="Postcode" htmlFor="postcode"><input id="postcode" name="postcode" defaultValue={lastAddress?.postcode || account.postcode || ''} autoComplete="postal-code" autoCapitalize="characters" maxLength={8} placeholder="Required" className={cn(inlineInput, 'uppercase placeholder:normal-case')} /></FormRow>
              <FormRow label="When suits you" htmlFor="when"><input id="when" name="when" maxLength={100} placeholder="e.g. weekday mornings" className={inlineInput} /></FormRow>
            </List>
            <FieldError name="address" /><FieldError name="postcode" />
          </div>
        )}

        <List>
          <FormRow label="Notes" htmlFor="notes"><input id="notes" name="notes" maxLength={500} placeholder="Optional" className={inlineInput} /></FormRow>
        </List>

        <PrimaryButton type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</PrimaryButton>
        <p className="text-center text-[14px] font-semibold text-ink-soft">The Fleet team picks this up and lets you know when it’s booked in.</p>
      </form>
    </>
  );
}

// A small entry row for the Account screen.
export function PlanRow({account, onOpen}) {
  const plan = planOf(account);
  return (
    <List>
      <AddRow icon={Gem} onClick={onOpen}>{planLabel(plan)} plan · see what’s included</AddRow>
    </List>
  );
}
