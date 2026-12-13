# Fleet API server

Backend for the Censo Fleet Management app: phone OTP login, account sync, card payments, garage bookings and reminder notifications.

Node 22, ESM, [Hono](https://hono.dev), Postgres (`pg`), Stripe, Twilio, Resend, zod.

## Run locally

```sh
cd server
npm install
cp .env.example .env        # optional; edit as needed
DEV_OTP=123456 npm start    # or: npm run dev (restarts on change)
curl localhost:3000/health
```

- **No `DATABASE_URL`**: the server uses an in-memory pg-mem database (wiped on restart). Set `DATABASE_URL` to use real Postgres, e.g. `docker run -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=fleet postgres:16`.
- **No third-party keys**: the server still boots. Routes that need Twilio, Stripe or Resend answer `503 {ok:false, error:"service_unavailable", service}` and log a warning. `/health` shows which services are configured.
- **`DEV_OTP=123456`**: `/auth/send-code` succeeds without sending anything, and `/auth/verify` accepts that code. Ignored when `NODE_ENV=production`.
- **`REVIEW_PHONE` + `REVIEW_CODE`**: see [App Store review](#app-store-review).
- `.env` is not loaded automatically. Use `node --env-file=.env src/index.js` or export the variables.

Migrations (`src/migrations/*.sql`) run on boot, in filename order, and are recorded in `schema_migrations`. To change the schema, add a new numbered file.

## Tests

```sh
npm test
```

Uses `node:test` and pg-mem, so Postgres isn't needed. Stripe, Twilio and Resend are replaced by fakes.

## API

Errors look like `{ok:false, error, message?, issues?}`. Validation failures are `400` with `issues: [{path, message}]`.

| Method | Path | Auth | Body → response |
|---|---|---|---|
| GET | `/health` | none | `{ok, db, services}` |
| GET | `/privacy` | none | HTML privacy policy |
| GET | `/support` | none | HTML support page |
| POST | `/auth/send-code` | none, rate-limited | `{phone}` → `{ok}` |
| POST | `/auth/verify` | none, rate-limited | `{phone, code}` → `{ok, token}` |
| GET | `/sync` | user | → `{ok, data, updatedAt}` (`data` is `null` before the first sync) |
| PUT | `/sync` | user | `{data, updatedAt}` or the bare blob with `updatedAt` → `{ok, updatedAt}`; `409 {ok:false, conflict:true, data, updatedAt}` if the server copy is newer |
| POST | `/payments/setup-intent` | user | → `{clientSecret, customerId}` |
| POST | `/payments/pay` | user | `{ref, amount, fee, description}` (GBP pounds) → `{ok, paymentId, status}` or `{ok:false, requiresAction:true, clientSecret, paymentId}`; `402 card_declined`; `409 no_card` |
| GET | `/payments` | user | → `{ok, payments[]}` |
| POST | `/bookings` | user | `{id?, car, types[], dates[], first, mode, address, notes}` → `201 {ok, booking}` |
| GET | `/bookings` | user | → `{ok, bookings[]}` |
| PUT | `/notify/preferences` | user | `{push, sms, email, call, lead, emailAddress?}` → `{ok, preferences}` |
| GET | `/notify/preferences` | user | → `{ok, preferences}` |
| GET | `/vehicles/:reg` | user, rate-limited | → `{ok, vehicle}` (make, model, colour, year, tax status and due date, MOT status and expiry, recall, latest mileage, last 5 MOT tests); `404 vehicle_not_found`; `503` when neither DVLA nor DVSA is configured |
| DELETE | `/account` | user | → `{ok}`; deletes the account (see below) |
| GET | `/admin/payments` | admin | `?status=succeeded&unfulfilled=true` → `{ok, payments[]}` (includes `phone`, absent once the user deleted their account) |
| POST | `/admin/payments/:id/fulfilled` | admin | `{note?}` → `{ok, payment}`; `409` unless the payment succeeded |
| GET | `/admin/bookings` | admin | `?status=` → `{ok, bookings[]}` |
| PATCH | `/admin/bookings/:id` | admin | `{status?, slot?, garage?, price?}` → `{ok, booking}` |
| POST | `/webhooks/stripe` | Stripe signature | Stripe event → `{received:true}` |

**Auth.** Users send `Authorization: Bearer <token>` with the JWT from `/auth/verify`. Admin routes take `Authorization: Bearer $ADMIN_TOKEN`. Phones must be UK mobiles; `+44…` is normalised to `07…`.

**Sync.** Last write wins on `updatedAt` (ISO string or epoch ms). If you omit it, the server uses the current time. The blob is stored as-is: `name`, `cars`, `reminders`, `documents` (metadata only), `bookings`, `notify`, and any extra keys.

**Payments.** Each user gets one Stripe Customer, created on the first `setup-intent`. Confirm the SetupIntent in the app with Stripe.js. The `setup_intent.succeeded` webhook then makes that card the customer's default; if none is set, the most recently listed card is used. `/pay` charges `amount + fee` off-session in GBP with metadata `{ref, amount, fee}` and records a row in `payments`. When the bank asks for 3-D Secure, the app confirms `clientSecret` with Stripe.js, and the webhook updates the status. Staff then pay the council or operator by hand and mark the payment fulfilled through the admin API.

**Bookings.** Status is one of `requested`, `quoted`, `confirmed`, `in_progress`, `completed`, `cancelled`. `price` is in pounds. If the client sends an `id`, a retried create returns the existing booking instead of making a duplicate.

**Vehicle lookups.** `/vehicles/:reg` asks the DVLA Vehicle Enquiry Service (`DVLA_API_KEY`) and the DVSA MOT History API (`MOT_CLIENT_ID`, `MOT_CLIENT_SECRET`, `MOT_API_KEY`, `MOT_TOKEN_URL`) in parallel and merges what either returns, so one key alone still works. Both are free; apply at https://register-for-ves.driver-vehicle-licensing.api.gov.uk/ and https://documentation.history.mot.api.gov.uk/. Results are cached in memory for 12 hours, and each user gets `VEHICLE_LOOKUPS_PER_HOUR` (default 30). The app calls it when a registration is entered: it stores the record on the car and adds MOT and road tax reminders, and a **Refresh** button on the car page updates them.

**Account deletion.** `DELETE /account` deletes the user row, synced data, bookings, notification preferences and notification log in one transaction. Payment rows are kept for accounting but anonymised: `user_id` is set to `NULL` and `user_deleted_at` is stamped; amounts, Stripe ids and dates stay. If Stripe is configured and the user has a Stripe Customer, the customer is deleted (best effort: a failure is logged and doesn't block). The user's existing token stops working because the user no longer exists (`401`). Signing in again with the same number creates a new, empty account.

**Reminder scheduler.** Runs every hour (first run 30 s after boot), only between `NOTIFY_HOURS` London time. For each synced account it looks at `reminders[]` items that are not `done`, have a `due` date (`YYYY-MM-DD`), and fall within the lead time. The lead time is the reminder's own `lead`, otherwise the user's preference, otherwise `DEFAULT_LEAD_DAYS`. Each enabled channel gets one message: SMS (Twilio), email (Resend, to `emailAddress`), or a phone call (Twilio Voice `<Say>`). Sends are deduplicated per reminder + due date + channel in `notifications_sent`; a failed send is released and retried on the next run. Preferences come from `/notify/preferences`, or from the synced `notify` object if the user never called that endpoint. Push is stored but not sent yet.

## Deploy on Railway

1. Create a project and add the **PostgreSQL** plugin.
2. Add a service from this repo and set its **Root Directory** to `server`. Railway builds the `Dockerfile` (see `railway.json`) and runs a health check on `/health`. `PORT` is provided by Railway.
3. Set the variables on the service:
   - `NODE_ENV=production`, `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `JWT_SECRET`, `ADMIN_TOKEN`, `APP_ORIGINS` (any web origin for the app)
   - Twilio: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`, `TWILIO_FROM_NUMBER`
   - Stripe: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
   - Resend: `RESEND_API_KEY`, `EMAIL_FROM`
   - Vehicle lookups: `DVLA_API_KEY`; `MOT_CLIENT_ID`, `MOT_CLIENT_SECRET`, `MOT_API_KEY`, `MOT_TOKEN_URL`
   - Public pages: `COMPANY_NAME`, `SUPPORT_EMAIL`
   - App Review (optional): `REVIEW_PHONE`, `REVIEW_CODE`
4. Generate a public domain. Set the app's `VITE_API_URL` to it.
5. In Stripe → Developers → Webhooks, add `https://<domain>/webhooks/stripe` with the events `setup_intent.succeeded`, `payment_intent.succeeded`, `payment_intent.processing`, `payment_intent.payment_failed`, `payment_intent.canceled` and `payment_intent.requires_action`. Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.

Run a single replica. The auth rate limiter is in memory. Running the scheduler on several replicas is safe, though, because deduplication happens in the database.

Without Docker, Nixpacks also works: it detects `package.json` and runs `npm start`.

## App Store review

**Review login.** Set `REVIEW_PHONE` (a UK mobile; `+44…` is normalised to `07…`) and `REVIEW_CODE` (6 digits) on the server. When both are valid:

- `POST /auth/send-code` for that number answers `{ok:true}` without calling Twilio.
- `POST /auth/verify` for that number accepts only `REVIEW_CODE` (not `DEV_OTP` or a Twilio code). The code doesn't work for any other number.
- This works with `NODE_ENV=production`, unlike `DEV_OTP`. Rate limits still apply, and every review sign-in attempt is logged (`[auth] review login …`).

Use a number nobody else owns (e.g. an Ofcom drama number such as `07700 900xxx`), give the phone and code to Apple in App Store Connect → App Review Information → Sign-in required, and unset or rotate them after review. Leave both unset to switch it off.

**App Store Connect fields.**

- Privacy Policy URL: `https://<host>/privacy`
- Support URL: `https://<host>/support`
- Account deletion: in-app via `DELETE /account` (guideline 5.1.1(v)).

The pages use `COMPANY_NAME` (default `Censo Fleet Management`) and `SUPPORT_EMAIL` (default `support@censofleet.co.uk`). Their text lives in `src/routes/pages.js` and needs the owner's legal review; bump `PRIVACY_UPDATED` when the policy changes.
