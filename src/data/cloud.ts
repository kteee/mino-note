// 노트를 Firestore에 저장한다.
//
//   users/<uid>/meta/state           { savedAt }  마지막으로 무엇이든 저장한 시각(다른 기기 변경 감지용)
//   users/<uid>/meta/workspace       트리·주제 전체
//   users/<uid>/meta/consent         { version, agreedAt, over14 }  동의한 약관 버전과 일시
//   users/<uid>/docs/<항목 id>        항목마다 문서
//   users/<uid>/history/<이름>        밀려난 내용. 최근 10개, 30일까지.
//                                     두 기기에서 따로 고쳐 한쪽이 밀려났을 때(conflict-*) 남긴다.
//                                     예전에 남긴 날짜별·replaced-* 기록도 같은 기준으로 정리한다.
//
// 값은 JSON 글자로 넣는다(Firestore는 배열 안 배열·undefined를 못 넣는다).
// 문서 하나는 1MB까지라, 사진이 들어 큰 문서는 parts 아래 여러 조각으로 나눠 넣는다.
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  orderBy,
  query,
  setDoc,
  writeBatch,
  type DocumentReference,
  type WriteBatch,
} from "firebase/firestore";
import type { ConflictRecord } from "../model/conflicts";
import type { Workspace } from "../model/workspace";
import { firestore, uid } from "./firebase";

/** 조각 하나의 글자 수. 한글 한 글자가 3바이트여도 1MB를 넘지 않게 잡았다. */
const PART_CHARS = 300_000;
const KEEP_HISTORY = 10;
const KEEP_HISTORY_MS = 30 * 24 * 60 * 60 * 1000;

export interface Stamped<T> {
  value: T;
  savedAt: number;
}

export interface CloudState {
  workspace: Stamped<Workspace> | null;
  docs: Record<string, Stamped<unknown[]>>;
  savedAt: number;
  /**
   * 조각이 빠져서 읽지 못한 문서. 다른 기기가 다시 쓰는 중이거나 예전에 지우다 만 것이다.
   * 없는 문서로 보면 이 기기 것으로 덮어쓰게 되므로 따로 알린다.
   */
  broken: string[];
}

/** 큰 값의 조각이 빠져 있을 때 */
class MissingPart extends Error {}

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
    mains.set(b.ref, {
      ...b.fields,
      savedAt: b.savedAt,
      parts: count,
      partsKey: String(b.savedAt),
    });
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

