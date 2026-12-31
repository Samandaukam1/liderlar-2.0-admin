/**
 * UNIVERSAL DESIGN ENGINE — SOF MODUL.
 *
 * IKKALA REPODA AYNAN BIR XIL FAYL. `liderlar-admin` konfiguratsiyani
 * tahrirlaydi va saqlaydi, `liderlar-web` undan sayt chizadi. Test
 * (`encyclopedia-theme.test.ts`) ikki nusxani bayt-baytigacha solishtiradi.
 *
 * XAVFSIZLIK: tashkilot admini yozgan matn CSS ga HECH QACHON tushmaydi.
 * `normalizeTheme` ixtiyoriy JSON'ni oladi va faqat uch xil qiymatni
 * o'tkazadi: ro'yxatdagi kalit, chegaralangan son, `#rrggbb` rang. Rasm
 * manzili faqat o'zimizning storage'dan. Shu sababli bazaga to'g'ridan
 * yozilgan zararli konfiguratsiya ham saytga CSS yoki skript kirita olmaydi.
 *
 * Hech narsa import qilinmaydi: testlar `@/` taxallusini yecha olmaydi.
 */

/* ========================================================================= *
 * RANG MATEMATIKASI (WCAG 2.1)
 * ========================================================================= */

const HEX = /^#[0-9a-f]{6}$/;

export function normalizeHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let hex = value.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(hex)) hex = `#${[...hex.slice(1)].map((c) => c + c).join("")}`;
  return HEX.test(hex) ? hex : null;
}

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

/** `amount` = 0 -> a, 1 -> b. */
export function mix(a: string, b: string, amount: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * amount).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Rang ustidagi matn: oq yoki to'q — qaysi biri yaxshiroq o'qilsa. */
export function readableOn(background: string): string {
  return contrast("#ffffff", background) >= contrast("#0b1220", background) ? "#ffffff" : "#0b1220";
}

/** Rangni o'qiladigan bo'lguncha fonning teskarisiga suradi; tusi saqlanadi. */
export function ensureContrast(color: string, background: string, ratio: number): string {
  const target = luminance(background) > 0.35 ? "#000000" : "#ffffff";
  let result = color;
  for (let step = 0; step <= 20 && contrast(result, background) < ratio; step += 1) result = mix(color, target, step / 20);
  return result;
}

/* ========================================================================= *
 * PALITRALAR
 * ========================================================================= */

export interface PaletteColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  success: string;
  warning: string;
  error: string;
}

export interface PaletteSeed {
  primary: string;
  secondary: string;
  accent: string;
  /** Yorug' fon. Bo'lmasa asosiy rangdan juda yengil tus olinadi. */
  background?: string;
  surface?: string;
  text?: string;
}

export interface Palette extends PaletteSeed {
  id: string;
  label: string;
}

export const PALETTES: readonly Palette[] = [
  { id: "liderlar", label: "Liderlar moviy", primary: "#0b7fab", secondary: "#0a2748", accent: "#e0a100" },
  { id: "samarqand", label: "Samarqand lojuvardi", primary: "#1d4ed8", secondary: "#0f766e", accent: "#d97706" },
  { id: "registon", label: "Registon feruzasi", primary: "#0f766e", secondary: "#134e4a", accent: "#c2410c", background: "#f4faf8" },
  { id: "xiva", label: "Xiva g‘ishti", primary: "#9a3412", secondary: "#0f766e", accent: "#b45309", background: "#fbf6f1" },
  { id: "buxoro", label: "Buxoro oltini", primary: "#8a5a0b", secondary: "#3f2d14", accent: "#0e7490", background: "#faf7ef" },
  { id: "oxford", label: "Oksford to‘q ko‘ki", primary: "#1b2f5b", secondary: "#8c1d2f", accent: "#a67c2d", background: "#f8f8f6" },
  { id: "cambridge", label: "Kembrij yashili", primary: "#2f6b52", secondary: "#1f3a34", accent: "#b7791f", background: "#f6f9f6" },
  { id: "bordo", label: "Bordo", primary: "#7f1d3a", secondary: "#3b1220", accent: "#b7852b", background: "#fbf7f7" },
  { id: "diplomat", label: "Diplomatik ko‘k", primary: "#1e40af", secondary: "#1e293b", accent: "#b91c1c" },
  { id: "zumrad", label: "Zumrad", primary: "#047857", secondary: "#064e3b", accent: "#ca8a04" },
  { id: "oltin_qora", label: "Oltin va qora", primary: "#8f6b1e", secondary: "#17140d", accent: "#17140d", background: "#fbfaf6" },
  { id: "binafsha", label: "Shohona binafsha", primary: "#5b21b6", secondary: "#312e81", accent: "#be185d", background: "#faf9fd" },
  { id: "terakota", label: "Terakota", primary: "#b4431f", secondary: "#44332b", accent: "#0f766e", background: "#fcf8f5" },
  { id: "arktika", label: "Arktika", primary: "#0369a1", secondary: "#334155", accent: "#0891b2", background: "#f5f9fc" },
  { id: "grafit", label: "Grafit", primary: "#27303f", secondary: "#4b5563", accent: "#2563eb", background: "#f7f7f8" },
  { id: "monoxrom", label: "Monoxrom", primary: "#18181b", secondary: "#52525b", accent: "#52525b", background: "#fafafa" },
  { id: "bahor", label: "Bahor", primary: "#3f7d20", secondary: "#1d5c63", accent: "#db2777", background: "#f8fbf4" },
  { id: "anor", label: "Anor", primary: "#b0123b", secondary: "#4a0d22", accent: "#0f766e", background: "#fdf7f8" },
  { id: "tungi_osmon", label: "Tungi osmon", primary: "#3730a3", secondary: "#0f172a", accent: "#0891b2", background: "#f7f7fd" },
  { id: "kiber", label: "Kiber", primary: "#0e7490", secondary: "#3b0764", accent: "#a21caf", background: "#f5fafc" },
  { id: "qahva", label: "Qahva", primary: "#6b4226", secondary: "#2f1f15", accent: "#a16207", background: "#faf6f1" },
  { id: "okean", label: "Okean", primary: "#075985", secondary: "#0c4a6e", accent: "#ea580c", background: "#f4f9fb" },
  { id: "lavanda", label: "Lavanda", primary: "#6d4fc4", secondary: "#3d2f6b", accent: "#0f8a6a", background: "#f9f8fd" },
  { id: "polat", label: "Po‘lat va olov", primary: "#334155", secondary: "#0f172a", accent: "#c2410c", background: "#f6f7f9" },
];

