import { getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"
import { contentSitemap } from "@/lib/content"

// ponytail: no menu builder. Fixed slugs, each listed only once its page is published.
const FOOTER_PAGES = ["about", "contact", "terms", "privacy", "shipping-returns"] as const

/** Navy footer: brand line + Blog + the published footer pages. */
export async function Footer() {
  const t = await getTranslations("footer")
  const live = new Set((await contentSitemap().catch(() => ({ pages: [] }))).pages.map((p) => p.slug))
  const link = "text-on-navy-muted no-underline hover:text-on-navy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
  return (
    <footer className="mt-12 bg-navy text-on-navy">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-start justify-between gap-x-12 gap-y-6 px-4 py-8 md:px-8">
        <div className="flex max-w-[44ch] flex-col gap-2">
          <span dir="ltr" className="self-start text-[18px] leading-[24px] font-semibold">i<span className="text-on-navy-muted">Commerce</span></span>
          <p className="m-0 text-[13px] leading-[20px] text-on-navy-muted">{t("tagline")}</p>
        </div>
        <nav aria-label={t("label")}>
          <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0 text-[14px]">
            <li><Link href="/blog" className={link}>{t("blog")}</Link></li>
            {FOOTER_PAGES.filter((s) => live.has(s)).map((s) => (
              <li key={s}><Link href={`/pages/${s}`} className={link}>{t(s)}</Link></li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  )
}
