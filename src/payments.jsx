import {Suspense, lazy, useState} from 'react';
import {Check, CreditCard, Trash2} from 'lucide-react';
import {Button} from '@/components/ui/button';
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
  const cls = key => cn(inlineInput, 'tabular-nums', errors[key] && 'text-destructive');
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
      {fieldError && <p role="alert" className="mt-2 px-1 text-sm text-destructive">{fieldError}</p>}
      <PrimaryButton type="submit" className="mt-4"><span className="font-semibold">Save card</span></PrimaryButton>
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
          ? <Suspense fallback={<List><div className="h-14" /></List>}><StripeCardForm customer={customer} onSaved={saved} /></Suspense>
          : <LocalCardForm onSaved={saved} />}
        <div className="mt-2 grid gap-1">
          {card && (
            <Button type="button" variant="ghost" className="h-12 rounded-[13px] text-[15px] text-destructive hover:text-destructive" onClick={() => saved(null)}>
              <Trash2 className="size-4" aria-hidden="true" />Remove card
            </Button>
          )}
          <Button type="button" variant="ghost" className="h-12 rounded-[13px] text-[15px] text-muted-foreground" onClick={() => setEditing(false)}>Cancel</Button>
        </div>
      </div>
    );
  }
  return (
    <List>
      <Row
        icon={CreditCard}
        title={cardLabel(card)}
        meta={`Expires ${card.exp}`}
        trailing={<span className="text-[13px] text-muted-foreground">Change</span>}
        onClick={() => setEditing(true)}
      />
    </List>
  );
}

function Line({label, value, strong}) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 px-4">
      <span className={cn('text-[15px]', strong ? 'font-semibold' : 'text-muted-foreground')}>{label}</span>
      <span className={cn('text-[15px] tabular-nums', strong ? 'font-semibold' : 'text-foreground')}>{value}</span>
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
      const {ref} = await pay({customer: account.phone, reminderId: id, amount, fee, description: item.category});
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
        <PageHeader onBack={onClose} title={`Paid ${money(receipt.total)}`}>
          <span className="mt-4 flex size-12 items-center justify-center rounded-2xl bg-emerald-400/15 text-emerald-400"><Check className="size-[22px]" aria-hidden="true" /></span>
        </PageHeader>
        <div className="mt-8">
          <List>
            <Line label={label} value={money(receipt.amount)} />
            <Line label="Service fee" value={money(receipt.fee)} />
            <Line label="Total" value={money(receipt.total)} strong />
          </List>
        </div>
        <div className="mt-4">
          <List>
            <Line label="Reference" value={receipt.ref} />
            <Line label="Card" value={`•••• ${receipt.last4}`} />
            <Line label="Date" value={paidOn(receipt)} />
          </List>
        </div>
        <PrimaryButton type="button" className="mt-8" onClick={onClose}><span className="font-semibold">Done</span></PrimaryButton>
      </>
    );
  }

  return (
    <>
      <PageHeader onBack={onBack} title={label}>
        <span className="mt-4 flex size-12 items-center justify-center rounded-2xl bg-secondary"><Icon className="size-[22px]" aria-hidden="true" /></span>
      </PageHeader>

      <form id="checkout" className="mt-8" onSubmit={submit} noValidate>
        <List>
          {hasAmount ? <Line label={label} value={money(amount)} /> : (
            <FormRow label="Amount" htmlFor="pay-amount">
              <span className="text-foreground/70">£</span>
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
        <PaymentMethod card={card} customer={account.phone} onChange={onCard} />
      </Section>

      {error && <p role="alert" className="mt-4 px-1 text-sm text-destructive">{error}</p>}
      <PrimaryButton type="submit" form="checkout" className="mt-8" disabled={!card || status === 'paying'}>
        <span className="font-semibold">{status === 'paying' ? 'Paying…' : `Pay ${money(total)}`}</span>
      </PrimaryButton>
    </>
  );
}
