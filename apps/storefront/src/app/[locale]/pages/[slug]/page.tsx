import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { Article } from "@/components/Content"
import { Footer } from "@/components/Footer"
import { Breadcrumbs, Header } from "@/components/Header"
import { articleLd, contentMeta, getPage, getSiteSeo, pick, shownLang } from "@/lib/content"
import { abs, breadcrumbs, JsonLd } from "@/lib/seo"

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const [page, site, locale] = await Promise.all([getPage(slug), getSiteSeo(), getLocale()])
  return page ? contentMeta({ locale, path: `/pages/${page.slug}`, item: page, site }) : {}
}

export default async function ContentPage({ params }: Props) {
  const { slug } = await params
  const [page, site, locale, t] = await Promise.all([getPage(slug), getSiteSeo(), getLocale(), getTranslations("content")])
  if (!page) notFound()
  const path = `/pages/${page.slug}`
  const title = pick(page, "title", shownLang(locale, page.langs))
  return (
    <>
      <Header />
      <main className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 py-6 md:px-8">
        <Breadcrumbs items={[{ href: "/", label: t("home") }, { label: title }]} />
        <Article item={page} locale={locale} fallbackNote={t("enOnly")} />
      </main>
      <Footer />
      <JsonLd data={[articleLd({ locale, path, item: page, post: false, site }), breadcrumbs([{ name: t("home"), url: abs(locale, "/") }, { name: title, url: abs(locale, path) }])]} />
    </>
  )
}
