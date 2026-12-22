import { expect, it } from "vitest";
import { conflictCopies, conflictTitles, COPY_MARK, type ConflictRecord } from "./conflicts";
import * as tree from "./tree";
import type { Workspace } from "./workspace";

const para = (text: string) => [{ type: "paragraph", content: text }];

function account() {
  const doc = { ...tree.createTopic("학습 노트"), groupId: "g" };
  const empty = tree.createTopic("계획", "mindmap");
  const map = tree.addChild(empty, empty.rootId).topic;
  const w: Workspace = {
    topics: [doc, map],
    groups: [{ id: "g", name: "공부" }],
    activeId: doc.id,
  };
  return { w, doc, map };
}

it("따로 밀려난 문서는 문서 한 장짜리 사본으로 붙이고, 지금 노트는 바꾸지 않는다", () => {
  const { w, doc } = account();
  const record: ConflictRecord = {
    name: "conflict-1",
    at: 1,
    workspace: null,
    docs: { [doc.rootId]: para("밀려난 글") },
  };
  expect(conflictTitles(record, w)).toEqual(["학습 노트"]);
  const added = conflictCopies(record, w, { [doc.rootId]: para("지금 글") })!;
  expect(added.count).toBe(1);
  expect(added.workspace.topics.slice(0, 2)).toEqual(w.topics);
  const copy = added.workspace.topics[2];
  expect(copy.nodes[copy.rootId].title).toBe("학습 노트" + COPY_MARK);
  expect(tree.isSingle(copy)).toBe(true);
  expect(added.docs).toEqual({ [copy.rootId]: para("밀려난 글") });
  expect(added.workspace.activeId).toBe(copy.id);
});

it("밀려난 마인드맵은 달라진 것만 새 id로 통째로 베낀다", () => {
  const { w, doc, map } = account();
  const child = map.nodes[map.rootId].children[0];
  const lost = tree.renameNode(map, child, "예전 이름");
  const record: ConflictRecord = {
    name: "conflict-2",
    at: 1,
    workspace: { ...w, topics: [doc, { ...lost, groupId: "없어진 그룹" }] },
    docs: { [child]: para("항목 글") },
  };
  expect(conflictTitles(record, w)).toEqual(["계획"]);
  const added = conflictCopies(record, w, { [map.rootId]: para("중심 글") })!;
  expect(added.count).toBe(1);
  const copy = added.workspace.topics[2];
  expect(copy.id).not.toBe(map.id);
  expect(copy.groupId).toBeUndefined();
  expect(Object.keys(copy.nodes)).toHaveLength(2);
  expect(Object.keys(copy.nodes).some((id) => map.nodes[id])).toBe(false);
  const root = copy.nodes[copy.rootId];
  expect(root.title).toBe("계획" + COPY_MARK);
  const kid = copy.nodes[root.children[0]];
  expect(kid.title).toBe("예전 이름");
  expect(kid.parent).toBe(copy.rootId);
  // 문서는 밀려난 것을 쓰고, 없으면 지금 계정의 것을 쓴다.
  expect(added.docs).toEqual({ [kid.id]: para("항목 글"), [copy.rootId]: para("중심 글") });
});

it("지금과 같은 마인드맵만 들었으면 붙일 것이 없다", () => {
  const { w } = account();
  const record: ConflictRecord = { name: "conflict-3", at: 1, workspace: w, docs: {} };
  expect(conflictTitles(record, w)).toEqual([]);
  expect(conflictCopies(record, w, {})).toBeNull();
});
