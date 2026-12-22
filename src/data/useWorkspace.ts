import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as tree from "../model/tree";
import type { Place, Side, Topic, TopicView } from "../model/tree";
import * as groups from "../model/workspace";
import { CLOUD } from "./firebase";
import { conflictCopies, conflictTitles, type ConflictRecord } from "../model/conflicts";
import { addGuestNotes } from "../model/guestNotes";
import type { Notes } from "../model/sample";
import {
  addNotes,
  dropGuestNotes,
  createBackup,
  deleteAccount,
  hasRemoteChanges,
  loadAllDocs,
  loadConflicts,
  removeConflict,
  loadWorkspace,
  parseBackup,
  readGuestNotes,
  removeOrphanDocs,
  saveWorkspace,
  type Workspace,
} from "./db";
import { reportError } from "./errorLog";

const HISTORY_LIMIT = 100;
const SAVE_DELAY = 250;
/** 백업으로 읽을 수 없는 파일을 골랐을 때의 오류 이름 */
export const BAD_BACKUP = "bad-backup";

function firstWorkspace(): Workspace {
  const topic = tree.createTopic("새 주제");
  return { topics: [topic], groups: [], activeId: topic.id };
}

export function useWorkspace(onSaveError: () => void) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const current = useRef<Workspace | null>(null);
  const history = useRef(new Map<string, Topic[]>());
  const lastHistoryKey = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);
  /** 되돌리기를 위해 방금 지운 주제를 잠시 기억한다. */
  const lastDeleted = useRef<{
    topic: Topic;
    index: number;
    wasActive: boolean;
    placeholderId?: string;
  } | null>(null);
  const onError = useRef(onSaveError);
  onError.current = onSaveError;

  const [loadFailed, setLoadFailed] = useState(false);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    if (!dirty.current || !current.current) return;
    dirty.current = false;
    saveWorkspace(current.current).catch((e) => {
      reportError(e, "save workspace");
      dirty.current = true;
      onError.current();
    });
  }, []);

  const commit = useCallback(
    (next: Workspace) => {
      current.current = next;
      setWorkspace(next);
      dirty.current = true;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_DELAY);
    },
    [flush],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await loadWorkspace();
      if (cancelled) return;
      let initial = saved
        ? groups.normalizeGroups({ ...saved, topics: saved.topics.map(tree.assignBranchColors) })
        : firstWorkspace();
      // 문서화 표시가 생기기 전 노트는 내용이 있는 항목을 한 번 문서화한 것으로 표시한다.
      // 안 그러면 트리에서 눌러도 문서가 안 열려 써 둔 내용을 못 보게 된다.
      const needsMarks = Boolean(saved && !saved.docsMarked);
      if (needsMarks) {
        const docs = await loadAllDocs();
        if (cancelled) return;
        initial = {
          ...initial,
          docsMarked: true,
          topics: initial.topics.map((t) => tree.markDocumented(t, docs)),
        };
      } else if (!saved) initial = { ...initial, docsMarked: true };
      current.current = initial;
      setWorkspace(initial);
      if (needsMarks) await saveWorkspace(initial);
      if (saved) await removeOrphanDocs(saved);
      else await saveWorkspace(initial);
      // 저장 공간이 부족해질 때 브라우저가 노트를 지우지 못하게 요청한다.
      navigator.storage?.persist?.();
    })().catch((e) => {
      reportError(e, "load");
      if (CLOUD) setLoadFailed(true);
      else onError.current();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
    };
  }, [flush]);

  // 다른 기기에서 고친 뒤 이 창으로 돌아오면, 예전 트리로 덮어쓰지 않게 새로 불러온다.
  useEffect(() => {
    if (!CLOUD) return;
    const onShow = () => {
      if (document.visibilityState !== "visible" || !current.current) return;
      hasRemoteChanges()
        .then((changed) => {
          if (!changed) return;
          flush();
          window.location.reload();
        })
        .catch(() => {});
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [flush]);

  const actions = useMemo(() => {
    const active = () => {
      const w = current.current!;
      return w.topics.find((t) => t.id === w.activeId)!;
    };

    const patchActive = (change: Partial<Topic>) => {
      const w = current.current!;
      commit({
        ...w,
        topics: w.topics.map((t) => (t.id === w.activeId ? { ...t, ...change } : t)),
      });
    };

    /** 제목이 실제로 바뀌었을 때만 고친 시각을 남긴다. */
    const renamed = (id: string, title: string) => {
      const before = active();
      const next = tree.renameNode(before, id, title);
      return next === before ? before : tree.touchNode(next, id, Date.now());
    };

    const apply = (next: Topic, historyKey?: string | false) => {
      const before = active();
      if (next === before) return;
      if (
        historyKey !== false &&
        (historyKey === undefined || historyKey !== lastHistoryKey.current)
      ) {
        const stack = history.current.get(before.id) ?? [];
        stack.push(before);
        if (stack.length > HISTORY_LIMIT) stack.shift();
        history.current.set(before.id, stack);
      }
      if (historyKey !== false) lastHistoryKey.current = historyKey ?? null;
      const w = current.current!;
      commit({ ...w, topics: w.topics.map((t) => (t.id === before.id ? next : t)) });
    };

    /** 노트를 더한 모습을 저장하고 화면에 반영한다. 더한 노트 가운데 하나가 열린다. */
    const add = async (added: Notes) => {
      window.clearTimeout(timer.current);
      await addNotes(added);
      lastHistoryKey.current = null;
      commit(
        groups.normalizeGroups({
          ...added.workspace,
          topics: added.workspace.topics.map(tree.assignBranchColors),
        }),
      );
    };

    return {
      /** 로그인 전에 이 브라우저에서 쓴 노트 중 가져올 수 있는 것. 없으면 null */
      guestNotes: async () => {
        const added = await readGuestNotes(current.current ?? undefined);
        return added && { topics: added.workspace.topics.slice(-added.count), docs: added.docs };
      },
      /** 로그인 전에 쓴 노트 중 고른 것을 계정으로 가져온다. 가져온 개수를 준다. */
      importGuest: async (ids: string[]) => {
        const added = await readGuestNotes(current.current!, new Set(ids));
        if (!added) return 0;
        await add(added);
        await dropGuestNotes(added.workspace, ids);
        return added.count;
      },
      /** 두 기기에서 따로 고쳐 밀려난 내용과, 그 안에 든 것의 제목들 */
      conflicts: async () =>
        (await loadConflicts()).map((record) => ({
          record,
          titles: conflictTitles(record, current.current!),
        })),
      /** 밀려난 내용 하나를 서버에서 지운다. 되돌릴 수 없다. */
      deleteConflict: (name: string) => removeConflict(name),
      /** 밀려난 내용을 지금 노트 뒤에 사본으로 붙인다. 붙인 개수를 준다. */
      restoreConflict: async (record: ConflictRecord) => {
        flush();
        const added = conflictCopies(record, current.current!, await loadAllDocs());
        if (!added) return 0;
        await add(added);
        return added.count;
      },
      /** 지금 노트 전체를 백업 파일에 담을 모습으로 만든다. */
      exportBackup: () => {
        flush();
        return createBackup(current.current!);
      },
      /** 백업 파일의 노트를 지금 노트 뒤에 붙인다. 이미 있는 노트는 건너뛴다. 붙인 개수를 준다. */
      importBackup: async (data: unknown) => {
        const notes = parseBackup(data);
        if (!notes) throw new Error(BAD_BACKUP);
        const added = addGuestNotes(current.current!, notes, undefined);
        if (!added) return 0;
        await add(added);
        return added.count;
      },
      select: (id: string) => apply(tree.selectNode(active(), id), false),
      /** 접기는 보는 방식이라 실행 취소 기록에 넣지 않는다. */
      toggleCollapsed: (id: string) => apply(tree.toggleCollapsed(active(), id), false),
      rename: (id: string, title: string) => apply(renamed(id, title)),
      /** 문서 제목처럼 글자마다 바뀌는 입력은 실행 취소 한 번으로 묶는다. */
      renameLive: (id: string, title: string) => apply(renamed(id, title), `title:${id}`),
      /** 문서를 저장했을 때 고친 시각을 남긴다. 주제를 옮긴 뒤에 저장될 수도 있어서 항목으로 주제를 찾는다. */
      touch: (id: string) => {
        const w = current.current!;
        const owner = w.topics.find((t) => t.nodes[id]);
        if (!owner) return;
        const next = tree.docSaved(owner, id, Date.now());
        commit({ ...w, topics: w.topics.map((t) => (t.id === owner.id ? next : t)) });
      },
      /** '모든 문서'에서 고른 항목으로 바로 간다. */
      openNode: (topicId: string, nodeId: string) => {
        lastHistoryKey.current = null;
        const w = current.current!;
        commit({ ...w, activeId: topicId });
        apply(tree.selectNode(active(), nodeId), false);
      },
      resize: (id: string, width?: number) => apply(tree.resizeNode(active(), id, width)),
      /** 항목을 문서화한다(그 뒤로 제목 옆 문서 아이콘으로 문서를 연다). */
      setDocumented: (id: string) => apply(tree.setDocumented(active(), id)),
      /**
       * 문서를 지웠거나 되살렸다는 표시만 바꾼다. 내용은 따로 저장되어 실행 취소로 돌아오지 않으므로
       * 실행 취소 기록에 넣지 않는다. 지금 보는 주제의 항목이면 true를 준다.
       */
      setDocMark: (id: string, doc: boolean) => {
        const w = current.current!;
        const owner = w.topics.find((t) => t.nodes[id]);
        if (!owner) return false;
        const next = tree.setDocMark(owner, id, doc);
        commit({ ...w, topics: w.topics.map((t) => (t.id === owner.id ? next : t)) });
        return owner.id === w.activeId;
      },
      setStatus: (id: string, status?: tree.NodeStatus) =>
        apply(tree.setNodeStatus(active(), id, status)),
      setPriority: (id: string, priority?: tree.NodePriority) =>
        apply(tree.setNodePriority(active(), id, priority)),
      setPaint: (id: string, paint?: number) => apply(tree.setNodePaint(active(), id, paint)),
      addChild: (parentId: string, side?: Side) => {
        const r = tree.addChild(active(), parentId, side);
        apply(r.topic);
        return r.id;
      },
      addSibling: (id: string) => {
        const r = tree.addSibling(active(), id);
        apply(r.topic);
        return r.id;
      },
      remove: (id: string) => apply(tree.removeNode(active(), id)),
      move: (id: string, targetId: string, place: Place, side?: Side) =>
        apply(tree.moveNode(active(), id, targetId, place, side)),
      undo: () => {
        const topic = active();
        const snapshot = history.current.get(topic.id)?.pop();
        if (!snapshot) return;
        // 실행 취소는 주제 안의 내용만 되돌리고, 그사이 바꾼 그룹과 보기 설정은 그대로 둔다.
        // 접힘 상태도 지금 모습 그대로 둔다.
        const nodes = { ...snapshot.nodes };
        for (const [id, node] of Object.entries(nodes)) {
          const now = topic.nodes[id];
          if (now && now.collapsed !== node.collapsed)
            nodes[id] = { ...node, collapsed: now.collapsed };
          // 그사이 지운 문서는 내용이 없으니 문서 표시만 되살리지 않는다.
          if (now && !now.doc && node.doc) nodes[id] = { ...nodes[id], doc: false };
        }
        const previous = {
          ...snapshot,
          nodes,
          groupId: topic.groupId,
          view: topic.view,
          docWide: topic.docWide,
        };
        lastHistoryKey.current = null;
        const w = current.current!;
        commit({ ...w, topics: w.topics.map((t) => (t.id === topic.id ? previous : t)) });
      },
      switchTopic: (id: string) => {
        lastHistoryKey.current = null;
        commit({ ...current.current!, activeId: id });
      },
      createTopic: (groupId?: string, kind: tree.TopicKind = "doc") => {
        const topic: Topic = { ...tree.createTopic("", kind), groupId };
        let w = current.current!;
        // 새 주제가 접힌 칸 안에 숨지 않게 펼친다.
        if (groupId) w = groups.setGroupCollapsed(w, groupId, false);
        else if (w.ungroupedCollapsed) w = { ...w, ungroupedCollapsed: false };
        lastHistoryKey.current = null;
        commit({ ...w, topics: [...w.topics, topic], activeId: topic.id });
        return topic.rootId;
      },
      // 그룹 정리는 주제 내용을 바꾸지 않으므로 주제별 실행 취소 기록에 넣지 않는다.
      createGroup: () => {
        const r = groups.addGroup(current.current!);
        commit(r.workspace);
        return r.id;
      },
      renameGroup: (id: string, name: string) =>
        commit(groups.renameGroup(current.current!, id, name)),
      setGroupCollapsed: (id: string, collapsed: boolean) =>
        commit(groups.setGroupCollapsed(current.current!, id, collapsed)),
      /** 보기 설정은 내용이 아니라서 실행 취소 기록에 넣지 않는다. */
      setView: (view: TopicView) => patchActive({ view }),
      setDocWide: (docWide: boolean) => patchActive({ docWide }),
      setUngroupedCollapsed: (collapsed: boolean) =>
        commit({ ...current.current!, ungroupedCollapsed: collapsed }),
      deleteGroup: (id: string) => commit(groups.removeGroup(current.current!, id)),
      moveTopic: (id: string, groupId: string | null, beforeId: string | null) => {
        const w = current.current!;
        const next = groups.moveTopic(w, id, groupId, beforeId);
        if (next !== w) commit(next);
      },
      moveGroup: (id: string, beforeId: string | null) => {
        const w = current.current!;
        const next = groups.moveGroup(w, id, beforeId);
        if (next !== w) commit(next);
      },
      /**
       * 주제를 지운다. 문서는 다음 시작 때 정리되므로 restoreTopic으로 그대로 되살릴 수 있다.
       */
      deleteTopic: (id: string) => {
        const w = current.current!;
        const index = w.topics.findIndex((t) => t.id === id);
        if (index < 0) return;
        const topics = w.topics.filter((t) => t.id !== id);
        history.current.delete(id);
        lastHistoryKey.current = null;
        const deleted = { topic: w.topics[index], index, wasActive: w.activeId === id };
        if (topics.length === 0) {
          const fresh = firstWorkspace();
          lastDeleted.current = { ...deleted, placeholderId: fresh.topics[0].id };
          commit({ ...fresh, groups: w.groups });
          return;
        }
        lastDeleted.current = deleted;
        commit({ ...w, topics, activeId: w.activeId === id ? topics[0].id : w.activeId });
      },
      /** 방금 지운 주제를 원래 자리에 되살린다. */
      restoreTopic: () => {
        const d = lastDeleted.current;
        if (!d) return;
        lastDeleted.current = null;
        const w = current.current!;
        // 마지막 주제를 지울 때 대신 생긴 빈 주제는, 아직 손대지 않았으면 걷어 낸다.
        const untouched = (t: Topic) =>
          t.id === d.placeholderId &&
          t.nodes[t.rootId].children.length === 0 &&
          t.nodes[t.rootId].title === "새 주제";
        const topics = w.topics.filter((t) => !untouched(t));
        const known = w.groups.some((g) => g.id === d.topic.groupId);
        const topic = known ? d.topic : { ...d.topic, groupId: undefined };
        topics.splice(Math.min(d.index, topics.length), 0, topic);
        const activeGone = !topics.some((t) => t.id === w.activeId);
        commit({ ...w, topics, activeId: d.wasActive || activeGone ? topic.id : w.activeId });
      },
      /** 미뤄 둔 트리 저장을 지금 한다. */
      flush,
      /** 회원 탈퇴. 끝나면 로그아웃되면서 첫 화면이 열린다. */
      deleteAccount: async () => {
        window.clearTimeout(timer.current);
        await deleteAccount();
      },
    };
  }, [commit, flush]);

  const topic = workspace?.topics.find((t) => t.id === workspace.activeId) ?? null;
  return { workspace, topic, actions, loadFailed };
}

export type WorkspaceActions = ReturnType<typeof useWorkspace>["actions"];