const STATUS = { success: "#15803d", warning: "#b45309", error: "#b91c1c" };

/**
 * Uchta urug' rangdan to'liq 11 ranglik palitra. Neytral ranglar asosiy
 * rangning tusini oladi, matn esa har doim WCAG AA dan past bo'lmaydi.
 */
export function derivePalette(seed: PaletteSeed, mode: "light" | "dark"): PaletteColors {
  if (mode === "light") {
    const background = seed.background ?? mix("#ffffff", seed.primary, 0.035);
    const surface = seed.surface ?? "#ffffff";
    const worst = luminance(surface) < luminance(background) ? surface : background;
    const text = ensureContrast(seed.text ?? mix("#0d131c", seed.secondary, 0.18), worst, 7);
    return {
      primary: ensureContrast(seed.primary, worst, 4.5),
      secondary: ensureContrast(seed.secondary, worst, 4.5),
      accent: ensureContrast(seed.accent, worst, 4.5),
      background,
      surface,
      text,
      muted: ensureContrast(mix(text, worst, 0.36), worst, 4.6),
      border: mix(worst, text, 0.13),
      success: ensureContrast(STATUS.success, worst, 4.5),
      warning: ensureContrast(STATUS.warning, worst, 4.5),
      error: ensureContrast(STATUS.error, worst, 4.5),
    };
  }
  const background = mix("#0a0d13", seed.primary, 0.09);
  const surface = mix("#141922", seed.primary, 0.12);
  const text = "#f1f4f8";
  return {
    primary: ensureContrast(mix(seed.primary, "#ffffff", 0.25), surface, 4.6),
    secondary: ensureContrast(mix(seed.secondary, "#ffffff", 0.3), surface, 4.6),
    accent: ensureContrast(mix(seed.accent, "#ffffff", 0.2), surface, 4.6),
    background,
    surface,
    text,
    muted: ensureContrast(mix(text, surface, 0.35), surface, 4.6),
    border: mix(surface, text, 0.16),
    success: ensureContrast(STATUS.success, surface, 4.6),
    warning: ensureContrast(STATUS.warning, surface, 4.6),
    error: ensureContrast(STATUS.error, surface, 4.6),
  };
}

/* ========================================================================= *
 * SHRIFTLAR
 *
 * Hammasi SIL OFL yoki Apache 2.0. Har bir shrift `latin-ext` (oʻ, gʻ, ş, ç)
 * va `cyrillic-ext` (ў, қ, ғ, ҳ) harflarini qamraydi.
 * ========================================================================= */

export interface FontPair {
  id: string;
  label: string;
  heading: FontKey;
  body: FontKey;
  /** Katta raqam va bannerlar uchun. Bo'lmasa sarlavha shrifti. */
  display?: FontKey;
}

export const FONT_KEYS = [
  "manrope", "inter", "source_serif", "source_sans", "pt_serif", "pt_sans", "lora", "montserrat", "raleway", "rubik", "roboto", "roboto_slab",
  "ibm_plex_sans", "cormorant", "eb_garamond", "commissioner", "golos", "onest", "unbounded", "oswald", "exo2", "jura", "literata",
  "noto_serif_display", "alegreya", "alegreya_sans", "geologica", "nunito",
] as const;
export type FontKey = (typeof FONT_KEYS)[number];

export const FONT_PAIRS: readonly FontPair[] = [
  { id: "manrope", label: "Manrope — toza zamonaviy", heading: "manrope", body: "manrope" },
  { id: "akademik", label: "Source Serif + Source Sans", heading: "source_serif", body: "source_sans" },
  { id: "klassik", label: "PT Serif + PT Sans", heading: "pt_serif", body: "pt_sans" },
  { id: "nashr", label: "Lora + Inter", heading: "lora", body: "inter" },
  { id: "saroy", label: "Cormorant + Montserrat", heading: "cormorant", body: "montserrat", display: "cormorant" },
  { id: "garamond", label: "EB Garamond + Commissioner", heading: "eb_garamond", body: "commissioner" },
  { id: "didona", label: "Noto Serif Display + Golos", heading: "noto_serif_display", body: "golos", display: "noto_serif_display" },
  { id: "geometrik", label: "Montserrat + Inter", heading: "montserrat", body: "inter" },
  { id: "nafis", label: "Raleway + Onest", heading: "raleway", body: "onest" },
  { id: "kelajak", label: "Unbounded + Golos", heading: "unbounded", body: "golos", display: "unbounded" },
  { id: "texno", label: "Exo 2 + Jura raqamlar", heading: "exo2", body: "exo2", display: "jura" },
  { id: "korporativ", label: "IBM Plex Sans", heading: "ibm_plex_sans", body: "ibm_plex_sans" },
  { id: "material", label: "Roboto Slab + Roboto", heading: "roboto_slab", body: "roboto" },
  { id: "plakat", label: "Oswald + Source Sans", heading: "oswald", body: "source_sans", display: "oswald" },
  { id: "adabiy", label: "Literata + Commissioner", heading: "literata", body: "commissioner" },
  { id: "gumanist", label: "Alegreya + Alegreya Sans", heading: "alegreya", body: "alegreya_sans" },
  { id: "yumshoq", label: "Rubik + Nunito", heading: "rubik", body: "nunito" },
  { id: "texnologik", label: "Geologica + Onest", heading: "geologica", body: "onest" },
];

