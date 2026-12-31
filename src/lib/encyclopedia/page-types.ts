/** Sahifa argumentlari. `PageProps` globali faqat `next typegen` dan keyin paydo bo'ladi, toza klonda esa `tsc` yiqilardi. */
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export interface IdPage { params: Promise<{ id: string }>; searchParams: SearchParams }
export interface SlugPage { params: Promise<{ slug: string }>; searchParams: SearchParams }
export interface SlugIdPage { params: Promise<{ slug: string; id: string }>; searchParams: SearchParams }
export interface TokenPage { params: Promise<{ token: string }> }
export const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
