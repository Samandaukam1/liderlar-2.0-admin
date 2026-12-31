import type { Accent, StatusMeta } from "../statuses.ts";

/**
 * Ensiklopediyalar uchun umumiy atamalar. SOF modul: server ham, brauzer
 * ham, test ham o'qiydi — shu sababli `@/` importlari yo'q.
 */

export const PRIMARY_ENCYCLOPEDIA_ID = "00000000-0000-4000-8000-000000000001";
export const PLATFORM_ROOT_DOMAIN = "liderlar.uz";

export type EncyclopediaStatus = "draft" | "pending_review" | "active" | "suspended" | "archived";
export type MembershipStatus = "pending" | "approved" | "rejected" | "suspended" | "former_member";
export type ApplicationStatus = "link_sent" | "submitted" | "needs_info" | "approved" | "rejected" | "withdrawn";

const meta = (label: string, accent: Accent): StatusMeta => ({ label, accent });

export const ENCYCLOPEDIA_STATUS: Record<EncyclopediaStatus, StatusMeta> = {
  draft: meta("Qoralama", "lavender"),
  pending_review: meta("Tekshiruvda", "sky"),
  active: meta("Faol", "mint"),
  suspended: meta("To‘xtatilgan", "peach"),
  archived: meta("Arxivlangan", "neutral"),
};

/** Qaysi holatdan qaysiga o'tish mumkin. Arxivdan ham qaytish bor: ma'lumot o'chmaydi. */
export const STATUS_TRANSITIONS: Record<EncyclopediaStatus, readonly EncyclopediaStatus[]> = {
  draft: ["pending_review", "active", "archived"],
  pending_review: ["active", "draft", "archived"],
  active: ["suspended", "archived"],
  suspended: ["active", "archived"],
  archived: ["draft", "active"],
};

export const MEMBERSHIP_STATUS: Record<MembershipStatus, StatusMeta> = {
  pending: meta("Kutilmoqda", "sky"),
  approved: meta("Tasdiqlangan", "mint"),
  rejected: meta("Rad etilgan", "coral"),
  suspended: meta("To‘xtatilgan", "peach"),
  former_member: meta("Sobiq a’zo", "neutral"),
};

export const APPLICATION_STATUS: Record<ApplicationStatus, StatusMeta> = {
  link_sent: meta("Havola yuborilgan", "lavender"),
  submitted: meta("Yangi", "sky"),
  needs_info: meta("Ma’lumot kerak", "peach"),
  approved: meta("Tasdiqlangan", "mint"),
  rejected: meta("Rad etilgan", "coral"),
  withdrawn: meta("Qaytarib olingan", "neutral"),
};

export const APPLICATION_SOURCE: Record<string, string> = {
  panel_link: "Paneldan havola",
  telegram_link: "Telegram bot",
  site_form: "Sayt formasi",
  cabinet: "Liderlar kabineti",
};

export const DOMAIN_STATUS: Record<string, StatusMeta> = {
  pending: meta("Tekshirilmagan", "sky"),
  active: meta("Faol", "mint"),
  failed: meta("Tekshiruvdan o‘tmadi", "coral"),
  disabled: meta("O‘chirilgan", "neutral"),
};

export const SSL_STATUS: Record<string, StatusMeta> = {
  pending: meta("Kutilmoqda", "sky"),
  issued: meta("Ishlayapti", "mint"),
  failed: meta("Xato", "coral"),
};

export const ONBOARDING_STATUS: Record<string, StatusMeta> = {
  active: meta("To‘ldirilmoqda", "sky"),
  submitted: meta("Ko‘rib chiqish kerak", "amber"),
  needs_info: meta("Ma’lumot so‘ralgan", "peach"),
  approved: meta("Tasdiqlangan", "mint"),
  rejected: meta("Rad etilgan", "coral"),
  revoked: meta("Bekor qilingan", "neutral"),
  expired: meta("Muddati tugagan", "neutral"),
};

export const CONTENT_STATUS: Record<string, StatusMeta> = {
  draft: meta("Qoralama", "lavender"),
  published: meta("Nashr etilgan", "mint"),
  cancelled: meta("Bekor qilingan", "coral"),
  archived: meta("Arxivlangan", "neutral"),
};

export const CERTIFICATE_STATUS: Record<string, StatusMeta> = {
  active: meta("Amalda", "mint"),
  revoked: meta("Bekor qilingan", "coral"),
};

