import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { crud, liveOr404, shapePublic } from "../../../../../lib/content"

// prev = the next older live post, next = the next newer one.
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const post = await liveOr404(req.scope, "post", req.params.slug)
  const c = crud(req.scope, "post")
  const at = post.published_at
  const [[older], [newer]] = await Promise.all([
    c.list({ status: "published", published_at: { $lt: at } }, { select: ["slug"], order: { published_at: "DESC" }, take: 1 }),
    c.list({ status: "published", published_at: { $gt: at, $lte: new Date() } }, { select: ["slug"], order: { published_at: "ASC" }, take: 1 }),
  ])
  res.json({ post: await shapePublic(post, "post"), prev: older?.slug ?? null, next: newer?.slug ?? null })
}
