import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** 처음엔 잠깐 머물러야 뜨고, 하나를 보다가 옆으로 옮기면 바로 뜬다. */
const DELAY_MS = 400;
const WARM_MS = 300;
const GAP = 6;
const EDGE = 8;

interface Tip {
  text: string;
  anchor: DOMRect;
}

/**
 * 마우스를 올리면 뜨는 설명. 화면에 하나만 두고, data-tip이 있는 곳에 마우스를 올리면 그 글을 띄운다.
 * 손가락에는 뜨지 않는다.
 */
export function Tooltip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current: Element | null = null;
    let timer: number | undefined;
    let shownUntil = 0;
    let visible = false;

    const hide = () => {
      window.clearTimeout(timer);
      if (visible) shownUntil = Date.now() + WARM_MS;
      visible = false;
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = (e.target as Element).closest?.("[data-tip]") ?? null;
      if (el === current) return;
      current = el;
      hide();
      // 무언가를 끄는 중에는 띄우지 않는다.
      if (!el || e.buttons !== 0) return;
      timer = window.setTimeout(
        () => {
          const text = el.getAttribute("data-tip");
          if (!text || !el.isConnected) return;
          visible = true;
          setTip({ text, anchor: el.getBoundingClientRect() });
        },
        Date.now() < shownUntil ? 0 : DELAY_MS,
      );
    };
    const leave = () => {
      current = null;
      hide();
    };
    window.addEventListener("pointerover", over);
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("pointerdown", hide, true);
    window.addEventListener("keydown", hide, true);
    window.addEventListener("wheel", hide, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerover", over);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("keydown", hide, true);
      window.removeEventListener("wheel", hide);
    };
  }, []);

  // 글 길이를 잰 뒤 아래 가운데에 놓고, 화면 밖으로 나가면 안쪽이나 위로 옮긴다.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !tip) return;
    const { anchor } = tip;
    const { offsetWidth: width, offsetHeight: height } = el;
    const center = anchor.left + anchor.width / 2 - width / 2;
    const below = anchor.bottom + GAP;
    el.style.left = `${Math.max(EDGE, Math.min(center, window.innerWidth - width - EDGE))}px`;
    el.style.top = `${
      below + height > window.innerHeight - EDGE ? Math.max(EDGE, anchor.top - GAP - height) : below
    }px`;
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={ref} className="tooltip" role="tooltip">
      {tip.text}
    </div>
  );
}
