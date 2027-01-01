import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MemberShell } from "@/components/member-shell";
import { optionalNext } from "@/lib/utils";
import { memberContext } from "@/server/member-context";

export default async function MemberLayout({ children }: { children: React.ReactNode }) {
  const context = await memberContext();
  if (!context) {
    const headerList = await headers();
    const next = optionalNext(headerList.get("x-pathname")) ?? "/dashboard";
    redirect(`/login?next=${encodeURIComponent(next)}&reason=expired`);
  }
  return (
    <MemberShell active={context.memberships.some(m => m.status === "ACTIVE" && m.club.status === "ACTIVE")}>
      {children}
    </MemberShell>
  );
}
