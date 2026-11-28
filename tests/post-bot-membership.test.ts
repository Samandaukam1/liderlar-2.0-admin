import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const router = fs.readFileSync("src/lib/post-studio/bot-router.ts", "utf8");
const telegram = fs.readFileSync("src/lib/post-studio/telegram.ts", "utf8");
const sql = fs.readFileSync("supabase/migrations/20261128220000_post_bot_membership.sql", "utf8");
const start = router.slice(router.indexOf('  if (command === "/start")'), router.indexOf('  if (command === "/stop")'));

async function startRequest(status: string | Error) {
  const messages: { text: string; options: unknown }[] = [];
  const compiled = ts.transpile(`async function run() { ${start} }; return run();`, { target: ts.ScriptTarget.ES2022 });
  await new Function("command", "from", "chatId", "keyboard", "START_REPLY", "upsertSubscriber", "sendTelegramMessage", "console", compiled)(
    "/start", { id: 7 }, 7, ["admin"], "APPROVED", async () => {
      if (status instanceof Error) throw status;
      return status;
    }, async (_id: number, text: string, options: unknown) => { messages.push({ text, options }); }, { error() {} },
  );
  return messages;
}

test("new members get a pending message without privileged keyboard", async () => {
  const messages = await startRequest("pending");
  assert.equal(messages.length, 1);
  assert.match(messages[0].text, /So‘rovingiz yuborildi/);
  assert.equal(messages[0].options, undefined);
});
test("repeated start cannot bypass rejection and sends nothing", async () => {
  assert.deepEqual(await startRequest("rejected"), []);
});
test("approved members receive the welcome and keyboard", async () => {
  assert.deepEqual(await startRequest("approved"), [{ text: "APPROVED", options: { replyKeyboard: ["admin"] } }]);
});
test("database errors do not falsely confirm membership", async () => {
  const messages = await startRequest(new Error("offline"));
  assert.match(messages[0].text, /So‘rovni yuborib bo‘lmadi/);
  assert.notEqual(messages[0].text, "APPROVED");
});
test("database preserves current members, defaults new members to pending and forbids active unapproved rows", () => {
  assert.match(sql, /approval_status text not null default 'pending'/);
  assert.match(sql, /set approval_status = 'approved'/);
  assert.match(sql, /alter column is_active set default false/);
  assert.match(sql, /check \(not is_active or approval_status = 'approved'\)/);
  const conflict = sql.slice(sql.indexOf("on conflict"), sql.indexOf("returning approval_status"));
  assert.doesNotMatch(conflict, /set\s+approval_status\s*=/);
  assert.match(conflict, /is_active = \(member.approval_status = 'approved'\)/);
  assert.match(sql, /from public, anon, authenticated/);
  assert.match(sql, /to service_role/);
});
test("delivery and followups exclude pending and rejected people, including configured recipients", () => {
  const delivery = telegram.slice(telegram.indexOf("let subscriberQuery"));
  assert.match(delivery, /eq\("is_active", true\)\.eq\("approval_status", "approved"\)/);
  assert.match(delivery, /if \(!currentMember\) continue/);
  const seed = telegram.slice(telegram.indexOf("export async function ensureDeliverySubscribers"), telegram.indexOf("export interface TelegramFrom"));
  assert.match(seed, /approval_status: "pending"/);
  assert.match(seed, /ignoreDuplicates: true/);
  const followup = fs.readFileSync("src/lib/post-studio/instagram-followup.ts", "utf8");
  assert.match(followup, /eq\("approval_status", "approved"\)/);
});
