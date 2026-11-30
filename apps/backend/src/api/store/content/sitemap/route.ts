import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { crud, langsOf, liveFilter } from "../../../../lib/content"

// Live pages + posts for the storefront sitemap (and its footer links). ponytail: unpaginated; fine below ~10k items.
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const select = ["slug", "updated_at", "title_ar", "body_ar"]
  const [pages, posts] = await Promise.all(
    (["page", "post"] as const).map((k) => crud(req.scope, k).list(liveFilter(), { select, order: { slug: "ASC" } })),
  )
  const shape = (r: Record<string, unknown>) => ({ slug: r.slug, updated_at: r.updated_at, langs: langsOf(r) })
  res.json({ pages: pages.map(shape), posts: posts.map(shape) })
}
