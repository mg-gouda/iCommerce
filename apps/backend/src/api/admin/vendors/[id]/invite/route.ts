import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { VENDOR_MODULE } from "../../../../../modules/vendor"
import type VendorModuleService from "../../../../../modules/vendor/service"
import { issueToken } from "../../../../../lib/password-tokens"
import { PostAdminVendorInvite } from "../../validators"

// POST /admin/vendors/:id/invite  { locale? } → emails the owner a 7-day set-password link. Re-sending is allowed.
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const body = PostAdminVendorInvite.safeParse(req.body ?? {})
  if (!body.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, body.error.message)
  const vendor = await req.scope.resolve<VendorModuleService>(VENDOR_MODULE).retrieveVendor(req.params.id, { relations: ["users"] })
  const owner = vendor.users.find((u) => u.role === "owner") ?? vendor.users[0]
  if (!owner) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Vendor has no owner user to invite")
  const tok = await issueToken(req.scope, { actor_type: "vendor", email: owner.email, purpose: "invite", locale: body.data.locale })
  res.json({ invite: { email: owner.email, sent_at: tok.created_at } })
}
