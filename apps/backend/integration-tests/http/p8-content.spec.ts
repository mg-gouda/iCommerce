import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import seedDefaults from "../../src/scripts/seed-defaults"
import seedContent from "../../src/scripts/seed-content"

jest.setTimeout(300 * 1000)

const PASSWORD = "Passw0rd!"
const claims = (t: string) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString())
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let pk: string
    let admin: string
    const H = (token?: string) => ({ headers: { "x-publishable-api-key": pk, ...(token && { authorization: `Bearer ${token}` }) }, validateStatus: () => true })
    const post = (url: string, body: unknown, token = admin) => api.post(url, body, H(token))
    const get = (url: string, token?: string) => api.get(url, H(token))

    beforeEach(async () => {
      const c = getContainer()
      await seedDefaults({ container: c, args: [] } as never)
      pk = (await c.resolve(Modules.API_KEY).listApiKeys({ type: "publishable" }))[0].token
      const reg = await api.post("/auth/user/emailpass/register", { email: "admin@test.com", password: PASSWORD })
      const user = await c.resolve(Modules.USER).createUsers({ email: "admin@test.com" })
      await c.resolve(Modules.AUTH).updateAuthIdentities({ id: claims(reg.data.token).auth_identity_id, app_metadata: { user_id: user.id } })
      admin = (await api.post("/auth/user/emailpass", { email: "admin@test.com", password: PASSWORD })).data.token
    })

    it("CRUD, publish/unpublish/delete rules, admin-only", async () => {
      const creg = await api.post("/auth/customer/emailpass/register", { email: "c@test.com", password: PASSWORD })
      for (const token of [undefined, creg.data.token]) {
        expect((await get("/admin/content/pages", token)).status).toBe(401)
        expect((await api.post("/admin/content/posts", { slug: "x", title_en: "X" }, H(token))).status).toBe(401)
      }

      const created = await post("/admin/content/pages", { slug: "about", title_en: "About", body_en: "Hello" })
      expect(created.status).toBe(201)
      const page = created.data.page
      expect(page).toMatchObject({ slug: "about", status: "draft", published_at: null, title_ar: null })
      expect((await post("/admin/content/pages", { slug: "about", title_en: "Dup" })).status).toBe(409)

      const pub = (await post(`/admin/content/pages/${page.id}`, { status: "published" })).data.page
      expect(pub.status).toBe("published")
      expect(pub.published_at).toBeTruthy()
      expect((await api.delete(`/admin/content/pages/${page.id}`, H(admin))).status).toBe(409)

      const unpub = (await post(`/admin/content/pages/${page.id}`, { status: "draft" })).data.page
      expect(unpub).toMatchObject({ status: "draft", published_at: pub.published_at })
      // Re-publishing keeps the original date.
      expect((await post(`/admin/content/pages/${page.id}`, { status: "published" })).data.page.published_at).toBe(pub.published_at)
      await post(`/admin/content/pages/${page.id}`, { status: "draft" })

      const list = (await get("/admin/content/pages?q=abo&status=draft", admin)).data
      expect(list.pages.map((p: Row) => p.id)).toEqual([page.id])
      expect((await api.delete(`/admin/content/pages/${page.id}`, H(admin))).data).toMatchObject({ id: page.id, deleted: true })
      expect((await get(`/admin/content/pages/${page.id}`, admin)).status).toBe(404)

      // SiteSeo singleton
      const seo = (await post("/admin/content/seo", { title_template_en: "%s | Test", default_description_en: "Desc" })).data.seo
      expect(seo).toMatchObject({ title_template_en: "%s | Test", title_template_ar: "%s · iCommerce", default_description_en: "Desc" })
      expect((await get("/store/content/seo")).data.seo.title_template_en).toBe("%s | Test")
      expect((await post("/admin/content/seo", { title_template_en: "no placeholder" })).status).toBe(400)

      // Audit: ids only.
      const events = (await get("/admin/audit-events?limit=100", admin)).data.audit_events as Row[]
      const actions = events.filter((e) => e.action.startsWith("content.")).map((e) => e.action)
      expect(actions).toEqual(expect.arrayContaining(["content.page.create", "content.page.publish", "content.page.unpublish", "content.page.delete", "content.seo.update"]))
      expect(events.find((e) => e.action === "content.page.create")).toMatchObject({ resource_type: "content_page", resource_id: page.id, actor_type: "admin", data: {} })
    })

    it("reserved and invalid slugs → 400; tags normalized and capped", async () => {
      for (const slug of ["cart", "blog", "tag", "pages", "Bad Slug", "a--b", "-x", "x".repeat(81), "ünï"])
        expect([slug, (await post("/admin/content/pages", { slug, title_en: "T" })).status]).toEqual([slug, 400])
      expect((await post("/admin/content/pages", { slug: "x".repeat(80), title_en: "T" })).status).toBe(201)
      expect((await post("/admin/content/posts", { slug: "p", title_en: "T", tags: Array.from({ length: 11 }, (_, i) => `t${i}`) })).status).toBe(400)
      const p = (await post("/admin/content/posts", { slug: "tagged", title_en: "T", tags: ["Export", "رمضان"] })).data.post
      expect(p.tags).toEqual(["export", "رمضان"])
      expect((await post("/admin/content/posts", { slug: "q", title_en: "T", extra: 1 })).status).toBe(400)
    })

    it("store: drafts and scheduled items hidden; posts list, tags, prev/next; AR fallback; sitemap", async () => {
      const day = 24 * 3600 * 1000
      const mk = async (kind: "pages" | "posts", body: Row) => (await post(`/admin/content/${kind}`, body)).data[kind.slice(0, -1)]
      await mk("pages", { slug: "terms", title_en: "Terms", body_en: "Draft only" })
      await mk("pages", { slug: "soon", title_en: "Soon", body_en: "x", status: "published", published_at: new Date(Date.now() + day).toISOString() })
      await mk("pages", { slug: "about", title_en: "About", title_ar: "من نحن", body_en: "# About\n\nEN body", body_ar: "نص عربي", status: "published" })
      await mk("pages", { slug: "contact", title_en: "Contact", body_en: "EN only", status: "published" })
      const old = await mk("posts", { slug: "old", title_en: "Old", body_en: "o", tags: ["export"], status: "published", published_at: new Date(Date.now() - 2 * day).toISOString() })
      await mk("posts", { slug: "mid", title_en: "Mid", title_ar: "وسط", body_en: "m", body_ar: "م", excerpt_en: "Mid ex", excerpt_ar: "مقتطف", tags: ["export", "news"], status: "published", published_at: new Date(Date.now() - day).toISOString() })
      await mk("posts", { slug: "new", title_en: "New", body_en: "n", status: "published" })
      await mk("posts", { slug: "future", title_en: "Future", body_en: "f", tags: ["export"], status: "published", published_at: new Date(Date.now() + day).toISOString() })
      await mk("posts", { slug: "draft", title_en: "Draft", body_en: "d", tags: ["export"] })

      expect((await get("/store/content/pages/terms")).status).toBe(404)
      expect((await get("/store/content/pages/soon")).status).toBe(404)
      expect((await get("/store/content/posts/future")).status).toBe(404)
      expect((await get("/store/content/posts/draft")).status).toBe(404)

      const about = (await get("/store/content/pages/about")).data.page
      expect(about).toMatchObject({ slug: "about", langs: ["en", "ar"], title_ar: "من نحن", html_en: "<h2>About</h2>\n<p>EN body</p>\n", html_ar: "<p>نص عربي</p>\n" })
      expect(about.body_en).toBeUndefined()
      const contact = (await get("/store/content/pages/contact")).data.page
      expect(contact).toMatchObject({ langs: ["en"], title_ar: null, html_ar: null })

      const all = (await get("/store/content/posts")).data
      expect(all.posts.map((p: Row) => p.slug)).toEqual(["new", "mid", "old"])
      expect(all.posts[0].body_en).toBeUndefined()
      expect(all.posts[1]).toMatchObject({ langs: ["en", "ar"], excerpt_ar: "مقتطف" })
      expect((await get("/store/content/posts?tag=export")).data.posts.map((p: Row) => p.slug)).toEqual(["mid", "old"])
      expect((await get("/store/content/posts?limit=25")).status).toBe(400)
      expect((await get("/store/content/posts?limit=1&offset=1")).data).toMatchObject({ count: 3, posts: [{ slug: "mid" }] })

      const mid = (await get("/store/content/posts/mid")).data
      expect(mid).toMatchObject({ prev: "old", next: "new", post: { slug: "mid", tags: ["export", "news"], langs: ["en", "ar"] } })
      expect((await get("/store/content/posts/old")).data).toMatchObject({ prev: null, next: "mid" })
      expect((await get("/store/content/posts/new")).data).toMatchObject({ prev: "mid", next: null })

      const sm = (await get("/store/content/sitemap")).data
      expect(sm.pages.map((p: Row) => [p.slug, p.langs])).toEqual([["about", ["en", "ar"]], ["contact", ["en"]]])
      expect(sm.posts.map((p: Row) => [p.slug, p.langs])).toEqual([["mid", ["en", "ar"]], ["new", ["en"]], ["old", ["en"]]])
      expect(sm.posts[0].updated_at).toBeTruthy()

      // Unpublish → gone from the store, kept in admin.
      await post(`/admin/content/posts/${old.id}`, { status: "draft" })
      expect((await get("/store/content/posts/old")).status).toBe(404)
      expect((await get("/store/content/posts/mid")).data.prev).toBeNull()
    })

    const OURS = `${process.env.BACKEND_URL || "http://localhost:9000"}/static/1.png` // file module host (may be plain http)
    it("markdown XSS: scripts, handlers, javascript: links and raw HTML are stripped", async () => {
      const md = [
        "<script>alert(1)</script>",
        "<div onclick=\"x()\">raw div</div>",
        "<p>raw p</p> inline <b>bold</b> <img src=x onerror=alert(1)>",
        "[js](javascript:alert(1)) [data](data:text/html,x) [ok](/en/blog/x) [ext](https://example.com/a) [proto](//evil.com)",
        "![remote](https://cdn.example.com/a.png) ![plain](http://evil.com/a.png) ![rel](/static/a.png)",
        `![ours](${OURS})`,
        "<iframe src=\"https://evil.com\"></iframe><style>body{}</style>",
        "# H1 becomes h2\n\n###### h6 becomes h4\n\n> quote\n\n`code` **strong** *em*\n\n| a | b |\n|---|---|\n| 1 | 2 |",
      ].join("\n\n")
      const { html } = (await post("/admin/content/preview", { markdown: md })).data
      for (const bad of ["<script", "alert(1)</", "onclick", "onerror", "javascript:", "data:text", "<div", "<iframe", "<style", "evil.com", "raw p</p>", "<b>", "src=\"x\"", "/static/a.png"])
        expect([bad, html.includes(bad)]).toEqual([bad, false])
      expect(html).toContain('<a href="/en/blog/x" rel="noopener">ok</a>')
      expect(html).toContain('<a href="https://example.com/a" rel="noopener nofollow">ext</a>')
      expect(html).toContain('<img src="https://cdn.example.com/a.png" alt="remote" />')
      expect(html).toContain(`<img src="${OURS}" alt="ours" />`)
      expect(html).toMatch(/<h2>H1 becomes h2<\/h2>[\s\S]*<h4>h6 becomes h4<\/h4>[\s\S]*<blockquote>[\s\S]*<code>code<\/code> <strong>strong<\/strong> <em>em<\/em>[\s\S]*<table>/)

      // Same renderer on the store side.
      await post("/admin/content/pages", { slug: "xss", title_en: "X", body_en: md, status: "published" })
      const page = (await get("/store/content/pages/xss")).data.page
      expect(page.html_en).toBe(html)
      expect((await post("/admin/content/preview", { markdown: 1 })).status).toBe(400)
    })

    it("seed-content: idempotent SiteSeo + draft stubs", async () => {
      const c = getContainer()
      await seedContent({ container: c, args: [] } as never)
      await seedContent({ container: c, args: [] } as never)
      const pages = (await get("/admin/content/pages?limit=100", admin)).data
      expect(pages.pages.map((p: Row) => p.slug).sort()).toEqual(["about", "contact", "privacy", "shipping-returns", "terms"])
      expect(pages.pages.every((p: Row) => p.status === "draft" && p.title_ar && p.body_ar)).toBe(true)
      expect((await get("/store/content/sitemap")).data.pages).toEqual([])
      expect((await get("/store/content/seo")).data.seo.default_description_en).toBeTruthy()
    })
  },
})
