import { ArrowRight, Circle, CircleCheck } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"
import { vendorApi } from "@/lib/api"
import { dismissOnboarding } from "@/lib/store-actions"
import type { Onboarding as State } from "@/lib/types"
import { panel } from "./PageHeader"

const HREF = {
  profile: "/dashboard/settings",
  logo: "/dashboard/settings",
  payout: "/dashboard/settings#payout",
  product: "/dashboard/products/new",
  shipping: "/dashboard/settings/shipping",
} as const

/** P7b: first-run checklist on the dashboard. Gone once every step is done or the vendor hides it. */
export async function Onboarding() {
  const { steps } = await vendorApi<State>("/vendors/me/onboarding")
  if (!steps) return null
  const list = (Object.keys(HREF) as (keyof typeof HREF)[]).map((k) => ({ k, done: steps[k] }))
  const done = list.filter((s) => s.done).length
  if (done === list.length) return null
  const t = await getTranslations("onboarding")
  return (
    <section aria-labelledby="onboarding" className={`${panel} flex flex-col gap-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="onboarding" className="m-0 text-[20px] leading-[28px] font-semibold">{t("title")}</h2>
          <p className="m-0 text-[13px] leading-[18px] text-ink-muted">{t("progress", { done, total: list.length })}</p>
        </div>
        <form action={dismissOnboarding}>
          <button type="submit" className="ic-btn ic-btn--ghost ic-btn--sm">{t("dismiss")}</button>
        </form>
      </div>
      <div aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-brand" style={{ inlineSize: `${(done / list.length) * 100}%` }} />
      </div>
      <ol className="m-0 flex list-none flex-col p-0">
        {list.map(({ k, done }) => (
          <li key={k} className="border-b border-line last:border-b-0">
            {done ? (
              <div className="flex items-center gap-3 py-2.5 text-ink-muted">
                <CircleCheck size={20} aria-hidden className="flex-none text-success" />
                <span className="min-w-0 flex-1 line-through decoration-line-strong">{t(`steps.${k}`)}</span>
                <span className="text-[13px] font-medium text-success">{t("done")}</span>
              </div>
            ) : (
              <Link
                href={HREF[k]}
                className="group flex items-center gap-3 rounded-md py-2.5 text-ink no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <Circle size={20} aria-hidden className="flex-none text-ink-muted" />
                <span className="min-w-0 flex-1 font-medium group-hover:underline">{t(`steps.${k}`)}</span>
                <span className="sr-only">{t("todo")}</span>
                <ArrowRight size={16} aria-hidden className="flex-none text-ink-muted rtl:-scale-x-100" />
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
