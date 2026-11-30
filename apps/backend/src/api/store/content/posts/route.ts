import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { crud, liveFilter, shapeListItem } from "../../../../lib/content"
import { parse } from "../../../../lib/parse"

const Query = z.object({
  tag: z.string().trim().toLowerCase().optional(),
  limit: z.coerce.number().int().min(1).max(24).default(12),
  offset: z.coerce.number().int().min(0).default(0),
})

// Newest first, no bodies.
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { tag, limit, offset } = parse(Query, req.query)
  const [rows, count] = await crud(req.scope, "post").listAndCount(
    { ...liveFilter(), ...(tag && { tags: { $contains: [tag] } }) },
    { order: { published_at: "DESC" }, skip: offset, take: limit },
  )
  res.json({ posts: rows.map(shapeListItem), count, limit, offset })
}
