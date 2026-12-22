import {
  clear,
  createStore,
  del,
  delMany,
  get,
  getMany,
  keys,
  set,
  setMany,
  entries,
  update,
} from "idb-keyval";
import type { Workspace } from "../model/workspace";
import { GUEST, OWNER_UID } from "../config";
import { addGuestNotes } from "../model/guestNotes";
import { createGuide, createSample, type Notes } from "../model/sample";
import { CLOUD, deleteLogin } from "./firebase";
import * as cloud from "./cloud";
import { jsonBytes, USAGE_LIMIT } from "./usage";
import { reportError } from "./errorLog";

export type { Workspace };

// 이름을 MiNo로 바꿨지만 저장소 이름은 그대로 둔다.
// 바꾸면 이미 저장된 노트를 읽을 수 없게 된다.
let store = createStore("logic-note", "kv");
const GUEST_DB = "logic-note-guest";

/**
 * 이 창에서 쓸 브라우저 저장소를 연다. 한 브라우저를 여러 계정이 쓰거나 로그아웃한 뒤에
 * 다른 사람 노트가 보이지 않게, 계정마다 그리고 로그인 전(null)까지 따로 둔다.
 */
export function openStore(account: string | null) {
  if (account === OWNER_UID) store = createStore("logic-note", "kv");
  else store = createStore(account === null ? GUEST_DB : `logic-note-${account}`, "kv");
  lastLive = undefined;
  knownTrees = new Set();
}

/** 노트를 클라우드에 저장하는 중인지. 로그인하지 않았으면 이 브라우저에만 저장한다. */
const syncing = () => CLOUD && !GUEST;

/** 노트를 모두 지우는 중인지. 화면에 남아 있던 내용이 지운 뒤에 다시 저장되지 않게 막는다. */
let erasing = false;

const WORKSPACE_KEY = "workspace";
const DOC_PREFIX = "doc:";
/** 저장하지 못했을 때 띄우는 말. 어디에 저장하는지에 따라 다르다. */
export const SAVE_ERROR = CLOUD
  ? "이 기기에 저장하지 못했습니다. 새로고침해 주세요."
  : "저장하지 못했습니다. 저장 공간을 확인해 주세요.";

/** 마지막으로 저장한 시각 */
const SAVED_AT_KEY = "savedAt";

/** 처음 만들어진 빈 노트(주제 하나, 항목 하나, 문서 비었음)인지. 이런 건 다른 쪽 노트를 덮으면 안 된다. */
function isBlank(workspace: Workspace, rootDoc: unknown[] | undefined): boolean {
  if (workspace.topics.length !== 1) return false;
  if (Object.keys(workspace.topics[0].nodes).length !== 1) return false;
  return (rootDoc ?? []).every((b) => {
    const block = b as { content?: unknown; children?: unknown[] };
    const empty = !block.content || (Array.isArray(block.content) && block.content.length === 0);
    return empty && !block.children?.length;
  });
}

/** 예전에 저장 시각을 따로 남기지 않았던 노트는 항목의 마지막 수정 시각으로 대신한다. */
function lastEdit(workspace: Workspace): number {
  let latest = 0;
  for (const t of workspace.topics) {
    for (const n of Object.values(t.nodes))
      latest = Math.max(latest, n.updatedAt ?? n.createdAt ?? 0);
  }
  return latest;
}

export async function loadWorkspace(): Promise<Workspace | undefined> {
  if (GUEST) return (guestLoad ??= loadGuest());
  if (CLOUD) return loadCloud();
  return get<Workspace>(WORKSPACE_KEY, store);
}

const liveIds = (workspace: Workspace | undefined) =>
  new Set(workspace?.topics.flatMap((t) => Object.keys(t.nodes)) ?? []);

/** 마지막으로 저장한 트리에 있던 항목. 무엇을 지웠고 무엇을 되살렸는지 가리는 데 쓴다. */
let lastLive: Set<string> | undefined;

export async function saveWorkspace(workspace: Workspace) {
  if (erasing) return;
  const savedAt = Date.now();
  const write = () =>
    setMany(
      [
        [WORKSPACE_KEY, workspace],
        [SAVED_AT_KEY, savedAt],
      ],
      store,
    );
  if (!syncing()) return write();

  // 지운 항목의 문서는 클라우드에서도 지우고, 실행 취소로 되살린 항목의 문서는 다시 올린다.
  const live = liveIds(workspace);
  const before = lastLive ?? liveIds(await get<Workspace>(WORKSPACE_KEY, store));
  lastLive = live;
  const removed = [...before].filter((id) => !live.has(id));
  const added = [...live].filter((id) => !before.has(id));
  const restored: StampedDocs = {};
  if (added.length) {
    const docs = await getMany<unknown[]>(
      added.map((id) => DOC_PREFIX + id),
      store,
    );
    added.forEach((id, i) => {
      if (docs[i]) restored[id] = { value: docs[i], savedAt };
    });
  }
  if (removed.length || added.length) await markGone(removed, added);
  await write();
  await markLocal(null, Object.keys(restored), savedAt);
  // 올리는 순서가 뒤바뀌지 않게 하나씩 보낸다. 이 기기에는 이미 저장했으므로 기다리지 않는다.
  const send = () => sendWorkspace(workspace, live, restored, savedAt);
  sending = sending.then(send).catch((e) => reportError(e, "cloud upload"));
}

