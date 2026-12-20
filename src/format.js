function valueText(state) {
  return state.present ? JSON.stringify(state.value) : "(missing)";
}

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function visibleText(value, preserveLineBreaks = false) {
  return String(value).replace(
    preserveLineBreaks
      ? /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/g
      : /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g,
    (character) => `\\u${character.codePointAt(0).toString(16).padStart(4, "0")}`,
  );
}

function changeDetails(change) {
  if (change.kind === "added") return `version: +${hasOwn(change.after, "version") ? JSON.stringify(change.after.version) : "(missing)"}`;
  if (change.kind === "removed") return `version: -${hasOwn(change.before, "version") ? JSON.stringify(change.before.version) : "(missing)"}`;
  return change.fields
    .map((item) => `${item.field}: ${valueText(item.before)} -> ${valueText(item.after)}`)
    .join("; ");
}

export function formatText(report) {
  const { summary } = report;
  const header = `Lockfile Sentry: ${summary.total} change(s) — ${summary.added} added, ${summary.removed} removed, ${summary.changed} changed, ${summary.reviewRequired} need review.`;
  if (!report.changes.length) return header;

  const body = report.changes.map((change) => {
    const marker = change.review.length ? "!" : change.kind === "added" ? "+" : change.kind === "removed" ? "-" : "~";
    const lines = [
      `${marker} ${change.kind.toUpperCase()} ${visibleText(change.location)}`,
      `  ${changeDetails(change)}`,
    ];
    if (change.review.length) lines.push(`  review: ${change.review.join(", ")}`);
    return lines.join("\n");
  });
  return `${header}\n\n${body.join("\n\n")}`;
}

function escapeMarkdown(value) {
  return visibleText(value, true)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\\", "&#92;")
    .replaceAll("`", "&#96;")
    .replaceAll("*", "&#42;")
    .replaceAll("_", "&#95;")
    .replaceAll("[", "&#91;")
    .replaceAll("]", "&#93;")
    .replaceAll("|", "&#124;")
    .replaceAll("~", "&#126;")
    .replaceAll("\r\n", "<br>")
    .replaceAll("\r", "<br>")
    .replaceAll("\n", "<br>");
}

export function formatMarkdown(report) {
  const { summary } = report;
  const lines = [
    "# Lockfile Sentry report",
    "",
    `**${summary.total} change(s):** ${summary.added} added, ${summary.removed} removed, ${summary.changed} changed; **${summary.reviewRequired} need review**.`,
  ];
  if (!report.changes.length) return lines.join("\n");

  lines.push("", "| Change | Package location | Metadata | Review |", "| --- | --- | --- | --- |");
  for (const change of report.changes) {
    lines.push(`| ${change.kind} | ${escapeMarkdown(change.location)} | ${escapeMarkdown(changeDetails(change))} | ${escapeMarkdown(change.review.join(", ") || "—")} |`);
  }
  return lines.join("\n");
}

export function formatJson(report) {
  return JSON.stringify(report, null, 2);
}
