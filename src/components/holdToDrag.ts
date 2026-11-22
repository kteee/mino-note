import type { PointerEvent as ReactPointerEvent } from "react";

/** 손가락으로 끌기를 시작하려면 이만큼 꾹 눌러야 한다. */
const LONG_PRESS_MS = 400;

/**
 * 폰에서 목록을 스크롤하려고 손가락을 대기만 해도 항목이 끌려가지 않게 한다.
 * 손가락이면 꾹 눌러야(LONG_PRESS_MS) 끌기가 시작되고, 그 전에 움직이면 스크롤로 본다.
 * 마우스·펜은 예전처럼 바로 끌 수 있다.
 */
export function holdToDrag(e: ReactPointerEvent, threshold: number, onHold: () => void) {
  const touch = e.pointerType === "touch";
  const state = { touch, armed: !touch, scrolled: false };
  const startX = e.clientX;
  const startY = e.clientY;
  let timer: number | undefined;
  // 끌기가 시작된 뒤에는 화면이 같이 스크롤되지 않게 막는다.
  const block = (ev: TouchEvent) => {
    if (state.armed) ev.preventDefault();
  };
  if (touch) {
    timer = window.setTimeout(() => {
      if (state.scrolled) return;
      state.armed = true;
      navigator.vibrate?.(15);
      onHold();
    }, LONG_PRESS_MS);
    window.addEventListener("touchmove", block, { passive: false });
  }
  return {
    state,
    /** pointermove마다 부른다. 끌어도 되면 true */
    check(ev: PointerEvent) {
      if (state.armed) return true;
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) >= threshold) {
        state.scrolled = true;
        window.clearTimeout(timer);
      }
      return false;
    },
    dispose() {
      window.clearTimeout(timer);
      window.removeEventListener("touchmove", block);
    },
  };
}
