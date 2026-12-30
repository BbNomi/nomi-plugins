import assert from "node:assert/strict"
import { setTimeout as delay } from "node:timers/promises"
import test from "node:test"
import { desktopPage, waitFor } from "../../__test__/desktop.mjs"
import { buildSessionTrajectoryPage } from "../build.mjs"

async function startTrajectory(handleRequest, visible = true, rejectFirstSession = false) {
  const html = await buildSessionTrajectoryPage()
  const context = { theme: "dark", reducedMotion: true, page: "conversation", session: { active: true } }
  const surface = { width: 720, height: 500, visible, pixelRatio: 1, seed: "trajectory" }
  const calls = []
  const page = desktopPage(html, (method, params, reply, fail) => {
    calls.push(method)
    if (method === "host.describe") return reply({ capabilities: ["desktop:session.readContent", "desktop:navigation.revealMessage"] })
    if (method === "context.subscribe") return reply(context)
    if (method === "surface.subscribe") return reply(surface)
    if (method === "session.subscribe") {
      if (rejectFirstSession) { rejectFirstSession = false; return fail("cancelled") }
      if (!surface.visible) return fail("hidden")
      return reply({ cursor: 12 })
    }
    handleRequest(method, params, reply)
  })
  page.window.eval(page.find("script").textContent)
  return { ...page, surface, calls }
}

test("a hidden trajectory starts session reads only once the host shows it", async () => {
  let reads = 0
  const { window, notify, surface, close, calls } = await startTrajectory((method, _, reply) => {
    if (method === "session.readMessages") {
      reads++
      reply({ messages: [], nextCursor: null })
    }
  }, false)
  try {
    const ctx = await window.nomi.connect()
    assert.equal("provide" in ctx, false)
    assert.equal("deps" in ctx, false)
    await waitFor(() => calls.includes("surface.subscribe"))
    assert.ok(!calls.includes("session.subscribe"))
    assert.equal(reads, 0)
    surface.visible = true
    notify("surface", surface)
    await waitFor(() => reads === 1)
  } finally { await close() }
})

test("retrying a cancelled session subscription does not register another context observer", async () => {
  const { find, calls, notify, close } = await startTrajectory((method, _, reply) => {
    if (method === "session.readMessages") reply({ messages: [], nextCursor: null })
  }, true, true)
  try {
    await waitFor(() => find("#trace-status").textContent.includes("暂时无法连接"))
    notify("surface", { visible: false })
    notify("surface", { visible: true })
    await waitFor(() => calls.includes("session.readMessages") && calls.includes("context.subscribe"))
    assert.equal(calls.filter(method => method === "context.subscribe").length, 1)
  } finally { await close() }
})

test("disconnect removes the displayed session and invalidates pending reads", async () => {
  let refresh
  const { find, notify, close } = await startTrajectory((method, _, reply) => {
    if (method === "session.readMessages" && refresh === null) { refresh = reply; return }
    if (method === "session.readMessages") reply({ messages: [
      { id: "m", seq: 1, role: "user", text: "已撤销的正文", tools: [], truncated: false }
    ], nextCursor: null })
  })
  try {
    await waitFor(() => find(".trace-row"))
    find(".trace-row").click()
    assert.match(find("#trace-detail-content").textContent, /已撤销的正文/)
    refresh = null
    notify("session", { cursor: 13 })
    await waitFor(() => typeof refresh === "function")
    notify("disconnect")
    await waitFor(() => !find(".trace-row"))
    refresh({ messages: [{ id: "late", seq: 2, role: "user", text: "迟到的正文", tools: [] }], nextCursor: null })
    await delay(10)
    assert.doesNotMatch(find("body").textContent, /已撤销的正文|迟到的正文/)
  } finally { await close() }
})

