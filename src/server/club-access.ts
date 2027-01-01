const OPERATING_CLUB_STATUS = new Set(["ACTIVE", "SUSPENDED"]);

export function canOperateClub(
  membership: { status: string; role: string; club: { status: string } } | null | undefined,
  roles: readonly string[] = ["LEADER", "STAFF"],
): boolean {
  if (!membership || membership.status !== "ACTIVE") return false;
  if (!roles.includes(membership.role)) return false;
  return OPERATING_CLUB_STATUS.has(membership.club.status);
}
