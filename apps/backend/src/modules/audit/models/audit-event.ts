import { model } from "@medusajs/framework/utils"

// Append-only: no update/delete routes. `data` carries ids/enums/numbers only (see lib/audit.ts scrub).
const AuditEvent = model
  .define("audit_event", {
    id: model.id({ prefix: "aud" }).primaryKey(),
    actor_type: model.enum(["admin", "vendor", "customer", "system"]),
    actor_id: model.text().nullable(),
    action: model.text(),
    resource_type: model.text(),
    resource_id: model.text().nullable(),
    data: model.json().nullable(),
    ip: model.text().nullable(),
  })
  .indexes([{ on: ["resource_type", "resource_id"] }, { on: ["action"] }, { on: ["actor_id"] }, { on: ["created_at"] }])

export default AuditEvent
