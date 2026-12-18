import { useEffect, useRef, useState } from "react";
import { ContactModal } from "./ContactModal";
import { storedBytes } from "../data/db";
import { accountEmail } from "../data/firebase";
import { USAGE_LIMIT, formatBytes } from "../data/usage";

interface Props {
  onSignOut: () => void;
  onWithdraw: () => void;
}

/** 사이드바 맨 아래의 로그인한 계정. 누르면 로그아웃, 탈퇴, 정책 문서 메뉴가 위로 펼쳐진다. */
export function AccountMenu({ onSignOut, onWithdraw }: Props) {
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState(false);
  const [more, setMore] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const email = accountEmail();
  const [used, setUsed] = useState<number | null>(null);

  // 메뉴를 열 때마다 다시 잰다.
  useEffect(() => {
    setMore(false);
    if (!open) return;
    let alive = true;
    storedBytes()
      .then((bytes) => alive && setUsed(bytes))
      .catch(() => alive && setUsed(null));
    return () => {
      alive = false;
    };
  }, [open]);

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
    <div className="account" ref={ref}>
      {open && (
        <div className="context-menu account-menu" role="menu" onClick={() => setOpen(false)}>
          {used !== null && (
            <div className="account-usage" onClick={(e) => e.stopPropagation()}>
              <div className="account-usage-text">
                <span>저장 공간</span>
                <span>
                  {formatBytes(used)} / {formatBytes(USAGE_LIMIT)}
                </span>
              </div>
              <div
                className={`account-usage-bar ${used >= USAGE_LIMIT * 0.9 ? "full" : ""}`}
                role="progressbar"
                aria-label="저장 공간 사용량"
                aria-valuenow={Math.round((used / USAGE_LIMIT) * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span style={{ width: `${Math.min(100, (used / USAGE_LIMIT) * 100)}%` }} />
              </div>
            </div>
          )}
          {used !== null && <div className="context-menu-line" />}
          {/* 정책 문서와 문의는 자주 쓰지 않아서 한 칸에 묶고, 올리거나 누르면 옆에 펼친다. */}
          <div
            className="context-menu-parent"
            onPointerEnter={() => setMore(true)}
            onPointerLeave={() => setMore(false)}
          >
            <button
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={more}
              className={more ? "open" : ""}
              onClick={(e) => {
                e.stopPropagation();
                setMore(!more);
              }}
            >
              약관 및 문의
              <svg
                className="context-menu-more"
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4.5 3 7.5 6 4.5 9" />
              </svg>
            </button>
            {more && (
              <div className="context-submenu to-top" role="menu">
                <div className="context-submenu-box account-menu-links">
                  <a role="menuitem" href="/privacy" target="_blank" rel="noreferrer">
                    개인정보 처리방침
                  </a>
                  <a role="menuitem" href="/terms" target="_blank" rel="noreferrer">
                    이용약관
                  </a>
                  <button role="menuitem" onClick={() => setContact(true)}>
                    문의하기
                  </button>
                </div>
              </div>
            )}
          </div>
          <button role="menuitem" onClick={onSignOut}>
            로그아웃
          </button>
          <button role="menuitem" className="danger" onClick={onWithdraw}>
            회원 탈퇴
          </button>
        </div>
      )}
      <button
        className={`account-button ${open ? "open" : ""}`}
        aria-label={`내 계정 ${email}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="account-initial" aria-hidden="true">
          {email.slice(0, 1).toUpperCase()}
        </span>
        <span className="account-email">{email}</span>
      </button>
      {contact && <ContactModal onClose={() => setContact(false)} />}
    </div>
  );
}
