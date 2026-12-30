import "server-only";
import type { AnnouncementScope, AnnouncementStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/server/audit";

export async function saveAnnouncement(input: {
  adminId: string;
  id?: string;
  title: string;
  body: string;
  imageId: string | null;
  scope: AnnouncementScope;
  clubId: string | null;
  status: AnnouncementStatus;
}): Promise<string> {
  const data = {
    title: input.title,
    body: input.body,
    imageId: input.imageId,
    scope: input.scope,
    clubId: input.scope === "CLUB" ? input.clubId : null,
    status: input.status,
    publishedAt: input.status === "PUBLISHED" ? new Date() : null,
    authorAdminId: input.adminId,
  };
  const row = input.id
    ? await prisma.announcement.update({ where: { id: input.id }, data })
    : await prisma.announcement.create({ data });
  await writeAudit({
    adminId: input.adminId,
    action: input.id ? "NOTICE_UPDATE" : "NOTICE_CREATE",
    entityType: "Announcement",
    entityId: row.id,
  });
  return row.id;
}
