import { CopyLink } from "@/components/copy-link";
import { updateAdminClub, deactivateAdminClub, addAdminClubMember, setAdminClubRole, issueAdminClubInvitation, revokeAdminClubInvitation } from "@/app/actions/admin-clubs";
import { cookies } from "next/headers";
import { CopyMessage } from "@/components/copy-message";
import { phoneRevealValid } from "@/server/phone-reveal";
import { appUrl } from "@/lib/env";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminClubStatus, adminDecideClub, revealClubPhoneAction } from "@/app/actions/admin";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { APPLICATION_STATUS_LABEL } from "@/lib/labels";
import { formatKstDate } from "@/lib/kst";
import { formatPhone, maskPhone } from "@/lib/phone";
import { sanitizeAuditText } from "@/lib/audit-view";
import { prisma } from "@/lib/prisma";
import { benefitGate, openInvitationToken, invitationState } from "@/server/clubs";
import { requireAdmin } from "@/server/auth/require-admin";
import { findSuspectedDuplicateClubs } from "@/server/club-duplicates";
import { saveClubDisplayAction } from "@/app/actions/rewards";

const DECISIONS = [
  { key: "approve", decision: "ACTIVE", label: "승인", confirm: "승인 확인", hint: "승인해도 무료 혜택은 인증 회원 5명 이후에 열립니다." },
  { key: "hold", decision: "HOLD", label: "보류", confirm: "보류 확인", hint: "신청을 보류합니다." },
  { key: "reject", decision: "REJECTED", label: "거절", confirm: "거절 확인", hint: "신청을 거절합니다." },
] as const;

