import { getAdminTranslations } from "@/lib/admin/messages";
import { requireOwner } from "@/lib/admin/auth";
import { loadUsers } from "@/lib/admin/users/data";
import { formatCreated } from "@/lib/admin/users/model";
import { DataTable, EmptyState, PageHeader, StatusBadge, type DataColumn } from "@/components/admin/ui";
import { InviteForm, UserControls } from "@/components/admin/users/UsersForms";
import type { UserRow } from "@/lib/admin/users/data";

export default async function UsersPage() {
  await requireOwner();
  const t = await getAdminTranslations("Admin.users");
  const ui = t.raw("ui") as Record<string, string>;
  const columns = t.raw("columns") as Record<string, string>;
  const roles = t.raw("roles") as Record<string, string>;
  const { users, demo } = await loadUsers();
  const tableColumns: DataColumn<UserRow>[] = [
    { key: "name", label: columns.name, render: (user) => <span>{user.display_name || ui.noName}{user.self && <> <StatusBadge label={ui.self} tone="success" /></>}</span> },
    { key: "email", label: columns.email, render: (user) => <bdi dir="ltr">{user.email ?? ui.emailUnavailable}</bdi> },
    { key: "status", label: columns.status, render: (user) => <StatusBadge label={user.is_active ? ui.active : ui.inactive} tone={user.is_active ? "success" : "danger"} /> },
    { key: "created", label: columns.created, render: (user) => formatCreated(user.created_at) },
    { key: "actions", label: columns.actions, render: (user) => <UserControls key={`${user.id}-${user.role}-${user.is_active}`} id={user.id} role={user.role} active={user.is_active} self={user.self} ui={ui} roles={roles} /> },
  ];
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-6">
        {demo && <p role="note" className="rounded bg-amber-100 p-3 text-amber-950">{ui.demoNote}</p>}
        <section className="grid gap-3" aria-label={ui.listTitle}>
          <p role="heading" aria-level={2} className="font-semibold text-navy">{ui.listTitle}</p>
          {users.length === 0 ? <EmptyState title={ui.empty} body={ui.emptyBody} /> : <DataTable columns={tableColumns} rows={users} getKey={(user) => user.id} />}
        </section>
        <InviteForm ui={ui} roles={roles} roleHelp={t.raw("roleHelp") as Record<string, string>} />
      </div>
    </>
  );
}
