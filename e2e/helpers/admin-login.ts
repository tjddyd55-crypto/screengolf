import { expect, type APIRequestContext, type Page } from "@playwright/test"

export const E2E_ADMIN_PASSWORD = "e2e-admin-password"

export async function loginAdminRequest(request: APIRequestContext) {
  const login = await request.post("/api/admin/auth/login", {
    data: { password: E2E_ADMIN_PASSWORD },
  })
  expect(login.ok()).toBeTruthy()
}

export async function loginAdminPage(page: Page) {
  await page.goto("/admin/login")
  await page.getByLabel("관리자 비밀번호").fill(E2E_ADMIN_PASSWORD)
  await page.getByRole("button", { name: "로그인" }).click()
  await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 20_000 })
}
