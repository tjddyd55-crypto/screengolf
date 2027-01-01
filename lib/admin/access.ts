import {
  ADMIN_LOGIN_API_PATH,
  ADMIN_LOGIN_PATH,
  ADMIN_LOGOUT_API_PATH,
} from "@/lib/admin/constants-auth"

export function isAdminPagePath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/")
}

export function isAdminApiPath(pathname: string): boolean {
  return pathname === "/api/admin" || pathname.startsWith("/api/admin/")
}

export function isPublicAdminPath(pathname: string): boolean {
  return (
    pathname === ADMIN_LOGIN_PATH ||
    pathname.startsWith(`${ADMIN_LOGIN_PATH}/`) ||
    pathname === ADMIN_LOGIN_API_PATH ||
    pathname === ADMIN_LOGOUT_API_PATH
  )
}

export function isProtectedAdminPath(pathname: string): boolean {
  if (isPublicAdminPath(pathname)) return false
  return isAdminPagePath(pathname) || isAdminApiPath(pathname)
}
