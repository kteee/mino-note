import { docHasContent, type Topic } from "./tree";
import type { Notes } from "./sample";
import type { Workspace } from "./workspace";

/** 주제에서 사람이 고친 내용만 모은 글자. 접기·선택·저절로 정한 색처럼 보는 방식은 뺀다. */
function fingerprint(topic: Topic, docs: Notes["docs"]): string {
  const read = (id: string): unknown => {
    const n = topic.nodes[id];
    return [
      n.title,
      n.side ?? "right",
      n.paint ?? null,
      n.width ?? null,
      n.status ?? null,
      n.priority ?? null,
      Boolean(n.doc),
      docHasContent(docs[id]) ? docs[id] : null,
      n.children.map(read),
    ];
  };
  return JSON.stringify(read(topic.rootId));
}

/** 이름도 하위 항목도 글도 없는 주제 */
function isEmpty(topic: Topic, docs: Notes["docs"]): boolean {
  return (
    Object.keys(topic.nodes).length === 1 &&
    !topic.nodes[topic.rootId].title &&
    !docHasContent(docs[topic.rootId])
  );
}

/**
 * 로그인 없이 쓴 노트를 계정 노트에 더한다. 계정 노트는 하나도 바꾸지 않고 뒤에 붙인다.
 * 손대지 않은 예시, 비어 있는 주제, 이미 옮긴 주제는 뺀다. 옮길 게 없으면 null.
 * only를 주면 그 가운데 고른 주제만 더한다.
 */
export function addGuestNotes(
  account: Workspace | undefined,
  guest: Notes,
  seed: Notes | undefined,
  only?: ReadonlySet<string>,
): (Notes & { count: number }) | null {
  const untouched = new Map(
    seed?.workspace.topics.map((t) => [t.id, fingerprint(t, seed.docs)] as const),
  );
  const known = new Set(account?.topics.map((t) => t.id));
  const topics = guest.workspace.topics.filter(
    (t) =>
      !known.has(t.id) &&
      (!only || only.has(t.id)) &&
      !isEmpty(t, guest.docs) &&
      untouched.get(t.id) !== fingerprint(t, guest.docs),
  );
  if (!topics.length) return null;

  const docs: Notes["docs"] = {};
  for (const t of topics) {
    for (const id of Object.keys(t.nodes)) if (guest.docs[id]) docs[id] = guest.docs[id];
  }
  const used = new Set(topics.map((t) => t.groupId));
  const groups = guest.workspace.groups.filter(
    (g) => used.has(g.id) && !account?.groups.some((x) => x.id === g.id),
  );
  const active = topics.find((t) => t.id === guest.workspace.activeId) ?? topics[0];
  return {
    workspace: {
      ...(account ?? { docsMarked: true }),
      topics: [...(account?.topics ?? []), ...topics],
      groups: [...(account?.groups ?? []), ...groups],
      activeId: active.id,
    },
    docs,
    count: topics.length,
  };
}
