import { describe, expect, it } from "vitest";
import { addChild, createTopic, type Topic } from "./tree";
import { outlineDrop } from "./outlineDrop";

/** 루트 > a > (a1, a2 > a2x), b */
function build() {
  let topic: Topic = createTopic("루트");
  const add = (parent: string) => {
    const added = addChild(topic, parent);
    topic = added.topic;
    return added.id;
  };
  const a = add(topic.rootId);
  const a1 = add(a);
  const a2 = add(a);
  const a2x = add(a2);
  const b = add(topic.rootId);
  return { topic, a, a1, a2, a2x, b };
}

describe("outlineDrop", () => {
  it("펼쳐진 항목의 바로 아래는 첫 하위 항목 자리다", () => {
    const { topic, a, a1, b } = build();
    expect(outlineDrop(topic, b, a, "after", 1)).toEqual({
      id: a1,
      place: "before",
      row: a1,
      depth: 2,
    });
  });

  it("묶음의 마지막 줄 아래에서는 포인터 위치만큼 윗단계로 빠져나온다", () => {
    const { topic, a, a2, a2x, b } = build();
    const at = (depth: number) => outlineDrop(topic, b, a2x, "after", depth);
    expect(at(9)).toEqual({ id: a2x, place: "after", row: a2x, depth: 3 });
    expect(at(2)).toEqual({ id: a2, place: "after", row: a2x, depth: 2 });
    expect(at(0)).toEqual({ id: a, place: "after", row: a2x, depth: 1 });
  });

  it("뒤에 형제가 남아 있으면 그 단계에서 멈춘다", () => {
    const { topic, a1, b } = build();
    expect(outlineDrop(topic, b, a1, "after", 1)).toMatchObject({ id: a1, depth: 2 });
  });

  it("자기 자신이나 자기 하위로는 옮기지 못한다", () => {
    const { topic, a, a1, a2x } = build();
    expect(outlineDrop(topic, a, a2x, "after", 1)).toBeNull();
    expect(outlineDrop(topic, a1, a1, "before", 2)).toBeNull();
    expect(outlineDrop(topic, a1, a, "after", 1)).toBeNull();
  });
});
