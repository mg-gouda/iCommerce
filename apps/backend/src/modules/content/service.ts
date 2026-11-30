import { MedusaService } from "@medusajs/framework/utils"
import { Page, Post, SeoSetting } from "./models/content"

class ContentModuleService extends MedusaService({ Page, Post, SeoSetting }) {}

export default ContentModuleService
