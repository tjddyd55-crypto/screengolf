import { execFileSync } from "node:child_process"
import path from "node:path"
import { describe, expect, it } from "vitest"

describe("entrance launcher", () => {
  it("passes lint dry-run checks", () => {
    const script = path.join(
      process.cwd(),
      "tools/entrance-launcher/lint-launcher.mjs",
    )
    const output = execFileSync("node", [script], { encoding: "utf8" })
    expect(output).toContain("entrance launcher lint ok")
  })

  it("opens the existing display-1 and display-2 production URLs", () => {
    const config = JSON.parse(
      execFileSync(
        "node",
        [
          "-e",
          "process.stdout.write(require('fs').readFileSync('tools/entrance-launcher/config.json','utf8'))",
        ],
        { encoding: "utf8" },
      ),
    ) as {
      displayBaseUrl: string
      monitor1Path: string
      monitor2Path: string
    }
    expect(`${config.displayBaseUrl}${config.monitor1Path}`).toBe(
      "https://screengolf-production.up.railway.app/store/monthly-ranking-display",
    )
    expect(`${config.displayBaseUrl}${config.monitor2Path}`).toBe(
      "https://screengolf-production.up.railway.app/store/monthly-ranking-display-2",
    )
  })
})
