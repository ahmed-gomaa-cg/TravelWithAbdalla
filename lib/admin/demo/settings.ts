import copy from "../../../messages/admin/users.json";

/** Fictional users shown by the DEMO preview of the users screen (read-only). */
export type DemoUser = { id: string; display_name: string; email: string; role: "owner" | "staff"; is_active: boolean; created_at: string; self: boolean };

export const demoUsers: DemoUser[] = copy.demo.users.map((user, index) => ({
  id: `demo-user-${index + 1}`,
  display_name: user.name,
  email: user.email,
  role: user.role === "owner" ? "owner" : "staff",
  is_active: user.active,
  created_at: `2026-0${index + 3}-1${index + 1}T09:00:00Z`,
  self: index === 0,
}));
