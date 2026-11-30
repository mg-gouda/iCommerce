import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import type { Marked } from "marked" with { "resolution-mode": "import" }
import sanitizeHtml from "sanitize-html"
import { CONTENT_MODULE } from "../modules/content"
import type ContentModuleService from "../modules/content/service"
import { audit } from "./audit"
import { conflict } from "./sales-org"
import { clientIp } from "./rate-limit"

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
export type Kind = "page" | "post"
export const contentSvc = (scope: MedusaContainer): ContentModuleService => scope.resolve(CONTENT_MODULE)

// ---- Markdown → sanitized HTML (P8 §1). Raw HTML tokens are dropped by the renderer, then sanitize-html allowlists the rest.
// marked is ESM-only and this compiles to CJS → loaded once via dynamic import.
let md: Promise<Marked> | undefined
const marked = () => (md ??= import("marked").then((m) => new m.Marked({ gfm: true, renderer: { html: () => "" } })))
const fileHost = () => `${(process.env.BACKEND_URL || "http://localhost:9000").replace(/\/$/, "")}/static/`
const siteHost = () => (process.env.STOREFRONT_URL || "http://localhost:3000").replace(/\/$/, "")
const OPTIONS = (): sanitizeHtml.IOptions => ({
  allowedTags: ["h2", "h3", "h4", "p", "br", "hr", "ul", "ol", "li", "a", "strong", "em", "blockquote", "code", "pre", "img", "table", "thead", "tbody", "tr", "th", "td"],
  allowedAttributes: { a: ["href", "rel"], img: ["src", "alt", "title"] },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowProtocolRelative: false,
  transformTags: {
    h1: "h2", h5: "h4", h6: "h4",
    a: (tagName, attribs) => {
      const external = /^https?:\/\//i.test(attribs.href ?? "") && !attribs.href.startsWith(siteHost())
      return { tagName, attribs: { ...attribs, rel: external ? "noopener nofollow" : "noopener" } }
    },
    img: (tagName, attribs) => {
      const src = attribs.src ?? ""
      const ok = src.startsWith(fileHost()) || /^https:\/\//i.test(src)
      return { tagName, attribs: { ...attribs, src: ok ? src : "" } }
    },
  },
  exclusiveFilter: (f) => f.tag === "img" && !f.attribs.src,
})
export const renderMarkdown = async (src?: string | null) => (src ? sanitizeHtml((await marked()).parse(src, { async: false }) as string, OPTIONS()) : null)

// ---- Validation
export const RESERVED = ["account", "cart", "checkout", "search", "login", "register", "p", "c", "v", "blog", "pages", "tag", "order", "track", "api", "admin", "sitemap", "forgot-password", "set-password", "en", "ar"]
const slug = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug: lowercase letters, digits and single hyphens")
  .max(80)
  .refine((s) => !RESERVED.includes(s), "Slug is reserved")
const optText = (max: number) => z.string().max(max).nullable().optional()
const Seo = z
  .object({
    meta_title_en: optText(120), meta_title_ar: optText(120), meta_description_en: optText(320), meta_description_ar: optText(320),
    og_image: z.string().url().nullable().optional(), canonical: z.string().url().nullable().optional(), noindex: z.boolean().optional(),
  })
  .strict()
const base = {
  slug,
  status: z.enum(["draft", "published"]).optional(),
  published_at: z.coerce.date().nullable().optional(),
  title_en: z.string().trim().min(1).max(200),
  title_ar: optText(200),
  body_en: z.string().max(200_000).optional(),
  body_ar: optText(200_000),
  seo: Seo.optional(),
}
export const PageBody = z.object(base).strict()
export const PostBody = z
  .object({
    ...base,
    excerpt_en: z.string().max(500).optional(),
    excerpt_ar: optText(500),
    cover_image: z.string().url().nullable().optional(),
    author_name: z.string().trim().min(1).max(120).optional(),
    tags: z.array(z.string().trim().toLowerCase().regex(/^[\p{L}\p{N}-]{1,40}$/u, "Tag: letters, digits, hyphens")).max(10).optional(),
  })
  .strict()
export const ListQuery = z.object({
  q: z.string().trim().optional(),
  status: z.enum(["draft", "published"]).optional(),
  tag: z.string().trim().toLowerCase().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})
export const SeoBody = z
  .object({
    title_template_en: z.string().includes("%s").max(120), title_template_ar: z.string().includes("%s").max(120),
    default_og_image: z.string().url().nullable(), default_description_en: z.string().max(320), default_description_ar: z.string().max(320),
  })
  .partial()
  .strict()

