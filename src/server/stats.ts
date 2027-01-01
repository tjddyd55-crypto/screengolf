import "server-only";
import { Prisma } from "@prisma/client";
import { isWeekdayEvening, isWeekend } from "@/lib/kst";
import { prisma } from "@/lib/prisma";

export type StatsBundle = {
  totalCheckIns: number;
  weekdayEvening: number;
  weekend: number;
  byDay: { date: string; count: number }[];
  byHour: { hour: number; count: number }[];
  byWeekday: { dow: number; label: string; count: number }[];
  byClub: { clubId: string; name: string; count: number }[];
  signups: { date: string; count: number }[];
  sources: { source: string; count: number }[];
  visitors: number;
  returning: number;
  revisitRate: number | null;
  benefitCount: number;
  benefitCost: number;
};

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

function utcInstant(column: "checkedInAt" | "createdAt" | "claimedAt") {
  return Prisma.raw(`("${column}" AT TIME ZONE 'UTC')`);
}

function seoulWall(column: "checkedInAt" | "createdAt" | "claimedAt") {
  return Prisma.raw(`(("${column}" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Seoul')`);
}

type CheckRow = { day: string; dow: number; hour: number; clubId: string; count: number };

export async function loadStats(start: Date, end: Date): Promise<StatsBundle> {
  const checks = await prisma.$queryRaw<CheckRow[]>(Prisma.sql`
    SELECT
      to_char(${seoulWall("checkedInAt")}, 'YYYY-MM-DD') AS day,
      EXTRACT(DOW FROM ${seoulWall("checkedInAt")})::int AS dow,
      EXTRACT(HOUR FROM ${seoulWall("checkedInAt")})::int AS hour,
      "clubId",
      COUNT(*)::int AS count
    FROM "CheckIn"
    WHERE ${utcInstant("checkedInAt")} >= ${start} AND ${utcInstant("checkedInAt")} < ${end}
    GROUP BY 1, 2, 3, 4
  `);
  const signupRows = await prisma.$queryRaw<{ day: string; count: number }[]>(Prisma.sql`
    SELECT to_char(${seoulWall("createdAt")}, 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
    FROM "User"
    WHERE ${utcInstant("createdAt")} >= ${start} AND ${utcInstant("createdAt")} < ${end}
    GROUP BY 1
    ORDER BY 1
  `);
  const sources = await prisma.$queryRaw<{ source: string; count: number }[]>(Prisma.sql`
    SELECT "source"::text AS source, COUNT(*)::int AS count
    FROM "ClubMember"
    WHERE ${utcInstant("createdAt")} >= ${start} AND ${utcInstant("createdAt")} < ${end}
    GROUP BY 1
  `);
  const revisit = await prisma.$queryRaw<{ visitors: number; returning: number }[]>(Prisma.sql`
    WITH period_users AS (
      SELECT DISTINCT "userId" FROM "CheckIn"
      WHERE ${utcInstant("checkedInAt")} >= ${start} AND ${utcInstant("checkedInAt")} < ${end}
    )
    SELECT
      (SELECT COUNT(*)::int FROM period_users) AS visitors,
      (SELECT COUNT(*)::int FROM period_users p WHERE EXISTS (
        SELECT 1 FROM "CheckIn" c WHERE c."userId" = p."userId" AND (c."checkedInAt" AT TIME ZONE 'UTC') < ${start}
      )) AS returning
  `);
  const benefit = await prisma.$queryRaw<{ count: number; cost: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS count, COALESCE(SUM("unitCost"), 0)::int AS cost
    FROM "BenefitClaim"
    WHERE ${utcInstant("claimedAt")} >= ${start} AND ${utcInstant("claimedAt")} < ${end}
  `);
  const clubs = await prisma.club.findMany({ select: { id: true, name: true } });
  const clubName = new Map(clubs.map((club) => [club.id, club.name]));

  const dayMap = new Map<string, number>();
  const hourMap = new Map<number, number>();
  const dowMap = new Map<number, number>();
  const clubMap = new Map<string, number>();
  let totalCheckIns = 0;
  let weekdayEvening = 0;
  let weekend = 0;
  for (const row of checks) {
    const count = Number(row.count);
    totalCheckIns += count;
    dayMap.set(row.day, (dayMap.get(row.day) ?? 0) + count);
    hourMap.set(Number(row.hour), (hourMap.get(Number(row.hour)) ?? 0) + count);
    dowMap.set(Number(row.dow), (dowMap.get(Number(row.dow)) ?? 0) + count);
    clubMap.set(row.clubId, (clubMap.get(row.clubId) ?? 0) + count);
    if (isWeekdayEvening(Number(row.dow), Number(row.hour))) weekdayEvening += count;
    if (isWeekend(Number(row.dow))) weekend += count;
  }
  const visitors = Number(revisit[0]?.visitors ?? 0);
  const returning = Number(revisit[0]?.returning ?? 0);
  return {
    totalCheckIns,
    weekdayEvening,
    weekend,
    byDay: [...dayMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count })),
    byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, count: hourMap.get(hour) ?? 0 })),
    byWeekday: WEEKDAY.map((label, dow) => ({ dow, label, count: dowMap.get(dow) ?? 0 })),
    byClub: [...clubMap.entries()]
      .map(([clubId, count]) => ({ clubId, name: clubName.get(clubId) ?? "알 수 없음", count }))
      .sort((a, b) => b.count - a.count),
    signups: signupRows.map((row) => ({ date: row.day, count: Number(row.count) })),
    sources: sources.map((row) => ({ source: row.source, count: Number(row.count) })),
    visitors,
    returning,
    revisitRate: visitors === 0 ? null : returning / visitors,
    benefitCount: Number(benefit[0]?.count ?? 0),
    benefitCost: Number(benefit[0]?.cost ?? 0),
  };
}

export function statsToCsv(stats: StatsBundle): string {
  const lines = ["구분,값"];
  lines.push(`체크인 횟수,${stats.totalCheckIns}`);
  lines.push(`평일 18시~23시 체크인,${stats.weekdayEvening}`);
  lines.push(`주말 체크인,${stats.weekend}`);
  lines.push(`무료 혜택 사용 수,${stats.benefitCount}`);
  lines.push(`추정 혜택 원가,${stats.benefitCost}`);
  lines.push(`방문 회원 수,${stats.visitors}`);
  lines.push(`재방문 회원 수,${stats.returning}`);
  lines.push("날짜,체크인");
  for (const row of stats.byDay) lines.push(`${row.date},${row.count}`);
  lines.push("동호회,체크인");
  for (const row of stats.byClub) lines.push(`"${row.name.replaceAll('"', '""')}",${row.count}`);
  return `\uFEFF${lines.join("\n")}`;
}