export default async function AdminClubDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ decision?: string; created?: string; deactivated?: string; deactivate?: string; memberQ?: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const query = await searchParams;
  const club = await prisma.club.findUnique({ where: { id } });
  if (!club) notFound();
  const jar = await cookies();
  const revealed = phoneRevealValid(`club_${club.id}`, jar.get(`gaja_reveal_club_${club.id}`)?.value);
  const memberQ = (query.memberQ ?? "").trim().slice(0, 80);
  const [members, gate, candidates, invitations] = await Promise.all([
    prisma.clubMember.findMany({ where: { clubId: id }, include: { user: { select: { id: true, name: true, nickname: true, status: true } } }, orderBy: { joinedAt: "asc" } }),
    benefitGate(id),
    prisma.user.findMany({ where: { status: "ACTIVE", deletionRequestedAt: null, ...(memberQ ? { OR: [{ name: { contains: memberQ, mode: "insensitive" as const } }, { nickname: { contains: memberQ, mode: "insensitive" as const } }] } : {}), memberships: { none: { clubId: id, status: "ACTIVE" } } }, select: { id: true, name: true, nickname: true, phone: true }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.clubInvitation.findMany({ where: { clubId: id }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const suspected = await findSuspectedDuplicateClubs(id);
  const chosen = DECISIONS.find((item) => item.key === query.decision);
  return (
    <div className="space-y-4">
      <Link href="/admin/clubs" className="inline-flex min-h-11 items-center text-base font-semibold">동호회 목록</Link>
      <h1 className="break-words text-2xl font-bold">{sanitizeAuditText(club.name)}</h1>
      {query.created ? <p className="ui-card text-base" role="status">동호회를 등록했습니다. 인증 회원 5명부터 무료 혜택이 열립니다.</p> : null}
      {query.deactivated ? <p className="ui-card text-base" role="status">동호회를 비활성화했습니다. 기존 기록은 보존되며 초대 링크는 폐기됐습니다.</p> : null}
      <section className="ui-card space-y-2 text-base leading-7">
        <p>등록일 {formatKstDate(club.createdAt)}</p>
        <p>운영진 {sanitizeAuditText(club.representativeName) || "미입력"}</p>
        <p data-testid="admin-club-phone">연락처 {revealed ? formatPhone(club.contactInfo) : maskPhone(club.contactInfo)}</p>
        {!revealed ? <form action={revealClubPhoneAction}>
          <input type="hidden" name="clubId" value={club.id} />
          <button className="min-h-12 rounded-2xl border border-line bg-white px-4 text-base font-semibold">전화번호 보기</button>
        </form> : null}
        <p>
          상태 {APPLICATION_STATUS_LABEL[club.status]} <StatusBadge kind="club" value={club.status} />
        </p>
        <p>
          인증 회원 {gate.activeCount}명 / 필요 {gate.min}명
        </p>
        <p data-testid="admin-benefit-gate">{gate.eligible ? "무료 혜택이 열려 있습니다." : gate.reason}</p>
        {club.description ? <p className="whitespace-pre-line">{sanitizeAuditText(club.description)}</p> : null}
        {club.adminMemo ? <p>관리자 메모 {club.adminMemo}</p> : null}
        {suspected.length > 0 ? <p className="font-semibold text-danger">동일 동호회 의심 신청 {suspected.length}건: {suspected.map((item) => item.name).join(", ")}</p> : null}
      </section>
      <ActionForm action={saveClubDisplayAction} className="ui-card space-y-3">
        <input type="hidden" name="clubId" value={club.id} />
        <label className="flex min-h-12 items-center gap-2 text-base"><input type="checkbox" name="displayPublic" defaultChecked={club.displayPublic} /> 전광판 공개</label>
        <label className="flex min-h-12 items-center gap-2 text-base"><input type="checkbox" name="isTest" defaultChecked={club.isTest} /> 테스트 동호회(운영 실적 제외)</label>
        <SubmitButton>공개 설정 저장</SubmitButton>
      </ActionForm>
      {club.status === "ACTIVE" && club.applicationPhone && appUrl() ? <CopyMessage message={`승인되었습니다. 신청하신 번호로 회원가입 후 이용하세요. ${appUrl()}/join`} /> : null}
      {club.applicationPhone || ["PENDING", "HOLD", "REJECTED"].includes(club.status) ? (chosen ? (
        <ActionForm action={adminDecideClub} className="ui-card flex flex-col gap-4">
          <input type="hidden" name="clubId" value={club.id} />
          <input type="hidden" name="decision" value={chosen.decision} />
          <input type="hidden" name="confirm" value="yes" />
          <p className="text-base leading-7">{chosen.hint}</p>
          <Field label="관리자 메모">
            <textarea name="memo" defaultValue={club.adminMemo} maxLength={500} className={`${controlClass} min-h-24 whitespace-normal py-3`} />
          </Field>
          <SubmitButton variant={chosen.decision === "REJECTED" ? "danger" : "primary"}>{chosen.confirm}</SubmitButton>
          <Link href={`/admin/clubs/${club.id}`} className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-base font-semibold">
            취소
          </Link>
        </ActionForm>
      ) : (
        <div className="grid gap-2">
          {DECISIONS.map((item) => (
            <Link key={item.key} href={`/admin/clubs/${club.id}?decision=${item.key}`} className="flex min-h-12 items-center justify-center rounded-2xl border border-line bg-white text-base font-semibold">
              {item.label}
            </Link>
          ))}
        </div>
      )) : null}
      <details className="ui-card" data-testid="admin-club-edit">
        <summary className="flex min-h-12 cursor-pointer items-center text-lg font-bold">동호회 정보 수정</summary>
        <ActionForm action={updateAdminClub} className="mt-4 space-y-4">
          <input type="hidden" name="clubId" value={club.id} />
          <Field label="동호회명"><input name="name" required minLength={2} maxLength={40} defaultValue={club.name} className={controlClass} /></Field>
          <Field label="대표자 이름"><input name="representativeName" required minLength={2} maxLength={30} defaultValue={club.representativeName} className={controlClass} /></Field>
          <Field label="새 연락처 (선택)"><input name="contactInfo" inputMode="tel" maxLength={30} placeholder="비워 두면 기존 연락처 유지" className={controlClass} /></Field>
          <label className="flex min-h-12 items-center gap-3 text-base"><input type="checkbox" name="clearContact" className="size-5" />기존 연락처 비우기</label>
          <Field label="동호회 소개"><textarea name="description" maxLength={1000} defaultValue={club.description} className={`${controlClass} min-h-28 py-3`} /></Field>
          <SubmitButton>동호회 정보 저장</SubmitButton>
        </ActionForm>
      </details>
      <ActionForm action={adminClubStatus} className="ui-card flex flex-col gap-4">
        <input type="hidden" name="clubId" value={club.id} />
        <Field label="운영 상태">
          <select name="status" defaultValue={club.status} className={controlClass}>
            <option value="PENDING">접수 대기</option>
            <option value="ACTIVE">운영 중</option>
            <option value="HOLD">보류</option>
            <option value="SUSPENDED">운영 정지</option>
            <option value="REJECTED">거절</option>
          </select>
        </Field>
        <p className="text-base leading-7 text-muted">등록·승인된 동호회는 운영 상태를 변경할 수 있습니다. 무료 혜택은 운영 중이며 인증 회원 5명 이상일 때만 열립니다. 기록을 보존하며 중지하려면 아래 비활성화를 사용하세요.</p>
        <SubmitButton>상태 저장</SubmitButton>
      </ActionForm>
      <section className="ui-card space-y-4" data-testid="admin-member-management">
        <h2 className="text-lg font-bold">회원 추가 · 동호회장 지정</h2>
        <p className="text-base leading-7">회원가입·휴대폰 인증을 마친 활성 회원만 추가합니다. 대표자도 가입 후 추가하고 동호회장으로 지정해 주세요.</p>
        {club.status === "ACTIVE" ? <>
          <form className="flex flex-col gap-2 sm:flex-row"><input aria-label="추가할 회원 검색" name="memberQ" defaultValue={memberQ} placeholder="이름·닉네임 검색" className={controlClass} /><button className="min-h-12 shrink-0 rounded-2xl border border-line px-4 text-base font-semibold">회원 검색</button></form>
          <ActionForm action={addAdminClubMember} className="space-y-3">
            <input type="hidden" name="clubId" value={club.id} />
            <Field label="추가할 회원"><select name="userId" required defaultValue="" className={controlClass}><option value="">회원을 선택하세요</option>{candidates.map(user => <option key={user.id} value={user.id}>{user.name} · {user.nickname} · {maskPhone(user.phone)}</option>)}</select></Field>
            {!candidates.length ? <p className="text-base">검색된 활성 회원이 없습니다. 먼저 가입·휴대폰 인증을 진행해 주세요.</p> : null}
            <SubmitButton>회원 추가</SubmitButton>
          </ActionForm>
        </> : <p className="text-base">운영 중일 때만 새 회원을 추가할 수 있습니다.</p>}
        <ul className="space-y-3" data-testid="admin-club-members">{members.map(member => <li key={member.id} className="min-w-0 rounded-2xl border border-line p-4" data-testid="admin-member-row">
          <p className="break-words text-base font-semibold">{sanitizeAuditText(member.user.name)} · {sanitizeAuditText(member.user.nickname)} <StatusBadge kind="role" value={member.role} /></p>
          <p className="my-2 text-sm">{member.status === "ACTIVE" && member.user.status === "ACTIVE" ? "활성 회원" : "비활성 회원"}</p>
          {member.status === "ACTIVE" && member.user.status === "ACTIVE" && ["ACTIVE", "SUSPENDED"].includes(club.status) ? <details><summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold">역할 변경</summary>
            <ActionForm action={setAdminClubRole} className="mt-2 space-y-3">
              <input type="hidden" name="clubId" value={club.id} /><input type="hidden" name="userId" value={member.userId} />
              <Field label="회원 역할"><select name="role" defaultValue={member.role} className={controlClass}><option value="MEMBER">회원</option><option value="STAFF">운영진</option><option value="LEADER">동호회장</option></select></Field>
              <label className="flex min-h-12 items-center gap-3 text-sm leading-6"><input type="checkbox" name="confirmLeader" className="size-5" />회장 지정 시 기존 회장은 일반 회원으로 변경됩니다.</label>
              <SubmitButton>역할 저장</SubmitButton>
            </ActionForm>
          </details> : null}
        </li>)}</ul>
      </section>
      <section className="ui-card space-y-4" data-testid="admin-invitations">
        <h2 className="text-lg font-bold">회원 가입 초대</h2>
        <p className="text-base leading-7">대표자가 미가입 상태여도 관리자가 발급할 수 있습니다. 초대받은 분도 회원가입과 휴대폰 인증을 거칩니다.</p>
        {club.status === "ACTIVE" ? <ActionForm action={issueAdminClubInvitation} className="space-y-3"><input type="hidden" name="clubId" value={club.id} /><Field label="초대 유효 기간 (일)"><input name="days" type="number" min={1} max={365} defaultValue={14} required className={controlClass} /></Field><SubmitButton>가입 초대 링크 발급</SubmitButton></ActionForm> : null}
        <ul className="space-y-3">{invitations.map(invite => {
          const token = openInvitationToken(invite.tokenSeal);
          const active = invitationState(invite) === "active" && club.status === "ACTIVE";
          return <li key={invite.id} className="min-w-0 space-y-2 rounded-2xl border border-line p-3">
            <p className="text-base">{active ? "사용 가능" : "만료·폐기·비활성"} · 발급일 {formatKstDate(invite.createdAt)}</p>
            {active && token ? <CopyLink url={`${appUrl()}/invite/${token}?clubId=${club.id}`} /> : null}
            {active ? <details><summary className="flex min-h-11 cursor-pointer items-center text-base">초대 폐기</summary><ActionForm action={revokeAdminClubInvitation} className="mt-2 space-y-3"><input type="hidden" name="clubId" value={club.id} /><input type="hidden" name="invitationId" value={invite.id} /><input type="hidden" name="confirm" value="yes" /><p className="text-base">이 링크로 더 이상 가입할 수 없게 됩니다.</p><SubmitButton variant="danger">폐기 확인</SubmitButton></ActionForm></details> : null}
          </li>;
        })}</ul>
      </section>
      {club.status !== "SUSPENDED" ? <section className="ui-card space-y-3">
        <h2 className="text-lg font-bold">안전한 비활성화</h2>
        <p className="text-base leading-7">동호회·회원·방문·혜택 기록을 삭제하지 않습니다. 체크인·혜택·새 가입을 중지하고 기존 초대 링크를 폐기합니다.</p>
        {query.deactivate === "1" ? <ActionForm action={deactivateAdminClub} className="space-y-3"><input type="hidden" name="clubId" value={club.id} /><input type="hidden" name="confirm" value="yes" /><SubmitButton variant="danger">비활성화 확인</SubmitButton><Link href={`/admin/clubs/${club.id}`} className="flex min-h-12 items-center justify-center text-base">취소</Link></ActionForm> : <Link href={`/admin/clubs/${club.id}?deactivate=1`} className="inline-flex min-h-12 items-center rounded-2xl border border-danger/30 px-4 text-base font-semibold text-danger">동호회 비활성화</Link>}
      </section> : null}
    </div>
  );
}
