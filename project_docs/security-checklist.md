# Security checklist (P7a)

Pen-test checklist mapped to code, plus the secrets inventory. Status as of P7a (2026-11-28). "Owner" rows need a human; everything else is in the repo.

## 1. OWASP ASVS 4.0 Level 1 → where it's handled

| ASVS | Requirement | Where | Status |
|---|---|---|---|
| V1.4 | Access control enforced server-side, at a trusted layer | `apps/backend/src/api/middlewares.ts` (`authenticate` per actor; Medusa core guards `/admin`); handlers scope by `auth_context.actor_id` | ✅ swept by `integration-tests/http/security.spec.ts` |
| V2.1.1 | Passwords ≥ 8 chars | storefront `account-actions.ts`, vendor `auth-actions.ts` (`passwordShort`) | ✅ |
| V2.2.1 | Anti-automation on login / reset | `src/lib/rate-limit.ts` + middlewares: failed logins 10 / 15 min / IP, reset request 5 / h / IP | ✅ |
| V2.5 | Credential recovery | Medusa emailpass reset (P7b adds the UI + vendor invite tokens) | P7b |
| V3.2 | Session tokens: httpOnly, random, expire | Next apps: JWT in httpOnly cookie, 1 day (`session.ts`, vendor `auth-actions.ts`); admin: express-session in Redis, 10 h | ✅ |
| V3.4.1–3 | Cookie `Secure`, `HttpOnly`, `SameSite` | Next cookies: `httpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV=production` (incl. `ic_mode` since P7a). Admin cookie: `Secure` + `Lax` in prod; `COOKIE_SECURE=false` only for local http smoke | ✅ (`NEXT_LOCALE` from next-intl is a non-sensitive preference, not httpOnly) |
| V4.1.3 | Least privilege, deny by default | `/vendors/*` and customer `/store/*` routes need the actor; public store routes are an explicit allow-list in `security.spec.ts` (`STORE_PUBLIC`) | ✅ |
| V4.2.1 | IDOR: other tenants' ids | vendor A on vendor B's products / orders / quotes / shipping options / tiers → 404 (`security.spec.ts`); customers: `vendor-flow`, `b2b`, `b2c-checkout` isolation tests | ✅ |
| V4.3.1 | Admin interfaces need auth | Medusa admin session/bearer; `/admin/*` sweep: anon/customer/vendor → 401 | ✅ |
| V5.1 | Input validation | zod on every custom body/query (`lib/parse.ts`, `validators.ts`) | ✅ |
| V5.2 | Sanitize HTML | `sanitize-html` allow-list on vendor/imported product descriptions at render (`storefront/src/lib/html.ts`) | ✅ |
| V5.3.3 | Output encoding / XSS | React escaping; CSP (below) | ✅ |
| V5.3.4 | SQL injection | MikroORM / Medusa query graph only, no raw SQL from input | ✅ |
| V7.1 | No secrets/PII in logs | Audit `data` keeps ids/enums/numbers only (`lib/audit.ts` `scrub`) | ✅ |
| V7.2 | Log security events | `audit_event` table for admin money/KYC/plan/sales-org/chat actions; Medusa JSON http logs in prod | ✅ (vendor payout-detail changes: no such route yet, see §4) |
| V8.3 | Sensitive data not in URLs | guest tracking email in httpOnly cookie, not the query string | ✅ |
| V9.1 | TLS everywhere | HSTS (2 y, includeSubDomains) from both Next apps in prod; TLS termination = ops | Owner/ops |
| V10.3 | Dependencies without known vulns | `pnpm audit --prod`: 0 critical; 2 high justified in `api/p7-hardening.md` | ✅ |
| V12.1 | Upload limits | multer: KYC/proofs 10 MB PDF/PNG/JPEG/WebP, images 5 MB, CSV 5 MB; KYC/proof files private (`uploads/private`) | ✅ |
| V12.5 | Uploaded files not executed | local file provider serves `static/` as files; R2 private bucket before staging | Owner/ops |
| V13.1 | API: CORS allow-list | `STORE_CORS`, `ADMIN_CORS`, `AUTH_CORS`, `VENDOR_CORS` env | ✅ |
| V13.2.1 | Rate limiting on expensive/abusable APIs | guest order lookup + receipt 10 / h / IP; RFQ create 20 / h / customer; chat create 30 / h / actor | ✅ |
| V14.4 | Security headers | `packages/config/next-headers.js`: CSP (no `unsafe-eval` in prod), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'` + `X-Frame-Options: DENY`, HSTS | ✅ checked by `pnpm smoke:prod` |
| V14.5 | CSRF | Next server actions (Origin check); admin cookie `SameSite=Lax`; backend APIs take bearer tokens from the Next servers | ✅ |

