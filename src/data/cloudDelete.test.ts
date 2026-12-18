// 회원 탈퇴 때 저장했던 것이 하나도 남지 않는지, 다른 계정은 그대로인지 확인한다.
// 실제로 저장하는 코드(cloud.ts)로 쓰고 지우면서, Firestore만 메모리에 흉내 낸다.
import { beforeEach, expect, it, vi } from "vitest";
import * as tree from "../model/tree";
import type { Workspace } from "../model/workspace";

const { data, who } = vi.hoisted(() => ({
  data: new Map<string, Record<string, unknown>>(),
  who: { uid: "a", stuck: false },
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
    setDoc: async (r: { path: string }, d: Record<string, unknown>) => void data.set(r.path, d),
    deleteDoc: async (r: { path: string }) => {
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

it("이전 기록은 90일이 지나면 지우고, 지운 노트의 문서는 새 기록에 넣지 않는다", async () => {
  who.uid = "a";
  const topic = tree.createTopic("노트");
  const value: Workspace = { topics: [topic], groups: [], activeId: topic.id };
  const day = 24 * 60 * 60 * 1000;
  for (const [name, days] of [
    ["old", 91],
    ["kept", 89],
  ] as const) {
    await cloud.saveHistory(name, value, { [topic.rootId]: [] });
    const path = `users/a/history/${name}`;
    data.set(path, { ...data.get(path), at: Date.now() - days * day });
  }
  const docs = { [topic.rootId]: { value: [1], savedAt: 1 }, gone: { value: [2], savedAt: 1 } };
  const state = { workspace: { value, savedAt: 1 }, docs, savedAt: 1 };
  expect(await cloud.saveDailyHistory(state)).toBe(true);
  expect(await cloud.saveDailyHistory(state)).toBe(false);
  const paths = left("a");
  expect(paths.some((p) => p.includes("/history/old"))).toBe(false);
  expect(paths).toContain("users/a/history/kept");
  expect(paths.some((p) => p.endsWith(`/docs/${topic.rootId}`))).toBe(true);
  expect(paths.some((p) => p.endsWith("/docs/gone"))).toBe(false);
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
