import { redirect } from "next/navigation"
import { isAdminAuthenticated, isAdminAuthConfigured } from "@/lib/admin/auth"
import { ADMIN_AUTH_UNAVAILABLE_MESSAGE } from "@/lib/admin/constants-auth"
import styles from "../admin.module.css"
import AdminLoginForm from "./AdminLoginForm"

export const dynamic = "force-dynamic"

export default async function AdminLoginPage() {
  if (!isAdminAuthConfigured()) {
    return (
      <div className={styles.loginWrap}>
        <div className={styles.loginPanel}>
          <h1 className={styles.loginTitle}>관리자 로그인</h1>
          <p>{ADMIN_AUTH_UNAVAILABLE_MESSAGE}</p>
        </div>
      </div>
    )
  }

  if (await isAdminAuthenticated()) {
    redirect("/admin")
  }

  return (
    <div className={styles.loginWrap}>
      <div className={styles.loginPanel}>
        <h1 className={styles.loginTitle}>관리자 로그인</h1>
        <AdminLoginForm />
      </div>
    </div>
  )
}