Manual pen-test items still worth a human pass before go-live: CSP report-only run on staging with TalkJS live; upload fuzzing (polyglot PDFs) against KYC/proof endpoints; rate-limit bypass via spoofed `X-Forwarded-For` (the edge proxy must overwrite it).

## 2. Secrets inventory and rotation

| Secret | Where | Rotate by | Impact of rotation |
|---|---|---|---|
| `JWT_SECRET` | backend env | `openssl rand -hex 32` → env → restart | Signs everyone out (customer/vendor JWTs) |
| `COOKIE_SECRET` | backend env | same | Admin sessions end |
| `DATABASE_URL` password | backend env, Postgres | `ALTER ROLE … PASSWORD …` → env → restart | none |
| `REDIS_URL` (password if managed) | backend env | provider console → env → restart | Sessions + rate-limit counters reset |
| `MEILI_KEY` (master/admin) | backend env only | Meili: create new admin key, delete old → env | none |
| `MEILI_SEARCH_KEY` | storefront env (server-only) | Meili: new search key → env → restart storefront | none |
| `TALKJS_SECRET_KEY` | backend env only | TalkJS dashboard → roll secret → env; app id stays | Open chat tokens expire within 1 h |
| `RESEND_API_KEY` | backend env | Resend dashboard → new key → env, revoke old | none |
| Publishable API keys | storefront/vendor env (public by design) | Admin → Publishable keys → new → env → revoke old | none |
| Admin user passwords | Medusa users | admin UI | — |
| Business Central / Odoo creds (P6) | backend env | provider | — |

Rules: env files are gitignored; `.env.test` is the only committed one and holds no secrets. Secrets never go in `NEXT_PUBLIC_*`. Check before every push: `git log origin/main..main --name-only | grep -Ei '\.env|Old WP|migrate-wp/out'` prints nothing.

## 3. Owner actions

- [ ] **Confirm the old WordPress DB credentials are dead/rotated.** `Old WP Project/wp-config.php` (local, gitignored) holds the gosoor.com.eg MySQL credentials and salts. The site is offline since 2022, but the host/DB may still exist: change the DB password (or drop the DB/host), and confirm here with a date.
- [ ] Generate production `JWT_SECRET` / `COOKIE_SECRET` (`openssl rand -hex 32`), never reuse dev values.
- [ ] Before go-live, roll the TalkJS **test** app keys to the live app (`api/p5b-chat.md` §0).
- [ ] Edge proxy must overwrite `X-Forwarded-For` (rate limits key on its first hop) and terminate TLS.
- [ ] Never set `COOKIE_SECURE=false` outside a local machine.

## 4. Known gaps

- Vendor payout details: no route stores them yet, so nothing to audit. When one is added, call `audit(scope, { actor_type: "vendor", … })` from `lib/audit.ts` (or add it to `ADMIN_AUDIT`-style middleware for `/vendors/...`).
- CSP keeps `'unsafe-inline'` for scripts (Next bootstrap); nonces would force fully dynamic rendering.
- Audit log append-only is enforced at the API (no write routes); DB-level protection (revoke UPDATE/DELETE from the app role) is ops.
