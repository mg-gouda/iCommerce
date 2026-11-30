import type { Metadata } from "next"
import { getLocale, getTranslations } from "next-intl/server"
import { BlogIndex, pageParam } from "@/components/Content"
import { Footer } from "@/components/Footer"
import { Breadcrumbs, Header } from "@/components/Header"
import { getSiteSeo } from "@/lib/content"
import { abs, breadcrumbs, JsonLd, pageMeta } from "@/lib/seo"

type Props = { params: Promise<{ tag: string }>; searchParams: Promise<{ page?: string }> }

// Tags are [\p{L}\p{N}-] (backend-validated), so decoding is safe; Next may hand them over still encoded.
const tagOf = async (params: Props["params"]) => {
  const raw = (await params).tag
  try {
    return decodeURIComponent(raw).toLowerCase()
  } catch {
    return raw.toLowerCase()
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [t, locale, site, tag] = await Promise.all([getTranslations("content"), getLocale(), getSiteSeo(), tagOf(params)])
  const title = t("tagTitle", { tag })
  const lang = locale === "ar" ? "ar" : "en"
  return {
    ...pageMeta({ locale, path: `/blog/tag/${encodeURIComponent(tag)}`, title, description: t("blogIntro"), image: site.default_og_image }),
    title: { absolute: site[`title_template_${lang}`].replace("%s", title) },
    // Tag lists repeat the index → crawl, don't index.
    robots: { index: false, follow: true },
  }
}

export default async function TagPage({ params, searchParams }: Props) {
  const [t, locale, tag, { page }] = await Promise.all([getTranslations("content"), getLocale(), tagOf(params), searchParams])
  const path = `/blog/tag/${encodeURIComponent(tag)}`
  return (
    <>
      <Header />
      <main className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 py-6 md:px-8">
        <Breadcrumbs items={[{ href: "/", label: t("home") }, { href: "/blog", label: t("blog") }, { label: `#${tag}` }]} />
        <h1 className="m-0 text-[30px] leading-[38px] font-semibold tracking-[-0.01em] rtl:leading-[46px]">{t("tagTitle", { tag })}</h1>
        <BlogIndex tag={tag} page={pageParam(page)} />
      </main>
      <Footer />
      <JsonLd data={breadcrumbs([{ name: t("home"), url: abs(locale, "/") }, { name: t("blog"), url: abs(locale, "/blog") }, { name: `#${tag}`, url: abs(locale, path) }])} />
    </>
  )
}
