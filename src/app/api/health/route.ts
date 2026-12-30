import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const DATABASE_CHECK_MS = 3_000;

type DatabaseStatus = "up" | "down";

async function databaseStatus(): Promise<DatabaseStatus> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<DatabaseStatus>((resolve) => {
    timer = setTimeout(() => resolve("down"), DATABASE_CHECK_MS);
  });
  const query = prisma.$queryRaw`SELECT 1`.then(() => "up" as const).catch(() => "down" as const);
  try {
    return await Promise.race([query, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function GET() {
  const database = await databaseStatus();
  const body = { ok: database === "up", service: "ilsan-gaja24-screen-golf", database };
  if (database === "up") return Response.json(body);
  return Response.json(body, { status: 503 });
}
