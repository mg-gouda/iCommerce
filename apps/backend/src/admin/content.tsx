import { Badge, Button, Container, Heading, Input, Label, Table, Tabs, Text, Textarea } from "@medusajs/ui"
import { Fragment, useEffect, useState } from "react"
import { act, api, selectCls, useGet } from "./lib"

// P8 Pages + Blog admin: list + inline-expand editor (same pattern as Companies/Vendors). Shared by both screens.
export type Kind = "page" | "post"
type Seo = { meta_title_en?: string | null; meta_title_ar?: string | null; meta_description_en?: string | null; meta_description_ar?: string | null; og_image?: string | null; canonical?: string | null; noindex?: boolean }
type Item = {
  id: string; slug: string; status: "draft" | "published"; published_at: string | null; updated_at: string
  title_en: string; title_ar: string | null; body_en: string; body_ar: string | null; seo: Seo
  excerpt_en?: string; excerpt_ar?: string | null; cover_image?: string | null; author_name?: string; tags?: string[]
}
const BLANK: Item = { id: "", slug: "", status: "draft", published_at: null, updated_at: "", title_en: "", title_ar: null, body_en: "", body_ar: null, seo: {} }
const blank = (s?: string | null) => (s?.trim() ? s : null)
// datetime-local ⇄ ISO (local time zone of the editor).
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "")

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between gap-2">
        <span className="txt-compact-xsmall-plus text-ui-fg-base">{label}</span>
        {hint && <span className="txt-compact-xsmall text-ui-fg-subtle">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

/** Count against a soft limit (search engines truncate past it). */
const count = (s: string | null | undefined, max: number) => `${(s ?? "").length}/${max}`

async function upload(file: File) {
  const fd = new FormData()
  fd.append("files", file)
  const res = await fetch("/admin/uploads", { method: "POST", credentials: "include", body: fd })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message ?? `Upload failed (HTTP ${res.status})`)
  return data.files[0].url as string
}

function ImageInput({ label, value, onChange }: { label: string; value?: string | null; onChange: (url: string | null) => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <Input size="small" value={value ?? ""} placeholder="https://…" onChange={(e) => onChange(blank(e.target.value))} />
        <input
          type="file" accept="image/png,image/jpeg,image/webp" aria-label={`Upload ${label.toLowerCase()}`} className="txt-compact-small w-48" disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (!f) return
            setBusy(true)
            upload(f).then(onChange, (err: Error) => window.alert(err.message)).finally(() => setBusy(false))
          }}
        />
      </div>
    </Field>
  )
}

/** Markdown textarea + live preview from the server renderer (same sanitizer as the storefront). */
function MarkdownField({ value, onChange, rtl }: { value: string; onChange: (s: string) => void; rtl?: boolean }) {
  const [html, setHtml] = useState("")
  useEffect(() => {
    const t = setTimeout(() => api<{ html: string }>("/admin/content/preview", { markdown: value }).then((r) => setHtml(r.html), () => {}), 300)
    return () => clearTimeout(t)
  }, [value])
  const insertImage = (f: File) => upload(f).then((url) => onChange(`${value}\n\n![](${url})\n`), (e: Error) => window.alert(e.message))
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Field label="Body (Markdown)" hint="## heading · **bold** · [link](https://…) · - list">
        <Textarea rows={16} dir={rtl ? "rtl" : "ltr"} value={value} onChange={(e) => onChange(e.target.value)} className="font-mono" />
        <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Insert image" className="txt-compact-small" onChange={(e) => e.target.files?.[0] && insertImage(e.target.files[0])} />
      </Field>
      <div className="flex flex-col gap-1">
        <Label size="xsmall">Preview</Label>
        <div
          dir={rtl ? "rtl" : "ltr"}
          className="min-h-40 rounded-md border border-ui-border-base bg-ui-bg-base p-3 txt-small flex flex-col gap-2 [&_a]:text-ui-fg-interactive [&_a]:underline [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:font-semibold [&_h4]:font-medium [&_img]:max-w-full [&_ol]:list-decimal [&_ol]:ps-5 [&_ul]:list-disc [&_ul]:ps-5 [&_blockquote]:border-s-2 [&_blockquote]:ps-3 [&_blockquote]:text-ui-fg-subtle [&_pre]:bg-ui-bg-subtle [&_pre]:p-2 [&_td]:border [&_td]:px-2 [&_th]:border [&_th]:px-2"
          dangerouslySetInnerHTML={{ __html: html }} // server-sanitized (lib/content.ts)
        />
      </div>
    </div>
  )
}

