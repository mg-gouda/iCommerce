import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ContentScreen } from "../../content"

const BlogPage = () => <ContentScreen kind="post" title="Blog" />

export const config = defineRouteConfig({ label: "Blog" })
export default BlogPage
