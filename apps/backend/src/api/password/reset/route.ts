import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { consumeToken } from "../../../lib/password-tokens"

const Body = z.object({ token: z.string().min(20).max(200), password: z.string().min(8).max(200) })

// POST /password/reset  { token, password } → { email, actor_type }. Invite + reset links both land here.
// The caller then signs in with the email + new password through the normal /auth route.
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = Body.safeParse(req.body)
  if (!body.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, body.error.message)
  res.json(await consumeToken(req.scope, body.data.token, body.data.password))
}
