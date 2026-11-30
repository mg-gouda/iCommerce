import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { VENDOR_MODULE } from "../../../modules/vendor"
import type VendorModuleService from "../../../modules/vendor/service"

// P7b: approved vendor handles for the sitemap. GET /store/vendors?limit=&offset= → { vendors: [{ handle, updated_at }], count }
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const limit = Math.min(Math.max(Number(req.query.limit) || 1000, 1), 5000)
  const offset = Math.max(Number(req.query.offset) || 0, 0)
  const [vendors, count] = await req.scope.resolve<VendorModuleService>(VENDOR_MODULE).listAndCountVendors(
    { status: "approved" },
    { select: ["handle", "updated_at"], order: { handle: "ASC" }, take: limit, skip: offset },
  )
  res.json({ vendors, count })
}
