import { useEffect, useRef, useState } from "react";
import { READ_ONLY } from "../config";

interface Props {
  wide: boolean;
  /** 하위 항목이 없는 주제(문서 한 장)인지 */
  single: boolean;
  propsOpen: boolean;
  onToggleProps: () => void;
  onToggleWide: () => void;
  onGrow: () => void;
  onClose: () => void;
  /** ⋯ 메뉴의 삭제. 이름은 '삭제' 또는 '주제 삭제' */
  remove?: { label: string; run: () => void };
}

/**
 * 문서 맨 위 줄. 왼쪽 끝은 넓게 보기, 오른쪽 끝은 보기 버튼(트리로 펼치기·속성)과
 * 동작 버튼(⋯ 메뉴·닫기). 문서를 내려도 그 자리에 떠 있다.
 */
export function DocBar(props: Props) {
  const { wide, single, propsOpen } = props;
  return (
    <>
      {!single && (
        <div className="doc-bar doc-bar-left">
          <button
            className="doc-bar-icon"
            aria-label={wide ? "트리와 같이 보기" : "문서 넓게 보기"}
            title={wide ? "트리와 같이 보기" : "문서 넓게 보기"}
            onClick={props.onToggleWide}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {wide ? (
                <path d="M13.5 6.5h-4v-4M2.5 9.5h4v4M9.5 6.5l4-4M6.5 9.5l-4 4" />
              ) : (
                <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9" />
              )}
            </svg>
          </button>
        </div>
      )}
      <div className="doc-bar doc-bar-right">
        {/* 보기 버튼과 동작 버튼 사이를 띄워서 닫기를 잘못 누르지 않게 한다. */}
        <div className="doc-bar-group">
          {single && !READ_ONLY && (
            <button
              className="doc-bar-text"
              onClick={props.onGrow}
              title="하위 항목을 만들어 트리로 정리해요"
            >
              트리로 펼치기
            </button>
          )}
          {!READ_ONLY && (
            <button
              className={`doc-bar-icon ${propsOpen ? "active" : ""}`}
              aria-label={propsOpen ? "속성 닫기" : "속성 열기"}
              title={propsOpen ? "속성 닫기" : "속성 열기"}
              aria-pressed={propsOpen}
              onClick={props.onToggleProps}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              >
                <path d="M2.5 4.5h11M2.5 11.5h11" />
                <circle cx="10" cy="4.5" r="1.7" fill="var(--bg)" />
                <circle cx="6" cy="11.5" r="1.7" fill="var(--bg)" />
              </svg>
            </button>
          )}
        </div>
        <div className="doc-bar-group">
          {props.remove && <MoreMenu remove={props.remove} />}
          <button className="doc-bar-icon doc-close" aria-label="문서 닫기" onClick={props.onClose}>
            ×
          </button>
        </div>
      </div>
    </>
  );
}

function MoreMenu({ remove }: { remove: { label: string; run: () => void } }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="doc-more" ref={ref}>
      <button
        className={`doc-bar-icon ${open ? "active" : ""}`}
        aria-label="더 보기"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
          <circle cx="3.5" cy="8" r="1.3" />
          <circle cx="8" cy="8" r="1.3" />
          <circle cx="12.5" cy="8" r="1.3" />
        </svg>
      </button>
      {open && (
        <div className="doc-more-menu" role="menu">
          <button
            role="menuitem"
            className="danger"
            onClick={() => {
              setOpen(false);
              remove.run();
            }}
          >
            {remove.label}
          </button>
        </div>
      )}
    </div>
  );
}
