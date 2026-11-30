import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ContentScreen, SeoDefaults } from "../../content"

const PagesPage = () => (
  <div className="flex flex-col gap-4">
    <ContentScreen kind="page" title="Pages" />
    <SeoDefaults />
  </div>
)

export const config = defineRouteConfig({ label: "Pages" })
export default PagesPage
