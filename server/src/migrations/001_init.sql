CREATE TABLE users (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  stripe_customer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE account_data (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE notify_prefs (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  push_on BOOLEAN NOT NULL DEFAULT false,
  sms_on BOOLEAN NOT NULL DEFAULT false,
  email_on BOOLEAN NOT NULL DEFAULT false,
  call_on BOOLEAN NOT NULL DEFAULT false,
  lead_days INTEGER NOT NULL DEFAULT 14,
  email_address TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ref TEXT NOT NULL,
  description TEXT,
  amount_pence INTEGER NOT NULL,
  fee_pence INTEGER NOT NULL,
  total_pence INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'gbp',
  status TEXT NOT NULL,
  stripe_payment_intent_id TEXT UNIQUE,
  error TEXT,
  fulfilled_at TIMESTAMPTZ,
  fulfilled_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payments_user_idx ON payments (user_id);

CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  car TEXT NOT NULL,
  types JSONB NOT NULL,
  dates JSONB NOT NULL,
  first_choice TEXT,
  mode TEXT,
  address TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'requested',
  slot TEXT,
  garage TEXT,
  price_pence INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX bookings_user_idx ON bookings (user_id);

CREATE TABLE notifications_sent (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reminder_key TEXT NOT NULL,
  due TEXT NOT NULL,
  channel TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, reminder_key, due, channel)
);
