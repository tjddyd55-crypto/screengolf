export const DISPLAY_MODES = [
  "ranking",
  "notice",
  "media_full",
  "media_split",
  "club_qr",
  "club_ranking",
  "club_rewards",
] as const
export type DisplayMode = (typeof DISPLAY_MODES)[number]

export const DISPLAY_MODE_LABELS: Record<DisplayMode, string> = {
  ranking: "랭킹 화면",
  notice: "공지사항",
  media_full: "가로 전체 화면",
  media_split: "세로 2분할 화면",
  club_qr: "동호회 QR 체크인",
  club_ranking: "동호회 체크인 순위",
  club_rewards: "동호회 상품 달성",
}

export const CLUB_DISPLAY_MODES = [
  "club_qr",
  "club_ranking",
  "club_rewards",
] as const
export type ClubDisplayMode = (typeof CLUB_DISPLAY_MODES)[number]

export function isClubDisplayMode(
  mode: string | null | undefined,
): mode is ClubDisplayMode {
  return CLUB_DISPLAY_MODES.includes(mode as ClubDisplayMode)
}

/** 파일·공지 없이 Scene만으로 송출 가능한 모드 */
export function isSelfContainedDisplayMode(mode: DisplayMode): boolean {
  return mode === "ranking" || isClubDisplayMode(mode)
}

export const ASSET_LAYOUT_TYPES = ["full", "split_left", "split_right"] as const
export type AssetLayoutType = (typeof ASSET_LAYOUT_TYPES)[number]

export const ASSET_FILE_TYPES = ["image", "pdf", "video"] as const
export type AssetFileType = (typeof ASSET_FILE_TYPES)[number]

export const ALLOWED_DISPLAY_MIMES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "video/mp4",
] as const

export const MAX_DISPLAY_FILE_SIZE = 20 * 1024 * 1024
export const MAX_DISPLAY_VIDEO_SIZE = 200 * 1024 * 1024

export const NOTICE_THEMES = [
  "default",
  "event",
  "warning",
  "promotion",
] as const
export type NoticeTheme = (typeof NOTICE_THEMES)[number]

export const NOTICE_THEME_LABELS: Record<NoticeTheme, string> = {
  default: "기본",
  event: "이벤트",
  warning: "주의",
  promotion: "프로모션",
}
