import { describe, expect, it } from "vitest";
import { openingView } from "./openingView";

describe("마인드맵을 처음 열 때의 자리", () => {
  it("다 보이면 줄이지 않고 마인드맵 전체를 가운데에 둔다", () => {
    const map = { left: 0, right: 400, top: -100, bottom: 100 };
    expect(openingView(map, 200, 1000, 600)).toEqual({ x: 300, y: 300, scale: 1 });
  });

  it("가지가 한쪽에만 있으면 루트가 그 반대쪽으로 옮겨 간다", () => {
    const map = { left: 0, right: 600, top: -100, bottom: 100 };
    const v = openingView(map, 200, 1000, 600);
    expect(v.x + map.left).toBe(1000 - (v.x + map.right));
    expect(v.x).toBeLessThan((1000 - 200) / 2);
  });

  it("한쪽으로 긴 마인드맵은 줄이지 않고 옮겨서 다 보이게 한다", () => {
    const map = { left: 0, right: 800, top: -100, bottom: 100 };
    const v = openingView(map, 200, 1000, 600);
    expect(v.scale).toBe(1);
    expect(v.x).toBe(100);
  });

  it("화면보다 넓으면 전체가 들어오게 줄인다", () => {
    const map = { left: -500, right: 700, top: -100, bottom: 100 };
    const v = openingView(map, 200, 1064, 600);
    expect(v.scale).toBeCloseTo(1000 / 1200);
    expect(v.x + map.left * v.scale).toBeCloseTo(32);
    expect(v.x + map.right * v.scale).toBeCloseTo(1032);
  });

  it("70%로도 다 안 보이는 큰 마인드맵은 줄이지 않고 루트를 가운데에 둔다", () => {
    const map = { left: -3000, right: 3000, top: -2000, bottom: 2000 };
    expect(openingView(map, 200, 1000, 600)).toEqual({ x: 400, y: 300, scale: 1 });
  });

  it("트리 칸이 접혀 있으면 루트만 가운데에 둔다", () => {
    const map = { left: -500, right: 700, top: -100, bottom: 100 };
    expect(openingView(map, 200, 0, 600).scale).toBe(1);
  });
});
