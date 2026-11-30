import { MedusaService } from "@medusajs/framework/utils"
import PasswordToken from "./models/password-token"
import Vendor from "./models/vendor"
import VendorUser from "./models/vendor-user"

class VendorModuleService extends MedusaService({ Vendor, VendorUser, PasswordToken }) {}

export default VendorModuleService
