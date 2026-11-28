import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import seedDefaults from "../../src/scripts/seed-defaults"
import { AUDIT_MODULE } from "../../src/modules/audit"
import type AuditModuleService from "../../src/modules/audit/service"
import { COMPANY_MODULE } from "../../src/modules/company"

jest.setTimeout(300 * 1000)

const PASSWORD = "Passw0rd!"
const claims = (t: string) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString())
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// Redis backend of the limiter (memory backend is what the HTTP suite below runs on: .env.test has no REDIS_URL).
describe("rate limiter: Redis store", () => {
  const url = process.env.REDIS_TEST_URL
  ;(url ? it : it.skip)("fixed window, shared counter, Retry-After from the key TTL", async () => {
    let rl: typeof import("../../src/lib/rate-limit") | undefined
    const prev = process.env.REDIS_URL
    process.env.REDIS_URL = url
    jest.isolateModules(() => (rl = require("../../src/lib/rate-limit"))) // eslint-disable-line @typescript-eslint/no-require-imports
    process.env.REDIS_URL = prev
    const keys = [`test:${Date.now()}:${Math.random()}`]
    for (let i = 0; i < 3; i++) {
      expect(await rl!.limited(keys, { max: 3 })).toBe(false)
      await rl!.hit(keys, { window: 5000 })
    }
    expect(await rl!.limited(keys, { max: 3 })).toBe(true)
    const wait = await rl!.retryAfter(keys, { max: 3 })
    expect(wait).toBeGreaterThanOrEqual(1)
    expect(wait).toBeLessThanOrEqual(5)
    expect(await rl!.limited(keys, { max: 4 })).toBe(false)
  })
})

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let pk: string
    let admin: string
    let adminId: string
    const H = (token?: string, ip?: string) => ({
      headers: { "x-publishable-api-key": pk, ...(token && { authorization: `Bearer ${token}` }), ...(ip && { "x-forwarded-for": ip }) },
    })
    const raw = (method: "get" | "post", url: string, body?: unknown, ip?: string, token?: string) =>
      api.request({ method, url, data: body, ...H(token, ip), validateStatus: () => true })
    const events = async (q = "") => (await api.get(`/admin/audit-events?limit=100${q}`, H(admin))).data

    beforeEach(async () => {
      const c = getContainer()
      await seedDefaults({ container: c, args: [] } as never)
      pk = (await c.resolve(Modules.API_KEY).listApiKeys({ type: "publishable" }))[0].token
      const reg = await api.post("/auth/user/emailpass/register", { email: "admin@test.com", password: PASSWORD })
      const user = await c.resolve(Modules.USER).createUsers({ email: "admin@test.com" })
      adminId = user.id
      await c.resolve(Modules.AUTH).updateAuthIdentities({ id: claims(reg.data.token).auth_identity_id, app_metadata: { user_id: user.id } })
      admin = (await api.post("/auth/user/emailpass", { email: "admin@test.com", password: PASSWORD })).data.token
    })

    it("login: failed attempts per IP → 429 rate_limited + Retry-After; successes don't count", async () => {
      const login = (password: string, ip: string) => raw("post", "/auth/user/emailpass", { email: "admin@test.com", password }, ip)
      for (let i = 0; i < 12; i++) expect((await login(PASSWORD, "10.7.0.2")).status).toBe(200)
      for (let i = 0; i < 10; i++) expect((await login("wrong", "10.7.0.1")).status).toBe(401)
      const blocked = await login(PASSWORD, "10.7.0.1")
      expect(blocked.status).toBe(429)
      expect(blocked.data).toMatchObject({ type: "rate_limited" })
      expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0)
      // Other IPs and other actor types' login routes share the IP bucket only.
      expect((await login(PASSWORD, "10.7.0.3")).status).toBe(200)
      expect((await raw("post", "/auth/vendor/emailpass", { email: "x@y.z", password: "x" }, "10.7.0.1")).status).toBe(429)
    })

    it("password reset request + RFQ create + guest lookup are limited", async () => {
      const reset = () => raw("post", "/auth/customer/emailpass/reset-password", { identifier: "nobody@test.com" }, "10.7.1.1")
      for (let i = 0; i < 5; i++) expect((await reset()).status).toBeLessThan(400)
      expect((await reset()).status).toBe(429)

      const creg = await api.post("/auth/customer/emailpass/register", { email: "rfq@test.com", password: PASSWORD })
      await api.post("/store/customers", { email: "rfq@test.com" }, H(creg.data.token))
      const cust = (await api.post("/auth/customer/emailpass", { email: "rfq@test.com", password: PASSWORD })).data.token
      // Not a company member → 4xx, but every create attempt counts (per customer).
      for (let i = 0; i < 20; i++) expect((await raw("post", "/store/quotes", { items: [] }, undefined, cust)).status).not.toBe(429)
      const r = await raw("post", "/store/quotes", { items: [] }, undefined, cust)
      expect(r.status).toBe(429)
      expect(r.headers["retry-after"]).toBeDefined()

      for (let i = 0; i < 10; i++) expect((await raw("get", "/store/orders/guest-status?display_id=999&email=a@b.c", undefined, "10.7.2.2")).status).toBe(404)
      const g = await raw("get", "/store/orders/guest-status?display_id=999&email=a@b.c", undefined, "10.7.2.2")
      expect(g.status).toBe(429)
      expect(g.data.type).toBe("rate_limited")
      expect(g.headers["retry-after"]).toBeDefined()
    })

    it("audit: admin mutations append events (ids/enums/numbers only); failures and reads don't; append-only", async () => {
      const c = getContainer()
      const reg = await api.post("/auth/vendor/emailpass/register", { email: "aud@vendor.test", password: PASSWORD })
      const vendor = (await api.post("/vendors", { name: "Aud", country: "EG" }, H(reg.data.token))).data.vendor
      await api.post(`/admin/vendors/${vendor.id}/approve`, { note: "looks fine, call +20 100" }, H(admin, "10.9.9.9"))
      await api.post(`/admin/vendors/${vendor.id}/suspend`, {}, H(admin))
      const company = await c.resolve(COMPANY_MODULE).createCompanies({ name: "Aud Co", handle: "aud-co", country: "EG" })
      await api.post(`/admin/companies/${company.id}/verify`, {}, H(admin))
      const tiers = (await api.get("/admin/fee-tiers", H(admin))).data.fee_tiers
      await api.post(`/admin/fee-tiers/${tiers[0].id}`, { percent: 5 }, H(admin))
      const created = (await api.post("/admin/fee-tiers", { channel: "b2c", basis: "order_total", min_amount: 500, percent: 1, label_en: "x", label_ar: "x" }, H(admin))).data.fee_tier
      await api.delete(`/admin/fee-tiers/${created.id}`, H(admin))
      const rule = (await api.post("/admin/commission-rules", { scope: "vendor", scope_id: vendor.id, channel: "all", percent: 7 }, H(admin))).data.commission_rule
      const plan = (await api.get("/admin/plans", H(admin))).data.plans[0]
      await api.post(`/admin/plans/${plan.id}`, { product_limit: 77 }, H(admin))
      const branch = (await api.post("/admin/sales-org/branches", { code: "CAI", name: "Cairo" }, H(admin))).data.branch
      await api.delete(`/admin/sales-org/branches/${branch.id}`, H(admin))
      // Failed mutation (404) and reads: nothing written.
      await expect(api.post(`/admin/vendors/nope/approve`, {}, H(admin))).rejects.toMatchObject({ response: { status: 404 } })
      await api.get("/admin/vendors", H(admin))

      const { audit_events: all, count } = await events()
      const got = all.map((e: Row) => `${e.action} ${e.resource_type} ${e.resource_id}`)
      expect(got).toEqual(
        expect.arrayContaining([
          `vendor.approve vendor ${vendor.id}`,
          `vendor.suspend vendor ${vendor.id}`,
          `company.verify company ${company.id}`,
          `fee_tier.update fee_tier ${tiers[0].id}`,
          `fee_tier.create fee_tier ${created.id}`,
          `fee_tier.delete fee_tier ${created.id}`,
          `commission_rule.create commission_rule ${rule.id}`,
          `plan.update plan ${plan.id}`,
          `sales_branch.create sales_branch ${branch.id}`,
          `sales_branch.delete sales_branch ${branch.id}`,
        ]),
      )
      expect(count).toBe(10)
      const approve = all.find((e: Row) => e.action === "vendor.approve")
      expect(approve).toMatchObject({ actor_type: "admin", actor_id: adminId, ip: "10.9.9.9" })
      expect(JSON.stringify(approve.data)).not.toContain("+20") // free-text note never logged
      expect(all.find((e: Row) => e.action === "fee_tier.update").data).toMatchObject({ percent: 5 })
      expect(JSON.stringify(all.find((e: Row) => e.action === "sales_branch.create").data)).not.toContain("Cairo")

      // Filters + pagination.
      expect((await events(`&resource_id=${vendor.id}`)).count).toBe(2)
      const page = (await api.get("/admin/audit-events?limit=2&offset=0&action=fee_tier.delete", H(admin))).data
      expect(page).toMatchObject({ count: 1, limit: 2, offset: 0 })
      expect((await events(`&from=2999-01-01`)).count).toBe(0)
      expect((await events(`&actor_type=vendor`)).count).toBe(0)

      // Append-only: no write routes; the service rows are untouched by the API.
      for (const m of ["post", "delete"] as const) {
        expect((await api.request({ method: m, url: `/admin/audit-events/${approve.id}`, ...H(admin), validateStatus: () => true })).status).toBe(404)
      }
      expect((await api.request({ method: "post", url: "/admin/audit-events", data: {}, ...H(admin), validateStatus: () => true })).status).toBe(404)
      expect(await c.resolve<AuditModuleService>(AUDIT_MODULE).listAuditEvents({ id: approve.id })).toHaveLength(1)
    })
  },
})
