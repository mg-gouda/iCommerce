# P8 Content: pages, blog, SEO

Conventions are as in p1–p7: ISO timestamps, errors `{ type, message }`, admin routes require an admin user, public store routes need the publishable key. Scope comes from the roadmap §P8 and architecture decision 17. This is new content authored in admin; nothing is migrated from WP.

## 1. Module `content`

```
Page { id, slug (unique, [a-z0-9-], ≤80), status: "draft"|"published", published_at | null,
       title_en, title_ar | null, body_en (markdown), body_ar | null,
       seo: { meta_title_en?, meta_title_ar?, meta_description_en?, meta_description_ar?, og_image?, canonical?, noindex?: bool },
       created_at, updated_at }
Post = Page + { excerpt_en, excerpt_ar | null, cover_image | null, author_name, tags: string[] (lowercase, ≤10) }
SiteSeo (single row) { title_template_en: "%s · iCommerce", title_template_ar: "%s · iCommerce", default_og_image | null,
                       default_description_en, default_description_ar }
```

Rules:
- **Publishing:** publishing sets `published_at = now` if it's null. Setting a future `published_at` schedules the item, so it isn't public until then. Unpublishing returns the item to draft and keeps `published_at`.
- **Arabic fallback:** an item whose AR fields are null renders the EN content on `/ar`, with `lang="en" dir="ltr"` on the article and `hreflang` only for `en`. The sitemap lists only the languages that have content.
- **Slugs:** slugs are shared across languages. Reserved slugs (`account`, `cart`, `checkout`, `search`, `login`, `p`, `c`, `v`, `blog`, `pages`, …) → 400.
- **Markdown:** rendered server-side to HTML, then sanitized with the existing `sanitize-html` allowlist. Allowed: headings h2–h4, p, lists, a (with `rel="noopener"`; external links also get `nofollow`), strong/em, blockquote, code/pre, img (only `src` from our file module host or https), and tables. No raw HTML passes through.
  - Use one small Markdown dependency (`marked`) at most, or none if one already exists in the repo.
- **Images:** uploaded through the existing admin file upload. No new storage.

## 2. Routes

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET/POST | `/admin/content/pages` | admin | list (`q`, `status`, pagination) / create |
| GET/POST/DELETE | `/admin/content/pages/:id` | admin | delete = hard delete (drafts) or 409 if published; unpublish first |
| GET/POST | `/admin/content/posts` | admin | same + `tag` filter |
| GET/POST/DELETE | `/admin/content/posts/:id` | admin | |
| GET/POST | `/admin/content/seo` | admin | SiteSeo singleton |
| GET | `/store/content/pages/:slug` | public | published + `published_at ≤ now` only, else 404. Returns rendered sanitized `html_en`/`html_ar`, not markdown |
| GET | `/store/content/posts` | public | `tag`, `limit` ≤ 24, `offset`; newest first; no bodies |
| GET | `/store/content/posts/:slug` | public | as pages, plus prev/next slugs |
| GET | `/store/content/seo` | public | SiteSeo |
| GET | `/store/content/sitemap` | public | `{ pages: [{slug, updated_at, langs}], posts: [...] }` for the sitemap |

All admin mutations are written to the P7a audit log (`content.page.publish`, …; ids only).

## 3. Admin UI
- **Pages** and **Blog** screens follow the same list and inline-expand pattern as Companies/Vendors.
- **Editor:**
  - EN | AR tabs; the AR textarea has `dir="rtl"`
  - Markdown textarea with a live preview, rendered by the **same** server renderer via a preview endpoint `POST /admin/content/preview { markdown } → { html }`
  - SEO fields per language, with a character count (title ≤ 60, description ≤ 160) and a search-result snippet preview
  - status, slug, image upload
- **SEO defaults:** one small form.

## 4. Storefront
- **Routes:** `/[locale]/pages/[slug]`, `/[locale]/blog` (index: cards with cover, title, excerpt, date, tags, and tag filter chips), `/[locale]/blog/[slug]`, and `/[locale]/blog/tag/[tag]`.
- **Metadata:**
  - `<title>` comes from the SiteSeo template, and meta description, canonical, `hreflang` and OG/Twitter come from the item, else the site defaults.
  - JSON-LD: `Article`/`BlogPosting` (headline, datePublished, dateModified, author, image, inLanguage) on posts, `WebPage` on pages, and `BreadcrumbList` on both.
  - `noindex` when the item's `seo.noindex` is set.