/* ========================================================================= *
 * USLUBLAR
 *
 * Har uslub — rang emas, MATERIAL: yuza, chiziq, soya, tugma, sarlavha,
 * fon va harakat. Qiymatlar palitra o'zgaruvchilariga tayanadi, ya'ni
 * har uslub har palitra bilan ishlaydi. Tuzilmaviy farqlar (qo'sh chiziq,
 * yaltirash, burchak belgisi) `tenant.css` da `data-style` bo'yicha.
 * ========================================================================= */

export const STYLE_IDS = [
  "classic_academic", "liquid_glass", "solid_glass", "soft_blur", "minimal", "editorial", "futuristic", "corporate", "luxury", "material_modern",
] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export interface Radius {
  button: number;
  card: number;
  input: number;
  modal: number;
  image: number;
}

export interface StyleDefinition {
  id: StyleId;
  label: string;
  description: string;
  radius: Radius;
  palette: string;
  fonts: string;
  motion: MotionPreset;
  tokens: Readonly<Record<string, string>>;
}

const tint = (name: string, percent: number, base = "transparent") => `color-mix(in srgb, var(--e-${name}) ${percent}%, ${base})`;

/** Uslub belgilamagan token shu yerdan olinadi. */
const BASE_TOKENS: Readonly<Record<string, string>> = {
  "page-image": "none",
  "card-bg": "var(--e-surface)",
  "card-border": "1px solid var(--e-border)",
  "card-shadow": "none",
  "card-shadow-hover": `0 14px 34px ${tint("text", 12)}`,
  "card-filter": "none",
  "btn-bg": "var(--e-primary)",
  "btn-fg": "var(--e-on-primary)",
  "btn-border": "1px solid transparent",
  "btn-shadow": "none",
  "btn-case": "none",
  "btn-tracking": "0",
  "btn-weight": "600",
  "btn2-bg": "transparent",
  "btn2-fg": "var(--e-text)",
  "btn2-border": "1px solid var(--e-border)",
  "input-bg": "var(--e-surface)",
  "input-border": `1px solid ${tint("text", 26, "var(--e-surface)")}`,
  "header-bg": "var(--e-surface)",
  "header-border": "1px solid var(--e-border)",
  "header-shadow": "none",
  "header-filter": "none",
  "footer-bg": tint("text", 4, "var(--e-background)"),
  "footer-fg": "var(--e-text)",
  "footer-muted": "var(--e-muted)",
  "footer-border": "1px solid var(--e-border)",
  "heading-weight": "700",
  "heading-tracking": "-0.015em",
  "heading-case": "none",
  "heading-line": "1.14",
  "label-case": "none",
  "label-tracking": "0",
  "section-gap": "clamp(3.5rem, 7vw, 6rem)",
};

