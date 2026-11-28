import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTags, serializeTags } from "../client/src/utils/tags";
import { parseTags as parseServerTags } from "../server/src/app/utils/tags";
import {
  emptyMapping,
  parseCsvContent,
  sanitizeMappedRows,
  toMappedRows,
} from "../client/src/utils/csvImport";

for (const [name, parse] of [
  ["client", parseTags],
  ["server", parseServerTags],
] as const) {
  test(`${name}: quotes preserve commas and are removed from tag labels`, () => {
    assert.deepEqual(parse('"Paris, Amsterdam", London'), ["Paris, Amsterdam", "London"]);
    assert.deepEqual(parse('  "Paris, Amsterdam" , "London", , "" '), ["Paris, Amsterdam", "London"]);
    assert.deepEqual(parse('"He said ""hello"", then left", Travel'), ['He said "hello", then left', "Travel"]);
    assert.deepEqual(parse("Paris, Amsterdam, London"), ["Paris", "Amsterdam", "London"]);
  });
}

test("saving additions and removals preserves quoted tag boundaries", () => {
  const tags = ['Paris, Amsterdam', 'He said "hello"', "London"];
  assert.deepEqual(parseTags(serializeTags(tags)), tags);
  const remaining = parseTags(serializeTags(tags)).filter((tag) => tag !== "London");
  assert.deepEqual(parseServerTags(serializeTags(remaining)), tags.slice(0, 2));
});

test("CSV decoding and multiple tag mappings preserve quoted tags through import", () => {
  const parsed = parseCsvContent('Amount,Tags,Extra tags\n12.50,"""Paris, Amsterdam"", London",Travel\n');
  const rows = sanitizeMappedRows(toMappedRows(parsed, {
    ...emptyMapping(),
    amount: "Amount",
    tags: ["Tags", "Extra tags"],
  }));
  assert.equal(rows.length, 1);
  assert.deepEqual(parseTags(rows[0].tags), ["Paris, Amsterdam", "London", "Travel"]);
  assert.deepEqual(parseServerTags(rows[0].tags), ["Paris, Amsterdam", "London", "Travel"]);
});
