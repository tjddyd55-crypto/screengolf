import { bootstrapAdmin } from "../src/server/auth/admin";

async function main(): Promise<void> {
  const [username, password, name] = process.argv.slice(2);
  if (!username || !password || !name) {
    throw new Error("사용법: npm run admin:bootstrap -- <username> <password> <name>");
  }
  const result = await bootstrapAdmin({ token: process.env.ADMIN_BOOTSTRAP_TOKEN ?? "", username, password, name });
  if (!result.ok) throw new Error(result.message);
  console.log("관리자 계정을 만들었습니다.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
