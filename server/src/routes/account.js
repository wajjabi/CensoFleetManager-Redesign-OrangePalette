import {Hono} from 'hono';

// DELETE /account: Apple guideline 5.1.1(v). Removes the user and everything tied to them,
// except payment rows, which are kept for accounting with the user link removed.
export function accountRoutes({db, services, log}) {
  const app = new Hono();

  app.delete('/', async c => {
    const user = c.get('user');
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE payments SET user_id = NULL, user_deleted_at = now(), updated_at = now() WHERE user_id = $1', [user.id]);
      await client.query('UPDATE feedback SET user_id = NULL WHERE user_id = $1', [user.id]);
      for (const table of ['account_data', 'bookings', 'notify_prefs', 'notifications_sent', 'perk_requests', 'device_tokens', 'documents']) {
        await client.query(`DELETE FROM ${table} WHERE user_id = $1`, [user.id]);
      }
      await client.query('DELETE FROM users WHERE id = $1', [user.id]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    // Deleting the Stripe customer below also cancels any subscription.
    if (user.stripe_customer_id && services.stripe) {
      try {
        await services.stripe.customers.del(user.stripe_customer_id);
      } catch (err) {
        log.error(`[account] could not delete Stripe customer ${user.stripe_customer_id}`, err.message);
      }
    } else if (user.stripe_customer_id) {
      log.warn(`[account] Stripe not configured: customer ${user.stripe_customer_id} was not deleted`);
    }
    log.info(`[account] deleted user ${user.id}`);
    return c.json({ok: true});
  });

  return app;
}
