import "server-only";
import { cache } from "react";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { must } from "./result";

/** Platforma sahifalari uchun umumiy o'qishlar. Chaqiruvchi avval `requirePermission` qilgan bo'lishi SHART. */

export interface TypeRow { slug: string; name: string; sort_order: number; is_active: boolean; is_system: boolean }
export interface ModuleRow { key: string; name: string; description: string; availability: "ready" | "planned" | "locked"; default_state: string }

export const listTypes = cache(async (): Promise<TypeRow[]> =>
  (must(await createSupabaseAdminClient().from("encyclopedia_types").select("slug, name, sort_order, is_active, is_system").neq("slug", "platform").order("sort_order").order("name")) ?? []) as TypeRow[]);

export const activeTypes = async () => (await listTypes()).filter((t) => t.is_active).map(({ slug, name }) => ({ slug, name }));

export const listModules = cache(async (): Promise<ModuleRow[]> =>
  (must(await createSupabaseAdminClient().from("encyclopedia_module_registry").select("key, name, description, availability, default_state").order("sort_order")) ?? []) as ModuleRow[]);

export const readyModules = async () => (await listModules()).filter((m) => m.availability === "ready");

/** Tanlov ro'yxatlari uchun. Asosiy Liderlar.uz kirmaydi: u bu paneldan boshqarilmaydi. */
export async function organizationOptions(): Promise<{ id: string; slug: string; name: string; status: string }[]> {
  return (must(await createSupabaseAdminClient().from("encyclopedias").select("id, slug, name, status").eq("is_primary", false).neq("status", "archived").order("name").limit(500)) ?? []) as { id: string; slug: string; name: string; status: string }[];
}

/** PostgREST `ilike` ichida maxsus belgilar so'rovni buzmasin. */
export const likeTerm = (q: string) => `%${q.replace(/[%_\\,()"]/g, " ").trim().slice(0, 80)}%`;
