import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { actorIdFor, issueToken } from "../../../lib/password-tokens"

const Body = z.object({ actor_type: z.enum(["vendor", "customer"]), email: z.string().trim().toLowerCase().email(), locale: z.enum(["en", "ar"]).optional() })

// POST /password/forgot  { actor_type, email, locale? } → 204 whether or not the account exists (no enumeration).
// Public; called server-side by the storefront / vendor portal, which forward the user's IP.
// Rate limit: P7a `resetLimit` in middlewares.ts (5/h per IP → 429 rate_limited + Retry-After).
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = Body.safeParse(req.body)
  if (!body.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, body.error.message)
  const { actor_type, email, locale } = body.data
  if (await actorIdFor(req.scope, actor_type, email)) await issueToken(req.scope, { actor_type, email, purpose: "reset", locale })
  res.status(204).send()
}
