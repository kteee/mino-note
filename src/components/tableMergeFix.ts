import type { BlockNoteEditor } from "@blocknote/core";
import { TableHandlesExtension } from "@blocknote/core/extensions";
import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { CellSelection, deleteColumn, mergeCells, selectedRect, type TableRect } from "@tiptap/pm/tables";

/*
 * BlockNote는 표에 빈 행을 허용하지 않는다. 그래서 위아래로 합치거나 열을 지워서 어떤 행의 칸이
 * 전부 없어지면, 기본 기능이 그 자리에 빈 칸을 끼워 넣고 그게 표 오른쪽 끝에 지울 수 없는 열처럼 생긴다.
 * 여기서는 표를 통째로 새로 만들어서, 텅 빈 행은 지우고 그 행을 덮던 칸의 rowspan을 줄인다.
 */

type Dispatch = (tr: Transaction) => void;

/**
 * 표의 칸마다 edit을 불러 새 표를 만든다. edit이 null을 주면 그 칸을 뺀다.
 * 그러고 나서 텅 빈 행을 지운다. 새 표에서 keep 칸이 있는 위치를 함께 돌려준다.
 */
function rebuild(rect: TableRect, edit: (cell: PMNode, pos: number) => PMNode | null, keep?: PMNode) {
  const { table } = rect;
  const rows: PMNode[][] = [];
  let rowStart = 0;
  table.forEach((row) => {
    const cells: PMNode[] = [];
    row.forEach((cell, off) => {
      const next = edit(cell, rowStart + 1 + off);
      if (next) cells.push(next);
    });
    rows.push(cells);
    rowStart += row.nodeSize;
  });

  const empty = rows.map((cells) => cells.length === 0);
  if (empty.every(Boolean)) return null;
  const rowNodes: PMNode[] = [];
  let keepPos = -1;
  let pos = 0;
  rows.forEach((cells, i) => {
    if (empty[i]) return;
    let cellPos = pos + 1;
    const fixed = cells.map((cell) => {
      const span: number = cell.attrs.rowspan ?? 1;
      let gone = 0;
      for (let r = i + 1; r < i + span && r < rows.length; r++) if (empty[r]) gone++;
      const out = gone ? cell.type.create({ ...cell.attrs, rowspan: span - gone }, cell.content, cell.marks) : cell;
      if (cell === keep) keepPos = cellPos;
      cellPos += out.nodeSize;
      return out;
    });
    const row = table.child(i).type.create(table.child(i).attrs, fixed);
    rowNodes.push(row);
    pos += row.nodeSize;
  });
  return { table: table.type.create(table.attrs, rowNodes), keepPos };
}

function replaceTable(state: EditorState, rect: TableRect, next: PMNode) {
  const tablePos = rect.tableStart - 1;
  return state.tr.replaceWith(tablePos, tablePos + rect.table.nodeSize, next);
}

function isEmptyCell(cell: PMNode) {
  let empty = true;
  cell.descendants((n) => {
    if (n.isText || n.isAtom) empty = false;
    return empty;
  });
  return empty;
}

/** 선택한 칸들을 하나로 합친다. */
export function mergeCellsSafely(state: EditorState, dispatch?: Dispatch) {
  // 합칠 수 있는지(칸 선택인지, 직사각형인지)는 원래 기능으로 확인한다.
  if (!mergeCells(state)) return false;
  if (!dispatch) return true;
  const rect = selectedRect(state);
  const { map, table, left, top, right, bottom } = rect;
  const picked = map.cellsInRect(rect);
  const inside = new Set(picked);
  const firstPos = map.map[top * map.width + left];
  const first = table.nodeAt(firstPos)!;

  let content = Fragment.empty;
  for (const pos of picked) {
    const cell = table.nodeAt(pos)!;
    if (!isEmptyCell(cell)) content = content.append(cell.content);
  }
  if (content.size === 0) content = first.content;

  // 합친 칸 너비: 맨 윗줄 칸들이 모두 너비를 갖고 있을 때만 이어 붙인다.
  let colwidth: number[] | null = [];
  for (let col = left; col < right && colwidth; col++) {
    const pos = map.map[top * map.width + col];
    const w = table.nodeAt(pos)?.attrs.colwidth?.[col - map.colCount(pos)];
    if (w) colwidth.push(w);
    else colwidth = null;
  }
  const merged = first.type.create(
    { ...first.attrs, colspan: right - left, rowspan: bottom - top, colwidth },
    content,
  );

  const built = rebuild(rect, (cell, pos) => (pos === firstPos ? merged : inside.has(pos) ? null : cell), merged);
  if (!built) return false;
  const tr = replaceTable(state, rect, built.table);
  // 합친 칸을 선택한 채로 둔다(원래 기능과 같게).
  if (built.keepPos >= 0) tr.setSelection(CellSelection.create(tr.doc, rect.tableStart + built.keepPos));
  dispatch(tr);
  return true;
}

/** 선택한 칸이 걸친 열을 지운다. 여러 열에 걸친 칸은 지우지 않고 좁힌다. */
export function deleteColumnSafely(state: EditorState, dispatch?: Dispatch) {
  if (!deleteColumn(state)) return false;
  if (!dispatch) return true;
  const rect = selectedRect(state);
  const { map, left, right } = rect;
  if (right - left >= map.width) return false;
  const built = rebuild(rect, (cell, pos) => {
    const c = map.findCell(pos);
    const from = Math.max(c.left, left);
    const to = Math.min(c.right, right);
    if (to <= from) return cell;
    const span = c.right - c.left - (to - from);
    if (span <= 0) return null;
    const colwidth = cell.attrs.colwidth
      ? (cell.attrs.colwidth as number[]).filter((_, i) => i + c.left < from || i + c.left >= to)
      : null;
    return cell.type.create({ ...cell.attrs, colspan: span, colwidth }, cell.content, cell.marks);
  });
  if (!built) return false;
  dispatch(replaceTable(state, rect, built.table));
  return true;
}

/** 서식 도구 모음의 '셀 병합'과 표 열 메뉴의 '삭제'가 위 함수를 쓰게 바꾼다. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function installMergeFix(editor: BlockNoteEditor<any, any, any>) {
  type Handles = {
    patched?: boolean;
    mergeCells: (...a: unknown[]) => unknown;
    removeRowOrColumn: (index: number, direction: "row" | "column") => unknown;
    setCellSelection: (state: EditorState, cell: { row: number; col: number }) => EditorState;
  };
  const ext = editor.getExtension(TableHandlesExtension) as unknown as Handles | undefined;
  if (!ext?.mergeCells || ext.patched) return;
  const merge = ext.mergeCells.bind(ext);
  const remove = ext.removeRowOrColumn.bind(ext);
  ext.mergeCells = (...args: unknown[]) =>
    args[0] ? merge(...args) : editor.exec((state, dispatch) => mergeCellsSafely(state, dispatch));
  ext.removeRowOrColumn = (index, direction) =>
    direction === "column"
      ? editor.exec((state, dispatch) => deleteColumnSafely(ext.setCellSelection(state, { row: 0, col: index }), dispatch))
      : remove(index, direction);
  ext.patched = true;
}
