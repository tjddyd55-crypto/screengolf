import { redirect } from "next/navigation"
import { requireAdmin } from "@/server/auth/require-admin"
import { canManageStore } from "@/lib/admin/store-access"
import { AdminShell } from "@/components/admin-shell"

export default async function StoreLayout({children}:{children:React.ReactNode}) {
  const { admin } = await requireAdmin()
  if (!canManageStore(admin.id)) redirect("/admin")
  return <AdminShell store name={admin.name}>{children}</AdminShell>
}
