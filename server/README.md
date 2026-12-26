# Fleet API server

Backend for the Censo Fleet Management app: email or phone one-time-code login, account sync, card payments, garage bookings and reminder notifications.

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
- **`DEV_OTP=123456`**: `/auth/send-code` and `/auth/email/send-code` succeed without sending anything (when Twilio/Resend aren't configured), and both verify routes accept that code. Ignored when `NODE_ENV=production`.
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
| GET | `/terms` | none | HTML terms of service (draft, needs legal review) |
| GET | `/catalogue` | none | → `{ok, tiers, sizes, perks, prices, onSale, freeDuringBeta}` |
| GET | `/staff` | none (asks for `ADMIN_TOKEN`) | Staff console: payments, bookings, perks, garages, bugs, customers |
| POST | `/auth/email/send-code` | none, rate-limited | `{email}` → `{ok}`; emails a 6-digit code (Resend) valid for 10 minutes |
| POST | `/auth/email/verify` | none, rate-limited | `{email, code}` → `{ok, token}`; 5 wrong tries void the code |
| POST | `/auth/send-code` | none, rate-limited | `{phone}` → `{ok}` |
| POST | `/auth/verify` | none, rate-limited | `{phone, code}` → `{ok, token}` |
| GET | `/sync` | user | → `{ok, data, updatedAt}` (`data` is `null` before the first sync) |
| PUT | `/sync` | user | `{data, updatedAt}` or the bare blob with `updatedAt` → `{ok, updatedAt}`; `409 {ok:false, conflict:true, data, updatedAt}` if the server copy is newer |
| POST | `/payments/setup-intent` | user | → `{clientSecret, customerId}` |
| POST | `/payments/pay` | user | `{ref, amount, fee, description}` (GBP pounds) → `{ok, paymentId, status}` or `{ok:false, requiresAction:true, clientSecret, paymentId}`; `402 card_declined`; `409 no_card` |
| GET | `/payments` | user | → `{ok, payments[]}` |
| POST | `/bookings` | user | `{id?, car, types[], dates[], first, mode, address, notes}` → `201 {ok, booking}` |
| GET | `/bookings` | user | → `{ok, bookings[]}` |
| PUT | `/notify/preferences` | user | `{push, sms, email, call, whatsapp, lead, emailAddress?, phone?}` → `{ok, preferences}` |
| GET | `/notify/preferences` | user | → `{ok, preferences}` |
| POST | `/notify/devices` | user | `{token, platform: ios\|android\|web}` → `{ok}`; registers a phone for push |
| DELETE | `/notify/devices/:token` | user | → `{ok}` |
| GET | `/notify/inbox` | user | → `{ok, messages[]}`: every reminder and update sent, newest first, with the channels used |
| GET | `/plans` | user | → `{ok, plan}` (`tier`, `size`, `status`, `renewsAt`) |
| POST | `/plans` | user | `{tier, size}` → `{ok, plan}` or `{ok, plan, requiresAction, clientSecret}`; free while `PLANS_FREE_BETA` |
| POST | `/plans/cancel` | user | → `{ok, plan, endsAt?}` |
| GET | `/perks` | user | → `{ok, requests[], usage}` |
| POST | `/perks` | user | `{type: callout\|insurance\|consult\|pickup, car?, details}` → `201 {ok, request}`; `403 plan_required`, `409 perk_used` |
| POST | `/perks/:id/cancel` | user | → `{ok, request}` while still `requested` |
| GET | `/garages` | user | `?service=MOT&postcode=NW1 7AB` → `{ok, garages[]}`, nearest district first |
| GET | `/documents` | user | → `{ok, documents[], usedBytes, maxBytes}` |
| PUT | `/documents/:id` | user | raw image or PDF body → `{ok, document}` |
| GET / DELETE | `/documents/:id` | user | the file / `{ok}` |
| POST | `/feedback` | user | `{kind: bug\|idea\|praise\|other, message, screen?, device?, appVersion?}` → `201 {ok, feedback}` |
| POST | `/assistant/chat` | user, daily limit | `{messages: [{role, content}], today?}` → `{ok, reply, proposals[]}`; `503` without `ANTHROPIC_API_KEY` |
| POST | `/assistant/notice` | user, daily limit | `{text, today?}` → `{ok, notice}` (fields read from scanned ticket text) |
| GET | `/vehicles/:reg` | user, rate-limited | → `{ok, vehicle}` (make, model, colour, year, tax status and due date, MOT status and expiry, recall, latest mileage, last 5 MOT tests); `404 vehicle_not_found`; `503` when neither DVLA nor DVSA is configured |
| DELETE | `/account` | user | → `{ok}`; deletes the account (see below) |
| GET | `/admin/payments` | admin | `?status=succeeded&unfulfilled=true` → `{ok, payments[]}` (includes `phone`, absent once the user deleted their account) |
| POST | `/admin/payments/:id/fulfilled` | admin | `{note?}` → `{ok, payment}`; `409` unless the payment succeeded |
| GET | `/admin/bookings` | admin | `?status=` → `{ok, bookings[]}` |
| PATCH | `/admin/bookings/:id` | admin | `{status?, slot?, garage?, garageId?, price?, reference?}` → `{ok, booking}`; the customer is told once per status |
| GET | `/admin/summary`, `/admin/users` | admin | dashboard counts / customers with plan and car count |
| GET / PATCH | `/admin/perks`, `/admin/perks/:id` | admin | perk requests; `{status, staffNote}` tells the customer |
| GET / POST / PATCH / DELETE | `/admin/garages[/:id]` | admin | garage partners |
| GET / PATCH | `/admin/feedback[/:id]` | admin | bug tracker: `{status, severity, staffNote}` |
| POST | `/webhooks/stripe` | Stripe signature | Stripe event → `{received:true}` (payments and `customer.subscription.*`) |
| POST | `/webhooks/whatsapp` | Twilio signature | incoming WhatsApp → TwiML reply (what's due, or the assistant) |

**Auth.** People sign in with an email code (default in the app) or an SMS code (`VITE_LOGIN=phone`). Email codes are generated by the server and only an HMAC of each is stored (`login_codes`). A user has an email, a phone, or both. Users send `Authorization: Bearer <token>` with the JWT from `/auth/verify`. Admin routes take `Authorization: Bearer $ADMIN_TOKEN`. Phones must be UK mobiles; `+44…` is normalised to `07…`.

**Sync.** Last write wins on `updatedAt` (ISO string or epoch ms). If you omit it, the server uses the current time. The blob is stored as-is: `name`, `cars`, `reminders`, `documents` (metadata only), `bookings`, `notify`, and any extra keys.

**Payments.** Each user gets one Stripe Customer, created on the first `setup-intent`. Confirm the SetupIntent in the app with Stripe.js. The `setup_intent.succeeded` webhook then makes that card the customer's default; if none is set, the most recently listed card is used. `/pay` charges `amount + fee` off-session in GBP with metadata `{ref, amount, fee}` and records a row in `payments`. When the bank asks for 3-D Secure, the app confirms `clientSecret` with Stripe.js, and the webhook updates the status. Staff then pay the council or operator by hand and mark the payment fulfilled through the admin API.

**Bookings.** Status is one of `requested`, `quoted`, `confirmed`, `in_progress`, `completed`, `cancelled`. `price` is in pounds. If the client sends an `id`, a retried create returns the existing booking instead of making a duplicate.

**Vehicle lookups.** `/vehicles/:reg` asks the DVLA Vehicle Enquiry Service (`DVLA_API_KEY`) and the DVSA MOT History API (`MOT_CLIENT_ID`, `MOT_CLIENT_SECRET`, `MOT_API_KEY`, `MOT_TOKEN_URL`) in parallel and merges what either returns, so one key alone still works. Both are free; apply at https://register-for-ves.driver-vehicle-licensing.api.gov.uk/ and https://documentation.history.mot.api.gov.uk/. Results are cached in memory for 12 hours, and each user gets `VEHICLE_LOOKUPS_PER_HOUR` (default 30). The app calls it when a registration is entered: it stores the record on the car and adds MOT and road tax reminders, and a **Refresh** button on the car page updates them.

**Account deletion.** `DELETE /account` deletes the user row, synced data, bookings, notification preferences and notification log in one transaction. Payment rows are kept for accounting but anonymised: `user_id` is set to `NULL` and `user_deleted_at` is stamped; amounts, Stripe ids and dates stay. If Stripe is configured and the user has a Stripe Customer, the customer is deleted (best effort: a failure is logged and doesn't block). The user's existing token stops working because the user no longer exists (`401`). Signing in again with the same number creates a new, empty account.

**Reminder scheduler.** Runs every hour (first run 30 s after boot), only between `NOTIFY_HOURS` London time. For each synced account it looks at `reminders[]` items that are not `done`, have a `due` date (`YYYY-MM-DD`), and fall within the lead time. The lead time is the reminder's own `lead`, otherwise the user's preference, otherwise `DEFAULT_LEAD_DAYS`. Each enabled channel gets one message: SMS (Twilio), email (Resend, to `emailAddress`), or a phone call (Twilio Voice `<Say>`). Sends are deduplicated per reminder + due date + channel in `notifications_sent`; a failed send is released and retried on the next run. Preferences come from `/notify/preferences`, or from the synced `notify` object if the user never called that endpoint. Push goes to every registered device (FCM for Android, APNs for iOS when `APNS_*` is set, otherwise FCM); dead tokens are removed. WhatsApp goes to the account phone, or the contact phone in preferences. Every reminder also lands in the in-app inbox.

**Plans and perks.** Tiers are Basic, Plus and Premium; sizes are Single (1 car), Multi-car (5 cars) and Family (5 cars, 5 people; sharing is not built yet). Rules live in `src/lib/plans.js` and are copied in the app's `src/lib/plans.js`. While `PLANS_FREE_BETA` is on, switching plan costs nothing. Otherwise a plan is sold only when its `STRIPE_PRICE_*` is set; the subscription uses the customer's saved card and Stripe's `customer.subscription.*` webhooks keep the plan in step. Perk requests go to the staff console, which notifies the customer when they're booked in or done.

**Assistant.** With `ANTHROPIC_API_KEY` set, `/assistant/chat` answers questions about the user's synced cars with Claude (`ASSISTANT_MODEL`, default `claude-opus-5-5`, with server-side refusal fallback). It can only propose actions (add a reminder, mark one done, request a booking or a perk); the app shows them with an Approve button, and nothing changes without it. `/assistant/notice` reads the text of a scanned ticket, never the photo. WhatsApp messages use the same assistant when it's on, otherwise they get a summary of what's due. Each user gets `ASSISTANT_MESSAGES_PER_DAY` questions.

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

**Review login.** Set `REVIEW_EMAIL` (for email sign-in, the app's default) and/or `REVIEW_PHONE` (a UK mobile; `+44…` is normalised to `07…`), plus `REVIEW_CODE` (6 digits), on the server. The email version behaves exactly like the phone one described below. When both are valid:

- `POST /auth/send-code` for that number answers `{ok:true}` without calling Twilio.
- `POST /auth/verify` for that number accepts only `REVIEW_CODE` (not `DEV_OTP` or a Twilio code). The code doesn't work for any other number.
- This works with `NODE_ENV=production`, unlike `DEV_OTP`. Rate limits still apply, and every review sign-in attempt is logged (`[auth] review login …`).

Use a number nobody else owns (e.g. an Ofcom drama number such as `07700 900xxx`), give the phone and code to Apple in App Store Connect → App Review Information → Sign-in required, and unset or rotate them after review. Leave both unset to switch it off.

**App Store Connect fields.**

- Privacy Policy URL: `https://<host>/privacy`
- Support URL: `https://<host>/support`
- Account deletion: in-app via `DELETE /account` (guideline 5.1.1(v)).

The pages use `COMPANY_NAME` (default `Censo Fleet Management`) and `SUPPORT_EMAIL` (default `support@censofleet.co.uk`). Their text lives in `src/routes/pages.js` and needs the owner's legal review; bump `PRIVACY_UPDATED` when the policy changes.
