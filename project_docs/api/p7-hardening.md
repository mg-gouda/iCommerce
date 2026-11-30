# P7 Hardening and launch prep (code part)

The owner side stays out of scope here: hosting/deploy, DNS cutover, UAT with pilot vendors, and the go-live of TalkJS/BC/Odoo. This doc covers what code can make ready. Two slices run in parallel.

## P7a Security and production readiness

1. **Next.js advisories.** Bump `next` + `eslint-config-next` in all apps/packages to the latest 16.4.x patch (≥16.4.1; GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr, GHSA-p3m5-59mp-jv5r). `pnpm audit --prod` must show no critical or high advisories, or each remaining one is justified in this doc.
2. **Production backend build.**
   - Custom admin pages (Companies, Invoices, Vendors, RFQs, Sales org, Reports, Conversations, …) must load under `medusa build` + `medusa start` from `.medusa/server`.
   - The admin login must work over plain http when `NODE_ENV=production` is set for local smoke runs. Use a `COOKIE_SECURE` env (default true in prod) instead of relying on `NODE_ENV`.
   - Add a `pnpm smoke:prod` script that builds, starts and curls the key pages.
3. **Rate limiting in Redis.** Replace the in-memory limiter (`src/lib/rate-limit.ts`) with a Redis fixed-window limiter, with the same keys and limits. Fall back to in-memory when `REDIS_URL` is unset (tests/dev).
   - Extend it to the auth endpoints (customer/vendor/admin login, password reset request, RFQ create, chat conversation create).
   - Over limit → 429 `{ type: "rate_limited" }` with `Retry-After`.
4. **Audit log.**
   - Table `audit_event`: `{ id, actor_type: admin|vendor|customer|system, actor_id, action, resource_type, resource_id, data (jsonb, no secrets/PII beyond ids), ip, created_at }`.
   - Write it for admin mutations: vendor verify/reject/suspend, company KYC decisions, fee/commission/plan changes, payout batches, invoice mark-paid, transfer confirm, sales-org changes, chat join. Also write it for vendor payout-detail changes.
   - Admin route `GET /admin/audit-events` (filters actor/resource/action/date, paginated) and an admin "Audit log" page.
   - The audit log is append-only: no update/delete routes.
5. **Authorization sweep.** Add one integration suite, `security.spec.ts`, that enumerates every `/vendors/*`, `/store/*` customer and `/admin/*` route (from the route files) and asserts:
   - unauthenticated → 401
   - wrong actor type → 401/403
   - vendor A on vendor B's resource ids → 404

   Fix anything that fails.
