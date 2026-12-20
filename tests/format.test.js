import assert from "node:assert/strict";
import test from "node:test";
import { formatJson, formatMarkdown, formatText } from "../src/format.js";

const report = {
  schemaVersion: 1,
  before: { file: "before.json", lockfileVersion: 2, packageCount: 1 },
  after: { file: "after.json", lockfileVersion: 3, packageCount: 1 },
  summary: { added: 0, removed: 0, changed: 1, reviewRequired: 1, total: 1 },
  changes: [{
    kind: "changed",
    location: "node_modules/a|b",
    before: { integrity: "sha512-old" },
    after: { integrity: "sha512-new" },
    fields: [{
      field: "integrity",
      before: { present: true, value: "sha512-old" },
      after: { present: true, value: "sha512-new" },
    }],
    review: ["integrity-changed"],
  }],
};

test("text output makes review items visible", () => {
  const output = formatText(report);
  assert.match(output, /^Lockfile Sentry: 1 change/);
  assert.match(output, /! CHANGED node_modules\/a\|b/);
  assert.match(output, /review: integrity-changed/);
});

test("Markdown escapes table separators", () => {
  const output = formatMarkdown(report);
  assert.match(output, /\| changed \| node&#95;modules\/a&#124;b \| integrity:/);
  assert.equal(output.split("\n").at(-1).split("|").length, 6);
});

test("Markdown neutralizes package metadata as text", () => {
  const unsafeReport = {
    ...report,
    changes: [{
      kind: "added",
      location: "node_modules/*em*_<img src=x onerror=alert(1)>`code`",
      before: null,
      after: { version: "1.0.0" },
      fields: [],
      review: [],
    }],
  };
  const output = formatMarkdown(unsafeReport);
  assert.doesNotMatch(output, /<img|\*em\*|`code`/);
  assert.match(output, /&#42;em&#42;&#95;&lt;img src=x onerror=alert\(1\)&gt;&#96;code&#96;/);
});

test("JSON output preserves the fixed report contract", () => {
  assert.deepEqual(JSON.parse(formatJson(report)), report);
});

test("added package formatting preserves an explicit null version", () => {
  const nullVersionReport = {
    ...report,
    changes: [{ kind: "added", location: "node_modules/x", before: null, after: { version: null }, fields: [], review: [] }],
  };
  assert.match(formatText(nullVersionReport), /version: \+null/);
});

test("text output renders package-location control characters visibly", () => {
  const unsafeReport = {
    ...report,
    changes: [{
      kind: "added",
      location: "node_modules/real\n! ADDED forged\u001b[2J",
      before: null,
      after: { version: "1.0.0" },
      fields: [],
      review: [],
    }],
  };

  const output = formatText(unsafeReport);
  assert.match(output, /node_modules\/real\\u000a! ADDED forged\\u001b\[2J/);
  assert.doesNotMatch(output, /\u001b/);
  assert.equal(output.split("\n").length, 4);

  const markdown = formatMarkdown(unsafeReport);
  assert.match(markdown, /real<br>! ADDED forged&#92;u001b&#91;2J/);
  assert.doesNotMatch(markdown, /\u001b/);
});
