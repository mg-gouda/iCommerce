import { model } from "@medusajs/framework/utils"

// P7b: one-time set-password links (vendor invites + vendor/customer resets). Only the sha256 of the token is stored.
// ponytail: lives in the vendor module (customers reuse it) instead of a module of its own for one table.
const PasswordToken = model.define("password_token", {
  id: model.id({ prefix: "pwtok" }).primaryKey(),
  token_hash: model.text().unique(),
  actor_type: model.enum(["vendor", "customer"]),
  email: model.text().index(),
  purpose: model.enum(["invite", "reset"]),
  expires_at: model.dateTime(),
  used_at: model.dateTime().nullable(),
})

export default PasswordToken