let sending: Promise<void> = Promise.resolve();

/**
 * 이 창이 클라우드에 있다고 아는 트리의 저장 시각. 클라우드의 트리가 이 중에 없으면
 * 다른 기기가 그사이 트리를 고친 것이다.
 */
let knownTrees = new Set<number>();

/**
 * 트리를 클라우드에 올린다. 창을 오래 열어 두면 그사이 다른 기기가 고친 트리를 모르는 채
 * 예전 트리로 덮어쓰게 되므로, 올리기 전에 클라우드의 트리를 보고 다른 기기 것이면 충돌 기록으로 남긴다.
 */
async function sendWorkspace(
  workspace: Workspace,
  live: Set<string>,
  restored: StampedDocs,
  savedAt: number,
) {
  const from = store;
  let back: string[];
  try {
    back = await keepOtherTree(live);
  } catch (e) {
    // 남기지 못했으면 덮어쓰지 않는다. 이 기기에는 저장돼 있어서 다음에 저장하거나 열 때 다시 올린다.
    reportError(e, "cloud conflict history");
    reportCloudError(
      "클라우드에 올리지 못했습니다. 이 기기에는 저장돼 있어서, 다시 열면 다시 올립니다.",
    );
    return;
  }
  if (from !== store || erasing) return;
  // 다른 기기가 지운 항목이 이 트리로 되살아나면, 문서도 같이 올려야 빈 문서가 되지 않는다.
  const more = back.filter((id) => !restored[id]);
  if (more.length) {
    const docs = await getMany<unknown[]>(
      more.map((id) => DOC_PREFIX + id),
      from,
    );
    more.forEach((id, i) => {
      if (docs[i]) restored[id] = { value: docs[i], savedAt };
    });
  }
  const ids = Object.keys(restored);
  knownTrees.add(savedAt);
  const put = ids.length
    ? cloud.putMany({ value: workspace, savedAt }, restored, savedAt)
    : cloud.putWorkspace(workspace, savedAt);
  // 트리가 올라간 뒤에 문서를 지운다. 먼저 지우면 다른 기기가 그 문서를 다시 올린다.
  void upload(put, null, ids, savedAt).then((ok) => {
    if (ok) return flushGone();
  });
}

/**
 * 클라우드의 트리가 다른 기기에서 고친 것이면 충돌 기록으로 남긴다. 그 트리에만 있는 항목은 문서까지 남긴다.
 * 이 기기의 트리에만 있는 항목(다른 기기가 지웠거나 이 기기가 새로 만든 것)을 돌려준다.
 * 클라우드를 읽지 못하면(인터넷이 끊겼으면) 확인하지 않고 넘어간다.
 */
async function keepOtherTree(live: Set<string>): Promise<string[]> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return [];
  let remote: cloud.Stamped<Workspace> | null;
  try {
    remote = await cloud.fetchWorkspace();
  } catch {
    return [];
  }
  if (!remote || knownTrees.has(remote.savedAt)) return [];
  const info = await get<SyncInfo>(SYNC_KEY, store);
  knownTrees.add(remote.savedAt);
  if (remote.savedAt === info?.workspace?.synced) return [];
  try {
    const theirs = liveIds(remote.value);
    const only = [...theirs].filter((id) => !live.has(id));
    const docs = only.length ? await cloud.fetchDocs(only) : {};
    await cloud.saveHistory(
      `conflict-${cloud.stamp()}`,
      remote.value,
      Object.fromEntries(Object.entries(docs).map(([id, d]) => [id, d.value])),
    );
    return [...live].filter((id) => !theirs.has(id));
  } catch (e) {
    knownTrees.delete(remote.savedAt);
    throw e;
  }
}

export const loadDoc = (nodeId: string) => get<unknown[]>(DOC_PREFIX + nodeId, store);

export async function saveDoc(nodeId: string, blocks: unknown[]) {
  if (erasing) return;
  const savedAt = Date.now();
  await setMany(
    [
      [DOC_PREFIX + nodeId, blocks],
      [SAVED_AT_KEY, savedAt],
    ],
    store,
  );
  if (syncing()) {
    await markLocal(undefined, [nodeId], savedAt);
    void upload(cloud.putDoc(nodeId, blocks, savedAt), undefined, [nodeId], savedAt);
  }
}

