import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";

test("checked-in supply-chain demo emits reproducible review evidence", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const result = spawnSync(process.execPath, [path.join(root, "scripts/demo.js")], { encoding: "utf8", cwd: root });
  assert.equal(result.status, 0, result.stderr);
  const evidence = JSON.parse(result.stdout);
  assert.equal(evidence.exitCode, 1);
  assert.equal(evidence.summary.total, 3);
  assert.equal(evidence.reviewed[0].location, "node_modules/@example/runner");
});
