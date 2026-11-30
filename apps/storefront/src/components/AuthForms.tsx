"use client"

import { useActionState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { bidi, Button, Field, LoginCard } from "@icommerce/ui"
import { Link } from "@/i18n/navigation"
import { requestReset, setPassword, signIn, signUp } from "@/lib/account-actions"
import type { FormState } from "@/lib/forms"
import { FormMessage, useFieldError } from "./FormMessage"

const withNext = (path: string, next?: string) => (next ? `${path}?next=${encodeURIComponent(next)}` : path)

export function LoginForm({ next }: { next?: string }) {
  const t = useTranslations("login")
  const [state, action, pending] = useActionState(signIn, {} as FormState)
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
          <span>
            {t("newHere")} <Link href={withNext("/register", next)}>{t("create")}</Link>
          </span>
          <span>
            {t("guestOrder")} <Link href="/track">{t("track")}</Link>
          </span>
        </>
      }
    >
      <input type="hidden" name="locale" value={useLocale()} />
      <input type="hidden" name="next" value={next ?? ""} />
      <FormMessage state={state} />
      <Field label={t("email")} name="email" type="email" autoComplete="username" placeholder="you@example.com" dir="ltr" required defaultValue={state.values?.email} error={err("email")} />
      <Field label={t("password")} name="password" type="password" autoComplete="current-password" dir="ltr" required error={err("password")} />
      <Button type="submit" variant="primary" block busy={pending}>{t("submit")}</Button>
    </LoginCard>
  )
}

export function RegisterForm({ next }: { next?: string }) {
  const t = useTranslations("register")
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
          {t("haveAccount")} <Link href={withNext("/login", next)}>{t("signIn")}</Link>
        </span>
      }
    >
      <input type="hidden" name="locale" value={useLocale()} />
      <input type="hidden" name="next" value={next ?? ""} />
      <FormMessage state={state} />
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("firstName")} name="first_name" autoComplete="given-name" required defaultValue={v.first_name} error={err("first_name")} />
        <Field label={t("lastName")} name="last_name" autoComplete="family-name" required defaultValue={v.last_name} error={err("last_name")} />
      </div>
      <Field label={t("email")} name="email" type="email" autoComplete="email" placeholder="you@example.com" dir="ltr" required defaultValue={v.email} error={err("email")} />
      <Field label={t("password")} name="password" type="password" autoComplete="new-password" dir="ltr" required help={t("passwordHelp")} error={err("password")} />
      <Button type="submit" variant="primary" block busy={pending}>{t("submit")}</Button>
    </LoginCard>
  )
}

export function ForgotForm() {
  const t = useTranslations("forgot")
  const [state, action, pending] = useActionState(requestReset, {} as FormState)
  const err = useFieldError(state)
  return (
    <LoginCard className="min-h-dvh" action={action} noValidate sub={t("sub")} meta={<Link href="/login">{t("back")}</Link>}>
      <input type="hidden" name="locale" value={useLocale()} />
      <FormMessage state={state} />
      {state.ok ? (
        <p role="status" className="m-0">{t("sent", { email: bidi(state.values?.email ?? "") })}</p>
      ) : (
        <>
          <Field label={t("email")} name="email" type="email" autoComplete="username" placeholder="you@example.com" dir="ltr" required defaultValue={state.values?.email} error={err("email")} />
          <Button type="submit" variant="primary" block busy={pending}>{t("submit")}</Button>
        </>
      )}
    </LoginCard>
  )
}

export function SetPasswordForm({ token }: { token: string }) {
  const t = useTranslations("setPassword")
  const [state, action, pending] = useActionState(setPassword, {} as FormState)
  const err = useFieldError(state)
  const dead = !token || state.message === "linkInvalid"
  return (
    <LoginCard className="min-h-dvh" action={action} noValidate sub={t("sub")} meta={dead ? <Link href="/forgot-password">{t("newLink")}</Link> : undefined}>
      <input type="hidden" name="locale" value={useLocale()} />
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
