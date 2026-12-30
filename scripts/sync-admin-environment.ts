import { prisma } from "../src/lib/prisma";
import { syncAdminEnvironment } from "../src/server/auth/admin-environment";

async function main() {
  const result = await syncAdminEnvironment();
  if (!result.ok) {
    // Messages contain only fixed validation text; no env values, hashes or DB URLs.
    console.error(`[admin-environment] ${result.message}`);
    process.exitCode = 1;
    return;
  }
  const messages = {
    skipped: "관리자 환경변수 미설정으로 기존 계정을 유지합니다.",
    unchanged: "관리자 환경변수와 기존 계정이 일치합니다. 변경하지 않았습니다.",
    updated: "기존 관리자 계정에 환경변수를 반영하고 기존 관리자 세션을 폐기했습니다.",
  };
  console.log(`[admin-environment] ${messages[result.data.status]}`);
}
main().catch(() => {
  console.error("[admin-environment] 관리자 환경변수 동기화에 실패했습니다. 비밀값은 출력하지 않습니다.");
  process.exitCode = 1;
}).finally(async () => { await prisma.$disconnect(); });
