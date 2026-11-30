import type { Metadata } from "next"
import { abs, pageMeta, SITE } from "./seo"

// P8 content (project_docs/api/p8-content.md). Store reads are cached in the Next data cache for 300 s:
// a publish shows up within 5 minutes. ponytail: no revalidate webhook.
const BACKEND = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ?? "http://localhost:9000"
export const REVALIDATE = 300

export type Lang = "en" | "ar"
export type ItemSeo = {
  meta_title_en?: string | null; meta_title_ar?: string | null; meta_description_en?: string | null; meta_description_ar?: string | null
  og_image?: string | null; canonical?: string | null; noindex?: boolean
}
export type PublicPage = {
  id: string; slug: string; title_en: string; title_ar: string | null; html_en: string; html_ar: string | null
  seo: ItemSeo; published_at: string; updated_at: string; langs: Lang[]
}
export type PublicPost = PublicPage & { excerpt_en: string; excerpt_ar: string | null; cover_image: string | null; author_name: string; tags: string[] }
export type PostCard = Pick<PublicPost, "slug" | "title_en" | "title_ar" | "excerpt_en" | "excerpt_ar" | "cover_image" | "author_name" | "tags" | "published_at" | "updated_at" | "langs">
export type SiteSeo = { title_template_en: string; title_template_ar: string; default_og_image: string | null; default_description_en: string; default_description_ar: string }
export type SitemapItem = { slug: string; updated_at: string; langs: Lang[] }

/** Store GET with the publishable key; 404 → null. */
async function get<T>(path: string): Promise<T | null> {
  const res = await fetch(`${BACKEND}/store/content${path}`, {
    headers: { "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? "" },
    next: { revalidate: REVALIDATE },
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`content: ${path} → ${res.status}`)
  return res.json() as Promise<T>
}

const seg = (s: string) => encodeURIComponent(s)
export const getPage = async (slug: string) => (await get<{ page: PublicPage }>(`/pages/${seg(slug)}`))?.page ?? null
export const getPost = (slug: string) => get<{ post: PublicPost; prev: string | null; next: string | null }>(`/posts/${seg(slug)}`)
export const listPosts = async (q: { tag?: string; limit?: number; offset?: number }) => {
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]))
  return (await get<{ posts: PostCard[]; count: number }>(`/posts?${qs}`)) ?? { posts: [], count: 0 }
}
export const getSiteSeo = async () => (await get<{ seo: SiteSeo }>("/seo"))!.seo
export const contentSitemap = async () => (await get<{ pages: SitemapItem[]; posts: SitemapItem[] }>("/sitemap")) ?? { pages: [], posts: [] }

/** The language actually shown on /{locale}: AR falls back to EN when the item has no translation. */
export const shownLang = (locale: string, langs: Lang[]): Lang => (locale === "ar" && langs.includes("ar") ? "ar" : "en")

/** Field in the shown language (`title`, `html`, `excerpt`). */
export const pick = <T extends Record<string, unknown>>(item: T, field: string, lang: Lang) => (item[`${field}_${lang}`] ?? item[`${field}_en`] ?? "") as string

/** <head> for a page or post: SiteSeo title template + item SEO, falling back to site defaults; hreflang only for langs with content. */
export function contentMeta(o: { locale: string; path: string; item: PublicPage & Partial<PublicPost>; site: SiteSeo; article?: boolean }): Metadata {
  const lang = shownLang(o.locale, o.item.langs)
  const seo = o.item.seo
  const title = seo[`meta_title_${lang}`] || pick(o.item, "title", lang)
  const description = seo[`meta_description_${lang}`] || o.item[`excerpt_${lang}`] || o.site[`default_description_${lang}`] || undefined
  const image = seo.og_image || o.item.cover_image || o.site.default_og_image
  const full = o.site[`title_template_${lang}`].replace("%s", title)
  const meta = pageMeta({ locale: o.locale, path: o.path, title: full, description, image, noindex: seo.noindex })
  const languages = Object.fromEntries([...o.item.langs.map((l) => [l, abs(l, o.path)]), ["x-default", abs("en", o.path)]])
  return {
    ...meta,
    title: { absolute: full },
    // An /ar URL showing English content points its canonical at /en.
    alternates: { canonical: seo.canonical || abs(lang === "en" && o.locale === "ar" ? "en" : o.locale, o.path), languages },
    openGraph: o.article ? { ...meta.openGraph, type: "article", publishedTime: o.item.published_at, modifiedTime: o.item.updated_at } : meta.openGraph,
  }
}

/** JSON-LD for a post (BlogPosting) or page (WebPage). */
export function articleLd(o: { locale: string; path: string; item: PublicPage & Partial<PublicPost>; post: boolean; site: SiteSeo }) {
  const lang = shownLang(o.locale, o.item.langs)
  const url = abs(o.locale, o.path)
  const headline = pick(o.item, "title", lang)
  return o.post
    ? {
        "@context": "https://schema.org", "@type": "BlogPosting", headline, url, mainEntityOfPage: url, inLanguage: lang,
        datePublished: o.item.published_at, dateModified: o.item.updated_at,
        author: { "@type": o.item.author_name === "iCommerce" ? "Organization" : "Person", name: o.item.author_name }, publisher: { "@id": `${SITE}/#org` },
        ...((o.item.cover_image || o.site.default_og_image) && { image: o.item.cover_image || o.site.default_og_image }),
      }
    : { "@context": "https://schema.org", "@type": "WebPage", name: headline, url, inLanguage: lang, dateModified: o.item.updated_at }
}
