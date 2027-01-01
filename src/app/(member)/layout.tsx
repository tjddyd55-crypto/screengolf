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
    <MemberShell userName={context.user.name} clubName={context.current?.club.name ?? "소속 동호회 없음"}>
      {children}
    </MemberShell>
  );
}
