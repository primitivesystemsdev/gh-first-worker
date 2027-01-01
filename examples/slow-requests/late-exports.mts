type Timing = { arrivedAtMs: number; startedAtMs: number; finishedAtMs: number }
type Report = { deadlineMs: number; jobs: Timing[] }

function check({ deadlineMs, jobs }: Report) {
  if (!Number.isSafeInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > 86_400_000 ||
      !Array.isArray(jobs) || jobs.length < 1 || jobs.length > 1000) {
    throw new Error("Use a deadline of 1–86400000 ms and 1–1000 completed attempts.")
  }
  for (const [i, job] of jobs.entries()) {
    const { arrivedAtMs: a, startedAtMs: s, finishedAtMs: f } = job ?? {}
    if (![a, s, f].every(Number.isSafeInteger) || Object.keys(job).length !== 3 ||
        a < 0 || s < a || f <= s || f - s > 86_400_000) {
      throw new Error(`Check the three times on line ${i + 1}.`)
    }
  }
}

// Preserve line numbers even when attempts finish out of order.
export function lateExports(input: Report) {
  check(input)
  const rows = ["line,wait_ms,run_ms,total_ms,late_by_ms"]
  for (const [i, job] of input.jobs.entries()) {
    const wait = job.startedAtMs - job.arrivedAtMs
    const run = job.finishedAtMs - job.startedAtMs
    const total = wait + run
    if (total > input.deadlineMs) {
      rows.push([i + 1, wait, run, total, total - input.deadlineMs].join(","))
    }
  }
  return rows.join("\n") + "\n"
}

// Only direct invocation prepares input. Importing the report opens no files.
if (import.meta.main) {
  const { writeFileSync } = await import("node:fs")
  const [deadline, ...extra] = process.argv.slice(2)
  if (extra.length || !/^[1-9]\d{0,7}$/.test(deadline ?? "") || process.stdin.isTTY) {
    throw new Error("Use node late-exports.mts DEADLINE_MS < timings.ndjson")
  }
  let text = ""
  for await (const chunk of process.stdin.setEncoding("utf8")) {
    text += chunk
    if (Buffer.byteLength(text) > 262144) throw new Error("Use a log up to 256 KiB.")
  }
  const jobs = text.replace(/\r?\n$/, "").split(/\r?\n/).map((line, i) => {
    try {
      const job = JSON.parse(line)
      // Check the spelling too. JSON.parse alone accepts repeated fields.
      if (JSON.stringify(job) === line.replace(/[ \t]/g, "")) return job
    } catch {}
    throw new Error(`Expected one timing object on line ${i + 1}.`)
  })
  const input = { deadlineMs: Number(deadline), jobs }
  check(input)
  writeFileSync("late-input.json", JSON.stringify(input) + "\n", { flag: "wx", mode: 0o600 })
}