function Snippet({ title, description, url }: { title: string; description: string; url: string }) {
  return (
    <div className="rounded-md border border-ui-border-base bg-ui-bg-base p-3" aria-label="Search result preview">
      <Text size="xsmall" className="text-ui-fg-subtle truncate">{url}</Text>
      <Text className="text-ui-fg-interactive truncate">{title || "Title"}</Text>
      <Text size="small" className="text-ui-fg-subtle line-clamp-2">{description || "Meta description…"}</Text>
    </div>
  )
}

function LangPane({ kind, f, set, lang }: { kind: Kind; f: Item; set: (p: Partial<Item>) => void; lang: "en" | "ar" }) {
  const k = <T extends string>(base: T) => `${base}_${lang}` as const
  const rtl = lang === "ar"
  const seo = (p: Partial<Seo>) => set({ seo: { ...f.seo, ...p } })
  const title = f.seo[k("meta_title")] ?? ""
  const desc = f.seo[k("meta_description")] ?? ""
  const path = `/${lang}/${kind === "post" ? "blog" : "pages"}/${f.slug || "slug"}`
  return (
    <div className="flex flex-col gap-3 pt-3">
      {rtl && <Text size="small" className="text-ui-fg-subtle">Leave title or body empty to show the English version on /ar.</Text>}
      <Field label={`Title (${lang.toUpperCase()})`}>
        <Input size="small" dir={rtl ? "rtl" : "ltr"} value={(f[k("title")] as string | null) ?? ""} onChange={(e) => set({ [k("title")]: rtl ? blank(e.target.value) : e.target.value })} />
      </Field>
      {kind === "post" && (
        <Field label="Excerpt" hint={count(f[k("excerpt")] as string, 500)}>
          <Textarea rows={2} dir={rtl ? "rtl" : "ltr"} value={(f[k("excerpt")] as string | null) ?? ""} onChange={(e) => set({ [k("excerpt")]: rtl ? blank(e.target.value) : e.target.value })} />
        </Field>
      )}
      <MarkdownField rtl={rtl} value={(f[k("body")] as string | null) ?? ""} onChange={(s) => set({ [k("body")]: rtl ? blank(s) : s })} />
      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <Field label="Meta title" hint={count(title, 60)}>
            <Input size="small" dir={rtl ? "rtl" : "ltr"} value={title} aria-invalid={title.length > 60} onChange={(e) => seo({ [k("meta_title")]: blank(e.target.value) })} />
          </Field>
          <Field label="Meta description" hint={count(desc, 160)}>
            <Textarea rows={2} dir={rtl ? "rtl" : "ltr"} value={desc} aria-invalid={desc.length > 160} onChange={(e) => seo({ [k("meta_description")]: blank(e.target.value) })} />
          </Field>
        </div>
        <Snippet title={title || ((f[k("title")] as string | null) ?? "")} description={desc || ((f[k("excerpt")] as string | null) ?? "")} url={`icommerce › ${path}`} />
      </div>
    </div>
  )
}

