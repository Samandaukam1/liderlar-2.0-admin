import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { checkSubmittable, SUBMIT_PROBLEM_TEXT, TITLE_MIN_LENGTH, TITLE_MAX_LENGTH } from "../src/lib/articles/state.ts";

const source = readFileSync("src/app/(admin)/online-maqolalar/actions.ts", "utf8");
const code = source.slice(source.indexOf("const memberArticleSchema"), source.indexOf("/** Matn va bannerni saqlaydi."));
async function create(submit: boolean, missingCandidate = false) {
  const permissions: string[] = [];
  const inserts: Record<string, unknown>[] = [];
  const db = { from(table: string) {
    const query = {
      select() { return query; }, eq() { return query; }, is() { return query; },
      maybeSingle: async () => ({ data: missingCandidate ? null : { id: "candidate" }, error: null }),
      insert(value: Record<string, unknown>) { assert.equal(table, "member_articles"); inserts.push(value); return query; },
      single: async () => ({ data: { id: "article" }, error: null }),
    };
    return query;
  } };
  const compiled = ts.transpile(code.replace("export async function", "async function") + "\nreturn createMemberArticleAction;", { target: ts.ScriptTarget.ES2022 });
  const fn = new Function("z", "TITLE_MIN_LENGTH", "TITLE_MAX_LENGTH", "requirePermission", "isUuid", "createSupabaseAdminClient", "checkSubmittable", "SUBMIT_PROBLEM_TEXT", "logAudit", "revalidateArticleLists", compiled)(z, TITLE_MIN_LENGTH, TITLE_MAX_LENGTH,
    async (permission: string) => { permissions.push(permission); return { userId: "admin" }; }, () => true, () => db, checkSubmittable, SUBMIT_PROBLEM_TEXT, async () => {}, () => {});
  const form = new FormData();
  for (const [key, value] of Object.entries({ title: "Online maqola", subtitle: "", excerpt: "", content: "Qoralama matni" })) form.set(key, value);
  if (submit) form.set("submit_review", "on");
  return { result: await fn("candidate", form), inserts, permissions };
}

test("admin creation saves a draft in member_articles with candidate authorship and admin attribution", async () => {
  const { result, inserts, permissions } = await create(false);
  assert.equal(result.ok, true);
  assert.equal(inserts[0].candidate_id, "candidate");
  assert.equal(inserts[0].submitted_by, "admin");
  assert.equal(inserts[0].state, "draft");
  assert.deepEqual(permissions, ["articles.create"]);
});
test("submission requires submit permission and complete content/banner", async () => {
  const { result, inserts, permissions } = await create(true);
  assert.equal(result.ok, false);
  assert.equal(inserts.length, 0);
  assert.deepEqual(permissions, ["articles.create", "articles.submit"]);
});
test("missing or deleted candidate cannot receive a new online article", async () => {
  const { result, inserts } = await create(false, true);
  assert.equal(result.ok, false);
  assert.equal(inserts.length, 0);
});
