import { notFound } from "next/navigation";
import { formatKstDateTime } from "@/lib/kst";
import { movementLabel } from "@/lib/labels";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/require-admin";

export default async function InventoryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const item = await prisma.inventoryItem.findUnique({
    where: { id },
    include: { movements: { orderBy: { createdAt: "desc" } }, audits: { orderBy: { createdAt: "desc" } } },
  });
  if (!item) notFound();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{item.name}</h1>
      <p className="text-base">현재 예상 잔량 {item.quantityOnHand}</p>
      <ul className="space-y-2 text-base" data-testid="movement-list">
        {item.movements.map((movement) => (
          <li key={movement.id} className="rounded-2xl bg-white px-4 py-3">
            {movementLabel(movement.type)} {movement.quantityDelta} → {movement.quantityAfter} · {formatKstDateTime(movement.createdAt)} {movement.note ?? ""}
          </li>
        ))}
      </ul>
      <h2 className="font-bold">실사</h2>
      <ul className="space-y-2 text-base">
        {item.audits.map((audit) => (
          <li key={audit.id} className="rounded-2xl bg-white px-4 py-3">
            예상 {audit.expectedQty} / 실제 {audit.actualQty} / 차이 {audit.difference}
          </li>
        ))}
      </ul>
    </div>
  );
}
