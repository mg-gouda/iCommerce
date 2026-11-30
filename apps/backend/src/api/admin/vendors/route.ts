import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { VENDOR_MODULE } from "../../../modules/vendor"
import type VendorModuleService from "../../../modules/vendor/service"
import { inviteStatus } from "../../../lib/password-tokens"
import { GetAdminVendors } from "./validators"

// /admin/* is admin-authenticated by default in Medusa.
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const parsed = GetAdminVendors.safeParse(req.query)
  if (!parsed.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.message)
  const { q, status, kyc_status, limit, offset } = parsed.data
  const vendors: VendorModuleService = req.scope.resolve(VENDOR_MODULE)
  const [items, count] = await vendors.listAndCountVendors(
    { ...(q && { q }), ...(status && { status }), ...(kyc_status && { kyc_status }) },
    { order: { created_at: "DESC" }, take: limit, skip: offset, relations: ["users"] },
  )
  // P7b: invite column (owner = first owner user).
  const ownerOf = (v: (typeof items)[number]) => (v.users.find((u) => u.role === "owner") ?? v.users[0])?.email
  const invites = await inviteStatus(req.scope, items.map(ownerOf).filter((e): e is string => !!e))
  const ownerless = { sent_at: null, accepted_at: null, has_login: false }
  res.json({ vendors: items.map((v) => ({ ...v, invite: invites.get(ownerOf(v) ?? "") ?? ownerless })), count, limit, offset })
}