- **Sitemap:** extend the P7b sitemap with a pages and posts section, using `lastmod` = `updated_at`.
- **Footer:** link to Blog. Footer page links come from a fixed slug list (`about`, `contact`, `terms`, `privacy`, `shipping-returns`) when those pages exist. `// ponytail:` no menu builder.
- **Prose styling:** use the design tokens, a 65–75ch measure, logical properties, RTL-correct quotes and lists, WCAG 2.2 AA, and the new palette. This is product register, so no decorative hero.
- **Caching:** ISR/revalidate 300 s. Admin publish calls `revalidatePath` via a small signed storefront webhook (`STOREFRONT_REVALIDATE_SECRET`), or simply relies on the 300 s; pick the simpler and document it.

## 5. Seed
`seed-content.ts` (idempotent) creates SiteSeo defaults, plus **draft** stubs for about, contact, terms, privacy and shipping-returns. The EN/AR stubs carry clearly marked placeholder text for the owner to write; publishing them is the owner's call.

## 6. Tests
- **Integration** (`p8-content.spec.ts`):
  - CRUD and admin-only access (401 for vendor/customer/guest)
  - store routes hide drafts and future-scheduled items
  - reserved and invalid slugs → 400
  - Markdown XSS: `<script>`, `javascript:` links, `onerror` and raw HTML are stripped
  - AR fallback flags
  - the sitemap lists only published items with the correct langs
  - audit events are written
- **Playwright**, EN + AR at 390 and 1280:
  1. admin publishes one page and one post (with an AR translation)
  2. both render on the storefront with the correct `<title>`, meta, canonical, hreflang and JSON-LD
  3. both appear in `sitemap.xml`
  4. the blog index and tag filter work

  This is the roadmap's "done when".

## 7. As built (deviations and specifics)

- **Response shapes.**
  - Admin: `{ page }` / `{ post }` (raw rows, markdown bodies); lists `{ pages|posts, count, limit, offset }`; delete `{ id, object, deleted: true }`.
  - Store item: `{ id, slug, title_en, title_ar, html_en, html_ar, seo, published_at, updated_at, langs }`; posts add `excerpt_*`, `cover_image`, `author_name`, `tags`. `GET /store/content/posts/:slug` → `{ post, prev, next }`: `prev` = next older live post, `next` = next newer.
  - Store list item: no bodies, no html.
- **AR fallback flag** = `langs`: `["en","ar"]` only when both `title_ar` and `body_ar` exist, else `["en"]`; store AR fields are then `null`. On `/ar` the storefront shows a short Arabic note, then the English article with `lang="en" dir="ltr"`; its canonical points at the `/en` URL.
- **Slugs.** Reserved list also blocks `tag` (would shadow `/blog/tag/…`), `register`, `order`, `track`, `api`, `admin`, `sitemap`, `forgot-password`, `set-password`, `en`, `ar`. A duplicate slug → **409** (not 400). Pages and posts are separate namespaces.
- **Markdown.** Raw HTML tokens are **dropped** (not escaped) by the `marked` renderer, then `sanitize-html` allowlists the rest. `h1` → `h2`, `h5`/`h6` → `h4`. Link schemes: http, https, mailto, tel, plus relative paths; protocol-relative is dropped. `rel="noopener"` everywhere, plus `nofollow` on absolute links outside `STOREFRONT_URL`. `<img>` kept only for `https:` or `${BACKEND_URL}/static/`. Rendered on every store read (no stored HTML).
- **Publishing.** `published_at` stays when unpublishing and re-publishing. Audit actions: `content.{page|post}.{create|update|publish|unpublish|delete}` and `content.seo.update`, `data: {}`.
- **Caching.** No webhook. Storefront content fetches use the Next data cache with `revalidate: 300`, so a publish appears within 5 minutes. `/store/content/*` GETs send the P7b public `Cache-Control` (60 s, swr 300) to anonymous callers.
- **Storefront.** There was no footer, so `components/Footer.tsx` (navy) was added to the catalog pages (home, search, category, product, vendor, track) and the content pages. Blog tag chips = tags on the current page of posts (no tag index endpoint). Tag pages and blog pages >1 are `noindex, follow`. Pagination is `?page=n`, 12 per page. New sitemap file `/sitemaps/content.xml`; `/blog` is in `static.xml`.
- **Admin.** Screens "Pages" (`/app/content-pages`, with the SEO defaults form below the list) and "Blog" (`/app/blog`). Images go through core `POST /admin/uploads` (cover, og image, and "Insert image" appends `![](url)` to the body).
- **Model.** The SiteSeo singleton is the `SeoSetting` service entity (table `content_site_seo`); the first GET creates it.
- **Tests.** Jest's swc transform keeps `import()` native (`ignoreDynamic`), so ESM-only `marked` loads under VM modules.
