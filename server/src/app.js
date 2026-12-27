import {Hono} from 'hono';
import {cors} from 'hono/cors';
import {bodyLimit} from 'hono/body-limit';
import {HttpError} from './lib/http.js';
import {authRoutes, requireUser, requireAdmin} from './routes/auth.js';
import {syncRoutes} from './routes/sync.js';
import {paymentRoutes} from './routes/payments.js';
import {bookingRoutes} from './routes/bookings.js';
import {notifyRoutes} from './routes/notify.js';
import {adminRoutes} from './routes/admin.js';
import {webhookRoutes} from './routes/webhooks.js';
import {accountRoutes} from './routes/account.js';
import {pageRoutes} from './routes/pages.js';
import {vehicleRoutes} from './routes/vehicles.js';
import {planCatalogue, planRoutes} from './routes/plans.js';
import {perkRoutes} from './routes/perks.js';
import {garageRoutes} from './routes/garages.js';
import {documentRoutes} from './routes/documents.js';
import {feedbackRoutes} from './routes/feedback.js';
import {assistantRoutes} from './routes/assistant.js';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const STAFF_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'staff');
const staffFiles = {html: fs.readFileSync(path.join(STAFF_DIR, 'index.html'), 'utf8'), js: fs.readFileSync(path.join(STAFF_DIR, 'staff.js'), 'utf8'), icon: fs.readFileSync(path.join(STAFF_DIR, 'favicon.png'))};

export function createApp({db, config, services, log = console}) {
  const deps = {db, config, services, log};
  const app = new Hono();

  app.use('*', cors({
    origin: origin => {
      if (!origin) return null;
      if (config.appOrigins.includes(origin) || /^https?:\/\/localhost(:\d+)?$/.test(origin)) return origin;
      return null;
    },
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
  }));
  // Document uploads have their own, larger limit; everything else is small JSON.
  const tooLarge = c => c.json({ok: false, error: 'payload_too_large'}, 413);
  const jsonLimit = bodyLimit({maxSize: config.bodyLimitBytes, onError: tooLarge});
  const fileLimit = bodyLimit({maxSize: config.documents.maxBytes, onError: tooLarge});
  app.use('*', (c, next) => (c.req.path.startsWith('/documents/') ? fileLimit(c, next) : jsonLimit(c, next)));

  app.get('/health', async c => {
    let dbOk = true;
    try { await db.query('SELECT 1'); } catch { dbOk = false; }
    return c.json({
      ok: dbOk,
      db: dbOk,
      services: {
        otp: Boolean(services.verify) || (config.devOtp ? 'dev' : false),
        emailLogin: Boolean(services.email) || (config.devOtp ? 'dev' : false),
        sms: Boolean(services.sms), voice: Boolean(services.voice), email: Boolean(services.email),
        stripe: Boolean(services.stripe), stripeWebhook: Boolean(services.stripe && config.stripe.webhookSecret),
        dvla: Boolean(services.dvla), mot: Boolean(services.mot),
        whatsapp: Boolean(services.whatsapp), push: Boolean(services.push), ai: Boolean(services.ai),
      },
    }, dbOk ? 200 : 503);
  });

  app.route('/', pageRoutes(deps));
  app.route('/auth', authRoutes(deps));
  app.route('/webhooks', webhookRoutes(deps));

  // Public: plan prices and what each includes (the website's pricing page can read this too).
  app.get('/catalogue', c => c.json({ok: true, ...planCatalogue(config)}));

  // Staff console. The page is public; every action it takes needs the ADMIN_TOKEN.
  const staffHeaders = {
    'content-security-policy': "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
  };
  app.get('/staff', c => c.body(staffFiles.html, 200, {...staffHeaders, 'content-type': 'text/html; charset=utf-8'}));
  app.get('/staff/staff.js', c => c.body(staffFiles.js, 200, {...staffHeaders, 'content-type': 'text/javascript; charset=utf-8'}));
  // The Censo icon, so browsers don't show a cached icon from another site on the same address.
  const icon = c => c.body(staffFiles.icon, 200, {'content-type': 'image/png', 'cache-control': 'public, max-age=86400'});
  app.get('/staff/favicon.png', icon);
  app.get('/favicon.ico', icon);

  const user = requireUser(deps);
  for (const p of ['/sync', '/sync/*', '/payments', '/payments/*', '/bookings', '/bookings/*', '/notify/*', '/account', '/vehicles/*',
    '/plans', '/plans/*', '/perks', '/perks/*', '/garages', '/garages/*', '/documents', '/documents/*', '/feedback', '/feedback/*', '/assistant/*']) app.use(p, user);
  app.route('/sync', syncRoutes(deps));
  app.route('/payments', paymentRoutes(deps));
  app.route('/bookings', bookingRoutes(deps));
  app.route('/notify', notifyRoutes(deps));
  app.route('/account', accountRoutes(deps));
  app.route('/vehicles', vehicleRoutes(deps));
  app.route('/plans', planRoutes(deps));
  app.route('/perks', perkRoutes(deps));
  app.route('/garages', garageRoutes(deps));
  app.route('/documents', documentRoutes(deps));
  app.route('/feedback', feedbackRoutes(deps));
  app.route('/assistant', assistantRoutes(deps));

  app.use('/admin/*', requireAdmin(deps));
  app.route('/admin', adminRoutes(deps));

  app.notFound(c => c.json({ok: false, error: 'not_found'}, 404));
  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json(err.body, err.status);
    log.error('[http] unhandled error', err);
    return c.json({ok: false, error: 'server_error'}, 500);
  });

  return app;
}