export const STYLES: readonly StyleDefinition[] = [
  {
    id: "classic_academic",
    label: "Classic Academic",
    description: "Universitet nashriyoti ruhi: serif sarlavha, qo‘sh chiziq, qog‘oz foni.",
    radius: { button: 3, card: 3, input: 3, modal: 4, image: 2 },
    palette: "oxford",
    fonts: "akademik",
    motion: "fade",
    tokens: {
      "card-shadow": `0 1px 0 ${tint("text", 8)}`,
      "card-shadow-hover": `0 10px 24px ${tint("text", 10)}`,
      "header-border": "3px double var(--e-border)",
      "footer-bg": "var(--e-deep)",
      "footer-fg": "var(--e-on-deep)",
      "footer-muted": tint("on-deep", 72, "var(--e-deep)"),
      "footer-border": "3px double var(--e-accent)",
      "heading-weight": "600",
      "heading-tracking": "-0.005em",
    },
  },
  {
    id: "liquid_glass",
    label: "Liquid Glass",
    description: "Rangli yorug‘lik ustidagi suyuq shisha: qirra yaltirashi va chuqurlik.",
    radius: { button: 999, card: 28, input: 18, modal: 32, image: 22 },
    palette: "samarqand",
    fonts: "manrope",
    motion: "scale",
    tokens: {
      "page-image": `radial-gradient(60rem 40rem at 8% -8%, ${tint("primary", 34)}, transparent 62%), radial-gradient(48rem 36rem at 96% 12%, ${tint("accent", 24)}, transparent 60%), radial-gradient(56rem 44rem at 50% 108%, ${tint("secondary", 26)}, transparent 62%)`,
      "card-bg": tint("surface", 56),
      "card-border": `1px solid ${tint("glass-edge", 62)}`,
      "card-shadow": `inset 0 1px 0 ${tint("glass-edge", 80)}, inset 0 -1px 0 ${tint("text", 6)}, 0 18px 44px ${tint("primary", 14)}`,
      "card-shadow-hover": `inset 0 1px 0 ${tint("glass-edge", 95)}, 0 26px 60px ${tint("primary", 22)}`,
      "card-filter": "blur(22px) saturate(1.7)",
      "btn-shadow": `inset 0 1px 0 ${tint("glass-edge", 45)}, 0 10px 26px ${tint("primary", 34)}`,
      "btn2-bg": tint("surface", 50),
      "btn2-border": `1px solid ${tint("glass-edge", 70)}`,
      "input-bg": tint("surface", 78),
      "header-bg": tint("surface", 60),
      "header-border": `1px solid ${tint("glass-edge", 60)}`,
      "header-filter": "blur(26px) saturate(1.8)",
      "header-shadow": `0 12px 36px ${tint("primary", 12)}`,
      "footer-bg": tint("surface", 48),
      "footer-border": `1px solid ${tint("glass-edge", 60)}`,
    },
  },
  {
    id: "solid_glass",
    label: "Solid Glass",
    description: "Zich, sutrang shisha: o‘qilishi yuqori, qirralari aniq.",
    radius: { button: 12, card: 18, input: 12, modal: 20, image: 14 },
    palette: "arktika",
    fonts: "geometrik",
    motion: "slide",
    tokens: {
      "page-image": `linear-gradient(168deg, ${tint("primary", 16, "var(--e-background)")} 0, var(--e-background) 34rem)`,
      "card-bg": tint("surface", 88),
      "card-border": `1px solid ${tint("primary", 18, "var(--e-surface)")}`,
      "card-shadow": `0 2px 0 ${tint("primary", 10)}, 0 14px 32px ${tint("text", 8)}`,
      "card-shadow-hover": `0 2px 0 ${tint("primary", 26)}, 0 22px 44px ${tint("text", 13)}`,
      "card-filter": "blur(10px)",
      "btn-shadow": `inset 0 1px 0 ${tint("on-primary", 26)}`,
      "btn2-bg": tint("surface", 80),
      "header-bg": tint("surface", 90),
      "header-filter": "blur(12px)",
      "footer-bg": "var(--e-deep)",
      "footer-fg": "var(--e-on-deep)",
      "footer-muted": tint("on-deep", 72, "var(--e-deep)"),
    },
  },
  {
    id: "soft_blur",
    label: "Soft Blur",
    description: "Pastel bulut va chegarasiz, yumshoq soyali yuzalar.",
    radius: { button: 999, card: 32, input: 999, modal: 32, image: 26 },
    palette: "lavanda",
    fonts: "yumshoq",
    motion: "fade",
    tokens: {
      "page-image": `radial-gradient(44rem 30rem at 82% 0, ${tint("primary", 16)}, transparent 70%), radial-gradient(40rem 34rem at 0 42%, ${tint("accent", 11)}, transparent 70%)`,
      "card-border": "1px solid transparent",
      "card-shadow": `0 22px 60px -18px ${tint("primary", 24)}`,
      "card-shadow-hover": `0 32px 74px -16px ${tint("primary", 36)}`,
      "btn-shadow": `0 14px 30px -10px ${tint("primary", 60)}`,
      "btn2-bg": tint("primary", 10, "var(--e-surface)"),
      "btn2-fg": "var(--e-primary)",
      "btn2-border": "1px solid transparent",
      "input-bg": tint("primary", 5, "var(--e-surface)"),
      "header-bg": tint("background", 84),
      "header-border": "1px solid transparent",
      "header-filter": "blur(18px)",
      "footer-bg": tint("primary", 8, "var(--e-background)"),
      "footer-border": "1px solid transparent",
    },
  },
  {
    id: "minimal",
    label: "Minimal",
    description: "Faqat matn, bo‘shliq va ingichka chiziq.",
    radius: { button: 6, card: 0, input: 6, modal: 8, image: 4 },
    palette: "monoxrom",
    fonts: "nafis",
    motion: "none",
    tokens: {
      "card-bg": "transparent",
      "card-border": "0 solid transparent",
      "card-shadow-hover": "none",
      "btn2-border": "1px solid transparent",
      "header-bg": "var(--e-background)",
      "header-border": "1px solid transparent",
      "footer-bg": "var(--e-background)",
      "heading-weight": "600",
      "heading-tracking": "-0.025em",
      "section-gap": "clamp(4.5rem, 9vw, 8rem)",
    },
  },
  {
    id: "editorial",
    label: "Editorial",
    description: "Jurnal sahifasi: yirik sarlavha, ustun chiziqlari, katta bosh harf.",
    radius: { button: 0, card: 0, input: 0, modal: 0, image: 0 },
    palette: "bordo",
    fonts: "didona",
    motion: "slide",
    tokens: {
      "card-bg": "transparent",
      "card-border": "0 solid transparent",
      "card-shadow-hover": "none",
      "btn-bg": "var(--e-text)",
      "btn-fg": "var(--e-background)",
      "btn2-border": "1px solid var(--e-text)",
      "input-bg": "transparent",
      "header-bg": "var(--e-background)",
      "header-border": "1px solid var(--e-text)",
      "footer-bg": "var(--e-background)",
      "footer-border": "4px solid var(--e-text)",
      "heading-weight": "500",
      "heading-tracking": "-0.03em",
      "heading-line": "1.02",
    },
  },
  {
    id: "futuristic",
    label: "Futuristic",
    description: "Texnologik panel: nurli qirra, burchak belgisi, to‘r fon.",
    radius: { button: 4, card: 6, input: 4, modal: 8, image: 4 },
    palette: "kiber",
    fonts: "texno",
    motion: "scale",
    tokens: {
      "page-image": `linear-gradient(${tint("primary", 9)} 1px, transparent 1px), linear-gradient(90deg, ${tint("primary", 9)} 1px, transparent 1px), radial-gradient(50rem 30rem at 70% -6%, ${tint("primary", 26)}, transparent 70%)`,
      "card-bg": tint("surface", 82),
      "card-border": `1px solid ${tint("primary", 34, "var(--e-surface)")}`,
      "card-shadow-hover": `0 0 0 1px var(--e-primary), 0 0 34px ${tint("primary", 32)}`,
      "card-filter": "blur(6px)",
      "btn-shadow": `0 0 22px ${tint("primary", 42)}`,
      "btn-tracking": "0.03em",
      "btn2-fg": "var(--e-primary)",
      "btn2-border": "1px solid var(--e-primary)",
      "header-bg": tint("background", 78),
      "header-border": `1px solid ${tint("primary", 40)}`,
      "header-filter": "blur(14px)",
      "footer-border": `1px solid ${tint("primary", 40)}`,
      "heading-weight": "650",
    },
  },
  {
    id: "corporate",
    label: "Corporate",
    description: "Aniq to‘r, rangli header va ishonchli, bosiq ohang.",
    radius: { button: 8, card: 12, input: 8, modal: 14, image: 8 },
    palette: "diplomat",
    fonts: "korporativ",
    motion: "fade",
    tokens: {
      "card-shadow": `0 1px 2px ${tint("text", 8)}`,
      "header-bg": "var(--e-deep)",
      "header-border": "1px solid transparent",
      "footer-bg": "var(--e-deep)",
      "footer-fg": "var(--e-on-deep)",
      "footer-muted": tint("on-deep", 72, "var(--e-deep)"),
      "footer-border": "1px solid transparent",
      "section-gap": "clamp(3rem, 6vw, 5rem)",
    },
  },
  {
    id: "luxury",
    label: "Luxury",
    description: "Ingichka zarhal chiziq, keng bo‘shliq va sokin tantana.",
    radius: { button: 0, card: 2, input: 0, modal: 2, image: 0 },
    palette: "oltin_qora",
    fonts: "saroy",
    motion: "fade",
    tokens: {
      "card-border": `1px solid ${tint("primary", 38, "var(--e-surface)")}`,
      "card-shadow-hover": `0 24px 60px -20px ${tint("primary", 40)}`,
      "btn-bg": "var(--e-deep)",
      "btn-fg": "var(--e-on-deep)",
      "btn-border": "1px solid var(--e-primary)",
      "btn-tracking": "0.08em",
      "btn-weight": "500",
      "btn2-fg": "var(--e-primary)",
      "btn2-border": "1px solid var(--e-primary)",
      "input-bg": "transparent",
      "header-bg": "var(--e-background)",
      "header-border": `1px solid ${tint("primary", 45)}`,
      "footer-bg": "var(--e-deep)",
      "footer-fg": "var(--e-on-deep)",
      "footer-muted": tint("on-deep", 72, "var(--e-deep)"),
      "footer-border": "1px solid var(--e-primary)",
      "heading-weight": "500",
      "heading-tracking": "0",
      "heading-line": "1.08",
      "section-gap": "clamp(5rem, 10vw, 9rem)",
    },
  },
  {
    id: "material_modern",
    label: "Material Modern",
    description: "Tonal yuzalar, dumaloq indikator va qatlamli soya.",
    radius: { button: 999, card: 24, input: 14, modal: 28, image: 18 },
    palette: "zumrad",
    fonts: "material",
    motion: "slide",
    tokens: {
      "card-bg": tint("primary", 6, "var(--e-surface)"),
      "card-border": "1px solid transparent",
      "card-shadow-hover": `0 1px 3px ${tint("text", 22)}, 0 8px 18px ${tint("text", 12)}`,
      "btn2-bg": tint("primary", 14, "var(--e-surface)"),
      "btn2-fg": "var(--e-primary)",
      "btn2-border": "1px solid transparent",
      "input-bg": tint("primary", 5, "var(--e-surface)"),
      "header-bg": tint("primary", 7, "var(--e-background)"),
      "header-border": "1px solid transparent",
      "footer-bg": tint("primary", 11, "var(--e-background)"),
      "footer-border": "1px solid transparent",
      "heading-weight": "600",
    },
  },
];

