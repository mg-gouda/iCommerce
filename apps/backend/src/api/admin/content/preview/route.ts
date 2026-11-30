import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { renderMarkdown } from "../../../../lib/content"
import { parse } from "../../../../lib/parse"

// Editor live preview: same renderer + sanitizer as the store routes.
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { markdown } = parse(z.object({ markdown: z.string().max(200_000) }), req.body)
  res.json({ html: (await renderMarkdown(markdown)) ?? "" })
}
