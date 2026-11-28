import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"
import { securityHeaders } from "@icommerce/config/next-headers"

const backend = new URL(process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ?? "http://localhost:9000")

const config: NextConfig = {
  poweredByHeader: false,
  headers: async () => securityHeaders({ backend: backend.href }),
  transpilePackages: ["@icommerce/ui", "@icommerce/sdk"],
  images: {
    remotePatterns: [
      { protocol: backend.protocol.replace(":", "") as "http" | "https", hostname: backend.hostname, port: backend.port, pathname: "/static/**" },
      // P7b: image CDN (R2 + CDN at deploy), e.g. IMAGE_REMOTE_PATTERNS="https://cdn.example.com/**".
      ...(process.env.IMAGE_REMOTE_PATTERNS ?? "").split(",").filter(Boolean).map((u) => new URL(u.trim())),
    ],
    // CDN already resizes → IMAGE_UNOPTIMIZED=1 skips the Next optimizer.
    unoptimized: process.env.IMAGE_UNOPTIMIZED === "1",
    // ponytail: dev backend serves files from localhost; Next 16 refuses local IPs unless allowed. R2/CDN in staging → false.
    dangerouslyAllowLocalIP: ["localhost", "127.0.0.1"].includes(backend.hostname),
  },
}

export default createNextIntlPlugin()(config)
