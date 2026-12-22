import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useWorkspace } from "./data/useWorkspace";
import { loadDoc, onCloudError, SAVE_ERROR, saveDoc, introDoc } from "./data/db";
import { isSingle, type TopicKind } from "./model/tree";
import { ConfirmModal } from "./components/ConfirmModal";
import { WithdrawModal } from "./components/WithdrawModal";
import { GuestNotesModal } from "./components/GuestNotesModal";
import { ConflictsModal } from "./components/ConflictsModal";
import { GuestCautionModal } from "./components/GuestCautionModal";
import { NoticeModal } from "./components/NoticeModal";
import { cautionPending, markWelcomed } from "./data/welcome";
import { GUEST } from "./config";
import { markNoticesSeen, unseenNotices, type Notice } from "./model/notices";
import { AllDocs } from "./components/AllDocs";
import { DocBar } from "./components/DocBar";
import { DocPane } from "./components/DocPane";
import type { EditorHandle } from "./components/DocEditor";
import { printDoc, saveDocHtml } from "./components/exportDoc";
import { Sidebar } from "./components/Sidebar";
import { TreePane } from "./components/TreePane";
import { Tooltip } from "./components/Tooltip";
import { PanelIcon } from "./components/SidebarIcon";
import { SidebarResizer, useSidebarWidth } from "./components/SidebarResizer";

interface Toast {
  message: string;
  /** 있으면 버튼을 보여 준다. 이름을 따로 주지 않으면 '되돌리기' */
  onUndo?: () => void;
  undoLabel?: string;
  /** 되돌리면 되살아날 문서의 항목. 그 항목에 새 문서를 만들면 덮어쓰지 않게 알림을 닫는다. */
  docId?: string;
}

/** 지우기 전에 묻는 창에 쓸 말과 할 일 */
interface Confirm {
  title: string;
  message: string;
  /** 실행 버튼에 쓸 말 */
  action: string;
  run: () => void;
}

const SPLIT_KEY = "logic-note:split";
const SIDEBAR_KEY = "logic-note:sidebar";
const PROPS_KEY = "logic-note:props-open";
const CHILDREN_KEY = "logic-note:children-open";
const TOAST_MS = 5000;
const GUEST_ASKED_KEY = "logic-note:guest-asked";

function loadSplit(): number {
  try {
    const value = Number(localStorage.getItem(SPLIT_KEY));
    return value >= 25 && value <= 75 ? value : 50;
  } catch {
    return 50;
  }
}

/** 폰처럼 좁은 화면. 트리를 위, 문서를 아래에 두고 사이드바는 화면 위에 겹쳐 연다. */
const MOBILE_QUERY = "(max-width: 700px)";

function useMobile(): boolean {
  const [mobile, setMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(MOBILE_QUERY);
    const change = () => setMobile(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return mobile;
}

function loadSidebarOpen(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) !== "closed";
  } catch {
    return true;
  }
}

/**
 * 문서 위 '속성 보기'처럼 모든 문서에 똑같이 적용되는 펼침 상태.
 * 다시 열어도 그대로 이도록 브라우저에 기억해 둔다.
 */
function useSharedToggle(key: string, initial = false) {
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved ? saved === "open" : initial;
    } catch {
      return initial;
    }
  });
  const change = (next: boolean) => {
    setOpen(next);
    try {
      localStorage.setItem(key, next ? "open" : "closed");
    } catch {
      // 펼침 기억은 편의 기능이라 실패해도 그대로 둔다.
    }
  };
  return [open, change] as const;
}

