// 회원 탈퇴 때 저장했던 것이 하나도 남지 않는지, 다른 계정은 그대로인지 확인한다.
// 실제로 저장하는 코드(cloud.ts)로 쓰고 지우면서, Firestore만 메모리에 흉내 낸다.
import { beforeEach, expect, it, vi } from "vitest";
import * as tree from "../model/tree";
import type { Workspace } from "../model/workspace";

const { data, who } = vi.hoisted(() => ({
  data: new Map<string, Record<string, unknown>>(),
  who: { uid: "a", stuck: false, partsFail: false },
}));

vi.mock("./firebase", () => ({ firestore: () => ({ path: "" }), uid: () => who.uid }));
vi.mock("firebase/firestore", () => {
  const at = (base: { path: string }, ...names: string[]) => {
    const path = [base.path, ...names].filter(Boolean).join("/");
    return { path, id: path.split("/").at(-1) };
  };
  const list = async (c: { path: string }) => {
    const depth = c.path.split("/").length + 1;
    const docs = [...data.keys()]
      .filter((p) => p.startsWith(`${c.path}/`) && p.split("/").length === depth)
      .map((p) => ({ id: p.split("/").at(-1), ref: at({ path: p }), data: () => data.get(p) }));
    return { docs };
  };
  return {
    doc: at,
    collection: at,
    query: (c: unknown) => c,
    orderBy: () => null,
    getDocs: list,
    getDocsFromServer: list,
    getDoc: async (r: { path: string }) => ({
      exists: () => data.has(r.path),
      data: () => data.get(r.path),
      ref: r,
    }),
    getDocFromServer: async (r: { path: string }) => ({
      exists: () => data.has(r.path),
      data: () => data.get(r.path),
      ref: r,
    }),
    setDoc: async (r: { path: string }, d: Record<string, unknown>) => void data.set(r.path, d),
    deleteDoc: async (r: { path: string }) => {
      if (who.partsFail && r.path.includes("/parts/")) throw new Error("unavailable");
      if (!who.stuck) data.delete(r.path);
    },
    writeBatch: () => {
      const sets: [string, Record<string, unknown>][] = [];
      return {
        set: (r: { path: string }, d: Record<string, unknown>) => sets.push([r.path, d]),
        delete: () => {},
        commit: async () => sets.forEach(([p, d]) => data.set(p, d)),
      };
    },
  };
});

const cloud = await import("./cloud");

async function fill(uid: string) {
  who.uid = uid;
  const topic = tree.createTopic("노트");
  const w: Workspace = { topics: [topic], groups: [], activeId: topic.id };
  // 사진이 든 큰 문서는 여러 조각으로 나뉘어 저장된다.
  const big = [{ type: "image", props: { url: "x".repeat(700_000) } }];
  await cloud.putWorkspace(w, 1);
  await cloud.putDoc(topic.rootId, big, 2);
  await cloud.putDoc("small", [{ type: "paragraph" }], 3);
  await cloud.saveHistory("2026-12-16", w, { [topic.rootId]: big, small: [] });
  await cloud.saveHistory("conflict-now", null, { small: [] });
  await cloud.saveConsent("2026-12-17", "2026-12-17T00:00:00.000Z");
}

const left = (uid: string) => [...data.keys()].filter((p) => p.startsWith(`users/${uid}/`));

beforeEach(() => {
  data.clear();
  who.stuck = false;
  who.partsFail = false;
});