/** 이 브라우저에 저장된 노트(주제 목록과 모든 문서)가 차지하는 크기 */
export async function storedBytes(): Promise<number> {
  let bytes = 0;
  for (const [key, value] of await entries<string, unknown>(store)) {
    if (key === WORKSPACE_KEY || key.startsWith(DOC_PREFIX)) bytes += jsonBytes(value);
  }
  return bytes;
}

/** 두 기기에서 따로 고쳐 밀려난 내용을 서버에서 읽는다. 클라우드에 저장하지 않을 때는 없다. */
export const loadConflicts = async () => (syncing() ? cloud.listConflicts() : []);

/** 밀려난 내용 하나를 서버에서 지운다. */
export const removeConflict = (name: string) => cloud.deleteConflict(name);

/** 저장 공간을 다 썼는지. 다 썼으면 새 마인드맵과 문서를 만들지 못하게 한다. */
export const storageFull = async () => (await storedBytes()) >= USAGE_LIMIT;

/** 검색에 쓰려고 모든 문서를 항목 id별로 읽는다. */
export async function loadAllDocs(): Promise<Record<string, unknown[]>> {
  const docs: Record<string, unknown[]> = {};
  for (const [key, value] of await entries<string, unknown[]>(store)) {
    if (key.startsWith(DOC_PREFIX)) docs[key.slice(DOC_PREFIX.length)] = value;
  }
  return docs;
}

/**
 * 트리에서 지워진 항목의 문서를 정리한다.
 * 실행 취소로 되살릴 수 있도록 삭제 시점이 아니라 다음 시작 때 호출한다.
 */
export async function removeOrphanDocs(workspace: Workspace) {
  const live = new Set(workspace.topics.flatMap((t) => Object.keys(t.nodes)));
  const all = await keys<string>(store);
  await Promise.all(
    all
      .filter((k) => k.startsWith(DOC_PREFIX) && !live.has(k.slice(DOC_PREFIX.length)))
      .map((k) => del(k, store)),
  );
}

// ───────────── 로그인하지 않은 방문자 ─────────────

/** 처음 넣어 준 예시 그대로. 계정으로 옮길 때 무엇을 고쳤는지 가리는 데 쓴다. */
const SEED_KEY = "seed";
/** 개발 모드는 두 번 불러서, 예시를 두 벌 만들지 않게 한 번만 읽는다. */
let guestLoad: Promise<Workspace> | undefined;

let introId: string | undefined;

/** 이번에 처음 채운 사용법에서 펼쳐 둘 소개 문서. 전에 채워 둔 노트를 열 때는 없다. */
export function introDoc(): string | undefined {
  return introId;
}

/** 이 브라우저에 로그인 없이 쓰던 노트(예시 포함)가 이미 있는지. 없으면 처음 온 방문자다. */
export async function hasGuestNotes(): Promise<boolean> {
  return Boolean(await get<Workspace>(WORKSPACE_KEY, store));
}

async function loadGuest(): Promise<Workspace> {
  const saved = await get<Workspace>(WORKSPACE_KEY, store);
  if (saved) return saved;
  const sample = createSample();
  introId = sample.introId;
  await setMany(
    [
      [WORKSPACE_KEY, sample.workspace],
      [SEED_KEY, sample],
      ...Object.entries(sample.docs).map(
        ([id, doc]) => [DOC_PREFIX + id, doc] as [string, unknown[]],
      ),
    ],
    store,
  );
  return sample.workspace;
}

/** 저장 공간이 모자라 노트를 더하지 못했을 때의 오류 이름 */
export const STORAGE_FULL = "storage-full";

/**
 * 로그인 전에 이 브라우저에서 쓴 노트를 계정 노트 뒤에 붙인 모습. 가져올 게 없으면 null.
 * 로그인해도 저절로 옮기지 않는다. 여럿이 쓰는 컴퓨터에서 남이 쓴 노트가 내 계정에 섞이지 않게,
 * 본인이 고른 노트만 옮긴다(addNotes → dropGuestNotes). only를 주면 고른 주제만 붙인다.
 */
export async function readGuestNotes(
  account: Workspace | undefined,
  only?: ReadonlySet<string>,
): Promise<(Notes & { count: number }) | null> {
  if (!syncing()) return null;
  // 한 번에 통째로 읽는다. 나눠 읽으면 다른 탭이 옮기고 비우는 사이에 트리만 읽혀서,
  // 문서가 빈 노트를 옮기게 된다.
  const saved = new Map(await entries<string, unknown>(createStore(GUEST_DB, "kv")));
  const workspace = saved.get(WORKSPACE_KEY) as Workspace | undefined;
  if (!workspace) return null;
  const guest: Notes = { workspace, docs: {} };
  for (const [key, value] of saved) {
    if (key.startsWith(DOC_PREFIX)) guest.docs[key.slice(DOC_PREFIX.length)] = value as unknown[];
  }
  return addGuestNotes(account, guest, saved.get(SEED_KEY) as Notes | undefined, only);
}

