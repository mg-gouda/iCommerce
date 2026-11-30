import Image from "next/image"
import type { ReactNode } from "react"
import { getLocale, getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"
import { listPosts, pick, shownLang, type Lang, type PostCard, type PublicPage, type PublicPost } from "@/lib/content"

const BACKEND = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ?? "http://localhost:9000"
export const PER_PAGE = 12

/** Cover image: our file host goes through next/image; any other https host is served as-is. */
export function Cover({ src, sizes, eager }: { src: string; sizes: string; eager?: boolean }) {
  return (
    <div className="relative aspect-[16/9] w-full overflow-hidden bg-ground">
      <Image
        src={src} alt="" fill sizes={sizes} className="object-cover" unoptimized={!src.startsWith(BACKEND)}
        {...(eager ? { preload: true, loading: "eager" as const, fetchPriority: "high" as const } : {})}
      />
    </div>
  )
}

export const formatDate = (locale: string, iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(iso))

const chip = "inline-flex min-h-8 items-center rounded-pill border border-line bg-surface px-3 text-[13px] text-ink no-underline hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-[current=page]:border-brand aria-[current=page]:bg-brand-tint aria-[current=page]:font-semibold"

export function TagChips({ tags, current, all, label }: { tags: string[]; current?: string; all?: string; label: string }) {
  if (!tags.length) return null
  return (
    <nav aria-label={label}>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {all && <li><Link href="/blog" className={chip} aria-current={current ? undefined : "page"}>{all}</Link></li>}
        {tags.map((tag) => (
          <li key={tag}>
            <Link href={`/blog/tag/${encodeURIComponent(tag)}`} className={chip} aria-current={tag === current ? "page" : undefined}>
              <bdi>#{tag}</bdi>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function Card({ post, locale, eager }: { post: PostCard; locale: string; eager: boolean }) {
  const lang: Lang = shownLang(locale, post.langs)
  const foreign = lang !== locale
  return (
    <li className="flex">
      <article lang={foreign ? lang : undefined} dir={foreign ? "ltr" : undefined} className="relative flex w-full flex-col overflow-hidden rounded-lg border border-line bg-surface transition-colors duration-150 focus-within:border-line-strong hover:border-line-strong">
        {post.cover_image && <Cover src={post.cover_image} sizes="(min-width: 768px) 400px, 100vw" eager={eager} />}
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h2 className="m-0 text-[18px] leading-[24px] font-semibold text-balance">
            {/* Whole card clickable through the title link's ::after. */}
            <Link href={`/blog/${post.slug}`} className="text-ink no-underline after:absolute after:inset-0 hover:underline focus-visible:outline-none">
              {pick(post, "title", lang)}
            </Link>
          </h2>
          {pick(post, "excerpt", lang) && <p className="m-0 line-clamp-3 text-[14px] leading-[22px] text-ink-muted">{pick(post, "excerpt", lang)}</p>}
          <p className="m-0 mt-auto pt-1 text-[13px] text-ink-muted" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
            <time dateTime={post.published_at}>{formatDate(locale, post.published_at)}</time>
            {post.tags.length > 0 && <> · {post.tags.slice(0, 3).map((t) => <bdi key={t} className="me-1.5">#{t}</bdi>)}</>}
          </p>
        </div>
      </article>
    </li>
  )
}

/** Blog index body (all posts or one tag), with tag chips and older/newer paging. */
export async function BlogIndex({ tag, page }: { tag?: string; page: number }) {
  const [t, locale] = await Promise.all([getTranslations("content"), getLocale()])
  const { posts, count } = await listPosts({ tag, limit: PER_PAGE, offset: (page - 1) * PER_PAGE })
  // ponytail: chips = tags on this page of posts (+ the current one); no tag index endpoint.
  const tags = [...new Set([...(tag ? [tag] : []), ...posts.flatMap((p) => p.tags)])].sort()
  const qs = (n: number) => (n > 1 ? `?page=${n}` : "")
  const base = tag ? `/blog/tag/${encodeURIComponent(tag)}` : "/blog"
  return (
    <>
      <TagChips tags={tags} current={tag} all={t("allTags")} label={t("tagsLabel")} />
      {posts.length ? (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] items-start gap-4 p-0">
          {posts.map((p, i) => <Card key={p.slug} post={p} locale={locale} eager={i < 2 && page === 1} />)}
        </ul>
      ) : (
        <p className="m-0 text-ink-muted">{tag ? t("emptyTag") : t("empty")}</p>
      )}
      {count > PER_PAGE && (
        <nav aria-label={t("pagination")} className="flex justify-between gap-4 text-[14px]">
          {page > 1 ? <Link href={`${base}${qs(page - 1)}`} className="text-brand-ink underline underline-offset-2">{t("newer")}</Link> : <span />}
          {page * PER_PAGE < count && <Link href={`${base}${qs(page + 1)}`} className="text-brand-ink underline underline-offset-2">{t("older")}</Link>}
        </nav>
      )}
    </>
  )
}

/** A page or post. Missing AR translation: a note in the page language, then the English article marked lang="en" dir="ltr". */
export function Article({ item, locale, fallbackNote, meta, children }: {
  item: PublicPage & Partial<PublicPost>; locale: string; fallbackNote: string; meta?: ReactNode; children?: ReactNode
}) {
  const lang = shownLang(locale, item.langs)
  const foreign = lang !== locale
  return (
    <>
      {foreign && <p className="m-0 max-w-[70ch] rounded-md border border-line bg-surface px-4 py-3 text-[14px] text-ink-muted">{fallbackNote}</p>}
      <article lang={foreign ? lang : undefined} dir={foreign ? "ltr" : undefined} className="flex max-w-[70ch] flex-col gap-5">
        <header className="flex flex-col gap-3">
          <h1 className="m-0 text-[30px] leading-[38px] font-semibold tracking-[-0.01em] text-balance [&:lang(ar)]:leading-[46px]">{pick(item, "title", lang)}</h1>
          {meta}
        </header>
        {item.cover_image && (
          <div className="overflow-hidden rounded-lg border border-line">
            <Cover src={item.cover_image} sizes="(min-width: 800px) 760px, 100vw" eager />
          </div>
        )}
        {/* Server-rendered markdown, sanitized by the backend allowlist (lib/content.ts there). */}
        <div className="ic-article" dangerouslySetInnerHTML={{ __html: pick(item, "html", lang) }} />
        {children}
      </article>
    </>
  )
}

export const pageParam =(raw?: string) => Math.max(1, Math.min(1000, Number.parseInt(raw ?? "1", 10) || 1))
