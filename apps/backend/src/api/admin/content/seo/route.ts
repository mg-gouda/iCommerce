import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { auditContent, contentSvc, SeoBody, shapeSeo, siteSeo } from "../../../../lib/content"
import { parse } from "../../../../lib/parse"

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.json({ seo: shapeSeo(await siteSeo(req.scope)) })
}

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const body = parse(SeoBody, req.body)
  const row = await contentSvc(req.scope).updateSeoSettings({ id: (await siteSeo(req.scope)).id, ...body })
  await auditContent(req, "content.seo.update", "content_site_seo", row.id)
  res.json({ seo: shapeSeo(row) })
}