function Editor({ kind, item, done }: { kind: Kind; item: Item; done: () => void }) {
  const [f, setF] = useState<Item>(item)
  const set = (p: Partial<Item>) => setF((x) => ({ ...x, ...p }))
  const isNew = !item.id
  const save = () => {
    const body: Record<string, unknown> = {
      slug: f.slug, status: f.status, published_at: f.published_at, title_en: f.title_en, title_ar: f.title_ar, body_en: f.body_en, body_ar: f.body_ar, seo: f.seo,
      ...(kind === "post" && { excerpt_en: f.excerpt_en ?? "", excerpt_ar: f.excerpt_ar ?? null, cover_image: f.cover_image ?? null, author_name: f.author_name || undefined, tags: f.tags ?? [] }),
    }
    return api(`/admin/content/${kind}s${isNew ? "" : `/${item.id}`}`, body)
  }
  return (
    <div className="flex flex-col gap-4 p-4 bg-ui-bg-subtle">
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Slug" hint="a-z 0-9 -">
          <Input size="small" value={f.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase() })} />
        </Field>
        <Field label="Status">
          <select className={selectCls} value={f.status} onChange={(e) => set({ status: e.target.value as Item["status"] })}>
            <option value="draft">draft</option>
            <option value="published">published</option>
          </select>
        </Field>
        <Field label="Publish at" hint="empty = now">
          <Input size="small" type="datetime-local" value={toLocal(f.published_at)} onChange={(e) => set({ published_at: e.target.value ? new Date(e.target.value).toISOString() : null })} />
        </Field>
        <label className="flex items-center gap-2 self-end pb-1">
          <input type="checkbox" checked={!!f.seo.noindex} onChange={(e) => set({ seo: { ...f.seo, noindex: e.target.checked } })} />
          <Text size="small">noindex</Text>
        </label>
      </div>
      {kind === "post" && (
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Author">
            <Input size="small" value={f.author_name ?? ""} placeholder="iCommerce" onChange={(e) => set({ author_name: e.target.value })} />
          </Field>
          <Field label="Tags" hint="comma separated, max 10">
            <Input size="small" value={(f.tags ?? []).join(", ")} onChange={(e) => set({ tags: e.target.value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean) })} />
          </Field>
          <ImageInput label="Cover image" value={f.cover_image} onChange={(cover_image) => set({ cover_image })} />
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <ImageInput label="Share image (og:image)" value={f.seo.og_image} onChange={(og_image) => set({ seo: { ...f.seo, og_image } })} />
        <Field label="Canonical URL" hint="optional">
          <Input size="small" value={f.seo.canonical ?? ""} placeholder="https://…" onChange={(e) => set({ seo: { ...f.seo, canonical: blank(e.target.value) } })} />
        </Field>
      </div>
      <Tabs defaultValue="en">
        <Tabs.List>
          <Tabs.Trigger value="en">EN</Tabs.Trigger>
          <Tabs.Trigger value="ar">AR</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="en"><LangPane kind={kind} f={f} set={set} lang="en" /></Tabs.Content>
        <Tabs.Content value="ar"><LangPane kind={kind} f={f} set={set} lang="ar" /></Tabs.Content>
      </Tabs>
      <div className="flex gap-2">
        <Button size="small" onClick={act(save, done)}>{isNew ? `Create ${kind}` : "Save"}</Button>
        {!isNew && item.status === "draft" && (
          <Button size="small" variant="danger" onClick={() => window.confirm(`Delete "${item.title_en}"?`) && act(() => api(`/admin/content/${kind}s/${item.id}`, undefined, "DELETE"), done)()}>
            Delete
          </Button>
        )}
      </div>
    </div>
  )
}

const state = (i: Item) =>
  i.status === "draft" ? <Badge size="2xsmall" color="grey">draft</Badge>
  : i.published_at && new Date(i.published_at) > new Date() ? <Badge size="2xsmall" color="orange">scheduled</Badge>
  : <Badge size="2xsmall" color="green">published</Badge>

