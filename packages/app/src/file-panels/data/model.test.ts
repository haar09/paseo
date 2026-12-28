import { describe, expect, it } from "vitest";
import { parseData, visibleNodes, tableRows } from "./model";

describe("delimited previews", () => {
  it("preserves quoted delimiters, newlines, escaped quotes and trailing empty fields", () => {
    expect(parseData('\uFEFFname,note,other\r\n"Lee, S.","a""b\nc",\r\n', "csv")).toEqual({
      kind: "table",
      columns: ["name", "note", "other"],
      rows: [["Lee, S.", 'a"b\nc', ""]],
    });
  });
});

it("sorts filtered TSV rows numerically without reordering the source", () => {
  const table = parseData("name\tscore\nA\t10\nb\t5\na\t2", "tsv");
  if (table.kind !== "table") throw new Error(table.kind);
  expect(tableRows({ table, query: "A", sort: { column: 1, descending: false } })).toEqual([
    ["a", "2"],
    ["A", "10"],
  ]);
  expect(table.rows[0]).toEqual(["A", "10"]);
});

describe("JSON preview", () => {
  it("finds values in collapsed branches and keeps their ancestors and exact numeric tokens", () => {
    const tree = parseData('{"items":[{"id":9007199254740993}],"other":true}', "json");
    if (tree.kind !== "tree") throw new Error(tree.kind);
    const expanded = new Set([0]);
    expect(visibleNodes({ tree, query: "", expanded }).map((node) => node.label)).toEqual([
      "$",
      '"items"',
      '"other"',
    ]);
    const results = visibleNodes({ tree, query: "9007199254740993", expanded });
    expect(results.map((node) => node.label)).toEqual(["$", '"items"', "0", '"id"']);
    expect(results[3].value).toBe("9007199254740993");
  });
});

it.each([
  ["json", '{"broken":', "invalid"],
  ["csv", 'a\n"unclosed', "invalid"],
  ["csv", 'a\n"bad"x', "invalid"],
  ["tsv", "", "empty"],
  ["json", "[]".repeat(1024 * 512 + 1), "limit"],
  ["json", "[".repeat(65) + "0" + "]".repeat(65), "limit"],
  ["csv", "x,".repeat(64), "limit"],
  ["tsv", "x\n".repeat(10001), "limit"],
])("guards malformed, empty and oversized files (%s, case %#)", (format, source, kind) => {
  expect(parseData(source, format)).toEqual({ kind });
});

it("keeps duplicate JSON keys, escaped punctuation and array indices intact", () => {
  const tree = parseData('{"text" : "a: [b]","text": [null,-4.2e-8,"123"]}', "json");
  if (tree.kind !== "tree") throw new Error(tree.kind);
  const expanded = new Set([0, 2]);
  expect(
    visibleNodes({ tree, expanded, query: "" }).map(({ label, value }) => [label, value]),
  ).toEqual([
    ["$", "{}"],
    ['"text"', '"a: [b]"'],
    ['"text"', "[]"],
    ["0", "null"],
    ["1", "-4.2e-8"],
    ["2", '"123"'],
  ]);
  expect(visibleNodes({ tree, expanded, query: "unknown" })).toEqual([]);
});
