import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { isSingle, type Topic, type TopicKind } from "../model/tree";
import { sectionOrder, UNGROUPED, type Group } from "../model/workspace";
import {
  dragSection,
  emptyKey,
  headKey,
  hitRow,
  layoutTops,
  placeRow,
  rowKey,
  type DragSection,
} from "../model/dragLayout";
import type { WorkspaceActions } from "../data/useWorkspace";
import { GUEST } from "../config";
import { CLOUD, signIn, signOut } from "../data/firebase";
import { AccountMenu } from "./AccountMenu";
import { ContactModal } from "./ContactModal";
import { GroupNameModal } from "./GroupNameModal";
import { DocShape, MindmapShape, NewDocShape } from "./ViewIcons";
import { PanelIcon } from "./SidebarIcon";
import { holdToDrag } from "./holdToDrag";

interface Props {
  topics: Topic[];
  groups: Group[];
  ungroupedCollapsed: boolean;
  ungroupedAt: number | undefined;
  /** 지금 열린 주제. '모든 문서'를 보는 중이면 null */
  activeId: string | null;
  actions: WorkspaceActions;
  onCreated: (rootId: string, kind?: TopicKind) => void;
  /** 주제를 골랐을 때('모든 문서'에서 주제 화면으로 돌아간다) */
  onTopicOpen: () => void;
  onAllDocs: () => void;
  /** 주제를 지우고 되돌리기를 띄운다 */
  onDeleteTopic: (id: string) => void;
  onWithdraw: () => void;
  /** 로그인 전에 쓴 노트를 골라 가져오는 창을 연다 */
  onGuestNotes: () => void;
  onError: (message: string) => void;
  onCollapse: () => void;
}

interface Dragged {
  kind: "topic" | "group";
  id: string;
  title: string;
}

/** 사이드바에서 여는 작은 메뉴. head: 맨 위 ⋯, add: 그룹의 +('그룹 없음'은 빈 groupId), group: 그룹의 ⋯ */
interface Menu {
  kind: "head" | "add" | "group";
  groupId: string;
  x: number;
  y: number;
}
const MENU_WIDTH = 150;

const DRAG_THRESHOLD = 5;
/** 그룹을 누르고 이만큼 기다렸다 접는다. 더블클릭으로 이름을 고칠 때 목록이 접혔다 펴지지 않게 한다. */
const DOUBLE_CLICK_MS = 220;
/** 목록 옆으로 이만큼 벗어나면 옮기지 않은 것으로 본다. */
const DRAG_SIDE_SLACK = 60;
/** 끌던 주제를 빼서 그룹이 비면 '비어 있음'이 차지할 높이 */
const EMPTY_HEIGHT = 28;
const titleOf = (t: Topic) => t.nodes[t.rootId].title || "제목 없음";
const nameOf = (g: Group) => g.name || "이름 없는 그룹";