it("탈퇴한 계정의 노트·조각·예전 모습을 모두 지우고, 다른 계정은 건드리지 않는다", async () => {
  await fill("b");
  const before = left("b");
  await fill("a");
  expect(left("a").some((p) => /\/docs\/.+\/parts\//.test(p))).toBe(true);
  expect(left("a").some((p) => /\/history\/.+\/docs\/.+\/parts\//.test(p))).toBe(true);
  await cloud.deleteEverything();
  expect(left("a")).toEqual([]);
  expect(left("b")).toEqual(before);
});

it("충돌 기록은 30일이 지나면 지우고, 남은 충돌 기록만 문서와 함께 읽는다", async () => {
  who.uid = "a";
  const topic = tree.createTopic("노트");
  const value: Workspace = { topics: [topic], groups: [], activeId: topic.id };
  const day = 24 * 60 * 60 * 1000;
  for (const [name, days] of [
    ["conflict-old", 31],
    ["conflict-kept", 29],
    ["2026-12-20", 1],
  ] as const) {
    await cloud.saveHistory(name, value, { [topic.rootId]: [] });
    const path = `users/a/history/${name}`;
    data.set(path, { ...data.get(path), at: Date.now() - days * day });
  }
  await cloud.pruneHistory();
  const paths = left("a");
  expect(paths.some((p) => p.includes("/history/conflict-old"))).toBe(false);
  expect(paths).toContain("users/a/history/conflict-kept");
  expect(paths).toContain(`users/a/history/conflict-kept/docs/${topic.rootId}`);
  const found = await cloud.listConflicts();
  expect(found.map((r) => r.name)).toEqual(["conflict-kept"]);
  expect(found[0].workspace).toEqual(value);
  expect(found[0].docs).toEqual({ [topic.rootId]: [] });
  await expect(cloud.deleteConflict("2026-12-20")).rejects.toThrow();
  await cloud.deleteConflict("conflict-kept");
  expect(left("a").some((p) => p.includes("/history/conflict-kept"))).toBe(false);
  expect(left("a")).toContain("users/a/history/2026-12-20");
});

it("약관 동의는 계정마다 따로 기록하고, 동의한 적이 없으면 없다고 알린다", async () => {
  who.uid = "a";
  expect(await cloud.fetchConsent()).toBeNull();
  await cloud.saveConsent("2026-12-17", "2026-12-17T00:00:00.000Z");
  expect(await cloud.fetchConsent()).toBe("2026-12-17");
  who.uid = "b";
  expect(await cloud.fetchConsent()).toBeNull();
});

it("지운 뒤에도 남은 것이 있으면 실패로 알린다", async () => {
  await fill("a");
  who.stuck = true;
  await expect(cloud.deleteEverything()).rejects.toThrow();
});

/** 한글과 사진이 섞인, 문서 하나의 크기 제한을 넘는 문서 */
const bigDoc = (mark: string) => [
  {
    type: "paragraph",
    content: [{ type: "text", text: `${mark} ${"가나다라마".repeat(90_000)}`, styles: {} }],
  },
  { type: "image", props: { url: `data:image/png;base64,${"A1b2".repeat(120_000)}` } },
];
const partsOf = (id: string) => left("a").filter((p) => p.startsWith(`users/a/docs/${id}/parts/`));

it("큰 문서는 여러 조각으로 나눠 저장하고, 읽으면 저장한 그대로 다시 합친다", async () => {
  who.uid = "a";
  const big = bigDoc("처음");
  await cloud.putDoc("big", big, 10);
  await cloud.putDoc("small", [{ type: "paragraph" }], 11);

  // 본체에는 내용 없이 조각 수만 있고, 조각마다 정해진 크기를 넘지 않는다.
  expect(data.get("users/a/docs/big")).toMatchObject({ savedAt: 10, partsKey: "10" });
  expect(data.get("users/a/docs/big")?.json).toBeUndefined();
  expect(partsOf("big").length).toBe(data.get("users/a/docs/big")?.parts);
  expect(partsOf("big").length).toBeGreaterThan(1);
  for (const p of partsOf("big"))
    expect((data.get(p)?.s as string).length).toBeLessThanOrEqual(300_000);
  // 작은 문서는 나누지 않는다.
  expect(partsOf("small")).toEqual([]);

  const all = await cloud.fetchAll();
  expect(all.docs.big).toEqual({ value: big, savedAt: 10 });
  expect(all.docs.small.value).toEqual([{ type: "paragraph" }]);
  expect((await cloud.fetchDocs(["big", "none"])).big.value).toEqual(big);
});

it("큰 문서를 다시 저장하면 예전 조각을 지우고, 작아지면 조각 없이 저장한다", async () => {
  who.uid = "a";
  await cloud.putDoc("big", bigDoc("처음"), 10);
  const next = [...bigDoc("고침"), { type: "paragraph" }];
  await cloud.putDoc("big", next, 20);
  expect(partsOf("big").every((p) => p.includes("/parts/20-"))).toBe(true);
  expect((await cloud.fetchAll()).docs.big).toEqual({ value: next, savedAt: 20 });

  // 본체가 조각을 가리키지 않게 되면, 남은 조각이 있어도 본체의 내용을 읽는다.
  await cloud.putDoc("big", [{ type: "paragraph" }], 30);
  expect(data.get("users/a/docs/big")?.parts).toBeUndefined();
  expect((await cloud.fetchAll()).docs.big).toEqual({
    value: [{ type: "paragraph" }],
    savedAt: 30,
  });
});

it("큰 문서를 지우면 조각까지 지운다", async () => {
  who.uid = "a";
  await cloud.putDoc("big", bigDoc("처음"), 10);
  await cloud.putDoc("keep", bigDoc("남김"), 11);
  await cloud.deleteDocs(["big"]);
  expect(left("a").filter((p) => p.includes("/docs/big"))).toEqual([]);
  expect((await cloud.fetchAll()).docs.keep.value).toEqual(bigDoc("남김"));
});

it("큰 문서를 지우다 조각이 남아도 불러오기는 막히지 않고, 다시 지우면 조각까지 없어진다", async () => {
  who.uid = "a";
  await cloud.putDoc("big", bigDoc("처음"), 10);
  await cloud.putDoc("keep", [{ type: "paragraph" }], 11);
  who.partsFail = true;
  await expect(cloud.deleteDocs(["big"])).rejects.toThrow();

  // 본체부터 지워서, 조각이 남았어도 읽을 문서로 보이지 않는다.
  expect(data.has("users/a/docs/big")).toBe(false);
  const all = await cloud.fetchAll();
  expect(Object.keys(all.docs)).toEqual(["keep"]);
  expect(all.broken).toEqual([]);
  expect(await cloud.fetchDocs(["big"])).toEqual({});

  who.partsFail = false;
  await cloud.deleteDocs(["big"]);
  expect(left("a").filter((p) => p.includes("/docs/big"))).toEqual([]);
});

it("조각이 빠진 문서가 하나 있어도 나머지는 읽고, 그 문서는 읽지 못한 것으로 알린다", async () => {
  who.uid = "a";
  await cloud.putDoc("big", bigDoc("처음"), 10);
  await cloud.putDoc("keep", bigDoc("남김"), 11);
  data.delete(partsOf("big")[0]);

  const all = await cloud.fetchAll();
  expect(all.docs.keep.value).toEqual(bigDoc("남김"));
  expect(all.docs.big).toBeUndefined();
  expect(all.broken).toEqual(["big"]);

  // 지울 때는 없는 문서로 보고, 남은 조각까지 지울 수 있다.
  expect(await cloud.fetchDocs(["big", "keep"])).toEqual({ keep: all.docs.keep });
  await cloud.deleteDocs(["big"]);
  expect(left("a").filter((p) => p.includes("/docs/big"))).toEqual([]);
  expect((await cloud.fetchAll()).broken).toEqual([]);
});