export const MODULE_STATE: Record<string, StatusMeta> = {
  enabled: meta("Yoqilgan", "mint"),
  disabled: meta("O‘chirilgan", "neutral"),
  coming_soon: meta("Tez kunda", "lavender"),
};

export const SOCIAL_KEYS = ["telegram", "instagram", "youtube", "facebook", "linkedin", "x", "tiktok"] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];
export const SOCIAL_LABELS: Record<SocialKey, string> = {
  telegram: "Telegram", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook", linkedin: "LinkedIn", x: "X (Twitter)", tiktok: "TikTok",
};

export const COUNTRIES: readonly { code: string; label: string }[] = [
  ["UZ", "O‘zbekiston"], ["KZ", "Qozog‘iston"], ["KG", "Qirg‘iziston"], ["TJ", "Tojikiston"], ["TM", "Turkmaniston"], ["AF", "Afg‘oniston"],
  ["AZ", "Ozarbayjon"], ["TR", "Turkiya"], ["RU", "Rossiya"], ["BY", "Belarus"], ["GE", "Gruziya"], ["AM", "Armaniston"], ["UA", "Ukraina"],
  ["CN", "Xitoy"], ["KR", "Janubiy Koreya"], ["JP", "Yaponiya"], ["IN", "Hindiston"], ["PK", "Pokiston"], ["MY", "Malayziya"], ["SG", "Singapur"], ["ID", "Indoneziya"],
  ["AE", "Birlashgan Arab Amirliklari"], ["SA", "Saudiya Arabistoni"], ["QA", "Qatar"], ["EG", "Misr"],
  ["GB", "Buyuk Britaniya"], ["DE", "Germaniya"], ["FR", "Fransiya"], ["IT", "Italiya"], ["ES", "Ispaniya"], ["PL", "Polsha"], ["LV", "Latviya"], ["LT", "Litva"],
  ["CZ", "Chexiya"], ["HU", "Vengriya"], ["AT", "Avstriya"], ["CH", "Shveytsariya"], ["NL", "Niderlandiya"], ["SE", "Shvetsiya"],
  ["US", "AQSH"], ["CA", "Kanada"], ["AU", "Avstraliya"],
].map(([code, label]) => ({ code, label }));

export const countryName = (code: string | null | undefined) => COUNTRIES.find((c) => c.code === code)?.label ?? code ?? "—";

export const UZ_REGIONS = [
  "Toshkent shahri", "Toshkent viloyati", "Andijon viloyati", "Buxoro viloyati", "Farg‘ona viloyati", "Jizzax viloyati", "Xorazm viloyati",
  "Namangan viloyati", "Navoiy viloyati", "Qashqadaryo viloyati", "Qoraqalpog‘iston Respublikasi", "Samarqand viloyati", "Sirdaryo viloyati", "Surxondaryo viloyati",
] as const;

/* ------------------------------ Tashkilot paneli ------------------------------ */

export interface OrgSection {
  key: string;
  label: string;
  path: string;
  permission: string;
  /** Modul o'chiq bo'lsa bo'lim menyudan ham, sahifadan ham yo'qoladi. */
  module?: string;
  group: string;
}

export const ORG_SECTIONS: readonly OrgSection[] = [
  { key: "dashboard", label: "Dashboard", path: "", permission: "dashboard.view", group: "Asosiy" },
  { key: "members", label: "Nomzodlar", path: "/nomzodlar", permission: "members.view", module: "candidates", group: "A’zolar" },
  { key: "applications", label: "Arizalar", path: "/arizalar", permission: "applications.view", module: "applications", group: "A’zolar" },
  { key: "rankings", label: "Reytinglar", path: "/reytinglar", permission: "rankings.view", module: "rankings", group: "A’zolar" },
  { key: "certificates", label: "Sertifikatlar", path: "/sertifikatlar", permission: "certificates.view", module: "certificates", group: "A’zolar" },
  { key: "articles", label: "Maqolalar", path: "/maqolalar", permission: "articles.view", module: "articles", group: "Kontent" },
  { key: "events", label: "Tadbirlar", path: "/tadbirlar", permission: "events.view", module: "events", group: "Kontent" },
  { key: "statistics", label: "Statistika", path: "/statistika", permission: "statistics.view", module: "statistics", group: "Kontent" },
  { key: "branding", label: "Brendlash", path: "/brendlash", permission: "branding.view", group: "Sayt" },
  { key: "domains", label: "Domen sozlamalari", path: "/domenlar", permission: "domains.view", group: "Sayt" },
  { key: "modules", label: "Modullar", path: "/modullar", permission: "modules.view", group: "Sayt" },
  { key: "settings", label: "Tashkilot ma’lumotlari", path: "/sozlamalar", permission: "settings.manage", group: "Boshqaruv" },
  { key: "admins", label: "Administratorlar", path: "/administratorlar", permission: "admins.view", group: "Boshqaruv" },
  { key: "audit", label: "Faoliyat tarixi", path: "/faoliyat", permission: "audit.view", group: "Boshqaruv" },
];

