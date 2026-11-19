import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, error, extra = {}) {
    super(error);
    this.status = status;
    this.body = {ok: false, error, ...extra};
  }
}

export const unavailable = (service, log) => {
  log.warn(`[${service}] request rejected: ${service} is not configured`);
  return new HttpError(503, 'service_unavailable', {service, message: `${service} is not configured on this server`});
};

// Parse a JSON body against a zod schema, throwing 400 with the issues on failure.
export async function parseBody(c, schema) {
  let body;
  try {
    body = await c.req.json();
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(400, 'invalid_input', {
      issues: result.error.issues.map(i => ({path: i.path.join('.'), message: i.message})),
    });
  }
  return result.data;
}

export const newId = () => crypto.randomUUID();
export const toPence = pounds => Math.round(Number(pounds) * 100);
export const toPounds = pence => (pence === null || pence === undefined ? null : pence / 100);

// Constant-time string comparison for shared secrets.
export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
