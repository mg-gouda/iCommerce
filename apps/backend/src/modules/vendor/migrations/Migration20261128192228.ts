import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261128192228 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "password_token" drop constraint if exists "password_token_token_hash_unique";`);
    this.addSql(`create table if not exists "password_token" ("id" text not null, "token_hash" text not null, "actor_type" text check ("actor_type" in ('vendor', 'customer')) not null, "email" text not null, "purpose" text check ("purpose" in ('invite', 'reset')) not null, "expires_at" timestamptz not null, "used_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "password_token_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_password_token_token_hash_unique" ON "password_token" ("token_hash") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_password_token_email" ON "password_token" ("email") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_password_token_deleted_at" ON "password_token" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "vendor" add column if not exists "payout_details" text null, add column if not exists "onboarding_dismissed_at" timestamptz null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "password_token" cascade;`);

    this.addSql(`alter table if exists "vendor" drop column if exists "payout_details", drop column if exists "onboarding_dismissed_at";`);
  }

}
