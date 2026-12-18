import { describe, expect, it } from "vitest";
import { addGuestNotes } from "./guestNotes";
import { createGuide, type Notes } from "./sample";
import * as tree from "./tree";
import type { Workspace } from "./workspace";

const para = (text: string) => [
  { type: "paragraph", content: [{ type: "text", text, styles: {} }] },
];

/** 처음 넣어 주는 노트가 여러 개인 경우까지 보려고, 사용법 뒤에 시험용 주제 둘을 더한다. */
function createSample(): Notes {
  const seed = createGuide();
  const group = { id: crypto.randomUUID(), name: "예시" };
  const extra = ["제주도 여행 계획", "레시피"].map((title) => {
    const topic = tree.createTopic(title, "mindmap");
    return { ...tree.addChild(topic, topic.rootId).topic, groupId: group.id };
  });
  return {
    ...seed,
    workspace: {
      ...seed.workspace,
      topics: [...seed.workspace.topics, ...extra],
      groups: [group],
    },
  };
}

function account(): Workspace {
  const t = tree.createTopic("내 노트");
  return { topics: [t], groups: [], activeId: t.id };
}

describe("로그인 전에 쓴 노트 옮기기", () => {
  it("손대지 않은 예시는 옮기지 않는다", () => {
    const seed = createSample();
    const [guide, trip, recipe] = seed.workspace.topics;
    const branch = trip.nodes[trip.rootId].children[0];
    // 접고, 고르고, 색이 저절로 정해진 건 고친 게 아니다.
    const looked = tree.selectNode(
      tree.toggleCollapsed(tree.assignBranchColors(trip), branch),
      branch,
    );
    const guest = {
      ...seed,
      workspace: { ...seed.workspace, topics: [guide, looked, recipe] },
    };
    expect(addGuestNotes(account(), guest, seed)).toBeNull();
    expect(addGuestNotes(undefined, guest, seed)).toBeNull();
  });

  it("고친 주제와 새로 만든 주제만 계정 노트 뒤에 붙인다", () => {
    const seed = createSample();
    const [guide, trip, recipe] = seed.workspace.topics;
    const mine = { ...tree.createTopic("새로 쓴 것"), groupId: "g" };
    const guest = {
      workspace: {
        ...seed.workspace,
        topics: [tree.renameNode(trip, trip.rootId, "부산 여행"), guide, recipe, mine],
        groups: [
          ...seed.workspace.groups,
          { id: "g", name: "내 그룹" },
          { id: "x", name: "안 쓴 그룹" },
        ],
      },
      docs: { ...seed.docs, [mine.rootId]: para("본문") },
    };
    const a = account();
    const r = addGuestNotes(a, guest, seed)!;
    expect(r.count).toBe(2);
    expect(r.workspace.topics.map((t) => t.id)).toEqual([a.topics[0].id, trip.id, mine.id]);
    expect(r.workspace.topics[0]).toBe(a.topics[0]);
    expect(r.workspace.groups.map((g) => g.id)).toEqual([trip.groupId, "g"]);
    expect(r.workspace.activeId).toBe(trip.id);
    expect(r.docs[mine.rootId]).toEqual(para("본문"));
    expect(r.docs[guide.rootId]).toBeUndefined();
    // 두 번 옮겨도 겹치지 않는다.
    expect(addGuestNotes(r.workspace, guest, seed)).toBeNull();
  });

  it("문서만 고쳐도 옮기고, 빈 주제는 옮기지 않는다", () => {
    const seed = createSample();
    const [guide] = seed.workspace.topics;
    const guest = {
      workspace: {
        ...seed.workspace,
        topics: [...seed.workspace.topics, tree.createTopic("")],
      },
      docs: { ...seed.docs, [guide.rootId]: para("고침") },
    };
    const r = addGuestNotes(undefined, guest, seed)!;
    expect(r.workspace.topics.map((t) => t.id)).toEqual([guide.id]);
  });

  it("예시는 부를 때마다 id가 다르다", () => {
    expect(createSample().workspace.activeId).not.toBe(createSample().workspace.activeId);
  });
});