/**
 * 계정으로 가져온 주제를 로그인 전 노트에서 뺀다. 고르지 않은 노트는 남겨서 나중에도 가져올 수 있다.
 * 더 가져올 게 없으면 통째로 비워서, 다시 로그아웃했을 때 예시가 새로 들어가게 한다.
 */
export async function dropGuestNotes(account: Workspace, ids: string[]) {
  const guestStore = createStore(GUEST_DB, "kv");
  const guest = await get<Workspace>(WORKSPACE_KEY, guestStore);
  if (!guest) return;
  const gone = new Set(ids);
  const topics = guest.topics.filter((t) => !gone.has(t.id));
  if (topics.length) {
    const docs = guest.topics
      .filter((t) => gone.has(t.id))
      .flatMap((t) => Object.keys(t.nodes).map((id) => DOC_PREFIX + id));
    const activeId = topics.some((t) => t.id === guest.activeId) ? guest.activeId : topics[0].id;
    await set(WORKSPACE_KEY, { ...guest, topics, activeId }, guestStore);
    await delMany(docs, guestStore);
    if (await readGuestNotes(account)) return;
  }
  await clear(guestStore);
}

/**
 * 노트를 더한 모습(트리 전체와 새로 생긴 문서)을 저장하고 클라우드에 올린다.
 * 트리와 문서를 이 기기에 한꺼번에 써서, 중간에 창을 닫아도 문서 없는 노트가 남지 않는다.
 */
export async function addNotes(added: Notes) {
  if (erasing) return;
  if ((await storedBytes()) + jsonBytes(added.docs) > USAGE_LIMIT) throw new Error(STORAGE_FULL);
  const at = Date.now();
  const ids = Object.keys(added.docs);
  const writes: [string, unknown][] = [
    [WORKSPACE_KEY, added.workspace],
    [SAVED_AT_KEY, at],
    ...ids.map((id) => [DOC_PREFIX + id, added.docs[id]] as [string, unknown[]]),
  ];
  if (!syncing()) return setMany(writes, store);
  const info: SyncInfo = (await get<SyncInfo>(SYNC_KEY, store)) ?? { docs: {} };
  info.workspace = { at, synced: info.workspace?.synced ?? 0 };
  for (const id of ids) info.docs[id] = { at, synced: 0 };
  await setMany([...writes, [SYNC_KEY, info]], store);
  lastLive = liveIds(added.workspace);
  knownTrees.add(at);
  const docs = Object.fromEntries(ids.map((id) => [id, { value: added.docs[id], savedAt: at }]));
  void upload(cloud.putMany({ value: added.workspace, savedAt: at }, docs, at), null, ids, at);
}

// ───────────── 백업 파일 ─────────────

export interface Backup extends Notes {
  /** 예전에 내보낸 파일은 이름을 바꾸기 전 표시(logic-note)를 달고 있다. */
  app: "mino" | "logic-note";
  version: 1;
  exportedAt?: string;
}

/** 지금 노트 전체를 파일 하나로 내보낼 모습. 지운 노트의 문서는 뺀다. */
export async function createBackup(workspace: Workspace): Promise<Backup> {
  const live = new Set(workspace.topics.flatMap((t) => Object.keys(t.nodes)));
  const docs: Backup["docs"] = {};
  for (const [id, doc] of Object.entries(await loadAllDocs())) if (live.has(id)) docs[id] = doc;
  return { app: "mino", version: 1, exportedAt: new Date().toISOString(), workspace, docs };
}

/** 백업 파일에서 읽은 값이 제대로 된 노트인지 보고, 맞으면 노트만 꺼낸다. 아니면 null. */
export function parseBackup(value: unknown): Notes | null {
  const b = value as Partial<Backup> | null;
  if (b?.app !== "mino" && b?.app !== "logic-note") return null;
  const topics = b.workspace?.topics;
  if (!Array.isArray(topics) || !topics.length) return null;
  if (!b.docs || typeof b.docs !== "object" || Array.isArray(b.docs)) return null;
  for (const t of topics) {
    if (typeof t?.id !== "string" || !t.nodes?.[t.rootId]) return null;
    for (const n of Object.values(t.nodes)) {
      if (typeof n?.title !== "string" || !Array.isArray(n.children)) return null;
      if (n.children.some((c) => !t.nodes[c])) return null;
    }
  }
  if (Object.values(b.docs).some((d) => !Array.isArray(d))) return null;
  return {
    workspace: {
      ...b.workspace!,
      topics: topics.map((t) => (t.nodes[t.selectedId] ? t : { ...t, selectedId: t.rootId })),
      groups: Array.isArray(b.workspace!.groups) ? b.workspace!.groups : [],
    },
    docs: b.docs,
  };
}

