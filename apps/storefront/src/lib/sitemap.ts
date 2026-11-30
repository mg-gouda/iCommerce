import { routing } from "@/i18n/routing"
import { contentSitemap } from "./content"
import { abs, SITE } from "./seo"

// P7b sitemap: index → static, categories, vendors, products-N (≤ 25k products = 50k <url>s per file, one per locale).
const BACKEND = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ?? "http://localhost:9000"
export const PER_FILE = 25_000
const PAGE = 1000
export const HEADERS = { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600, stale-while-revalidate=86400" }

/** `langs`: locales that have content (P8 items without AR list `en` only); default = all. */
type Entry = { path: string; lastmod?: string; langs?: string[] }

/** Store GET with the publishable key, cached for an hour in the Next data cache. */
async function store<T>(path: string): Promise<T> {
  const res = await fetch(`${BACKEND}${path}`, {
    headers: { "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? "" },
    next: { revalidate: 3600 },
  })
  if (!res.ok) throw new Error(`sitemap: ${path} → ${res.status}`)
  return res.json() as Promise<T>
}

export const productCount = async () => (await store<{ count: number }>("/store/products?limit=1&fields=id")).count

/** Published products of approved vendors, file `n` (0-based). */
export async function productEntries(n: number): Promise<Entry[]> {
  const out: Entry[] = []
  for (let offset = n * PER_FILE; offset < (n + 1) * PER_FILE; offset += PAGE) {
    const { products } = await store<{ products: { handle: string; updated_at: string; vendor?: { status: string } | null }[] }>(
      `/store/products?limit=${PAGE}&offset=${offset}&fields=handle,updated_at,%2Bvendor.status&order=created_at`,
    )
    out.push(...products.filter((p) => !p.vendor || p.vendor.status === "approved").map((p) => ({ path: `/p/${p.handle}`, lastmod: p.updated_at })))
    if (products.length < PAGE) break
  }
  return out
}

// ponytail: empty categories are listed too (their page is noindex); counting products per category costs a call each.
export async function categoryEntries(): Promise<Entry[]> {
  const { product_categories } = await store<{ product_categories: { handle: string; updated_at: string }[] }>("/store/product-categories?limit=1000&fields=handle,updated_at")
  return product_categories.map((c) => ({ path: `/c/${c.handle}`, lastmod: c.updated_at }))
}

export async function vendorEntries(): Promise<Entry[]> {
  const { vendors } = await store<{ vendors: { handle: string; updated_at: string }[] }>("/store/vendors?limit=5000")
  return vendors.map((v) => ({ path: `/v/${v.handle}`, lastmod: v.updated_at }))
}

export const staticEntries = (): Entry[] => [{ path: "/" }, { path: "/search" }, { path: "/blog" }]

/** P8: published pages + posts, lastmod = updated_at. */
export async function contentEntries(): Promise<Entry[]> {
  const { pages, posts } = await contentSitemap()
  return [
    ...pages.map((p) => ({ path: `/pages/${p.slug}`, lastmod: p.updated_at, langs: p.langs })),
    ...posts.map((p) => ({ path: `/blog/${p.slug}`, lastmod: p.updated_at, langs: p.langs })),
  ]
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;")

/** One <url> per locale, each listing every language alternate + x-default. */
export function urlset(entries: Entry[]) {
  const alt = (path: string, langs: readonly string[]) =>
    [...langs.map((l) => [l, abs(l, path)]), ["x-default", abs(routing.defaultLocale, path)]]
      .map(([l, href]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(href)}"/>`)
      .join("")
  const urls = entries.flatMap(({ path, lastmod, langs = routing.locales }) =>
    langs.map((l) => `<url><loc>${esc(abs(l, path))}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString()}</lastmod>` : ""}${alt(path, langs)}</url>`),
  )
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`
}

export function sitemapIndex(names: string[]) {
  const items = names.map((n) => `<sitemap><loc>${esc(`${SITE}/sitemaps/${n}.xml`)}</loc></sitemap>`).join("\n")
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</sitemapindex>\n`
}
