import { createTopic, type Topic, type TreeNode } from "./tree";
import type { Notes } from "./sample";
import type { Workspace } from "./workspace";

/** 두 기기에서 따로 고쳐서 밀려난 내용. 서버에 남겨 둔 것 하나. */
export interface ConflictRecord {
  name: string;
  /** 남긴 시각(ms) */
  at: number;
  /** 밀려난 마인드맵·그룹 전체. 문서만 밀려났으면 null */
  workspace: Workspace | null;
  /** 밀려난 문서. 항목 id별 */
  docs: Record<string, unknown[]>;
}

export const COPY_MARK = " (충돌 사본)";
const NO_TITLE = "제목 없음";

/** 주제에서 사람이 고친 내용만 모은 글자. 접기·선택처럼 보는 방식은 뺀다. */
function shape(topic: Topic): string {
  const read = (id: string): unknown => {
    const n = topic.nodes[id];
    return [
      n.title,
      n.side ?? "right",
      n.paint ?? null,
      n.status ?? null,
      n.priority ?? null,
      Boolean(n.doc),
      n.children.map(read),
    ];
  };
  return JSON.stringify(read(topic.rootId));
}

/** 밀려난 주제 가운데 지금 계정에 없거나 지금과 다른 것 */
function changedTopics(record: ConflictRecord, account: Workspace): Topic[] {
  const now = new Map(account.topics.map((t) => [t.id, shape(t)] as const));
  return (record.workspace?.topics ?? []).filter((t) => now.get(t.id) !== shape(t));
}

/** 주제에 묶이지 않고 따로 밀려난 문서의 항목 id */
function looseDocs(record: ConflictRecord, changed: Topic[]): string[] {
  const inside = new Set(changed.flatMap((t) => Object.keys(t.nodes)));
  return Object.keys(record.docs).filter((id) => !inside.has(id));
}

function titleOf(id: string, record: ConflictRecord, account: Workspace): string {
  for (const t of [...account.topics, ...(record.workspace?.topics ?? [])]) {
    if (t.nodes[id]) return t.nodes[id].title || NO_TITLE;
  }
  return NO_TITLE;
}

/** 기록에 든 것의 제목들. 목록에서 무엇이 들었는지 보여 주는 데 쓴다. */
export function conflictTitles(record: ConflictRecord, account: Workspace): string[] {
  const changed = changedTopics(record, account);
  return [
    ...changed.map((t) => t.nodes[t.rootId].title || NO_TITLE),
    ...looseDocs(record, changed).map((id) => titleOf(id, record, account)),
  ];
}

/** 주제를 새 id로 베낀다. 문서는 밀려난 것을 쓰고, 없으면 지금 계정의 것을 쓴다. */
function cloneTopic(
  topic: Topic,
  doc: (id: string) => unknown[] | undefined,
  groupId: string | undefined,
  docs: Notes["docs"],
): Topic {
  const ids = new Map(Object.keys(topic.nodes).map((id) => [id, crypto.randomUUID()] as const));
  const to = (id: string) => ids.get(id)!;
  const nodes: Record<string, TreeNode> = {};
  for (const [id, n] of Object.entries(topic.nodes)) {
    nodes[to(id)] = {
      ...n,
      id: to(id),
      parent: n.parent === null ? null : to(n.parent),
      children: n.children.map(to),
      title: id === topic.rootId ? (n.title || NO_TITLE) + COPY_MARK : n.title,
    };
    const blocks = doc(id);
    if (blocks) docs[to(id)] = blocks;
  }
  const rootId = to(topic.rootId);
  return { ...topic, id: crypto.randomUUID(), rootId, selectedId: rootId, groupId, nodes };
}

/**
 * 밀려난 내용을 지금 노트 뒤에 사본으로 붙인다. 지금 노트는 하나도 바꾸지 않는다.
 * 밀려난 마인드맵은 통째로 베끼고, 따로 밀려난 문서는 문서 한 장짜리 주제로 만든다.
 * 붙일 것이 없으면 null.
 */
export function conflictCopies(
  record: ConflictRecord,
  account: Workspace,
  accountDocs: Notes["docs"],
): (Notes & { count: number }) | null {
  const docs: Notes["docs"] = {};
  const changed = changedTopics(record, account);
  const groups = new Set(account.groups.map((g) => g.id));
  const copies = changed.map((t) =>
    cloneTopic(
      t,
      (id) => record.docs[id] ?? accountDocs[id],
      t.groupId && groups.has(t.groupId) ? t.groupId : undefined,
      docs,
    ),
  );
  for (const id of looseDocs(record, changed)) {
    const topic = createTopic(titleOf(id, record, account) + COPY_MARK, "doc");
    docs[topic.rootId] = record.docs[id];
    copies.push(topic);
  }
  if (!copies.length) return null;
  return {
    workspace: { ...account, topics: [...account.topics, ...copies], activeId: copies[0].id },
    docs,
    count: copies.length,
  };
}
