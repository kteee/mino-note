import { clear, createStore, del, get, keys, set, setMany, entries, update } from "idb-keyval";
import type { Workspace } from "../model/workspace";
import { READ_ONLY } from "../config";
import { CLOUD } from "./firebase";
import * as cloud from "./cloud";

export type { Workspace };

export interface Backup {
  app: "logic-note";
  version: 1;
  workspace: Workspace;
  docs: Record<string, unknown[]>;
}

// 이름을 트리로그로 바꿨지만 저장소 이름과 백업 표시는 그대로 둔다.
// 바꾸면 이미 저장된 노트와 예전 백업 파일을 읽을 수 없게 된다.
const store = createStore("logic-note", "kv");
const WORKSPACE_KEY = "workspace";
const DOC_PREFIX = "doc:";
/** 자동 백업 폴더. 브라우저가 폴더 접근 권한째로 기억해 둘 수 있게 그대로 저장한다. */
const BACKUP_DIR_KEY = "backupDir";

export const loadBackupDir = () => get<FileSystemDirectoryHandle>(BACKUP_DIR_KEY, store);
export const saveBackupDir = (dir: FileSystemDirectoryHandle) => set(BACKUP_DIR_KEY, dir, store);
export const clearBackupDir = () => del(BACKUP_DIR_KEY, store);

/** 공개 빌드에서 읽어 온 노트. 문서도 여기서 꺼낸다. */
let published: Backup | null = null;

/** 공개 빌드는 배포에 함께 올린 백업 파일(public/notes.json)을 읽는다. */
export async function loadPublished(): Promise<Backup> {
  const res = await fetch(`${import.meta.env.BASE_URL}notes.json`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`notes.json ${res.status}`);
  const data: unknown = await res.json();
  if (!isBackup(data)) throw new Error("notes.json is not a backup");
  published = data;
  return data;
}

/**
 * 개발 서버로 열었을 때는 노트를 서버의 data 폴더에 파일로도 저장한다(scripts/file-store.mjs).
 * 브라우저 저장소는 사이트 데이터 삭제 등으로 통째로 사라질 수 있어서, 파일 쪽을 진짜 저장소로 삼는다.
 * 시험용 모드(--mode test, vitest)와 공개 빌드는 파일을 건드리지 않는다.
 */
const FILE_STORE = import.meta.env.MODE === "development" && !READ_ONLY && !CLOUD;
/** 저장하지 못했을 때 띄우는 말. 어디에 저장하는지에 따라 다르다. */
export const SAVE_ERROR = CLOUD
  ? "이 기기에 저장하지 못했어요. 새로고침해 주세요."
  : FILE_STORE
    ? "파일에 저장하지 못했어요. 트리로그 서버가 켜져 있는지 확인해 주세요. (브라우저에는 저장돼 있어서, 서버를 켜고 새로고침하면 파일에도 저장돼요)"
    : "저장하지 못했어요. 저장 공간을 확인해 주세요.";

/** 마지막으로 저장한 시각. 브라우저와 파일 중 어느 쪽이 최신인지 가릴 때 쓴다. */
const SAVED_AT_KEY = "savedAt";

interface FileSnapshot {
  workspace: Workspace;
  docs: Record<string, unknown[]>;
  savedAt: number;
}

