import "server-only";
import { Prisma } from "@prisma/client";
import { sanitizeAuditMetadata } from "@/lib/audit-view";
import { prisma } from "@/lib/prisma";

export async function writeAudit(input: {
  adminId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
}): Promise<void> {
  await prisma.adminAuditLog.create({
    data: {
      adminId: input.adminId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata === undefined ? undefined : sanitizeAuditMetadata(input.metadata) as Prisma.InputJsonValue,
    },
  });
}