// ---- Service plumbing (pages and posts share every rule)
type Svc = ContentModuleService
export const crud = (scope: MedusaContainer, kind: Kind) => {
  const s = contentSvc(scope) as Svc & Record<string, (...a: unknown[]) => Promise<any>> // eslint-disable-line @typescript-eslint/no-explicit-any
  const P = kind === "page" ? "Pages" : "Posts"
  return {
    listAndCount: (f: Row, c: Row) => s[`listAndCount${P}`](f, c) as Promise<[Row[], number]>,
    list: (f: Row, c?: Row) => s[`list${P}`](f, c) as Promise<Row[]>,
    create: (d: Row) => s[`create${P}`](d) as Promise<Row>,
    update: (d: Row) => s[`update${P}`](d) as Promise<Row>,
    delete: (id: string) => s[`delete${P}`](id) as Promise<void>,
    retrieve: async (id: string) => {
      const [row] = await s[`list${P}`]({ id })
      if (!row) throw new MedusaError(MedusaError.Types.NOT_FOUND, `${kind} "${id}" not found`)
      return row as Row
    },
  }
}

export async function uniqueSlug(scope: MedusaContainer, kind: Kind, slug: string, self?: string) {
  if ((await crud(scope, kind).list({ slug }, { select: ["id"] })).some((r) => r.id !== self)) throw conflict(`Slug "${slug}" is already used.`)
}

/** Publishing stamps published_at once (a set date = scheduled); unpublishing keeps it. */
export function publishing<T extends Row>(body: T, prev?: Row) {
  const status = body.status ?? prev?.status ?? "draft"
  const published_at = body.published_at !== undefined ? body.published_at : (prev?.published_at ?? null)
  return { ...body, status, published_at: status === "published" && !published_at ? new Date() : published_at }
}

/** Audit action for a write: create | publish | unpublish | update. */
export const writeAction = (prev: Row | undefined, next: Row) =>
  !prev ? (next.status === "published" ? "publish" : "create")
  : prev.status !== next.status ? (next.status === "published" ? "publish" : "unpublish")
  : "update"

/** P7a audit log, ids only (content text never reaches the log). */
export function auditContent(req: AuthenticatedMedusaRequest, action: string, resource_type: string, resource_id: string | null) {
  return audit(req.scope, { actor_type: "admin", actor_id: req.auth_context?.actor_id ?? null, action, resource_type, resource_id, data: {}, ip: clientIp(req) })
    .catch((e) => req.scope.resolve(ContainerRegistrationKeys.LOGGER).error(`audit ${action} failed: ${e.message}`))
}

// ---- Store side
export const liveFilter = () => ({ status: "published", published_at: { $lte: new Date() } })
/** Published + published_at ≤ now, else 404 (drafts and scheduled items look missing). */
export async function liveOr404(scope: MedusaContainer, kind: Kind, slug: string) {
  const [row] = await crud(scope, kind).list({ ...liveFilter(), slug })
  if (!row) throw new MedusaError(MedusaError.Types.NOT_FOUND, `${kind} "${slug}" not found`)
  return row
}

/** AR counts as present only with both title and body. */
export const langsOf = (r: Row) => (r.title_ar && r.body_ar ? ["en", "ar"] : ["en"])

export const shapeListItem = (r: Row) => ({
  slug: r.slug, title_en: r.title_en, title_ar: r.title_ar ?? null, excerpt_en: r.excerpt_en, excerpt_ar: r.excerpt_ar ?? null,
  cover_image: r.cover_image ?? null, author_name: r.author_name, tags: r.tags ?? [], published_at: r.published_at, updated_at: r.updated_at, langs: langsOf(r),
})

/** Public item: rendered HTML instead of markdown; AR fields null when the AR translation is missing. */
export async function shapePublic(r: Row, kind: Kind) {
  const ar = langsOf(r).includes("ar")
  return {
    id: r.id, slug: r.slug, title_en: r.title_en, title_ar: ar ? r.title_ar : null, html_en: (await renderMarkdown(r.body_en)) ?? "", html_ar: ar ? await renderMarkdown(r.body_ar) : null,
    seo: r.seo ?? {}, published_at: r.published_at, updated_at: r.updated_at, langs: langsOf(r),
    ...(kind === "post" && { excerpt_en: r.excerpt_en, excerpt_ar: ar ? (r.excerpt_ar ?? null) : null, cover_image: r.cover_image ?? null, author_name: r.author_name, tags: r.tags ?? [] }),
  }
}

export async function siteSeo(scope: MedusaContainer) {
  const s = contentSvc(scope)
  const [row] = await s.listSeoSettings({}, { take: 1, order: { created_at: "ASC" } })
  return row ?? (await s.createSeoSettings({}))
}
export const shapeSeo = (r: Row) => ({
  title_template_en: r.title_template_en, title_template_ar: r.title_template_ar, default_og_image: r.default_og_image ?? null,
  default_description_en: r.default_description_en, default_description_ar: r.default_description_ar, updated_at: r.updated_at,
})
