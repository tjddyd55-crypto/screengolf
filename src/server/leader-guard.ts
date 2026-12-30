import "server-only";
import { redirect } from "next/navigation";
import type { ClubMemberRole } from "@prisma/client";
import { canOperateClub } from "@/server/club-access";
import { memberContext } from "@/server/member-context";

export async function requireLeader(roles: ClubMemberRole[] = ["LEADER", "STAFF"]) {
  const context = await memberContext();
  if (!context) redirect("/login");
  if (!context.current) redirect("/clubs/current");
  if (!canOperateClub(context.current, roles)) redirect("/dashboard");
  return context;
}
