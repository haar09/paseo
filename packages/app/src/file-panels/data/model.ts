export interface Table {
  kind: "table";
  columns: string[];
  rows: string[][];
}

type PreviewError = { kind: "invalid" } | { kind: "limit" } | { kind: "empty" };

// Source remains available for oversized documents. Bound both input and the number
// of items a very dense document can allocate before the first row is shown.
const MAX_LENGTH = 1024 * 1024;
const MAX_FIELD_LENGTH = 16_384;
const MAX_COLUMNS = 64;
const MAX_ROWS = 10_000;
const MAX_CELLS = 50_000;

export function parseData(text: string, extension: string) {
  if (text.length > MAX_LENGTH) return { kind: "limit" } as const;
  const source = text.replace(/^\uFEFF/, "");
  if (!source) return { kind: "empty" } as const;
  if (extension === "json") return parseTree(source);
  return parseTable(source, extension === "tsv" ? "\t" : ",");
}

function closingQuote(text: string, start: number) {
  let index = start;
  while (index < text.length) {
    if (text[index] !== '"') index++;
    else if (text[index + 1] === '"') index += 2;
    else break;
  }
  return index;
}

function parseTable(text: string, delimiter: string): Table | PreviewError {
  const records: string[][] = [];
  let record: string[] = [];
  let width = 0;
  let cells = 0;
  let position = 0;
  while (position <= text.length) {
    if (record.length === MAX_COLUMNS || ++cells > MAX_CELLS) return { kind: "limit" };
    let field: string;
    if (text[position] === '"') {
      const start = ++position;
      position = closingQuote(text, start);
      if (position === text.length) return { kind: "invalid" };
      field = text.slice(start, position).replace(/""/g, '"');
      position++;
    } else {
      const start = position;
      while (
        position < text.length &&
        text[position] !== delimiter &&
        text[position] !== "\r" &&
        text[position] !== "\n"
      ) {
        if (text[position] === '"') return { kind: "invalid" };
        position++;
      }
      field = text.slice(start, position);
    }
    if (field.length > MAX_FIELD_LENGTH) return { kind: "limit" };
    record.push(field);
    if (text[position] === delimiter) {
      position++;
      continue;
    }
    if (position < text.length && !/[\r\n]/.test(text[position])) return { kind: "invalid" };
    records.push(record);
    if (records.length > MAX_ROWS) return { kind: "limit" };
    width = Math.max(width, record.length);
    record = [];
    position += text[position] === "\r" && text[position + 1] === "\n" ? 2 : 1;
    if (position >= text.length) break;
  }
  const [columns, ...rows] = records;
  while (columns.length < width) columns.push("");
  return { kind: "table", columns, rows };
}

export interface Sort {
  column: number;
  descending: boolean;
}

interface TableView {
  table: Table;
  query: string;
  sort: Sort | null;
}

export function tableRows({ table, query, sort }: TableView) {
  const match = query.trim().toLowerCase();
  const rows = table.rows.filter(
    (row) => !match || row.some((field) => field.toLowerCase().includes(match)),
  );
  if (sort) {
    const { column, descending } = sort;
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    rows.sort((a, b) => collator.compare(a[column] ?? "", b[column] ?? "") * (descending ? -1 : 1));
  }
  return rows;
}

export interface TreeNode {
  id: number;
  label: string;
  value: string;
  depth: number;
  children: TreeNode[];
}

export interface Tree {
  kind: "tree";
  roots: TreeNode[];
}

function parseTree(source: string): Tree | PreviewError {
  try {
    JSON.parse(source);
  } catch (error) {
    if (error instanceof SyntaxError) return { kind: "invalid" };
    if (error instanceof RangeError) return { kind: "limit" };
    throw error;
  }

  // Read validated tokens from the original text to retain large integers,
  // duplicate keys, and property order exactly as written.
  const roots: TreeNode[] = [];
  const parents: TreeNode[] = [];
  let key = "$";
  let id = 0;
  const tokens = /"(?:[^"\\]|\\.)*"(\s*:)?|[{}[\]]|[^,\s{}[\]"]+/g;
  for (const match of source.matchAll(tokens)) {
    const token = match[0];
    if (token.length > MAX_FIELD_LENGTH) return { kind: "limit" };
    if (match[1]) {
      key = token.slice(0, -match[1].length);
      continue;
    }
    if (token === "}" || token === "]") {
      parents.pop();
      continue;
    }
    if (id >= 20_000 || parents.length > 64) return { kind: "limit" };
    const parent = parents.at(-1);
    let value = token;
    if (token === "{") value = "{}";
    if (token === "[") value = "[]";
    const node: TreeNode = {
      id: id++,
      label: parent?.value === "[]" ? String(parent.children.length) : key,
      value,
      depth: parents.length,
      children: [],
    };
    (parent?.children ?? roots).push(node);
    if (token === "{" || token === "[") parents.push(node);
  }
  return { kind: "tree", roots };
}

interface TreeView {
  tree: Tree;
  expanded: ReadonlySet<number>;
  query: string;
}

export function visibleNodes({ tree, expanded, query }: TreeView) {
  const match = query.trim().toLowerCase();
  const rows: TreeNode[] = [];
  function visit(node: TreeNode) {
    const index = rows.length;
    rows.push(node);
    if (match || expanded.has(node.id)) node.children.forEach(visit);
    // Keep ancestors of a hit, even when they were collapsed before searching.
    if (
      match &&
      rows.length === index + 1 &&
      !node.label.toLowerCase().includes(match) &&
      !node.value.toLowerCase().includes(match)
    ) {
      rows.pop();
    }
  }
  tree.roots.forEach(visit);
  return rows;
}
