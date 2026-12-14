import { DashboardHome } from "@/components/admin/dashboard/dashboard-home";
import { requireStaff } from "@/lib/admin/auth";
import { getDashboardSummary } from "@/lib/admin/dashboard";

export default async function AdminHomePage() {
  await requireStaff();
  const { summary, role } = await getDashboardSummary();
  return <DashboardHome summary={summary} role={role} />;
}
