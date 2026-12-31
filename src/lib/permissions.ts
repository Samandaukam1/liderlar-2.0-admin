export const ROLES = [
  "super_admin",
  "admin",
  "editor",
  "moderator",
  "analyst",
  "viewer",
] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "dashboard.view",
  "candidates.view",
  "candidates.create",
  "candidates.edit",
  "candidates.publish",
  "candidates.archive",
  "articles.view",
  "articles.create",
  "articles.edit",
  "articles.submit",
  "articles.publish",
  "updates.view",
  "updates.review",
  "updates.merge",
  "tokens.view",
  "tokens.manage",
  "rankings.view",
  "rankings.manage",
  "rankings.adjust",
  "rankings.weights",
  "podcasts.view",
  "podcasts.manage",
  "journals.view",
  "journals.manage",
  "quotes.view",
  "quotes.manage",
  "top100.view",
  "top100.manage",
  "taxonomy.view",
  "taxonomy.manage",
  "applications.view",
  "applications.review",
  "applications.convert",
  // Koordinatorlar CRM. SQL tomondagi `role_permissions` bilan bir
  // xil bo'lishi SHART: RLS va server action bitta manbaga tayanadi
  // va ular ajralib ketsa, panel ko'rsatgan narsani baza rad etardi.
  "coordinators.view",
  "coordinators.manage",
  "coordinators.assign",
  "coordinators.reports",
  "intakes.view",
  "intakes.create",
  "intakes.edit",
  "intakes.link",
  "intakes.review",
  "intakes.approve",
  "intakes.promote",
  "intakes.publish",
  "media.view",
  "media.upload",
  "media.delete",
  "ai.use",
  "ai_prompts.view",
  "ai_prompts.edit",
  "ai_assistant.manage",
  "corner_video.manage",
  // Reklamalar (bot post captioni + biografik sahifa bari). SQL nusxasi
  // 20261109120000_ads.sql da: faqat admin (super_admin '*' orqali oladi).
  "ads.manage",
  "posts.view",
  "posts.manage",
  "posts.publish",
  // AI Sotuv (Telegram Business sotuv boti). `sales.learn` alohida:
  // o'rganish yugurishi pullik AI chaqiruvi qiladi, ko'rish esa qilmaydi.
  "sales.view",
  "sales.manage",
  "sales.learn",
  /*
   * MEHR 365+ va a'zo akkauntlari.
   *
   * SQL tomondagi `role_permissions` bilan bir xil bo'lishi SHART
   * (20260920150000_mehr_rls.sql): RLS va server action bitta
   * manbaga tayanadi va ular ajralib ketsa, panel ko'rsatgan
   * narsani baza rad etardi.
   *
   * `mehr.review` alohida: tadbirni tasdiqlash ball va sertifikat
   * yaratadi — bu ko'rishdan butunlay boshqa mas'uliyat.
   */
  "members.view",
  "members.manage",
  "mehr.view",
  "mehr.review",
  "mehr.manage",
  "points.view",
  "points.manage",
  "certificates.manage",
  "referrals.view",
  "referrals.manage",

  /*
   * VIP — IKKI DARAJA.
   *
   * `vip.view` obunani va huquqlarni ko'rish; `vip.manage` esa
   * faollashtirish, uzaytirish, to'xtatish. Ajratilgani ataylab:
   * obunani o'zgartirish PUL bilan bog'liq amal va u ko'rish
   * huquqiga qo'shib yuborilmasligi kerak.
   */
  "vip.view",
  "vip.manage",
  "notifications.view",
  "notifications.manage",
  "admins.manage",
  "audit.view",
  "settings.manage",
  "legal.manage",
  "import.run",
  "export.run",
  /*
   * ENSIKLOPEDIYALAR (ko'p tenant). SQL nusxasi
   * 20261231122000_encyclopedia_access.sql da. `manage` faqat super
   * adminda: u BARCHA tashkilotlarning paneliga yozish huquqini beradi.
   * Tashkilot adminlari bu ro'yxatda YO'Q — ular `user_roles` ga
   * qo'shilmaydi, o'z zanjiri bor (lib/encyclopedia/context.ts).
   */
  "encyclopedias.view",
  "encyclopedias.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const VIEW_ONLY: Permission[] = PERMISSIONS.filter((p) =>
  p.endsWith(".view"),
) as Permission[];

/**
 * Central role → permission matrix. Server actions, route handlers and RLS
 * policies must agree with this map; the SQL mirror lives in
 * supabase/migrations/0006_admin_and_audit.sql (role_permissions seed).
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  super_admin: PERMISSIONS,
  admin: PERMISSIONS.filter(
    (p) => !["admins.manage", "settings.manage", "rankings.weights", "encyclopedias.manage"].includes(p),
  ) as Permission[],
  editor: [
    "dashboard.view",
    "candidates.view",
    "articles.view",
    "articles.create",
    "articles.edit",
    "articles.submit",
    "quotes.view",
    "journals.view",
    "intakes.view",
    "intakes.create",
    "intakes.edit",
    "intakes.link",
    "intakes.review",
    "media.view",
    "media.upload",
    "ai.use",
    "posts.view",
    "posts.manage",
  ],
  moderator: [
    "dashboard.view",
    "candidates.view",
    "updates.view",
    "updates.review",
    "tokens.view",
    "applications.view",
    "applications.review",
    "intakes.view",
    "intakes.review",
    "media.view",
    "media.upload",
    "notifications.view",
    "posts.view",
    "sales.view",
    "coordinators.view",
    "coordinators.reports",
    "members.view",
    "mehr.view",
    "mehr.review",
    "points.view",
    "vip.view",
  ],
  analyst: [
    "dashboard.view",
    "candidates.view",
    "rankings.view",
    "articles.view",
    "podcasts.view",
    "journals.view",
    "applications.view",
    "intakes.view",
    "posts.view",
    "sales.view",
    "coordinators.view",
    "coordinators.reports",
    "members.view",
    "mehr.view",
    "points.view",
    "referrals.view",
    "vip.view",
    "export.run",
  ],
  viewer: VIEW_ONLY,
};

export function permissionsForRoles(roles: readonly string[]): Set<Permission> {
  const set = new Set<Permission>();
  for (const role of roles) {
    const perms = ROLE_PERMISSIONS[role as Role];
    if (perms) for (const p of perms) set.add(p);
  }
  return set;
}

export function hasPermission(
  roles: readonly string[],
  permission: Permission,
): boolean {
  return permissionsForRoles(roles).has(permission);
}

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super admin",
  admin: "Admin",
  editor: "Muharrir",
  moderator: "Moderator",
  analyst: "Tahlilchi",
  viewer: "Kuzatuvchi",
};