async function readBlob<T>(
  ref: DocumentReference,
  data: Record<string, unknown>,
): Promise<Stamped<T>> {
  const savedAt = Number(data.savedAt ?? 0);
  if (typeof data.json === "string") return { value: JSON.parse(data.json) as T, savedAt };
  const key = String(data.partsKey);
  const count = Number(data.parts);
  const all = await getDocs(collection(ref, "parts"));
  const byId = new Map(all.docs.map((d) => [d.id, d.data().s as string]));
  let json = "";
  for (let i = 0; i < count; i++) {
    const s = byId.get(`${key}-${i}`);
    if (s === undefined) throw new MissingPart(`missing part ${ref.path} ${i}`);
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
  const broken: string[] = [];
  await Promise.all(
    docSnaps.docs.map(async (d) => {
      // 문서 하나를 못 읽는다고 전체를 못 열면 안 된다. 그 문서만 빼고 읽는다.
      try {
        docs[d.id] = await readBlob<unknown[]>(d.ref, d.data());
      } catch (e) {
        if (!(e instanceof MissingPart)) throw e;
        broken.push(d.id);
      }
    }),
  );
  return {
    workspace: ws.exists() ? await readBlob<Workspace>(ws.ref, ws.data()) : null,
    docs,
    savedAt: Number(state.data()?.savedAt ?? 0),
    broken,
  };
}

/** 마지막으로 저장된 시각만 읽는다. 다른 기기에서 고쳤는지 볼 때 쓴다. */
export async function fetchSavedAt(): Promise<number> {
  const state = await getDoc(stateRef());
  return Number(state.data()?.savedAt ?? 0);
}

/** 클라우드의 트리만 서버에서 읽는다. 다른 기기가 그사이 고쳤는지 볼 때 쓴다. */
export async function fetchWorkspace(): Promise<Stamped<Workspace> | null> {
  const ws = await getDocFromServer(workspaceRef());
  return ws.exists() ? readBlob<Workspace>(ws.ref, ws.data()) : null;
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

/** 문서 몇 개만 서버에서 읽는다. 없는 문서와 조각이 빠져 읽지 못하는 문서는 빠진다. */
export async function fetchDocs(ids: string[]): Promise<CloudState["docs"]> {
  const docs: CloudState["docs"] = {};
  await Promise.all(
    ids.map(async (id) => {
      const snap = await getDocFromServer(docRef(id));
      if (!snap.exists()) return;
      try {
        docs[id] = await readBlob<unknown[]>(snap.ref, snap.data());
      } catch (e) {
        if (!(e instanceof MissingPart)) throw e;
      }
    }),
  );
  return docs;
}

/** 지운 노트의 문서를 조각까지 지운다. */
export async function deleteDocs(ids: string[]) {
  await Promise.all(ids.map((id) => deleteBlob(docRef(id))));
}

/**
 * 본체를 먼저 지우고 조각을 지운다. 조각부터 지우면, 도중에 끊겼을 때 조각이 빠진 본체가 남아서
 * 그 문서를 읽지 못하게 된다. 본체가 없으면 남은 조각은 읽히지 않고, 다시 지울 때 마저 지운다.
 */
async function deleteBlob(ref: DocumentReference) {
  await deleteDoc(ref);
  const parts = await getDocs(collection(ref, "parts"));
  await Promise.all(parts.docs.map((p) => deleteDoc(p.ref)));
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

const consentRef = () => doc(user(), "meta", "consent");

/** 이 계정이 동의한 약관 버전. 동의한 적이 없으면 null */
export async function fetchConsent(): Promise<string | null> {
  const snap = await getDoc(consentRef());
  return snap.exists() ? String(snap.data()?.version) : null;
}

/** 약관 동의와 만 14세 이상 확인을 일시와 함께 남긴다. */
export const saveConsent = (version: string, agreedAt: string) =>
  setDoc(consentRef(), { version, agreedAt, over14: true });

/** 예전 모습 하나를 안에 든 문서까지 지운다. */
async function deleteHistory(ref: DocumentReference) {
  const docs = await getDocs(collection(ref, "docs"));
  await Promise.all(docs.docs.map((d) => deleteBlob(d.ref)));
  await deleteBlob(ref);
}

/**
 * 회원 탈퇴: 이 계정이 클라우드에 저장한 것을 예전 모습까지 모두 지운다.
 * 지운 뒤 서버에 남은 것이 없는지 다시 읽어 보고, 남아 있으면 실패로 알린다.
 */
export async function deleteEverything() {
  const read = () =>
    Promise.all(
      ["history", "docs", "meta"].map((name) => getDocsFromServer(collection(user(), name))),
    );
  const [history, docs, meta] = await read();
  for (const h of history.docs) await deleteHistory(h.ref);
  await Promise.all(docs.docs.map((d) => deleteBlob(d.ref)));
  await Promise.all(meta.docs.map((d) => deleteBlob(d.ref)));
  if ((await read()).some((left) => left.docs.length > 0)) throw new Error("notes left");
}

/** 밀려난 내용(conflict-*)을 최근 것부터 읽는다. 보관 기한이 지난 것은 뺀다. */
export async function listConflicts(): Promise<ConflictRecord[]> {
  const all = await getDocs(query(collection(user(), "history"), orderBy("at", "desc")));
  const limit = Date.now() - KEEP_HISTORY_MS;
  const kept = all.docs.filter(
    (h, i) => i < KEEP_HISTORY && Number(h.data().at) >= limit && h.id.startsWith("conflict-"),
  );
  return Promise.all(
    kept.map(async (h) => {
      const inside = await getDocs(collection(h.ref, "docs"));
      const docs = await Promise.all(
        inside.docs.map(
          async (d) => [d.id, (await readBlob<unknown[]>(d.ref, d.data())).value] as const,
        ),
      );
      return {
        name: h.id,
        at: Number(h.data().at),
        workspace: (await readBlob<Workspace | null>(h.ref, h.data())).value,
        docs: Object.fromEntries(docs),
      };
    }),
  );
}

/** 밀려난 내용 하나를 안에 든 문서까지 지운다. 충돌 기록(conflict-*)만 지운다. */
export async function deleteConflict(name: string) {
  if (!name.startsWith("conflict-")) throw new Error("not a conflict record");
  await deleteHistory(historyRef(name));
}

/** 밀려난 내용 중 30일이 지났거나 10개를 넘는 것을 지운다. */
export async function pruneHistory() {
  const all = await getDocs(query(collection(user(), "history"), orderBy("at", "desc")));
  const limit = Date.now() - KEEP_HISTORY_MS;
  const old = all.docs.filter((h, i) => i >= KEEP_HISTORY || Number(h.data().at) < limit);
  for (const h of old) await deleteHistory(h.ref);
}

export function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}
