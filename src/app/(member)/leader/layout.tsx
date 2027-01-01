import { redirect } from "next/navigation";
import { LeaderNav } from "@/components/leader-nav";
import { canOperateClub } from "@/server/club-access";
import { memberContext } from "@/server/member-context";

export default async function LeaderLayout({ children }: { children: React.ReactNode }) {
  const context = await memberContext();
  if (!context?.current || !canOperateClub(context.current)) redirect("/dashboard");
  return (
    <div>
      <LeaderNav />
      {children}
    </div>
  );
}
