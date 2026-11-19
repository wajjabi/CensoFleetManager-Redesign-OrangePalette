// Real-mode card capture with Stripe Elements. Loaded lazily so the prototype never pulls in Stripe.
import {useState} from 'react';
import {loadStripe} from '@stripe/stripe-js';
import {CardElement, Elements, useElements, useStripe} from '@stripe/react-stripe-js';
import {List} from '@/components/parts';
import {PrimaryButton} from '@/flow';
import {STRIPE_KEY, createSetupIntent} from '@/lib/payments';

let stripePromise;
const getStripe = () => (stripePromise ||= loadStripe(STRIPE_KEY));
const brandName = brand => ({visa: 'Visa', mastercard: 'Mastercard', amex: 'Amex', discover: 'Discover'}[brand] || 'Card');

function Form({customer, onSaved}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError('');
    try {
      const card = elements.getElement(CardElement);
      const {paymentMethod, error: methodError} = await stripe.createPaymentMethod({type: 'card', card});
      if (methodError) throw methodError;
      const {clientSecret} = await createSetupIntent(customer);
      const {error: setupError} = await stripe.confirmCardSetup(clientSecret, {payment_method: paymentMethod.id});
      if (setupError) throw setupError;
      const {brand, last4, exp_month: month, exp_year: year} = paymentMethod.card;
      onSaved({id: paymentMethod.id, brand: brandName(brand), last4, exp: `${String(month).padStart(2, '0')}/${String(year).slice(-2)}`});
    } catch (problem) {
      setError(problem.message || 'Couldn’t save the card.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <List>
        <div className="px-4 py-[18px]">
          <CardElement options={{hidePostalCode: false, style: {base: {color: '#fafafa', fontSize: '15px', fontFamily: 'Inter Variable, system-ui, sans-serif', '::placeholder': {color: '#71717a'}}, invalid: {color: '#f87171'}}}} />
        </div>
      </List>
      {error && <p role="alert" className="mt-2 px-1 text-sm text-destructive">{error}</p>}
      <PrimaryButton type="submit" className="mt-4" disabled={busy || !stripe}><span className="font-semibold">{busy ? 'Saving…' : 'Save card'}</span></PrimaryButton>
    </form>
  );
}

export default function StripeCardForm(props) {
  return (
    <Elements stripe={getStripe()} options={{appearance: {theme: 'night'}}}>
      <Form {...props} />
    </Elements>
  );
}
