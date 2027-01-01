import Link from "next/link";

export function NoticeCard({
  title,
  body,
  href,
  action,
  testId,
}: {
  title: string;
  body?: string;
  href?: string;
  action?: string;
  testId?: string;
}) {
  return (
    <section className="rounded-3xl bg-white p-6" data-testid={testId}>
      <h2 className="text-xl font-bold">{title}</h2>
      {body ? <p className="mt-3 text-base leading-7 text-ink">{body}</p> : null}
      {href && action ? (
        <Link href={href} className="mt-6 flex min-h-12 w-full items-center justify-center rounded-2xl bg-pine text-base font-semibold text-white">
          {action}
        </Link>
      ) : null}
    </section>
  );
}
