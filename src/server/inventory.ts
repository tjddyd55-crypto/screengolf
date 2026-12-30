import "server-only";
import type { BenefitCategory, InventoryMovementType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { writeAudit } from "@/server/audit";

export async function createInventoryItem(input: {
  adminId: string;
  name: string;
  category: BenefitCategory;
  unitCost: number;
  quantity: number;
  isFreeItem: boolean;
  imageId?: string | null;
}): Promise<Result<{ id: string }>> {
  if (input.name.trim().length < 1) return fail("NAME", "상품명을 입력해 주세요.");
  if (input.unitCost < 0 || input.quantity < 0) return fail("NUMBER", "원가와 수량은 0 이상이어야 합니다.");
  const item = await prisma.$transaction(async (tx) => {
    const created = await tx.inventoryItem.create({
      data: {
        name: input.name.trim(),
        category: input.category,
        unitCost: input.unitCost,
        quantityOnHand: input.quantity,
        isFreeItem: input.isFreeItem,
        imageId: input.imageId ?? null,
      },
    });
    if (input.isFreeItem) {
      await tx.benefitType.create({
        data: { name: created.name, category: created.category, inventoryItemId: created.id },
      });
    }
    await tx.inventoryMovement.create({
      data: {
        itemId: created.id,
        type: "INITIAL",
        quantityDelta: input.quantity,
        quantityAfter: input.quantity,
        actorAdminId: input.adminId,
        note: "초기 수량",
      },
    });
    return created;
  });
  await writeAudit({ adminId: input.adminId, action: "INVENTORY_CREATE", entityType: "InventoryItem", entityId: item.id });
  return ok({ id: item.id });
}

export async function changeStock(input: {
  adminId: string;
  itemId: string;
  delta: number;
  type: Extract<InventoryMovementType, "INBOUND" | "ADJUSTMENT">;
  note?: string;
}): Promise<Result<{ quantityOnHand: number }>> {
  if (!Number.isInteger(input.delta) || input.delta === 0) return fail("DELTA", "변경 수량을 입력해 주세요.");
  const item = await prisma.inventoryItem.findUnique({ where: { id: input.itemId } });
  if (!item) return fail("ITEM", "품목을 찾을 수 없습니다.");
  const quantityAfter = item.quantityOnHand + input.delta;
  await prisma.$transaction(async (tx) => {
    await tx.inventoryItem.update({ where: { id: item.id }, data: { quantityOnHand: quantityAfter } });
    await tx.inventoryMovement.create({
      data: {
        itemId: item.id,
        type: input.type,
        quantityDelta: input.delta,
        quantityAfter,
        note: input.note?.trim() || null,
        actorAdminId: input.adminId,
      },
    });
  });
  await writeAudit({
    adminId: input.adminId,
    action: "INVENTORY_STOCK",
    entityType: "InventoryItem",
    entityId: item.id,
    metadata: { delta: input.delta, type: input.type },
  });
  return ok({ quantityOnHand: quantityAfter });
}

export async function recordInventoryAudit(input: {
  adminId: string;
  itemId: string;
  actualQty: number;
  note?: string;
}): Promise<Result<{ difference: number }>> {
  if (!Number.isInteger(input.actualQty) || input.actualQty < 0) return fail("QTY", "실사 수량은 0 이상의 정수입니다.");
  const item = await prisma.inventoryItem.findUnique({ where: { id: input.itemId } });
  if (!item) return fail("ITEM", "품목을 찾을 수 없습니다.");
  const expectedQty = item.quantityOnHand;
  const difference = input.actualQty - expectedQty;
  await prisma.$transaction(async (tx) => {
    await tx.inventoryItem.update({ where: { id: item.id }, data: { quantityOnHand: input.actualQty } });
    await tx.inventoryMovement.create({
      data: {
        itemId: item.id,
        type: "AUDIT",
        quantityDelta: difference,
        quantityAfter: input.actualQty,
        note: input.note?.trim() || "재고 실사",
        actorAdminId: input.adminId,
      },
    });
    await tx.inventoryAudit.create({
      data: {
        itemId: item.id,
        expectedQty,
        actualQty: input.actualQty,
        difference,
        note: input.note?.trim() || null,
        actorAdminId: input.adminId,
      },
    });
  });
  await writeAudit({
    adminId: input.adminId,
    action: "INVENTORY_AUDIT",
    entityType: "InventoryItem",
    entityId: item.id,
    metadata: { expectedQty, actualQty: input.actualQty, difference },
  });
  return ok({ difference });
}
