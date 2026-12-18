/**
 * 사이드바에서 끌어 옮기는 동안 나머지 줄이 비켜서는 자리를 계산한다.
 * 끌기 시작할 때 잰 높이만으로 계산하므로, 줄이 움직이는 중이어도 자리 판단이 흔들리지 않는다.
 */
export interface DragSection {
  id: string;
  /** 윗칸과의 간격 */
  gap: number;
  /** 머리줄 높이. 머리줄이 없으면 0 */
  head: number;
  rows: { id: string; height: number }[];
  /** 안에 아무것도 없을 때 '비어 있음'이 차지하는 높이 */
  empty: number;
  collapsed: boolean;
}

export const headKey = (id: string) => `head:${id}`;
export const rowKey = (id: string) => `row:${id}`;
export const emptyKey = (id: string) => `empty:${id}`;

const bodyHeight = (s: DragSection) =>
  s.collapsed ? 0 : s.rows.length > 0 ? s.rows.reduce((sum, r) => sum + r.height, 0) : s.empty;

/** 줄마다 놓일 세로 위치 */
export function layoutTops(sections: DragSection[], start = 0): Map<string, number> {
  const tops = new Map<string, number>();
  let y = start;
  for (const s of sections) {
    y += s.gap;
    tops.set(headKey(s.id), y);
    tops.set(emptyKey(s.id), y + s.head);
    let rowY = y + s.head;
    for (const r of s.rows) {
      tops.set(rowKey(r.id), rowY);
      rowY += r.height;
    }
    y += s.head + bodyHeight(s);
  }
  return tops;
}

/** 주제를 sectionId 칸의 index번째(자기를 뺀 순서)로 옮긴다. */
export function placeRow(
  sections: DragSection[],
  rowId: string,
  sectionId: string,
  index: number,
): DragSection[] {
  const row = sections.flatMap((s) => s.rows).find((r) => r.id === rowId);
  if (!row) return sections;
  return sections.map((s) => {
    const rows = s.rows.filter((r) => r.id !== rowId);
    if (s.id === sectionId) rows.splice(index, 0, row);
    return { ...s, rows };
  });
}

export type RowHit =
  | { kind: "place"; sectionId: string; index: number }
  /** 접힌 그룹 위. 줄을 움직이지 않고 그 그룹에 넣는다. */
  | { kind: "into"; sectionId: string };

/** y 위치에 주제를 놓으면 들어갈 자리. null이면 지금 자리를 그대로 둔다. */
export function hitRow(
  sections: DragSection[],
  rowId: string,
  y: number,
  start = 0,
): RowHit | null {
  let top = start;
  for (const s of sections) {
    top += s.gap;
    if (y < top) return null;
    if (y < top + s.head) {
      return s.collapsed
        ? { kind: "into", sectionId: s.id }
        : { kind: "place", sectionId: s.id, index: 0 };
    }
    let rowTop = top + s.head;
    if (!s.collapsed) {
      let index = 0;
      for (const r of s.rows) {
        if (y < rowTop + r.height) {
          if (r.id === rowId) return null;
          const after = y >= rowTop + r.height / 2;
          return { kind: "place", sectionId: s.id, index: after ? index + 1 : index };
        }
        rowTop += r.height;
        if (r.id !== rowId) index++;
      }
      if (s.rows.length === 0 && y < rowTop + s.empty)
        return { kind: "place", sectionId: s.id, index: 0 };
    }
    top += s.head + bodyHeight(s);
  }
  return null;
}

/** y 위치에 맞춰 칸(그룹)을 옮긴 순서. 바뀔 게 없으면 받은 그대로 돌려준다. */
export function dragSection(
  sections: DragSection[],
  id: string,
  y: number,
  start = 0,
): DragSection[] {
  let top = start;
  for (const s of sections) {
    top += s.gap;
    const height = s.head + bodyHeight(s);
    if (y < top) return sections;
    if (y < top + height) {
      if (s.id === id) return sections;
      const moved = sections.find((x) => x.id === id);
      if (!moved) return sections;
      const rest = sections.filter((x) => x.id !== id);
      const at = rest.indexOf(s) + (y >= top + height / 2 ? 1 : 0);
      return [...rest.slice(0, at), moved, ...rest.slice(at)];
    }
    top += height;
  }
  return sections;
}
