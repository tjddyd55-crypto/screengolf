"use client";

import { useFormStatus } from "react-dom";
import { useActionState } from "react";
import type { ActionState } from "@/lib/labels";

export function ActionForm({
  action,
  children,
  className = "space-y-4",
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={className}>
      {state?.error ? (
        <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-base leading-7 text-danger">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? <p className="break-all rounded-2xl bg-emerald-50 px-4 py-3 text-sm leading-6 text-pine">{state.ok}</p> : null}
      {children}
    </form>
  );
}

export function SubmitButton({ children, variant = "primary" }: { children: React.ReactNode; variant?: "primary" | "secondary" | "danger" }) {
  const { pending } = useFormStatus();
  const styles = {
    primary: "bg-pine text-white",
    secondary: "border border-line bg-white text-ink",
    danger: "border border-danger/30 bg-white text-danger",
  }[variant];
  return (
    <button type="submit" disabled={pending} className={`inline-flex min-h-12 w-full items-center justify-center rounded-2xl px-4 text-base font-semibold disabled:opacity-50 ${styles}`}>
      {pending ? "처리 중..." : children}
    </button>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-base font-medium text-ink">
      <span className="mb-2 block">{label}</span>
      {children}
    </label>
  );
}

export const controlClass = "ui-control min-h-12 w-full rounded-2xl border border-line bg-white px-4 text-base outline-none";
