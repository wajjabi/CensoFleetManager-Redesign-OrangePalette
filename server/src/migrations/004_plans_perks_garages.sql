-- Subscription plans: a tier (what's included) and a size (how many cars / people).
ALTER TABLE users ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'basic';
ALTER TABLE users ADD COLUMN plan_size TEXT NOT NULL DEFAULT 'single';
ALTER TABLE users ADD COLUMN plan_status TEXT NOT NULL DEFAULT 'free';
ALTER TABLE users ADD COLUMN plan_renews_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN stripe_subscription_id TEXT;

-- Plan perks the team carries out by hand: call-outs, insurance help, buy/sell consultations, pickups.
CREATE TABLE perk_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  car TEXT,
  details JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'requested',
  staff_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX perk_requests_user_idx ON perk_requests (user_id);

-- Garages and service providers the booking desk works with.
CREATE TABLE garages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT,
  postcode TEXT,
  area TEXT,
  phone TEXT,
  email TEXT,
  website TEXT,
  services JSONB NOT NULL DEFAULT '[]',
  modes JSONB NOT NULL DEFAULT '[]',
  rating NUMERIC,
  notes TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE bookings ADD COLUMN garage_id TEXT;
ALTER TABLE bookings ADD COLUMN reference TEXT;
ALTER TABLE bookings ADD COLUMN notified_status TEXT;

-- Phones that get push notifications (FCM tokens; iOS goes through FCM too).
CREATE TABLE device_tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX device_tokens_user_idx ON device_tokens (user_id);

-- A contact number for texts, calls and WhatsApp when the person signs in by email, and WhatsApp on/off.
ALTER TABLE notify_prefs ADD COLUMN phone TEXT;
ALTER TABLE notify_prefs ADD COLUMN whatsapp_on BOOLEAN NOT NULL DEFAULT false;

-- What each reminder said, so the app can show a notification inbox.
ALTER TABLE notifications_sent ADD COLUMN message TEXT;

-- Document backups: the files themselves, so they survive a lost or replaced phone.
CREATE TABLE documents (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  body BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

-- Bug reports and beta feedback from inside the app. Kept (unlinked) when an account is deleted.
CREATE TABLE feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  screen TEXT,
  device TEXT,
  app_version TEXT,
  severity TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  staff_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
