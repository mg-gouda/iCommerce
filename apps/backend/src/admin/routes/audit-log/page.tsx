import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Button, Container, Heading, Input, Table, Text } from "@medusajs/ui"
import { useState } from "react"
import { selectCls, useGet } from "../../lib"

type Event = {
  id: string
  actor_type: string
  actor_id: string | null
  action: string
  resource_type: string
  resource_id: string | null
  data: Record<string, unknown> | null
  ip: string | null
  created_at: string
}
const PAGE = 50
const FILTERS = [["action", "Action"], ["resource_id", "Resource id"], ["actor_id", "Actor id"]] as const

const AuditLogPage = () => {
  const [f, setF] = useState<Record<string, string>>({})
  const [offset, setOffset] = useState(0)
  const set = (k: string, v: string) => (setOffset(0), setF((o) => ({ ...o, [k]: v })))
  const qs = new URLSearchParams({ limit: String(PAGE), offset: String(offset), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) })
  const { data, error } = useGet<{ audit_events: Event[]; count: number }>(`/admin/audit-events?${qs}`)
  return (
    <Container className="p-0 divide-y">
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4">
        <Heading>Audit log</Heading>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Actor type" className={selectCls} value={f.actor_type ?? ""} onChange={(e) => set("actor_type", e.target.value)}>
            <option value="">All actors</option>
            {["admin", "vendor", "customer", "system"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          {FILTERS.map(([k, label]) => (
            <Input key={k} size="small" aria-label={label} placeholder={label} value={f[k] ?? ""} onChange={(e) => set(k, e.target.value.trim())} />
          ))}
          <Input size="small" type="date" aria-label="From" value={f.from ?? ""} onChange={(e) => set("from", e.target.value)} />
          <Input size="small" type="date" aria-label="To" value={f.to ?? ""} onChange={(e) => set("to", e.target.value && `${e.target.value}T23:59:59`)} />
        </div>
      </div>
      {error && <Text className="px-6 py-4 text-ui-fg-error">{error}</Text>}
      <Table>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell>When</Table.HeaderCell>
            <Table.HeaderCell>Actor</Table.HeaderCell>
            <Table.HeaderCell>Action</Table.HeaderCell>
            <Table.HeaderCell>Resource</Table.HeaderCell>
            <Table.HeaderCell>Data</Table.HeaderCell>
            <Table.HeaderCell>IP</Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {data?.audit_events.map((e) => (
            <Table.Row key={e.id}>
              <Table.Cell>{new Date(e.created_at).toLocaleString("en-GB")}</Table.Cell>
              <Table.Cell>{e.actor_type} <span className="text-ui-fg-subtle">{e.actor_id}</span></Table.Cell>
              <Table.Cell><code>{e.action}</code></Table.Cell>
              <Table.Cell>{e.resource_type} <span className="text-ui-fg-subtle">{e.resource_id}</span></Table.Cell>
              <Table.Cell><code className="txt-compact-xsmall break-all">{e.data && Object.keys(e.data).length ? JSON.stringify(e.data) : "—"}</code></Table.Cell>
              <Table.Cell>{e.ip ?? "—"}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
      {data && !data.count && <Text className="px-6 py-4 text-ui-fg-subtle">No audit events.</Text>}
      {data && data.count > PAGE && (
        <div className="flex items-center justify-between px-6 py-4">
          <Text className="text-ui-fg-subtle">{offset + 1}–{Math.min(offset + PAGE, data.count)} of {data.count}</Text>
          <div className="flex gap-2">
            <Button size="small" variant="secondary" disabled={!offset} onClick={() => setOffset(offset - PAGE)}>Previous</Button>
            <Button size="small" variant="secondary" disabled={offset + PAGE >= data.count} onClick={() => setOffset(offset + PAGE)}>Next</Button>
          </div>
        </div>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({ label: "Audit log" })
export default AuditLogPage
