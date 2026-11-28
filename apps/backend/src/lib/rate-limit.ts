import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import Redis from "ioredis"

// Fixed window counters: Redis (shared across instances) when REDIS_URL is set, else per-process memory (dev/tests).
const WINDOW = 60 * 60 * 1000
const MAX = 10
const PREFIX = "rl:"
type Opts = { max?: number; window?: number }

const mem = new Map<string, { n: number; reset: number }>()
let redis: Redis | null | undefined
const client = () => (redis === undefined ? (redis = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL) : null) : redis)

/** Caller IP. ponytail: first X-Forwarded-For hop (the Next apps forward the shopper's IP) is trusted as-is; the edge proxy must overwrite it. */
export const clientIp = (req: MedusaRequest) => String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() || req.ip || "?"

/** Rate-limit key for a guest order lookup: the caller's IP.
 *  No per-order-number key on purpose: order numbers are sequential, so a per-order cap would let anyone lock real
 *  buyers out of tracking/receipt upload by guessing wrong emails. Guessing the exact email is the real barrier. */
export function guestKeys(req: MedusaRequest, _display_id?: unknown) { // eslint-disable-line @typescript-eslint/no-unused-vars
  return [`ip:${clientIp(req)}`]
}

/** Seconds until the first exhausted key resets; 0 when no key used up `max` hits in its window. */
export async function retryAfter(keys: string[], { max = MAX }: Opts = {}) {
  const r = client()
  let wait = 0
  for (const k of keys) {
    let n = 0
    let ms = 0
    if (r) {
      const res = await r.multi().get(PREFIX + k).pttl(PREFIX + k).exec()
      n = Number(res?.[0]?.[1] ?? 0)
      ms = Number(res?.[1]?.[1] ?? 0)
    } else {
      const h = mem.get(k)
      if (h && h.reset > Date.now()) [n, ms] = [h.n, h.reset - Date.now()]
    }
    if (n >= max) wait = Math.max(wait, Math.ceil(ms / 1000), 1)
  }
  return wait
}

/** True when any key used up its `max` attempts in the current window. */
export const limited = async (keys: string[], opts?: Opts) => (await retryAfter(keys, opts)) > 0

export async function hit(keys: string[], { window = WINDOW }: Opts = {}) {
  const r = client()
  if (r) {
    const m = r.multi()
    // SET NX starts the window once; INCR keeps the TTL.
    for (const k of keys) m.set(PREFIX + k, 0, "PX", window, "NX").incr(PREFIX + k)
    await m.exec()
    return
  }
  const now = Date.now()
  if (mem.size > 10_000) for (const [k, h] of mem) if (h.reset <= now) mem.delete(k)
  for (const k of keys) {
    const h = mem.get(k)
    if (h && h.reset > now) h.n++
    else mem.set(k, { n: 1, reset: now + window })
  }
}

/** 429 `{ type: "rate_limited" }` + Retry-After. */
export function tooMany(res: MedusaResponse, wait: number) {
  res.setHeader("Retry-After", String(wait))
  res.status(429).json({ type: "rate_limited", message: "Too many attempts. Try again later." })
}

type Limit = Opts & {
  /** Bucket key; default = caller IP. */
  key?: (req: MedusaRequest) => string
  /** Count only responses ≥ 400 (logins: a correct password never locks anyone out). */
  failuresOnly?: boolean
}

/** Route middleware: `name` + key bucket, `max` hits per `window`, then 429. */
export const rateLimit = (name: string, { key = clientIp, failuresOnly, ...opts }: Limit) =>
  async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    try {
      const keys = [`${name}:${key(req)}`]
      const wait = await retryAfter(keys, opts)
      if (wait) return tooMany(res, wait)
      if (failuresOnly) res.on("finish", () => void (res.statusCode >= 400 && hit(keys, opts).catch(() => {})))
      else await hit(keys, opts)
      next()
    } catch (e) {
      next(e)
    }
  }

/** Signed-in actor id, else IP. */
export const actorKey = (req: MedusaRequest) => (req as MedusaRequest & { auth_context?: { actor_id?: string } }).auth_context?.actor_id || clientIp(req)
