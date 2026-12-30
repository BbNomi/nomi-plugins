import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import test from "node:test"
import { buildSessionTrajectoryArchive } from "../build.mjs"

const desktop = createRequire(new URL("../../../apps/desktop/package.json", import.meta.url))
const JSZip = desktop("jszip")
const { JSDOM } = desktop("jsdom")

test("ships the v3 Nomi plugin manifest, view, page, and source license", async () => {
  const { html, archive } = await buildSessionTrajectoryArchive()
  const zip = await JSZip.loadAsync(archive)

  const manifest = zip.file(".bobannomi-plugin/plugin.json")
  assert.ok(manifest)
  assert.deepEqual(JSON.parse(await manifest.async("string")),
    JSON.parse(await readFile(new URL("../.bobannomi-plugin/plugin.json", import.meta.url), "utf8")))
  assert.equal(zip.file(".vykor-plugin/plugin.json"), null)

  assert.equal(zip.file("ui/desktop.json"), null)
  assert.equal(manifest ? JSON.parse(await manifest.async("string")).schemaVersion : undefined, 3)
  assert.deepEqual(JSON.parse(await manifest.async("string")).views.trajectory, {
    slot: "conversation.view",
    title: "轨迹",
    entry: "./ui/trajectory.html",
    permissions: ["session.readContent", "navigation.revealMessage"],
  })

  const page = zip.file("ui/trajectory.html")
  assert.ok(page)
  assert.equal(await page.async("string"), html)
  assert.match(html, /nomi\.connect\(/)
  assert.doesNotMatch(html, /bobannomi\.plugin-view/)
  assert.doesNotMatch(html, /vykor\.desktop|@rzx\/plugin-view/)

  const checkedInPage = await readFile(new URL("../ui/trajectory.html", import.meta.url), "utf8")
  assert.equal(checkedInPage.replaceAll("\r\n", "\n"), html.replaceAll("\r\n", "\n"))
  assert.doesNotMatch(checkedInPage, /vykor\.desktop/)
  for (const pageHtml of [html, checkedInPage]) {
    const { window } = new JSDOM(pageHtml)
    try {
      const rules = [...window.document.styleSheets[0].cssRules]
      // A fixed minimum per event pushes the latest marks out of a 360px pane.
      const track = rules.find(rule => rule.selectorText === ".trace-lane-track")
      assert.match(track.style.getPropertyValue("min-width"), /^0(px)?$/)
      assert.match(track.style.getPropertyValue("grid-template-columns"), /minmax\(0(px)?, 1fr\)/)
      const pageSurfaces = [":root", "body", ".trace-overview", "#trace-inspector"]
      for (const selector of pageSurfaces) {
        const paintedBackgrounds = rules.filter(rule => rule.selectorText?.split(",").some(value => value.trim() === selector))
          .map(rule => rule.style.background).filter(Boolean)
        assert.deepEqual(paintedBackgrounds, ["transparent"], selector)
      }
    } finally {
      window.close()
    }
  }

  const license = zip.file("LICENSE")
  assert.ok(license)
  assert.deepEqual(await license.async("nodebuffer"), await readFile(new URL("../LICENSE", import.meta.url)))
})
