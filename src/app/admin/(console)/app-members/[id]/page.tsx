import { updatePass } from "@/app/actions/personal";
import { canManageStore } from "@/lib/admin/store-access";
import { listMembers } from "@/lib/db/store-members";
import { normalizeKrMobile } from "@/lib/phone";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { adminUserStatus, revealPhoneAction } from "@/app/actions/admin";
import { ActionForm, SubmitButton, controlClass } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { USER_STATUS_LABEL } from "@/lib/labels";
import { formatPhone, maskPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { phoneRevealValid } from "@/server/phone-reveal";
import { requireAdmin } from "@/server/auth/require-admin";
import { writeAudit } from "@/server/audit";

export default async function AdminMemberDetail({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin();
  const { id } = await params;
  await writeAudit({ adminId: session.admin?.id, action: "MEMBER_VIEW", entityType: "User", entityId: id });
  const user = await prisma.user.findUnique({
    where: { id },
    include: { memberships: { include: { club: true } } },
  });
  if (!user) notFound();
  const store = canManageStore(session.admin.id);
  const link = store ? await prisma.storeMemberLink.findUnique({where:{userId:id}}) : null;
  const passes = store && !link && user.phoneVerifiedAt && !user.isDemo && !user.isTest
    ? listMembers({search:user.name}).filter(p=>p.is_active && p.name.trim()===user.name.trim() && normalizeKrMobile(p.phone??"")===normalizeKrMobile(user.phone)) : [];
  const jar = await cookies();
  const revealed = phoneRevealValid(user.id, jar.get(`gaja_reveal_${user.id}`)?.value);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{user.name}</h1>
      {store && <section className="ui-card"><h2>정액권 연결</h2>
        {link?<ActionForm action={updatePass}>
          <input type="hidden" name="userId" value={id}/><input type="hidden" name="pass" value={link.storeMemberId}/>
          <input type="hidden" name="unlink" value="1"/><SubmitButton>정액회원 #{link.storeMemberId} 연결 해제</SubmitButton>
        </ActionForm>:passes.length?passes.map(p=><ActionForm key={p.id} action={updatePass}>
          <input type="hidden" name="userId" value={id}/><input type="hidden" name="pass" value={p.id}/>
          <SubmitButton>#{p.id} {p.plan_name} · {p.expires_at} 연결 승인</SubmitButton>
        </ActionForm>):<p>이름과 인증된 연락처가 일치하는 활성 정액회원이 없습니다.</p>}
      </section>}
      <p className="text-sm">닉네임 {user.nickname}</p>
      <p className="text-sm" data-testid="admin-phone">{revealed ? formatPhone(user.phone) : maskPhone(user.phone)}</p>
      <p className="flex items-center gap-2 text-base">상태 <StatusBadge kind="user" value={user.status} /> <span className="sr-only">{USER_STATUS_LABEL[user.status]}</span></p>
      {!revealed && !user.deletionRequestedAt ? (
        <form action={revealPhoneAction}>
          <input type="hidden" name="userId" value={user.id} />
          <button className="min-h-12 rounded-2xl border border-line bg-white px-4 text-sm font-semibold">전화번호 보기</button>
        </form>
      ) : null}
      <ActionForm action={adminUserStatus}>
        <input type="hidden" name="userId" value={user.id} />
        <select name="status" defaultValue={user.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE"} className={controlClass}>
          <option value="ACTIVE">활성</option>
          <option value="SUSPENDED">정지</option>
        </select>
        <SubmitButton>상태 저장</SubmitButton>
      </ActionForm>
      <ul className="space-y-2 text-sm">
        {user.memberships.map((membership) => (
          <li key={membership.id} className="rounded-2xl bg-white px-4 py-3">
            <span className="mr-2">{membership.club.name}</span>
            <StatusBadge kind="role" value={membership.role} />
            <span className="ml-2"><StatusBadge kind="member" value={membership.status} /></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
