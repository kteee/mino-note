// 노트를 Firestore에 저장한다.
//
//   users/<uid>/meta/state           { savedAt }  마지막으로 무엇이든 저장한 시각(다른 기기 변경 감지용)
//   users/<uid>/meta/workspace       트리·주제 전체
//   users/<uid>/docs/<항목 id>        항목마다 문서
//   users/<uid>/history/<이름>        예전 모습. 날짜별(30일), 통째로 바꾸기 직전(replaced-*),
//                                     두 기기에서 따로 고쳐 한쪽이 밀려났을 때(conflict-*)
//
// 값은 JSON 글자로 넣는다(Firestore는 배열 안 배열·undefined를 못 넣는다).
// 문서 하나는 1MB까지라, 사진이 들어 큰 문서는 parts 아래 여러 조각으로 나눠 넣는다.
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  writeBatch,
  type DocumentReference,
  type WriteBatch,
} from "firebase/firestore";
import type { Workspace } from "../model/workspace";
import { firestore, uid } from "./firebase";

/** 조각 하나의 글자 수. 한글 한 글자가 3바이트여도 1MB를 넘지 않게 잡았다. */
const PART_CHARS = 300_000;
const KEEP_HISTORY = 40;

export interface Stamped<T> {
  value: T;
  savedAt: number;
}

export interface CloudState {
  workspace: Stamped<Workspace> | null;
  docs: Record<string, Stamped<unknown[]>>;
  savedAt: number;
}

const user = () => doc(firestore(), "users", uid());
const stateRef = () => doc(user(), "meta", "state");
const workspaceRef = () => doc(user(), "meta", "workspace");
const docRef = (id: string) => doc(user(), "docs", id);
const historyRef = (name: string) => doc(user(), "history", name);

/** 여러 batch로 나눠 쓴다(한 번에 500건, 10MB까지라서). */
class Writer {
  private batch: WriteBatch = writeBatch(firestore());
  private ops = 0;
  private bytes = 0;
  private commits: Promise<void>[] = [];

  set(ref: DocumentReference, data: Record<string, unknown>, size = 200) {
    if (this.ops >= 450 || this.bytes + size > 8_000_000) this.flush();
    this.batch.set(ref, data);
    this.ops += 1;
    this.bytes += size;
  }

  delete(ref: DocumentReference) {
    if (this.ops >= 450) this.flush();
    this.batch.delete(ref);
    this.ops += 1;
  }

  private flush() {
    if (!this.ops) return;
    this.commits.push(this.batch.commit());
    this.batch = writeBatch(firestore());
    this.ops = 0;
    this.bytes = 0;
  }

  async end() {
    this.flush();
    await Promise.all(this.commits);
    this.commits = [];
  }
}

interface Blob {
  ref: DocumentReference;
  value: unknown;
  savedAt: number;
  /** 본체에 같이 넣을 값 */
  fields?: Record<string, unknown>;
}

/**
 * 값들을 쓴다. 큰 값의 조각을 먼저 다 쓰고 나서 본체를 쓴다.
 * 조각 이름에 저장 시각을 붙여서, 본체가 바뀌기 전까지는 예전 조각을 그대로 읽게 한다.
 */
async function writeBlobs(blobs: Blob[], extra?: (w: Writer) => void) {
  const parts = new Writer();
  const mains = new Writer();
  const chunked: Blob[] = [];
  for (const b of blobs) {
    const json = JSON.stringify(b.value);
    if (json.length <= PART_CHARS) {
      mains.set(b.ref, { ...b.fields, savedAt: b.savedAt, json }, json.length * 3);
      continue;
    }
    const count = Math.ceil(json.length / PART_CHARS);
    for (let i = 0; i < count; i++) {
      const s = json.slice(i * PART_CHARS, (i + 1) * PART_CHARS);
      parts.set(doc(b.ref, "parts", `${b.savedAt}-${i}`), { s }, s.length * 3);
    }
    mains.set(b.ref, { ...b.fields, savedAt: b.savedAt, parts: count, partsKey: String(b.savedAt) });
    chunked.push(b);
  }
  await parts.end();
  extra?.(mains);
  await mains.end();
  // 이제 안 읽는 예전 조각을 지운다.
  await Promise.all(
    chunked.map(async (b) => {
      const all = await getDocs(collection(b.ref, "parts"));
      await Promise.all(
        all.docs.filter((d) => !d.id.startsWith(`${b.savedAt}-`)).map((d) => deleteDoc(d.ref)),
      );
    }),
  );
}

