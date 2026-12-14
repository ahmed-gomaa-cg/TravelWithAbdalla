import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner, requireStaff, type AppRole } from "./auth";
import common from "../../messages/admin/common.json";

export type AdminActionResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };
const errors: Record<string, string> = {
  "23505": common.errorDuplicate, "23503": common.errorRelated, "23514": common.errorInvalid,
  "42501": common.errorForbidden, PGRST116: common.errorMissing,
  forbidden: common.errorForbidden, unauthorized: common.errorForbidden, invalid_request: common.errorInvalid,
  invalid_transition: common.errorTransition, not_enough_seats: common.errorSeats,
  capacity_below_reserved: common.errorCapacity, departure_has_bookings: common.errorDeparture,
};
export function mapAdminError(error: unknown): AdminActionResult<never> {
  const value = error as { code?: string; message?: string } | null;
  const code = value?.code ?? "unknown";
  return { ok: false, code, error: errors[code] ?? common.error };
}
export type AdminActionDependencies = { requireStaff: typeof requireStaff; requireOwner: typeof requireOwner; revalidatePath: typeof revalidatePath };
const defaultDependencies: AdminActionDependencies = { requireStaff, requireOwner, revalidatePath };
export function adminAction<I, O>(options: {
  schema: z.ZodType<I>;
  role: AppRole;
  paths?: string[];
  publicPaths?: string[];
  handler: (input: I, ctx: { role: AppRole }) => Promise<O>;
}, dependencies: AdminActionDependencies = defaultDependencies) {
  return async (input: unknown): Promise<AdminActionResult<O>> => {
    try {
      const identity = options.role === "owner" ? await dependencies.requireOwner() : await dependencies.requireStaff();
      if (identity.mode === "demo") return { ok: false, code: "demo_read_only", error: common.demoReadOnly };
      const parsed = options.schema.safeParse(input);
      if (!parsed.success) return { ok: false, code: "invalid_request", error: common.errorInvalid };
      const data = await options.handler(parsed.data, { role: identity.role });
      for (const path of new Set(["/admin", ...(options.paths ?? []), ...(options.publicPaths ?? [])])) dependencies.revalidatePath(path);
      return { ok: true, data };
    } catch (error) {
      if (typeof error === "object" && error !== null && "digest" in error && String(error.digest).startsWith("NEXT_REDIRECT")) throw error;
      return mapAdminError(error);
    }
  };
}
