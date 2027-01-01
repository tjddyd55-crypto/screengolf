import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startupDemoSeedAllowed } from "./demo-seed-policy.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECRET_IN_TEXT = /postgres(?:ql)?:\/\/\S+/gi;

function bin(name) {
  const entry = { prisma: "prisma/build/index.js", next: "next/dist/bin/next", tsx: "tsx/dist/cli.mjs" };
  return path.join(root, "node_modules", entry[name]);
}

function publicText(value) {
  return String(value).replace(SECRET_IN_TEXT, "postgresql://***");
}

function loadEnvFile() {
  let text;
  try {
    text = readFileSync(path.join(root, ".env"), "utf8");
  } catch {
    return;
  }
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (process.env[key] !== undefined) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: "inherit", env: process.env });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${path.basename(command)} 종료 코드 ${code ?? signal}`));
    });
  });
}

async function runDemoSeed() {
  if (!startupDemoSeedAllowed(process.env)) {
    if (String(process.env.RUN_DEMO_SEED ?? "").trim() === "1") {
      console.error("[demo-seed] 데모 시드를 실행하지 않습니다. APP_ENV가 비어 있거나 production입니다.");
    }
    return;
  }
  console.log("[demo-seed] 데모 시드를 확인합니다.");
  try {
    await run(process.execPath, [bin("tsx"), "prisma/seed.ts", "--if-empty"]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "알 수 없는 오류";
    console.error(`[demo-seed] 데모 시드가 실패했습니다. 서버는 계속 시작합니다. ${publicText(message)}`);
  }
}

function startServer() {
  const port = process.env.PORT || "3000";
  const child = spawn(process.execPath, [bin("next"), "start", "-H", "0.0.0.0", "-p", port], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  const stop = (signal) => {
    if (!child.killed) child.kill(signal);
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (signal) process.kill(process.pid, signal);
      process.exit(code ?? 1);
      resolve();
    });
  });
}

loadEnvFile();

try {
  await run(process.execPath, [bin("prisma"), "migrate", "deploy"]);
  await run(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/sync-admin-environment.ts"]);
  await runDemoSeed();
  await startServer();
} catch (error) {
  const message = error instanceof Error ? error.message : "시작에 실패했습니다.";
  console.error(publicText(message));
  process.exit(1);
}
