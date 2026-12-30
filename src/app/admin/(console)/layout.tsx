import { canManageStore } from "@/lib/admin/store-access";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { getAdminSession } from "@/server/auth/session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession();
  if (!session?.admin) redirect("/admin/login");
  return <AdminShell store={canManageStore(session.admin.id)} name={session.admin.name}>{children}</AdminShell>;
}
