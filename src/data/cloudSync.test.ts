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

const titles = (
  w: { topics: { rootId: string; nodes: Record<string, { title: string }> }[] } | undefined,
) => w?.topics.map((t) => t.nodes[t.rootId].title);

const fake = {
  workspace: null as Stamped<Workspace> | null,
  docs: {} as Record<string, Stamped<unknown[]>>,
  savedAt: 0,
  history: [] as { name: string; workspace: Workspace | null; docs: Record<string, unknown[]> }[],
  offline: false,
  loginFails: false,
  deleteFails: false,
  historyFails: false,
  /** 클라우드에서 문서를 지우는 도중에 일어나는 일 */
  whileDeleting: null as (() => Promise<void>) | null,
  /** 조각이 빠져 읽지 못하는 문서 */
  broken: [] as string[],
  steps: [] as string[],
};

// 처음 넣어 주는 노트가 여러 개인 경우까지 보려고, 방문자의 사용법 뒤에 시험용 문서 다섯을 더한다.
vi.mock("../model/sample", async (original) => {
  const real = await original<typeof import("../model/sample")>();
  return {
    ...real,
    createSample: () => {
      const seed = real.createGuide();
      const extra = [1, 2, 3, 4, 5].map((n) => tree.createTopic(`예시 ${n}`));
      return {
        ...seed,
        workspace: { ...seed.workspace, topics: [...seed.workspace.topics, ...extra] },
        docs: {
          ...seed.docs,
          ...Object.fromEntries(extra.map((t) => [t.rootId, [{ type: "paragraph" }]])),
        },
      };
    },
  };
});

