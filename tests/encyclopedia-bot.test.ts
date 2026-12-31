import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chooseKeyboard, genderKeyboard, genderPrompt, namePrompt, parseGenderPrompt, parseNamePrompt, parseOrgCallback, parseOrgStart, resultMessage, type OrgScope,
} from "../src/lib/encyclopedia/bot-messages.ts";

const scope: OrgScope = { encyclopedia_id: "d0000000-0000-4000-8000-000000000001", slug: "test-univ", name: "Test Universiteti", user_id: "a0000000-0000-4000-8000-000000000001" };
const token = "A".repeat(43);

test("ulash kaliti faqat to‘liq va aniq shaklda qabul qilinadi", () => {
  assert.equal(parseOrgStart(`/start org_${token}`), token);
  assert.equal(parseOrgStart(`/start@liderlar_bot org_${token}`), token);
  for (const bad of [`/start org_${token}x`, "/start org_qisqa", `/start ${token}`, `/start vip_${token}`, "/start", "", null]) assert.equal(parseOrgStart(bad), null);
});

test("ism savoli o‘z tashkilotini eslab qoladi, jins savoli bilan aralashmaydi", () => {
  assert.equal(parseNamePrompt(namePrompt(scope)), "test-univ");
  assert.equal(parseNamePrompt(namePrompt(scope, "juda qisqa")), "test-univ");
  assert.equal(parseNamePrompt(genderPrompt(scope, "Karimov Aziz")), null);
  assert.equal(parseGenderPrompt(genderPrompt(scope, "Karimov Aziz")), "Karimov Aziz");
  assert.equal(parseGenderPrompt("Boshqa bot xabari\nNomzod: Karimov Aziz"), null);
});

test("nomiga boshqa slug yozilgan tashkilot o‘z slug’ida qoladi", () => {
  assert.equal(parseNamePrompt(namePrompt({ ...scope, name: "Hiyla [liderlar]" })), "test-univ");
});

test("tahririyat havola oqimi xabarlari tashkilot oqimiga tushmaydi", () => {
  for (const text of ["Nomzodning to‘liq F.I.Sh.ini yozing", "🔗 ANKETA HAVOLASI\n\nEnsiklopediya: X [test-univ]", null]) assert.equal(parseNamePrompt(text), null);
});

test("tugmalar Telegram cheklovida va faqat o‘z prefiksida ishlaydi", () => {
  const buttons = [...chooseKeyboard([scope]), ...genderKeyboard(scope.encyclopedia_id)].flat();
  for (const button of buttons) {
    assert.ok(Buffer.byteLength(button.callback_data) <= 64);
    assert.equal(parseOrgCallback(button.callback_data)?.encyclopediaId, scope.encyclopedia_id);
  }
  for (const foreign of ["ilg:m", "chn:1", "crm:x", "op:1", "rv:1", "vip", "org:c:notuuid", "org:x:d0000000-0000-4000-8000-000000000001", null]) assert.equal(parseOrgCallback(foreign), null);
});

test("natija xabarida tashkilot nomi HTML bo‘lib ketmaydi", () => {
  const text = resultMessage({ organization: "<b>A&B</b>", link: "https://liderlar.uz/anketa/x" });
  assert.ok(text.includes("&lt;b&gt;A&amp;B&lt;/b&gt;"));
  assert.ok(text.includes("https://liderlar.uz/anketa/x"));
});
