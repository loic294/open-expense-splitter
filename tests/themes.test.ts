import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { normalizeCustomTheme, parseCustomTheme } from "../server/src/app/utils/themes";

const exportedTheme = readFileSync(new URL("./fixtures/daisyui-theme.css", import.meta.url), "utf8");

test("the exact DaisyUI generator export accepts its quoted color-scheme", () => {
  const variables = parseCustomTheme(exportedTheme);
  assert.equal(variables["color-scheme"], "dark");
  assert.equal(variables["--color-primary"], "oklch(54% 0.245 262.881)");
  assert.equal(variables["--radius-field"], "2rem");
});

test("paste cleanup preserves the exported palette and removes unsupported CSS", () => {
  const input = `@import "https://example.test/style.css";\n${exportedTheme.replace(
    "--depth: 0;", '--depth: 0;\n  --unsupported: url("https://example.test/image");\n  background: red;',
  )}\nbody { display: none; }`;
  const cleaned = normalizeCustomTheme(input);
  assert.deepEqual(parseCustomTheme(cleaned), parseCustomTheme(exportedTheme));
  assert.equal(normalizeCustomTheme(cleaned), cleaned);
  assert.doesNotMatch(cleaned, /@plugin|@import|name:|default:|prefersdark:|unsupported|background|body|https:/);
  assert.match(cleaned, /^color-scheme: dark;/);
  assert.throws(() => parseCustomTheme(input));
});

test("cleanup does not discard invalid supported values or merge different themes", () => {
  assert.throws(() => normalizeCustomTheme(exportedTheme.replace(
    "oklch(54% 0.245 262.881)", 'url("https://example.test/image")',
  )), /invalid theme declaration/);
  assert.throws(() => normalizeCustomTheme(`${exportedTheme}\n${exportedTheme}`), /one theme/);
  assert.throws(() => normalizeCustomTheme("body { color: red; }"), /theme variable block/);
});
