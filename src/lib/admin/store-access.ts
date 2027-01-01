// Explicit mapping prevents an imported club administrator from inheriting SMS access.
export function canManageStore(id?: string, allowed = process.env.STORE_ADMIN_IDS ?? "") {
  return !!id && allowed.split(",").map(s => s.trim()).includes(id)
}
