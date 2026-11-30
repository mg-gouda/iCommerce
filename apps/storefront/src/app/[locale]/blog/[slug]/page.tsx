import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { Article, formatDate, TagChips } from "@/components/Content"
import { Footer } from "@/components/Footer"
import { Breadcrumbs, Header } from "@/components/Header"
import { Link } from "@/i18n/navigation"
import { articleLd, contentMeta, getPost, getSiteSeo, pick, shownLang } from "@/lib/content"
import { abs, breadcrumbs, JsonLd } from "@/lib/seo"

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const [res, site, locale] = await Promise.all([getPost(slug), getSiteSeo(), getLocale()])
  return res ? contentMeta({ locale, path: `/blog/${res.post.slug}`, item: res.post, site, article: true }) : {}
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params
  const [res, site, locale, t] = await Promise.all([getPost(slug), getSiteSeo(), getLocale(), getTranslations("content")])
  if (!res) notFound()
  const { post, prev, next } = res
  const path = `/blog/${post.slug}`
  const title = pick(post, "title", shownLang(locale, post.langs))
  const updated = post.updated_at.slice(0, 10) > post.published_at.slice(0, 10)
  const nav = "flex min-h-11 items-center text-[14px] text-brand-ink underline underline-offset-2"
  return (
    <>
      <Header />
      <main className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 py-6 md:px-8">
        <Breadcrumbs items={[{ href: "/", label: t("home") }, { href: "/blog", label: t("blog") }, { label: title }]} />
        <Article
          item={post}
          locale={locale}
          fallbackNote={t("enOnlyPost")}
          meta={
            // Byline stays in the page language even when the article falls back to English.
            <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="m-0 flex flex-wrap gap-x-3 gap-y-1 text-[14px] text-ink-muted">
              <time dateTime={post.published_at}>{formatDate(locale, post.published_at)}</time>
              <span>{t("by", { author: post.author_name })}</span>
              {updated && <span>{t("updated", { date: formatDate(locale, post.updated_at) })}</span>}
            </p>
          }
        >
          <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="flex flex-col gap-5 border-t border-line pt-5">
            <TagChips tags={post.tags} label={t("tags")} />
            {(prev || next) && (
              <nav aria-label={t("postNav")} className="flex flex-wrap justify-between gap-4">
                {prev ? <Link href={`/blog/${prev}`} rel="prev" className={nav}>{t("prevPost")}</Link> : <span />}
                {next && <Link href={`/blog/${next}`} rel="next" className={nav}>{t("nextPost")}</Link>}
              </nav>
            )}
          </div>
        </Article>
      </main>
      <Footer />
      <JsonLd
        data={[
          articleLd({ locale, path, item: post, post: true, site }),
          breadcrumbs([{ name: t("home"), url: abs(locale, "/") }, { name: t("blog"), url: abs(locale, "/blog") }, { name: title, url: abs(locale, path) }]),
        ]}
      />
    </>
  )
}