export function App() {
  const [toast, setToast] = useState<Toast | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [split, setSplit] = useState(loadSplit);
  /** 문서 칸에 연 항목. 트리에서 다른 항목을 골라도 그대로 두고, 문서 아이콘을 눌러야 바뀐다. */
  const [docId, setDocId] = useState<string | null>(null);
  const [docOpen, setDocOpen] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(loadSidebarOpen);
  const sidebar = useSidebarWidth();
  const mobile = useMobile();
  /** 폰에서 트리 칸이 차지하는 높이(%). 처음엔 위쪽 40% */
  const [splitV, setSplitV] = useState(40);
  /** 폰에서 겹쳐 연 사이드바. 기억하지 않고 늘 닫힌 채로 시작한다. */
  const [drawer, setDrawer] = useState(false);
  /** '모든 문서' 화면을 보는 중인지 */
  const [allDocs, setAllDocs] = useState(false);
  const [searchFocus, setSearchFocus] = useState(0);
  /** 새 주제를 만들면 문서 제목부터 바로 고치게 한다 */
  const [titleEditId, setTitleEditId] = useState<string | null>(null);
  const [propsOpen, setPropsOpen] = useSharedToggle(PROPS_KEY);
  const [childrenOpen, setChildrenOpen] = useSharedToggle(CHILDREN_KEY, true);
  const bodyRef = useRef<HTMLDivElement>(null);
  const editorRef: EditorHandle = useRef(null);
  const discardRef = useRef<(() => void) | null>(null);
  const [docRevision, setDocRevision] = useState(0);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const closeConfirm = useCallback(() => setConfirm(null), []);
  const [withdrawing, setWithdrawing] = useState(false);
  const closeWithdraw = useCallback(() => setWithdrawing(false), []);

  const openAllDocs = useCallback(() => {
    setAllDocs(true);
    setSearchFocus((n) => n + 1);
  }, []);
  const clearTitleEdit = useCallback(() => setTitleEditId(null), []);

  // 어디서든 Ctrl+K(맥은 Cmd+K)로 검색을 연다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openAllDocs();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openAllDocs]);

  const openDoc = useCallback((id: string) => {
    setDocId(id);
    setDocOpen(true);
    setToast((t) => (t?.docId === id ? null : t));
  }, []);
  const closeDoc = useCallback(() => setDocOpen(false), []);
  const showError = useCallback((message: string) => setToast({ message }), []);
  const onSaveError = useCallback(() => setToast({ message: SAVE_ERROR }), []);
  useEffect(() => onCloudError(showError), [showError]);
  const { workspace, topic, actions, loadFailed } = useWorkspace(onSaveError);

  // 다른 주제로 넘어갈 때는 문서 칸이 미끄러지지 않고 바로 바뀐다. 새 화면이 한 번 그려진 뒤에 애니메이션을 되살린다.
  const topicId = topic?.id;
  const [settledTopic, setSettledTopic] = useState(topicId);
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setSettledTopic(topicId));
    });
    return () => cancelAnimationFrame(frame);
  }, [topicId]);

  const [guestNotes, setGuestNotes] = useState(false);
  const closeGuestNotes = useCallback(() => setGuestNotes(false), []);
  const [conflicts, setConflicts] = useState(false);
  const closeConflicts = useCallback(() => setConflicts(false), []);
  // 로그인하기 전에 이 브라우저에서 쓴 노트가 있으면 가져올지 묻는다. 창을 연 동안 한 번만 묻고,
  // 그 뒤로는 계정 메뉴의 '데이터 관리'에서 가져온다.
  const loaded = workspace !== null;
  // 새 공지는 로그인한 이용자에게 창으로 한 번 알린다. 지난 공지는 계정 메뉴의 공지사항에서 본다.
  const [notices, setNotices] = useState<Notice[]>([]);
  useEffect(() => {
    if (loaded && !GUEST) setNotices(unseenNotices());
  }, [loaded]);
  // 처음 채운 사용법은 마인드맵 옆에 소개 문서를 펼친 채로 보여 준다. 마인드맵이 좁아진 칸에 맞춰
  // 자리를 잡도록, 그리기 전에 문서 칸부터 연다.
  const [introShown, setIntroShown] = useState(false);
  if (loaded && !introShown) {
    setIntroShown(true);
    const intro = introDoc();
    if (intro) {
      setDocId(intro);
      setDocOpen(true);
    }
  }

  // 로그인 없이 처음 시작하면 노트가 이 브라우저에만 저장된다는 점을 한 번 알린다.
  const [caution, setCaution] = useState(() => GUEST && cautionPending());
  const closeCaution = useCallback(() => {
    markWelcomed();
    setCaution(false);
  }, []);

  const closeNotices = useCallback(() => {
    setNotices((shown) => {
      markNoticesSeen(shown);
      return [];
    });
  }, []);
  useEffect(() => {
    if (!loaded || sessionStorage.getItem(GUEST_ASKED_KEY)) return;
    let alive = true;
    actions
      .guestNotes()
      .then((found) => {
        const count = found?.topics.length;
        if (!alive || !count) return;
        sessionStorage.setItem(GUEST_ASKED_KEY, "1");
        setToast({
          message: `로그인 전에 작성한 노트 ${count}개가 있습니다.`,
          onUndo: () => setGuestNotes(true),
          undoLabel: "확인하기",
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [loaded, actions, showError]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (loadFailed)
    return (
      <div className="load-failed">노트를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</div>
    );
  if (!workspace || !topic) return null;
  // 하위 항목이 없는 주제는 문서 한 장이라 트리 칸 없이 문서만 넓게 보여 준다(마인드맵으로 시작한 주제는 빼고).
  const single = isSingle(topic);
  // 문서 한 장짜리 주제는 트리로 볼 게 없으니 문서를 늘 보여 준다.
  // 트리가 있으면 문서 아이콘을 눌러 연 문서만 보여 준다. 항목을 고를 때마다 문서 칸이 열렸다 닫혔다 하지 않게.
  const opened = docId !== null && !single ? topic.nodes[docId] : undefined;
  const docShown = single || (docOpen && Boolean(opened?.doc));
  const wide = docShown && (single || (topic.docWide ?? false));

  const node = opened ?? topic.nodes[topic.rootId];

  /** 문서 안의 링크나 하위 항목을 눌렀다. 문서가 있으면 이어서 열고, 없으면 트리에서 고르기만 한다. */
  const goTo = (id: string) => {
    actions.select(id);
    if (topic.nodes[id]?.doc) openDoc(id);
  };

  const deleteTopic = (id: string) => {
    const t = workspace.topics.find((x) => x.id === id);
    if (!t) return;
    const title = t.nodes[t.rootId].title || "제목 없음";
    const kind = isSingle(t) ? "문서" : "마인드맵";
    setConfirm({
      title: `${kind} 삭제`,
      message:
        kind === "문서"
          ? `'${title}' 문서를 삭제하시겠습니까?`
          : `'${title}' 마인드맵을 삭제하시겠습니까? 안에 있는 항목과 문서도 모두 삭제됩니다.`,
      action: "삭제",
      run: () => {
        actions.deleteTopic(id);
        setToast({ message: `'${title}' ${kind} 삭제함`, onUndo: actions.restoreTopic });
      },
    });
  };

  /** 항목은 두고 문서 내용만 지운다. 되돌리기를 누르면 지우기 직전 내용을 다시 저장한다. */
  const clearDoc = async (id: string, title: string) => {
    try {
      const blocks = editorRef.current?.document ?? (await loadDoc(id)) ?? [];
      discardRef.current?.();
      await saveDoc(id, []);
      actions.setDocMark(id, false);
      closeDoc();
      setDocRevision((n) => n + 1);
      setToast({
        message: `'${title}' 문서 삭제함`,
        docId: id,
        onUndo: () => {
          saveDoc(id, blocks)
            .then(() => {
              setDocRevision((n) => n + 1);
              if (actions.setDocMark(id, true)) openDoc(id);
            })
            .catch(onSaveError);
        },
      });
    } catch {
      onSaveError();
    }
  };

  const deleteDoc = () => {
    // 문서 한 장짜리는 문서가 곧 전체라서 통째로 지운다.
    if (single) return deleteTopic(topic.id);
    const title = node.title || "제목 없음";
    setConfirm({
      title: "문서 삭제",
      message: `'${title}' 문서를 삭제하시겠습니까? 마인드맵의 항목은 그대로 남습니다.`,
      action: "삭제",
      run: () => void clearDoc(node.id, title),
    });
  };

  /** 새 주제를 만들었다. 문서는 문서 제목부터, 마인드맵은 중심 항목 이름부터 바로 고치게 한다. */
  const createdTopic = (rootId: string, kind: TopicKind = "doc") => {
    setAllDocs(false);
    setDrawer(false);
    if (kind === "doc") setTitleEditId(rootId);
    else setEditingId(rootId);
  };

  const changeSidebar = (open: boolean) => {
    if (mobile) return setDrawer(open);
    setSidebarOpen(open);
    try {
      localStorage.setItem(SIDEBAR_KEY, open ? "open" : "closed");
    } catch {
      // 접힘 기억은 편의 기능이라 실패해도 그대로 둔다.
    }
  };

  const remove = (id: string) => {
    if (id === topic.rootId) return;
    const title = topic.nodes[id].title || "제목 없음";
    const countBelow = (n: string): number =>
      topic.nodes[n].children.reduce((sum, c) => sum + 1 + countBelow(c), 0);
    const below = countBelow(id);
    actions.remove(id);
    setToast({
      message: below > 0 ? `'${title}' 삭제함 (하위 항목 ${below}개 포함)` : `'${title}' 삭제함`,
      onUndo: actions.undo,
    });
  };

  const startResize = (e: ReactPointerEvent) => {
    e.preventDefault();
    const rect = bodyRef.current!.getBoundingClientRect();
    if (mobile) {
      setResizing(true);
      const moveV = (ev: PointerEvent) =>
        setSplitV(Math.min(80, Math.max(15, ((ev.clientY - rect.top) / rect.height) * 100)));
      const upV = () => {
        window.removeEventListener("pointermove", moveV);
        window.removeEventListener("pointerup", upV);
        setResizing(false);
      };
      window.addEventListener("pointermove", moveV);
      window.addEventListener("pointerup", upV);
      return;
    }
    let latest = split;
    setResizing(true);
    const move = (ev: PointerEvent) => {
      latest = Math.min(75, Math.max(25, ((ev.clientX - rect.left) / rect.width) * 100));
      setSplit(latest);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setResizing(false);
      try {
        localStorage.setItem(SPLIT_KEY, String(latest));
      } catch {
        // 비율 기억은 편의 기능이라 실패해도 그대로 둔다.
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div
      className="app"
      style={
        sidebar.width === null
          ? undefined
          : ({ "--sidebar-width": `${sidebar.width}px` } as CSSProperties)
      }
    >
      <Tooltip />
      {(mobile ? drawer : sidebarOpen) && (
        <SidebarLayer mobile={mobile} onClose={() => setDrawer(false)}>
          <Sidebar
            topics={workspace.topics}
            groups={workspace.groups}
            ungroupedCollapsed={workspace.ungroupedCollapsed ?? false}
            ungroupedAt={workspace.ungroupedAt}
            activeId={allDocs ? null : topic.id}
            actions={actions}
            onCreated={createdTopic}
            onTopicOpen={() => {
              setAllDocs(false);
              setDrawer(false);
            }}
            onAllDocs={() => {
              openAllDocs();
              setDrawer(false);
            }}
            onDeleteTopic={deleteTopic}
            onWithdraw={() => setWithdrawing(true)}
            onGuestNotes={() => setGuestNotes(true)}
            onConflicts={() => setConflicts(true)}
            onError={showError}
            onCollapse={() => changeSidebar(false)}
          />
        </SidebarLayer>
      )}
      {!mobile && sidebarOpen && <SidebarResizer setWidth={sidebar.setWidth} save={sidebar.save} />}
      {allDocs && (
        <AllDocs
          workspace={workspace}
          focusKey={searchFocus}
          onClose={() => setAllDocs(false)}
          onOpen={(topicId, nodeId) => {
            actions.openNode(topicId, nodeId);
            setAllDocs(false);
            openDoc(nodeId);
          }}
        />
      )}
      <div
        hidden={allDocs}
        className={`app-body ${mobile ? "mobile" : ""} ${docShown ? "" : "doc-closed"} ${wide ? "doc-wide" : ""} ${resizing ? "resizing" : ""} ${settledTopic === topic.id ? "" : "switching"}`}
        ref={bodyRef}
      >
        <div
          style={
            mobile
              ? { height: !docShown ? "100%" : wide ? "0%" : `${splitV}%` }
              : { width: !docShown ? "100%" : wide ? "0%" : `${split}%` }
          }
          className="app-left"
          inert={wide}
        >
          {(mobile || !sidebarOpen) && (
            <button
              className="sidebar-open"
              aria-label="사이드바 펼치기"
              onClick={() => changeSidebar(true)}
            >
              <PanelIcon />
            </button>
          )}
          <TreePane
            topic={topic}
            actions={actions}
            editingId={editingId}
            setEditingId={setEditingId}
            onRemove={remove}
            onOpenDoc={openDoc}
            onCloseDoc={closeDoc}
            openDocId={docShown ? node.id : null}
            groupName={workspace.groups.find((g) => g.id === topic.groupId)?.name}
            hidden={wide}
          />
        </div>
        <div className="divider" onPointerDown={startResize} />
        <div
          className="app-right"
          style={
            mobile
              ? { top: wide ? "0%" : `${splitV}%` }
              : { width: wide ? "100%" : `${100 - split}%` }
          }
        >
          {wide && (mobile || !sidebarOpen) && (
            <button
              className="sidebar-open"
              aria-label="사이드바 펼치기"
              onClick={() => changeSidebar(true)}
            >
              <PanelIcon />
            </button>
          )}
          <DocBar
            wide={wide}
            single={single}
            onToggleWide={() => actions.setDocWide(!wide)}
            onClose={closeDoc}
            onPrint={() => printDoc(node.title)}
            onSaveHtml={() => {
              const editor = editorRef.current;
              if (!editor) return;
              saveDocHtml(editor, node.title, (id) => topic.nodes[id]?.title ?? null).catch(() =>
                showError("HTML로 저장하지 못했습니다."),
              );
            }}
            onRemove={deleteDoc}
          />
          <DocPane
            topic={topic}
            nodeId={node.id}
            onGoTo={goTo}
            actions={actions}
            onError={showError}
            propsOpen={propsOpen}
            onToggleProps={() => setPropsOpen(!propsOpen)}
            childrenOpen={childrenOpen}
            onToggleChildren={() => setChildrenOpen(!childrenOpen)}
            handle={editorRef}
            discard={discardRef}
            revision={docRevision}
            editTitleId={titleEditId}
            onTitleEditStarted={clearTitleEdit}
          />
        </div>
      </div>
      {confirm && (
        <ConfirmModal
          title={confirm.title}
          message={confirm.message}
          action={confirm.action}
          onConfirm={confirm.run}
          onClose={closeConfirm}
        />
      )}
      {withdrawing && <WithdrawModal onWithdraw={actions.deleteAccount} onClose={closeWithdraw} />}
      {caution && <GuestCautionModal onClose={closeCaution} />}
      {notices.length > 0 && <NoticeModal notices={notices} onClose={closeNotices} />}
      {conflicts && (
        <ConflictsModal actions={actions} onMessage={showError} onClose={closeConflicts} />
      )}
      {guestNotes && (
        <GuestNotesModal actions={actions} onMessage={showError} onClose={closeGuestNotes} />
      )}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.message}</span>
          {toast.onUndo && (
            <button
              onClick={() => {
                toast.onUndo?.();
                setToast(null);
              }}
            >
              {toast.undoLabel ?? "되돌리기"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** 폰에서는 사이드바를 화면 위에 겹쳐 열고, 바깥을 누르면 닫는다. 큰 화면에서는 그대로 둔다. */
function SidebarLayer({
  mobile,
  onClose,
  children,
}: {
  mobile: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!mobile) return <>{children}</>;
  return (
    <div className="sidebar-layer">
      <div className="sidebar-backdrop" onClick={onClose} />
      {children}
    </div>
  );
}
