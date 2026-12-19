# HomeBonzenga Backend

Express + TypeScript API. Data lives in Supabase (Postgres), accessed directly
through the Supabase JS client (`@supabase/supabase-js`) with the service
role key — **not** through Prisma. Prisma's schema and generated client still
exist in this repo but are legacy and disabled (see `DISABLE_PRISMA_ROUTES.md`);
any route still importing it returns 503.

## Setup

```
cp .env.example .env   # fill in real values
npm install
npm run dev
```

`ADMIN_PASSWORD_HASH` in `.env.example` is a bcrypt hash, not a plaintext
password. Generate one with:

```
node -e "require('bcryptjs').hash('yourPassword', 12).then(console.log)"
```

## Tests

```
npm test
```

Jest + ts-jest + supertest, configured in `jest.config.js`. Coverage is
currently limited to the financial-math helpers (`utils/financials.ts`),
the COD pending/collected summary (`utils/codSummary.ts`), and the admin
login path (`routes/__tests__/auth.admin-login.test.ts`). Most routes have
no test coverage yet — this is a starting point, not a finished suite.

## Known architectural inconsistencies (read before touching these areas)

This codebase grew through a lot of iterative patching without cleanup.
Some of these are unresolved on purpose (low risk vs. the effort/risk of a
live-data migration); this list exists so the next person doesn't have to
rediscover them by trial and error.

- **Two parallel vendor-catalog schemes exist.** `services` / `products`
  (vendor-scoped, current) vs. the legacy `vendor_services` table. The
  vendor shop detail route (`routes/vendors.ts`) tries `services` first and
  falls back to `vendor_services` only if empty. As of writing, `services`
  is empty in the real database and every real vendor's services live in
  `vendor_services` — so the "legacy fallback" is actually the live path.
- **`service_catalog` / `product_catalog`** (platform-wide catalog, meant
  to back the at-home booking flow's "pick a standard service" UI) are
  currently **empty**. The at-home booking flow depends on this data
  existing; until it's seeded, that flow has nothing to select from.
- **`products.category_id` is not a real foreign key.** No
  `product_categories` table exists — it's a free-text string. There is a
  real `service_categories` table used elsewhere, which is a different,
  unrelated set of values.
- **Authentication: all roles log in through `routes/auth.ts`'s
  `/login`, not Supabase Auth — except that customer *signup* does go
  through real Supabase Auth** (`supabase.auth.signUp()`, called from the
  frontend). This mismatch means a customer's password lives only in
  Supabase Auth, while `/login` reads from the custom `users` table, which
  has **no `password` column at all**. Practically: login currently
  accepts any password for any existing active, email-verified account.
  The only real credential check left is the static admin account
  (`ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH`, bcrypt-checked). Fixing this
  properly requires a password-migration decision for existing accounts
  before enforcement can be turned on — don't flip this on silently, it
  will lock out every existing account.
- **Rate limiting is effectively disabled.** `lib/rateLimiter.ts` has
  `maxAttempts = 1000` per 1-second window with the comment "Effectively
  disabled" — it exists as middleware but doesn't meaningfully limit
  anything right now.
- **Email sending is intentionally disabled.** `lib/email.ts` has a real,
  working SMTP sender, but nothing calls it. `lib/emailService.ts` is the
  disabled wrapper that vendor signup imports — it's a no-op by design.
  Turn this on only with the client's explicit sign-off (payment method,
  sender domain, etc.), not as an incidental fix.
- **Payments are COD-only**, end to end (`athome_bookings`, `vendor_orders`,
  `payments`). There is no live online-payment integration — `payments.ts`'s
  older code paths that reference a payment gateway are not wired to any
  real provider.
