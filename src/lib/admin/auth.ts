import { getAdminSession } from "@/server/auth/session"
import { canManageStore } from "./store-access"

export async function isAdminAuthenticated(): Promise<boolean> {
  const session = await getAdminSession()
  return canManageStore(session?.admin?.id)
}
