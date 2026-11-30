import type { Metadata } from "next"
import { SetPasswordForm } from "@/components/AuthForms"

// The token sits in the URL: keep it out of Referer headers and search engines.
export const metadata: Metadata = { robots: { index: false }, referrer: "no-referrer" }

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return <SetPasswordForm token={(await searchParams).token ?? ""} />
}
