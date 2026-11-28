import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { AUDIT_MODULE } from "../modules/audit"
import type AuditModuleService from "../modules/audit/service"
import { clientIp } from "./rate-limit"

type ActorType = "admin" | "vendor" | "customer" | "system"
export type AuditInput = {
  actor_type: ActorType
  actor_id?: string | null
  action: string
  resource_type: string
  resource_id?: string | null
  data?: Record<string, unknown> | null
  ip?: string | null
}

export const audit = (scope: MedusaContainer, e: AuditInput) => scope.resolve<AuditModuleService>(AUDIT_MODULE).createAuditEvents(e)

const SECRET = /pass|token|secret|key|iban|swift|account|bank|email|phone|note|name|address/i
/** Ids, enums, numbers, booleans only: free text (names, notes, emails) and nested objects never reach the log. */
export function scrub(body: unknown) {
  const out: Record<string, unknown> = {}
  if (!body || typeof body !== "object") return out
  for (const [k, v] of Object.entries(body)) {
    if (SECRET.test(k)) continue
    if (v === null || typeof v === "number" || typeof v === "boolean") out[k] = v
    else if (typeof v === "string" && /^[\w:.-]{1,64}$/.test(v)) out[k] = v
  }
  return out
}

const ACTOR: Record<string, ActorType> = { user: "admin", vendor: "vendor", customer: "customer" }

/** Route middleware: after a 2xx/3xx response, appends `action` on `resource_type` (`:action` → req.params.action). */
export const audited = (action: string, resource_type: string) => (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  let resBody: unknown
  const json = res.json.bind(res)
  res.json = ((b: unknown) => ((resBody = b), json(b))) as typeof res.json
  res.on("finish", () => {
    if (res.statusCode >= 400) return
    const ctx = (req as MedusaRequest & { auth_context?: { actor_id?: string; actor_type?: string } }).auth_context
    // Created resources: the id comes back as the first object in the response ({ fee_tier: { id } }).
    const created = Object.values((resBody ?? {}) as Record<string, { id?: string }>).find((v) => v && typeof v === "object" && "id" in v)?.id
    audit(req.scope, {
      actor_type: ACTOR[ctx?.actor_type ?? ""] ?? "system",
      actor_id: ctx?.actor_id ?? null,
      action: action.replace(":action", String(req.params.action ?? "").replace(/-/g, "_")),
      resource_type,
      resource_id: req.params.id ?? created ?? null,
      data: scrub(req.body),
      ip: clientIp(req),
    }).catch((e) => req.scope.resolve(ContainerRegistrationKeys.LOGGER).error(`audit ${action} failed: ${e.message}`))
  })
  next()
}

type Method = "POST" | "PUT" | "DELETE"
// [method, matcher, action, resource_type]. P7a contract §4.
const ADMIN_AUDIT: [Method, string, string, string][] = [
  ["POST", "/admin/vendors/:id/:action", "vendor.:action", "vendor"], // incl. P7b :id/invite → vendor.invite
  ["POST", "/admin/vendors/invite", "vendor.invite_bulk", "vendor"],
  ["POST", "/admin/companies/:id/:action", "company.:action", "company"],
  ["POST", "/admin/companies/:id", "company.update", "company"],
  ["POST", "/admin/fee-tiers", "fee_tier.create", "fee_tier"],
  ["POST", "/admin/fee-tiers/:id", "fee_tier.update", "fee_tier"],
  ["DELETE", "/admin/fee-tiers/:id", "fee_tier.delete", "fee_tier"],
  ["POST", "/admin/commission-rules", "commission_rule.create", "commission_rule"],
  ["POST", "/admin/commission-rules/:id", "commission_rule.update", "commission_rule"],
  ["DELETE", "/admin/commission-rules/:id", "commission_rule.delete", "commission_rule"],
  ["POST", "/admin/plans", "plan.create", "plan"],
  ["POST", "/admin/plans/:id", "plan.update", "plan"],
  ["POST", "/admin/vendor-subscriptions", "vendor_subscription.create", "vendor_subscription"],
  ["POST", "/admin/vendor-subscriptions/:id/mark-paid", "vendor_subscription.mark_paid", "vendor_subscription"],
  ["POST", "/admin/payout-batches", "payout_batch.create", "payout_batch"],
  ["POST", "/admin/payout-batches/:id/mark-paid", "payout_batch.mark_paid", "payout_batch"],
  ["POST", "/admin/invoices/:id/mark-paid", "invoice.mark_paid", "invoice"],
  ["POST", "/admin/orders/:id/confirm-transfer", "order.confirm_transfer", "order"],
  ["POST", "/admin/vendor-orders/:id/refund", "vendor_order.refund", "order"],
  ["POST", "/admin/sales-org/branches", "sales_branch.create", "sales_branch"],
  ["POST", "/admin/sales-org/branches/:id", "sales_branch.update", "sales_branch"],
  ["DELETE", "/admin/sales-org/branches/:id", "sales_branch.delete", "sales_branch"],
  ["POST", "/admin/sales-org/reps", "sales_rep.create", "sales_rep"],
  ["POST", "/admin/sales-org/reps/:id", "sales_rep.update", "sales_rep"],
  ["DELETE", "/admin/sales-org/reps/:id", "sales_rep.delete", "sales_rep"],
  ["PUT", "/admin/sales-org/assignments", "sales_assignment.set", "sales_assignment"],
  ["DELETE", "/admin/sales-org/assignments/:id", "sales_assignment.delete", "sales_assignment"],
  ["POST", "/admin/chat/conversations/:id/join", "conversation.join", "conversation"],
]

export const auditMiddlewares = ADMIN_AUDIT.map(([method, matcher, action, resource]) => ({
  matcher,
  method: [method],
  middlewares: [audited(action, resource)],
}))
