import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const usage = read("../gh-first-worker").split("const billsGuide")[0].split("\n");
const spec = JSON.parse(read("./gh-first-worker.yaml"));

// Only literal suggestions. Empty positions leave the caller's own values alone.
const positions = {
  "check-stage": [[], [], [], ["--name", "--timeout-seconds"]],
  confirm: [[], [], ["--default", "--name"]],
  init: [[], ["--name", "--separate-state"]],
  "plan-next-report": [["--json"]],
  postgres: [["--nextjs", "--report", "--tanstack"]],
  stage: [[], [], [], ["--name", "--timeout-seconds"]],
  size: [[], [], ["--demo", "--timing-log", "--trial-arrivals"]],
};
const commands = ["check", "check-csv", "check-stage", "confirm", "csv", "forecast", "init", "invoice", "plan-next-report", "postgres", "size", "stage", "try-app", "where"];
assert.deepEqual(spec.commands.map(c => c.name), commands);
assert.equal(spec.name, "gh-first-worker");
assert.deepEqual(Object.keys(spec).sort(), ["commands", "description", "name"]);

function description(text) {
  assert.match(text, /^[A-Za-z][A-Za-z0-9 .\/-]+$/);
}
description(spec.description);
for (const cmd of spec.commands) {
  const { name, description: label, ...fields } = cmd;
  description(label);
  const lines = usage.filter(line => (line.trim() + " ").startsWith("gh first-worker " + name + " "));
  assert.ok(lines.length, name);
  const flags = lines.join(" ").match(/--[a-z-]+/g) ?? [];
  for (const flag of positions[name]?.flat() ?? (name === "where" ? ["--demo"] : [])) {
    assert.ok(flags.includes(flag), name + " " + flag);
  }
  if (name in positions) {
    const positional = fields.completion.positional.map(group => group.map(item => {
      const [flag, ...details] = item.split("\t");
      description(details.join("\t"));
      return flag;
    }));
    assert.deepEqual(positional, positions[name]);
    // A second positional flag would also be offered after --report or --tanstack.
    if (name === "postgres") {
      assert.ok(lines.some(line => line.trim() === "gh first-worker postgres --nextjs --fit-app"));
      assert.ok(fields.completion.positional[0].some(item => item.startsWith("--nextjs\t") && item.includes("--fit-app")));
    }
    assert.deepEqual(fields, { parsing: "disabled", completion: { positional: fields.completion.positional } });
  } else if (name === "where") {
    description(fields.flags["--demo"]);
    assert.deepEqual(fields, { flags: { "--demo": fields.flags["--demo"] } });
  } else assert.deepEqual(fields, {});
}
