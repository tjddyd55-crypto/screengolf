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
})
