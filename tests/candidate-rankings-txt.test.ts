import { test } from "node:test";
import assert from "node:assert/strict";
import { attachRankingContacts, rankingTelegramUsername, type CandidateRankingExportRow } from "../src/lib/candidate-ranking-contacts.ts";
import { candidateRankingTxtStream, formatCandidateRankingLines } from "../src/lib/candidate-rankings-txt.ts";

const row = (i: number): CandidateRankingExportRow => ({ id: String(i), full_name: `Aliyev Sardor ${i}`, slug: `aliyev-${i}`, avatar_url: null, region_id: null, regions: null, current_location: null, status: "published", created_at: "2026-12-05T10:00:00Z", deleted_at: null, position: i + 1, total_score: i * 1.25, profile_view_count: i * 2, telegramUsername: `@nomzod_${i}` });
test("TXT uses exact full name -- Telegram username -- profile views format with UTF-8 names", () => {
  assert.equal(formatCandidateRankingLines([{...row(0),full_name:"  Ўғилой\nҒайрат қизи  ",telegramUsername:"@ugiloy",total_score:12.345,profile_view_count:17},{...row(1),telegramUsername:null,total_score:0,profile_view_count:0}]), "1. Ўғилой Ғайрат қизи -- @ugiloy -- 17\r\n2. Aliyev Sardor 1 -- - -- 0");
});
test("contact lookup preserves export order and does not substitute slugs for missing usernames", () => {
  assert.equal(rankingTelegramUsername("https://t.me/Ali123/"), "@Ali123");
  assert.equal(rankingTelegramUsername("+998901234567"), null);
  const rows=attachRankingContacts([row(2),row(1)],[{candidate_id:"1",telegram_username:"ali123"}]);
  assert.deepEqual(rows.map(r=>r.id),["2","1"]);
  assert.equal(rows[0].telegramUsername,null);
  assert.equal(rows[1].telegramUsername,"@ali123");
});
test("stream loads every filtered chunk once and starts from the first page", async () => {
  const pages:number[]=[];
  const stream=await candidateRankingTxtStream(async page=>{
    pages.push(page);
    const start=(page-1)*500;
    return Array.from({length:Math.min(500,1201-start)},(_,i)=>row(start+i));
  });
  const content=await new Response(stream).text();
  const lines=content.trimEnd().split("\r\n");
  assert.deepEqual(pages,[1,2,3]);
  assert.equal(lines.length,1201);
  assert.ok(lines.every((line, index) => line.startsWith(`${index + 1}. `)));
  assert.equal(lines[500], "501. Aliyev Sardor 500 -- @nomzod_500 -- 1000");
  assert.equal(lines[0],"1. Aliyev Sardor 0 -- @nomzod_0 -- 0");
  assert.equal(lines.at(-1),"1201. Aliyev Sardor 1200 -- @nomzod_1200 -- 2400");
});
test("empty exports and database failures do not produce fake candidate rows", async () => {
  assert.equal(await new Response(await candidateRankingTxtStream(async()=>[])).text(),"");
  await assert.rejects(candidateRankingTxtStream(async()=>{throw new Error("database failed");}),/database failed/);
});
test("cancelling a download stops further chunk fetching", async () => {
  let calls=0;
  const stream=await candidateRankingTxtStream(async()=>{calls++;return Array.from({length:500},(_,i)=>row(i));});
  const reader=stream.getReader();
  await reader.read();
  await reader.cancel();
  assert.ok(calls<=2);
});

test("missing or invalid views cannot silently export scores or fake zeroes", () => {
  for (const profile_view_count of [undefined, null, -1, 0.2]) {
    assert.throws(() => formatCandidateRankingLines([{ ...row(1), profile_view_count }]), /ko‘rishlari/);
  }
});
