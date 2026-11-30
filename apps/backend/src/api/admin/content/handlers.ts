import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { auditContent, crud, type Kind, ListQuery, PageBody, PostBody, publishing, uniqueSlug, writeAction } from "../../../lib/content"
import { conflict } from "../../../lib/sales-org"
import { parse } from "../../../lib/parse"

// Pages and posts share every rule (P8 §2); the route files just bind the kind.
const plural = (kind: Kind) => `${kind}s`
const resource = (kind: Kind) => `content_${kind}`

export const list = (kind: Kind) => async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const { q, status, tag, limit, offset } = parse(ListQuery, req.query)
  const filter = {
    ...(status && { status }),
    ...(kind === "post" && tag && { tags: { $contains: [tag] } }),
    ...(q && { $or: [{ title_en: { $ilike: `%${q}%` } }, { slug: { $ilike: `%${q}%` } }] }),
  }
  const [rows, count] = await crud(req.scope, kind).listAndCount(filter, { order: { updated_at: "DESC" }, skip: offset, take: limit })
  res.json({ [plural(kind)]: rows, count, limit, offset })
}

export const create = (kind: Kind) => async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const body = publishing(parse(kind === "page" ? PageBody : PostBody, req.body))
  await uniqueSlug(req.scope, kind, body.slug)
  const row = await crud(req.scope, kind).create(body)
  await auditContent(req, `content.${kind}.${writeAction(undefined, row)}`, resource(kind), row.id)
  res.status(201).json({ [kind]: row })
}

export const retrieve = (kind: Kind) => async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  res.json({ [kind]: await crud(req.scope, kind).retrieve(req.params.id) })
}

export const update = (kind: Kind) => async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const c = crud(req.scope, kind)
  const prev = await c.retrieve(req.params.id)
  const body = publishing(parse((kind === "page" ? PageBody : PostBody).partial(), req.body), prev)
  if (body.slug) await uniqueSlug(req.scope, kind, body.slug, prev.id)
  const row = await c.update({ id: prev.id, ...body })
  await auditContent(req, `content.${kind}.${writeAction(prev, row)}`, resource(kind), row.id)
  res.json({ [kind]: row })
}

export const remove = (kind: Kind) => async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const c = crud(req.scope, kind)
  const prev = await c.retrieve(req.params.id)
  if (prev.status === "published") throw conflict(`Unpublish the ${kind} before deleting it.`)
  await c.delete(prev.id)
  await auditContent(req, `content.${kind}.delete`, resource(kind), prev.id)
  res.json({ id: prev.id, object: resource(kind), deleted: true })
}
