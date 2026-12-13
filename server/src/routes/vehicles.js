import {Hono} from 'hono';
import {createLimiter} from '../lib/ratelimit.js';
import {HttpError, unavailable} from '../lib/http.js';
import {isValidReg, normaliseReg, vehicleFrom} from '../lib/vehicles.js';

const CACHE_MS = 12 * 60 * 60 * 1000;
const CACHE_MAX = 1000;

// GET /vehicles/:reg → {ok, vehicle}. Looks the registration up with DVLA and DVSA in parallel
// and returns whatever either one knows. Results are cached briefly to spare both quotas.
export function vehicleRoutes({config, services, log}) {
  const app = new Hono();
  const limiter = createLimiter({windowMs: 60 * 60 * 1000, max: config.vehicleLookupsPerHour});
  const cache = new Map();

  app.get('/:reg', async c => {
    const reg = normaliseReg(c.req.param('reg'));
    if (!isValidReg(reg)) throw new HttpError(400, 'invalid_input', {message: 'Enter a registration, like AB12 CDE.'});
    if (!services.dvla && !services.mot) throw unavailable('vehicle lookup', log);

    const {allowed, retryAfter} = limiter.hit(c.get('user').id);
    if (!allowed) throw new HttpError(429, 'too_many_requests', {retryAfter, message: 'Too many lookups. Try again later.'});

    const hit = cache.get(reg);
    if (hit && hit.at > Date.now() - CACHE_MS) return c.json({ok: true, vehicle: hit.vehicle});

    const ask = async (name, service) => {
      if (!service) return {data: null, error: null};
      try {
        return {data: await service.lookup(reg), error: null};
      } catch (error) {
        if (!error.notFound) log.warn(`[vehicles] ${name} lookup failed for ${reg}:`, error.message);
        return {data: null, error};
      }
    };
    const [dvla, mot] = await Promise.all([ask('dvla', services.dvla), ask('mot', services.mot)]);

    if (!dvla.data && !mot.data) {
      const errors = [dvla.error, mot.error].filter(Boolean);
      if (errors.length && errors.every(error => error.notFound)) {
        throw new HttpError(404, 'vehicle_not_found', {message: 'We couldn’t find that registration. Check it and try again.'});
      }
      throw new HttpError(502, 'lookup_failed', {message: 'Vehicle details are unavailable right now. Try again shortly.'});
    }

    const vehicle = vehicleFrom(reg, dvla.data, mot.data);
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(reg, {at: Date.now(), vehicle});
    return c.json({ok: true, vehicle});
  });

  return app;
}
