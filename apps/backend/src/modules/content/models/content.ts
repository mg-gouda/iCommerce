import { model } from "@medusajs/framework/utils"

// P8 contract §1. Bodies are markdown; the store API renders + sanitizes on read (lib/content.ts).
const common = {
  slug: model.text().unique(),
  status: model.enum(["draft", "published"]).default("draft"),
  published_at: model.dateTime().nullable(),
  title_en: model.text().searchable(),
  title_ar: model.text().nullable(),
  body_en: model.text().default(""),
  body_ar: model.text().nullable(),
  seo: model.json().default({}),
}

export const Page = model.define("content_page", { id: model.id({ prefix: "cpage" }).primaryKey(), ...common })

export const Post = model.define("content_post", {
  id: model.id({ prefix: "cpost" }).primaryKey(),
  ...common,
  excerpt_en: model.text().default(""),
  excerpt_ar: model.text().nullable(),
  cover_image: model.text().nullable(),
  author_name: model.text().default("iCommerce"),
  tags: model.array().default([]),
})

// Singleton: first row wins (seed-content or the first GET creates it).
export const SeoSetting = model.define("content_site_seo", {
  id: model.id({ prefix: "cseo" }).primaryKey(),
  title_template_en: model.text().default("%s · iCommerce"),
  title_template_ar: model.text().default("%s · iCommerce"),
  default_og_image: model.text().nullable(),
  default_description_en: model.text().default(""),
  default_description_ar: model.text().default(""),
})
