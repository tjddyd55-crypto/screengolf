import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const dir = path.dirname(fileURLToPath(import.meta.url))
const required = [
  "config.json",
  "Start-EntranceDisplays.ps1",
  "Register-Autostart.ps1",
  "Unregister-Autostart.ps1",
  "README.md",
]

let failed = false
for (const file of required) {
  const full = path.join(dir, file)
  if (!fs.existsSync(full)) {
    console.error(`missing ${file}`)
    failed = true
  }
}

const start = fs.readFileSync(path.join(dir, "Start-EntranceDisplays.ps1"), "utf8")
for (const token of ["DryRun", "monitorOrder", "kiosk", "Mutex", "AllScreens"]) {
  if (!start.includes(token)) {
    console.error(`Start-EntranceDisplays.ps1 missing ${token}`)
    failed = true
  }
}

const config = JSON.parse(fs.readFileSync(path.join(dir, "config.json"), "utf8"))
if (!config.monitor1Path || !config.monitor2Path) {
  console.error("config.json missing monitor paths")
  failed = true
}

if (failed) process.exit(1)
console.log("entrance launcher lint ok")
