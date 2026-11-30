"use server"

import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { api, ApiError, routeLocale, TOKEN_COOKIE } from "./api"
import type { FormState } from "./types"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

async function setToken(token: string) {
  ;(await cookies()).set(TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24, // Medusa JWTs expire after 1 day by default
  })
}

// Vendor's IP forwarded: the backend rate-limits failed logins per IP.
const login = async (email: string, password: string) => {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim()
  return api<{ token: string }>("/auth/vendor/emailpass", { method: "POST", body: JSON.stringify({ email, password }), headers: ip ? { "x-forwarded-for": ip } : {} })
}

// A login token for an identity that never applied has no actor yet → no vendor to load.
const hasActor = (token: string) => !!JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).actor_id

export async function signIn(_prev: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "").trim()
  const password = String(fd.get("password") ?? "")
  const values = { email }
  if (!EMAIL.test(email)) return { values, fieldErrors: { email: "email" } }
  if (!password) return { values, fieldErrors: { password: "passwordRequired" } }
  let token: string
  try {
    token = (await login(email, password)).token
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return { values, message: "badLogin" }
    if (e instanceof ApiError && e.status === 429) return { values, message: "tooManyLogins" }
    throw e
  }
  if (!hasActor(token)) return { values, message: "noStore" }
  await setToken(token)
  redirect(`/${routeLocale(fd)}/dashboard`)
}

export async function signUp(_prev: FormState, fd: FormData): Promise<FormState> {
  const get = (k: string) => String(fd.get(k) ?? "").trim()
  const values = { email: get("email"), name: get("name"), country: get("country"), phone: get("phone") }
  const password = String(fd.get("password") ?? "")
  const fieldErrors: Record<string, string> = {}
  if (!values.name) fieldErrors.name = "companyRequired"
  if (!EMAIL.test(values.email)) fieldErrors.email = "email"
  if (password.length < 8) fieldErrors.password = "passwordShort"
  if (!/^[A-Z]{2}$/.test(values.country)) fieldErrors.country = "country"
  if (values.phone && !/^\+?[0-9 ()-]{7,20}$/.test(values.phone)) fieldErrors.phone = "phone"
  if (Object.keys(fieldErrors).length) return { values, fieldErrors }

  let token: string
  try {
    token = (await api<{ token: string }>("/auth/vendor/emailpass/register", {
      method: "POST",
      body: JSON.stringify({ email: values.email, password }),
    })).token
  } catch (e) {
    // Identity exists (earlier half-finished sign-up, or a buyer account): its login token can still apply.
    if (!(e instanceof ApiError && e.status === 401)) throw e
    try {
      token = (await login(values.email, password)).token
    } catch {
      return { values, fieldErrors: { email: "emailTaken" } }
    }
    if (hasActor(token)) return { values, fieldErrors: { email: "alreadyVendor" } }
  }

  try {
    await api("/vendors", {
      method: "POST",
      token,
      body: JSON.stringify({ name: values.name, country: values.country, phone: values.phone || null }),
    })
  } catch (e) {
    if (e instanceof ApiError && /handle/.test(e.message)) return { values, fieldErrors: { name: "nameTaken" } }
    if (e instanceof ApiError) return { values, message: e.message }
    throw e
  }
  // Registration token has no actor; log in again for one that carries the new vendor_user.
  await setToken((await login(values.email, password)).token)
  redirect(`/${routeLocale(fd)}/dashboard`)
}

export async function signOut(fd: FormData) {
  ;(await cookies()).delete(TOKEN_COOKIE)
  redirect(`/${routeLocale(fd)}/login`)
}

// P7b: forgot password → always the same "sent" state (backend 204s for unknown emails too).
export async function requestReset(_prev: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "").trim()
  if (!EMAIL.test(email)) return { values: { email }, fieldErrors: { email: "email" } }
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim()
  try {
    await api("/password/forgot", {
      method: "POST",
      body: JSON.stringify({ actor_type: "vendor", email, locale: routeLocale(fd) }),
      headers: ip ? { "x-forwarded-for": ip } : {},
    })
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) return { values: { email }, message: "tooMany" }
    throw e
  }
  return { ok: true, values: { email } }
}

/** Invite + reset links land here: set the password, then sign in with it. */
export async function setPassword(_prev: FormState, fd: FormData): Promise<FormState> {
  const password = String(fd.get("password") ?? "")
  if (password.length < 8) return { fieldErrors: { password: "passwordShort" } }
  if (password !== fd.get("confirm")) return { fieldErrors: { confirm: "passwordMismatch" } }
  let token: string
  try {
    const { email } = await api<{ email: string }>("/password/reset", { method: "POST", body: JSON.stringify({ token: String(fd.get("token") ?? ""), password }) })
    token = (await login(email, password)).token
  } catch (e) {
    if (e instanceof ApiError && e.status === 400) return { message: "linkInvalid" }
    throw e
  }
  if (!hasActor(token)) return { message: "noStore" }
  await setToken(token)
  redirect(`/${routeLocale(fd)}/dashboard`)
}