export function ContentScreen({ kind, title }: { kind: Kind; title: string }) {
  const [q, setQ] = useState("")
  const [status, setStatus] = useState("")
  const { data, error, reload } = useGet<Record<string, Item[]> & { count: number }>(
    `/admin/content/${kind}s?limit=100${status ? `&status=${status}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`,
  )
  const [open, setOpen] = useState<string | null>(null)
  const rows = data?.[`${kind}s`] ?? []
  const done = () => (setOpen(null), reload())
  return (
    <Container className="p-0 divide-y">
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4">
        <Heading>{title}</Heading>
        <div className="flex items-center gap-2">
          <Input size="small" type="search" placeholder="Search title or slug" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Status" className={selectCls} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            <option value="draft">draft</option>
            <option value="published">published</option>
          </select>
          <Button size="small" variant="secondary" onClick={() => setOpen(open === "new" ? null : "new")}>New {kind}</Button>
        </div>
      </div>
      {open === "new" && <Editor kind={kind} item={kind === "post" ? { ...BLANK, tags: [], excerpt_en: "" } : BLANK} done={done} />}
      {error && <Text className="px-6 py-4 text-ui-fg-error">{error}</Text>}
      <Table>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell>Title</Table.HeaderCell>
            <Table.HeaderCell>Slug</Table.HeaderCell>
            <Table.HeaderCell>Status</Table.HeaderCell>
            <Table.HeaderCell>Languages</Table.HeaderCell>
            <Table.HeaderCell>Updated</Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((i) => (
            <Fragment key={i.id}>
              <Table.Row className="cursor-pointer" onClick={() => setOpen(open === i.id ? null : i.id)}>
                <Table.Cell>{i.title_en}</Table.Cell>
                <Table.Cell className="font-mono">{i.slug}</Table.Cell>
                <Table.Cell>{state(i)}</Table.Cell>
                <Table.Cell>{i.title_ar && i.body_ar ? "EN · AR" : "EN"}</Table.Cell>
                <Table.Cell>{i.updated_at.slice(0, 10)}</Table.Cell>
              </Table.Row>
              {open === i.id && (
                <tr><td colSpan={5}><Editor kind={kind} item={i} done={done} /></td></tr>
              )}
            </Fragment>
          ))}
        </Table.Body>
      </Table>
      {data && !data.count && <Text className="px-6 py-4 text-ui-fg-subtle">No {kind}s yet. Use “New {kind}”.</Text>}
    </Container>
  )
}

type SiteSeo = { title_template_en: string; title_template_ar: string; default_og_image: string | null; default_description_en: string; default_description_ar: string }

/** SiteSeo singleton: one small form. */
export function SeoDefaults() {
  const { data, reload } = useGet<{ seo: SiteSeo }>("/admin/content/seo")
  const [f, setF] = useState<SiteSeo | null>(null)
  useEffect(() => setF(data?.seo ?? null), [data])
  if (!f) return null
  const set = (p: Partial<SiteSeo>) => setF({ ...f, ...p })
  const { title_template_en, title_template_ar, default_og_image, default_description_en, default_description_ar } = f
  return (
    <Container className="flex flex-col gap-3 px-6 py-4">
      <Heading level="h2">SEO defaults</Heading>
      <Text size="small" className="text-ui-fg-subtle">Used when a page or post has no own value. %s = the item title.</Text>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Title template (EN)"><Input size="small" value={title_template_en} onChange={(e) => set({ title_template_en: e.target.value })} /></Field>
        <Field label="Title template (AR)"><Input size="small" dir="rtl" value={title_template_ar} onChange={(e) => set({ title_template_ar: e.target.value })} /></Field>
        <Field label="Default description (EN)" hint={count(default_description_en, 160)}><Textarea rows={2} value={default_description_en} onChange={(e) => set({ default_description_en: e.target.value })} /></Field>
        <Field label="Default description (AR)" hint={count(default_description_ar, 160)}><Textarea rows={2} dir="rtl" value={default_description_ar} onChange={(e) => set({ default_description_ar: e.target.value })} /></Field>
      </div>
      <ImageInput label="Default share image" value={default_og_image} onChange={(u) => set({ default_og_image: u })} />
      <div><Button size="small" onClick={act(() => api("/admin/content/seo", { title_template_en, title_template_ar, default_og_image, default_description_en, default_description_ar }), reload)}>Save SEO defaults</Button></div>
    </Container>
  )
}
