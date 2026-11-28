import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { AUDIT_MODULE } from "../../../modules/audit"
import type AuditModuleService from "../../../modules/audit/service"
import { listQuery, parse } from "../../../lib/parse"

const List = z.object({
  actor_type: z.enum(["admin", "vendor", "customer", "system"]).optional(),
  actor_id: z.string().optional(),
  action: z.string().optional(),
  resource_type: z.string().optional(),
  resource_id: z.string().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  ...listQuery,
})

// Read-only on purpose: the audit log has no update/delete routes.
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { from, to, limit, offset, ...f } = parse(List, req.query)
  const filters = {
    ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)),
    ...((from || to) && { created_at: { ...(from && { $gte: from }), ...(to && { $lte: to }) } }),
  }
  const [audit_events, count] = await req.scope
    .resolve<AuditModuleService>(AUDIT_MODULE)
    .listAndCountAuditEvents(filters, { order: { created_at: "DESC" }, skip: offset, take: limit })
  res.json({ audit_events, count, limit, offset })
}
