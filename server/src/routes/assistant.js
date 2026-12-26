import {Hono} from 'hono';
import Anthropic from '@anthropic-ai/sdk';
import {z} from 'zod';
import {HttpError, parseBody, unavailable} from '../lib/http.js';
import {createLimiter} from '../lib/ratelimit.js';
import {ChatSchema, accountContext} from '../lib/assistant.js';

const NoticeTextSchema = z.object({text: z.string().trim().min(20).max(20000), today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()});
const londonToday = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/London'}).format(new Date());

// Maps Anthropic API failures to replies the app can show.
export function assistantError(err, log) {
  if (err instanceof Anthropic.RateLimitError) return new HttpError(429, 'assistant_busy', {message: 'The assistant is busy. Try again in a minute.'});
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    log.error('[ai] Anthropic credentials rejected', err.message);
    return new HttpError(503, 'service_unavailable', {service: 'ai', message: 'The assistant isn’t available right now.'});
  }
  if (err instanceof Anthropic.APIError) {
    log.error(`[ai] Anthropic API error ${err.status}`, err.message);
    return new HttpError(502, 'assistant_failed', {message: 'The assistant couldn’t answer just now. Try again.'});
  }
  if (err instanceof Anthropic.APIConnectionError) return new HttpError(502, 'assistant_failed', {message: 'The assistant couldn’t answer just now. Try again.'});
  return err;
}

export function assistantRoutes({db, config, services, log}) {
  const app = new Hono();
  const daily = createLimiter({windowMs: 24 * 60 * 60 * 1000, max: config.ai.messagesPerDay});

  const loadAccount = async userId => {
    const {rows: [user]} = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    const {rows: [row]} = await db.query('SELECT data FROM account_data WHERE user_id = $1', [userId]);
    return {user, data: row?.data || {}};
  };

  app.post('/chat', async c => {
    const {messages, today} = await parseBody(c, ChatSchema);
    if (!services.ai) throw unavailable('ai', log);
    if (messages.at(-1).role !== 'user') throw new HttpError(400, 'invalid_input', {message: 'The last message must be the customer’s.'});
    const user = c.get('user');
    const {allowed, retryAfter} = daily.hit(user.id);
    if (!allowed) throw new HttpError(429, 'rate_limited', {message: 'You’ve reached today’s limit for the assistant. It resets tomorrow.', retryAfter});
    const account = await loadAccount(user.id);
    const context = accountContext(account.data, account.user, today || londonToday());
    // Drop a leading assistant greeting: a conversation must start with the customer.
    const history = messages.slice(messages.findIndex(m => m.role === 'user'));
    try {
      const result = await services.ai.chat({messages: history, context});
      return c.json({ok: true, ...result});
    } catch (err) {
      throw assistantError(err, log);
    }
  });

  // Reads OCR text from a scanned notice. The photo stays on the phone; only its text is sent.
  app.post('/notice', async c => {
    const {text, today} = await parseBody(c, NoticeTextSchema);
    if (!services.ai) throw unavailable('ai', log);
    const {allowed, retryAfter} = daily.hit(c.get('user').id);
    if (!allowed) throw new HttpError(429, 'rate_limited', {retryAfter});
    try {
      const notice = await services.ai.readNotice({text, today: today || londonToday()});
      return c.json({ok: true, notice});
    } catch (err) {
      throw assistantError(err, log);
    }
  });

  return app;
}
