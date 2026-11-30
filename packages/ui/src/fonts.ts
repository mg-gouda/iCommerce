import { IBM_Plex_Mono, IBM_Plex_Sans, IBM_Plex_Sans_Arabic } from "next/font/google"

const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-sans" })
// P7b perf: only Latin (one variable file) is preloaded. Arabic + mono load on demand via unicode-range / first use, so
// English pages never fetch them. Arabic ships 400 + 600 only (~35 KB each): `font-medium` renders as 400 in Arabic script,
// which kept /ar Lighthouse ≥ 90 (3 weights = 87–92). `swap` + size-adjusted fallbacks keep CLS ≈ 0.
const arabic = IBM_Plex_Sans_Arabic({ subsets: ["arabic"], weight: ["400", "600"], variable: "--font-plex-arabic", preload: false })
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", preload: false })

/** Put on <html>: exposes the --font-plex-* variables theme.css reads. */
export const fontVariables = `${sans.variable} ${arabic.variable} ${mono.variable}`
