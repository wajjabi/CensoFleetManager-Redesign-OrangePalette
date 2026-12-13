import Stripe from 'stripe';
import twilio from 'twilio';
import {Resend} from 'resend';
import {toE164} from './lib/phone.js';
import {createDvla, createMot} from './lib/vehicles.js';

const escapeXml = s => String(s).replace(/[<>&'"]/g, ch => ({'<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'})[ch]);

// Each service is null when its credentials are absent; routes answer 503 in that case.
export function createServices(config, log = console) {
  const services = {verify: null, sms: null, voice: null, email: null, stripe: null, dvla: null, mot: null};
  const t = config.twilio;

  if (t.accountSid && t.authToken) {
    const client = twilio(t.accountSid, t.authToken);
    if (t.verifyServiceSid) {
      const svc = client.verify.v2.services(t.verifyServiceSid);
      services.verify = {
        send: phone => svc.verifications.create({to: toE164(phone), channel: 'sms'}),
        check: async (phone, code) => (await svc.verificationChecks.create({to: toE164(phone), code})).status === 'approved',
      };
    } else log.warn('[twilio] TWILIO_VERIFY_SERVICE_SID missing: OTP login disabled (unless DEV_OTP)');
    if (t.from || t.messagingServiceSid) {
      services.sms = {
        send: (phone, body) => client.messages.create({
          to: toE164(phone), body,
          ...(t.messagingServiceSid ? {messagingServiceSid: t.messagingServiceSid} : {from: t.from}),
        }),
      };
    }
    if (t.from) {
      services.voice = {
        call: (phone, text) => client.calls.create({
          to: toE164(phone), from: t.from,
          twiml: `<Response><Say voice="Polly.Amy" language="en-GB">${escapeXml(text)}</Say><Pause length="1"/><Say voice="Polly.Amy" language="en-GB">${escapeXml(text)}</Say></Response>`,
        }),
      };
    } else log.warn('[twilio] TWILIO_FROM_NUMBER missing: voice reminders disabled');
  } else log.warn('[twilio] TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN missing: OTP, SMS and voice disabled');

  if (config.resend.apiKey && config.resend.from) {
    const resend = new Resend(config.resend.apiKey);
    services.email = {
      send: async ({to, subject, text}) => {
        const {data, error} = await resend.emails.send({from: config.resend.from, to, subject, text});
        if (error) throw new Error(error.message || 'Resend error');
        return data;
      },
    };
  } else log.warn('[resend] RESEND_API_KEY/EMAIL_FROM missing: email reminders disabled');

  if (config.stripe.secretKey) services.stripe = new Stripe(config.stripe.secretKey);
  else log.warn('[stripe] STRIPE_SECRET_KEY missing: payments disabled');
  if (config.stripe.secretKey && !config.stripe.webhookSecret) log.warn('[stripe] STRIPE_WEBHOOK_SECRET missing: webhooks disabled');

  if (config.dvla.apiKey) services.dvla = createDvla(config.dvla);
  else log.warn('[dvla] DVLA_API_KEY missing: tax and MOT status lookups disabled');
  const m = config.mot;
  if (m.clientId && m.clientSecret && m.apiKey && m.tokenUrl) services.mot = createMot(m);
  else log.warn('[mot] MOT_CLIENT_ID/MOT_CLIENT_SECRET/MOT_API_KEY/MOT_TOKEN_URL missing: MOT history lookups disabled');

  return services;
}
