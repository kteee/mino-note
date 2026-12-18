import { describe, expect, it } from "vitest";
import { dragSection, hitRow, layoutTops, placeRow, rowKey, type DragSection } from "./dragLayout";

const section = (id: string, rows: string[], collapsed = false): DragSection => ({
  id,
  gap: 6,
  head: 28,
  rows: rows.map((r) => ({ id: r, height: 30 })),
  empty: 28,
  collapsed,
});
// g1: 머리 6~34, a 34~64, b 64~94, c 94~124 / g2: 머리 130~158, '비어 있음' 158~186
const base = () => [section("g1", ["a", "b", "c"]), section("g2", [])];
const ids = (s: DragSection[]) => s.map((x) => x.rows.map((r) => r.id).join(""));

const drag = (sections: DragSection[], id: string, y: number) => {
  const hit = hitRow(sections, id, y);
  return hit?.kind === "place" ? placeRow(sections, id, hit.sectionId, hit.index) : sections;
};

describe("사이드바 끌어 옮기기 자리", () => {
  it("다른 줄의 반을 넘어야 자리가 바뀐다", () => {
    expect(ids(drag(base(), "a", 70))).toEqual(["abc", ""]);
    expect(ids(drag(base(), "a", 85))).toEqual(["bac", ""]);
    expect(ids(drag(base(), "c", 40))).toEqual(["cab", ""]);
  });

  it("비켜 준 줄은 끌던 줄의 높이만큼 움직인다", () => {
    const tops = layoutTops(drag(base(), "a", 85));
    expect(tops.get(rowKey("b"))).toBe(34);
    expect(tops.get(rowKey("a"))).toBe(64);
    expect(tops.get(rowKey("c"))).toBe(94);
  });

  it("빈 그룹에 넣고, 마지막 하나를 빼도 그룹은 남는다", () => {
    expect(ids(drag(base(), "a", 170))).toEqual(["bc", "a"]);
    expect(ids(drag([section("g1", ["a"]), section("g2", ["b"])], "a", 90))).toEqual(["", "ab"]);
  });

  it("접힌 그룹 위에서는 줄을 움직이지 않고 넣을 그룹만 알려 준다", () => {
    const s = [section("g1", ["a", "b"]), section("g2", ["c"], true)];
    expect(hitRow(s, "a", 110)).toEqual({ kind: "into", sectionId: "g2" });
  });

  it("손을 멈추면 어디서든 자리가 흔들리지 않는다", () => {
    for (let y = 0; y < 220; y++) {
      for (const id of ["a", "b", "c"]) {
        const once = drag(base(), id, y);
        expect(ids(drag(once, id, y))).toEqual(ids(once));
      }
      const s = [section("g1", ["a", "b", "c"]), section("g2", []), section("g3", ["d"])];
      for (const id of ["g1", "g2", "g3"]) {
        const once = dragSection(s, id, y);
        expect(dragSection(once, id, y).map((x) => x.id)).toEqual(once.map((x) => x.id));
      }
    }
  });

  it("그룹을 통째로 옮긴다", () => {
    expect(dragSection(base(), "g1", 175).map((s) => s.id)).toEqual(["g2", "g1"]);
    expect(dragSection(base(), "g2", 20).map((s) => s.id)).toEqual(["g2", "g1"]);
  });
});
