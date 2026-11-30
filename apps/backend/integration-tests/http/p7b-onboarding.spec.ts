import { mkdtempSync, readdirSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { sha256 } from "../../src/lib/password-tokens"
import { VENDOR_MODULE } from "../../src/modules/vendor"
import type VendorModuleService from "../../src/modules/vendor/service"

jest.setTimeout(180 * 1000)

const EMAILS = mkdtempSync(join(tmpdir(), "icommerce-emails-"))
process.env.EMAILS_DIR = EMAILS
process.env.VENDOR_PORTAL_URL = "http://vendor.test"
process.env.STOREFRONT_URL = "http://shop.test"

const PASSWORD = "Passw0rd!"
const NEW_PASSWORD = "N3w-passw0rd"
const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } })
const claims = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString())
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Waits for the newest email of `template` to `to`, returns the raw token from its link. */
async function linkToken(template: string, to: string, skip = 0) {
  for (let i = 0; i < 50; i++) {
    const files = readdirSync(EMAILS).filter((f) => f.includes(template) && f.includes(to)).sort()
    if (files.length > skip) {
      const html = readFileSync(join(EMAILS, files[files.length - 1]), "utf8")
      return { html, token: /set-password\?token=([\w-]+)/.exec(html)![1] }
    }
    await sleep(100)
  }
  throw new Error(`no ${template} email to ${to}`)
}
const count = (template: string, to: string) => readdirSync(EMAILS).filter((f) => f.includes(template) && f.includes(to)).length

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let admin: string
    const vendors = () => getContainer().resolve<VendorModuleService>(VENDOR_MODULE)

    beforeEach(async () => {
      const email = "admin@test.com"
      const reg = await api.post("/auth/user/emailpass/register", { email, password: PASSWORD })
      const user = await getContainer().resolve(Modules.USER).createUsers({ email })
      await getContainer().resolve(Modules.AUTH).updateAuthIdentities({ id: claims(reg.data.token).auth_identity_id, app_metadata: { user_id: user.id } })
      admin = (await api.post("/auth/user/emailpass", { email, password: PASSWORD })).data.token
    })

    // Same shape the WP import leaves behind: vendor with legacy_id + owner user, no auth identity.
    async function importedVendor(handle: string) {
      const v = await vendors().createVendors({ name: handle, handle, status: "approved", legacy_id: `wp-${handle}` })
      const email = `${handle}@wp.test`
      await vendors().createVendorUsers({ email, role: "owner", vendor_id: v.id })
      return { id: v.id, email }
    }
    const inviteOf = async (id: string) =>
      (await api.get("/admin/vendors?limit=100", bearer(admin))).data.vendors.find((v: { id: string }) => v.id === id).invite

    it("invite: hashed at rest, single use, sets password + links vendor, admin status column", async () => {
      const v = await importedVendor("oldmill")
      expect(await inviteOf(v.id)).toEqual({ sent_at: null, accepted_at: null, has_login: false })

      await expect(api.post(`/admin/vendors/${v.id}/invite`, {})).rejects.toMatchObject({ response: { status: 401 } })
      const sent = await api.post(`/admin/vendors/${v.id}/invite`, { locale: "ar" }, bearer(admin))
      expect(sent.data.invite.email).toBe(v.email)
      const { html, token } = await linkToken("vendor-invite", v.email)
      expect(html).toContain(`http://vendor.test/ar/set-password?token=${token}`)
      expect(html).toContain('dir="rtl"')

      // At rest: only the sha256; the raw token is nowhere in the token row or the stored notification.
      const [row] = await vendors().listPasswordTokens({ email: v.email })
      expect(row.token_hash).toBe(sha256(token))
      expect(JSON.stringify(row)).not.toContain(token)
      const notes = await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ to: v.email })
      expect(JSON.stringify(notes)).not.toContain(token)
      expect(+new Date(row.expires_at) - Date.now()).toBeGreaterThan(6.9 * 24 * 3600_000)
      expect((await inviteOf(v.id)).sent_at).toBeTruthy()

      await expect(api.post("/password/reset", { token, password: "short" })).rejects.toMatchObject({ response: { status: 400 } })
      const done = await api.post("/password/reset", { token, password: NEW_PASSWORD })
      expect(done.data).toEqual({ email: v.email, actor_type: "vendor" })
      const login = await api.post("/auth/vendor/emailpass", { email: v.email, password: NEW_PASSWORD })
      const me = await api.get("/vendors/me", bearer(login.data.token))
      expect(me.data.vendor.id).toBe(v.id)

      // Single use.
      await expect(api.post("/password/reset", { token, password: "Another-pass1" })).rejects.toMatchObject({ response: { status: 400 } })
      expect(await inviteOf(v.id)).toMatchObject({ has_login: true, accepted_at: expect.any(String) })
    })

    it("bulk invite: imported owners without a login, once per week", async () => {
      const a = await importedVendor("alpha")
      const b = await importedVendor("beta")
      // b already has a login → skipped.
      await getContainer().resolve(Modules.AUTH).register("emailpass", { body: { email: b.email, password: PASSWORD } })
      const first = await api.post("/admin/vendors/invite", {}, bearer(admin))
      expect(first.data).toEqual({ sent: 1, skipped: 1 })
      await linkToken("vendor-invite", a.email)
      const again = await api.post("/admin/vendors/invite", {}, bearer(admin))
      expect(again.data).toEqual({ sent: 0, skipped: 2 })
    })

    it("expired token is refused", async () => {
      const v = await importedVendor("late")
      await api.post(`/admin/vendors/${v.id}/invite`, {}, bearer(admin))
      const { token } = await linkToken("vendor-invite", v.email)
      const [row] = await vendors().listPasswordTokens({ email: v.email })
      await vendors().updatePasswordTokens({ id: row.id, expires_at: new Date(Date.now() - 1000) })
      await expect(api.post("/password/reset", { token, password: NEW_PASSWORD })).rejects.toMatchObject({
        response: { status: 400, data: { message: "This link is invalid or has expired." } },
      })
      await expect(api.post("/password/reset", { token: "x".repeat(43), password: NEW_PASSWORD })).rejects.toMatchObject({ response: { status: 400 } })
    })

    it("customer forgot password: 1 h link, no enumeration, rate limited", async () => {
      const key = (await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "pk", type: "publishable", created_by: "test" })).token
      const email = "buyer@test.com"
      const reg = await api.post("/auth/customer/emailpass/register", { email, password: PASSWORD })
      await api.post("/store/customers", { email }, { headers: { authorization: `Bearer ${reg.data.token}`, "x-publishable-api-key": key } })

      const ip = { headers: { "x-forwarded-for": "203.0.113.7" } }
      const r = await api.post("/password/forgot", { actor_type: "customer", email: "BUYER@test.com", locale: "en" }, ip)
      expect(r.status).toBe(204)
      const { token } = await linkToken("password-reset", email)
      const [row] = await vendors().listPasswordTokens({ email, purpose: "reset" })
      expect(+new Date(row.expires_at) - Date.now()).toBeLessThanOrEqual(3600_000)
      expect(row.actor_type).toBe("customer")
      await api.post("/password/reset", { token, password: NEW_PASSWORD })
      expect((await api.post("/auth/customer/emailpass", { email, password: NEW_PASSWORD })).status).toBe(200)

      // Unknown email / wrong actor: same 204, no email.
      expect((await api.post("/password/forgot", { actor_type: "customer", email: "nobody@test.com" }, ip)).status).toBe(204)
      expect((await api.post("/password/forgot", { actor_type: "vendor", email }, ip)).status).toBe(204)
      await sleep(300)
      expect(count("password-reset", "nobody@test.com")).toBe(0)
      expect(count("password-reset", email)).toBe(1)

      // P7a "reset" bucket: 5 per hour per IP → the 6th from this IP is 429 + Retry-After.
      for (let i = 0; i < 2; i++) await api.post("/password/forgot", { actor_type: "customer", email: `x${i}@test.com` }, ip)
      const limited = await api.post("/password/forgot", { actor_type: "customer", email: "y@test.com" }, ip).catch((e) => e.response)
      expect(limited.status).toBe(429)
      expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0)
      expect(limited.data.type).toBe("rate_limited")
    })

    it("onboarding checklist: steps, payout details, dismiss", async () => {
      const email = "fresh@vendor.test"
      const reg = await api.post("/auth/vendor/emailpass/register", { email, password: PASSWORD })
      await api.post("/vendors", { name: "Fresh", country: "EG" }, bearer(reg.data.token))
      const token = (await api.post("/auth/vendor/emailpass", { email, password: PASSWORD })).data.token
      await expect(api.get("/vendors/me/onboarding")).rejects.toMatchObject({ response: { status: 401 } })

      const start = await api.get("/vendors/me/onboarding", bearer(token))
      expect(start.data).toEqual({ dismissed: false, steps: { profile: false, logo: false, payout: false, product: false, shipping: false } })
      await api.post("/vendors/me", { description: "Pipes", phone: "+20 100 000 0000", city: "Cairo", logo: "http://x.test/l.png", payout_details: "CIB · EG00 1234" }, bearer(token))
      const mid = await api.get("/vendors/me/onboarding", bearer(token))
      expect(mid.data.steps).toMatchObject({ profile: true, logo: true, payout: true, product: false })
      // Payout-detail change is audited without the bank details themselves.
      const events = (await api.get("/admin/audit-events?action=vendor.payout_details_update", bearer(admin))).data.audit_events
      expect(events).toHaveLength(1)
      expect(JSON.stringify(events)).not.toContain("EG00")
      // Payout details never leak to the public store profile.
      const vend = await vendors().listVendors({ handle: "fresh" })
      await vendors().updateVendors({ id: vend[0].id, status: "approved" })
      const key = (await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "pk2", type: "publishable", created_by: "test" })).token
      const pub = await api.get("/store/vendors/fresh", { headers: { "x-publishable-api-key": key } })
      expect(pub.data.vendor.payout_details).toBeUndefined()
      const list = await api.get("/store/vendors", { headers: { "x-publishable-api-key": key } })
      expect(list.data.vendors).toMatchObject([{ handle: "fresh", updated_at: expect.any(String) }])

      const dismissed = await api.post("/vendors/me/onboarding", {}, bearer(token))
      expect(dismissed.data.dismissed).toBe(true)
      expect((await api.get("/vendors/me/onboarding", bearer(token))).data).toEqual({ dismissed: true, steps: null })
    })
  },
})
