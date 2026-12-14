import "server-only";
import { getAdminSource, demoRows } from "@/lib/admin/source";
import { demoBlogPosts } from "@/lib/admin/demo/content";

export async function readAdminTable<T = Record<string, unknown>>(table: string): Promise<T[]> {
  const source = await getAdminSource();
  if (source.mode === "demo") {
    if (table === "blog_posts") return demoBlogPosts as unknown as T[];
    return [...demoRows<T>(source, table)];
  }
  const { data, error } = await source.db.from(table).select("*");
  if (error) throw error;
  return (data ?? []) as T[];
}

export async function readAdminTableOrdered<T extends Record<string, unknown>>(table: string, column = "sort_order"): Promise<T[]> {
  const source = await getAdminSource();
  if (source.mode === "demo") {
    const rows = table === "blog_posts" ? demoBlogPosts as unknown as T[] : [...demoRows<T>(source, table)];
    return rows.sort((a, b) => Number(a[column] ?? 0) - Number(b[column] ?? 0));
  }
  const { data, error } = await source.db.from(table).select("*").order(column, { ascending: true });
  if (error) throw error;
  return (data ?? []) as T[];
}
