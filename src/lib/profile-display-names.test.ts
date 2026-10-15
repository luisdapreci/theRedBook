import { afterAll, beforeAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

const db = new PGlite();
const existingId = "00000000-0000-4000-8000-000000000001";
const customId = "00000000-0000-4000-8000-000000000002";
const newId = "00000000-0000-4000-8000-000000000003";

beforeAll(async () => {
  await db.exec(`
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql as 'select null::uuid';
  `);
  await db.exec(await readFile(new URL("../../supabase/migrations/20261013000000_profiles.sql", import.meta.url), "utf8"));
  await db.query("insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3), ($4, $5, '{}')", [
    existingId, "reader@example.test", JSON.stringify({ full_name: "Full Name" }),
    customId, "custom@example.test",
  ]);
  await db.query("update public.profiles set display_name = 'Custom Name' where id = $1", [customId]);
  await db.exec(await readFile(new URL("../../supabase/migrations/20261024000000_profile_display_names.sql", import.meta.url), "utf8"));
}, 30000);

afterAll(() => db.close());

async function displayName(id: string) {
  const result = await db.query<{ display_name: string }>("select display_name from public.profiles where id = $1", [id]);
  return result.rows[0].display_name;
}

it("backfills existing email-derived names without losing profiles that have no account name", async () => {
  expect(await displayName(existingId)).toBe("Full Name");
  expect(await displayName(customId)).toBe("Custom Name");
});

it("uses account names on signup and synchronizes subsequent changes", async () => {
  await db.query("insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3)", [
    newId, "new@example.test", JSON.stringify({ display_name: "Chosen Name", full_name: "Full Name" }),
  ]);
  expect(await displayName(newId)).toBe("Chosen Name");
  await db.query("update auth.users set raw_user_meta_data = $1 where id = $2", [
    JSON.stringify({ display_name: " ", full_name: " Updated Name " }), newId,
  ]);
  expect(await displayName(newId)).toBe("Updated Name");
  await db.query("update auth.users set raw_user_meta_data = $1 where id = $2", [
    JSON.stringify({ name: "N".repeat(80) }), newId,
  ]);
  expect(await displayName(newId)).toBe("N".repeat(60));
  await db.query("update auth.users set raw_user_meta_data = '{}' where id = $1", [newId]);
  expect(await displayName(newId)).toBe("N".repeat(60));
});
