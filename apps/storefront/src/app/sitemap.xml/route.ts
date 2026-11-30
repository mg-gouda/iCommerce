import { HEADERS, PER_FILE, productCount, sitemapIndex } from "@/lib/sitemap"

// Built per request from Medusa (data cached 1 h); never at build time (backend may be down).
export const dynamic = "force-dynamic"

export async function GET() {
  const files = Math.max(1, Math.ceil((await productCount()) / PER_FILE))
  const names = ["static", "categories", "vendors", "content", ...Array.from({ length: files }, (_, i) => `products-${i}`)]
  return new Response(sitemapIndex(names), { headers: HEADERS })
}