/**
 * 회원 탈퇴. 본인 확인을 마친 뒤에 부른다.
 * 클라우드를 다 지우기 전에 실패하면 이 기기의 노트는 그대로 남는다.
 * 로그인 계정을 먼저 지우면 노트를 지울 권한이 없어져서, 계정은 맨 마지막에 지운다.
 */
export async function deleteAccount() {
  if (!syncing()) throw new Error("not signed in");
  erasing = true;
  try {
    await cloud.deleteEverything();
    await clear(store);
    await deleteLogin();
  } catch (e) {
    erasing = false;
    throw e;
  }
}

// ───────────── 클라우드(Firestore) 저장 ─────────────
//
// 클라우드가 진짜 저장소이고 브라우저 저장소는 캐시다. 트리와 문서마다
// '이 기기에서 마지막으로 고친 시각(at)'과 '클라우드와 마지막으로 맞춘 시각(synced)'을 기억해서,
// 열 때마다 항목별로 더 나중에 고친 쪽을 따른다.
// 두 기기에서 따로 고쳐 한쪽이 밀려나면, 밀려난 쪽을 클라우드 history(conflict-*)에 남긴다.

const SYNC_KEY = "sync";

interface SyncMark {
  at: number;
  synced: number;
}

interface SyncInfo {
  workspace?: SyncMark;
  docs: Record<string, SyncMark>;
}

/** 클라우드 쪽에서 마지막으로 본 저장 시각. 다른 기기에서 고쳤는지 가릴 때 쓴다. */
let seenSavedAt = 0;
let reportCloudError: (message: string) => void = () => {};

/** 클라우드에 올리다 실패했을 때 알릴 곳. */
export function onCloudError(fn: (message: string) => void) {
  reportCloudError = fn;
}

/** 이 기기에서 고친 시각을 적는다. workspace가 null이면 트리도, undefined면 문서만. */
async function markLocal(workspace: null | undefined, docIds: string[], at: number) {
  await update<SyncInfo>(
    SYNC_KEY,
    (old) => {
      const info: SyncInfo = old ?? { docs: {} };
      if (workspace === null) info.workspace = { at, synced: info.workspace?.synced ?? 0 };
      for (const id of docIds) info.docs[id] = { at, synced: info.docs[id]?.synced ?? 0 };
      return info;
    },
    store,
  );
}

async function markSynced(workspace: null | undefined, docIds: string[], at: number) {
  seenSavedAt = Math.max(seenSavedAt, at);
  await update<SyncInfo>(
    SYNC_KEY,
    (old) => {
      const info: SyncInfo = old ?? { docs: {} };
      const bump = (m: SyncMark | undefined): SyncMark => ({
        at: Math.max(m?.at ?? 0, at),
        synced: Math.max(m?.synced ?? 0, at),
      });
      if (workspace === null) info.workspace = bump(info.workspace);
      for (const id of docIds) info.docs[id] = bump(info.docs[id]);
      return info;
    },
    store,
  );
}

/**
 * 클라우드에 올리는 건 기다리지 않는다. 인터넷이 끊겨 있으면 Firestore가 연결될 때까지 붙들고 있다가 올리고,
 * 그 전에 창을 닫아도 다음에 열 때 이 기기 쪽이 더 나중이라 다시 올라간다.
 */
function upload(
  write: Promise<void>,
  workspace: null | undefined,
  docIds: string[],
  at: number,
): Promise<boolean> {
  return write
    .then(() => markSynced(workspace, docIds, at))
    .then(
      () => true,
      (e) => {
        reportError(e, "cloud upload");
        reportCloudError(
          "클라우드에 올리지 못했습니다. 이 기기에는 저장돼 있어서, 다시 열면 다시 올립니다.",
        );
        return false;
      },
    );
}

// ───────────── 지운 문서 ─────────────
//
// 항목을 지우면 그 문서를 클라우드에서도 바로 지운다. 지울 문서는 이 기기에 적어 두어서,
// 인터넷이 끊겼거나 지우다 실패해도 다음에 저장하거나 열 때 다시 지운다.
// 이 기기의 문서는 실행 취소로 되살릴 수 있게 다음에 열 때까지 남겨 둔다.

const GONE_KEY = "gone";

/** 클라우드에서 지울 문서. 값은 이 기기가 그 문서를 클라우드와 마지막으로 맞춘 시각이다. */
type Gone = Record<string, number>;

