import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { actorIdFor, issueToken } from "../../../lib/password-tokens"
import { guestKeys, hit, limited } from "../../../lib/rate-limit"

const Body = z.object({ actor_type: z.enum(["vendor", "customer"]), email: z.string().trim().toLowerCase().email(), locale: z.enum(["en", "ar"]).optional() })

// POST /password/forgot  { actor_type, email, locale? } → 204 whether or not the account exists (no enumeration).
// Public; called server-side by the storefront / vendor portal, which forward the user's IP.
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = Body.safeParse(req.body)
  if (!body.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, body.error.message)
  const { actor_type, email, locale } = body.data
  const keys = [...guestKeys(req).map((k) => `pw:${k}`), `pw:email:${email}`]
  if (limited(keys)) {
    res.setHeader("Retry-After", "3600")
    return void res.status(429).json({ type: "rate_limited", message: "Too many attempts. Try again later." })
  }
  hit(keys)
  if (await actorIdFor(req.scope, actor_type, email)) await issueToken(req.scope, { actor_type, email, purpose: "reset", locale })
  res.status(204).send()
}
