import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  BLOCKS, CUSTOM_PALETTE, FONT_KEYS, FONT_PAIRS, MENU_KEYS, PALETTES, STYLES, STYLE_IDS,
  contrastReport, normalizeTheme, safeAssetUrl, styleById, themeAttributes, themeForStyle, themeStyleSheet, visibleMenu,
} from "../src/lib/encyclopedia/theme.ts";

const asset = "https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/encyclopedia-assets/x/2026-12/a.webp";

test("talab qilingan miqdor: 10 uslub, 20+ palitra, 12+ shrift juftligi", () => {
  assert.equal(STYLES.length, 10);
  assert.deepEqual(STYLES.map((s) => s.id), [...STYLE_IDS]);
  assert.ok(PALETTES.length >= 20);
  assert.equal(new Set(PALETTES.map((p) => p.id)).size, PALETTES.length);
  assert.ok(FONT_PAIRS.length >= 12);
  for (const pair of FONT_PAIRS) for (const key of [pair.heading, pair.body, pair.display ?? pair.body]) assert.ok(FONT_KEYS.includes(key), key);
});

test("har palitra yorug' va qorong'i rejimda WCAG AA dan o'tadi", () => {
  for (const palette of PALETTES) {
    const failed = contrastReport({ ...themeForStyle("corporate"), palette: palette.id }).filter((c) => !c.pass);
    assert.deepEqual(failed, [], palette.id);
  }
});

test("o'qilmaydigan maxsus rang ham o'qiladigan holga keltiriladi", () => {
  const config = normalizeTheme({ palette: CUSTOM_PALETTE, custom: { primary: "#ffff00", secondary: "#fafafa", accent: "#eee", background: "#ffffff", surface: "#fff", text: "#f0f0f0" } });
  assert.deepEqual(contrastReport(config).filter((c) => !c.pass), []);
});

test("uslublar shunchaki rang emas: har birining tokenlari va radiusi o'ziga xos", () => {
  const seen = new Set(STYLES.map((s) => JSON.stringify([s.tokens, s.radius])));
  assert.equal(seen.size, STYLES.length);
  for (const style of STYLES) {
    const touched = Object.keys(style.tokens);
    for (const area of ["card-", "header-"]) assert.ok(touched.some((k) => k.startsWith(area)), `${style.id}: ${area}`);
    assert.ok(PALETTES.some((p) => p.id === style.palette) && FONT_PAIRS.some((f) => f.id === style.fonts), style.id);
  }
});

test("zararli konfiguratsiya CSS yoki skript kirita olmaydi", () => {
  const evil = "red;}</style><script>alert(1)</script>";
  const config = normalizeTheme({
    style: evil, palette: evil, fonts: evil, mode: evil, header: evil, footer: evil, socials: evil,
    custom: { primary: evil, background: "url(https://evil.example)" },
    radius: { card: evil, button: "10px;}", input: 1e9 }, motion: { preset: evil, speed: Infinity, intensity: "1" },
    identity: { logoUrl: "javascript:alert(1)", bannerUrl: "https://evil.example/x.png", faviconUrl: `${asset}?x=");}`, heroTitle: evil },
    menu: [{ key: evil }, { key: "leaders", label: evil }], blocks: [{ key: "hero", layout: evil }],
  });
  const css = themeStyleSheet(config);
  assert.doesNotMatch(css, /<|script|evil|javascript|url\(/i);
  assert.doesNotMatch(JSON.stringify(themeAttributes(config)), /[<>]/);
  assert.equal(config.identity.logoUrl, null);
  assert.equal(config.identity.bannerUrl, null);
  assert.equal(config.identity.faviconUrl, asset);
  assert.equal(config.radius.input, 40);
});

test("har qanday axlat kiritilsa ham yaroqli konfiguratsiya chiqadi va barqaror", () => {
  for (const junk of [null, undefined, 1, "x", [], { menu: 5, blocks: {} }, { blocks: [null, 1, { key: "hero" }, { key: "hero" }] }]) {
    const once = normalizeTheme(junk);
    assert.deepEqual(normalizeTheme(once), once);
    assert.equal(once.blocks.length, BLOCKS.length);
    assert.equal(once.menu.length, MENU_KEYS.length);
  }
});

test("blok tartibi va joylashuvi saqlanadi, yetishmagan blok oxiriga qo'shiladi", () => {
  const config = normalizeTheme({ blocks: [{ key: "about", enabled: false }, { key: "leaders", layout: "list" }] });
  assert.deepEqual(config.blocks.slice(0, 2), [{ key: "about", enabled: false, layout: "split" }, { key: "leaders", enabled: true, layout: "list" }]);
});

test("o'chirilgan modul menyudan yo'qoladi", () => {
  const config = normalizeTheme({});
  const keys = visibleMenu(config, { candidates: "enabled", articles: "disabled", events: "coming_soon" }).map((m) => m.key);
  assert.deepEqual(keys, ["leaders", "about", "contact"]);
});

test("rasm manzili faqat o'zimizning storage'dan", () => {
  assert.equal(safeAssetUrl(asset), asset);
  for (const bad of ["https://supabase.co.evil.com/storage/v1/object/public/encyclopedia-assets/a.png", asset.replace("encyclopedia-assets", "candidate-avatars"), asset.replace("https", "http"), `${asset}/../../x`, "data:image/png;base64,x", 5]) {
    assert.equal(safeAssetUrl(bad), null, String(bad));
  }
});

test("bitta tashkilot mavzusi boshqasiga ta'sir qilmaydi: hammasi o'z doirasida", () => {
  const css = themeStyleSheet(normalizeTheme({ mode: "auto" }), ".enc");
  for (const line of css.split("\n")) assert.match(line, /^(\.enc[[{]|@media \(prefers-color-scheme:dark\)\{\.enc\[)/);
  assert.notEqual(styleById("luxury").tokens["btn-bg"], styleById("corporate").tokens["btn-bg"]);
});

test("theme.ts ikkala repoda bayt-baytigacha bir xil", { skip: !existsSync("../liderlar-admin/src/lib/encyclopedia/theme.ts") || !existsSync("../liderlar-web/src/lib/encyclopedia/theme.ts") }, () => {
  assert.equal(readFileSync("../liderlar-admin/src/lib/encyclopedia/theme.ts", "utf8"), readFileSync("../liderlar-web/src/lib/encyclopedia/theme.ts", "utf8"));
});
