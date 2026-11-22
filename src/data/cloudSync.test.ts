// 클라우드 저장을 켰을 때, 열 때마다 이 기기와 클라우드를 어떻게 맞추는지 확인한다.
// 노트가 사라지면 안 되는 부분이라 실제 Firestore 대신 메모리에 흉내 낸 클라우드로 시험한다.
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as tree from "../model/tree";
import type { Workspace } from "../model/workspace";

interface Stamped<T> {
  value: T;
  savedAt: number;
}

const fake = {
  workspace: null as Stamped<Workspace> | null,
  docs: {} as Record<string, Stamped<unknown[]>>,
  savedAt: 0,
  history: [] as { name: string; workspace: Workspace | null; docs: Record<string, unknown[]> }[],
  offline: false,
};

vi.mock("./firebase", () => ({ CLOUD: true }));
vi.mock("./cloud", () => ({
  fetchAll: async () => {
    if (fake.offline) throw new Error("unavailable");
    return structuredClone({ workspace: fake.workspace, docs: fake.docs, savedAt: fake.savedAt });
  },
  fetchSavedAt: async () => fake.savedAt,
  putWorkspace: async (value: Workspace, savedAt: number) => {
    fake.workspace = structuredClone({ value, savedAt });
    fake.savedAt = savedAt;
  },
  putDoc: async (id: string, value: unknown[], savedAt: number) => {
    fake.docs[id] = structuredClone({ value, savedAt });
    fake.savedAt = savedAt;
  },
  putMany: async (
    workspace: Stamped<Workspace> | null,
    docs: Record<string, Stamped<unknown[]>>,
    savedAt: number,
  ) => {
    if (workspace) fake.workspace = structuredClone(workspace);
    Object.assign(fake.docs, structuredClone(docs));
    fake.savedAt = savedAt;
  },
  saveHistory: async (name: string, workspace: Workspace | null, docs: Record<string, unknown[]>) => {
    fake.history.push(structuredClone({ name, workspace, docs }));
  },
  saveDailyHistory: async () => {},
  deleteDocsExcept: async () => {},
  stamp: () => "now",
}));

const cloudWs = (): Stamped<Workspace> | null => fake.workspace;
const settle = () => new Promise((r) => setTimeout(r, 20));

/** 새 기기(빈 브라우저 저장소)로 db를 연다. */
async function device() {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  return import("./db");
}

/** 같은 기기에서 다시 연다(브라우저 저장소는 그대로). */
async function reopen() {
  vi.resetModules();
  return import("./db");
}

function notes(...titles: string[]): Workspace {
  const topics = titles.map((t) => tree.createTopic(t));
  return { topics, groups: [], activeId: topics[0].id };
}

const para = (text: string) => [{ type: "paragraph", content: [{ type: "text", text, styles: {} }] }];

beforeEach(() => {
  fake.workspace = null;
  fake.docs = {};
  fake.savedAt = 0;
  fake.history = [];
  fake.offline = false;
});

