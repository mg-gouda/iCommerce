import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { contentSvc, siteSeo } from "../lib/content"

// medusa exec ./src/scripts/seed-content.ts — idempotent (matches by slug; existing pages are never touched).
// SiteSeo defaults + DRAFT stubs for the footer pages. Publishing them is the owner's call.
const STUBS: [slug: string, en: string, ar: string][] = [
  ["about", "About iCommerce", "عن iCommerce"],
  ["contact", "Contact us", "تواصل معنا"],
  ["terms", "Terms of use", "شروط الاستخدام"],
  ["privacy", "Privacy policy", "سياسة الخصوصية"],
  ["shipping-returns", "Shipping and returns", "الشحن والإرجاع"],
]
const BODY_EN = "> **Placeholder.** The owner writes this page before publishing it.\n\nReplace this text in Admin → Pages."
const BODY_AR = "> **نص مؤقت.** يكتب المالك محتوى هذه الصفحة قبل نشرها.\n\nاستبدل هذا النص من لوحة الإدارة ← الصفحات."

export default async function seedContent({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const svc = contentSvc(container)

  const seo = await siteSeo(container)
  if (!seo.default_description_en) {
    await svc.updateSeoSettings({
      id: seo.id,
      default_description_en: "Buy from Egyptian manufacturers: wholesale for companies, retail for everyone.",
      default_description_ar: "اشترِ من المصنّعين المصريين: جملة للشركات وتجزئة للجميع.",
    })
  }

  const have = new Set((await svc.listPages({ slug: STUBS.map(([s]) => s) }, { select: ["slug"] })).map((p) => p.slug))
  const todo = STUBS.filter(([slug]) => !have.has(slug))
  if (todo.length) await svc.createPages(todo.map(([slug, title_en, title_ar]) => ({ slug, title_en, title_ar, body_en: BODY_EN, body_ar: BODY_AR, status: "draft" as const })))
  logger.info(`seed-content: SiteSeo ready, ${todo.length} draft page stub(s) created (${have.size} already there)`)
}
