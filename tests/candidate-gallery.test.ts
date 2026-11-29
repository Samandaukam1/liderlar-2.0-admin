import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const realRequire = createRequire(import.meta.url);
const source = fs.readFileSync("src/app/(admin)/candidates/[id]/candidate-media-actions.ts", "utf8");
const candidate = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const mediaId = "33333333-3333-4333-8333-333333333333";

type Row = { id: string; candidate_id: string; bucket: string; mime_type: string | null; deleted_at: string | null; file_name: string };
function setup(row: Row, deny?: string, avatarUrl: string | null = null) {
  const touched: string[] = [];
  const permissions: string[] = [], paths: string[] = [], audited: unknown[] = [], refreshed: unknown[] = [];
  function makeQuery() {
    let timestamp: string | undefined;
    const filters: ((row: Row) => boolean)[] = [];
    const query = {
      update(changes: { deleted_at: string }) { timestamp = changes.deleted_at; return query; },
      eq(key: keyof Row, value: string) { filters.push((r) => r[key] === value); return query; },
      in(key: keyof Row, values: string[]) { filters.push((r) => values.includes(String(r[key]))); return query; },
      is(key: keyof Row, value: null) { filters.push((r) => r[key] === value); return query; },
      select() { return query; },
      async maybeSingle() {
        const matches = filters.every((predicate) => predicate(row));
        if (matches && timestamp) row.deleted_at = timestamp;
        return { data: matches ? { id: row.id, file_name: row.file_name, bucket: row.bucket, path: "photo.jpg" } : null, error: null };
      },
    };
    return query;
  }
  const mocks: Record<string, unknown> = {
    "@/lib/auth": { requirePermission: async (permission: string) => { permissions.push(permission); if (permission === deny) throw new Error("denied"); return { userId: "admin" }; } },
    "@/lib/supabase/admin": { createSupabaseAdminClient: () => ({
      from: (table: string) => table === "candidates" ? {
        update: (changes: { updated_at: string }) => { assert.ok(Number.isFinite(Date.parse(changes.updated_at))); return { eq: async (key: string, id: string) => { assert.equal(key, "id"); touched.push(id); return { error: null }; } }; },
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { avatar_url: avatarUrl }, error: null }) }) }),
      } : makeQuery(),
      storage: { from: (bucket: string) => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://storage.test/${bucket}/${path}` } }) }) },
    }) },
    "next/cache": { revalidatePath: (path: string) => paths.push(path) },
    "@/lib/audit": { logAudit: async (entry: unknown) => { audited.push(entry); } },
    "@/lib/public-profile-refresh": { refreshPublicProfiles: (ids: unknown) => refreshed.push(ids) },
  };
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const output: { removeCandidateGalleryImage?: (id: string, media: string) => Promise<{ ok: boolean }> } = {};
  new Function("require", "exports", compiled)((id: string) => mocks[id] ?? realRequire(id), output);
  return { remove: output.removeCandidateGalleryImage!, permissions, paths, audited, refreshed, touched };
}
const base = (): Row => ({ id: mediaId, candidate_id: candidate, bucket: "candidate-gallery", mime_type: "image/jpeg", deleted_at: null, file_name: "photo.jpg" });

test("a gallery image is removed only from its owner and both views are invalidated", async () => {
  const row = base(), mock = setup(row);
  assert.equal((await mock.remove(candidate, mediaId)).ok, true);
  assert.ok(row.deleted_at);
  assert.deepEqual(mock.permissions, ["candidates.edit", "media.delete"]);
  assert.deepEqual(mock.paths, [`/candidates/${candidate}`, "/media"]);
  assert.deepEqual(mock.refreshed, [[candidate]]);
  assert.equal(mock.audited.length, 1);
  assert.deepEqual(mock.touched, [candidate]);
});

test("another candidate, private bucket or previously deleted media cannot be removed", async () => {
  for (const changes of [{ candidate_id: other }, { bucket: "admin-private-files" }, { deleted_at: "2026-01-01" }]) {
    const row = { ...base(), ...changes }, before = row.deleted_at, mock = setup(row);
    assert.equal((await mock.remove(candidate, mediaId)).ok, false);
    assert.equal(row.deleted_at, before);
    assert.equal(mock.audited.length, 0);
  }
});

test("both edit and delete privileges are required", async () => {
  for (const denied of ["candidates.edit", "media.delete"]) {
    const row = base(), mock = setup(row, denied);
    await assert.rejects(mock.remove(candidate, mediaId), /denied/);
    assert.equal(row.deleted_at, null);
  }
});

test("legacy avatar-bucket gallery images and missing MIME metadata are supported", async () => {
  const row = { ...base(), bucket: "candidate-avatars", mime_type: null };
  assert.equal((await setup(row).remove(candidate, mediaId)).ok, true);
});

test("the currently selected portrait cannot be removed, even with URL query parameters", async () => {
  const row = { ...base(), bucket: "candidate-avatars" };
  const mock = setup(row, undefined, "https://storage.test/candidate-avatars/photo.jpg?v=2");
  assert.equal((await mock.remove(candidate, mediaId)).ok, false);
  assert.equal(row.deleted_at, null);
});
