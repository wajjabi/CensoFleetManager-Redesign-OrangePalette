import {Hono} from 'hono';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import {z} from 'zod';
import {createLimiter, clientIp} from '../lib/ratelimit.js';
import {HttpError, parseBody, newId, unavailable, safeEqual} from '../lib/http.js';
import {normalisePhone, isUkMobile} from '../lib/phone.js';

const phoneField = z.string().refine(isUkMobile, 'Enter a UK mobile number (07… or +447…)').transform(normalisePhone);
const SendSchema = z.object({phone: phoneField});
const VerifySchema = z.object({phone: phoneField, code: z.string().trim().regex(/^\d{4,8}$/, 'Enter the code from the text message')});
const emailField = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter an email address, like you@example.com'));
const EmailSendSchema = z.object({email: emailField});
const EmailVerifySchema = z.object({email: emailField, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from the email')});

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;

export function authRoutes({db, config, services, log}) {
  const app = new Hono();
  const {windowMs, perPhone, perIp} = config.rateLimit;
  const ipLimiter = createLimiter({windowMs, max: perIp});
  const sendLimiter = createLimiter({windowMs, max: perPhone});
  const verifyLimiter = createLimiter({windowMs, max: perPhone * 2});

  const isReviewPhone = phone => Boolean(config.review?.phone) && phone === config.review.phone;
  const isReviewEmail = email => Boolean(config.review?.email) && email === config.review.email;
  // Keyed hash, so a leaked database row can't be checked against the 10^6 possible codes offline.
  const hashCode = (email, code) => crypto.createHmac('sha256', config.jwtSecret).update(`${email}:${code}`).digest('hex');
  const issueToken = user => jwt.sign({sub: user.id, ...(user.phone && {phone: user.phone}), ...(user.email && {email: user.email})}, config.jwtSecret, {expiresIn: config.jwtExpiresIn});

  const limit = (limiter, key) => {
    const {allowed, retryAfter} = limiter.hit(key);
    if (!allowed) {
      const minutes = Math.max(1, Math.ceil(retryAfter / 60));
      throw new HttpError(429, 'too_many_requests', {
        retryAfter,
        message: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      });
    }
  };

  app.post('/send-code', async c => {
    limit(ipLimiter, clientIp(c));
    const {phone} = await parseBody(c, SendSchema);
    limit(sendLimiter, phone);
    if (isReviewPhone(phone)) {
      log.info(`[auth] review login: send-code for ${phone} (no SMS sent)`);
    } else if (services.verify) {
      try {
        await services.verify.send(phone);
      } catch (err) {
        log.error('[auth] Twilio Verify send failed', err.message);
        throw new HttpError(502, 'send_failed', {message: 'Could not send the code. Try again shortly.'});
      }
    } else if (config.devOtp) {
      log.info(`[auth] DEV_OTP mode: code for ${phone} is the DEV_OTP value`);
    } else {
      throw unavailable('twilio', log);
    }
    return c.json({ok: true});
  });

  app.post('/verify', async c => {
    limit(ipLimiter, clientIp(c));
    const {phone, code} = await parseBody(c, VerifySchema);
    limit(verifyLimiter, phone);
    let approved = false;
    if (isReviewPhone(phone)) {
      // The review number only ever accepts REVIEW_CODE; it never falls through to Twilio or DEV_OTP.
      approved = safeEqual(code, config.review.code);
      log.info(`[auth] review login ${approved ? 'succeeded' : 'failed'} for ${phone} from ${clientIp(c)}`);
    } else if (config.devOtp && safeEqual(code, config.devOtp)) approved = true;
    else if (services.verify) {
      try {
        approved = await services.verify.check(phone, code);
      } catch (err) {
        // Twilio returns 404 when the verification expired or was already used.
        log.warn('[auth] Twilio Verify check failed', err.message);
        approved = false;
      }
    } else if (!config.devOtp) throw unavailable('twilio', log);
    if (!approved) throw new HttpError(401, 'invalid_code', {message: 'That code is wrong or has expired.'});

    await db.query('INSERT INTO users (id, phone) VALUES ($1, $2) ON CONFLICT DO NOTHING', [newId(), phone]);
    const {rows: [user]} = await db.query('SELECT id, phone, email FROM users WHERE phone = $1', [phone]);
    return c.json({ok: true, token: issueToken(user)});
  });

  // Email codes: Fleet makes its own 6-digit code and sends it with Resend.
  app.post('/email/send-code', async c => {
    limit(ipLimiter, clientIp(c));
    const {email} = await parseBody(c, EmailSendSchema);
    limit(sendLimiter, email);
    if (isReviewEmail(email)) {
      log.info(`[auth] review login: email send-code for ${email} (no email sent)`);
      return c.json({ok: true});
    }
    if (!services.email) {
      if (config.devOtp) {
        log.info(`[auth] DEV_OTP mode: code for ${email} is the DEV_OTP value`);
        return c.json({ok: true});
      }
      throw unavailable('email', log);
    }
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    await db.query(
      `INSERT INTO login_codes (email, code_hash, expires_at, attempts, created_at) VALUES ($1, $2, $3, 0, now())
       ON CONFLICT (email) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0, created_at = now()`,
      [email, hashCode(email, code), new Date(Date.now() + CODE_TTL_MS)],
    );
    try {
      await services.email.send({
        to: email,
        subject: `${code} is your ${config.companyName} code`,
        text: `Your ${config.companyName} sign-in code is ${code}.\n\nIt expires in 10 minutes. If you didn't ask for it, you can ignore this email.`,
      });
    } catch (err) {
      log.error('[auth] email code send failed', err.message);
      await db.query('DELETE FROM login_codes WHERE email = $1', [email]);
      throw new HttpError(502, 'send_failed', {message: 'Could not send the code. Try again shortly.'});
    }
    return c.json({ok: true});
  });

  app.post('/email/verify', async c => {
    limit(ipLimiter, clientIp(c));
    const {email, code} = await parseBody(c, EmailVerifySchema);
    limit(verifyLimiter, email);
    let approved = false;
    if (isReviewEmail(email)) {
      approved = safeEqual(code, config.review.code);
      log.info(`[auth] review login ${approved ? 'succeeded' : 'failed'} for ${email} from ${clientIp(c)}`);
    } else if (config.devOtp && safeEqual(code, config.devOtp)) approved = true;
    else {
      const {rows: [pending]} = await db.query('SELECT code_hash, expires_at, attempts FROM login_codes WHERE email = $1', [email]);
      if (pending && new Date(pending.expires_at) > new Date() && pending.attempts < MAX_CODE_ATTEMPTS) {
        approved = safeEqual(hashCode(email, code), pending.code_hash);
        if (approved) await db.query('DELETE FROM login_codes WHERE email = $1', [email]);
        else await db.query('UPDATE login_codes SET attempts = attempts + 1 WHERE email = $1', [email]);
      }
    }
    if (!approved) throw new HttpError(401, 'invalid_code', {message: 'That code is wrong or has expired.'});

    await db.query('INSERT INTO users (id, email) VALUES ($1, $2) ON CONFLICT DO NOTHING', [newId(), email]);
    const {rows: [user]} = await db.query('SELECT id, phone, email FROM users WHERE email = $1', [email]);
    return c.json({ok: true, token: issueToken(user)});
  });

  return app;
}

export function requireUser({db, config}) {
  return async (c, next) => {
    const header = c.req.header('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw new HttpError(401, 'unauthorized');
    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret, {algorithms: ['HS256']});
    } catch {
      throw new HttpError(401, 'unauthorized');
    }
    const {rows: [user]} = await db.query('SELECT id, phone, email, stripe_customer_id FROM users WHERE id = $1', [payload.sub]);
    if (!user) throw new HttpError(401, 'unauthorized');
    c.set('user', user);
    await next();
  };
}

export function requireAdmin({config}) {
  return async (c, next) => {
    const header = c.req.header('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!config.adminToken || !token || !safeEqual(token, config.adminToken)) throw new HttpError(401, 'unauthorized');
    await next();
  };
}