describe("클라우드 동기화", () => {
  it("클라우드가 비어 있으면 이 기기 노트를 통째로 올린다(처음 옮길 때)", async () => {
    let db = await device();
    const w = notes("수리능력", "소프트웨어 설계");
    await db.saveWorkspace(w);
    await db.saveDoc(w.topics[1].rootId, para("플랫폼 분석"));
    fake.workspace = null;
    fake.docs = {};
    fake.savedAt = 0;

    db = await reopen();
    const loaded = await db.loadWorkspace();
    await settle();
    expect(loaded?.topics.map((t) => t.id)).toEqual(w.topics.map((t) => t.id));
    expect(cloudWs()?.value.topics).toHaveLength(2);
    expect(fake.docs[w.topics[1].rootId].value).toEqual(para("플랫폼 분석"));
  });

  it("새 기기에서는 클라우드 노트를 받아 온다", async () => {
    const w = notes("A", "B");
    fake.workspace = { value: w, savedAt: 100 };
    fake.docs = { [w.topics[0].rootId]: { value: para("내용"), savedAt: 100 } };
    fake.savedAt = 100;

    const db = await device();
    const loaded = await db.loadWorkspace();
    expect(loaded?.topics.map((t) => t.id)).toEqual(w.topics.map((t) => t.id));
    expect(await db.loadDoc(w.topics[0].rootId)).toEqual(para("내용"));
  });

  it("새 기기에서 먼저 만든 빈 노트가 나중에 옮기는 진짜 노트를 덮지 않는다", async () => {
    // 웹 주소로 먼저 열어서 빈 노트가 클라우드에 올라간 상태
    const blank = notes("새 주제");
    fake.workspace = { value: blank, savedAt: Date.now() + 10_000 };
    fake.savedAt = fake.workspace.savedAt;

    // 예전 노트가 있는 기기(시각은 더 옛날)
    const old = notes("수리능력", "소프트웨어 설계");
    let db = await device();
    await db.saveWorkspace(old);
    fake.workspace = { value: blank, savedAt: Date.now() + 10_000 };
    fake.savedAt = fake.workspace.savedAt;

    db = await reopen();
    const loaded = await db.loadWorkspace();
    await settle();
    expect(loaded?.topics).toHaveLength(2);
    expect(cloudWs()?.value.topics).toHaveLength(2);
  });

  it("인터넷이 끊겨도 이 기기에 노트가 있으면 연다", async () => {
    let db = await device();
    const w = notes("A", "B");
    await db.saveWorkspace(w);
    fake.offline = true;
    db = await reopen();
    expect((await db.loadWorkspace())?.topics).toHaveLength(2);
  });

  it("인터넷이 끊기고 이 기기에도 노트가 없으면 빈 노트로 시작하지 않는다", async () => {
    fake.offline = true;
    const db = await device();
    await expect(db.loadWorkspace()).rejects.toThrow();
  });

  it("다른 기기에서 고친 문서를 받아 오고, 이 기기에서 고친 문서는 올린다", async () => {
    const w = notes("A", "B");
    const [a, b] = w.topics.map((t) => t.rootId);
    let db = await device();
    await db.saveWorkspace(w);
    await db.saveDoc(a, para("a1"));
    await db.saveDoc(b, para("b1"));
    await settle();

    // 다른 기기가 a를 고침
    fake.docs[a] = { value: para("a2 다른 기기"), savedAt: Date.now() + 5_000 };
    fake.savedAt = fake.docs[a].savedAt;
    // 이 기기가 오프라인일 때 b를 고침(클라우드엔 못 올라감)
    const cloud = await import("./cloud");
    const put = vi.spyOn(cloud, "putDoc").mockImplementation(() => new Promise(() => {}));
    await db.saveDoc(b, para("b2 이 기기"));
    put.mockRestore();
    expect(fake.docs[b].value).toEqual(para("b1"));

    db = await reopen();
    await db.loadWorkspace();
    await settle();
    expect(await db.loadDoc(a)).toEqual(para("a2 다른 기기"));
    expect(fake.docs[b].value).toEqual(para("b2 이 기기"));
    expect(fake.history).toHaveLength(0);
  });

  it("두 기기에서 같은 문서를 따로 고치면 나중 것을 쓰고, 밀려난 것은 history에 남긴다", async () => {
    const w = notes("A", "B");
    const a = w.topics[0].rootId;
    let db = await device();
    await db.saveWorkspace(w);
    await db.saveDoc(a, para("처음"));
    await settle();

    // 이 기기: 고쳤지만 클라우드에 못 올라감(시각만 남음)
    fake.offline = true;
    const cloud = await import("./cloud");
    const put = vi.spyOn(cloud, "putDoc").mockImplementation(() => new Promise(() => {}));
    await db.saveDoc(a, para("이 기기"));
    put.mockRestore();
    fake.offline = false;

    // 다른 기기: 그 뒤에 고쳐서 올림
    fake.docs[a] = { value: para("다른 기기"), savedAt: Date.now() + 5_000 };
    fake.savedAt = fake.docs[a].savedAt;

    db = await reopen();
    await db.loadWorkspace();
    await settle();
    expect(await db.loadDoc(a)).toEqual(para("다른 기기"));
    expect(fake.history).toHaveLength(1);
    expect(fake.history[0].docs[a]).toEqual(para("이 기기"));
  });

  it("다른 기기에서 저장했으면 알아챈다", async () => {
    const db = await device();
    const w = notes("A", "B");
    await db.saveWorkspace(w);
    await settle();
    expect(await db.hasRemoteChanges()).toBe(false);
    fake.savedAt = Date.now() + 5_000;
    expect(await db.hasRemoteChanges()).toBe(true);
  });
});
