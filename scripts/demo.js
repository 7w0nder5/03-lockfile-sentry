import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const result = spawnSync(process.execPath, [
  path.join(root, "src/cli.js"),
  path.join(root, "examples/before.package-lock.json"),
  path.join(root, "examples/after.package-lock.json"),
  "--format=json",
], { encoding: "utf8", cwd: root });

assert.equal(result.stderr, "");
assert.equal(result.status, 1, "the checked-in upgrade must require review");
const report = JSON.parse(result.stdout);
assert.deepEqual(report.summary, { added: 1, removed: 1, changed: 1, reviewRequired: 1, total: 3 });
const reviewed = report.changes.filter((change) => change.review.length);
assert.deepEqual(reviewed.map(({ location, review }) => ({ location, review })), [{
  location: "node_modules/@example/runner",
  review: ["install-script-enabled", "resolved-changed", "integrity-changed"],
}]);
process.stdout.write(`${JSON.stringify({ exitCode: result.status, summary: report.summary, reviewed })}\n`);
