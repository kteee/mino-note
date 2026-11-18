import { useEffect, useRef, useState } from "react";
import { READ_ONLY } from "../config";
import { SidebarIcon } from "./SidebarIcon";

interface Props {
  wide: boolean;
  /** 하위 항목이 없는 주제(문서 한 장)인지 */
  single: boolean;
  onToggleWide: () => void;
  onGrow: () => void;
  onClose: () => void;
  /** ⋯ 메뉴의 삭제. 이름은 '삭제' 또는 '주제 삭제' */
  remove?: { label: string; run: () => void };
  /** ⋯ 메뉴의 인쇄(PDF로 저장)와 HTML로 저장 */
  onPrint: () => void;
  onSaveHtml: () => void;
}

/**
 * 문서 맨 위 줄. 노션의 옆 패널처럼 왼쪽 끝에 닫기(»)와 넓게 보기,
 * 오른쪽 끝에 ⋯ 메뉴를 둔다. 문서를 내려도 그 자리에 떠 있다.
 */
export function DocBar(props: Props) {
  const { wide, single } = props;
  return (
    <>
      <div className="doc-bar doc-bar-left">
        {/* 문서가 오른쪽으로 밀려 닫히므로 오른쪽을 가리키는 화살표로 닫는다. */}
        <button
          className="doc-bar-icon"
          aria-label="문서 닫기"
          title="문서 닫기"
          onClick={props.onClose}
        >
          <SidebarIcon open={false} />
        </button>
        {!single && (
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
        )}
      </div>
      <div className="doc-bar doc-bar-right">
        {single && !READ_ONLY && (
          <button
            className="doc-bar-text"
            onClick={props.onGrow}
            title="하위 항목을 만들어 트리로 정리해요"
          >
            트리 만들기
          </button>
        )}
        <MoreMenu remove={props.remove} onPrint={props.onPrint} onSaveHtml={props.onSaveHtml} />
      </div>
    </>
  );
}

function MoreMenu({
  remove,
  onPrint,
  onSaveHtml,
}: {
  remove?: { label: string; run: () => void };
  onPrint: () => void;
  onSaveHtml: () => void;
}) {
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
            onClick={() => {
              setOpen(false);
              onPrint();
            }}
          >
            인쇄 · PDF로 저장
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSaveHtml();
            }}
          >
            HTML로 저장
          </button>
          {remove && (
            <>
              <div className="doc-more-line" />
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
            </>
          )}
        </div>
      )}
    </div>
  );
}
