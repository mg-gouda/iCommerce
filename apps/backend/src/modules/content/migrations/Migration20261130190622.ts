import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261130190622 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "content_post" drop constraint if exists "content_post_slug_unique";`);
    this.addSql(`alter table if exists "content_page" drop constraint if exists "content_page_slug_unique";`);
    this.addSql(`create table if not exists "content_page" ("id" text not null, "slug" text not null, "status" text check ("status" in ('draft', 'published')) not null default 'draft', "published_at" timestamptz null, "title_en" text not null, "title_ar" text null, "body_en" text not null default '', "body_ar" text null, "seo" jsonb not null default '{}', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "content_page_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_content_page_slug_unique" ON "content_page" ("slug") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_content_page_deleted_at" ON "content_page" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "content_post" ("id" text not null, "slug" text not null, "status" text check ("status" in ('draft', 'published')) not null default 'draft', "published_at" timestamptz null, "title_en" text not null, "title_ar" text null, "body_en" text not null default '', "body_ar" text null, "seo" jsonb not null default '{}', "excerpt_en" text not null default '', "excerpt_ar" text null, "cover_image" text null, "author_name" text not null default 'iCommerce', "tags" text[] not null default '{}', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "content_post_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_content_post_slug_unique" ON "content_post" ("slug") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_content_post_deleted_at" ON "content_post" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "content_site_seo" ("id" text not null, "title_template_en" text not null default '%s · iCommerce', "title_template_ar" text not null default '%s · iCommerce', "default_og_image" text null, "default_description_en" text not null default '', "default_description_ar" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "content_site_seo_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_content_site_seo_deleted_at" ON "content_site_seo" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "content_page" cascade;`);

    this.addSql(`drop table if exists "content_post" cascade;`);

    this.addSql(`drop table if exists "content_site_seo" cascade;`);
  }

}