test("opens tool details from a folded round and drops stale results and disconnected records", async () => {
  const pending = []
  const messages = [
    { id: "m1", seq: 1, role: "user", text: "读取项目", tools: [], truncated: false },
    { id: "m2", seq: 2, role: "assistant", text: "开始检查", truncated: false, tools: [
      { partId: "p1", name: "Shell", status: "failed" },
      { partId: "p2", name: "Read", status: "completed" },
    ] },
  ]
  const sessionReads = []
  const revealed = []
  const { window, find, notify, close } = await startTrajectory((method, params, reply) => {
    if (method === "session.readMessages") {
      sessionReads.push(params)
      reply(params.cursor ? { messages: messages.slice(1), nextCursor: null }
        : { messages: messages.slice(0, 1), nextCursor: "first" })
    }
    if (method === "session.readTool") pending.push({ ...params, reply })
    if (method === "navigation.revealMessage") {
      revealed.push(params.messageId)
      reply(null)
    }
  })

  try {
    await waitFor(() => find(".trace-more"))
    find(".trace-more").click()
    await waitFor(() => window.document.querySelectorAll(".trace-row[data-kind=tool]").length === 2)
    assert.equal(sessionReads[1].cursor, "first")
    assert.equal(window.document.documentElement.dataset.theme, "dark")
    find("#trace-collapse").click()
    assert.equal(find(".trace-row[data-kind=tool]"), null)
    const failedMark = find(".trace-mark[data-kind=tool]")
    assert.equal(failedMark.title, "工具 · Shell · 失败")
    assert.equal(failedMark.getAttribute("aria-label"), failedMark.title)
    failedMark.click()
    await waitFor(() => pending.length === 1)
    assert.equal(pending[0].partId, "p1")
    assert.equal(find(".trace-round-toggle").getAttribute("aria-expanded"), "true")
    const search = find("#trace-search")
    search.value = "Read"
    search.dispatchEvent(new window.Event("input"))
    assert.equal(window.document.querySelectorAll(".trace-row").length, 1)
    find(".trace-row").click()
    await waitFor(() => pending.length === 2)
    assert.equal(pending[1].partId, "p2")
    pending[1].reply({ messageId: "m2", partId: "p2", name: "Read", status: "completed", output: "当前结果", truncated: false })
    pending[0].reply({ messageId: "m2", partId: "p1", name: "Shell", status: "failed", output: "过期结果", truncated: false })
    await waitFor(() => find("#trace-detail-content").textContent.includes("当前结果"))
    assert.doesNotMatch(find("#trace-detail-content").textContent, /过期结果/)
    find(".trace-action").click()
    await waitFor(() => revealed.length === 1)
    assert.deepEqual(revealed, ["m2"])
    messages[1].tools[1].status = "failed"
    notify("session", { cursor: 13 })
    await waitFor(() => pending.length === 3)
    assert.equal(find(".trace-row-status").dataset.state, "failed")
    notify("session", { cursor: null })
    pending[2].reply({ messageId: "m2", partId: "p2", name: "Read", status: "failed", output: "断线前结果", truncated: true })
    await delay(10)
    assert.equal(find(".trace-row"), null)
    assert.equal(find("#trace-workspace").dataset.inspecting, "false")
    assert.doesNotMatch(find("#trace-detail-content").textContent, /当前结果|断线前结果/)
  } finally {
    await close()
  }
})

test("becoming visible replaces pending paging and detail reads without waiting for dropped replies", async () => {
  const first = { id: "m1", seq: 1, role: "assistant", text: "检查文件", truncated: false, tools: [
    { partId: "p1", name: "Read", status: "completed" },
  ] }
  const current = { id: "m2", seq: 2, role: "user", text: "恢复后的记录", tools: [], truncated: false }
  const stale = { ...current, id: "stale", text: "过期分页" }
  const pageReads = []
  const toolReads = []
  const { find, surface, notify, close } = await startTrajectory((method, params, reply) => {
    if (method === "session.readMessages") pageReads.push({ cursor: params.cursor, reply })
    if (method === "session.readTool") toolReads.push(reply)
  })

  try {
    await waitFor(() => pageReads.length === 1)
    pageReads[0].reply({ messages: [first], nextCursor: "old-page" })
    await waitFor(() => find(".trace-more"))
    find(".trace-row[data-kind=tool]").click()
    find(".trace-more").click()
    await waitFor(() => pageReads.length === 2 && toolReads.length === 1)
    assert.equal(pageReads[1].cursor, "old-page")

    notify("surface", { ...surface, visible: false })
    notify("surface", surface)
    await waitFor(() => pageReads.length === 3 && toolReads.length === 2)
    assert.equal(pageReads[2].cursor, undefined)
    pageReads[2].reply({ messages: [first], nextCursor: "new-page" })
    await waitFor(() => pageReads.length === 4)
    assert.equal(pageReads[3].cursor, "new-page")

    pageReads[1].reply({ messages: [stale], nextCursor: null })
    toolReads[0]({ messageId: "m1", partId: "p1", output: "过期详情", truncated: false })
    await delay(10)
    assert.equal(find(".trace-more").disabled, true)
    assert.doesNotMatch(find("#trace-ledger").textContent, /过期分页/)
    assert.doesNotMatch(find("#trace-detail-content").textContent, /过期详情/)

    pageReads[3].reply({ messages: [current], nextCursor: null })
    toolReads[1]({ messageId: "m1", partId: "p1", name: "Read", status: "completed", output: "最新详情", truncated: false })
    await waitFor(() => find("#trace-ledger").textContent.includes("恢复后的记录") &&
      find("#trace-detail-content").textContent.includes("最新详情"))
  } finally {
    await close()
  }
})
