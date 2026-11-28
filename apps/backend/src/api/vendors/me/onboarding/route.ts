import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ensureVendorShipping, listVendorOptions } from "../../../../lib/vendor-shipping"
import { VENDOR_MODULE } from "../../../../modules/vendor"
import type VendorModuleService from "../../../../modules/vendor/service"
import { getCaller } from "../../helpers"
import { vendorProductIds } from "../../products/helpers"

// GET /vendors/me/onboarding → { dismissed, steps: { profile, logo, payout, product, shipping } } (booleans, in display order).
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { vendor: v } = await getCaller(req)
  if (v.onboarding_dismissed_at) return res.json({ dismissed: true, steps: null })
  const [ids, { shipping_profile_id }] = await Promise.all([vendorProductIds(req.scope, v.id), ensureVendorShipping(req.scope, v)])
  const steps = {
    profile: !!(v.description && v.phone && v.city && v.country),
    logo: !!v.logo,
    payout: !!v.payout_details?.trim(),
    product: ids.length > 0,
    shipping: (await listVendorOptions(req.scope, shipping_profile_id)).length > 0,
  }
  res.json({ dismissed: false, steps })
}

// POST /vendors/me/onboarding → dismiss the checklist for this vendor (all its users).
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { vendor } = await getCaller(req)
  await req.scope.resolve<VendorModuleService>(VENDOR_MODULE).updateVendors({ id: vendor.id, onboarding_dismissed_at: new Date() })
  res.json({ dismissed: true, steps: null })
}
