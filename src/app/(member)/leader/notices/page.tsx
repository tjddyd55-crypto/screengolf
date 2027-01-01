import { createNoticeAction } from "@/app/actions/leader";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { prisma } from "@/lib/prisma";
import { requireLeader } from "@/server/leader-guard";

export default async function NoticesPage() {
  const context = await requireLeader();
  const notices = await prisma.announcement.findMany({ where: { clubId: context.current!.clubId }, orderBy: { createdAt: "desc" } });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">동호회 공지</h1>
      <ActionForm action={createNoticeAction}>
        <input type="hidden" name="clubId" value={context.current!.clubId} />
        <Field label="제목"><input name="title" required className={controlClass} /></Field>
        <Field label="내용"><textarea name="body" required className={`${controlClass} min-h-28 py-3`} /></Field>
        <Field label="사진 파일"><input name="image" type="file" accept="image/jpeg,image/png,image/webp" className={controlClass} /></Field>
        <p className="text-sm text-muted">사진 파일을 선택해 주세요.</p>
        <SubmitButton>게시</SubmitButton>
      </ActionForm>
      <ul className="space-y-2">
        {notices.map((notice) => (
          <li key={notice.id} className="rounded-2xl bg-white p-4 text-sm">
            <p className="font-semibold">{notice.title}</p>
            <p className="mt-1 leading-6">{notice.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
