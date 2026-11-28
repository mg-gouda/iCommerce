"use client"

import { useActionState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { bidi, Button, Field, LoginCard } from "@icommerce/ui"
import { Link } from "@/i18n/navigation"
import { requestReset, setPassword, signIn, signUp } from "@/lib/auth-actions"
import type { FormState } from "@/lib/types"
import { FormMessage, useFieldError } from "./FormMessage"
import { CountrySelect } from "./controls"

export function LoginForm({ expired }: { expired?: boolean }) {
  const t = useTranslations("login")
  const locale = useLocale()
  const [state, action, pending] = useActionState(signIn, (expired ? { message: "expired" } : {}) as FormState)
  const err = useFieldError(state)
  return (
    <LoginCard
      className="min-h-dvh"
      action={action}
      noValidate
      sub={t("sub")}
      meta={
        <>
          <Link href="/forgot-password">{t("forgot")}</Link>
          <Link href="/signup">{t("apply")}</Link>
        </>
      }
    >
      <input type="hidden" name="locale" value={locale} />
      <FormMessage state={state} />
      <Field label={t("email")} name="email" type="email" autoComplete="username" placeholder="you@company.com" dir="ltr" required defaultValue={state.values?.email} error={err("email")} />
      <Field label={t("password")} name="password" type="password" autoComplete="current-password" dir="ltr" required error={err("password")} />
      <Button type="submit" variant="primary" block busy={pending}>
        {t("submit")}
      </Button>
    </LoginCard>
  )
}

export function SignupForm() {
  const t = useTranslations("signup")
  const locale = useLocale()
  const [state, action, pending] = useActionState(signUp, {} as FormState)
  const err = useFieldError(state)
  const v = state.values ?? {}
  return (
    <LoginCard
      className="min-h-dvh"
      action={action}
      noValidate
      sub={t("sub")}
      meta={
        <span>
          {t("haveAccount")} <Link href="/login">{t("signIn")}</Link>
        </span>
      }
    >
      <input type="hidden" name="locale" value={locale} />
      <FormMessage state={state} />
      <Field label={t("company")} name="name" autoComplete="organization" required defaultValue={v.name} error={err("name")} />
      <CountrySelect label={t("country")} name="country" required defaultValue={v.country || "EG"} error={err("country")} />
      <Field label={t("phone")} name="phone" type="tel" autoComplete="tel" placeholder="+20 100 000 0000" dir="ltr" defaultValue={v.phone} error={err("phone")} />
      <Field label={t("email")} name="email" type="email" autoComplete="email" placeholder="you@company.com" dir="ltr" required defaultValue={v.email} error={err("email")} />
      <Field label={t("password")} name="password" type="password" autoComplete="new-password" dir="ltr" required help={t("passwordHelp")} error={err("password")} />
      <Button type="submit" variant="primary" block busy={pending}>
        {t("submit")}
      </Button>
    </LoginCard>
  )
}

export function ForgotForm() {
  const t = useTranslations("forgot")
  const locale = useLocale()
  const [state, action, pending] = useActionState(requestReset, {} as FormState)
  const err = useFieldError(state)
  return (
    <LoginCard className="min-h-dvh" action={action} noValidate sub={t("sub")} meta={<Link href="/login">{t("back")}</Link>}>
      <input type="hidden" name="locale" value={locale} />
      <FormMessage state={state} />
      {state.ok ? (
        <p role="status" className="m-0">{t("sent", { email: bidi(state.values?.email ?? "") })}</p>
      ) : (
        <>
          <Field label={t("email")} name="email" type="email" autoComplete="username" placeholder="you@company.com" dir="ltr" required defaultValue={state.values?.email} error={err("email")} />
          <Button type="submit" variant="primary" block busy={pending}>{t("submit")}</Button>
        </>
      )}
    </LoginCard>
  )
}

export function SetPasswordForm({ token }: { token: string }) {
  const t = useTranslations("setPassword")
  const locale = useLocale()
  const [state, action, pending] = useActionState(setPassword, {} as FormState)
  const err = useFieldError(state)
  const dead = !token || state.message === "linkInvalid"
  return (
    <LoginCard className="min-h-dvh" action={action} noValidate sub={t("sub")} meta={dead ? <Link href="/forgot-password">{t("newLink")}</Link> : undefined}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="token" value={token} />
      <FormMessage state={token ? state : { message: t("missing") }} />
      {!dead && (
        <>
          <Field label={t("password")} name="password" type="password" autoComplete="new-password" dir="ltr" required help={t("help")} error={err("password")} />
          <Field label={t("confirm")} name="confirm" type="password" autoComplete="new-password" dir="ltr" required error={err("confirm")} />
          <Button type="submit" variant="primary" block busy={pending}>{t("submit")}</Button>
        </>
      )}
    </LoginCard>
  )
}