/* ========================================================================= *
 * SAHIFA TARKIBI
 * ========================================================================= */

export type ModuleKey =
  | "candidates" | "biographies" | "applications" | "articles" | "events" | "rankings" | "certificates" | "statistics" | "cabinet"
  | "mehr365" | "podcasts" | "journals" | "vip" | "referral" | "ifm";
export type ModuleState = "enabled" | "disabled" | "coming_soon";
export type ModuleStates = Partial<Record<ModuleKey, ModuleState>>;

export interface BlockDefinition {
  key: BlockKey;
  label: string;
  /** Shu modul o'chiq bo'lsa blok chizilmaydi. */
  module?: ModuleKey;
  layouts: readonly { id: string; label: string }[];
}

export const BLOCK_KEYS = ["hero", "stats", "leaders", "ranking", "articles", "events", "about", "join", "contact"] as const;
export type BlockKey = (typeof BLOCK_KEYS)[number];

export const BLOCKS: readonly BlockDefinition[] = [
  { key: "hero", label: "Kirish bloki", layouts: [{ id: "split", label: "Ikki ustun" }, { id: "centered", label: "Markazda" }, { id: "banner", label: "To‘liq banner" }] },
  { key: "stats", label: "Ko‘rsatkichlar", module: "statistics", layouts: [{ id: "row", label: "Bir qatorda" }, { id: "cards", label: "Kartochkalar" }] },
  { key: "leaders", label: "Yetakchilar", module: "candidates", layouts: [{ id: "grid", label: "To‘r" }, { id: "spotlight", label: "Bittasi yirik" }, { id: "list", label: "Ro‘yxat" }] },
  { key: "ranking", label: "Reyting", module: "rankings", layouts: [{ id: "table", label: "Jadval" }, { id: "podium", label: "Shohsupa" }] },
  { key: "articles", label: "Maqolalar", module: "articles", layouts: [{ id: "cards", label: "Kartochkalar" }, { id: "feature", label: "Bosh maqola bilan" }, { id: "list", label: "Ro‘yxat" }] },
  { key: "events", label: "Tadbirlar", module: "events", layouts: [{ id: "cards", label: "Kartochkalar" }, { id: "timeline", label: "Vaqt chizig‘i" }] },
  { key: "about", label: "Tashkilot haqida", layouts: [{ id: "split", label: "Ikki ustun" }, { id: "text", label: "Faqat matn" }] },
  { key: "join", label: "Ariza chaqirig‘i", module: "applications", layouts: [{ id: "banner", label: "Keng banner" }, { id: "card", label: "Kartochka" }] },
  { key: "contact", label: "Bog‘lanish", layouts: [{ id: "columns", label: "Ustunlar" }, { id: "compact", label: "Ixcham" }] },
];

