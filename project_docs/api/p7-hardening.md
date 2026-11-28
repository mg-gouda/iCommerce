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
| `POST /password/forgot` | public | `{ actor_type: vendor\|customer, email, locale? }` → **204** always (no enumeration). Limiter keys `pw:ip:<ip>` + `pw:email:<email>` (existing `rate-limit.ts`, 10/h) → 429 `{ type: "rate_limited" }` + `Retry-After: 3600`. |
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
