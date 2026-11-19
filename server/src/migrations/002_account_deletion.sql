-- Payments outlive deleted accounts (kept for accounting, anonymised): allow user_id to be NULL.
ALTER TABLE payments ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_user_id_fkey;
ALTER TABLE payments ADD CONSTRAINT payments_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN user_deleted_at TIMESTAMPTZ;
