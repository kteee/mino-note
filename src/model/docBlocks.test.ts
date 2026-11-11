import { describe, expect, it } from "vitest";
import { capHeadingLevels } from "./docBlocks";

describe("제목 단계", () => {
  it("제목 5·6은 제목 4로 바꾸고 하위 블록도 살핀다", () => {
    const blocks = [
      { type: "heading", props: { level: 5 }, children: [] },
      {
        type: "paragraph",
        props: {},
        children: [{ type: "heading", props: { level: 6, textColor: "red" }, children: [] }],
      },
    ];
    const fixed = capHeadingLevels(blocks) as typeof blocks;
    expect(fixed[0].props.level).toBe(4);
    expect((fixed[1].children[0] as { props: { level: number; textColor: string } }).props).toEqual({
      level: 4,
      textColor: "red",
    });
  });

  it("바꿀 게 없으면 그대로 돌려준다", () => {
    const blocks = [{ type: "heading", props: { level: 2 }, children: [] }];
    expect(capHeadingLevels(blocks)).toBe(blocks);
  });
});
