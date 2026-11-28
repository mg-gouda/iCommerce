import { MedusaService } from "@medusajs/framework/utils"
import AuditEvent from "./models/audit-event"

class AuditModuleService extends MedusaService({ AuditEvent }) {}

export default AuditModuleService
