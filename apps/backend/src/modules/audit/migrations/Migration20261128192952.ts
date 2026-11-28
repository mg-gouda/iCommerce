import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261128192952 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "audit_event" ("id" text not null, "actor_type" text check ("actor_type" in ('admin', 'vendor', 'customer', 'system')) not null, "actor_id" text null, "action" text not null, "resource_type" text not null, "resource_id" text null, "data" jsonb null, "ip" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "audit_event_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_audit_event_deleted_at" ON "audit_event" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_audit_event_resource_type_resource_id" ON "audit_event" ("resource_type", "resource_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_audit_event_action" ON "audit_event" ("action") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_audit_event_actor_id" ON "audit_event" ("actor_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_audit_event_created_at" ON "audit_event" ("created_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "audit_event" cascade;`);
  }

}
