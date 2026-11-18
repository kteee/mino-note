import { clear, createStore, del, get, keys, set, setMany, entries } from "idb-keyval";
import type { Workspace } from "../model/workspace";
import { READ_ONLY } from "../config";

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
const FILE_STORE = import.meta.env.MODE === "development" && !READ_ONLY;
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
  if (FILE_STORE) await fileRequest("PUT", "workspace", { workspace, savedAt });
}

export const loadDoc = (nodeId: string) =>
  READ_ONLY ? Promise.resolve(published?.docs[nodeId]) : get<unknown[]>(DOC_PREFIX + nodeId, store);

export async function saveDoc(nodeId: string, blocks: unknown[]) {
  const savedAt = Date.now();
  await setMany([[DOC_PREFIX + nodeId, blocks], [SAVED_AT_KEY, savedAt]], store);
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
  await writeLocal(backup.workspace, backup.docs, savedAt);
  if (FILE_STORE) await fileRequest("PUT", "all", { workspace: backup.workspace, docs: backup.docs, savedAt });
}
