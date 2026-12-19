#!/usr/bin/env node

import { realpathSync } from "node:fs";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { formatJson, formatMarkdown, formatText } from "./format.js";
import { compareLockfiles } from "./diff.js";
import { readPair } from "./lockfile.js";

export const VERSION = "0.1.0";

const HELP = `Lockfile Sentry ${VERSION}

Usage: lockfile-sentry <before-lockfile> <after-lockfile> [--format text|markdown|json] [--fail-on-review]

Use - for one lockfile to read it from standard input.
--fail-on-review  Exit 1 only for changes with review reasons. Keep the full report.

Exit codes: 0 no matching changes, 1 matching changes, 2 input or usage error.`;

export function parseArguments(arguments_) {
  const paths = [];
  let format = "text";
  let failOnReview = false;

  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];
    if (argument === "--help" || argument === "-h") return { help: true };
    if (argument === "--version" || argument === "-v") return { version: true };
    if (argument === "--fail-on-review") {
      failOnReview = true;
      continue;
    }
    if (argument === "--format") {
      format = arguments_[index + 1];
      index += 1;
      if (!format) throw new Error("--format requires text, markdown, or json.");
      continue;
    }
    if (argument.startsWith("--format=")) {
      format = argument.slice("--format=".length);
      continue;
    }
    if (argument !== "-" && argument.startsWith("-")) throw new Error(`unknown option ${JSON.stringify(argument)}.`);
    paths.push(argument);
  }

  if (!["text", "markdown", "json"].includes(format)) throw new Error(`unknown format ${JSON.stringify(format)}.`);
  if (paths.length !== 2) throw new Error("exactly two lockfile paths are required.");
  return { beforePath: paths[0], afterPath: paths[1], format, failOnReview };
}

export async function main(arguments_ = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(arguments_);
  } catch (error) {
    process.stderr.write(`lockfile-sentry: ${error.message}\n`);
    return 2;
  }

  if (options.help) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  if (options.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  try {
    const [before, after] = await readPair(options.beforePath, options.afterPath, process.stdin);
    const report = compareLockfiles(before, after);
    const output = options.format === "json"
      ? formatJson(report)
      : options.format === "markdown"
        ? formatMarkdown(report)
        : formatText(report);
    process.stdout.write(`${output}\n`);
    const count = options.failOnReview ? report.summary.reviewRequired : report.summary.total;
    return count > 0 ? 1 : 0;
  } catch (error) {
    process.stderr.write(`lockfile-sentry: ${error.message}\n`);
    return 2;
  }
}

const invokedPath = process.argv[1];
function isEntryPoint(path) {
  if (!path) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(path)).href;
  } catch {
    return false;
  }
}

if (isEntryPoint(invokedPath)) {
  process.exitCode = await main();
}
