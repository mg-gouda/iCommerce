import type { Metadata } from "next"
import type { ReactNode } from "react"
import { NextIntlClientProvider } from "next-intl"
import { getLocale, getTranslations } from "next-intl/server"
import { fontVariables } from "@icommerce/ui/fonts"
import { routing } from "@/i18n/routing"
import { abs, JsonLd, SITE } from "@/lib/seo"
import "../globals.css"

export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }))

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta")
  return { metadataBase: new URL(SITE), title: { default: t("title"), template: "%s · iCommerce" }, description: t("description") }
}

export default async function LocaleLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale()
  const t = await getTranslations("meta")
  return (
    <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className={fontVariables}>
      <body className="ic-root">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <JsonLd
          data={[
            { "@context": "https://schema.org", "@type": "Organization", "@id": `${SITE}/#org`, name: "iCommerce", url: SITE, description: t("description") },
            {
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: "iCommerce",
              url: abs(locale, "/"),
              inLanguage: locale,
              publisher: { "@id": `${SITE}/#org` },
              potentialAction: { "@type": "SearchAction", target: `${abs(locale, "/search")}?q={search_term_string}`, "query-input": "required name=search_term_string" },
            },
          ]}
        />
      </body>
    </html>
  )
}
