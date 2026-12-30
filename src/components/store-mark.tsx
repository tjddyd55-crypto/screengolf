import { STORE_NAME } from "@/lib/brand";

export function StoreMark({ className = "text-base font-semibold text-pine" }: { className?: string }) {
  return <p className={className}>{STORE_NAME}</p>;
}
