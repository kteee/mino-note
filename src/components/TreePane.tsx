import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  PAINT_COLORS,
  ROOT_COLOR,
  branchColor,
  canMove,
  childSide,
  clampNodeWidth,
  neighbor as treeNeighbor,
  outlineNeighbor,
  isInSubtree,
  paintOf,
  shownColor,
  type Place,
  type Side,
  type Topic,
} from "../model/tree";
import type { WorkspaceActions } from "../data/useWorkspace";
import { useAutoHeight } from "./useAutoHeight";
import { PriorityMark, StatusMark } from "./Status";
import { outlineDrop } from "../model/outlineDrop";
import { holdToDrag } from "./holdToDrag";
import { ViewIcon } from "./ViewIcons";
import { Minimap, type MapBox } from "./Minimap";
import { openingView } from "./openingView";
import { DocIcon, MENU_HEIGHT, MENU_WIDTH, NodeMenu } from "./NodeMenu";

interface Props {
  topic: Topic;
  actions: WorkspaceActions;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  onRemove: (id: string) => void;
  onOpenDoc: (id: string) => void;
  onCloseDoc: () => void;
  /** 문서 칸에 열려 있는 항목. 고른 항목과 다를 수 있다. */
  openDocId: string | null;
  /** 주제가 속한 사이드바 그룹 이름. 그룹 밖이면 없다. */
  groupName?: string;
  /** 문서를 넓게 보느라 트리 칸이 접혀 있는지 */
  hidden: boolean;
}

interface View {
  x: number;
  y: number;
  scale: number;
}

interface Drop {
  id: string;
  place: Place;
  side?: Side;
  /** 목록 보기에서 막대를 그릴 줄과, 놓으면 들어갈 단계 */
  row?: string;
  depth?: number;
}

interface Ghost {
  id: string;
  x: number;
  y: number;
  title: string;
}

interface ContextMenu {
  id: string;
  x: number;
  y: number;
}

const MENU_MARGIN = 8;
const MIN_SCALE = 0.3;

/**
 * 트리 칸이 애니메이션을 마친 뒤의 폭. 트리 칸을 감싼 왼쪽 칸은 폭을 화면 대비 %로 정해 둔다.
 * 계산할 수 없으면 null.
 */
function targetWidth(viewport: HTMLElement): number | null {
  const host = viewport.closest<HTMLElement>(".app-left");
  const percent = parseFloat(host?.style.width ?? "");
  if (!host?.parentElement || Number.isNaN(percent)) return null;
  return (host.parentElement.clientWidth * percent) / 100;
}
const MAX_SCALE = 1.6;
const DRAG_THRESHOLD = 5;
const RESIZE_THRESHOLD = 2;
/** 목록 보기에서 아래 단계 글자가 위 단계 글자보다 들어가는 폭 */
const OUTLINE_INDENT = 20;
/** 줄 왼쪽에서 첫 단계 글머리까지, 글머리(8px) 가운데까지의 거리 */
const OUTLINE_LEFT = 12;
const OUTLINE_GUIDE = OUTLINE_LEFT + 4;
/** [누르는 키(여러 개면 그중 하나), 하는 일] */
const SHORTCUTS: [string[], string][] = [
  [["Tab"], "하위 항목 추가"],
  [["Enter"], "다음 항목 추가"],
  [["F2", "더블클릭"], "이름 고치기"],
  [["Space"], "접기 · 펼치기"],
  [["Shift+Enter"], "이름에 줄바꿈"],
  [["Esc"], "고치기 취소"],
  [["Del"], "삭제"],
  [["방향키"], "항목 이동"],
  [["Ctrl+Z"], "되돌리기"],
];
/** 항목 위아래에서 형제 자리로 판정하는 비율. 나머지 가운데가 하위로 넣는 영역이다. */
const DROP_EDGE = 0.35;
/** 항목 밖에서도 이 거리(px) 안이면 그 항목의 위아래로 놓는다. */
const DROP_REACH = 24;
const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

