import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function won(value: number): string {
  return `${value.toLocaleString("ko-KR")}원`;
}

function isInternalPath(value: string): boolean {
  return value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && !value.includes("\n") && !value.includes("\r");
}

export function safeNext(value: string | null | undefined): string {
  if (!value || !isInternalPath(value)) return "/dashboard";
  return value;
}

/** 가입 흐름은 값이 있을 때만 목적지를 유지한다. 빈 값은 가입 완료 화면을 그대로 둔다. */
export function optionalNext(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || !isInternalPath(trimmed)) return null;
  return trimmed;
}