async function fileRequest(method: string, path: string, body?: unknown): Promise<Response> {
  const res = await fetch(`/__store/${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok && res.status !== 404) throw new Error(`file store ${method} ${path} ${res.status}`);
  return res;
}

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
    for (const n of Object.values(t.nodes)) latest = Math.max(latest, n.updatedAt ?? n.createdAt ?? 0);
  }
  return latest;
}

/** 브라우저 저장소를 통째로 바꾼다. 자동 백업 폴더 설정은 그대로 둔다. */
async function writeLocal(workspace: Workspace, docs: Record<string, unknown[]>, savedAt: number) {
  const dir = await loadBackupDir();
  await clear(store);
  if (dir) await saveBackupDir(dir);
  await setMany(
    [
      [WORKSPACE_KEY, workspace],
      [SAVED_AT_KEY, savedAt],
      ...Object.entries(docs).map(([id, doc]) => [DOC_PREFIX + id, doc] as [string, unknown[]]),
    ],
    store,
  );
}

/**
 * 시작할 때 브라우저 저장소와 파일을 맞춘다.
 * - 한쪽에만 노트가 있으면 그쪽을 다른 쪽에 채운다(브라우저가 지워졌으면 파일에서 되살린다).
 * - 둘 다 있으면 나중에 저장한 쪽을 따른다. 밀려나는 쪽도 파일의 history 폴더에 남겨서 아무것도 잃지 않는다.
 */
export async function loadWorkspace(): Promise<Workspace | undefined> {
  if (CLOUD) return loadCloud();
  const local = await get<Workspace>(WORKSPACE_KEY, store);
  if (!FILE_STORE) return local;

  const res = await fileRequest("GET", "all");
  const file: FileSnapshot | null = res.ok ? await res.json() : null;
  const localBlank = !local || isBlank(local, await get<unknown[]>(DOC_PREFIX + local.topics[0].rootId, store));
  const fileBlank = !file || isBlank(file.workspace, file.docs[file.workspace.topics[0].rootId]);

  if (fileBlank) {
    if (local && (!localBlank || !file)) await pushAll(local);
    return local ?? file?.workspace;
  }
  if (localBlank) {
    await writeLocal(file.workspace, file.docs, file.savedAt);
    return file.workspace;
  }
  const localAt = (await get<number>(SAVED_AT_KEY, store)) ?? lastEdit(local);
  if (localAt > file.savedAt) {
    await pushAll(local);
    return local;
  }
  if (localAt < file.savedAt) {
    await fileRequest("POST", "archive", await createBackup(local));
    await writeLocal(file.workspace, file.docs, file.savedAt);
    return file.workspace;
  }
  return local;
}

/** 브라우저에 있는 노트 전체를 파일 쪽에 그대로 쓴다. */
async function pushAll(workspace: Workspace) {
  const backup = await createBackup(workspace);
  const savedAt = (await get<number>(SAVED_AT_KEY, store)) ?? Date.now();
  await set(SAVED_AT_KEY, savedAt, store);
  await fileRequest("PUT", "all", { workspace, docs: backup.docs, savedAt });
}

export async function saveWorkspace(workspace: Workspace) {
  const savedAt = Date.now();
  await setMany([[WORKSPACE_KEY, workspace], [SAVED_AT_KEY, savedAt]], store);
  if (CLOUD) {
    await markLocal(null, [], savedAt);
    upload(cloud.putWorkspace(workspace, savedAt), null, [], savedAt);
  }
  if (FILE_STORE) await fileRequest("PUT", "workspace", { workspace, savedAt });
}

export const loadDoc = (nodeId: string) =>
  READ_ONLY ? Promise.resolve(published?.docs[nodeId]) : get<unknown[]>(DOC_PREFIX + nodeId, store);

export async function saveDoc(nodeId: string, blocks: unknown[]) {
  const savedAt = Date.now();
  await setMany([[DOC_PREFIX + nodeId, blocks], [SAVED_AT_KEY, savedAt]], store);
  if (CLOUD) {
    await markLocal(undefined, [nodeId], savedAt);
    upload(cloud.putDoc(nodeId, blocks, savedAt), undefined, [nodeId], savedAt);
  }
  if (FILE_STORE) await fileRequest("PUT", `doc/${encodeURIComponent(nodeId)}`, { doc: blocks, savedAt });
}

/** 검색에 쓰려고 모든 문서를 항목 id별로 읽는다. */
export async function loadAllDocs(): Promise<Record<string, unknown[]>> {
  if (READ_ONLY) return published?.docs ?? {};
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

export async function createBackup(workspace: Workspace): Promise<Backup> {
  const live = new Set(workspace.topics.flatMap((t) => Object.keys(t.nodes)));
  const docs: Backup["docs"] = {};
  for (const [key, value] of await entries<string, unknown[]>(store)) {
    if (!key.startsWith(DOC_PREFIX)) continue;
    const id = key.slice(DOC_PREFIX.length);
    if (live.has(id)) docs[id] = value;
  }
  return { app: "logic-note", version: 1, workspace, docs };
}

export function isBackup(value: unknown): value is Backup {
  const b = value as Backup | null;
  return (
    b?.app === "logic-note" &&
    Array.isArray(b.workspace?.topics) &&
    b.workspace.topics.length > 0 &&
    b.workspace.topics.every((t) => t.nodes?.[t.rootId] && t.nodes[t.selectedId]) &&
    typeof b.docs === "object"
  );
}

export async function restoreBackup(backup: Backup) {
  const savedAt = Date.now();
  if (CLOUD) {
    // 바꾸기 전 클라우드 모습을 남겨 두고 통째로 바꾼다. 다 올라간 뒤에 새로고침한다.
    const before = await cloud.fetchAll();
    await cloud.saveHistory(`replaced-${cloud.stamp()}`, before.workspace?.value ?? null, values(before.docs));
    await cloud.deleteDocsExcept(new Set(Object.keys(backup.docs)));
    const docs = Object.fromEntries(
      Object.entries(backup.docs).map(([id, value]) => [id, { value, savedAt }]),
    );
    await cloud.putMany({ value: backup.workspace, savedAt }, docs, savedAt);
    await writeLocal(backup.workspace, backup.docs, savedAt);
    const mark = { at: savedAt, synced: savedAt };
    const info: SyncInfo = {
      workspace: mark,
      docs: Object.fromEntries(Object.keys(backup.docs).map((id) => [id, mark])),
    };
    await set(SYNC_KEY, info, store);
    return;
  }
  await writeLocal(backup.workspace, backup.docs, savedAt);
  if (FILE_STORE) await fileRequest("PUT", "all", { workspace: backup.workspace, docs: backup.docs, savedAt });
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

function values<T>(docs: Record<string, cloud.Stamped<T>>): Record<string, T> {
  return Object.fromEntries(Object.entries(docs).map(([id, d]) => [id, d.value]));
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
function upload(write: Promise<void>, workspace: null | undefined, docIds: string[], at: number) {
  write
    .then(() => markSynced(workspace, docIds, at))
    .catch((e) => {
      console.error("[cloud]", e);
      reportCloudError("클라우드에 올리지 못했어요. 이 기기에는 저장돼 있어서, 다시 열면 다시 올려요.");
    });
}

/** 다른 기기에서 그 뒤에 고친 게 있는지. 있으면 새로 불러와야 한다. */
export async function hasRemoteChanges(): Promise<boolean> {
  if (!CLOUD) return false;
  return (await cloud.fetchSavedAt()) > seenSavedAt;
}

type StampedDocs = Record<string, cloud.Stamped<unknown[]>>;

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
  cloud.saveDailyHistory(remote).catch((e) => console.error("[cloud] daily history", e));

  const info: SyncInfo = (await get<SyncInfo>(SYNC_KEY, store)) ?? { docs: {} };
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
  if (local && (!cw || (cloudBlank && !localBlank) || (!localBlank && !cloudBlank && wsAt > cw.savedAt))) {
    if (cw && !cloudBlank && cw.savedAt > wsSynced) lostWorkspace = cw.value;
    pushWorkspace = { value: local, savedAt: wsAt || Date.now() };
  } else if (cw && (!local || (localBlank && !cloudBlank) || cw.savedAt > wsAt)) {
    if (local && !localBlank && wsAt > wsSynced) lostWorkspace = local;
    pullWorkspace = cw;
    workspace = cw.value;
  }

  // 문서. 지금 트리에 없는 항목의 문서는 받지 않는다.
  const live = new Set(workspace?.topics.flatMap((t) => Object.keys(t.nodes)) ?? []);
  for (const id of new Set([...Object.keys(localDocs), ...Object.keys(remote.docs)])) {
    const l = localDocs[id];
    const c = remote.docs[id];
    const at = info.docs[id]?.at ?? 0;
    const synced = info.docs[id]?.synced ?? 0;
    if (l && (!c || at > c.savedAt)) {
      if (c && c.savedAt > synced) lostDocs[id] = c.value;
      pushDocs[id] = { value: l, savedAt: at || legacyAt || Date.now() };
    } else if (c && live.has(id) && (!l || c.savedAt > at)) {
      if (l && at > synced) lostDocs[id] = l;
      pullDocs[id] = c;
    }
  }

  // 올릴 것은 시각을 하나로 맞춘다(올라간 뒤 맞춘 시각으로 같이 적으려고).
  const pushIds = Object.keys(pushDocs);
  const pushAt = Math.max(pushWorkspace?.savedAt ?? 0, ...Object.values(pushDocs).map((d) => d.savedAt));
  if (pushWorkspace) pushWorkspace.savedAt = pushAt;
  for (const d of Object.values(pushDocs)) d.savedAt = pushAt;

  // 받은 것은 이 기기 저장소에 쓴다.
  const writes: [string, unknown][] = Object.entries(pullDocs).map(([id, d]) => [DOC_PREFIX + id, d.value]);
  if (pullWorkspace) writes.push([WORKSPACE_KEY, pullWorkspace.value], [SAVED_AT_KEY, pullWorkspace.savedAt]);
  if (writes.length) await setMany(writes, store);
  await update<SyncInfo>(
    SYNC_KEY,
    (old) => {
      const next: SyncInfo = old ?? { docs: {} };
      const pulled = (d: cloud.Stamped<unknown>): SyncMark => ({ at: d.savedAt, synced: d.savedAt });
      const pushed = (d: cloud.Stamped<unknown>, m?: SyncMark): SyncMark => ({ at: d.savedAt, synced: m?.synced ?? 0 });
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
      .catch((e) => console.error("[cloud] conflict history", e));
  }

  // 이 기기 쪽이 더 나중인 것은 올린다.
  if (pushWorkspace || pushIds.length) {
    upload(cloud.putMany(pushWorkspace, pushDocs, pushAt), pushWorkspace ? null : undefined, pushIds, pushAt);
  }
  return workspace;
}

