import { useRef, useState } from "react";

const WIDTH_KEY = "logic-note:sidebar-width";
/** 이보다 좁으면 항목 이름이 두세 글자만 남아 알아보기 어렵다. 기본 폭의 최솟값과 같다. */
const MIN = 220;
const MAX = 480;

/** 사용자가 정한 사이드바 폭(px). null이면 화면 폭에 맞춘 기본 폭을 쓴다. */
export function useSidebarWidth() {
  const [width, setWidth] = useState<number | null>(() => {
    try {
      const value = Number(localStorage.getItem(WIDTH_KEY));
      return value >= MIN && value <= MAX ? value : null;
    } catch {
      return null;
    }
  });
  const save = (next: number | null) => {
    setWidth(next);
    try {
      if (next === null) localStorage.removeItem(WIDTH_KEY);
      else localStorage.setItem(WIDTH_KEY, String(next));
    } catch {
      // 폭 기억은 편의 기능이라 실패해도 그대로 둔다.
    }
  };
  return { width, setWidth, save };
}

/** 사이드바 오른쪽 경계선. 끌면 폭이 바뀌고, 두 번 누르면 기본 폭으로 돌아간다. */
export function SidebarResizer({
  setWidth,
  save,
}: Pick<ReturnType<typeof useSidebarWidth>, "setWidth" | "save">) {
  const [dragging, setDragging] = useState(false);
  /** 잡은 곳과 경계선의 차이, 마지막 폭. 끌지 않고 누르기만 하면 폭은 null로 남는다. */
  const drag = useRef<{ offset: number; width: number | null } | null>(null);

  const finish = () => {
    if (drag.current && drag.current.width !== null) save(drag.current.width);
    drag.current = null;
    setDragging(false);
  };

  return (
    <div
      className={`sidebar-resizer ${dragging ? "dragging" : ""}`}
      data-tip="끌어서 폭 조절, 두 번 누르면 기본 폭"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const edge = e.currentTarget.previousElementSibling!.getBoundingClientRect().right;
        drag.current = { offset: e.clientX - edge, width: null };
        setDragging(true);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const max = Math.min(MAX, window.innerWidth / 2);
        const next = Math.round(Math.max(MIN, Math.min(max, e.clientX - drag.current.offset)));
        drag.current.width = next;
        setWidth(next);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onDoubleClick={() => save(null)}
    />
  );
}
