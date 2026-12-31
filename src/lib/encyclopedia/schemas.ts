import { z } from "zod";
import { COUNTRIES, SLUG_PATTERN, SOCIAL_KEYS } from "./config.ts";

/** Server action, API va test bitta tekshiruvdan o'tadi. */

const line = (max: number) => z.string().trim().max(max, `${max} belgidan oshmasin`).transform((v) => v.replace(/[\u0000-\u001f\u007f]+/g, " "));
const optionalLine = (max: number) => line(max).optional().default("").transform((v) => v || null);
const block = (max: number) => z.string().trim().max(max, `${max} belgidan oshmasin`).transform((v) => v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " "));

/** "example.uz" ham qabul qilinadi; faqat http(s) — `javascript:` havola bo'la olmaydi. */
export function normalizeUrl(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".") || url.username || url.password) return null;
    return url.toString().slice(0, 500);
  } catch {
    return null;
  }
}

export const optionalUrl = z.string().trim().max(500).optional().default("").transform((value, ctx) => {
  if (!value) return null;
  const url = normalizeUrl(value);
  if (!url) ctx.addIssue({ code: "custom", message: "Havola noto‘g‘ri. Masalan: https://example.uz" });
  return url;
});

const optionalEmail = z.string().trim().max(200).optional().default("").refine((v) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Email noto‘g‘ri").transform((v) => v || null);
const optionalPhone = z.string().trim().max(40).optional().default("").refine((v) => !v || /^\+?[\d\s()-]{7,}$/.test(v), "Telefon raqami noto‘g‘ri").transform((v) => v || null);

export const socialsSchema = z.object(Object.fromEntries(SOCIAL_KEYS.map((key) => [key, optionalUrl])) as Record<(typeof SOCIAL_KEYS)[number], typeof optionalUrl>)
  .partial().transform((value) => Object.fromEntries(Object.entries(value).filter(([, url]) => url)) as Record<string, string>);

export const contactSchema = z.object({
  name: optionalLine(160),
  position: optionalLine(160),
  email: optionalEmail,
  phone: optionalPhone,
  telegram: optionalLine(64),
});

export const organizationSchema = z.object({
  name: line(200).refine((v) => v.length >= 3, "Tashkilot nomini to‘liq yozing"),
  short_name: optionalLine(60),
  type_slug: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/, "Tashkilot turini tanlang"),
  country_code: z.string().refine((v) => COUNTRIES.some((c) => c.code === v), "Davlatni tanlang"),
  region: optionalLine(120),
  description: block(5000).optional().default(""),
  website_url: optionalUrl,
  public_email: optionalEmail,
  public_phone: optionalPhone,
  address: optionalLine(300),
  socials: socialsSchema.optional().default({}),
});

export const slugSchema = z.string().trim().toLowerCase().regex(SLUG_PATTERN, "Manzil 3–40 belgi: lotin harflari, raqam va chiziqcha");

export const createEncyclopediaSchema = organizationSchema.extend({
  slug: slugSchema,
  contact: contactSchema,
  modules: z.array(z.string().regex(/^[a-z][a-z0-9_]+$/)).max(30),
});

/** Tashkilot o'z panelida o'zgartira oladigan maydonlar (nom, tur va manzil — platformada). */
export const settingsSchema = organizationSchema.omit({ name: true, type_slug: true, country_code: true }).extend({
  short_name: line(60).refine((v) => v.length >= 2, "Qisqa nom kamida 2 belgi"),
});

export const memberSchema = z.object({
  position_title: optionalLine(160),
  faculty: optionalLine(160),
  course: optionalLine(60),
  study_group: optionalLine(60),
  org_bio: block(3000).optional().default("").transform((v) => v || null),
  achievements: z.array(line(300)).max(50).transform((list) => list.filter(Boolean)),
});

export const articleSchema = z.object({
  title: line(200).refine((v) => v.length >= 3, "Sarlavha juda qisqa"),
  slug: z.string().trim().toLowerCase().max(120).optional().default(""),
  excerpt: optionalLine(400),
  content: z.string().max(60000, "Maqola 60 000 belgidan oshmasin"),
  cover_url: optionalUrl,
  author_name: optionalLine(160),
  status: z.enum(["draft", "published", "archived"]),
});

export const eventSchema = z.object({
  title: line(200).refine((v) => v.length >= 3, "Tadbir nomi juda qisqa"),
  description: block(10000).optional().default(""),
  location: optionalLine(300),
  starts_at: z.string().min(1, "Boshlanish vaqtini kiriting"),
  ends_at: z.string().optional().default(""),
  cover_url: optionalUrl,
  registration_url: optionalUrl,
  status: z.enum(["draft", "published", "cancelled", "archived"]),
});

export const applicationLinkSchema = z.object({
  full_name: line(160).refine((v) => v.length >= 3, "Ism-familiyani yozing"),
  gender: z.enum(["male", "female"], { message: "Jinsini tanlang" }),
  position_title: optionalLine(160),
  faculty: optionalLine(160),
  course: optionalLine(60),
  study_group: optionalLine(60),
  contact_telegram: optionalLine(64),
});

/* Tashkilot vakili to'ldiradigan anketa. */
export const onboardingDraftSchema = z.object({
  name: line(200), short_name: line(60), type_slug: line(41), country_code: line(2), region: line(120),
  description: block(5000), website_url: line(500), public_email: line(200), public_phone: line(40), address: line(300),
  socials: z.object(Object.fromEntries(SOCIAL_KEYS.map((key) => [key, line(500)])) as Record<(typeof SOCIAL_KEYS)[number], ReturnType<typeof line>>).partial(),
  contact: z.object({ name: line(160), position: line(160), email: line(200), phone: line(40), telegram: line(64) }).partial(),
  brand: z.object({ primary: line(9), secondary: line(9), accent: line(9), style: line(40) }).partial(),
  desired_domain: line(253),
  modules: z.array(z.string().max(41)).max(30),
  note: block(2000),
}).partial();
export type OnboardingDraft = z.infer<typeof onboardingDraftSchema>;

export const onboardingSubmitSchema = organizationSchema.extend({
  description: block(5000).refine((v) => v.length >= 40, "Tashkilot haqida kamida 40 belgi yozing"),
  contact: contactSchema.refine((c) => c.name && c.phone, { message: "Mas’ul shaxs ismi va telefoni kerak" }),
});

export const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Forma to‘liq emas";
