export const ADMIN_COOKIE_NAME = "admin_session"

export const ADMIN_LOGIN_PATH = "/admin/login"
export const ADMIN_LOGIN_API_PATH = "/api/admin/auth/login"
export const ADMIN_LOGOUT_API_PATH = "/api/admin/auth/logout"

export const ADMIN_PASSWORD_ENV = "ADMIN_PASSWORD"
export const ADMIN_SESSION_SECRET_ENV = "ADMIN_SESSION_SECRET"

export const ADMIN_AUTH_UNAVAILABLE_MESSAGE =
  "관리자 인증 환경변수가 설정되지 않아 관리자 화면을 열 수 없습니다. ADMIN_PASSWORD와 ADMIN_SESSION_SECRET을 설정한 뒤 다시 시도하세요."
