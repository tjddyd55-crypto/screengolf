import { redirect } from "next/navigation";
import Link from "next/link";
import { submitJoinRequest } from "@/app/actions/member";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { NoticeCard } from "@/components/notice-card";
import { prisma } from "@/lib/prisma";
import { memberContext } from "@/server/member-context";

export default async function CurrentClubPage() {
  const context = await memberContext();
  if (!context) redirect("/login");
  if (context.current) redirect(`/clubs/${context.current.clubId}`);
  const clubs = await prisma.club.findMany({
    where: { status: "ACTIVE" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  return (
    <div className="space-y-4">
      <section className="ui-card">
        <h1 className="text-lg font-bold">기존 동호회 가입하기</h1>
        <p className="ui-lead">이미 등록된 동호회를 선택하여 가입합니다.</p>
        {clubs.length > 0 ? (
          <ActionForm action={submitJoinRequest} className="mt-4 flex flex-col gap-4">
            <Field label="동호회">
              <select name="clubId" required className={controlClass} defaultValue="">
                <option value="" disabled>
                  동호회 선택
                </option>
                {clubs.map((club) => (
                  <option key={club.id} value={club.id}>
                    {club.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="메시지">
              <input name="message" className={controlClass} />
            </Field>
            <SubmitButton>가입 신청</SubmitButton>
          </ActionForm>
        ) : (
          <div className="mt-4">
            <NoticeCard title="신청할 동호회가 없습니다" body="새 동호회를 신청하거나 초대 링크를 받아 주세요." />
          </div>
        )}
      </section>
      <Link href="/clubs/apply" className="ui-card block" data-testid="apply-new-club">
        <span className="block text-lg font-bold">새로운 동호회 신청하기</span>
        <span className="mt-2 block text-base leading-7 text-muted">우리 모임을 새로운 동호회로 등록합니다.</span>
      </Link>
    </div>
  );
}
