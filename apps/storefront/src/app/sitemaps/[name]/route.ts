import { categoryEntries, contentEntries, HEADERS, productEntries, staticEntries, urlset, vendorEntries } from "@/lib/sitemap"

export const dynamic = "force-dynamic"

// /sitemaps/{static|categories|vendors|content|products-N}.xml
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const name = (await params).name.replace(/\.xml$/, "")
  const n = /^products-(\d{1,4})$/.exec(name)?.[1]
  const entries =
    name === "static" ? staticEntries()
    : name === "categories" ? await categoryEntries()
    : name === "vendors" ? await vendorEntries()
    : name === "content" ? await contentEntries()
    : n != null ? await productEntries(Number(n))
    : null
  if (!entries) return new Response("Not found", { status: 404 })
  return new Response(urlset(entries), { headers: HEADERS })
}
