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
  app.use('*', bodyLimit({maxSize: config.bodyLimitBytes, onError: c => c.json({ok: false, error: 'payload_too_large'}, 413)}));

  app.get('/health', async c => {
    let dbOk = true;
    try { await db.query('SELECT 1'); } catch { dbOk = false; }
    return c.json({
      ok: dbOk,
      db: dbOk,
      services: {
        otp: Boolean(services.verify) || (config.devOtp ? 'dev' : false),
        sms: Boolean(services.sms), voice: Boolean(services.voice), email: Boolean(services.email),
        stripe: Boolean(services.stripe), stripeWebhook: Boolean(services.stripe && config.stripe.webhookSecret),
        dvla: Boolean(services.dvla), mot: Boolean(services.mot),
      },
    }, dbOk ? 200 : 503);
  });

  app.route('/', pageRoutes(deps));
  app.route('/auth', authRoutes(deps));
  app.route('/webhooks', webhookRoutes(deps));

  const user = requireUser(deps);
  for (const path of ['/sync', '/sync/*', '/payments', '/payments/*', '/bookings', '/bookings/*', '/notify/*', '/account', '/vehicles/*']) app.use(path, user);
  app.route('/sync', syncRoutes(deps));
  app.route('/payments', paymentRoutes(deps));
  app.route('/bookings', bookingRoutes(deps));
  app.route('/notify', notifyRoutes(deps));
  app.route('/account', accountRoutes(deps));
  app.route('/vehicles', vehicleRoutes(deps));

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
