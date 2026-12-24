# Lockfile Sentry · Review npm lockfile changes offline

Did an upgrade enable an install script? Did the tarball URL or integrity value change while the version stayed the same? Compare two npm v2 or v3 lockfiles locally with Node.js 20+. The command reads JSON without installing dependencies or contacting a registry.

[简体中文](README.zh-CN.md)

## Try the included upgrade

```sh
node src/cli.js examples/before.package-lock.json examples/after.package-lock.json
```

The example removes `old-helper`, adds `new-helper` and upgrades `@example/runner`. Look for the line marked `!`. The runner now declares an install script. Its source and integrity value also changed. The command returns **1** because it found changes.

Run `npm run demo` for a machine-checkable walkthrough. It executes the real CLI, verifies exit code `1`, asserts the exact three-change summary and review reasons, then prints a compact JSON evidence record. The test suite runs the same walkthrough.

[Before](examples/before.package-lock.json) · [After](examples/after.package-lock.json) · [Diff engine](src/diff.js) · [Regression tests](tests/diff.test.js)

## Compare with the last commit

From a checkout with an edited `package-lock.json`, pipe the committed version into the CLI. You can use `-` for either side, once. Both sides have the same 10 MiB limit and UTF-8 checks. File inputs are read from one open handle and rechecked afterward; replacing or changing a lockfile during the read fails the comparison.

```sh
git show HEAD:package-lock.json | lockfile-sentry - package-lock.json --format markdown
```

Install the command with `npm link` in the Lockfile Sentry checkout first. The JSON report identifies the piped input as `-`.

## Use it in CI

To save the full diff but only stop for flagged changes, run

```sh
node src/cli.js before.json after.json --fail-on-review --format markdown > review.md
```

| Exit | Default | With `--fail-on-review` |
| --- | --- | --- |
| 0 | No metadata changes | No review reasons |
| 1 | Any metadata change | At least one review reason |
| 2 | Invalid arguments or input | Invalid arguments or input |

Use `--format json` to process the report in a script. The default is `text`. After `npm link`, you can use `lockfile-sentry` in place of `node src/cli.js`.

Plain-text output renders control characters in package locations as visible `\uNNNN` text. JSON keeps the exact location string, and Markdown applies its own escaping for table output.

## What it compares

Package identity is the exact key from the lockfile's `packages` object. Lockfile Sentry does not derive a name from that key, normalize it, change its case, or merge nested locations.

For every non-root package location, it compares these documented fields in this exact order:

```text
version, resolved, integrity, hasInstallScript, dev, optional, link, bin, license
```

Reports use three change kinds: `added`, `removed`, and `changed`. A change also gets explicit review reasons when:

- `hasInstallScript` becomes `true`: `install-script-enabled`
- `resolved` changes at the same package location: `resolved-changed`
- `integrity` changes at the same package location: `integrity-changed`

A missing field and a field explicitly set to `false` remain distinct. The JSON report represents each changed field as `{ "present": false }` or `{ "present": true, "value": ... }`.

## Accepted input

- npm `package-lock.json` with numeric `lockfileVersion` `2` or `3`
- a top-level `packages` object
- UTF-8 JSON, with or without a byte-order mark
- files no larger than 10,485,760 bytes

Compared metadata must not contain a number outside JavaScript's finite range. JSON number tokens such as `1e999` are rejected because a JSON report would otherwise serialize the parsed value as `null` and misrepresent the lockfile.

Version 1, an absent or unknown version, missing `packages`, malformed descriptors, invalid JSON, directories, and two paths resolving to the same file are rejected with exit code `2`. The root project entry at key `""` is intentionally excluded because this tool reviews installed dependency locations.

## JSON contract

JSON output has `schemaVersion: 1` and the following shape for two unchanged dependencies:

```json
{
  "schemaVersion": 1,
  "before": {
    "file": "before.json",
    "lockfileVersion": 2,
    "packageCount": 2
  },
  "after": {
    "file": "after.json",
    "lockfileVersion": 3,
    "packageCount": 2
  },
  "summary": {
    "added": 0,
    "removed": 0,
    "changed": 0,
    "reviewRequired": 0,
    "total": 0
  },
  "changes": []
}
```

Each change contains `kind`, the unmodified `location`, filtered `before` and `after` metadata, exact `fields` transitions, and a `review` array. Changes are sorted by the raw location key.

## Development

```sh
node --test
```

The tests cover v2 and v3, scoped and nested locations, a UTF-8 byte-order mark, field absence versus `false`, added/removed/changed entries, stable JSON, Markdown escaping, invalid input, the size limit, Unicode paths, exit codes, and identical-path rejection. Continuous integration runs the same suite on Windows and Linux with Node.js 20 and 24.

## Non-goals

Version 0.1 does not query vulnerability databases or package registries, calculate a risk score, interpret semantic-version importance, parse npm lockfile v1, support other package managers, inspect package contents, or decide whether a change is safe. It provides evidence for a human review.

## License

[MIT](LICENSE)


---

[Project index](https://github.com/7w0nder5)　·　[CI runs](https://github.com/7w0nder5/03-lockfile-sentry/actions)