/** 지운 항목을 지울 문서로 적고, 되살린 항목은 뺀다. 문서가 없던 항목은 적지 않는다. */
async function markGone(removed: string[], restored: string[]) {
  const info = await get<SyncInfo>(SYNC_KEY, store);
  const saved = new Set(await keys<string>(store));
  const gone = removed.filter((id) => info?.docs[id] || saved.has(DOC_PREFIX + id));
  await update<Gone>(
    GONE_KEY,
    (old) => {
      const next: Gone = { ...old };
      for (const id of gone) next[id] = info?.docs[id]?.synced ?? 0;
      for (const id of restored) delete next[id];
      return next;
    },
    store,
  );
  // 지운 문서는 고친 시각도 잊는다. 남겨 두면 다음에 열 때 올리지 못한 글로 보인다.
  if (gone.length) {
    await update<SyncInfo>(
      SYNC_KEY,
      (old) => {
        const next: SyncInfo = old ?? { docs: {} };
        for (const id of gone) delete next.docs[id];
        return next;
      },
      store,
    );
  }
}

let flushing: Promise<void> = Promise.resolve();

/** 지울 문서를 클라우드에서 지운다. 한 번에 하나씩 돌린다. */
function flushGone(): Promise<void> {
  flushing = flushing.then(deleteGone, deleteGone);
  return flushing;
}

async function deleteGone() {
  if (!syncing() || erasing) return;
  const from = store;
  const gone = (await get<Gone>(GONE_KEY, from)) ?? {};
  const ids = Object.keys(gone);
  if (!ids.length) return;
  try {
    // 다른 기기가 그사이 고친 문서는 지우기 전에 충돌 기록으로 남긴다.
    const remote = await cloud.fetchDocs(ids);
    const mine = await getMany<unknown[]>(
      ids.map((id) => DOC_PREFIX + id),
      from,
    );
    const lost: Record<string, unknown[]> = {};
    ids.forEach((id, i) => {
      const c = remote[id];
      if (!c || c.savedAt <= gone[id]) return;
      if (JSON.stringify(c.value) !== JSON.stringify(mine[i])) lost[id] = c.value;
    });
    if (Object.keys(lost).length) await cloud.saveHistory(`conflict-${cloud.stamp()}`, null, lost);
    await cloud.deleteDocs(ids);
    let after: Gone = {};
    await update<Gone>(
      GONE_KEY,
      (old) => {
        after = { ...old };
        const next: Gone = { ...old };
        for (const id of ids) if (next[id] === gone[id]) delete next[id];
        return next;
      },
      from,
    );
    // 지우는 사이에 실행 취소로 되살린 문서는 다시 올린다.
    const back = ids.filter((id) => !(id in after));
    if (back.length && from === store) {
      const at = Date.now();
      // 되살린 뒤 고쳤을 수 있으니, 지우기 전에 읽어 둔 것이 아니라 지금 내용을 올린다.
      const now = await getMany<unknown[]>(
        back.map((id) => DOC_PREFIX + id),
        from,
      );
      const docs: StampedDocs = {};
      back.forEach((id, i) => {
        if (now[i]) docs[id] = { value: now[i], savedAt: at };
      });
      const again = Object.keys(docs);
      if (again.length) {
        await markLocal(undefined, again, at);
        void upload(cloud.putMany(null, docs, at), undefined, again, at);
      }
    }
  } catch (e) {
    // 적어 둔 것은 그대로 남아서 다음에 다시 지운다.
    reportError(e, "cloud delete");
  }
}

// 인터넷이 다시 연결되면 지우지 못한 문서를 다시 지운다.
if (typeof window !== "undefined" && typeof window.addEventListener === "function")
  window.addEventListener("online", () => void flushGone());

/** 다른 기기에서 그 뒤에 고친 게 있는지. 있으면 새로 불러와야 한다. */
export async function hasRemoteChanges(): Promise<boolean> {
  if (!syncing()) return false;
  return (await cloud.fetchSavedAt()) > seenSavedAt;
}

const KEEP_DELETED_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * 클라우드에 남은 문서 중 어느 트리에도 없고, 고친 지 30일이 넘은 것.
 * 지운 문서는 지울 때 바로 지우므로(deleteGone), 여기서는 그때 지우지 못하고 남은 것만 치운다.
 * 다른 기기에서 방금 만든 항목은 트리보다 문서가 먼저 올라올 수 있어서 최근 것은 건드리지 않는다.
 * 트리를 제대로 읽지 못했을 때는 아무것도 고르지 않는다.
 */
export function oldDocs(
  remote: Pick<cloud.CloudState, "workspace" | "docs">,
  workspace: Workspace | undefined,
  now = Date.now(),
): string[] {
  if (!remote.workspace || !workspace) return [];
  const trees = [remote.workspace.value, workspace];
  if (trees.some((w) => isBlank(w, remote.docs[w.topics[0].rootId]?.value))) return [];
  const live = new Set(trees.flatMap((w) => w.topics.flatMap((t) => Object.keys(t.nodes))));
  return Object.entries(remote.docs)
    .filter(([id, d]) => !live.has(id) && d.savedAt < now - KEEP_DELETED_MS)
    .map(([id]) => id);
}

