import { createMeetingAction } from "@/app/actions/leader";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { formatKstDateTime } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { requireLeader } from "@/server/leader-guard";

export default async function MeetingsPage() {
  const context = await requireLeader();
  const events = await prisma.clubEvent.findMany({ where: { clubId: context.current!.clubId }, orderBy: { startsAt: "desc" } });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">정기모임</h1>
      <ActionForm action={createMeetingAction}>
        <input type="hidden" name="clubId" value={context.current!.clubId} />
        <Field label="제목"><input name="title" className={controlClass} /></Field>
        <Field label="일시"><input name="startsAt" type="datetime-local" required className={controlClass} /></Field>
        <p className="text-sm text-muted">예: 2026-11-10 20:30</p>
        <Field label="안내"><textarea name="description" className={`${controlClass} min-h-20 py-3`} /></Field>
        <SubmitButton>등록</SubmitButton>
      </ActionForm>
      <ul className="space-y-2 text-sm">
        {events.map((event) => (
          <li key={event.id} className="rounded-2xl bg-white p-4">
            {event.title} · {formatKstDateTime(event.startsAt)}
          </li>
        ))}
      </ul>
    </div>
  );
}
