import "server-only";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/server/auth/session";

export async function requireAdmin() {
  const session = await getAdminSession();
  if (!session?.admin) redirect("/admin/login");
  return { ...session, admin: session.admin };
}
