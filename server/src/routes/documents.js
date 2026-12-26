import {Hono} from 'hono';
import {HttpError} from '../lib/http.js';

// Backups of the customer's document files (V5C, insurance, ticket photos...), so a lost or new phone gets them back.
// Each file is sent as the raw request body with its own content type. Only the owner can read it.
const ALLOWED = /^(image\/(jpeg|png|heic|heif|webp|gif)|application\/pdf)$/;
const ID = /^[A-Za-z0-9_-]{4,64}$/;

export function documentRoutes({db, config}) {
  const app = new Hono();
  const {maxBytes, maxTotalBytes} = config.documents;

  app.get('/', async c => {
    const {rows} = await db.query('SELECT id, mime, size, created_at FROM documents WHERE user_id = $1 ORDER BY created_at', [c.get('user').id]);
    return c.json({ok: true, documents: rows.map(row => ({id: row.id, mime: row.mime, size: row.size, createdAt: new Date(row.created_at).toISOString()}))});
  });

  app.put('/:id', async c => {
    const id = c.req.param('id');
    if (!ID.test(id)) throw new HttpError(400, 'invalid_id');
    const mime = (c.req.header('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED.test(mime)) throw new HttpError(415, 'unsupported_type', {message: 'Photos and PDFs only.'});
    const body = Buffer.from(await c.req.arrayBuffer());
    if (!body.length) throw new HttpError(400, 'empty');
    if (body.length > maxBytes) throw new HttpError(413, 'payload_too_large', {message: `Files can be up to ${Math.round(maxBytes / 1024 / 1024)} MB.`});
    const user = c.get('user');
    const {rows: [total]} = await db.query('SELECT COALESCE(sum(size), 0)::int AS n FROM documents WHERE user_id = $1 AND id <> $2', [user.id, id]);
    if (total.n + body.length > maxTotalBytes) throw new HttpError(413, 'storage_full', {message: 'Your document backup is full. Delete some old documents first.'});
    await db.query(
      `INSERT INTO documents (id, user_id, mime, size, body) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, id) DO UPDATE SET mime = EXCLUDED.mime, size = EXCLUDED.size, body = EXCLUDED.body, created_at = now()`,
      [id, user.id, mime, body.length, body],
    );
    return c.json({ok: true, id, size: body.length});
  });

  app.get('/:id', async c => {
    const {rows: [row]} = await db.query('SELECT mime, body FROM documents WHERE user_id = $1 AND id = $2', [c.get('user').id, c.req.param('id')]);
    if (!row) throw new HttpError(404, 'not_found');
    return new Response(row.body, {headers: {'content-type': row.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff'}});
  });

  app.delete('/:id', async c => {
    await db.query('DELETE FROM documents WHERE user_id = $1 AND id = $2', [c.get('user').id, c.req.param('id')]);
    return c.json({ok: true});
  });

  return app;
}
