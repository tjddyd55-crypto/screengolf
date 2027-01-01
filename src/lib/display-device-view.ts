const MODE_LABEL: Record<string, string> = {
  club_qr: "동호회 QR 체크인",
  club_ranking: "동호회 체크인 순위",
  club_rewards: "동호회 상품 달성",
  ranking: "랭킹",
  notice: "공지",
  media_full: "전체 화면",
  media_split: "분할 화면",
  unknown: "알 수 없음",
};

const UNIT_PATTERN = /^display-(\d+)$/;

export function displayUnitCode(unit: string, screen: string): string {
  const fromUnit = unit.trim();
  if (fromUnit) return fromUnit;
  const fromScreen = screen.trim();
  return UNIT_PATTERN.test(fromScreen) ? fromScreen : "";
}

export function displayUnitLabel(unit: string): string {
  const match = UNIT_PATTERN.exec(unit.trim());
  if (!match) return unit.trim();
  return `${Number(match[1])}번 모니터(${unit.trim()})`;
}

export function displayModeLabel(mode: string): string {
  const key = mode.trim();
  if (!key) return "-";
  return MODE_LABEL[key] ?? "기타 화면";
}

export function displayScreenLabel(screen: string, unit: string): string {
  const code = displayUnitCode(unit, screen);
  if (code) return displayUnitLabel(code);
  return screen.trim() || "-";
}

export function displayDeviceTitle(input: {
  adminLabel: string;
  label: string;
  unit: string;
  screen: string;
}): string {
  const unit = displayUnitCode(input.unit, input.screen);
  const custom = input.adminLabel.trim() || input.label.trim();
  if (custom && unit) return `${custom} · ${unit}`;
  if (custom) return custom;
  if (unit) return displayUnitLabel(unit);
  return "전광판 장비";
}