async function readBlob<T>(ref: DocumentReference, data: Record<string, unknown>): Promise<Stamped<T>> {
  const savedAt = Number(data.savedAt ?? 0);
  if (typeof data.json === "string") return { value: JSON.parse(data.json) as T, savedAt };
  const key = String(data.partsKey);
  const count = Number(data.parts);
  const all = await getDocs(collection(ref, "parts"));
  const byId = new Map(all.docs.map((d) => [d.id, d.data().s as string]));
  let json = "";
  for (let i = 0; i < count; i++) {
    const s = byId.get(`${key}-${i}`);
    if (s === undefined) throw new Error(`missing part ${ref.path} ${i}`);
    json += s;
  }
  return { value: JSON.parse(json) as T, savedAt };
}

const markState = (savedAt: number) => (w: Writer) => w.set(stateRef(), { savedAt });

/** 클라우드에 있는 노트 전체를 읽는다. */
export async function fetchAll(): Promise<CloudState> {
  const [state, ws, docSnaps] = await Promise.all([
    getDoc(stateRef()),
    getDoc(workspaceRef()),
    getDocs(collection(user(), "docs")),
  ]);
  const docs: CloudState["docs"] = {};
  await Promise.all(
    docSnaps.docs.map(async (d) => {
      docs[d.id] = await readBlob<unknown[]>(d.ref, d.data());
    }),
  );
  return {
    workspace: ws.exists() ? await readBlob<Workspace>(ws.ref, ws.data()) : null,
    docs,
    savedAt: Number(state.data()?.savedAt ?? 0),
  };
}

/** 마지막으로 저장된 시각만 읽는다. 다른 기기에서 고쳤는지 볼 때 쓴다. */
export async function fetchSavedAt(): Promise<number> {
  const state = await getDoc(stateRef());
  return Number(state.data()?.savedAt ?? 0);
}

export const putWorkspace = (workspace: Workspace, savedAt: number) =>
  writeBlobs([{ ref: workspaceRef(), value: workspace, savedAt }], markState(savedAt));

export const putDoc = (id: string, blocks: unknown[], savedAt: number) =>
  writeBlobs([{ ref: docRef(id), value: blocks, savedAt }], markState(savedAt));

/** 트리와 여러 문서를 한꺼번에 올린다. */
export function putMany(
  workspace: Stamped<Workspace> | null,
  docs: Record<string, Stamped<unknown[]>>,
  savedAt: number,
) {
  const blobs: Blob[] = Object.entries(docs).map(([id, d]) => ({
    ref: docRef(id),
    value: d.value,
    savedAt: d.savedAt,
  }));
  if (workspace) blobs.push({ ref: workspaceRef(), ...workspace });
  return writeBlobs(blobs, markState(savedAt));
}

/** 클라우드 문서 중 ids에 없는 것을 지운다(백업 가져오기로 통째로 바꿀 때). */
export async function deleteDocsExcept(ids: Set<string>) {
  const all = await getDocs(collection(user(), "docs"));
  await Promise.all(all.docs.filter((d) => !ids.has(d.id)).map((d) => deleteBlob(d.ref)));
}

async function deleteBlob(ref: DocumentReference) {
  const parts = await getDocs(collection(ref, "parts"));
  await Promise.all(parts.docs.map((p) => deleteDoc(p.ref)));
  await deleteDoc(ref);
}

/** 노트 모습 하나를 history 아래에 남긴다. */
export async function saveHistory(
  name: string,
  workspace: Workspace | null,
  docs: Record<string, unknown[]>,
) {
  const at = Date.now();
  const ref = historyRef(name);
  const blobs: Blob[] = Object.entries(docs).map(([id, value]) => ({
    ref: doc(ref, "docs", id),
    value,
    savedAt: at,
  }));
  blobs.push({ ref, value: workspace, savedAt: at, fields: { at } });
  await writeBlobs(blobs);
  await pruneHistory();
}

async function pruneHistory() {
  const all = await getDocs(query(collection(user(), "history"), orderBy("at", "desc")));
  const old = all.docs.slice(KEEP_HISTORY);
  for (const h of old) {
    const docs = await getDocs(collection(h.ref, "docs"));
    await Promise.all(docs.docs.map((d) => deleteBlob(d.ref)));
    await deleteBlob(h.ref);
  }
}

function today() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 그날 처음 열 때, 고치기 전 모습을 날짜 이름으로 남긴다. */
export async function saveDailyHistory(state: CloudState) {
  if (!state.workspace) return;
  const name = today();
  if ((await getDoc(historyRef(name))).exists()) return;
  const docs = Object.fromEntries(Object.entries(state.docs).map(([id, d]) => [id, d.value]));
  await saveHistory(name, state.workspace.value, docs);
}

export function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}
