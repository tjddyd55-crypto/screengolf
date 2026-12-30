import { createInterface, emitKeypressEvents } from "node:readline";
import { stdin, stdout } from "node:process";
import { prisma } from "../src/lib/prisma";
import { diagnoseAdmin, resetExistingAdminPassword } from "../src/server/auth/admin-recovery";
import { loginAdmin } from "../src/server/auth/admin";

class SafeError extends Error {}

async function question(label: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  return new Promise(resolve => rl.question(label, value => { rl.close(); resolve(value); }));
}

async function hidden(label: string): Promise<string> {
  if (!stdin.isTTY || !stdout.isTTY) throw new SafeError("비밀번호는 대화형 Railway 셸에서만 입력할 수 있습니다. 인자·파이프·환경변수로 전달하지 마세요.");
  const wasRaw = stdin.isRaw;
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    function finish(error?: SafeError) {
      stdin.removeListener("keypress", onKey);
      stdin.removeListener("end", onEnd);
      stdin.setRawMode(wasRaw);
      stdin.pause();
      stdout.write("\n");
      if (error) reject(error); else resolve(value);
      value = "";
    }
    function onEnd() { finish(new SafeError("입력이 종료되어 복구를 취소했습니다.")); }
    function onKey(text: string | undefined, key: { name?: string; ctrl?: boolean; meta?: boolean }) {
      if (key?.ctrl && (key.name === "c" || key.name === "d")) return finish(new SafeError("복구를 취소했습니다."));
      if (key?.name === "return" || key?.name === "enter") return finish();
      if (key?.name === "backspace") { value = Array.from(value).slice(0, -1).join(""); return; }
      if (text && !key?.ctrl && !key?.meta && !/[\x00-\x1f\x7f]/.test(text)) value += text;
    }
    stdin.on("keypress", onKey);
    stdin.once("end", onEnd);
    stdout.write(label);
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !["--diagnose", "--reset"].includes(args[0])) {
    throw new SafeError("사용법: node --conditions=react-server --import tsx scripts/recover-admin.ts --diagnose 또는 --reset (비밀번호 인자 금지)");
  }
  if (args[0] === "--diagnose") {
    console.log(JSON.stringify(await diagnoseAdmin(), null, 2));
    return;
  }
  if (!stdin.isTTY || !stdout.isTTY) throw new SafeError("재설정은 대화형 Railway 셸에서만 실행하세요.");
  const username = (await question("재설정할 기존 관리자 아이디: ")).trim();
  const admin = await prisma.adminUser.findUnique({ where: { username }, select: { id: true, isActive: true, updatedAt: true } });
  if (!admin) throw new SafeError("기존 계정이 없습니다. 계정 생성 없이 종료합니다. --diagnose로 확인하세요.");
  if (!admin.isActive) throw new SafeError("비활성 계정은 이 도구로 활성화하지 않습니다.");
  console.log("이 계정의 비밀번호·로그인 잠금·관리자 세션만 변경합니다. 회원·동호회·데모 데이터는 변경하지 않습니다.");
  if (await question("계속하려면 RESET을 입력하세요: ") !== "RESET") throw new SafeError("복구를 취소했습니다.");
  let password = "";
  let confirmation = "";
  try {
    password = await hidden("새 비밀번호 (표시되지 않음): ");
    confirmation = await hidden("새 비밀번호 확인 (표시되지 않음): ");
    const result = await resetExistingAdminPassword({ username, password, confirmation, expectedUpdatedAt: admin.updatedAt });
    if (!result.ok) throw new SafeError(result.message);
    const verified = await loginAdmin({ username, password });
    if (!verified.ok) throw new SafeError("재설정은 완료됐지만 인증 검증은 실패했습니다. --diagnose로 계정 상태를 다시 확인하세요.");
    console.log("RESET_PASS: 기존 계정 비밀번호 재설정, 잠금 해제, 기존 관리자 세션 폐기 완료.");
    console.log("AUTH_CHECK_PASS: 실제 loginAdmin 인증 로직으로 새 비밀번호 로그인을 확인했습니다.");
    console.log("관리자 로그인 화면에서도 직접 로그인하세요. 관리자 환경변수가 설정되어 있으면 다음 기동에 그 값이 다시 반영됩니다. 지속할 값은 Railway Variables에서 변경하고 시드는 재실행하지 마세요.");
  } finally {
    password = "";
    confirmation = "";
  }
}

main().catch(error => {
  // Never print arbitrary Prisma/driver errors, stack traces, input or credential-bearing URLs.
  console.error(error instanceof SafeError ? error.message : "관리자 진단/복구에 실패했습니다. 연결·설정을 확인하세요. 비밀값과 내부 오류는 출력하지 않습니다.");
  process.exitCode = 1;
}).finally(async () => { await prisma.$disconnect(); });