export const MENU_KEYS = ["leaders", "ranking", "articles", "events", "certificates", "about", "contact", "apply"] as const;
export type MenuKey = (typeof MENU_KEYS)[number];

export const MENU_ITEMS: Readonly<Record<MenuKey, { label: string; path: string; module?: ModuleKey }>> = {
  leaders: { label: "Yetakchilar", path: "/yetakchilar", module: "candidates" },
  ranking: { label: "Reyting", path: "/reyting", module: "rankings" },
  articles: { label: "Maqolalar", path: "/maqolalar", module: "articles" },
  events: { label: "Tadbirlar", path: "/tadbirlar", module: "events" },
  certificates: { label: "Sertifikatlar", path: "/sertifikatlar", module: "certificates" },
  about: { label: "Tashkilot haqida", path: "/haqida" },
  contact: { label: "Bog‘lanish", path: "/boglanish" },
  apply: { label: "Ariza qoldirish", path: "/ariza", module: "applications" },
};

export const HEADER_LAYOUTS = [
  { id: "classic", label: "Klassik" },
  { id: "centered", label: "Markazda" },
  { id: "floating", label: "Suzuvchi" },
] as const;
export const FOOTER_LAYOUTS = [
  { id: "columns", label: "Ustunlar" },
  { id: "centered", label: "Markazda" },
  { id: "compact", label: "Ixcham" },
] as const;
export const SOCIAL_STYLES = [
  { id: "outline", label: "Chiziqli" },
  { id: "solid", label: "To‘ldirilgan" },
  { id: "plain", label: "Oddiy" },
] as const;
export const MODES = [
  { id: "light", label: "Yorug‘" },
  { id: "dark", label: "Qorong‘i" },
  { id: "auto", label: "Qurilmaga qarab" },
] as const;
export const MOTION_PRESETS = [
  { id: "none", label: "Harakatsiz" },
  { id: "fade", label: "Fade" },
  { id: "slide", label: "Slide" },
  { id: "scale", label: "Scale" },
] as const;
export type MotionPreset = (typeof MOTION_PRESETS)[number]["id"];

/* ========================================================================= *
 * KONFIGURATSIYA
 * ========================================================================= */

export interface ThemeConfig {
  version: 1;
  style: StyleId;
  palette: string;
  custom: PaletteSeed;
  mode: (typeof MODES)[number]["id"];
  fonts: string;
  radius: Radius;
  motion: { preset: MotionPreset; speed: number; intensity: number; scrollReveal: boolean; stagger: boolean; hover: boolean; glass: boolean };
  header: (typeof HEADER_LAYOUTS)[number]["id"];
  footer: (typeof FOOTER_LAYOUTS)[number]["id"];
  socials: (typeof SOCIAL_STYLES)[number]["id"];
  identity: {
    logoUrl: string | null;
    logoDarkUrl: string | null;
    faviconUrl: string | null;
    bannerUrl: string | null;
    ogImageUrl: string | null;
    heroTitle: string;
    heroText: string;
    seoTitle: string;
    seoDescription: string;
  };
  menu: { key: MenuKey; visible: boolean; label: string }[];
  blocks: { key: BlockKey; enabled: boolean; layout: string }[];
}

export const CUSTOM_PALETTE = "custom";
export const RADIUS_MAX = 40;
/** 999 — "kapsula": faqat tugma va input uchun. */
export const RADIUS_PILL = 999;

export function styleById(id: string): StyleDefinition {
  return STYLES.find((s) => s.id === id) ?? STYLES[0];
}

/** Uslub tanlanganda unga mos to'liq boshlang'ich to'plam. */
export function themeForStyle(id: StyleId): ThemeConfig {
  const style = styleById(id);
  return {
    version: 1,
    style: style.id,
    palette: style.palette,
    custom: { primary: "#0b7fab", secondary: "#0a2748", accent: "#b7791f", background: "#f7fafc", surface: "#ffffff", text: "#101828" },
    mode: "light",
    fonts: style.fonts,
    radius: { ...style.radius },
    motion: { preset: style.motion, speed: 1, intensity: 0.5, scrollReveal: style.motion !== "none", stagger: style.motion !== "none", hover: true, glass: style.id.endsWith("glass") },
    header: style.id === "liquid_glass" ? "floating" : style.id === "luxury" || style.id === "editorial" ? "centered" : "classic",
    footer: style.id === "minimal" ? "compact" : style.id === "luxury" ? "centered" : "columns",
    socials: style.id === "material_modern" || style.id === "soft_blur" ? "solid" : style.id === "minimal" || style.id === "editorial" ? "plain" : "outline",
    identity: { logoUrl: null, logoDarkUrl: null, faviconUrl: null, bannerUrl: null, ogImageUrl: null, heroTitle: "", heroText: "", seoTitle: "", seoDescription: "" },
    menu: MENU_KEYS.map((key) => ({ key, visible: true, label: "" })),
    blocks: BLOCKS.map((block) => ({ key: block.key, enabled: true, layout: block.layouts[0].id })),
  };
}

