import crypto from 'node:crypto';
import {normalisePhone, isUkMobile} from './lib/phone.js';

const list = value => (value || '').split(',').map(s => s.trim()).filter(Boolean);
const int = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
};

export function loadConfig(env = process.env, log = console) {
  const production = env.NODE_ENV === 'production';
  let jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) {
    if (production) throw new Error('JWT_SECRET must be set when NODE_ENV=production');
    jwtSecret = crypto.randomBytes(32).toString('hex');
    log.warn('[config] JWT_SECRET not set: using a random secret, tokens will not survive a restart');
  }
  let devOtp = env.DEV_OTP || '';
  if (devOtp && production) {
    log.warn('[config] DEV_OTP is ignored when NODE_ENV=production');
    devOtp = '';
  }
  // App Review login: a fixed phone + code that works in production, for Apple's reviewers only.
  let review = null;
  if (env.REVIEW_PHONE || env.REVIEW_CODE) {
    const phone = normalisePhone(env.REVIEW_PHONE);
    const code = String(env.REVIEW_CODE || '').trim();
    if (!isUkMobile(phone)) log.warn('[config] REVIEW_PHONE is not a UK mobile: review login disabled');
    else if (!/^\d{6}$/.test(code)) log.warn('[config] REVIEW_CODE must be 6 digits: review login disabled');
    else review = {phone, code};
  }
  const [startHour, endHour] = (env.NOTIFY_HOURS || '9-20').split('-').map(Number);
  return {
    production,
    port: int(env.PORT, 3000),
    databaseUrl: env.DATABASE_URL || '',
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN || '90d',
    devOtp,
    review,
    companyName: env.COMPANY_NAME || 'Censo Fleet Management',
    supportEmail: env.SUPPORT_EMAIL || 'support@censofleet.co.uk',
    adminToken: env.ADMIN_TOKEN || '',
    appOrigins: ['capacitor://localhost', 'ionic://localhost', 'http://localhost', 'https://localhost', ...list(env.APP_ORIGINS)],
    twilio: {
      accountSid: env.TWILIO_ACCOUNT_SID || '',
      authToken: env.TWILIO_AUTH_TOKEN || '',
      verifyServiceSid: env.TWILIO_VERIFY_SERVICE_SID || '',
      from: env.TWILIO_FROM_NUMBER || '',
      messagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID || '',
    },
    dvla: {
      apiKey: env.DVLA_API_KEY || '',
      baseUrl: (env.DVLA_API_URL || 'https://driver-vehicle-licensing.api.gov.uk').replace(/\/+$/, ''),
    },
    mot: {
      clientId: env.MOT_CLIENT_ID || '',
      clientSecret: env.MOT_CLIENT_SECRET || '',
      apiKey: env.MOT_API_KEY || '',
      tokenUrl: env.MOT_TOKEN_URL || '',
      scope: env.MOT_SCOPE || 'https://tapi.dvsa.gov.uk/.default',
      baseUrl: (env.MOT_API_URL || 'https://history.mot.api.gov.uk').replace(/\/+$/, ''),
    },
    vehicleLookupsPerHour: int(env.VEHICLE_LOOKUPS_PER_HOUR, 30),
    stripe: {
      secretKey: env.STRIPE_SECRET_KEY || '',
      webhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
    },
    resend: {
      apiKey: env.RESEND_API_KEY || '',
      from: env.EMAIL_FROM || '',
    },
    rateLimit: {
      windowMs: int(env.AUTH_RATE_WINDOW_MS, 15 * 60 * 1000),
      perPhone: int(env.AUTH_RATE_PER_PHONE, 5),
      perIp: int(env.AUTH_RATE_PER_IP, 30),
    },
    scheduler: {
      enabled: env.DISABLE_SCHEDULER !== 'true',
      intervalMs: int(env.SCHEDULER_INTERVAL_MS, 60 * 60 * 1000),
      defaultLeadDays: int(env.DEFAULT_LEAD_DAYS, 14),
      startHour: Number.isFinite(startHour) ? startHour : 9,
      endHour: Number.isFinite(endHour) ? endHour : 20,
      timeZone: env.NOTIFY_TIME_ZONE || 'Europe/London',
    },
    bodyLimitBytes: int(env.BODY_LIMIT_BYTES, 2 * 1024 * 1024),
  };
}