export function Sidebar({
  topics,
  groups,
  ungroupedCollapsed,
  ungroupedAt,
  activeId,
  onTopicOpen,
  onAllDocs,
  onDeleteTopic,
  onWithdraw,
  onGuestNotes,
  actions,
  onCreated,
  onError,
  onCollapse,
}: Props) {
  const justDragged = useRef(false);
  const foldTimer = useRef<number | undefined>(undefined);
  const listRef = useRef<HTMLElement>(null);
  const [ghost, setGhost] = useState<(Dragged & { x: number; y: number }) | null>(null);
  /** 끌기 시작할 때 잰 칸과 줄 */
  const measured = useRef<DragSection[] | null>(null);
  /** 끄는 동안 줄마다 움직일 거리, 비어 보일 그룹, 넣을 접힌 그룹 */
  const [shift, setShift] = useState<{
    by: Map<string, number>;
    filled: Set<string>;
    into: string | null;
  } | null>(null);
  /** 더블클릭해서 그 자리에서 이름을 고치는 중인 줄(주제나 그룹의 id) */
  const [renaming, setRenaming] = useState<string | null>(null);
  /** 그룹 이름 창. id가 null이면 새 그룹 */
  const [naming, setNaming] = useState<{ id: string | null } | null>(null);
  const closeNaming = useCallback(() => setNaming(null), []);
  const [menu, setMenu] = useState<Menu | null>(null);
  const toggleMenu = (e: ReactMouseEvent, kind: Menu["kind"], groupId = "") => {
    const r = e.currentTarget.getBoundingClientRect();
    const same = menu?.kind === kind && menu.groupId === groupId;
    const x = Math.min(r.left, window.innerWidth - MENU_WIDTH - 8);
    setMenu(same ? null : { kind, groupId, x, y: r.bottom + 4 });
  };

  const create = (kind: TopicKind, groupId?: string) =>
    onCreated(actions.createTopic(groupId, kind), kind);

  useEffect(() => {
    if (!menu) return;
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".sidebar-menu, [data-menu-button]")) setMenu(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const ungrouped = topics.filter((t) => !t.groupId);
  /** 그룹을 하나도 안 쓰면 '그룹 없음' 머리줄 없이 주제만 보여준다. */
  const showUngroupedHead = groups.length > 0;
  /**
   * 그룹이 있으면 '그룹 없음' 칸은 안에 주제가 있을 때만 보인다.
   * 주제를 끄는 동안에는 그룹 밖으로 꺼낼 수 있게 잠깐 보여 준다.
   */
  const showUngrouped = !showUngroupedHead || ungrouped.length > 0 || ghost?.kind === "topic";
  const savedOrder = sectionOrder({ groups, ungroupedAt });
  /** 끄는 동안만 잠깐 보이는 '그룹 없음'은 다른 줄을 밀지 않게 맨 아래에 둔다. */
  const ungroupedIsTemporary = showUngroupedHead && ungrouped.length === 0;
  const order = ungroupedIsTemporary
    ? [...savedOrder.filter((id) => id !== UNGROUPED), UNGROUPED]
    : savedOrder;
  const membersOf = (groupId: string | null) =>
    topics.filter((t) => (t.groupId ?? null) === groupId);

  // 끌기를 시작하면 칸과 줄의 높이를 한 번 재 둔다.
  const dragging = ghost !== null;
  useLayoutEffect(() => {
    if (!dragging) {
      measured.current = null;
      return;
    }
    let bottom = 0;
    const list = listRef.current!;
    const origin = list.getBoundingClientRect().top - list.scrollTop;
    const height = (el: Element | null) => el?.getBoundingClientRect().height ?? 0;
    measured.current = [...list.querySelectorAll<HTMLElement>("[data-section]")].map((el) => {
      const box = el.getBoundingClientRect();
      const gap = box.top - origin - bottom;
      bottom = box.bottom - origin;
      const id = el.dataset.section!;
      const empty = el.querySelector(".sidebar-empty");
      return {
        id,
        gap,
        head: height(el.querySelector(".sidebar-group-head")),
        rows: [...el.querySelectorAll<HTMLElement>("[data-topic-id]")].map((row) => ({
          id: row.dataset.topicId!,
          height: height(row),
        })),
        empty: empty ? height(empty) : id === UNGROUPED ? 0 : EMPTY_HEIGHT,
        collapsed: el.hasAttribute("data-collapsed"),
      };
    });
  }, [dragging]);

  /** 끄는 동안 비켜서는 만큼 줄을 옮겨 그린다. */
  const shiftStyle = (key: string): CSSProperties | undefined => {
    const by = shift?.by.get(key);
    return by ? { transform: `translateY(${by}px)` } : undefined;
  };
  const sourceClass = (kind: Dragged["kind"], id: string) =>
    ghost?.kind === kind && ghost.id === id ? "drag-source" : "";

  const startDrag = (e: ReactPointerEvent, dragged: Dragged) => {
    if (e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let started = false;
    /** 지금 보이는 순서와, 넣으려는 접힌 그룹 */
    let preview: DragSection[] | null = null;
    let into: string | null = null;
    const hold = holdToDrag(e, DRAG_THRESHOLD, () => {
      started = true;
      setGhost({ ...dragged, x: startX, y: startY });
    });

    const follow = (x: number, y: number) => {
      const base = measured.current;
      const list = listRef.current;
      if (!base || !list) return;
      const box = list.getBoundingClientRect();
      const contentY = y - box.top + list.scrollTop;
      const outside =
        x < box.left - DRAG_SIDE_SLACK ||
        x > box.right + DRAG_SIDE_SLACK ||
        y < box.top ||
        y > box.bottom;
      const before = preview ?? base;
      into = null;
      if (outside) {
        preview = base;
      } else if (dragged.kind === "group") {
        preview = dragSection(before, dragged.id, contentY);
      } else {
        const hit = hitRow(before, dragged.id, contentY);
        preview =
          hit?.kind === "place" ? placeRow(before, dragged.id, hit.sectionId, hit.index) : before;
        if (hit?.kind === "into") into = hit.sectionId;
      }
      const from = layoutTops(base);
      const to = layoutTops(preview);
      setShift({
        by: new Map([...to].map(([key, top]) => [key, top - (from.get(key) ?? top)])),
        filled: new Set(preview.filter((s) => s.rows.length > 0).map((s) => s.id)),
        into,
      });
    };

    const move = (ev: PointerEvent) => {
      if (!hold.check(ev)) return;
      if (!started && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD) return;
      started = true;
      setGhost({ ...dragged, x: ev.clientX, y: ev.clientY });
      follow(ev.clientX, ev.clientY);
    };
    const finish = (drop: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      hold.dispose();
      if (!started) return;
      const base = measured.current;
      setGhost(null);
      setShift(null);
      // 끌기를 마친 손을 뗄 때 생기는 클릭은 무시한다.
      justDragged.current = true;
      window.setTimeout(() => (justDragged.current = false));
      if (!drop || !base || !preview) return;

      if (dragged.kind === "group") {
        const at = preview.findIndex((s) => s.id === dragged.id);
        if (at !== base.findIndex((s) => s.id === dragged.id))
          actions.moveGroup(dragged.id, preview[at + 1]?.id ?? null);
        return;
      }
      const spot = (sections: DragSection[]) => {
        const section = sections.find((s) => s.rows.some((r) => r.id === dragged.id));
        const at = section?.rows.findIndex((r) => r.id === dragged.id) ?? -1;
        return { id: section?.id ?? UNGROUPED, beforeId: section?.rows[at + 1]?.id ?? null };
      };
      const was = spot(base);
      const now = into === null ? spot(preview) : { id: into, beforeId: null };
      if (into === null && was.id === now.id && was.beforeId === now.beforeId) return;
      // 맨 아래에 잠깐 보이던 '그룹 없음'에 놓았으면 그 자리를 그대로 쓴다.
      if (now.id === UNGROUPED && ungroupedIsTemporary) actions.moveGroup(UNGROUPED, null);
      actions.moveTopic(dragged.id, now.id || null, now.beforeId);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  };

  const unlessDragged = (fn: () => void) => () => {
    if (!justDragged.current) fn();
  };

  const deleteGroup = (g: Group) => {
    const count = membersOf(g.id).length;
    if (
      count === 0 ||
      window.confirm(
        `'${nameOf(g)}' 그룹을 삭제하시겠습니까? 안의 주제 ${count}개는 그룹 밖으로 이동합니다.`,
      )
    ) {
      actions.deleteGroup(g.id);
    }
  };

  const renderTopic = (t: Topic) => (
    <div
      key={t.id}
      className={`sidebar-row ${t.id === activeId ? "current" : ""} ${showUngroupedHead ? "in-group" : ""} ${sourceClass("topic", t.id)}`}
      data-topic-id={t.id}
      style={shiftStyle(rowKey(t.id))}
    >
      {renaming === t.id ? (
        <div className="sidebar-topic">
          <TopicIcon single={isSingle(t)} />
          <RowNameInput
            initial={t.nodes[t.rootId].title}
            label="문서 이름"
            placeholder={titleOf(t)}
            onDone={(name) => {
              setRenaming(null);
              if (name) actions.rename(t.rootId, name);
            }}
          />
        </div>
      ) : (
        <button
          className="sidebar-topic"
          onPointerDown={(e) => startDrag(e, { kind: "topic", id: t.id, title: titleOf(t) })}
          onClick={unlessDragged(() => {
            actions.switchTopic(t.id);
            onTopicOpen();
          })}
          onDoubleClick={() => setRenaming(t.id)}
        >
          <TopicIcon single={isSingle(t)} />
          <span className="sidebar-topic-name">{titleOf(t)}</span>
        </button>
      )}
      <button
        className="sidebar-delete"
        aria-label={`${titleOf(t)} 삭제`}
        onClick={() => onDeleteTopic(t.id)}
      >
        ×
      </button>
    </div>
  );

  const renderGroup = (g: Group) => {
    const members = membersOf(g.id);
    return (
      <div
        key={g.id}
        className={`sidebar-group ${sourceClass("group", g.id)}`}
        data-section={g.id}
        data-collapsed={g.collapsed || undefined}
      >
        <div
          className={`sidebar-row sidebar-group-head ${menu?.groupId === g.id ? "menu-open" : ""} ${shift?.into === g.id ? "drop-into" : ""}`}
          style={shiftStyle(headKey(g.id))}
        >
          {renaming === g.id ? (
            <div className="sidebar-group-toggle">
              <RowNameInput
                initial={g.name}
                label="그룹 이름"
                placeholder={nameOf(g)}
                onDone={(name) => {
                  setRenaming(null);
                  if (name) actions.renameGroup(g.id, name);
                }}
              />
              {g.collapsed && members.length > 0 && (
                <span className="sidebar-count">{members.length}</span>
              )}
              <Caret collapsed={g.collapsed ?? false} />
            </div>
          ) : (
            <button
              className="sidebar-group-toggle"
              aria-expanded={!g.collapsed}
              onPointerDown={(e) => startDrag(e, { kind: "group", id: g.id, title: nameOf(g) })}
              onClick={(e) => {
                const second = e.detail > 1;
                unlessDragged(() => {
                  window.clearTimeout(foldTimer.current);
                  if (second) return;
                  const fold = () => actions.setGroupCollapsed(g.id, !g.collapsed);
                  // 키보드로 누른 것(detail 0)은 기다릴 더블클릭이 없다.
                  if (e.detail === 0) fold();
                  else foldTimer.current = window.setTimeout(fold, DOUBLE_CLICK_MS);
                })();
              }}
              onDoubleClick={() => {
                window.clearTimeout(foldTimer.current);
                setRenaming(g.id);
              }}
            >
              <span className={`sidebar-group-name ${g.name ? "" : "untitled"}`}>{nameOf(g)}</span>
              {g.collapsed && members.length > 0 && (
                <span className="sidebar-count">{members.length}</span>
              )}
              <Caret collapsed={g.collapsed ?? false} />
            </button>
          )}
          <button
            className="sidebar-delete sidebar-add"
            aria-label={`${nameOf(g)}에 새 주제`}
            aria-haspopup="menu"
            data-menu-button
            onClick={(e) => toggleMenu(e, "add", g.id)}
          >
            <PlusIcon />
          </button>
          <button
            className="sidebar-delete sidebar-add"
            aria-label={`${nameOf(g)} 그룹 메뉴`}
            aria-haspopup="menu"
            data-menu-button
            onClick={(e) => toggleMenu(e, "group", g.id)}
          >
            <DotsIcon size={16} />
          </button>
        </div>
        {!g.collapsed && members.map(renderTopic)}
        {!g.collapsed && members.length === 0 && (
          <div
            className={`sidebar-empty ${shift?.filled.has(g.id) ? "filled" : ""}`}
            style={shiftStyle(emptyKey(g.id))}
          >
            비어 있음
          </div>
        )}
      </div>
    );
  };

  const groupById = new Map(groups.map((g) => [g.id, g]));

  const renderUngrouped = () =>
    showUngrouped && (
      <div
        key="ungrouped"
        className={`sidebar-group ${sourceClass("group", UNGROUPED)}`}
        data-section={UNGROUPED}
        data-collapsed={(showUngroupedHead && ungroupedCollapsed) || undefined}
      >
        {showUngroupedHead && (
          <div
            className={`sidebar-row sidebar-group-head ${menu?.kind === "add" && menu.groupId === UNGROUPED ? "menu-open" : ""} ${shift?.into === UNGROUPED ? "drop-into" : ""}`}
            style={shiftStyle(headKey(UNGROUPED))}
          >
            <button
              className="sidebar-group-toggle"
              aria-expanded={!ungroupedCollapsed}
              onPointerDown={(e) =>
                startDrag(e, {
                  kind: "group",
                  id: UNGROUPED,
                  title: "그룹 없음",
                })
              }
              onClick={unlessDragged(() => actions.setUngroupedCollapsed(!ungroupedCollapsed))}
            >
              <span className="sidebar-group-name">그룹 없음</span>
              {ungroupedCollapsed && ungrouped.length > 0 && (
                <span className="sidebar-count">{ungrouped.length}</span>
              )}
              <Caret collapsed={ungroupedCollapsed} />
            </button>
            <button
              className="sidebar-delete sidebar-add"
              aria-label="그룹 없이 새 주제"
              aria-haspopup="menu"
              data-menu-button
              onClick={(e) => toggleMenu(e, "add", UNGROUPED)}
            >
              <PlusIcon />
            </button>
          </div>
        )}
        {!(showUngroupedHead && ungroupedCollapsed) && ungrouped.map(renderTopic)}
      </div>
    );

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <button aria-label="사이드바 접기" data-tip="사이드바 접기" onClick={onCollapse}>
          <PanelIcon />
        </button>
        <div className="sidebar-actions">
          <button aria-label="새 문서" data-tip="새 문서" onClick={() => create("doc")}>
            <NewDocIcon />
          </button>
          <button aria-label="새 마인드맵" data-tip="새 마인드맵" onClick={() => create("mindmap")}>
            <TopicIcon single={false} />
          </button>
          <button
            aria-label="더 보기"
            data-tip="더 보기"
            aria-haspopup="menu"
            data-menu-button
            onClick={(e) => toggleMenu(e, "head")}
          >
            <DotsIcon size={18} />
          </button>
        </div>
      </div>
      <button className="sidebar-all" onClick={onAllDocs}>
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        >
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5 14 14" />
        </svg>
        <span>검색</span>
        <kbd>Ctrl K</kbd>
      </button>
      <nav ref={listRef} className={`sidebar-list ${dragging ? "dragging" : ""}`}>
        {order.map((id) =>
          id === UNGROUPED ? renderUngrouped() : renderGroup(groupById.get(id)!),
        )}
      </nav>
      {menu && (
        <div
          className="context-menu sidebar-menu"
          role="menu"
          style={{ left: menu.x, top: menu.y, width: MENU_WIDTH }}
          onClick={() => setMenu(null)}
        >
          {menu.kind === "head" && (
            <button role="menuitem" onClick={() => setNaming({ id: null })}>
              + 새 그룹 추가
            </button>
          )}
          {menu.kind === "add" &&
            (["doc", "mindmap"] as const).map((kind) => (
              <button
                key={kind}
                role="menuitem"
                onClick={() => create(kind, menu.groupId || undefined)}
              >
                <TopicIcon single={kind === "doc"} />
                {kind === "doc" ? "새 문서" : "새 마인드맵"}
              </button>
            ))}
          {menu.kind === "group" && (
            <>
              <button role="menuitem" onClick={() => setNaming({ id: menu.groupId })}>
                이름 수정
              </button>
              <button
                role="menuitem"
                className="danger"
                onClick={() => {
                  const group = groupById.get(menu.groupId);
                  if (group) deleteGroup(group);
                }}
              >
                그룹 삭제
              </button>
            </>
          )}
        </div>
      )}
      {naming && (
        <GroupNameModal
          name={naming.id === null ? undefined : (groupById.get(naming.id)?.name ?? "")}
          onSave={(name) => actions.renameGroup(naming.id ?? actions.createGroup(), name)}
          onClose={closeNaming}
        />
      )}
      {ghost && (
        <div className="drag-ghost" style={{ left: ghost.x + 12, top: ghost.y + 12 }}>
          {ghost.title}
        </div>
      )}
      {GUEST ? (
        <GuestFoot onError={onError} />
      ) : (
        CLOUD && (
          <AccountMenu
            onSignOut={() => {
              actions.flush();
              void signOut();
            }}
            onWithdraw={onWithdraw}
            onGuestNotes={onGuestNotes}
            actions={actions}
            onMessage={onError}
          />
        )
      )}
    </aside>
  );
}

/** 로그인하지 않은 방문자에게 어디에 저장되는지 알려 준다. 로그인하면 AuthGate가 계정 노트를 연다. */
function GuestFoot({ onError }: { onError: (message: string) => void }) {
  const login = () =>
    signIn().catch((e: { code?: string }) => {
      if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request")
        return;
      onError("로그인하지 못했습니다. 다시 시도해 주세요.");
    });
  return (
    <div className="sidebar-foot guest-foot">
      <p className="guest-title">
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M8 4.7v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="11.1" r="0.9" fill="currentColor" />
        </svg>
        현재 로그인 없이 이용 중입니다.
      </p>
      <p className="guest-note">
        작성한 노트는 현재 브라우저에만 저장되며, 브라우저 데이터 삭제 시 함께 삭제됩니다.
        로그인하시면 노트를 계정에 저장하실 수 있습니다.
      </p>
      <button className="guest-login" onClick={login}>
        로그인
      </button>
      <PolicyLinks />
    </div>
  );
}

/** 이용약관, 개인정보 처리방침, 공지사항. 쓰던 노트를 벗어나지 않게 새 탭으로 연다. */
function PolicyLinks() {
  const [contact, setContact] = useState(false);
  return (
    <p className="policy-links">
      <a className="policy-main" href="/privacy" target="_blank" rel="noreferrer">
        개인정보 처리방침
      </a>
      <a href="/terms" target="_blank" rel="noreferrer">
        이용약관
      </a>
      <a href="/notice" target="_blank" rel="noreferrer">
        공지사항
      </a>
      <a
        href="#"
        onClick={(e) => {
          e.preventDefault();
          setContact(true);
        }}
      >
        문의하기
      </a>
      {contact && <ContactModal onClose={() => setContact(false)} />}
    </p>
  );
}

/** 사이드바 줄에서 바로 이름을 고치는 칸. Enter나 바깥 클릭으로 저장, Esc로 취소한다. */
function RowNameInput({
  initial,
  label,
  placeholder,
  onDone,
}: {
  initial: string;
  label: string;
  /** 비었을 때 흐리게 보일 이름 */
  placeholder: string;
  /** 취소했거나 비웠으면 null */
  onDone: (name: string | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name?.trim() || null);
  };
  return (
    <input
      ref={ref}
      className="sidebar-rename"
      defaultValue={initial}
      placeholder={placeholder}
      aria-label={label}
      onBlur={(e) => finish(e.currentTarget.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") finish(e.currentTarget.value);
        if (e.key === "Escape") finish(null);
      }}
    />
  );
}

/** 글자 +는 글꼴에 따라 가운데보다 낮게 그려져서, 옆의 ⋯과 높이가 맞도록 그림으로 그린다. */
function PlusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M8 4v8M4 8h8" />
    </svg>
  );
}

function DotsIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="3.5" cy="8" r="1.1" />
      <circle cx="8" cy="8" r="1.1" />
      <circle cx="12.5" cy="8" r="1.1" />
    </svg>
  );
}

/** 그룹 이름 옆의 접기 화살표. 펼치면 아래, 접으면 오른쪽을 가리킨다. */
function Caret({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      className={`sidebar-caret ${collapsed ? "collapsed" : ""}`}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 4.5 6 7.5 9 4.5" />
    </svg>
  );
}

/** 맨 위 새 문서 버튼 아이콘 */
function NewDocIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <NewDocShape />
    </svg>
  );
}

/** 하위 항목이 없는 주제는 문서 한 장, 있으면 트리로 보여 준다. */
export function TopicIcon({ single }: { single: boolean }) {
  return (
    <svg
      className="sidebar-topic-icon"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label={single ? "문서" : "마인드맵"}
    >
      {single ? <DocShape /> : <MindmapShape />}
    </svg>
  );
}
