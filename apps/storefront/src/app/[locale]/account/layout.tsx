import type { Metadata } from "next"
import type { ReactNode } from "react"

// Private pages: never indexed (robots.txt also disallows /*/account).
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function AccountRoot({ children }: { children: ReactNode }) {
  return children
}
