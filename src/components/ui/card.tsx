import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-3xl border border-line bg-white p-5 shadow-sm", className)} {...props} />;
}

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "good" | "warn" | "bad"; children: React.ReactNode }) {
  const toneClass = {
    neutral: "bg-sand text-ink",
    good: "bg-emerald-50 text-pine",
    warn: "bg-amber-50 text-brass",
    bad: "bg-red-50 text-danger",
  }[tone];
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-sm font-semibold ${toneClass}`}>{children}</span>;
}
