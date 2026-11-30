import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { Footer } from "@/components/Footer"
import { Breadcrumbs, Header } from "@/components/Header"
import { ProductGrid, tileFromProduct } from "@/components/ProductGrid"
import { abs, breadcrumbs, JsonLd, pageMeta } from "@/lib/seo"
import { getCategory, listProducts } from "@/lib/store"

type Props = { params: Promise<{ handle: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getCategory((await params).handle)
  if (!c) return {}
  const [locale, t, { count }] = await Promise.all([getLocale(), getTranslations("category"), listProducts({ category_id: [c.id], limit: 1 })])
  // Empty categories stay out of the index until they hold products.
  return pageMeta({ locale, path: `/c/${c.handle}`, title: c.name, description: t("metaDescription", { name: c.name, count }), noindex: !count })
}

export default async function CategoryPage({ params }: Props) {
  const category = await getCategory((await params).handle)
  if (!category) notFound()
  const [t, locale] = await Promise.all([getTranslations("category"), getLocale()])
  // ponytail: first 48 newest, no pagination until categories hold more (WP migration).
  const { products, count } = await listProducts({ category_id: [category.id], limit: 48 })
  return (
    <>
      <Header />
      <JsonLd data={breadcrumbs([{ name: t("home"), url: abs(locale, "/") }, { name: category.name, url: abs(locale, `/c/${category.handle}`) }])} />
      <main className="mx-auto flex max-w-[1360px] flex-col gap-4 px-4 py-6 md:px-8">
        <Breadcrumbs items={[{ href: "/", label: t("home") }, { label: category.name }]} />
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="m-0 text-[24px] leading-[30px] font-semibold rtl:leading-[36px]">{category.name}</h1>
          <h2 className="m-0 text-[13px] font-normal text-ink-muted">{t("count", { count })}</h2>
        </div>
        {products.length ? <ProductGrid tiles={products.map(tileFromProduct)} /> : <p className="m-0 text-ink-muted">{t("empty")}</p>}
      </main>
      <Footer />
    </>
  )
}
