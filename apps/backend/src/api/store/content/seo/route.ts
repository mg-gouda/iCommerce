import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { shapeSeo, siteSeo } from "../../../../lib/content"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ seo: shapeSeo(await siteSeo(req.scope)) })
}
