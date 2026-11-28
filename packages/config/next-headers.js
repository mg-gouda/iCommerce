// P7a security headers for both Next apps (next.config `headers()`).
// ponytail: script-src keeps 'unsafe-inline' (Next's inline bootstrap scripts) instead of per-request nonces, which
// would force every page dynamic. No 'unsafe-eval' in production (dev needs it for React Refresh).
const dev = process.env.NODE_ENV !== "production"

// Types: next-headers.d.ts
export function securityHeaders({ backend }) {
  const origin = new URL(backend).origin
  // TalkJS: SDK script from cdn, inbox iframe from app, websocket + REST on *.talkjs.com.
  const talk = "https://*.talkjs.com"
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${talk}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // https: images: vendor descriptions may embed any https image (sanitized to <img src alt> only).
    `img-src 'self' data: blob: https: ${origin}`,
    "font-src 'self' data:",
    `connect-src 'self' ${origin} ${talk} wss://*.talkjs.com${dev ? " ws:" : ""}`,
    `frame-src ${talk}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ")
  const headers = [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
    { key: "X-Frame-Options", value: "DENY" },
    ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
  ]
  return [{ source: "/:path*", headers }]
}
