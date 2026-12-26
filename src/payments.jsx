import {Suspense, lazy, useState} from 'react';
import {CreditCard, Lock, Trash2} from 'lucide-react';
import {AddRow, List, PageHeader, Row, Section} from '@/components/parts';
import {PrimaryButton} from '@/flow';
import {FormRow, inlineInput} from '@/car';
import {categoryOf, itemTitle} from '@/lib/categories';
import {
  LIVE, checkCard, digits, formatCardNumber, formatExpiry, money, paidOn, pay, quote,
} from '@/lib/payments';
import {uid} from '@/lib/store';
import {cn} from '@/lib/utils';

const StripeCardForm = lazy(() => import('@/stripe-card'));

export const cardLabel = card => `${card.brand} •••• ${card.last4}`;

// Prototype card form: validates locally, hands back only {brand, last4, exp}.
function LocalCardForm({onSaved}) {
  const [values, setValues] = useState({number: '', expiry: '', cvc: '', postcode: ''});
  const [errors, setErrors] = useState({});
  const set = (key, format = value => value) => event => {
    setValues(current => ({...current, [key]: format(event.target.value)}));
    setErrors(current => ({...current, [key]: ''}));
  };
  function submit(event) {
    event.preventDefault();
    const result = checkCard(values);
    if (result.errors) { setErrors(result.errors); return; }
    setValues({number: '', expiry: '', cvc: '', postcode: ''});
    onSaved(result.card);
  }
  const fieldError = Object.values(errors).find(Boolean);
  const cls = key => cn(inlineInput, 'tabular-nums', errors[key] && 'text-red');
  return (
    <form onSubmit={submit} noValidate autoComplete="on">
      <List>
        <FormRow label="Card number" htmlFor="cc-number">
          <input id="cc-number" name="cc-number" value={values.number} onChange={set('number', formatCardNumber)} inputMode="numeric" autoComplete="cc-number" placeholder="1234 5678 9012 3456" aria-invalid={Boolean(errors.number)} className={cls('number')} />
        </FormRow>
        <FormRow label="Expiry" htmlFor="cc-exp">
          <input id="cc-exp" name="cc-exp" value={values.expiry} onChange={set('expiry', formatExpiry)} inputMode="numeric" autoComplete="cc-exp" placeholder="MM/YY" aria-invalid={Boolean(errors.expiry)} className={cls('expiry')} />
        </FormRow>
        <FormRow label="Security code" htmlFor="cc-csc">
          <input id="cc-csc" name="cc-csc" value={values.cvc} onChange={set('cvc', value => digits(value).slice(0, 4))} inputMode="numeric" autoComplete="cc-csc" placeholder="CVC" aria-invalid={Boolean(errors.cvc)} className={cls('cvc')} />
        </FormRow>
        <FormRow label="Postcode" htmlFor="postal-code">
          <input id="postal-code" name="postal-code" value={values.postcode} onChange={set('postcode', value => value.toUpperCase().slice(0, 8))} autoComplete="postal-code" autoCapitalize="characters" placeholder="SW1A 1AA" aria-invalid={Boolean(errors.postcode)} className={cls('postcode')} />
        </FormRow>
      </List>
      {fieldError && <p role="alert" className="f-error mt-3">{fieldError}</p>}
      <PrimaryButton type="submit" className="mt-6">Save card</PrimaryButton>
    </form>
  );
}

