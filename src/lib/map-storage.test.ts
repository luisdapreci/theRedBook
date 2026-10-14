import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { getMaps } from "@/content/maps";

const db = new PGlite();
const playerId = "00000000-0000-4000-8000-000000000001";
const loremasterId = "00000000-0000-4000-8000-000000000002";
const invalidPaths = ["missing.webp", "folder/eriador.webp", "../eriador.webp", "eriador.webp/secret", "eriador-preview-preview.webp", "ERIADOR.webp", "eriador.png"];

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage; create schema private;
    grant usage on schema auth, storage to authenticated, anon;
    grant usage on schema private to authenticated;
    create table auth.users(id uuid primary key, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant select on storage.objects to authenticated, anon;
    insert into auth.users(id, raw_app_meta_data) values
      ('${playerId}', '{}'), ('${loremasterId}', '{"account_role":"loremaster"}');
  `);
  for (const migration of ["20261015000000_maps_bucket.sql", "20261022000000_content_visibility.sql"]) {
    await db.exec(await readFile(new URL(`../../supabase/migrations/${migration}`, import.meta.url), "utf8"));
  }
  for (const map of getMaps()) {
    for (const name of [`${map.id}.webp`, `${map.id}-preview.webp`]) await db.query("insert into storage.objects values ('maps', $1)", [name]);
  }
  for (const name of invalidPaths) await db.query("insert into storage.objects values ('maps', $1)", [name]);
  await db.exec("insert into storage.objects values ('portraits', 'eriador.webp')");
}, 30000);

afterAll(() => db.close());
beforeEach(async () => {
  await db.exec(`reset role;
    update auth.users set raw_app_meta_data = '{}', raw_user_meta_data = '{}' where id = '${playerId}';
    update auth.users set raw_app_meta_data = '{"account_role":"loremaster"}' where id = '${loremasterId}';
    set role authenticated;
    set request.jwt.claim.sub = '${playerId}';
  `);
});

async function readablePaths() {
  return (await db.query<{ name: string }>("select name from storage.objects order by name")).rows.map((row) => row.name);
}

describe("map storage RLS", () => {
  it("keeps the database allowlist identical to approved map classifications", async () => {
    await db.exec("reset role");
    const result = await db.query("select id, visibility from private.map_visibility order by id");
    expect(result.rows).toEqual(getMaps().map(({ id, visibility }) => ({ id, visibility })).sort((left, right) => left.id.localeCompare(right.id)));
    expect((await db.query<{ public: boolean }>("select public from storage.buckets where id = 'maps'")).rows[0].public).toBe(false);
  });

  it("limits players to approved full images and previews", async () => {
    const expected = getMaps().filter((map) => map.visibility === "player").flatMap((map) => [`${map.id}.webp`, `${map.id}-preview.webp`]).sort();
    expect(await readablePaths()).toEqual(expected);
    for (const name of invalidPaths) expect((await db.query<{ allowed: boolean }>("select private.can_read_map($1) as allowed", [name])).rows[0].allowed).toBe(false);
  });

  it("allows Loremasters only registered map objects, not arbitrary paths or buckets", async () => {
    await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
    expect(await readablePaths()).toEqual(getMaps().flatMap((map) => [`${map.id}.webp`, `${map.id}-preview.webp`]).sort());
  });

  it("does not trust editable user metadata or stale and forged JWT roles", async () => {
    await db.exec(`reset role;
      update auth.users set raw_user_meta_data = '{"account_role":"loremaster"}' where id = '${playerId}';
      set role authenticated;
      set request.jwt.claims = '{"app_metadata":{"account_role":"loremaster"}}';
    `);
    expect(await readablePaths()).not.toContain("core-loremaster.webp");
    await db.exec(`reset role;
      update auth.users set raw_app_meta_data = '{}' where id = '${loremasterId}';
      set role authenticated;
      set request.jwt.claim.sub = '${loremasterId}';
    `);
    expect(await readablePaths()).not.toContain("core-loremaster.webp");
  });

  it("denies anonymous, deleted and missing users", async () => {
    await db.exec("set role anon");
    expect(await readablePaths()).toEqual([]);
    await db.exec("set role authenticated; set request.jwt.claim.sub = ''");
    expect(await readablePaths()).toEqual([]);
    await db.exec("set request.jwt.claim.sub = '00000000-0000-4000-8000-000000000099'");
    expect(await readablePaths()).toEqual([]);
  });

  it("prevents players from changing the allowlist or account metadata", async () => {
    await expect(db.exec("update private.map_visibility set visibility = 'player'")).rejects.toMatchObject({ code: "42501" });
    await expect(db.exec("select * from private.map_visibility")).rejects.toMatchObject({ code: "42501" });
    await expect(db.exec("update auth.users set raw_app_meta_data = '{\"account_role\":\"loremaster\"}'")).rejects.toMatchObject({ code: "42501" });
  });
});