type StampedDocs = Record<string, cloud.Stamped<unknown[]>>;

const PRUNED_KEY = "pruned";

/** 기한이 지난 예전 모습을 정리한다. 목록을 통째로 읽어야 해서 이 기기에서 하루에 한 번만 한다. */
async function pruneHistoryDaily() {
  try {
    const day = new Date().toDateString();
    if ((await get<string>(PRUNED_KEY, store)) === day) return;
    await cloud.pruneHistory();
    await set(PRUNED_KEY, day, store);
  } catch (e) {
    reportError(e, "cloud history clean up");
  }
}

async function loadCloud(): Promise<Workspace | undefined> {
  const local = await get<Workspace>(WORKSPACE_KEY, store);
  let remote: cloud.CloudState;
  try {
    remote = await cloud.fetchAll();
  } catch (e) {
    // 인터넷이 끊겼으면 이 기기에 있는 걸로 연다. 이 기기에도 없으면 열지 않는다
    // (빈 노트로 시작했다가 연결되는 순간 클라우드 노트를 덮으면 안 되니까).
    if (local) return local;
    throw e;
  }
  seenSavedAt = remote.savedAt;
  void pruneHistoryDaily();
  // 조각이 빠져 읽지 못한 문서는 이번에는 건드리지 않는다(다른 기기가 쓰는 중일 수 있다).
  const broken = new Set(remote.broken);
  if (broken.size) reportError(new Error(`unreadable docs: ${broken.size}`), "cloud broken doc");

  const info: SyncInfo = (await get<SyncInfo>(SYNC_KEY, store)) ?? { docs: {} };
  const gone = (await get<Gone>(GONE_KEY, store)) ?? {};
  /** 클라우드 저장 전에 쓰던 노트는 시각을 따로 안 남겨서, 마지막 저장 시각으로 대신한다. */
  const legacyAt = (await get<number>(SAVED_AT_KEY, store)) ?? (local ? lastEdit(local) : 0);
  const localDocs: Record<string, unknown[]> = {};
  for (const [key, value] of await entries<string, unknown[]>(store)) {
    if (key.startsWith(DOC_PREFIX)) localDocs[key.slice(DOC_PREFIX.length)] = value;
  }

  let pushWorkspace: cloud.Stamped<Workspace> | null = null;
  let pullWorkspace: cloud.Stamped<Workspace> | null = null;
  const pushDocs: StampedDocs = {};
  const pullDocs: StampedDocs = {};
  let lostWorkspace: Workspace | null = null;
  const lostDocs: Record<string, unknown[]> = {};

  // 트리. 처음 만들어진 빈 노트는 다른 쪽 노트를 덮지 않는다.
  const cw = remote.workspace;
  const localBlank = !local || isBlank(local, localDocs[local.topics[0].rootId]);
  const cloudBlank = !cw || isBlank(cw.value, remote.docs[cw.value.topics[0].rootId]?.value);
  const wsAt = info.workspace?.at ?? legacyAt;
  const wsSynced = info.workspace?.synced ?? 0;
  let workspace = local;
  if (
    local &&
    (!cw || (cloudBlank && !localBlank) || (!localBlank && !cloudBlank && wsAt > cw.savedAt))
  ) {
    if (cw && !cloudBlank && cw.savedAt > wsSynced) lostWorkspace = cw.value;
    pushWorkspace = { value: local, savedAt: wsAt || Date.now() };
  } else if (cw && (!local || (localBlank && !cloudBlank) || cw.savedAt > wsAt)) {
    if (local && !localBlank && wsAt > wsSynced) lostWorkspace = local;
    pullWorkspace = cw;
    workspace = cw.value;
  }

  // 문서. 지금 트리에 없는 항목의 문서는 받지도 올리지도 않는다(지운 문서가 되살아나지 않게).
  const live = liveIds(workspace);
  for (const id of new Set([...Object.keys(localDocs), ...Object.keys(remote.docs)])) {
    const l = localDocs[id];
    const c = remote.docs[id];
    const at = info.docs[id]?.at ?? 0;
    const synced = info.docs[id]?.synced ?? 0;
    // 없는 문서로 보고 이 기기 것을 올리면 다른 기기가 쓰던 내용을 덮는다. 올리지도 받지도 않는다.
    if (broken.has(id)) continue;
    if (workspace && !live.has(id)) {
      // 다른 기기에서 지운 문서를 이 기기에서 고치고 있었으면, 고친 내용을 남긴다.
      if (l && !(id in gone) && at > synced) lostDocs[id] = l;
      continue;
    }
    if (l && (!c || at > c.savedAt)) {
      if (c && c.savedAt > synced) lostDocs[id] = c.value;
      pushDocs[id] = { value: l, savedAt: at || legacyAt || Date.now() };
    } else if (c && live.has(id) && (!l || c.savedAt > at)) {
      if (l && at > synced) lostDocs[id] = l;
      pullDocs[id] = c;
    }
  }

  // 밀려난 트리에만 있던 항목은 문서까지 같이 남긴다. 그래야 나중에 정리해도 되찾을 수 있다.
  for (const id of lostWorkspace?.topics.flatMap((t) => Object.keys(t.nodes)) ?? []) {
    const doc = remote.docs[id]?.value ?? localDocs[id];
    if (!live.has(id) && doc && !lostDocs[id]) lostDocs[id] = doc;
  }

  // 올릴 것은 시각을 하나로 맞춘다(올라간 뒤 맞춘 시각으로 같이 적으려고).
  const pushIds = Object.keys(pushDocs);
  const pushAt = Math.max(
    pushWorkspace?.savedAt ?? 0,
    ...Object.values(pushDocs).map((d) => d.savedAt),
  );
  if (pushWorkspace) pushWorkspace.savedAt = pushAt;
  for (const d of Object.values(pushDocs)) d.savedAt = pushAt;

  // 지금 본 클라우드 트리와 이제 올릴 트리는 이 창이 아는 트리다.
  if (cw) knownTrees.add(cw.savedAt);
  if (pushWorkspace) knownTrees.add(pushAt);

  // 받은 것은 이 기기 저장소에 쓴다.
  const writes: [string, unknown][] = Object.entries(pullDocs).map(([id, d]) => [
    DOC_PREFIX + id,
    d.value,
  ]);
  if (pullWorkspace)
    writes.push([WORKSPACE_KEY, pullWorkspace.value], [SAVED_AT_KEY, pullWorkspace.savedAt]);
  if (writes.length) await setMany(writes, store);
  await update<SyncInfo>(
    SYNC_KEY,
    (old) => {
      const next: SyncInfo = old ?? { docs: {} };
      const pulled = (d: cloud.Stamped<unknown>): SyncMark => ({
        at: d.savedAt,
        synced: d.savedAt,
      });
      const pushed = (d: cloud.Stamped<unknown>, m?: SyncMark): SyncMark => ({
        at: d.savedAt,
        synced: m?.synced ?? 0,
      });
      if (pullWorkspace) next.workspace = pulled(pullWorkspace);
      if (pushWorkspace) next.workspace = pushed(pushWorkspace, next.workspace);
      for (const [id, d] of Object.entries(pullDocs)) next.docs[id] = pulled(d);
      for (const [id, d] of Object.entries(pushDocs)) next.docs[id] = pushed(d, next.docs[id]);
      return next;
    },
    store,
  );

  // 밀려난 쪽은 클라우드 history에 남긴다.
  if (lostWorkspace || Object.keys(lostDocs).length) {
    cloud
      .saveHistory(`conflict-${cloud.stamp()}`, lostWorkspace, lostDocs)
      .catch((e) => reportError(e, "cloud conflict history"));
  }

  // 지우려던 문서가 지금 트리에 다시 있으면(다른 기기 쪽 트리를 받았으면) 지우지 않는다.
  if (workspace) {
    lastLive = live;
    if (Object.keys(gone).some((id) => live.has(id))) {
      await update<Gone>(
        GONE_KEY,
        (old) => Object.fromEntries(Object.entries(old ?? {}).filter(([id]) => !live.has(id))),
        store,
      );
    }
  }

  // 이 기기 쪽이 더 나중인 것은 올린다. 지울 문서는 트리가 올라간 뒤에 지운다.
  if (pushWorkspace || pushIds.length) {
    void upload(
      cloud.putMany(pushWorkspace, pushDocs, pushAt),
      pushWorkspace ? null : undefined,
      pushIds,
      pushAt,
    ).then((ok) => {
      if (ok) return flushGone();
    });
  } else void flushGone();

  // 지운 노트의 문서를 정리한다.
  const old = oldDocs(remote, workspace);
  if (old.length) cloud.deleteDocs(old).catch((e) => reportError(e, "cloud clean up"));
  // 처음 가입한 계정은 빈 화면 대신 사용법 하나로 시작한다. 클라우드에 문서가 하나라도 있으면
  // 트리만 잃은 계정일 수 있어서 넣지 않는다(새 트리가 생기면 남은 문서가 정리될 수 있다).
  if (local || cw || Object.keys(remote.docs).length || broken.size) return workspace;
  const guide = createGuide();
  introId = guide.introId;
  await addNotes(guide);
  return guide.workspace;
}
