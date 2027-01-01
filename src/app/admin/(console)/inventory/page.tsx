import Link from "next/link";
import { auditStockAction, createItemAction, stockAction } from "@/app/actions/admin";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { CATEGORY_LABEL } from "@/lib/labels";
import { won } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/require-admin";

export default async function InventoryPage() {
  await requireAdmin();
  const items = await prisma.inventoryItem.findMany({ orderBy: { name: "asc" }, include: { audits: { take: 1, orderBy: { createdAt: "desc" } } } });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">음료·과자 재고</h1>
      <ActionForm action={createItemAction}>
        <Field label="상품명"><input name="name" required className={controlClass} /></Field>
        <Field label="분류">
          <select name="category" className={controlClass}><option value="DRINK">음료</option><option value="SNACK">과자</option></select>
        </Field>
        <Field label="원가"><input name="unitCost" type="number" min={0} required className={controlClass} /></Field>
        <Field label="초기 수량"><input name="quantity" type="number" min={0} required className={controlClass} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isFreeItem" defaultChecked /> 무료 지급 품목</label>
        <Field label="사진 파일"><input name="image" type="file" accept="image/*" className={controlClass} /></Field>
        <p className="text-sm text-muted">사진 파일을 선택해 주세요.</p>
        <SubmitButton>품목 등록</SubmitButton>
      </ActionForm>
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id} className="rounded-3xl bg-white p-4 text-sm">
            <p className="font-semibold">{item.name} · {CATEGORY_LABEL[item.category]}</p>
            <p>예상 잔량 {item.quantityOnHand} · 원가 {won(item.unitCost)} · {item.isFreeItem ? "무료 품목" : "일반 판매"}</p>
            {item.audits[0] ? <p className="text-muted">최근 실사 차이 {item.audits[0].difference}</p> : null}
            <ActionForm action={stockAction} className="mt-3 space-y-2">
              <input type="hidden" name="itemId" value={item.id} />
              <select name="type" className={controlClass}><option value="INBOUND">입고</option><option value="ADJUSTMENT">조정</option></select>
              <input name="delta" type="number" required placeholder="수량 변화" className={controlClass} />
              <input name="note" placeholder="메모" className={controlClass} />
              <SubmitButton>수량 반영</SubmitButton>
            </ActionForm>
            <ActionForm action={auditStockAction} className="mt-3 space-y-2">
              <input type="hidden" name="itemId" value={item.id} />
              <input name="actualQty" type="number" min={0} required placeholder="실사 수량" className={controlClass} />
              <SubmitButton variant="secondary">실사 기록</SubmitButton>
            </ActionForm>
            <Link href={`/admin/inventory/${item.id}`} className="mt-2 flex min-h-11 items-center text-base font-semibold text-pine">이동 내역</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
