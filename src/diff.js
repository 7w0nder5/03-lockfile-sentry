import { isDeepStrictEqual } from "node:util";
import { METADATA_FIELDS } from "./lockfile.js";

export const REPORT_SCHEMA_VERSION = 1;

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function state(metadata, field) {
  return hasOwn(metadata, field)
    ? { present: true, value: metadata[field] }
    : { present: false };
}

function changedFields(before, after) {
  const fields = [];
  for (const field of METADATA_FIELDS) {
    const beforeState = state(before, field);
    const afterState = state(after, field);
    if (!isDeepStrictEqual(beforeState, afterState)) {
      fields.push({ field, before: beforeState, after: afterState });
    }
  }
  return fields;
}

function reviewReasons(kind, before, after, fields) {
  const reasons = [];
  const beforeInstallScript = before?.hasInstallScript === true;
  const afterInstallScript = after?.hasInstallScript === true;
  if (afterInstallScript && !beforeInstallScript) reasons.push("install-script-enabled");
  if (kind === "changed" && fields.some((change) => change.field === "resolved")) reasons.push("resolved-changed");
  if (kind === "changed" && fields.some((change) => change.field === "integrity")) reasons.push("integrity-changed");
  return reasons;
}

export function compareLockfiles(before, after) {
  const locations = [...new Set([
    ...Object.keys(before.packages),
    ...Object.keys(after.packages),
  ])].sort();
  const changes = [];

  for (const location of locations) {
    const beforePresent = hasOwn(before.packages, location);
    const afterPresent = hasOwn(after.packages, location);
    if (!beforePresent) {
      const metadata = after.packages[location];
      changes.push({
        kind: "added",
        location,
        before: null,
        after: metadata,
        fields: [],
        review: reviewReasons("added", null, metadata, []),
      });
      continue;
    }
    if (!afterPresent) {
      changes.push({
        kind: "removed",
        location,
        before: before.packages[location],
        after: null,
        fields: [],
        review: [],
      });
      continue;
    }

    const fields = changedFields(before.packages[location], after.packages[location]);
    if (fields.length) {
      changes.push({
        kind: "changed",
        location,
        before: before.packages[location],
        after: after.packages[location],
        fields,
        review: reviewReasons("changed", before.packages[location], after.packages[location], fields),
      });
    }
  }

  const summary = {
    added: changes.filter((change) => change.kind === "added").length,
    removed: changes.filter((change) => change.kind === "removed").length,
    changed: changes.filter((change) => change.kind === "changed").length,
    reviewRequired: changes.filter((change) => change.review.length > 0).length,
    total: changes.length,
  };

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    before: {
      file: before.source,
      lockfileVersion: before.lockfileVersion,
      packageCount: before.packageCount,
    },
    after: {
      file: after.source,
      lockfileVersion: after.lockfileVersion,
      packageCount: after.packageCount,
    },
    summary,
    changes,
  };
}
