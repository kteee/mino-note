import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useWorkspace } from "./data/useWorkspace";
import { onCloudError, SAVE_ERROR } from "./data/db";
import { useAutoBackup } from "./data/autoBackup";
import { READ_ONLY } from "./config";
import { AllDocs } from "./components/AllDocs";
import { DocBar } from "./components/DocBar";
import { DocPane } from "./components/DocPane";
import type { EditorHandle } from "./components/DocEditor";
import { printDoc, saveDocHtml } from "./components/exportDoc";
import { Sidebar } from "./components/Sidebar";
import { TreePane } from "./components/TreePane";
import { SidebarIcon } from "./components/SidebarIcon";

interface Toast {
  message: string;
  /** 있으면 '되돌리기' 버튼을 보여 준다 */
  onUndo?: () => void;
}

const SPLIT_KEY = "logic-note:split";
const SIDEBAR_KEY = "logic-note:sidebar";
const PROPS_KEY = "logic-note:props-open";
const KEYWORDS_KEY = "logic-note:keywords-open";
const TOAST_MS = 5000;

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
 * 문서 위 '속성 보기'·'키워드 보기'처럼 모든 문서에 똑같이 적용되는 펼침 상태.
 * 다시 열어도 그대로 이도록 브라우저에 기억해 둔다. 처음엔 접혀 있다.
 */
function useSharedToggle(key: string) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(key) === "open";
    } catch {
      return false;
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
  const [docOpen, setDocOpen] = useState(true);
  const [resizing, setResizing] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(loadSidebarOpen);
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
  const [keywordsOpen, setKeywordsOpen] = useSharedToggle(KEYWORDS_KEY);
  const bodyRef = useRef<HTMLDivElement>(null);
  const editorRef: EditorHandle = useRef(null);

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

  const openDoc = useCallback(() => setDocOpen(true), []);
  const closeDoc = useCallback(() => setDocOpen(false), []);
  const showError = useCallback((message: string) => setToast({ message }), []);
  const onSaveError = useCallback(
    () => setToast({ message: SAVE_ERROR }),
    [],
  );
  useEffect(() => onCloudError(showError), [showError]);
  const { workspace, topic, actions, loadFailed } = useWorkspace(onSaveError);
  const backup = useAutoBackup(workspace);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (loadFailed)
    return <div className="load-failed">노트를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</div>;
  if (!workspace || !topic) return null;
  // 하위 항목이 없는 주제는 문서 한 장이라 트리 칸 없이 문서만 넓게 보여 준다.
  const single = topic.nodes[topic.rootId].children.length === 0;
  const wide = docOpen && (single || (topic.docWide ?? false));

  const node = topic.nodes[topic.selectedId];

  const deleteTopic = (id: string) => {
    const t = workspace.topics.find((x) => x.id === id);
    const title = (t && t.nodes[t.rootId].title) || "제목 없음";
    actions.deleteTopic(id);
    setToast({ message: `'${title}' 주제 삭제함`, onUndo: actions.restoreTopic });
  };

  const createdTopic = (rootId: string) => {
    setAllDocs(false);
    setDrawer(false);
    setDocOpen(true);
    setTitleEditId(rootId);
  };

  const growTree = () => {
    actions.setDocWide(false);
    setEditingId(actions.addChild(topic.rootId));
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
    if (READ_ONLY || id === topic.rootId) return;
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
    <div className="app">
      {(mobile ? drawer : sidebarOpen) && (
        <SidebarLayer mobile={mobile} onClose={() => setDrawer(false)}>
        <Sidebar
          topics={workspace.topics}
          groups={workspace.groups}
          ungroupedCollapsed={workspace.ungroupedCollapsed ?? false}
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
          backup={backup}
          onError={showError}
          onCollapse={() => changeSidebar(false)}
        />
        </SidebarLayer>
      )}
      {allDocs && (
        <AllDocs
          workspace={workspace}
          focusKey={searchFocus}
          onClose={() => setAllDocs(false)}
          onOpen={(topicId, nodeId) => {
            actions.openNode(topicId, nodeId);
            setAllDocs(false);
            setDocOpen(true);
          }}
        />
      )}
      <div
        hidden={allDocs}
        className={`app-body ${mobile ? "mobile" : ""} ${docOpen ? "" : "doc-closed"} ${wide ? "doc-wide" : ""} ${resizing ? "resizing" : ""}`}
        ref={bodyRef}
      >
        <div
          style={
            mobile
              ? { height: !docOpen ? "100%" : wide ? "0%" : `${splitV}%` }
              : { width: !docOpen ? "100%" : wide ? "0%" : `${split}%` }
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
              <SidebarIcon open={false} />
            </button>
          )}
          <TreePane
            topic={topic}
            actions={actions}
            editingId={editingId}
            setEditingId={setEditingId}
            onRemove={remove}
            onOpenDoc={openDoc}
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
          {mobile && wide && (
            <button className="sidebar-open" aria-label="사이드바 펼치기" onClick={() => setDrawer(true)}>
              <SidebarIcon open={false} />
            </button>
          )}
          <DocBar
            wide={wide}
            single={single}
            onToggleWide={() => actions.setDocWide(!wide)}
            onGrow={growTree}
            onClose={closeDoc}
            onPrint={() => printDoc(node.title)}
            onSaveHtml={() => {
              const editor = editorRef.current;
              if (!editor) return;
              saveDocHtml(editor, node.title, (id) => topic.nodes[id]?.title ?? null).catch(() =>
                showError("HTML로 저장하지 못했어요"),
              );
            }}
            remove={
              READ_ONLY
                ? undefined
                : node.id === topic.rootId
                  ? { label: "주제 삭제", run: () => deleteTopic(topic.id) }
                  : { label: "삭제", run: () => remove(node.id) }
            }
          />
          <DocPane
            topic={topic}
            actions={actions}
            onError={showError}
            propsOpen={propsOpen}
            onToggleProps={() => setPropsOpen(!propsOpen)}
            keywordsOpen={keywordsOpen}
            onKeywordsOpen={setKeywordsOpen}
            handle={editorRef}
            editTitleId={titleEditId}
            onTitleEditStarted={clearTitleEdit}
          />
        </div>
      </div>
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
              되돌리기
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
