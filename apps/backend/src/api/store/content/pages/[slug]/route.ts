import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { liveOr404, shapePublic } from "../../../../../lib/content"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ page: await shapePublic(await liveOr404(req.scope, "page", req.params.slug), "page") })
}
