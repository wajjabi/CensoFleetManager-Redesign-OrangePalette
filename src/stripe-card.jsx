// Real-mode card capture with Stripe Elements. Loaded lazily so the prototype never pulls in Stripe.
import {useState} from 'react';
import {loadStripe} from '@stripe/stripe-js';
import {CardElement, Elements, useElements, useStripe} from '@stripe/react-stripe-js';
import {List} from '@/components/parts';
import {PrimaryButton} from '@/flow';
import {STRIPE_KEY, createSetupIntent} from '@/lib/payments';

let stripePromise;
const getStripe = () => (stripePromise ||= loadStripe(STRIPE_KEY));
// Confirms a subscription's first payment when the bank asks for 3-D Secure. Resolves an error message or ''.
export async function confirmPayment(clientSecret) {
  const stripe = await getStripe();
  if (!stripe) return 'Card payments aren’t set up.';
  const {error} = await stripe.confirmCardPayment(clientSecret);
  return error ? error.message || 'Your bank didn’t confirm the payment.' : '';
}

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
        <div className="px-4 py-5">
          <CardElement options={{hidePostalCode: false, style: {base: {color: '#020202', fontSize: '17px', fontWeight: '600', fontFamily: 'Archivo, system-ui, sans-serif', '::placeholder': {color: '#7a7979'}}, invalid: {color: '#c42f2f'}}}} />
        </div>
      </List>
      {error && <p role="alert" className="f-error mt-3">{error}</p>}
      <PrimaryButton type="submit" className="mt-6" disabled={busy || !stripe}>{busy ? 'Saving…' : 'Save card'}</PrimaryButton>
    </form>
  );
}

export default function StripeCardForm(props) {
  return (
    <Elements stripe={getStripe()} options={{fonts: [{family: 'Archivo', src: `url(${window.location.origin}/fonts/Archivo-Variable.woff2)`, weight: '100 900'}], appearance: {theme: 'stripe'}}}>
      <Form {...props} />
    </Elements>
  );
}
