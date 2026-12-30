import { writeFile } from "node:fs/promises"
import { buildPage, packPage, writeArchive } from "../build-offline.mjs"

export function buildSessionTrajectoryPage() {
  return buildPage(new URL("trajectory.ts", import.meta.url), new URL("trajectory.template.html", import.meta.url))
}

export async function buildSessionTrajectoryArchive() {
  const html = await buildSessionTrajectoryPage()
  return { html, archive: await packPage(import.meta.url, html) }
}

if (import.meta.main) {
  const { html, archive } = await buildSessionTrajectoryArchive()
  await writeFile(new URL("ui/trajectory.html", import.meta.url), html)
  await writeArchive("session-trajectory", archive)
}
