# P6 ERP sync: Business Central + Odoo

This follows architecture §ERP and decision 2. The platform books its own side (customers, vendors, products, quotes, orders including the fee and commission) into **its own** BC and Odoo. Commerce never blocks on the ERP.

**Status:** built and tested against **local stub servers** that mimic BC API v2.0 and Odoo JSON-RPC. Live verification waits on the owner's sandbox credentials (a BC sandbox tenant + Entra app registration, and an Odoo staging DB + API key). The roadmap's "done when" item (M5: 50 staging orders in both, replay-safe) runs once those exist.

## 1. Module `erp_sync`
```
ErpConnection { id, type: "business_central"|"odoo", name, enabled: false, entities: { customer, vendor, product, quote, order: bool },
                config: { …non-secret… }, secret_enc (AES-256-GCM, key from ERP_SECRET_KEY), created_at, updated_at }
   BC config:   { tenant_id, environment ("sandbox"), company_id, base_url (default https://api.businesscentral.dynamics.com),
                  token_url (default https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token), client_id,
                  fee_item_no, commission_item_no }                      secret: { client_secret }
   Odoo config: { url, db, username, fee_product_id, commission_product_id }   secret: { api_key }
ErpOutbox     { id, event, entity_type, entity_id, connection_id, status: pending|processing|done|failed|dead, attempts, next_attempt_at,
                last_error | null, created_at, updated_at }        unique (connection_id, entity_type, entity_id, event) while pending
ErpLink       { id, connection_id, entity_type, local_id, external_id, hash, last_synced_at }   unique (connection_id, entity_type, local_id)
```
- Secrets are never returned by any route; admin sees `has_secret: true`. Without `ERP_SECRET_KEY`, connections can't be saved (400) and the worker skips.
- **Fee and commission accounts:** until finance agrees a mapping, the fee and commission go in as lines using the configured `fee_item_no`/`commission_item_no` (BC) or `fee_product_id`/`commission_product_id` (Odoo). The mapping doc is an owner/finance action.

## 2. Flow
- **Events → outbox:** these subscribers write outbox rows, one per enabled connection that has the entity toggled on:
  - `company.verified` / `customer.created` (B2B companies + B2C customers that order) → customer
  - `vendor.approved` → vendor
  - `product.created|updated` (published only) → product
  - `quote.accepted` → quote
  - `order.placed` (parent order) → order
  - `payout.paid` → no-op for now (`// ponytail:` v2)

  ponytail: these are written right after the event, not in the same DB transaction. The nightly `erp-reconcile` job enqueues anything missing a link, so nothing is lost.
- **Worker:** a scheduled job (every minute, or a BullMQ queue if Redis exists, whichever fits the codebase) claims due rows with `FOR UPDATE SKIP LOCKED`, max 50 per tick.
  - **Dependencies:** before pushing an order, it ensures the customer, vendor(s) and products have links (and pushes them inline if not).
- **Idempotency:**
  - The payload hash equals the link hash → skip, mark done.
  - An existing link → update (PATCH / `write`), never create a duplicate.
  - A create retried after a timeout first searches the ERP by our reference (BC `externalDocumentNumber` / Odoo `client_order_ref` / partner `ref` = local id), and links instead of creating.
- **Retries:** backoff of 1 m, 5 m, 30 m, 2 h, 12 h. After 5 failures → `dead`.
  - 4xx validation errors (except 401/408/429) → `dead` immediately with the ERP message.
  - 401 → refresh the token once, then retry.

## 3. Adapters (one interface, two implementations)
```ts
interface ErpAdapter { test(): Promise<{ ok: boolean; message?: string }>
  upsertCustomer(c, link?) / upsertVendor(v, link?) / upsertProduct(p, link?) / pushQuote(q, links) / pushOrder(o, links) → { external_id } }
```
- **BC:**
  - OAuth2 client credentials, with the token cached until 60 s before expiry.
  - Endpoints: `/v2.0/{tenant}/{env}/api/v2.0/companies({company})/customers|vendors|items|salesQuotes|salesOrders` with `salesOrderLines`.
  - Updates use PATCH with an `If-Match` etag.
  - Order lines are the products plus the fee line and commission line.
- **Odoo:**
  - JSON-RPC `/jsonrpc` `execute_kw` with the API key.
  - Models: `res.partner` (`is_company`, `supplier_rank`/`customer_rank`), `product.product`, and `sale.order` with `order_line`.
  - Quote → draft `sale.order`; order → confirmed `sale.order` (`action_confirm`). The `account.move` invoice is created by Odoo's flow and is out of scope for v1 (`// ponytail:`).
- **Money:** USD; 2-decimal amounts; decimal quantities passed through as-is.

## 4. Admin
- **Routes:**
  - `GET/POST /admin/erp/connections`, `POST/DELETE /admin/erp/connections/:id`, `POST /admin/erp/connections/:id/test`
  - `GET /admin/erp/outbox` (filters status/connection/entity; paginated), `POST /admin/erp/outbox/:id/retry`, `POST /admin/erp/outbox/retry-dead` (by connection)
  - `GET /admin/erp/links?entity_type=&local_id=`
  - All of them are audited (P7a), ids only.
- **"ERP Sync" admin page:**
  - connections (form, enable toggle, entity toggles, "Test connection")
  - an outbox table in the inline-expand pattern, with error detail, payload preview (no secrets) and retry
  - counts by status
- **Sync status:** the order, company and vendor detail screens show the ERP sync state (linked id or last error), small and inline.

## 5. Stubs + tests
- `apps/backend/integration-tests/stubs/{bc,odoo}-stub.ts` are tiny HTTP servers that implement the used endpoints in memory. They record calls and can inject faults: 500, timeout after a successful create, 401 expiry, 400 validation.
- **`p6-erp.spec.ts`:**
  - Mixed orders flow end to end into both stubs. Lines include the fee + commission, and dependencies are created first.
  - A replay (re-enqueue everything + re-run the worker) creates **zero** duplicates in either stub.
  - A timeout after create links via reference search instead of creating a duplicate.
  - Backoff and dead-letter work, and retry from admin works.
  - Secrets are encrypted at rest and never appear in any response or audit row.
  - Admin-only routes (the P7a sweep covers the new routes).
- Live smoke: `pnpm erp:smoke <connection-id>` runs test() and pushes one test customer. It is documented for when credentials arrive.
