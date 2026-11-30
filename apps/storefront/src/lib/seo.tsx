import type { Metadata } from "next"
import { routing } from "@/i18n/routing"

// P7b SEO helpers. NEXT_PUBLIC_SITE_URL = the public storefront origin (canonical, hreflang, sitemap, JSON-LD).
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "")
export const abs = (locale: string, path: string) => `${SITE}/${locale}${path === "/" ? "" : path}`

/** canonical + hreflang en/ar + x-default (English) for a locale-relative path like "/p/steel-pipe". */
export const alternates = (locale: string, path: string): Metadata["alternates"] => ({
  canonical: abs(locale, path),
  languages: { ...Object.fromEntries(routing.locales.map((l) => [l, abs(l, path)])), "x-default": abs(routing.defaultLocale, path) },
})

/** Title/description/canonical/hreflang/OG/Twitter for one page. */
export function pageMeta(o: { locale: string; path: string; title?: string; description?: string | null; image?: string | null; noindex?: boolean }): Metadata {
  const description = o.description ? o.description.slice(0, 300) : undefined
  const images = o.image ? [o.image] : undefined
  return {
    ...(o.title && { title: o.title }),
    description,
    alternates: alternates(o.locale, o.path),
    // Next replaces (not merges) openGraph per page → site-wide fields repeated here.
    openGraph: { type: "website", siteName: "iCommerce", locale: o.locale === "ar" ? "ar_EG" : "en_US", ...(o.title && { title: o.title }), description, url: abs(o.locale, o.path), images },
    twitter: { card: images ? "summary_large_image" : "summary", ...(o.title && { title: o.title }), description, images },
    ...(o.noindex && { robots: { index: false, follow: true } }),
  }
}

/** <script type="application/ld+json">; `<` escaped so vendor text can't close the tag. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
}

export const breadcrumbs = (items: { name: string; url: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.url })),
})
