import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { TEMPLATE_BUCKET, TEMPLATES } from "./templates";

const db = new PGlite();
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    grant usage on schema auth, storage to authenticated, anon;
    create function auth.uid() returns uuid language sql stable as
      'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to authenticated, anon;
  `);
  await db.exec(await readFile(new URL("../../../supabase/migrations/20261023000000_character_sheet_templates.sql", import.meta.url), "utf8"));
  for (const name of [...Object.values(TEMPLATES).map((template) => template.file), "unapproved.pdf", "../TOR_Men_Character_Sheet_fillable.pdf", "nested/TOR_Men_Character_Sheet_fillable.pdf"]) {
    await db.query("insert into storage.objects values ($1, $2)", [TEMPLATE_BUCKET, name]);
  }
  await db.exec("insert into storage.objects values ('portraits', 'TOR_Men_Character_Sheet_fillable.pdf')");
}, 30000);
afterAll(() => db.close());

describe("private character template storage", () => {
  it("allows only approved reads and prevents ordinary-user writes", async () => {
    expect((await db.query<{ public: boolean }>("select public from storage.buckets")).rows[0].public).toBe(false);
    await db.exec("set role anon");
    expect((await db.query("select * from storage.objects")).rows).toEqual([]);
    await db.exec("set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001'");
    expect((await db.query<{ name: string }>("select name from storage.objects order by name")).rows.map((row) => row.name)).toEqual(Object.values(TEMPLATES).map((template) => template.file).sort());
    await expect(db.query("insert into storage.objects values ($1, 'TOR_Men_Character_Sheet_fillable.pdf')", [TEMPLATE_BUCKET])).rejects.toMatchObject({ code: "42501" });
    expect((await db.query("delete from storage.objects returning *")).rows).toEqual([]);
    expect((await db.query("update storage.objects set name = 'changed.pdf' returning *")).rows).toEqual([]);
    await db.exec("set request.jwt.claim.sub = ''");
    expect((await db.query("select * from storage.objects")).rows).toEqual([]);
  });
});