vi.mock("./firebase", () => ({
  CLOUD: true,
  deleteLogin: async () => {
    if (fake.loginFails) throw new Error("login");
    fake.steps.push("계정");
  },
}));
vi.mock("./cloud", () => ({
  fetchAll: async () => {
    if (fake.offline) throw new Error("unavailable");
    const docs = Object.fromEntries(
      Object.entries(fake.docs).filter(([id]) => !fake.broken.includes(id)),
    );
    return structuredClone({
      workspace: fake.workspace,
      docs,
      savedAt: fake.savedAt,
      broken: fake.broken.filter((id) => fake.docs[id]),
    });
  },
  fetchSavedAt: async () => fake.savedAt,
  fetchWorkspace: async () => {
    if (fake.offline) throw new Error("unavailable");
    return structuredClone(fake.workspace);
  },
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
  saveHistory: async (
    name: string,
    workspace: Workspace | null,
    docs: Record<string, unknown[]>,
  ) => {
    if (fake.historyFails) throw new Error("unavailable");
    fake.history.push(structuredClone({ name, workspace, docs }));
  },
  pruneHistory: async () => {},
  fetchDocs: async (ids: string[]) => {
    if (fake.offline) throw new Error("unavailable");
    return structuredClone(
      Object.fromEntries(
        ids
          .filter((id) => fake.docs[id] && !fake.broken.includes(id))
          .map((id) => [id, fake.docs[id]]),
      ),
    );
  },
  deleteDocs: async (ids: string[]) => {
    if (fake.deleteFails) throw new Error("unavailable");
    const during = fake.whileDeleting;
    fake.whileDeleting = null;
    await during?.();
    for (const id of ids) delete fake.docs[id];
  },
  deleteEverything: async () => {
    if (fake.offline) throw new Error("unavailable");
    fake.workspace = null;
    fake.docs = {};
    fake.steps.push("노트");
  },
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

const para = (text: string) => [
  { type: "paragraph", content: [{ type: "text", text, styles: {} }] },
];

beforeEach(() => {
  fake.workspace = null;
  fake.docs = {};
  fake.savedAt = 0;
  fake.history = [];
  fake.offline = false;
  fake.loginFails = false;
  fake.deleteFails = false;
  fake.historyFails = false;
  fake.whileDeleting = null;
  fake.broken = [];
  fake.steps = [];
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

  it("지운 노트의 문서는 30일이 지나면 정리하고, 트리에 있는 문서와 최근 문서는 남긴다", async () => {
    const w = notes("A", "B");
    const [a, b] = w.topics.map((t) => t.rootId);
    const day = 24 * 60 * 60 * 1000;
    const put = () => {
      fake.workspace = { value: w, savedAt: Date.now() };
      fake.docs = {
        [a]: { value: para("오래된 글"), savedAt: 1 },
        [b]: { value: para("새 글"), savedAt: Date.now() },
        gone: { value: para("지운 글"), savedAt: Date.now() - 31 * day },
        recent: { value: para("막 만든 글"), savedAt: Date.now() - day },
      };
    };
    put();
    await (await device()).loadWorkspace();
    await settle();
    expect(Object.keys(fake.docs).sort()).toEqual([a, b, "recent"].sort());

    // 클라우드 트리가 비어 있거나 없으면 아무것도 지우지 않는다.
    put();
    fake.workspace = { value: notes("새 주제"), savedAt: 5 };
    await (await device()).loadWorkspace();
    fake.workspace = null;
    await (await device()).loadWorkspace();
    await settle();
    expect(Object.keys(fake.docs)).toHaveLength(4);
  });

  it("두 기기의 트리가 갈라지면, 밀려난 트리에만 있던 문서도 history에 남긴다", async () => {
    const w = notes("A", "B");
    const db = await device();
    await db.saveWorkspace(w);
    await settle();
    const mine = { ...w, topics: [...w.topics, tree.createTopic("이 기기에서 만듦")] };
    const id = mine.topics[2].rootId;
    const cloud = await import("./cloud");
    const never = () => new Promise<void>(() => {});
    const put = vi.spyOn(cloud, "putWorkspace").mockImplementation(never);
    const putDoc = vi.spyOn(cloud, "putDoc").mockImplementation(never);
    await db.saveWorkspace(mine);
    await db.saveDoc(id, para("이 기기 글"));
    put.mockRestore();
    putDoc.mockRestore();
    fake.workspace = { value: w, savedAt: Date.now() + 5_000 };
    await (await reopen()).loadWorkspace();
    await settle();
    expect(fake.history[0].docs[id]).toEqual(para("이 기기 글"));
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

describe("문서 삭제", () => {
  /** 주제 하나에 하위 항목 둘(큰 항목 아래 작은 항목)을 만들고 문서를 올려 둔다. */
  async function setup() {
    const base = tree.createTopic("주제");
    const one = tree.addChild(base, base.rootId);
    const parent = one.id;
    const two = tree.addChild(one.topic, parent);
    const child = two.id;
    const topic = two.topic;
    const w: Workspace = {
      topics: [topic, tree.createTopic("다른 주제")],
      groups: [],
      activeId: topic.id,
    };
    const db = await device();
    await db.saveWorkspace(w);
    await db.saveDoc(topic.rootId, para("뿌리"));
    await db.saveDoc(parent, para("큰 항목"));
    await db.saveDoc(child, para("작은 항목"));
    await settle();
    const without: Workspace = { ...w, topics: [tree.removeNode(topic, parent), w.topics[1]] };
    return { db, w, without, root: topic.rootId, parent, child };
  }

  it("항목을 지우면 그 항목과 하위 항목의 문서를 클라우드에서 바로 지운다", async () => {
    const { db, without, root, parent, child } = await setup();
    await db.saveWorkspace(without);
    await settle();
    expect(fake.docs[parent]).toBeUndefined();
    expect(fake.docs[child]).toBeUndefined();
    expect(fake.docs[root].value).toEqual(para("뿌리"));
    // 실행 취소할 수 있게 이 기기에는 남겨 둔다.
    expect(await db.loadDoc(parent)).toEqual(para("큰 항목"));
  });

  it("인터넷이 끊긴 채 지우고 창을 닫아도, 다음에 열 때 클라우드에서 지운다", async () => {
    const { db, without, parent, child } = await setup();
    const cloud = await import("./cloud");
    const put = vi.spyOn(cloud, "putWorkspace").mockImplementation(() => new Promise(() => {}));
    await db.saveWorkspace(without);
    await settle();
    put.mockRestore();
    expect(fake.docs[parent]).toBeDefined();

    await (await reopen()).loadWorkspace();
    await settle();
    expect(titles(cloudWs()?.value)).toEqual(["주제", "다른 주제"]);
    expect(Object.keys(cloudWs()!.value.topics[0].nodes)).toHaveLength(1);
    expect(fake.docs[parent]).toBeUndefined();
    expect(fake.docs[child]).toBeUndefined();
  });

  it("지운 뒤 실행 취소하면 이 기기에 남은 문서를 클라우드에 다시 올린다", async () => {
    const { db, w, without, parent, child } = await setup();
    await db.saveWorkspace(without);
    await settle();
    await db.saveWorkspace(w);
    await settle();
    expect(fake.docs[parent].value).toEqual(para("큰 항목"));
    expect(fake.docs[child].value).toEqual(para("작은 항목"));
    // 되살린 문서를 다음에 열 때 다시 지우지 않는다.
    await (await reopen()).loadWorkspace();
    await settle();
    expect(fake.docs[parent].value).toEqual(para("큰 항목"));
    expect(fake.history).toHaveLength(0);
  });

  it("클라우드에서 지우지 못하면 요청을 남겨 두었다가 다시 지운다", async () => {
    const { db, w, without, parent, child } = await setup();
    fake.deleteFails = true;
    await db.saveWorkspace(without);
    await settle();
    expect(fake.docs[parent]).toBeDefined();

    // 창을 새로 열어도 요청이 남아 있다.
    let again = await reopen();
    await again.loadWorkspace();
    await settle();
    expect(fake.docs[parent]).toBeDefined();

    fake.deleteFails = false;
    again = await reopen();
    await again.loadWorkspace();
    await settle();
    expect(fake.docs[parent]).toBeUndefined();
    expect(fake.docs[child]).toBeUndefined();
    expect(titles(cloudWs()?.value)).toEqual(titles(w));
  });

  it("다른 기기에서 지운 문서는 이 기기가 열어도 다시 올리지 않는다", async () => {
    const { without, parent, child } = await setup();
    // 다른 기기가 지움
    fake.workspace = { value: without, savedAt: Date.now() + 5_000 };
    fake.savedAt = fake.workspace.savedAt;
    delete fake.docs[parent];
    delete fake.docs[child];

    const db = await reopen();
    const loaded = await db.loadWorkspace();
    await settle();
    expect(Object.keys(loaded!.topics[0].nodes)).toHaveLength(1);
    expect(fake.docs[parent]).toBeUndefined();
    expect(fake.docs[child]).toBeUndefined();
    expect(fake.history).toHaveLength(0);
  });

  it("다른 기기에서 지운 문서를 이 기기에서 고치고 있었으면, 고친 내용을 충돌 기록에 남긴다", async () => {
    const { db, without, parent } = await setup();
    const cloud = await import("./cloud");
    const put = vi.spyOn(cloud, "putDoc").mockImplementation(() => new Promise(() => {}));
    await db.saveDoc(parent, para("이 기기에서 고침"));
    put.mockRestore();
    fake.workspace = { value: without, savedAt: Date.now() + 5_000 };
    fake.savedAt = fake.workspace.savedAt;
    delete fake.docs[parent];

    await (await reopen()).loadWorkspace();
    await settle();
    expect(fake.docs[parent]).toBeUndefined();
    expect(fake.history).toHaveLength(1);
    expect(fake.history[0].docs[parent]).toEqual(para("이 기기에서 고침"));
  });

  it("이 기기에서 지운 문서를 다른 기기가 그 뒤에 고쳤으면, 그 내용을 충돌 기록에 남기고 지운다", async () => {
    const { db, without, parent } = await setup();
    const cloud = await import("./cloud");
    const put = vi.spyOn(cloud, "putWorkspace").mockImplementation(() => new Promise(() => {}));
    await db.saveWorkspace(without);
    await settle();
    put.mockRestore();
    // 다른 기기가 그 문서를 고침(트리는 그대로)
    fake.docs[parent] = { value: para("다른 기기에서 고침"), savedAt: Date.now() + 1_000 };

    await (await reopen()).loadWorkspace();
    await settle();
    expect(fake.docs[parent]).toBeUndefined();
    expect(fake.history).toHaveLength(1);
    expect(fake.history[0].docs[parent]).toEqual(para("다른 기기에서 고침"));
  });

  it("다른 기기에서 만들고 있는 문서(트리가 아직 안 올라옴)는 지우지 않는다", async () => {
    const { db, w, without } = await setup();
    fake.docs.fresh = { value: para("막 만든 글"), savedAt: Date.now() };
    await db.saveWorkspace(without);
    await db.saveWorkspace(w);
    await settle();
    await (await reopen()).loadWorkspace();
    await settle();
    expect(fake.docs.fresh.value).toEqual(para("막 만든 글"));
  });

  it("주제를 통째로 지우면 그 주제의 문서를 모두 지운다", async () => {
    const { db, w, root, parent, child } = await setup();
    await db.saveWorkspace({ ...w, topics: [w.topics[1]], activeId: w.topics[1].id });
    await settle();
    expect([root, parent, child].filter((id) => fake.docs[id])).toEqual([]);
  });
});

describe("로그인 전후", () => {
  /** 로그인하지 않은 방문자로 연다. */
  async function visit() {
    vi.resetModules();
    (await import("../config")).enterGuestMode();
    const db = await import("./db");
    db.openStore(null);
    return db;
  }
  async function login(account: string) {
    const db = await reopen();
    db.openStore(account);
    return db;
  }

  it("방문자는 예시를 고쳐도 클라우드에 아무것도 올리지 않는다", async () => {
    globalThis.indexedDB = new IDBFactory();
    let db = await visit();
    const w = (await db.loadWorkspace())!;
    expect(w.topics).toHaveLength(6);
    const changed = {
      ...w,
      topics: [tree.renameNode(w.topics[0], w.topics[0].rootId, "부산"), ...w.topics.slice(1)],
    };
    await db.saveWorkspace(changed);
    await db.saveDoc(w.topics[1].rootId, para("고침"));
    await settle();
    expect(fake.workspace).toBeNull();
    expect(fake.docs).toEqual({});

    db = await visit();
    expect(await db.loadWorkspace()).toEqual(changed);
  });

  it("로그인해도 저절로 옮기지 않고, 가져오면 계정 노트 뒤에 붙여 올린다", async () => {
    globalThis.indexedDB = new IDBFactory();
    let db = await visit();
    const w = (await db.loadWorkspace())!;
    await db.saveDoc(w.topics[1].rootId, para("고침"));

    const mine = notes("계정 노트");
    fake.workspace = { value: mine, savedAt: 100 };
    fake.docs = { [mine.topics[0].rootId]: { value: para("계정 글"), savedAt: 100 } };
    fake.savedAt = 100;
    db = await login("a");
    const loaded = (await db.loadWorkspace())!;
    await settle();
    expect(loaded.topics.map((t) => t.id)).toEqual([mine.topics[0].id]);
    expect(cloudWs()?.value.topics.map((t) => t.id)).toEqual([mine.topics[0].id]);
    expect(fake.docs[w.topics[1].rootId]).toBeUndefined();

    // 다시 열어도 가져올 노트는 그대로 남아 있다.
    db = await login("a");
    const again = (await db.loadWorkspace())!;
    const added = (await db.readGuestNotes(again))!;
    expect(added.count).toBe(1);
    const ids = [mine.topics[0].id, w.topics[1].id];
    expect(added.workspace.topics.map((t) => t.id)).toEqual(ids);
    await db.addNotes(added);
    await db.dropGuestNotes(added.workspace, [w.topics[1].id]);
    await settle();
    expect(cloudWs()?.value.topics.map((t) => t.id)).toEqual(ids);
    expect(fake.docs[w.topics[1].rootId].value).toEqual(para("고침"));
    expect(fake.docs[mine.topics[0].rootId].value).toEqual(para("계정 글"));

    db = await login("a");
    const after = (await db.loadWorkspace())!;
    expect(after.topics.map((t) => t.id)).toEqual(ids);
    expect(await db.readGuestNotes(after)).toBeNull();
    // 가져온 뒤 로그아웃하면 예시가 새로 들어간다.
    db = await visit();
    expect((await db.loadWorkspace())?.topics.some((t) => t.id === w.topics[1].id)).toBe(false);
  });

  it("탈퇴하면 클라우드와 이 기기의 노트를 지운 뒤 계정을 지우고, 그 뒤로는 저장하지 않는다", async () => {
    globalThis.indexedDB = new IDBFactory();
    let db = await login("a");
    const w = notes("계정 노트");
    await db.saveWorkspace(w);
    await db.saveDoc(w.topics[0].rootId, para("글"));
    await settle();
    await db.deleteAccount();
    expect(fake.steps).toEqual(["노트", "계정"]);
    // 화면에 남아 있던 내용이 늦게 저장되어도 되살아나지 않는다.
    await db.saveWorkspace(w);
    await db.saveDoc(w.topics[0].rootId, para("글"));
    await settle();
    expect(fake.workspace).toBeNull();
    expect(fake.docs).toEqual({});
    // 다시 가입하면 처음 가입한 계정처럼 사용법 하나로 시작한다.
    db = await login("a");
    expect(titles(await db.loadWorkspace())).toEqual(["MiNo 사용법"]);
  });

  it("클라우드를 지우지 못하면 계정도 이 기기의 노트도 지우지 않는다", async () => {
    globalThis.indexedDB = new IDBFactory();
    const db = await login("a");
    const w = notes("계정 노트");
    await db.saveWorkspace(w);
    await settle();
    fake.offline = true;
    await expect(db.deleteAccount()).rejects.toThrow();
    expect(fake.steps).toEqual([]);
    expect((await db.loadWorkspace())?.topics[0].id).toBe(w.topics[0].id);
  });

  it("고른 노트만 가져오고, 고르지 않은 노트는 남겨 둔다", async () => {
    globalThis.indexedDB = new IDBFactory();
    let db = await visit();
    const guest = (await db.loadWorkspace())!;
    const [mine, other] = notes("내 노트", "남의 노트").topics;
    await db.saveWorkspace({ ...guest, topics: [...guest.topics, mine, other] });
    await db.saveDoc(mine.rootId, para("내 글"));
    await db.saveDoc(other.rootId, para("남의 글"));

    db = await login("a");
    const w = (await db.loadWorkspace())!;
    expect((await db.readGuestNotes(w))?.count).toBe(2);
    const added = (await db.readGuestNotes(w, new Set([mine.id])))!;
    expect(titles(added.workspace)).toEqual(["MiNo 사용법", "내 노트"]);
    expect(Object.keys(added.docs)).toEqual([mine.rootId]);
    await db.addNotes(added);
    await db.dropGuestNotes(added.workspace, [mine.id]);
    await settle();
    expect(titles(fake.workspace?.value)).toEqual(["MiNo 사용법", "내 노트"]);
    expect(fake.docs[other.rootId]).toBeUndefined();

    // 고르지 않은 노트는 그대로 남아 나중에도 가져올 수 있고, 로그아웃하면 다시 보인다.
    const rest = (await db.readGuestNotes(added.workspace))!;
    expect(rest.workspace.topics.slice(-rest.count).map((t) => t.id)).toEqual([other.id]);
    expect(rest.docs).toEqual({ [other.rootId]: para("남의 글") });
    db = await visit();
    const back = (await db.loadWorkspace())!;
    expect(back.topics.some((t) => t.id === other.id)).toBe(true);
    expect(back.topics.some((t) => t.id === mine.id)).toBe(false);
    expect(await db.loadDoc(mine.rootId)).toBeUndefined();

    // 마지막 노트까지 가져오면 로그인 전 노트를 비워서 예시가 새로 들어간다.
    db = await login("a");
    const last = (await db.readGuestNotes(await db.loadWorkspace(), new Set([other.id])))!;
    await db.addNotes(last);
    await db.dropGuestNotes(last.workspace, [other.id]);
    expect(await db.readGuestNotes(last.workspace)).toBeNull();
    db = await visit();
    expect(titles(await db.loadWorkspace())).toHaveLength(6);
  });

  it("손대지 않은 예시나 빈 문서는 가져올 노트로 치지 않는다", async () => {
    globalThis.indexedDB = new IDBFactory();
    let db = await visit();
    const w = (await db.loadWorkspace())!;
    const mine = notes("계정 노트");
    fake.workspace = { value: mine, savedAt: 100 };
    fake.savedAt = 100;
    db = await login("a");
    const both = await Promise.all([db.loadWorkspace(), db.loadWorkspace()]);
    for (const b of both) expect(b?.topics.map((t) => t.id)).toEqual([mine.topics[0].id]);
    expect(await db.readGuestNotes(both[0])).toBeNull();

    db = await visit();
    await db.saveDoc(w.topics[1].rootId, []);
    await db.saveWorkspace({ ...w, topics: [...w.topics, tree.createTopic("")] });
    db = await login("a");
    expect(await db.readGuestNotes(await db.loadWorkspace())).toBeNull();
  });

  it("같은 브라우저라도 다른 계정과 방문자에게는 노트가 보이지 않는다", async () => {
    globalThis.indexedDB = new IDBFactory();
    let db = await login("a");
    const w = notes("a의 비밀");
    await db.saveWorkspace(w);
    // 시험용 클라우드는 계정을 가리지 않으므로, a가 올린 것을 비워서 b의 클라우드처럼 만든다.
    await settle();
    fake.workspace = null;
    db = await login("b");
    expect(titles(await db.loadWorkspace())).toEqual(["MiNo 사용법"]);
    db = await visit();
    expect((await db.loadWorkspace())?.topics.some((t) => t.id === w.topics[0].id)).toBe(false);
  });

  it("처음 가입한 계정은 사용법 하나로 시작하고, 로그인 전에 쓴 노트는 가져오면 그 뒤에 붙는다", async () => {
    globalThis.indexedDB = new IDBFactory();
    let db = await login("a");
    expect(titles(await db.loadWorkspace())).toEqual(["MiNo 사용법"]);
    await settle();
    expect(titles(fake.workspace?.value)).toEqual(["MiNo 사용법"]);
    // 예시가 없으니 예시를 보라는 안내는 빠진다.
    expect(JSON.stringify(Object.values(fake.docs))).not.toContain("마련된 예시");
    // 사용법 마인드맵의 항목마다 문서가 하나씩 있다.
    expect(Object.keys(fake.docs)).toHaveLength(7);

    globalThis.indexedDB = new IDBFactory();
    fake.workspace = null;
    fake.docs = {};
    db = await visit();
    const guest = (await db.loadWorkspace())!;
    await db.saveWorkspace({ ...guest, topics: [...guest.topics, notes("내 노트").topics[0]] });
    db = await login("b");
    const w = await db.loadWorkspace();
    expect(titles(w)).toEqual(["MiNo 사용법"]);
    const added = (await db.readGuestNotes(w))!;
    expect(added.count).toBe(1);
    expect(titles(added.workspace)).toEqual(["MiNo 사용법", "내 노트"]);
  });

  it("저장 공간이 모자라면 노트를 더하지 않는다", async () => {
    globalThis.indexedDB = new IDBFactory();
    const db = await login("a");
    const w = (await db.loadWorkspace())!;
    const big = notes("큰 노트");
    const added = {
      workspace: { ...w, topics: [...w.topics, ...big.topics] },
      docs: { [big.topics[0].rootId]: para("가".repeat(11 * 1024 * 1024)) },
    };
    await expect(db.addNotes(added)).rejects.toThrow(db.STORAGE_FULL);
    expect(titles(await (await login("a")).loadWorkspace())).toEqual(["MiNo 사용법"]);
  });

  it("백업은 지금 노트만 담고, 다시 읽으면 같은 노트가 나온다", async () => {
    globalThis.indexedDB = new IDBFactory();
    const db = await login("a");
    const w = notes("서울", "부산");
    await db.saveWorkspace(w);
    await db.saveDoc(w.topics[0].rootId, para("서울 글"));
    await db.saveDoc("지운 항목", para("남은 글"));
    const backup = await db.createBackup(w);
    expect(Object.keys(backup.docs)).toEqual([w.topics[0].rootId]);
    const read = db.parseBackup(JSON.parse(JSON.stringify(backup)))!;
    expect(read.workspace.topics).toEqual(w.topics);
    expect(read.docs).toEqual({ [w.topics[0].rootId]: para("서울 글") });
    // 이름을 바꾸기 전에 내보낸 파일도 읽는다.
    expect(db.parseBackup({ ...backup, app: "logic-note" })).not.toBeNull();
  });

  it("백업이 아닌 파일은 읽지 않는다", async () => {
    const db = await login("a");
    const w = notes("서울");
    const t = w.topics[0];
    const ok = { app: "mino", version: 1, workspace: w, docs: {} };
    expect(db.parseBackup(ok)).not.toBeNull();
    expect(db.parseBackup(null)).toBeNull();
    expect(db.parseBackup([])).toBeNull();
    expect(db.parseBackup({ ...ok, app: "other" })).toBeNull();
    expect(db.parseBackup({ ...ok, workspace: { ...w, topics: [] } })).toBeNull();
    expect(db.parseBackup({ ...ok, docs: [] })).toBeNull();
    expect(db.parseBackup({ ...ok, docs: { a: "글" } })).toBeNull();
    const broken = {
      ...t,
      nodes: { [t.rootId]: { ...t.nodes[t.rootId], children: ["없는 항목"] } },
    };
    expect(db.parseBackup({ ...ok, workspace: { ...w, topics: [broken] } })).toBeNull();
    const lost = db.parseBackup({
      ...ok,
      workspace: { ...w, topics: [{ ...t, selectedId: "x" }] },
    });
    expect(lost?.workspace.topics[0].selectedId).toBe(t.rootId);
  });

  it("클라우드에 문서만 남고 트리가 없으면 새 계정으로 보지 않는다", async () => {
    globalThis.indexedDB = new IDBFactory();
    fake.docs = { old: { value: para("남은 글"), savedAt: 1 } };
    const db = await login("a");
    expect(await db.loadWorkspace()).toBeUndefined();
    await settle();
    expect(fake.workspace).toBeNull();
  });
});

it("읽지 못한 클라우드 문서는 이 기기 것으로 덮어쓰지 않고, 받지도 않는다", async () => {
  const a = await device();
  const w = notes("가");
  const id = w.topics[0].rootId;
  await a.saveWorkspace(w);
  await a.saveDoc(id, para("예전"));
  await settle();
  // 다른 기기가 큰 문서를 다시 쓰는 중이라 조각이 잠깐 빠져 있다.
  fake.docs[id] = { value: para("다른 기기에서 고침"), savedAt: Date.now() + 1000 };
  fake.broken = [id];

  const b = await reopen();
  await b.loadWorkspace();
  await settle();
  expect(fake.docs[id].value).toEqual(para("다른 기기에서 고침"));
  expect(await b.loadDoc(id)).toEqual(para("예전"));
  expect(fake.history).toEqual([]);

  // 다 쓰고 나면 다음에 열 때 받는다.
  fake.broken = [];
  const c = await reopen();
  await c.loadWorkspace();
  await settle();
  expect(await c.loadDoc(id)).toEqual(para("다른 기기에서 고침"));
});

describe("오래 열어 둔 기기", () => {
  /** 다른 기기가 그사이 트리를 고쳐 올린 것처럼 클라우드를 바꾼다. */
  function otherDeviceSaves(value: Workspace, docs: Record<string, unknown[]> = {}) {
    const savedAt = Date.now() + 1000;
    fake.workspace = structuredClone({ value, savedAt });
    for (const [id, doc] of Object.entries(docs)) fake.docs[id] = { value: doc, savedAt };
    fake.savedAt = savedAt;
  }

  it("예전 트리를 저장해도, 그사이 다른 기기가 만든 항목은 문서와 함께 충돌 기록에 남는다", async () => {
    const a = await device();
    const mine = notes("가");
    await a.saveWorkspace(mine);
    await settle();

    const made = tree.createTopic("나");
    const theirs: Workspace = { ...mine, topics: [...mine.topics, made] };
    otherDeviceSaves(theirs, { [made.rootId]: para("다른 기기에서 쓴 글") });

    // 이 창은 새로 불러오지 않은 채 트리를 고친다.
    const next: Workspace = { ...mine, topics: [...mine.topics, tree.createTopic("다")] };
    await a.saveWorkspace(next);
    await settle();

    expect(titles(cloudWs()?.value)).toEqual(["가", "다"]);
    expect(fake.history).toHaveLength(1);
    expect(titles(fake.history[0].workspace ?? undefined)).toEqual(["가", "나"]);
    expect(fake.history[0].docs[made.rootId]).toEqual(para("다른 기기에서 쓴 글"));

    // 같은 것을 다시 남기지 않는다.
    await a.saveWorkspace({ ...next, activeId: next.topics[1].id });
    await settle();
    expect(fake.history).toHaveLength(1);
  });

  it("다른 기기에서 지운 항목을 되살리게 되면 그 문서도 다시 올린다", async () => {
    const a = await device();
    const mine = notes("가", "나");
    const id = mine.topics[1].rootId;
    await a.saveWorkspace(mine);
    await a.saveDoc(id, para("나의 글"));
    await settle();

    // 다른 기기가 "나"를 지우고 문서까지 지웠다.
    otherDeviceSaves({ ...mine, topics: [mine.topics[0]] });
    delete fake.docs[id];

    await a.saveWorkspace({ ...mine, activeId: mine.topics[1].id });
    await settle();
    expect(titles(cloudWs()?.value)).toEqual(["가", "나"]);
    expect(fake.docs[id]?.value).toEqual(para("나의 글"));
    expect(titles(fake.history[0].workspace ?? undefined)).toEqual(["가"]);
  });

  it("다른 기기가 문서만 고쳤거나 혼자 계속 저장하면 충돌 기록을 남기지 않는다", async () => {
    const a = await device();
    const mine = notes("가");
    await a.saveWorkspace(mine);
    await settle();
    fake.docs[mine.topics[0].rootId] = { value: para("다른 기기"), savedAt: Date.now() + 1000 };
    fake.savedAt = Date.now() + 1000;
    await a.saveWorkspace({ ...mine, topics: [...mine.topics, tree.createTopic("나")] });
    await settle();
    await a.saveWorkspace(notes("다"));
    await settle();
    expect(fake.history).toEqual([]);
    expect(titles(cloudWs()?.value)).toEqual(["다"]);
  });

  it("다른 기기의 트리를 남기지 못하면 덮어쓰지 않고, 다음에 다시 시도한다", async () => {
    const a = await device();
    const mine = notes("가");
    await a.saveWorkspace(mine);
    await settle();
    const theirs = notes("나");
    otherDeviceSaves(theirs);

    fake.historyFails = true;
    const next = notes("다");
    await a.saveWorkspace(next);
    await settle();
    expect(titles(cloudWs()?.value)).toEqual(["나"]);

    fake.historyFails = false;
    await a.saveWorkspace({ ...next, activeId: next.topics[0].id });
    await settle();
    expect(titles(cloudWs()?.value)).toEqual(["다"]);
    expect(titles(fake.history[0].workspace ?? undefined)).toEqual(["나"]);
  });
});

it("클라우드에서 지우는 사이에 되살리고 고친 문서는 고친 내용으로 다시 올린다", async () => {
  const a = await device();
  const w = notes("가", "나");
  const id = w.topics[1].rootId;
  await a.saveWorkspace(w);
  await a.saveDoc(id, para("처음"));
  await settle();

  fake.whileDeleting = async () => {
    await a.saveWorkspace(w);
    await a.saveDoc(id, para("고침"));
    await settle();
  };
  await a.saveWorkspace({ ...w, topics: [w.topics[0]] });
  await settle();
  await settle();
  await settle();
  expect(fake.docs[id]?.value).toEqual(para("고침"));
  expect(await a.loadDoc(id)).toEqual(para("고침"));
});
