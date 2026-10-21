import assert from "node:assert/strict";
import test from "node:test";
import { compareLockfiles } from "../src/diff.js";

function lockfile(source, lockfileVersion, packages) {
  return { source, lockfileVersion, packageCount: Object.keys(packages).length, packages };
}

test("reports added, removed, and metadata changes in raw location order", () => {
  const before = lockfile("before.json", 2, {
    "node_modules/@scope/pkg": {
      version: "1.0.0",
      resolved: "https://registry.example/old.tgz",
      integrity: "sha512-old",
    },
    "node_modules/removed": { version: "2.0.0" },
  });
  const after = lockfile("after.json", 3, {
    "node_modules/@scope/pkg": {
      version: "1.1.0",
      resolved: "https://registry.example/new.tgz",
      integrity: "sha512-new",
      hasInstallScript: true,
    },
    "node_modules/added": { version: "3.0.0", hasInstallScript: true },
  });

  const report = compareLockfiles(before, after);
  assert.deepEqual(report.summary, { added: 1, removed: 1, changed: 1, reviewRequired: 2, total: 3 });
  assert.deepEqual(report.changes.map((change) => [change.kind, change.location]), [
    ["changed", "node_modules/@scope/pkg"],
    ["added", "node_modules/added"],
    ["removed", "node_modules/removed"],
  ]);
  assert.deepEqual(report.changes[0].review, [
    "install-script-enabled",
    "resolved-changed",
    "integrity-changed",
  ]);
  assert.deepEqual(report.changes[1].review, ["install-script-enabled"]);
});

test("distinguishes a missing field from explicit false", () => {
  const report = compareLockfiles(
    lockfile("before.json", 3, { "node_modules/pkg": { version: "1.0.0" } }),
    lockfile("after.json", 3, { "node_modules/pkg": { version: "1.0.0", hasInstallScript: false } }),
  );

  assert.equal(report.summary.total, 1);
  assert.deepEqual(report.changes[0].fields, [{
    field: "hasInstallScript",
    before: { present: false },
    after: { present: true, value: false },
  }]);
  assert.deepEqual(report.changes[0].review, []);
});

test("reports integrity changes even when the version is unchanged", () => {
  const report = compareLockfiles(
    lockfile("before.json", 3, { "node_modules/pkg": { version: "1.0.0", integrity: "sha512-a" } }),
    lockfile("after.json", 3, { "node_modules/pkg": { version: "1.0.0", integrity: "sha512-b" } }),
  );

  assert.deepEqual(report.changes[0].review, ["integrity-changed"]);
  assert.deepEqual(report.changes[0].fields.map((item) => item.field), ["integrity"]);
});

test("returns a fixed empty report for identical metadata", () => {
  const packages = { "node_modules/pkg": { version: "1.0.0", dev: true } };
  const report = compareLockfiles(
    lockfile("before.json", 3, packages),
    lockfile("after.json", 3, structuredClone(packages)),
  );

  assert.deepEqual(report, {
    schemaVersion: 1,
    before: { file: "before.json", lockfileVersion: 3, packageCount: 1 },
    after: { file: "after.json", lockfileVersion: 3, packageCount: 1 },
    summary: { added: 0, removed: 0, changed: 0, reviewRequired: 0, total: 0 },
    changes: [],
  });
});