6. **HTTP hardening (storefront + vendor).**
   - Security headers via `next.config`: CSP (allow self, Meili, TalkJS, backend, image hosts; no `unsafe-eval` in prod), `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `frame-ancestors 'none'` (except TalkJS needs), HSTS in prod.
   - Cookies: httpOnly, `SameSite=Lax`, `Secure` in prod; verify all existing ones.
7. **`project_docs/security-checklist.md`.**
   - A pen-test checklist (OWASP ASVS L1 items mapped to where they're handled).
   - A secrets inventory and rotation steps (JWT/COOKIE secrets, TalkJS, Resend, Meili, DB). It must record that the **old WP DB credentials are dead/rotated**: the owner has to confirm this, and the doc lists it as an owner action.

### P7a as built (deviations and notes)

- **Next:** 16.4.6 (+ `eslint-config-next`). `pnpm audit --prod`: 0 critical, 2 high, both `@graphql-tools/utils@10.11.0` (GHSA-7mx3-vvmw-hjmv, GHSA-c4qx-w738-7hr3: prototype pollution in `mergeDeep`/`mergeIncrementalResult`). **Justified:** it only reaches us via `@medusajs/cli → @medusajs/utils → @graphql-codegen/core`, i.e. build-time type generation on our own schema; no request data reaches it. The fix is a major (12.x) that codegen 10.x doesn't support → revisit with the next Medusa bump. Other highs are fixed by `multer@2.5.0` and patch-level `pnpm.overrides` (lodash, body-parser, follow-redirects, zod) in `pnpm-workspace.yaml`.
- **Admin pages "404" in prod:** the pages were always in the bundle; the admin session cookie was `Secure` over http, so login never stuck. `COOKIE_SECURE=false` (→ `projectConfig.cookieOptions.secure`) fixes local http runs; unset = Medusa default (Secure in production). `pnpm smoke:prod` = `tools/smoke-prod.sh` (ports via `BACKEND_PORT`/`STOREFRONT_PORT`/`VENDOR_PORT`, `SKIP_BUILD=1`, optional `ADMIN_EMAIL`/`ADMIN_PASSWORD` for the cookie check). It also checks the security headers and that every custom admin route is in the admin bundle.
- **Limiter API (P7b):** same names/arguments, but `limited(keys)` and `hit(keys)` now return **Promises** (Redis) → `await` them. Optional 2nd arg `{ max, window }`. New: `retryAfter(keys)` (seconds, 0 = free), `tooMany(res, wait)` (429 + Retry-After), `rateLimit(name, { max, window, key, failuresOnly })` route middleware, `clientIp(req)`, `actorKey(req)`. Guest order routes now answer `type: "rate_limited"` (was `too_many_requests`; the storefront only reads the status).
- **Limits:** failed logins (any actor, `POST /auth/:actor/emailpass`) 10 / 15 min / IP, **failures only** so a right password never locks anyone out and shared offices aren't punished; reset request (`POST /auth/:actor/emailpass/reset-password`) 5 / h / IP; RFQ create 20 / h / customer; chat conversation create (store + vendor) 30 / h / actor; guest lookups unchanged (10 / h / IP). Both Next apps forward the user's IP (`X-Forwarded-For`) on login and show `tooManyLogins` (EN/AR) on 429. Redis keys `rl:<name>:<key>`; memory store when `REDIS_URL` is unset. The Redis-store test runs when `REDIS_TEST_URL` is set (`.env.test`: this machine's 6389/7; CI: redis service).
- **Audit:** `audit` module, `lib/audit.ts`. Admin mutations are logged by route middleware after a 2xx (table `ADMIN_AUDIT`: vendor/company actions, company payment mode, fee tiers, commission rules, plans, vendor subscriptions + mark-paid, payout batches + mark-paid, invoice mark-paid, confirm transfer, vendor-order refund, sales-org branches/reps/assignments, chat join). `data` = request body scrubbed to ids/enums/numbers/booleans (no free text, names, notes, emails, bank fields). **Vendor payout-detail changes: no route stores payout details yet**, so nothing is logged; use `audit()` when that route lands. `GET /admin/audit-events?actor_type&actor_id&action&resource_type&resource_id&from&to&limit&offset`, newest first. No write routes.
- **Sweep:** `security.spec.ts` reads the route files; public store routes are an explicit allow-list. One fix: `PUT /vendors/products/:id/wholesale-tiers` validated the body before ownership (400 vs 404) → ownership first.
- **Headers:** `packages/config/next-headers.js`, used by both `next.config.ts`. Meili is not in the CSP (search runs server-side). `img-src` allows `https:` (sanitized vendor descriptions may embed external images). `script-src` keeps `'unsafe-inline'` (Next bootstrap; nonces would make every page dynamic), no `'unsafe-eval'` in prod. HSTS 2 y + includeSubDomains, no `preload` (owner decision). `ic_mode` cookie is now httpOnly + Secure in prod.

## P7b Performance, SEO and vendor onboarding

1. **SEO (storefront).**
   - `sitemap.xml` (index → products, categories, vendors, static pages; EN + AR alternates, paginated ≤ 50k URLs per file, generated from Medusa at request time with caching) and `robots.txt` (disallow account/cart/checkout/api).
   - Per-page `generateMetadata`: title/description, canonical, `hreflang` en/ar + x-default, OpenGraph/Twitter cards with the product image.
   - JSON-LD: `Organization` + `WebSite` (with `SearchAction`) site-wide; `Product` + `Offer` (price, currency, availability, seller) on the product page; `BreadcrumbList` on product/category.
   - `noindex` on search results with filters, empty categories and account pages.
2. **Performance.**
   - Lighthouse mobile (simulated 4G) ≥ 90 Performance, ≥ 95 Accessibility, ≥ 95 Best Practices, 100 SEO on the home, search, category and product pages (EN + AR), against a production build.
   - Fix what blocks this: `next/image` sizes/priority on LCP images, font loading (`next/font`, Arabic subset), JS on non-interactive pages, cache headers on Medusa store GETs where safe.
   - Record the scores in `project_docs/perf.md`. The image CDN is ops (R2 + CDN at deploy); just make `next/image` loader config env-driven.
3. **Vendor re-onboarding (imported vendors have no password).**
   - Admin "Send invite" (single + bulk for all imported vendors without a login) → an EN/AR email with a one-time set-password link: token valid 7 days, single use, stored hashed.
   - Vendor portal `/[locale]/set-password?token=` uses the glass login style (compact glass card, black abstract backdrop, blur 10px). It sets the password and signs in.
   - Also "Forgot password" for vendors and customers: the same token flow, valid 1 h, with rate limiting (that is P7a's limiter, so use the existing one and P7a will swap the store).
   - An admin column shows invite status: never sent / sent at / accepted at.
4. **Vendor onboarding checklist** on the vendor dashboard until done: profile complete, logo, payout details, first product, shipping option set. It's dismissible per vendor and in EN + AR.

### P7b API (as built)

| Route | Auth | Body → response |
|---|---|---|
| `POST /admin/vendors/:id/invite` | admin | `{ locale? }` → `{ invite: { email, sent_at } }`. Emails the owner (first `owner` user). Re-send allowed. |
| `POST /admin/vendors/invite` | admin | `{ locale? }` → `{ sent, skipped }`. Imported vendors (`legacy_id` set) whose owner has no emailpass login; skips owners invited < 7 days ago. |
| `GET /admin/vendors` | admin | each vendor + `invite: { sent_at, accepted_at, has_login }` |
| `POST /password/forgot` | public | `{ actor_type: vendor\|customer, email, locale? }` → **204** always (no enumeration). Rate limit: P7a `resetLimit` ("reset" bucket shared with `/auth/:actor/emailpass/reset-password`, 5/h per IP) → 429 `{ type: "rate_limited" }` + `Retry-After`. |
| `POST /password/reset` | public | `{ token, password (≥ 8) }` → `{ email, actor_type }`; bad/used/expired → 400 "This link is invalid or has expired." Caller then signs in via `/auth/{actor}/emailpass`. |
| `GET /vendors/me/onboarding` | vendor | `{ dismissed, steps: { profile, logo, payout, product, shipping } \| null }` |
| `POST /vendors/me/onboarding` | vendor | dismisses (sets `vendor.onboarding_dismissed_at`) |
| `GET /store/vendors` | publishable key | `{ vendors: [{ id, handle, updated_at }], count }`, approved only (sitemap) |

- Tokens: `password_token { token_hash (sha256), actor_type, email, purpose: invite\|reset, expires_at, used_at }` in the vendor module. 32 random bytes, base64url, only in the emailed link `…/{locale}/set-password?token=`. Burned with one `UPDATE … WHERE used_at IS NULL`. The stored notification row drops `data.url`.
- A reset sets the password on the shared emailpass identity (or creates it: imported vendors have none) and links `app_metadata.{actor}_id`.
- Links: vendor → `VENDOR_PORTAL_URL`, customer → `STOREFRONT_URL`, both `/{locale}/set-password`. Forgot-password pages: `/{locale}/forgot-password` on both apps.
- **Deviation: payout details.** No payout-detail field existed, so P7b adds `vendor.payout_details` (free text, ≤ 2000, set via `POST /vendors/me`, shown in admin vendor detail, never in store responses). P7a's audit event for "vendor payout-detail changes" should hook `POST /vendors/me` when `payout_details` changes.
- Profile step = description + phone + city + country all set.
- Cache: anonymous (`no authorization`, `no cookie`) `GET /store/products*`, `/store/product-categories*`, `/store/vendors/*` → `Cache-Control: public, max-age=60, stale-while-revalidate=300`.

## Tests
- Integration:
  - rate limiter (429 + Retry-After; Redis and memory backends)
  - audit events written for each listed admin action
  - the security sweep
  - invite/reset tokens: expiry, single use, hashed at rest, rate limit
  - the sitemap contains a product with both language alternates
- Playwright EN + AR at 390 and 1280: set-password page, onboarding checklist, and the product page's JSON-LD validates as JSON with the expected `@type`s.
