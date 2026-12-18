// 표 칸 합치기·열 지우기가 빈 행 때문에 새 열을 만들지 않는지 확인한다.
// BlockNote처럼 행에 칸이 하나 이상 있어야 하는 표 스키마를 만들어 시험한다.
import { describe, expect, it } from "vitest";
import { Schema, type Node as PMNode } from "@tiptap/pm/model";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { CellSelection, TableMap, mergeCells, tableNodes } from "@tiptap/pm/tables";
import { deleteColumnSafely, mergeCellsSafely } from "./tableMergeFix";

const nodes = tableNodes({ tableGroup: "block", cellContent: "paragraph+", cellAttributes: {} });
nodes.table_row.content = "(table_cell | table_header)+";
const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { content: "text*", group: "block" },
    text: {},
    ...nodes,
  },
});

type Cell = string | { t: string; rs?: number; cs?: number };
function table(rows: Cell[][]) {
  const s = schema.nodes;
  return s.doc.create(
    null,
    s.table.create(
      null,
      rows.map((r) =>
        s.table_row.create(
          null,
          r.map((c) => {
            const { t, rs = 1, cs = 1 } = typeof c === "string" ? { t: c } : c;
            return s.table_cell.create({ rowspan: rs, colspan: cs }, s.paragraph.create(null, t ? schema.text(t) : null));
          }),
        ),
      ),
    ),
  );
}

/** 표를 [글자(rowspan x colspan)] 행 목록으로 */
function shape(doc: PMNode) {
  const out: string[][] = [];
  doc.firstChild!.forEach((row) => {
    const r: string[] = [];
    row.forEach((c) => r.push(`${c.textContent}${c.attrs.rowspan > 1 || c.attrs.colspan > 1 ? `(${c.attrs.rowspan}x${c.attrs.colspan})` : ""}`));
    out.push(r);
  });
  return out;
}

function cellPos(doc: PMNode, text: string) {
  let found = -1;
  doc.descendants((n, p) => {
    if (found < 0 && n.type.spec.tableRole === "cell" && n.textContent === text) found = p;
    return found < 0;
  });
  return found;
}

function run(doc: PMNode, from: string, to: string, cmd: typeof mergeCellsSafely) {
  let state = EditorState.create({ doc });
  state = state.apply(state.tr.setSelection(CellSelection.create(state.doc, cellPos(doc, from), cellPos(doc, to))));
  let next: Transaction | null = null;
  expect(cmd(state, (tr) => (next = tr))).toBe(true);
  const out = (next as Transaction | null)!.doc;
  out.check();
  TableMap.get(out.firstChild!); // 표 구조가 깨지면 여기서 문제가 드러난다
  return out;
}

const width = (doc: PMNode) => TableMap.get(doc.firstChild!).width;

describe("표 칸 합치기", () => {
  it("옆으로 합치기", () => {
    const out = run(table([["a", "b", "c"], ["d", "e", "f"]]), "a", "b", mergeCellsSafely);
    expect(shape(out)).toEqual([["ab(1x2)", "c"], ["d", "e", "f"]]);
  });

  it("위아래로 합쳐도 다른 칸이 남는 행은 그대로", () => {
    const out = run(table([["a", "b"], ["c", "d"]]), "a", "c", mergeCellsSafely);
    expect(shape(out)).toEqual([["ac(2x1)", "b"], ["d"]]);
  });

  it("마지막 열까지 위아래로 합치면 빈 행을 지우고 새 열을 만들지 않는다", () => {
    let doc = table([["h1", "h2"], ["a1", "b1"], ["a2", "b2"], ["e", "f"]]);
    doc = run(doc, "a1", "a2", mergeCellsSafely);
    doc = run(doc, "b1", "b2", mergeCellsSafely);
    expect(width(doc)).toBe(2);
    expect(shape(doc)).toEqual([["h1", "h2"], ["a1a2", "b1b2"], ["e", "f"]]);
  });

  it("원래 기능은 이때 열을 하나 더 만든다(고치기 전 문제)", () => {
    let state = EditorState.create({ doc: table([["h", "i"], [{ t: "a1", rs: 2 }, "b1"], ["b2"]]) });
    state = state.apply(state.tr.setSelection(CellSelection.create(state.doc, cellPos(state.doc, "b1"), cellPos(state.doc, "b2"))));
    let after: PMNode | null = null;
    mergeCells(state, (tr) => (after = tr.doc));
    expect(TableMap.get((after as PMNode | null)!.firstChild!).width).toBe(3);
  });
});

describe("열 지우기", () => {
  it("다른 열이 위아래로 합쳐진 표에서 마지막 열을 지우면 행이 합쳐진다(네 표 모양)", () => {
    const doc = table([
      ["s", "t", "x"],
      [{ t: "1", rs: 2 }, { t: "a", rs: 2 }, "p"],
      ["q"],
      [{ t: "2", rs: 2 }, { t: "b", rs: 2 }, "r"],
      ["w"],
    ]);
    const out = run(doc, "x", "x", deleteColumnSafely);
    expect(width(out)).toBe(2);
    expect(shape(out)).toEqual([["s", "t"], ["1", "a"], ["2", "b"]]);
  });

  it("여러 열에 걸친 칸은 좁힌다", () => {
    const out = run(table([[{ t: "ab", cs: 2 }, "c"], ["d", "e", "f"]]), "e", "e", deleteColumnSafely);
    expect(shape(out)).toEqual([["ab", "c"], ["d", "f"]]);
  });
});