export function TreePane({
  topic,
  actions,
  editingId,
  setEditingId,
  onRemove,
  onOpenDoc,
  onCloseDoc,
  openDocId,
  groupName,
  hidden,
}: Props) {
  const paneRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 300, y: 300, scale: 1 });
  const [drop, setDrop] = useState<Drop | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [menu, setMenu] = useState<ContextMenu | null>(null);
  /** 미니맵에 그릴 항목 자리와 트리 칸 크기 */
  const [boxes, setBoxes] = useState<MapBox[]>([]);
  const [paneSize, setPaneSize] = useState({ width: 0, height: 0 });
  const [resizing, setResizing] = useState<{ id: string; width: number } | null>(null);
  const menuDismissedAt = useRef<number | null>(null);
  /** 배경을 눌러 선택 표시를 숨긴 항목. 다른 항목이 선택되면 저절로 풀린다. */
  const [hiddenSelection, setHiddenSelection] = useState<string | null>(null);
  const selectionHidden = hiddenSelection === topic.selectedId;
  const outline = (topic.view ?? "tree") === "outline";

  const focusPane = () => paneRef.current?.focus({ preventScroll: true });

  useEffect(() => {
    if (!menu) return;
    const closeOutside = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(".context-menu")) return;
      if (e.type === "pointerdown") menuDismissedAt.current = e.timeStamp;
      setMenu(null);
    };
    const close = () => setMenu(null);
    window.addEventListener("pointerdown", closeOutside, true);
    window.addEventListener("wheel", closeOutside, true);
    window.addEventListener("keydown", close, true);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", closeOutside, true);
      window.removeEventListener("wheel", closeOutside, true);
      window.removeEventListener("keydown", close, true);
      window.removeEventListener("blur", close);
    };
  }, [menu]);

  /** 항목을 문서화하고 그 문서를 연다. */
  const makeDoc = (id: string) => {
    actions.select(id);
    actions.setDocumented(id);
    onOpenDoc(id);
  };

  const openMenu = (e: ReactMouseEvent, id: string) => {
    if (editingId === id) return;
    e.preventDefault();
    setHiddenSelection(null);
    actions.select(id);
    focusPane();
    setMenu({
      id,
      x: Math.min(e.clientX, window.innerWidth - MENU_WIDTH - MENU_MARGIN),
      y: Math.min(e.clientY, window.innerHeight - MENU_HEIGHT - MENU_MARGIN),
    });
  };

  /** 방금 루트를 가운데로 옮겼는데 아직 화면에 반영되지 않았는지. 그동안은 옛 자리로 다른 이동을 계산하면 안 된다. */
  const recentered = useRef(false);
  const [centerCount, setCenterCount] = useState(0);
  const centerRoot = (viewport: HTMLElement, width: number) => {
    // 캔버스 크기는 루트 크기와 같고, 가지는 그 양옆으로 뻗어 나간다.
    const canvas = canvasRef.current;
    const rootWidth = canvas?.offsetWidth ?? 0;
    const map = { left: 0, right: rootWidth, top: 0, bottom: 0 };
    if (canvas && rootWidth) {
      const origin = canvas.getBoundingClientRect();
      const scale = origin.width / rootWidth;
      const middle = origin.top + origin.height / 2;
      for (const el of canvas.querySelectorAll("[data-id]")) {
        const r = el.getBoundingClientRect();
        map.left = Math.min(map.left, (r.left - origin.left) / scale);
        map.right = Math.max(map.right, (r.right - origin.left) / scale);
        map.top = Math.min(map.top, (r.top - middle) / scale);
        map.bottom = Math.max(map.bottom, (r.bottom - middle) / scale);
      }
    }
    recentered.current = true;
    setView(openingView(map, rootWidth, width, viewport.clientHeight));
    setCenterCount((n) => n + 1);
  };

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    centerRoot(viewport, targetWidth(viewport) ?? viewport.clientWidth);
  }, [topic.id, outline]);

  /*
   * 문서를 넓게 보는 동안 트리 칸은 폭이 0이라, 위에서 잡은 가운데도 폭 0 기준이다.
   * '트리와 같이 보기'처럼 숨어 있던 트리 칸이 다시 나올 때는, 펼쳐진 뒤의 폭을 미리 계산해 루트를 그 가운데에 둔다.
   * (트리 칸은 폭이 애니메이션으로 늘어나므로 지금 폭이 아니라 목표 폭을 쓴다.)
   */
  const wasHidden = useRef(hidden);
  useLayoutEffect(() => {
    const revealed = wasHidden.current && !hidden;
    wasHidden.current = hidden;
    const viewport = viewportRef.current;
    if (!revealed || !viewport || outline) return;
    const width = targetWidth(viewport);
    if (width !== null) centerRoot(viewport, width);
  }, [hidden, outline]);

  // 웹 글꼴이 늦게 도착하면 글자 폭이 바뀌므로 항목 폭을 다시 맞춘다.
  const [fontsLoaded, setFontsLoaded] = useState(0);
  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => alive && setFontsLoaded((n) => n + 1));
    return () => {
      alive = false;
    };
  }, []);

  /*
   * 글 길이에 맞춘 항목 폭은 88.3px처럼 소수점이 나온다.
   * 그러면 오른쪽에서 시작하는 연결선이 픽셀 사이에 걸려 흐릿하고 굵게 그려지므로
   * 폭을 정수로 올려서 선이 항상 픽셀에 맞게 한다.
   */
  useLayoutEffect(() => {
    if (outline) return;
    const nodes = [...(canvasRef.current?.querySelectorAll<HTMLElement>(".node[data-fit]") ?? [])];
    for (const n of nodes) n.style.width = "";
    const snap = nodes.filter((n) => n.dataset.fit === "snap");
    const widths = snap.map((n) => parseFloat(getComputedStyle(n).width));
    snap.forEach((n, i) => (n.style.width = `${Math.ceil(widths[i])}px`));
  }, [topic.nodes, editingId, outline, fontsLoaded]);

  // 미니맵에 쓸 항목 자리를 잰다. 화면을 옮기거나 확대해도 값이 같으므로 트리가 바뀔 때만 잰다.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (outline || !canvas || !canvas.offsetWidth) return;
    const origin = canvas.getBoundingClientRect();
    const scale = origin.width / canvas.offsetWidth;
    const middle = origin.top + origin.height / 2;
    setBoxes(
      [...canvas.querySelectorAll<HTMLElement>("[data-id]")].map((el) => {
        const r = el.getBoundingClientRect();
        const id = el.dataset.id!;
        return {
          id,
          x: (r.left - origin.left) / scale,
          y: (r.top - middle) / scale,
          width: r.width / scale,
          height: r.height / scale,
          color: shownColor(topic, id),
        };
      }),
    );
  }, [topic, editingId, outline, fontsLoaded, resizing]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(() =>
      setPaneSize({ width: viewport.clientWidth, height: viewport.clientHeight }),
    );
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [outline]);

  /** 마지막으로 따라간 선택과 그때의 centerCount */
  const followed = useRef({ id: "", center: -1 });
  // 키보드로 움직이거나 항목이 늘어나 선택이 화면 밖으로 나가면 따라간다.
  useLayoutEffect(() => {
    // 가운데로 옮긴 것이 화면에 반영된 다음 차례(centerCount)에 따진다.
    const waiting = recentered.current;
    recentered.current = false;
    if (waiting && !outline) return;
    if (outline) {
      paneRef.current
        ?.querySelector(`.outline [data-id="${topic.selectedId}"]`)
        ?.scrollIntoView({ block: "nearest" });
      return;
    }
    const viewport = viewportRef.current;
    const el = canvasRef.current?.querySelector(`[data-id="${topic.selectedId}"]`);
    // 문서 칸에서 제목을 고치는 중이면 선택이 문서 칸에 가려 있어도 트리를 움직이지 않는다.
    const last = followed.current;
    followed.current = { id: topic.selectedId, center: centerCount };
    const unchanged = last.id === topic.selectedId && last.center === centerCount;
    if (unchanged && !paneRef.current?.contains(document.activeElement)) return;
    // 트리 칸이 접혀 있거나 막 펼쳐지기 시작해 폭이 거의 없으면, 따라갈 화면이 없으니 건드리지 않는다.
    if (!viewport || !el || hidden || viewport.clientWidth < 1) return;
    const v = viewport.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const margin = 32;
    let dx = 0;
    let dy = 0;
    if (r.left < v.left + margin) dx = v.left + margin - r.left;
    else if (r.right > v.right - margin) dx = v.right - margin - r.right;
    if (r.top < v.top + margin) dy = v.top + margin - r.top;
    else if (r.bottom > v.bottom - margin) dy = v.bottom - margin - r.bottom;
    if (dx || dy) setView((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
  }, [topic.selectedId, topic.nodes, editingId, outline, hidden, centerCount]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = viewport.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        setView((p) => {
          const scale = clampScale(p.scale * Math.exp(-e.deltaY * 0.002));
          const ratio = scale / p.scale;
          return { scale, x: px - (px - p.x) * ratio, y: py - (py - p.y) * ratio };
        });
      } else {
        const dx = e.shiftKey ? e.deltaY : e.deltaX;
        const dy = e.shiftKey ? 0 : e.deltaY;
        setView((p) => ({ ...p, x: p.x - dx, y: p.y - dy }));
      }
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
    // 목록형에서 돌아오면 새로 생긴 화면에 다시 붙인다.
  }, [outline]);

  const zoomBy = (factor: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const px = viewport.clientWidth / 2;
    const py = viewport.clientHeight / 2;
    setView((p) => {
      const scale = clampScale(p.scale * factor);
      const ratio = scale / p.scale;
      return { scale, x: px - (px - p.x) * ratio, y: py - (py - p.y) * ratio };
    });
  };

  const fit = () => {
    const viewport = viewportRef.current;
    const canvas = canvasRef.current;
    if (!viewport || !canvas) return;
    const rects = [...canvas.querySelectorAll("[data-id]")].map((n) => n.getBoundingClientRect());
    const rootRect = canvas.querySelector(`[data-id="${topic.rootId}"]`)!.getBoundingClientRect();
    const left = Math.min(...rects.map((r) => r.left));
    const right = Math.max(...rects.map((r) => r.right));
    const top = Math.min(...rects.map((r) => r.top));
    const bottom = Math.max(...rects.map((r) => r.bottom));

    const pad = 72;
    const width = (right - left) / view.scale;
    const height = (bottom - top) / view.scale;
    const scale = clampScale(
      Math.min(1, (viewport.clientWidth - pad) / width, (viewport.clientHeight - pad) / height),
    );
    const rootX = (rootRect.left - left) / view.scale;
    const rootY = (rootRect.top + rootRect.height / 2 - top) / view.scale;
    setView({
      scale,
      x: (viewport.clientWidth - width * scale) / 2 + rootX * scale,
      y: (viewport.clientHeight - height * scale) / 2 + rootY * scale,
    });
  };

  const startPan = (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    if ((e.target as HTMLElement).closest("[data-id], .tree-controls")) return;
    focusPane();
    const start = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    // 입력을 끝내거나 메뉴를 닫으려고 누른 클릭까지 선택 표시를 지우면 안 된다.
    const clearsSelection =
      e.button === 0 && editingId === null && e.timeStamp !== menuDismissedAt.current;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) >= DRAG_THRESHOLD) moved = true;
      // 목록형은 스크롤로 움직이므로 끌어서 화면을 옮기지 않는다.
      if (outline) return;
      setView((p) => ({
        ...p,
        x: start.vx + ev.clientX - start.x,
        y: start.vy + ev.clientY - start.y,
      }));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      // 배경을 눌러도 문서는 그대로 두고 선택 표시만 지운다.
      if (clearsSelection && !moved) setHiddenSelection(topic.selectedId);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /** 항목 밖에 놓았을 때 가장 가까운 항목의 위나 아래 자리를 찾는다. */
  const nearestDrop = (id: string, x: number, y: number): Drop | null => {
    let best: Drop | null = null;
    let bestGap = DROP_REACH;
    for (const el of paneRef.current!.querySelectorAll<HTMLElement>("[data-id]")) {
      const r = el.getBoundingClientRect();
      if (x < r.left - DROP_REACH || x > r.right + DROP_REACH) continue;
      const gap = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const place: Place = y < r.top + r.height / 2 ? "before" : "after";
      const targetId = el.dataset.id!;
      if (gap <= bestGap && canMove(topic, id, targetId, place)) {
        best = { id: targetId, place };
        bestGap = gap;
      }
    }
    return best;
  };

  const startNodeDrag = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0 || editingId === id) return;
    const pick = () => {
      setHiddenSelection(null);
      actions.select(id);
      focusPane();
    };
    const startX = e.clientX;
    const startY = e.clientY;
    const title = topic.nodes[id].title || "제목 없음";
    let dragging = false;
    let target: Drop | null = null;
    // 중심 항목은 옮길 수 없으니 끌기 없이 고르기만 한다. 문서는 문서 아이콘으로만 연다.
    const fixed = id === topic.rootId;
    const hold = holdToDrag(e, DRAG_THRESHOLD, () => {
      pick();
      if (fixed) return;
      dragging = true;
      setGhost({ id, x: startX, y: startY, title });
    });
    // 손가락은 스크롤일 수 있어서, 고르기는 손을 뗄 때(또는 꾹 눌렀을 때) 한다.
    if (!hold.state.touch) {
      pick();
      if (fixed) {
        hold.dispose();
        return;
      }
    }

    const move = (ev: PointerEvent) => {
      if (!hold.check(ev) || fixed) return;
      if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD)
        return;
      dragging = true;
      setGhost({ id, x: ev.clientX, y: ev.clientY, title });
      const el = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest<HTMLElement>("[data-id]");
      target = null;
      const rootEl = canvasRef.current?.querySelector(`[data-id="${topic.rootId}"]`);
      const rootRect = rootEl?.getBoundingClientRect();
      const pointerSide: Side =
        rootRect && ev.clientX < rootRect.left + rootRect.width / 2 ? "left" : "right";
      if (el?.dataset.id === topic.rootId) {
        // 목록형에는 좌우가 없으므로 원래 쪽이나 항목이 적은 쪽에 맡긴다.
        target = { id: topic.rootId, place: "inside", side: outline ? undefined : pointerSide };
      } else if (el) {
        const rect = el.getBoundingClientRect();
        const ratio = (ev.clientY - rect.top) / rect.height;
        const place: Place =
          ratio < DROP_EDGE ? "before" : ratio > 1 - DROP_EDGE ? "after" : "inside";
        const targetId = el.dataset.id!;
        if (canMove(topic, id, targetId, place)) target = { id: targetId, place };
      } else {
        target = nearestDrop(id, ev.clientX, ev.clientY);
        if (
          !target &&
          !outline &&
          topic.nodes[id].parent === topic.rootId &&
          pointerSide !== childSide(topic.nodes[id])
        ) {
          // 첫 단계 항목은 빈 곳이라도 반대쪽으로 끌면 그쪽으로 넘어간다.
          target = { id: topic.rootId, place: "inside", side: pointerSide };
        }
      }
      if (outline && target && target.id !== topic.rootId) {
        const left = paneRef.current!.querySelector(".outline-list")!.getBoundingClientRect().left;
        const column = Math.floor((ev.clientX - left - OUTLINE_LEFT) / OUTLINE_INDENT) + 1;
        target = outlineDrop(topic, id, target.id, target.place, column);
      }
      setDrop(target);
    };
    const end = (cancelled: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      hold.dispose();
      setGhost(null);
      setDrop(null);
      // 스크롤로 끝난 손가락은 아무것도 고르지 않는다.
      if (cancelled || hold.state.scrolled) return;
      if (dragging && target) actions.move(id, target.id, target.place, target.side);
      if (!dragging && hold.state.touch) pick();
    };
    const up = () => end(false);
    const cancel = () => end(true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  };

  /** 제목이 줄바꿈 없이 한 줄에 다 들어가는 항목 폭 */
  const oneLineWidth = (el: HTMLElement) => {
    const { width, maxWidth } = el.style;
    el.style.width = "max-content";
    el.style.maxWidth = "none";
    const w = el.offsetWidth;
    el.style.width = width;
    el.style.maxWidth = maxWidth;
    return Math.ceil(w) + 1;
  };

  /** 끄는 동안은 화면만 바꾸고, 놓을 때 한 번만 저장해서 실행 취소가 한 번에 되돌린다. */
  const startNodeResize = (e: ReactPointerEvent, id: string, fromLeft: boolean) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    e.preventDefault();
    setHiddenSelection(null);
    actions.select(id);
    focusPane();
    const startX = e.clientX;
    const startWidth = e.currentTarget.parentElement!.offsetWidth;
    const scale = view.scale;
    let latest: number | null = null;

    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (latest === null && Math.abs(dx) < RESIZE_THRESHOLD) return;
      latest = clampNodeWidth(startWidth + (fromLeft ? -dx : dx) / scale);
      setResizing({ id, width: latest });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setResizing(null);
      if (latest !== null) actions.resize(id, latest);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).matches("input, textarea")) return;
    const id = topic.selectedId;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      return actions.undo();
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const handle = (fn: () => void) => {
      e.preventDefault();
      // 선택이 안 보일 때 누른 키는 보이지 않는 항목을 바꾸지 않고 선택만 다시 보여준다.
      if (selectionHidden) setHiddenSelection(null);
      else fn();
    };
    const neighbor = outline ? outlineNeighbor : treeNeighbor;
    switch (e.key) {
      case "Tab":
        return handle(() => setEditingId(actions.addChild(id)));
      case "Enter":
        return handle(() => setEditingId(actions.addSibling(id)));
      case "F2":
        return handle(() => setEditingId(id));
      case " ":
        return handle(() => actions.toggleCollapsed(id));
      case "Delete":
      case "Backspace":
        return handle(() => onRemove(id));
      case "ArrowUp":
        return handle(() => actions.select(neighbor(topic, id, "up")));
      case "ArrowDown":
        return handle(() => actions.select(neighbor(topic, id, "down")));
      case "ArrowLeft":
        return handle(() => actions.select(neighbor(topic, id, "left")));
      case "ArrowRight":
        return handle(() => actions.select(neighbor(topic, id, "right")));
    }
  };

  /** 접었을 때 숨는 항목 수 */
  const countBelow = (id: string): number =>
    topic.nodes[id].children.reduce((sum, c) => sum + 1 + countBelow(c), 0);

  const renderNode = (id: string, depth: number, side: Side) => {
    const node = topic.nodes[id];
    const isEditing = editingId === id;
    const fromLeft = side === "left" && depth > 0;
    const width = resizing?.id === id ? resizing.width : node.width;
    const canFold = depth > 0 && node.children.length > 0;
    const paint = paintOf(topic, id);
    const classes = [
      "node",
      // 기본 색을 다시 고른 루트는 어둡게 덧칠하지 않고 처음 모습 그대로 둔다.
      paint && !(depth === 0 && paint === ROOT_COLOR) ? "painted" : "",
      depth === 0 ? "node-root" : depth === 1 ? "node-main" : "node-leaf",
      fromLeft ? "node-left" : "",
      topic.selectedId === id && !selectionHidden ? "selected" : "",
      drop?.id === id ? `drop-${drop.place}` : "",
      drop?.id === id && drop.side ? `drop-side-${drop.side}` : "",
    ].join(" ");

    return (
      <div
        className={classes}
        data-id={id}
        // 사용자가 폭을 정하지 않은 항목만 정수 폭으로 맞춘다. 고치는 중에는 입력칸이 폭을 정한다.
        data-fit={width === undefined ? (isEditing ? "edit" : "snap") : undefined}
        style={
          {
            ...(width === undefined ? {} : { width, maxWidth: "none" }),
            // 루트 색은 루트에만 칠하고 가지에는 물들이지 않는다.
            ...(depth === 0 && paint ? { "--branch": paint } : {}),
          } as CSSProperties
        }
        onPointerDown={(e) => startNodeDrag(e, id)}
        onDoubleClick={() => setEditingId(id)}
        onContextMenu={(e) => openMenu(e, id)}
      >
        {isEditing ? (
          <NodeInput
            initial={node.title}
            fill={node.width !== undefined}
            onCommit={(title) => {
              actions.rename(id, title);
              setEditingId(null);
              focusPane();
            }}
            onCommitAndAddChild={(title) => {
              actions.rename(id, title);
              setEditingId(actions.addChild(id));
            }}
            onCancel={() => {
              setEditingId(null);
              focusPane();
            }}
          />
        ) : (
          <>
            <StatusMark status={node.status} />
            <PriorityMark priority={node.priority} />
            <span className={node.title ? "" : "untitled"}>{node.title || "제목 없음"}</span>
            {node.doc && (
              <DocMark
                open={openDocId === id}
                onToggle={() => (openDocId === id ? onCloseDoc() : onOpenDoc(id))}
              />
            )}
          </>
        )}
        {!isEditing && (
          <div
            className="node-resize"
            data-tip="끌어서 폭 조정 · 더블클릭으로 한 줄로 펴기"
            onPointerDown={(e) => startNodeResize(e, id, fromLeft)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              actions.resize(id, oneLineWidth(e.currentTarget.parentElement!));
            }}
          />
        )}
        <div className="node-tools" onPointerDown={(e) => e.stopPropagation()}>
          {canFold && (
            <button
              className={`tool tool-fold ${node.collapsed ? "folded" : "tool-hover"}`}
              aria-label={node.collapsed ? "펼치기" : "접기"}
              data-tip={node.collapsed ? "펼치기" : "접기"}
              onClick={() => actions.toggleCollapsed(id)}
            >
              {node.collapsed ? countBelow(id) : <FoldIcon />}
            </button>
          )}
          <button
            className="tool tool-hover"
            aria-label="하위 항목 추가"
            onClick={() => setEditingId(actions.addChild(id, depth === 0 ? "right" : undefined))}
          >
            +
          </button>
        </div>
        {depth === 0 && (
          <div className="node-tools node-tools-left" onPointerDown={(e) => e.stopPropagation()}>
            <button
              className="tool tool-hover"
              aria-label="왼쪽에 항목 추가"
              onClick={() => setEditingId(actions.addChild(id, "left"))}
            >
              +
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderChildren = (ids: string[], depth: number, side: Side, extra = "") => (
    <div className={`children ${side} ${extra}`}>
      {ids.map((c) => (
        <div className="child" key={c}>
          {renderBranch(c, depth, side)}
        </div>
      ))}
    </div>
  );

  const renderBranch = (id: string, depth: number, side: Side) => {
    const node = topic.nodes[id];
    return (
      <div
        className={`branch ${side}`}
        key={id}
        // 루트에서 갈라지는 줄기는 공용이라 회색으로 두고, 색은 대주제부터 입힌다.
        style={
          depth === 1 || paintOf(topic, id)
            ? ({ "--branch": PAINT_COLORS[branchColor(topic, id)] } as CSSProperties)
            : undefined
        }
      >
        {renderNode(id, depth, side)}
        {node.children.length > 0 &&
          !node.collapsed &&
          renderChildren(node.children, depth + 1, side)}
      </div>
    );
  };

  const renderOutlineRow = (id: string, depth: number, color: string | undefined): ReactNode[] => {
    const node = topic.nodes[id];
    const isEditing = editingId === id;
    const paint = paintOf(topic, id);
    const rowColor = depth === 1 ? PAINT_COLORS[branchColor(topic, id)] : (paint ?? color);
    const dropHere = drop !== null && (drop.row ?? drop.id) === id;
    const classes = [
      "outline-row",
      paint && depth !== 1 ? "painted" : "",
      depth === 0 ? "outline-root" : depth === 1 ? "outline-main" : "",
      topic.selectedId === id && !selectionHidden ? "selected" : "",
      ghost && isInSubtree(topic, ghost.id, id) ? "drag-source" : "",
      dropHere ? `drop-${drop.place}` : "",
    ].join(" ");

    const row = (
      <div
        key={id}
        className={classes}
        data-id={id}
        style={
          {
            paddingLeft: OUTLINE_LEFT + Math.max(0, depth - 1) * OUTLINE_INDENT,
            "--branch": rowColor,
            ...(dropHere
              ? { "--drop-left": `${OUTLINE_LEFT + ((drop.depth ?? 1) - 1) * OUTLINE_INDENT}px` }
              : {}),
          } as CSSProperties
        }
        onPointerDown={(e) => startNodeDrag(e, id)}
        onDoubleClick={() => setEditingId(id)}
        onContextMenu={(e) => openMenu(e, id)}
      >
        {/* 위 단계마다 그 점에서 내려오는 세로선 */}
        {Array.from({ length: Math.max(0, depth - 1) }, (_, i) => (
          <span
            key={i}
            className="outline-guide"
            style={{ left: OUTLINE_GUIDE + i * OUTLINE_INDENT }}
          />
        ))}
        {/* 첫 단계는 색 점, 그 아래는 모두 같은 작은 점. 단계는 들여쓰기로만 구분한다. */}
        {depth > 0 &&
          (node.children.length > 0 ? (
            // 하위가 있는 항목은 점을 눌러 접고 편다. 접힌 점에는 테두리가 생긴다.
            <button
              className={`outline-bullet ${node.collapsed ? "folded" : ""}`}
              aria-label={node.collapsed ? "펼치기" : "접기"}
              data-tip={node.collapsed ? "펼치기" : "접기"}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => actions.toggleCollapsed(id)}
            />
          ) : (
            <span className="outline-bullet" />
          ))}
        {isEditing ? (
          <NodeInput
            initial={node.title}
            fill
            onCommit={(title) => {
              actions.rename(id, title);
              setEditingId(null);
              focusPane();
            }}
            onCommitAndAddChild={(title) => {
              actions.rename(id, title);
              setEditingId(actions.addChild(id));
            }}
            onCancel={() => {
              setEditingId(null);
              focusPane();
            }}
          />
        ) : (
          <>
            <StatusMark status={node.status} />
            <PriorityMark priority={node.priority} />
            <span className={`outline-title ${node.title ? "" : "untitled"}`}>
              {node.title || "제목 없음"}
            </span>
            {node.doc && (
              <DocMark
                open={openDocId === id}
                onToggle={() => (openDocId === id ? onCloseDoc() : onOpenDoc(id))}
              />
            )}
          </>
        )}
        <div className="outline-tools" onPointerDown={(e) => e.stopPropagation()}>
          {depth > 0 && node.children.length > 0 && (
            <button
              className={`tool tool-fold ${node.collapsed ? "folded" : "tool-hover"}`}
              aria-label={node.collapsed ? "펼치기" : "접기"}
              data-tip={node.collapsed ? "펼치기" : "접기"}
              onClick={() => actions.toggleCollapsed(id)}
            >
              {node.collapsed ? countBelow(id) : <FoldIcon />}
            </button>
          )}
          <button
            className="tool tool-hover"
            aria-label="하위 항목 추가"
            onClick={() => setEditingId(actions.addChild(id))}
          >
            +
          </button>
        </div>
      </div>
    );
    if (node.collapsed) return [row];
    return [
      row,
      ...node.children.flatMap((c) =>
        renderOutlineRow(c, depth + 1, depth === 0 ? undefined : rowColor),
      ),
    ];
  };

  const root = topic.nodes[topic.rootId];
  const leftIds = root.children.filter((c) => childSide(topic.nodes[c]) === "left");
  const rightIds = root.children.filter((c) => childSide(topic.nodes[c]) === "right");
  // 화면 배율이 125%면 2px이 자리에 따라 2칸이나 3칸으로 그려진다. 정수 칸이 되는 굵기로 맞춘다.
  const ratio = window.devicePixelRatio || 1;
  const dropLine = Math.max(1, Math.floor(2 * ratio)) / ratio / (outline ? 1 : view.scale);

  return (
    <div
      className={`tree-pane ${resizing ? "node-resizing" : ""}`}
      ref={paneRef}
      style={{ "--drop-line": `${dropLine}px` } as CSSProperties}
      tabIndex={0}
      onKeyDown={onKeyDown}
    >
      {outline ? (
        <div className="outline" onPointerDown={startPan}>
          <div className="outline-list">{renderOutlineRow(topic.rootId, 0, undefined)}</div>
        </div>
      ) : (
        <div className="tree-viewport" ref={viewportRef} onPointerDown={startPan}>
          <div
            className="tree-canvas"
            ref={canvasRef}
            style={{
              // 화면 위치도 정수로 맞춰야 100%에서 선이 픽셀에 딱 맞는다.
              transform: `translate(${Math.round(view.x)}px, ${Math.round(view.y)}px) scale(${view.scale}) translateY(-50%)`,
            }}
          >
            {/* 주제마다 새로 그린다. 앞 주제의 루트에 맞춰 둔 폭이 남으면 가운데 자리를 잘못 잰다. */}
            <div className="root-branch" key={topic.id}>
              {leftIds.length > 0 && renderChildren(leftIds, 1, "left", "root-children")}
              {renderNode(topic.rootId, 0, "right")}
              {rightIds.length > 0 && renderChildren(rightIds, 1, "right", "root-children")}
            </div>
          </div>
        </div>
      )}
      <div className="tree-title">
        {groupName !== undefined && (
          <>
            <span className="tree-title-group">{groupName || "이름 없는 그룹"}</span>
            <span className="tree-title-sep">/</span>
          </>
        )}
        {root.title || "제목 없음"}
      </div>
      <div className="shortcut-help">
        <button
          className="shortcut-help-btn"
          aria-label="단축키 보기"
          aria-describedby="shortcut-list"
        >
          ?
        </button>
        <div className="shortcut-list" id="shortcut-list" role="tooltip">
          <div className="shortcut-list-title">단축키</div>
          <dl>
            {SHORTCUTS.map(([keys, label]) => (
              <div key={label}>
                <dt>
                  {keys.map((alt, i) => (
                    <Fragment key={alt}>
                      {i > 0 && <span className="shortcut-sep">·</span>}
                      {alt.split("+").map((k, j) => (
                        <Fragment key={k}>
                          {j > 0 && <span className="shortcut-sep">+</span>}
                          <kbd>{k}</kbd>
                        </Fragment>
                      ))}
                    </Fragment>
                  ))}
                </dt>
                <dd>{label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <div className="tree-controls">
        <div className="view-toggle" role="group" aria-label="보기 방식">
          <button
            className={outline ? "" : "active"}
            aria-label="마인드맵 보기"
            data-tip="마인드맵 보기"
            aria-pressed={!outline}
            onClick={() => actions.setView("tree")}
          >
            <ViewIcon kind="tree" />
          </button>
          <button
            className={outline ? "active" : ""}
            aria-label="목록 보기"
            data-tip="목록 보기"
            aria-pressed={outline}
            onClick={() => actions.setView("outline")}
          >
            <ViewIcon kind="outline" />
          </button>
        </div>
      </div>
      {!outline && (
        <div className="tree-controls tree-zoom">
          <button aria-label="축소" onClick={() => zoomBy(1 / 1.2)}>
            −
          </button>
          <span>{Math.round(view.scale * 100)}%</span>
          <button aria-label="확대" onClick={() => zoomBy(1.2)}>
            +
          </button>
          <button onClick={fit}>맞춤</button>
        </div>
      )}
      {!outline && !hidden && (
        <Minimap
          boxes={boxes}
          view={view}
          size={paneSize}
          onMove={(x, y) => setView((p) => ({ ...p, x, y }))}
        />
      )}
      {ghost && (
        <div className="drag-ghost" style={{ left: ghost.x + 12, top: ghost.y + 12 }}>
          {ghost.title}
        </div>
      )}
      {menu && topic.nodes[menu.id] && (
        <NodeMenu
          key={`${menu.id}:${menu.x}:${menu.y}`}
          x={menu.x}
          y={menu.y}
          node={topic.nodes[menu.id]}
          color={shownColor(topic, menu.id)}
          onStatus={(status) => actions.setStatus(menu.id, status)}
          onPriority={(priority) => actions.setPriority(menu.id, priority)}
          onPaint={(paint) => actions.setPaint(menu.id, paint)}
          onMakeDoc={() => makeDoc(menu.id)}
          // 루트를 지우는 건 주제 삭제라서 사이드바에서만 한다.
          onRemove={menu.id === topic.rootId ? undefined : () => onRemove(menu.id)}
          onDone={() => {
            setMenu(null);
            focusPane();
          }}
        />
      )}
    </div>
  );
}

/** 문서화한 항목 제목 뒤에 붙는 버튼. 문서는 이걸 눌러야만 열린다. */
function DocMark({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const label = open ? "문서 닫기" : "문서 열기";
  return (
    <button
      className={`doc-mark ${open ? "open" : ""}`}
      data-tip={label}
      aria-label={label}
      aria-pressed={open}
      // 항목을 고르거나 끌거나 이름을 고치는 동작으로 이어지지 않게 막는다.
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.stopPropagation()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onToggle}
    >
      <DocIcon />
    </button>
  );
}

interface NodeInputProps {
  initial: string;
  /** 폭이 정해진 항목은 글 길이와 상관없이 항목을 꽉 채운다. */
  fill: boolean;
  onCommit: (title: string) => void;
  onCommitAndAddChild: (title: string) => void;
  onCancel: () => void;
}

function NodeInput({ initial, fill, onCommit, onCommitAndAddChild, onCancel }: NodeInputProps) {
  const [value, setValue] = useState(initial);
  const finished = useRef(false);
  const ref = useAutoHeight(value);
  const longestLine = Math.max(...value.split("\n").map((line) => line.length), 4);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.select();
  }, []);

  const once = (fn: () => void) => {
    if (finished.current) return;
    finished.current = true;
    fn();
  };

  return (
    <textarea
      ref={ref}
      className="node-input"
      rows={1}
      value={value}
      placeholder="제목 없음"
      style={
        fill ? { width: "100%", minWidth: 0, maxWidth: "none" } : { width: `${longestLine + 1}em` }
      }
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => once(() => onCommit(value))}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        // 한글 조합 중의 Enter는 글자를 확정하는 키라서 입력 완료로 보지 않는다.
        // Shift+Enter는 입력칸 기본 동작대로 줄을 바꾼다.
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          once(() => onCommit(e.currentTarget.value));
        } else if (e.key === "Tab") {
          e.preventDefault();
          once(() => onCommitAndAddChild(e.currentTarget.value));
        } else if (e.key === "Escape") {
          once(onCancel);
        }
      }}
    />
  );
}

/** 접기 버튼의 화살표. 트리에서는 부모 쪽을, 목록에서는 위를 가리키게 CSS로 돌린다. */
function FoldIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10 3.5 5.5 8l4.5 4.5" />
    </svg>
  );
}
