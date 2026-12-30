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
if (config.displayBaseUrl !== "https://screengolf-production.up.railway.app") {
  console.error("config.json must default to the production display base URL")
  failed = true
}
if (config.monitor1Path !== "/store/monthly-ranking-display") {
  console.error("monitor 1 must open the existing display-1 URL")
  failed = true
}
if (config.monitor2Path !== "/store/monthly-ranking-display-2") {
  console.error("monitor 2 must open the existing display-2 URL")
  failed = true
}

if (failed) process.exit(1)
console.log("entrance launcher lint ok")
