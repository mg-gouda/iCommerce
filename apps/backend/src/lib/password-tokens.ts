import { createHash, randomBytes } from "node:crypto"
import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { VENDOR_MODULE } from "../modules/vendor"
import type VendorModuleService from "../modules/vendor/service"
import { sendEmail } from "./emails"

// P7b: one-time set-password links. Raw token only ever lives in the emailed URL; the DB keeps its sha256.
export type ActorType = "vendor" | "customer"
export type Purpose = "invite" | "reset"
const TTL: Record<Purpose, number> = { invite: 7 * 24 * 3600_000, reset: 3600_000 }

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex")
const svc = (c: MedusaContainer) => c.resolve<VendorModuleService>(VENDOR_MODULE)
const base = (actor: ActorType) =>
  (actor === "vendor" ? process.env.VENDOR_PORTAL_URL || "http://localhost:3001" : process.env.STOREFRONT_URL || "http://localhost:3000").replace(/\/$/, "")

/** Creates a token + emails the link. Returns the stored row (hash only). */
export async function issueToken(c: MedusaContainer, i: { actor_type: ActorType; email: string; purpose: Purpose; locale?: unknown }) {
  const raw = randomBytes(32).toString("base64url")
  const row = await svc(c).createPasswordTokens({
    token_hash: sha256(raw), actor_type: i.actor_type, email: i.email, purpose: i.purpose, expires_at: new Date(Date.now() + TTL[i.purpose]),
  })
  const locale = i.locale === "ar" ? "ar" : "en"
  await sendEmail(c, {
    to: i.email,
    template: i.purpose === "invite" ? "vendor-invite" : "password-reset",
    data: { display_id: "", currency_code: "usd", url: `${base(i.actor_type)}/${locale}/set-password?token=${raw}` },
    locale,
    key: `pwtok:${row.id}`,
  })
  return row
}

/** Actor id for the email, or null (no such vendor user / registered customer). */
export async function actorIdFor(c: MedusaContainer, actor: ActorType, email: string) {
  if (actor === "vendor") return (await svc(c).listVendorUsers({ email }, { select: ["id"], take: 1 }))[0]?.id ?? null
  return (await c.resolve(Modules.CUSTOMER).listCustomers({ email, has_account: true }, { select: ["id"], take: 1 }))[0]?.id ?? null
}

/** Burns the token (single use, atomic) and sets the password. Bad/used/expired → one generic 400. */
export async function consumeToken(c: MedusaContainer, raw: string, password: string) {
  const bad = new MedusaError(MedusaError.Types.INVALID_DATA, "This link is invalid or has expired.")
  const [tok] = await svc(c).listPasswordTokens({ token_hash: sha256(raw) }, { take: 1 })
  if (!tok || tok.used_at || new Date(tok.expires_at) <= new Date()) throw bad
  const burned = await svc(c).updatePasswordTokens({ selector: { id: tok.id, used_at: null }, data: { used_at: new Date() } })
  if (!burned.length) throw bad
  const actorId = await actorIdFor(c, tok.actor_type, tok.email)
  if (!actorId) throw bad
  await setPassword(c, tok.actor_type, tok.email, actorId, password)
  return { email: tok.email, actor_type: tok.actor_type }
}

/** Updates the shared emailpass identity's password, or creates one (imported vendors have none); links the actor. */
async function setPassword(c: MedusaContainer, actor: ActorType, email: string, actorId: string, password: string) {
  const auth = c.resolve(Modules.AUTH)
  const [pi] = await auth.listProviderIdentities({ provider: "emailpass", entity_id: email })
  const r = pi
    ? await auth.updateProvider("emailpass", { entity_id: email, password })
    : await auth.register("emailpass", { body: { email, password } })
  if (!r.success) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, r.error ?? "Could not set the password.")
  const identity = await auth.retrieveAuthIdentity(pi?.auth_identity_id ?? r.authIdentity!.id)
  const key = `${actor}_id`
  if (identity.app_metadata?.[key] !== actorId) {
    await auth.updateAuthIdentities({ id: identity.id, app_metadata: { ...identity.app_metadata, [key]: actorId } })
  }
}

export type InviteStatus = { sent_at: Date | null; accepted_at: Date | null; has_login: boolean }

/** Admin invite column per owner email: latest invite sent / accepted, and whether a login exists at all. */
export async function inviteStatus(c: MedusaContainer, emails: string[]) {
  const out = new Map<string, InviteStatus>(emails.map((e) => [e, { sent_at: null, accepted_at: null, has_login: false }]))
  if (!emails.length) return out
  const [toks, ids] = await Promise.all([
    svc(c).listPasswordTokens({ email: emails, actor_type: "vendor", purpose: "invite" }, { order: { created_at: "ASC" }, take: null }),
    c.resolve(Modules.AUTH).listProviderIdentities({ provider: "emailpass", entity_id: emails as unknown as string }), // filter takes arrays at runtime
  ])
  for (const t of toks) {
    const s = out.get(t.email)!
    s.sent_at = new Date(t.created_at)
    if (t.used_at) s.accepted_at = new Date(t.used_at)
  }
  for (const i of ids) {
    const s = out.get(i.entity_id)
    if (s) s.has_login = true
  }
  return out
}
