import {Hono} from 'hono';
import jwt from 'jsonwebtoken';
import {z} from 'zod';
import {createLimiter, clientIp} from '../lib/ratelimit.js';
import {HttpError, parseBody, newId, unavailable, safeEqual} from '../lib/http.js';
import {normalisePhone, isUkMobile} from '../lib/phone.js';

const phoneField = z.string().refine(isUkMobile, 'Enter a UK mobile number (07… or +447…)').transform(normalisePhone);
const SendSchema = z.object({phone: phoneField});
const VerifySchema = z.object({phone: phoneField, code: z.string().trim().regex(/^\d{4,8}$/, 'Enter the code from the text message')});

export function authRoutes({db, config, services, log}) {
  const app = new Hono();
  const {windowMs, perPhone, perIp} = config.rateLimit;
  const ipLimiter = createLimiter({windowMs, max: perIp});
  const sendLimiter = createLimiter({windowMs, max: perPhone});
  const verifyLimiter = createLimiter({windowMs, max: perPhone * 2});

  const isReviewPhone = phone => Boolean(config.review) && phone === config.review.phone;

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

    await db.query('INSERT INTO users (id, phone) VALUES ($1, $2) ON CONFLICT (phone) DO NOTHING', [newId(), phone]);
    const {rows: [user]} = await db.query('SELECT id, phone FROM users WHERE phone = $1', [phone]);
    const token = jwt.sign({sub: user.id, phone: user.phone}, config.jwtSecret, {expiresIn: config.jwtExpiresIn});
    return c.json({ok: true, token});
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
    const {rows: [user]} = await db.query('SELECT id, phone, stripe_customer_id FROM users WHERE id = $1', [payload.sub]);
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