// Saved card row with add / replace / remove. Reusable on an Account screen.
// card: {brand, last4, exp, id?} | undefined. onChange(card | null).
export function PaymentMethod({card, customer, onChange}) {
  const [editing, setEditing] = useState(false);
  const saved = next => { setEditing(false); onChange(next); };

  if (editing || !card) {
    if (!editing) return <List><AddRow icon={CreditCard} onClick={() => setEditing(true)}>Add a card</AddRow></List>;
    return (
      <div>
        {LIVE
          ? <Suspense fallback={<List><div className="h-16" /></List>}><StripeCardForm customer={customer} onSaved={saved} /></Suspense>
          : <LocalCardForm onSaved={saved} />}
        <div className="mt-5 grid grid-cols-2 gap-3">
          {card && (
            <button type="button" className="f-btn f-btn-danger f-btn-sm" onClick={() => saved(null)}>
              <Trash2 aria-hidden="true" />Remove card
            </button>
          )}
          <button type="button" className={cn('f-btn f-btn-secondary f-btn-sm', !card && 'col-span-2')} onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <List>
      <Row
        icon={CreditCard}
        iconBg="bg-purple"
        iconFg="text-white"
        title={cardLabel(card)}
        meta={`Expires ${card.exp}`}
        trailing={<span className="f-pill bg-paper">Change</span>}
        onClick={() => setEditing(true)}
      />
    </List>
  );
}

function Line({label, value, strong}) {
  return (
    <div className={cn('flex min-h-16 items-center justify-between gap-4 px-4', strong && 'bg-yellow')}>
      <span className={cn('font-display', strong ? 'text-[18px] font-bold' : 'text-[16px] font-semibold')}>{label}</span>
      <span className={cn('font-display tabular-nums', strong ? 'text-[22px] font-bold' : 'text-[16px] font-semibold')}>{value}</span>
    </div>
  );
}

// item: a reminder with its index. onCard(card | null) saves the card on the account.
// onPaid({payment, amount, id}) records the payment and marks the item done. onClose leaves checkout.
export function Checkout({account, item, onBack, onCard, onPaid, onClose}) {
  const [entered, setEntered] = useState(item.amount ?? '');
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(item.payment || null);
  const hasAmount = Number(item.amount) > 0;
  const {amount, fee, total} = quote(hasAmount ? item.amount : entered);
  const card = account.card;
  const label = itemTitle(item);
  const Icon = categoryOf(item.category).icon;

  async function submit(event) {
    event.preventDefault();
    if (!amount) { setError('Enter the amount.'); return; }
    if (!card) return;
    setStatus('paying');
    setError('');
    const id = item.id || uid();
    try {
      const {ref} = await pay({customer: account.phone || account.email, reminderId: id, amount, fee, description: item.category});
      const payment = {paidAt: new Date().toISOString(), amount, fee, total, ref, last4: card.last4};
      onPaid({payment, amount, id});
      setReceipt(payment);
      setStatus('paid');
    } catch (problem) {
      setError(problem.message || 'Payment failed. Try again.');
      setStatus('idle');
    }
  }

  if (receipt) {
    return (
      <>
        <PageHeader onBack={onClose} tone="green" title={`Paid ${money(receipt.total)}`}>
          <p className="f-stamp mt-4"><b>Paid</b>On time</p>
        </PageHeader>
        <div className="mt-8">
          <List>
            <Line label={label} value={money(receipt.amount)} />
            <Line label="Service fee" value={money(receipt.fee)} />
            <Line label="Total" value={money(receipt.total)} strong />
          </List>
        </div>
        <div className="mt-5">
          <List>
            <Line label="Reference" value={receipt.ref} />
            <Line label="Card" value={`•••• ${receipt.last4}`} />
            <Line label="Date" value={paidOn(receipt)} />
          </List>
        </div>
        <PrimaryButton type="button" className="mt-9" onClick={onClose}>Done</PrimaryButton>
      </>
    );
  }

  return (
    <>
      <PageHeader
        onBack={onBack}
        tone="orange"
        title={label}
      >
        
      </PageHeader>

      <form id="checkout" className="mt-8" onSubmit={submit} noValidate>
        <List>
          {hasAmount ? <Line label={label} value={money(amount)} /> : (
            <FormRow label="Amount" htmlFor="pay-amount">
              <span className="font-display font-bold">£</span>
              <input
                id="pay-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={entered}
                onChange={event => { setEntered(event.target.value); setError(''); }}
                placeholder="0.00"
                autoFocus
                className={cn(inlineInput, 'w-auto min-w-14 flex-none tabular-nums [field-sizing:content]')}
              />
            </FormRow>
          )}
          <Line label="Service fee" value={money(fee)} />
          <Line label="Total" value={money(total)} strong />
        </List>
      </form>

      <Section title="Pay with">
        <PaymentMethod card={card} customer={account.phone || account.email} onChange={onCard} />
      </Section>

      {error && <p role="alert" className="f-error mt-5">{error}</p>}
      <PrimaryButton type="submit" form="checkout" className="mt-9" disabled={!card || status === 'paying'}>
        <Lock aria-hidden="true" />{status === 'paying' ? 'Paying…' : `Pay ${money(total)}`}
      </PrimaryButton>
    </>
  );
}
