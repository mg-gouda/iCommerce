import type { Metadata } from "next"
import { getLocale, getTranslations } from "next-intl/server"
import { BlogIndex, pageParam } from "@/components/Content"
import { Footer } from "@/components/Footer"
import { Breadcrumbs, Header } from "@/components/Header"
import { getSiteSeo } from "@/lib/content"
import { abs, breadcrumbs, JsonLd, pageMeta } from "@/lib/seo"

type Props = { searchParams: Promise<{ page?: string }> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [t, locale, site, page] = await Promise.all([getTranslations("content"), getLocale(), getSiteSeo(), searchParams.then((s) => pageParam(s.page))])
  const lang = locale === "ar" ? "ar" : "en"
  return {
    ...pageMeta({ locale, path: "/blog", title: t("blogTitle"), description: t("blogIntro"), image: site.default_og_image }),
    title: { absolute: site[`title_template_${lang}`].replace("%s", t("blogTitle")) },
    // Later pages: crawlable, not indexed (posts are reachable from page 1 + the sitemap).
    ...(page > 1 && { robots: { index: false, follow: true } }),
  }
}

export default async function BlogPage({ searchParams }: Props) {
  const [t, locale, { page }] = await Promise.all([getTranslations("content"), getLocale(), searchParams])
  return (
    <>
      <Header />
      <main className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 py-6 md:px-8">
        <Breadcrumbs items={[{ href: "/", label: t("home") }, { label: t("blog") }]} />
        <div className="flex max-w-[70ch] flex-col gap-2">
          <h1 className="m-0 text-[30px] leading-[38px] font-semibold tracking-[-0.01em] rtl:leading-[46px]">{t("blogTitle")}</h1>
          <p className="m-0 text-[16px] leading-[24px] text-ink-muted">{t("blogIntro")}</p>
        </div>
        <BlogIndex page={pageParam(page)} />
      </main>
      <Footer />
      <JsonLd data={breadcrumbs([{ name: t("home"), url: abs(locale, "/") }, { name: t("blog"), url: abs(locale, "/blog") }])} />
    </>
  )
}