export const DEFAULT_STYLE: StyleId = "corporate";

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const oneOf = <T extends string>(value: unknown, list: readonly T[], fallback: T): T => (list.includes(value as T) ? (value as T) : fallback);
const ids = <T extends string>(list: readonly { id: T }[]): T[] => list.map((item) => item.id);
const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
const number = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim().slice(0, max) : "";

export const ASSET_PATH = "/storage/v1/object/public/encyclopedia-assets/";

/** Faqat o'zimizning storage'dagi rasm: tashqi manzil kuzatuv yoki almashtirish vositasi bo'lardi. */
export function safeAssetUrl(value: unknown): string | null {
  // `new URL` ".." ni jimgina yechib yuboradi, shuning uchun xom matn tekshiriladi.
  if (typeof value !== "string" || value.length > 600 || /\.\.|%2e/i.test(value)) return null;
  try {
    const url = new URL(value);
    const local = url.protocol === "http:" && /^(127\.0\.0\.1|localhost)$/.test(url.hostname);
    if (!(url.protocol === "https:" && url.hostname.endsWith(".supabase.co")) && !local) return null;
    if (!url.pathname.startsWith(ASSET_PATH) || !/^[\w./-]+$/.test(url.pathname)) return null;
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

function radiusValue(value: unknown, fallback: number, pill: boolean): number {
  if (pill && value === RADIUS_PILL) return RADIUS_PILL;
  return Math.round(number(value, 0, RADIUS_MAX, fallback));
}

/** Tartibni saqlaydi, noma'lum va takror kalitni tashlaydi, yetishmaganini oxiriga qo'shadi. */
function ordered<K extends string, T extends { key: K }>(value: unknown, defaults: readonly T[], read: (raw: Json, fallback: T) => T): T[] {
  const result: T[] = [];
  for (const raw of Array.isArray(value) ? value.slice(0, 40) : []) {
    const fallback = defaults.find((item) => item.key === object(raw).key);
    if (fallback && !result.some((item) => item.key === fallback.key)) result.push(read(object(raw), fallback));
  }
  for (const item of defaults) if (!result.some((x) => x.key === item.key)) result.push({ ...item });
  return result;
}

/** Ixtiyoriy JSON -> har doim yaroqli konfiguratsiya. Hech qachon xato tashlamaydi. */
export function normalizeTheme(input: unknown): ThemeConfig {
  const raw = object(input);
  const base = themeForStyle(oneOf(raw.style, STYLE_IDS, DEFAULT_STYLE));
  const radius = object(raw.radius);
  const motion = object(raw.motion);
  const identity = object(raw.identity);
  const custom = object(raw.custom);
  const color = (key: keyof PaletteSeed) => normalizeHex(custom[key]) ?? base.custom[key]!;
  return {
    version: 1,
    style: base.style,
    palette: oneOf(raw.palette, [...ids(PALETTES), CUSTOM_PALETTE], base.palette),
    custom: { primary: color("primary"), secondary: color("secondary"), accent: color("accent"), background: color("background"), surface: color("surface"), text: color("text") },
    mode: oneOf(raw.mode, ids(MODES), base.mode),
    fonts: oneOf(raw.fonts, ids(FONT_PAIRS), base.fonts),
    radius: {
      button: radiusValue(radius.button, base.radius.button, true),
      card: radiusValue(radius.card, base.radius.card, false),
      input: radiusValue(radius.input, base.radius.input, true),
      modal: radiusValue(radius.modal, base.radius.modal, false),
      image: radiusValue(radius.image, base.radius.image, false),
    },
    motion: {
      preset: oneOf(motion.preset, ids(MOTION_PRESETS), base.motion.preset),
      speed: number(motion.speed, 0.5, 2, base.motion.speed),
      intensity: number(motion.intensity, 0, 1, base.motion.intensity),
      scrollReveal: bool(motion.scrollReveal, base.motion.scrollReveal),
      stagger: bool(motion.stagger, base.motion.stagger),
      hover: bool(motion.hover, base.motion.hover),
      glass: bool(motion.glass, base.motion.glass),
    },
    header: oneOf(raw.header, ids(HEADER_LAYOUTS), base.header),
    footer: oneOf(raw.footer, ids(FOOTER_LAYOUTS), base.footer),
    socials: oneOf(raw.socials, ids(SOCIAL_STYLES), base.socials),
    identity: {
      logoUrl: safeAssetUrl(identity.logoUrl),
      logoDarkUrl: safeAssetUrl(identity.logoDarkUrl),
      faviconUrl: safeAssetUrl(identity.faviconUrl),
      bannerUrl: safeAssetUrl(identity.bannerUrl),
      ogImageUrl: safeAssetUrl(identity.ogImageUrl),
      heroTitle: text(identity.heroTitle, 120),
      heroText: text(identity.heroText, 400),
      seoTitle: text(identity.seoTitle, 70),
      seoDescription: text(identity.seoDescription, 170),
    },
    menu: ordered(raw.menu, base.menu, (item, fallback) => ({ key: fallback.key, visible: bool(item.visible, true), label: text(item.label, 28) })),
    blocks: ordered(raw.blocks, base.blocks, (item, fallback) => ({
      key: fallback.key,
      enabled: bool(item.enabled, true),
      layout: oneOf(item.layout, BLOCKS.find((b) => b.key === fallback.key)!.layouts.map((l) => l.id), fallback.layout),
    })),
  };
}

/* ========================================================================= *
 * CSS GA AYLANTIRISH
 * ========================================================================= */

export function paletteSeed(config: ThemeConfig): PaletteSeed {
  if (config.palette === CUSTOM_PALETTE) return config.custom;
  return PALETTES.find((p) => p.id === config.palette) ?? PALETTES[0];
}

export function themeColors(config: ThemeConfig, mode: "light" | "dark"): PaletteColors {
  return derivePalette(paletteSeed(config), mode);
}

function colorVars(config: ThemeConfig, mode: "light" | "dark"): [string, string][] {
  const colors = themeColors(config, mode);
  const deep = mode === "light" ? mix(paletteSeed(config).secondary, "#05070b", 0.42) : mix(colors.background, "#000000", 0.35);
  return [
    ...(Object.entries(colors) as [string, string][]),
    ["on-primary", readableOn(colors.primary)],
    ["on-accent", readableOn(colors.accent)],
    ["deep", deep],
    ["on-deep", readableOn(deep)],
    ["glass-edge", mode === "light" ? "#ffffff" : "#8fa3bd"],
  ];
}

const block = (selector: string, pairs: readonly (readonly [string, string])[], extra = "") =>
  `${selector}{${pairs.map(([key, value]) => `--e-${key}:${value}`).join(";")}${extra}}`;

/** `scope` — faqat koddan keladi (masalan `.enc`), foydalanuvchi matni emas. */
export function themeStyleSheet(config: ThemeConfig, scope = ".enc"): string {
  const style = styleById(config.style);
  const pair = FONT_PAIRS.find((p) => p.id === config.fonts) ?? FONT_PAIRS[0];
  const { motion, radius } = config;
  const px = (value: number) => `${value}px`;
  const shared: [string, string][] = [
    ...Object.entries({ ...BASE_TOKENS, ...style.tokens }),
    ["font-heading", `var(--ef-${pair.heading})`],
    ["font-body", `var(--ef-${pair.body})`],
    ["font-display", `var(--ef-${pair.display ?? pair.heading})`],
    ["r-button", px(radius.button)],
    ["r-card", px(radius.card)],
    ["r-input", px(radius.input)],
    ["r-modal", px(radius.modal)],
    ["r-image", px(radius.image)],
    ["duration", `${Math.round(420 / motion.speed)}ms`],
    ["duration-fast", `${Math.round(180 / motion.speed)}ms`],
    ["shift", px(Math.round(6 + 34 * motion.intensity))],
    ["scale-from", (1 - 0.1 * motion.intensity).toFixed(3)],
    ["lift", motion.hover ? px(-Math.round(2 + 5 * motion.intensity)) : "0px"],
    ["stagger", motion.stagger ? `${Math.round(70 / motion.speed)}ms` : "0ms"],
  ];
  const light = colorVars(config, "light");
  const dark = colorVars(config, "dark");
  const sheets = [block(scope, [...light, ...shared], ";color-scheme:light"), block(`${scope}[data-mode="dark"]`, dark, ";color-scheme:dark")];
  if (config.mode === "auto") sheets.push(`@media (prefers-color-scheme:dark){${block(`${scope}[data-mode="auto"]`, dark, ";color-scheme:dark")}}`);
  return sheets.join("\n");
}

/** Sahifa chetidagi (overscroll) fon: `.enc` dan tashqarida o'zgaruvchilar yo'q. */
export function pageBackgroundCss(config: ThemeConfig): string {
  const rule = (mode: "light" | "dark") => `html,body{background:${themeColors(config, mode).background}}`;
  return config.mode === "auto" ? `${rule("light")}\n@media (prefers-color-scheme:dark){${rule("dark")}}` : rule(config.mode);
}

export function themeAttributes(config: ThemeConfig): Record<string, string> {
  const { motion } = config;
  return {
    "data-style": config.style,
    "data-mode": config.mode,
    "data-header": config.header,
    "data-footer": config.footer,
    "data-socials": config.socials,
    "data-motion": motion.preset,
    "data-reveal": motion.scrollReveal && motion.preset !== "none" ? "on" : "off",
    "data-hover": motion.hover ? "on" : "off",
    "data-glass": motion.glass ? "on" : "off",
  };
}

export interface ContrastCheck {
  mode: "light" | "dark";
  label: string;
  ratio: number;
  required: number;
  pass: boolean;
}

/** Brendlash sahifasidagi kontrast hisoboti. */
export function contrastReport(config: ThemeConfig): ContrastCheck[] {
  return (["light", "dark"] as const).flatMap((mode) => {
    const c = themeColors(config, mode);
    const check = (label: string, a: string, b: string, required: number) => {
      const ratio = Math.round(contrast(a, b) * 100) / 100;
      return { mode, label, ratio, required, pass: ratio >= required };
    };
    return [
      check("Matn / fon", c.text, c.background, 4.5),
      check("Matn / yuza", c.text, c.surface, 4.5),
      check("Ikkilamchi matn / fon", c.muted, c.background, 4.5),
      check("Ikkilamchi matn / yuza", c.muted, c.surface, 4.5),
      check("Asosiy rang / fon", c.primary, c.background, 4.5),
      check("Tugma matni / asosiy rang", readableOn(c.primary), c.primary, 4.5),
      check("Urg‘u rang / yuza", c.accent, c.surface, 4.5),
    ];
  });
}

export function moduleEnabled(states: ModuleStates | null | undefined, key: ModuleKey | undefined): boolean {
  return key === undefined || states?.[key] === "enabled";
}

/** Menyu: sozlamadagi tartib, faqat yoqilgan modullar. */
export function visibleMenu(config: ThemeConfig, states: ModuleStates): { key: MenuKey; label: string; path: string }[] {
  return config.menu
    .filter((item) => item.visible && moduleEnabled(states, MENU_ITEMS[item.key].module))
    .map((item) => ({ key: item.key, label: item.label || MENU_ITEMS[item.key].label, path: MENU_ITEMS[item.key].path }));
}
