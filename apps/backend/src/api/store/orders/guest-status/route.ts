import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { guestKeys, hit, retryAfter, tooMany } from "../../../../lib/rate-limit"
import { guestParentOr404, orderStatusView } from "../helpers"

// Guest order tracking: ?display_id=&email= → same shape as /store/orders/:id/vendor-orders + `order` basics.
// Only failed lookups count toward the rate limit (the confirmation page re-reads this on every render).
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { display_id, email } = req.query
  const keys = guestKeys(req, display_id)
  const wait = await retryAfter(keys)
  if (wait) return tooMany(res, wait)
  const parent = await guestParentOr404(req.scope, display_id, email).catch(async (e) => {
    await hit(keys)
    throw e
  })
  res.json({ order: parent.order, ...(await orderStatusView(req.scope, parent)) })
}
