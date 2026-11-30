import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { VENDOR_MODULE } from "../../../../modules/vendor"
import type VendorModuleService from "../../../../modules/vendor/service"
import { inviteStatus, issueToken } from "../../../../lib/password-tokens"
import { PostAdminVendorInvite } from "../validators"

const WEEK = 7 * 24 * 3600_000

// POST /admin/vendors/invite  { locale? } → invites every imported vendor owner (legacy_id set) who has no login yet.
// Owners with an invite sent in the last 7 days (still valid) are skipped, so a second click doesn't spam.
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const body = PostAdminVendorInvite.safeParse(req.body ?? {})
  if (!body.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, body.error.message)
  const svc = req.scope.resolve<VendorModuleService>(VENDOR_MODULE)
  const vendors = await svc.listVendors({ legacy_id: { $ne: null } }, { relations: ["users"], take: null })
  const owners = vendors.map((v) => (v.users.find((u) => u.role === "owner") ?? v.users[0])?.email).filter((e): e is string => !!e)
  const status = await inviteStatus(req.scope, owners)
  const due = owners.filter((e) => {
    const s = status.get(e)!
    return !s.has_login && !(s.sent_at && Date.now() - s.sent_at.getTime() < WEEK)
  })
  // ponytail: sequential, in-request; ~1k imported vendors is a few seconds of local inserts + queued emails.
  for (const email of due) await issueToken(req.scope, { actor_type: "vendor", email, purpose: "invite", locale: body.data.locale })
  res.json({ sent: due.length, skipped: owners.length - due.length })
}