export function visibleSections(permissions: readonly string[], modules: Readonly<Record<string, string>>): OrgSection[] {
  return ORG_SECTIONS.filter((s) => permissions.includes(s.permission) && (!s.module || modules[s.module] === "enabled"));
}

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "encyclopedia.create": "Ensiklopediya yaratildi",
  "encyclopedia.status": "Holat o‘zgartirildi",
  "encyclopedia.update": "Tashkilot ma’lumotlari yangilandi",
  "encyclopedia.contact": "Mas’ul shaxs ma’lumotlari yangilandi",
  "panel.open": "Super admin panelni ochdi",
  "branding.draft": "Brend qoralamasi saqlandi",
  "branding.publish": "Brend nashr qilindi",
  "branding.restore": "Avvalgi brend tiklandi",
  "branding.reset": "Qoralama nashrdagi holatga qaytarildi",
  "module.state": "Modul holati o‘zgardi",
  "module.grant": "Modul ruxsati o‘zgardi",
  "admin.invite": "Administrator taklif qilindi",
  "admin.invite_revoke": "Taklif bekor qilindi",
  "admin.accept": "Taklif qabul qilindi",
  "admin.update": "Administrator roli yoki holati o‘zgardi",
  "admin.telegram_link": "Telegram ulandi",
  "application.link": "Anketa havolasi yaratildi",
  "application.submit": "Ariza keldi",
  "application.withdraw": "Ariza qaytarib olindi",
  "application.approved": "Ariza tasdiqlandi",
  "application.rejected": "Ariza rad etildi",
  "application.needs_info": "Qo‘shimcha ma’lumot so‘raldi",
  "membership.status": "A’zolik holati o‘zgardi",
  "membership.update": "A’zo ma’lumotlari yangilandi",
  "article.create": "Maqola yaratildi",
  "article.update": "Maqola yangilandi",
  "event.create": "Tadbir yaratildi",
  "event.update": "Tadbir yangilandi",
  "certificate.issue": "Sertifikat berildi",
  "certificate.revoke": "Sertifikat bekor qilindi",
  "points.add": "Ball berildi",
  "domain.add": "Domen qo‘shildi",
  "domain.verify": "Domen tekshirildi",
  "domain.primary": "Asosiy domen tanlandi",
  "domain.redirect": "Yo‘naltirish o‘zgardi",
  "domain.disable": "Domen o‘chirildi",
  "file.upload": "Fayl yuklandi",
  "onboarding.create": "Tashkilot anketasi havolasi yaratildi",
  "onboarding.revoke": "Anketa havolasi bekor qilindi",
  "onboarding.submit": "Tashkilot anketasi yuborildi",
  "onboarding.needs_info": "Tashkilotdan qo‘shimcha ma’lumot so‘raldi",
  "onboarding.approve": "Tashkilot anketasi tasdiqlandi",
  "onboarding.reject": "Tashkilot anketasi rad etildi",
  "type.save": "Tashkilot turi saqlandi",
  "role.permission": "Rol ruxsati o‘zgardi",
};

export const ACTOR_KIND: Record<string, string> = {
  super_admin: "Super admin", org_admin: "Tashkilot admini", member: "Foydalanuvchi", telegram: "Telegram", system: "Tizim",
};

/** Nomdan manzil taklifi: "Toshkent davlat yuridik universiteti" -> "toshkent-davlat-yuridik". */
export function suggestSlug(slugified: string): string {
  let slug = slugified.replace(/-+/g, "-").replace(/^-|-$/g, "");
  while (slug.length > 28 && slug.includes("-")) slug = slug.slice(0, slug.lastIndexOf("-"));
  return slug.slice(0, 40);
}

export const SLUG_PATTERN = /^(?!.*--)[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
