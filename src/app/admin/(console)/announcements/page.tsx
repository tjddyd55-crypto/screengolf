import { NOTICE_STATUS_LABEL } from "@/lib/labels";
import { deleteAnnouncementAction, saveAnnouncementAction } from "@/app/actions/admin";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/require-admin";

export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<{ confirm?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const [notices, clubs] = await Promise.all([
    prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, include: { club: true } }),
    prisma.club.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">앱 공지사항</h1>
      <p className="text-base text-muted">게시한 공지는 회원 앱 홈에 표시됩니다. 전체 회원 또는 특정 동호회를 선택하세요. 매장 전광판 공지는 전광판 메뉴에서 관리합니다.</p>
      <ActionForm action={saveAnnouncementAction}>
        <Field label="제목"><input name="title" required className={controlClass} /></Field>
        <Field label="내용"><textarea name="body" required className={`${controlClass} min-h-28 py-3`} /></Field>
        <Field label="대상">
          <select name="scope" className={controlClass}><option value="GLOBAL">전체</option><option value="CLUB">동호회</option></select>
        </Field>
        <Field label="동호회">
          <select name="clubId" className={controlClass}><option value="">선택</option>{clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}</select>
        </Field>
        <Field label="상태">
          <select name="status" className={controlClass}><option value="PUBLISHED">게시</option><option value="DRAFT">임시</option></select>
        </Field>
        <Field label="사진 파일"><input type="file" name="image" accept="image/*" className={controlClass} /></Field>
        <p className="text-sm text-muted">사진 파일을 선택해 주세요.</p>
        <SubmitButton>저장</SubmitButton>
      </ActionForm>
      <ul className="space-y-2">
        {notices.map((notice) => (
          <li key={notice.id} className="rounded-2xl bg-white p-4 text-base">
            <p className="font-semibold">{notice.title}</p>
            <p className="text-muted">{notice.scope === "GLOBAL" ? "전체" : notice.club?.name} · {NOTICE_STATUS_LABEL[notice.status]}</p>
            <p className="mt-1 leading-7">{notice.body}</p>
            {query.confirm === notice.id ? (
              <form action={deleteAnnouncementAction} className="mt-3 space-y-2">
                <p>이 공지를 삭제하면 회원 화면에서도 사라집니다.</p>
                <input type="hidden" name="id" value={notice.id} />
                <input type="hidden" name="confirm" value="yes" />
                <button className="min-h-12 w-full rounded-2xl bg-danger text-base font-semibold text-white">삭제 확인</button>
                <a href="/admin/announcements" className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-base font-semibold">취소</a>
              </form>
            ) : (
              <a href={`/admin/announcements?confirm=${notice.id}`} className="mt-3 flex min-h-12 items-center justify-center rounded-2xl border border-danger text-base text-danger">
                삭제
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
