import { readdirSync, readFileSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import seedDefaults from "../../src/scripts/seed-defaults"
import { VENDOR_MODULE } from "../../src/modules/vendor"
import { QUOTE_MODULE } from "../../src/modules/quote"

jest.setTimeout(300 * 1000)

// P7a §5 authorization sweep: every route file under /admin, /vendors, /store is enumerated from disk, so a new route
// is covered (or must be listed as public below) without touching this file.
const API = join(__dirname, "../../src/api")
type Route = { path: string; methods: string[] }
function routes(dir = API): Route[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return routes(p)
    if (e.name !== "route.ts") return []
    const methods = [...readFileSync(p, "utf8").matchAll(/export (?:async function|const) (GET|POST|PUT|DELETE)\b/g)].map((m) => m[1])
    return [{ path: "/" + relative(API, dir).split(sep).join("/"), methods }]
  })
}
const ALL = routes()
const under = (prefix: string) => ALL.filter((r) => r.path.startsWith(prefix))

// Store routes that are public on purpose (publishable key only).
const STORE_PUBLIC = [
  "/store/carts/[id]/vendor-groups", // cart id is the secret
  "/store/orders/guest-status", // display_id + email, rate-limited
  "/store/orders/guest-payment-proof",
  "/store/products/[id]/wholesale-tiers",
  "/store/products/wholesale-tiers",
  "/store/vendors/[handle]",
  "/store/vendors", // P7b: approved vendor handles for the sitemap
  // P8 content: published + due items only (drafts/scheduled → 404)
  "/store/content/pages/[slug]",
  "/store/content/posts",
  "/store/content/posts/[slug]",
  "/store/content/seo",
  "/store/content/sitemap",
]
const PASSWORD = "Passw0rd!"
const claims = (t: string) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString())
const fill = (path: string, ids: Record<string, string> = {}) =>
  path.replace(/\[(\w+)\]/g, (_, k) => ids[k] ?? (k === "action" ? "approve" : `x_${k}`))

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let pk: string
    let admin: string
    let customer: string
    const call = (method: string, url: string, headers: Record<string, string> = {}) =>
      api.request({ method, url, data: method === "GET" || method === "DELETE" ? undefined : {}, headers: { "x-publishable-api-key": pk, ...headers }, validateStatus: () => true })
    const bearer = (t: string) => ({ authorization: `Bearer ${t}` })

    async function vendor(name: string) {
      const email = `${name}@vendor.test`
      const reg = await api.post("/auth/vendor/emailpass/register", { email, password: PASSWORD })
      const v = (await api.post("/vendors", { name, country: "EG" }, { headers: bearer(reg.data.token) })).data.vendor
      await api.post(`/admin/vendors/${v.id}/approve`, {}, { headers: bearer(admin) })
      return { id: v.id as string, token: (await api.post("/auth/vendor/emailpass", { email, password: PASSWORD })).data.token as string }
    }

    beforeEach(async () => {
      const c = getContainer()
      await seedDefaults({ container: c, args: [] } as never)
      pk = (await c.resolve(Modules.API_KEY).listApiKeys({ type: "publishable" }))[0].token
      const reg = await api.post("/auth/user/emailpass/register", { email: "admin@test.com", password: PASSWORD })
      const user = await c.resolve(Modules.USER).createUsers({ email: "admin@test.com" })
      await c.resolve(Modules.AUTH).updateAuthIdentities({ id: claims(reg.data.token).auth_identity_id, app_metadata: { user_id: user.id } })
      admin = (await api.post("/auth/user/emailpass", { email: "admin@test.com", password: PASSWORD })).data.token
      const creg = await api.post("/auth/customer/emailpass/register", { email: "buyer@test.com", password: PASSWORD })
      await api.post("/store/customers", { email: "buyer@test.com" }, { headers: { "x-publishable-api-key": pk, ...bearer(creg.data.token) } })
      customer = (await api.post("/auth/customer/emailpass", { email: "buyer@test.com", password: PASSWORD })).data.token
    })

    it("enumerates the route tree", () => {
      expect(under("/admin/").length).toBeGreaterThan(40)
      expect(under("/vendors/").length).toBeGreaterThan(20)
      expect(under("/store/").length).toBeGreaterThan(15)
    })

    it("admin routes: anonymous, customer and vendor → 401", async () => {
      const v = await vendor("sweepa")
      const bad: string[] = []
      for (const r of under("/admin/"))
        for (const m of r.methods)
          for (const [who, h] of [["anon", {}], ["customer", bearer(customer)], ["vendor", bearer(v.token)]] as const) {
            const res = await call(m, fill(r.path), h)
            if (res.status !== 401) bad.push(`${who} ${m} ${r.path} → ${res.status}`)
          }
      expect(bad).toEqual([])
    })

    it("vendor routes: anonymous, customer and admin → 401", async () => {
      const bad: string[] = []
      for (const r of under("/vendors/"))
        for (const m of r.methods)
          for (const [who, h] of [["anon", {}], ["customer", bearer(customer)], ["admin", bearer(admin)]] as const) {
            const res = await call(m, fill(r.path), h)
            if (res.status !== 401) bad.push(`${who} ${m} ${r.path} → ${res.status}`)
          }
      expect(bad).toEqual([])
    })

    it("customer store routes: anonymous and vendor → 401", async () => {
      const v = await vendor("sweepb")
      const bad: string[] = []
      const priv = under("/store/").filter((r) => !STORE_PUBLIC.includes(r.path))
      expect(priv.length).toBeGreaterThan(10)
      for (const r of priv)
        for (const m of r.methods)
          for (const [who, h] of [["anon", {}], ["vendor", bearer(v.token)]] as const) {
            const res = await call(m, fill(r.path, { action: "accept" }), h)
            if (res.status !== 401) bad.push(`${who} ${m} ${r.path} → ${res.status}`)
          }
      expect(bad).toEqual([])
    })

    it("vendor A on vendor B's resource ids → 404", async () => {
      const c = getContainer()
      const a = await vendor("owna")
      const b = await vendor("ownb")
      const H = (t: string) => ({ headers: bearer(t) })
      const product = (
        await api.post(
          "/vendors/products",
          { title: "B pipe", options: [{ title: "D", values: ["D"] }], variants: [{ title: "D", options: { D: "D" }, prices: [{ currency_code: "usd", amount: 10 }] }] },
          H(b.token),
        )
      ).data.product
      const so = (await api.get("/vendors/shipping-options", H(b.token))).data.shipping_options?.[0]
      const order = await c.resolve(Modules.ORDER).createOrders({ currency_code: "usd", email: "b@order.test", items: [] })
      await c.resolve(ContainerRegistrationKeys.LINK).create({ [VENDOR_MODULE]: { vendor_id: b.id }, [Modules.ORDER]: { order_id: order.id }, data: { status: "pending" } })
      const quote = await c.resolve(QUOTE_MODULE).createQuotes({ rfq_id: "rfq_x", company_id: "comp_x", requester_id: "mem_x", customer_id: "cus_x", vendor_id: b.id })

      // Sanity: B sees its own ones.
      expect((await call("GET", `/vendors/products/${product.id}`, bearer(b.token))).status).toBe(200)
      expect((await call("GET", `/vendors/orders/${order.id}`, bearer(b.token))).status).toBe(200)
      expect((await call("GET", `/vendors/quotes/${quote.id}`, bearer(b.token))).status).toBe(200)

      const idFor: Record<string, string> = { products: product.id, orders: order.id, quotes: quote.id, "shipping-options": so?.id ?? "so_missing" }
      const actionFor: Record<string, string> = { orders: "cancel", quotes: "reject" }
      const bad: string[] = []
      const scoped = under("/vendors/").filter((r) => r.path.includes("[id]"))
      expect(scoped.map((r) => r.path.split("/")[2]).sort()).toEqual(expect.arrayContaining(Object.keys(idFor)))
      for (const r of scoped) {
        const family = r.path.split("/")[2]
        if (!idFor[family]) bad.push(`no fixture for ${r.path}`)
        for (const m of r.methods) {
          const res = await call(m, fill(r.path, { id: idFor[family], action: actionFor[family] ?? "x" }), bearer(a.token))
          if (res.status !== 404) bad.push(`${m} ${r.path} → ${res.status}`)
        }
      }
      expect(bad).toEqual([])
      // Nothing changed for B.
      expect((await call("GET", `/vendors/products/${product.id}`, bearer(b.token))).data.product.title).toBe("B pipe")
    })
  },
})
